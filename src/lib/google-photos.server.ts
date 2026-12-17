/**
 * Google Photos, server side: the link to someone's Google Photos (OAuth, the Photos Picker
 * scope only) and calls to the Picker API. Google no longer lets apps read a whole library; the
 * picker is Google's own screen where you choose photos, and the app gets just those.
 *
 * Needs GOOGLE_PHOTOS_CLIENT_ID and GOOGLE_PHOTOS_CLIENT_SECRET (a Google Cloud OAuth client of
 * type Web, with the Photos Picker API turned on). These are separate from GOOGLE_CLIENT_ID so
 * that turning on Google Photos never changes how sign-in works. The redirect URI to register:
 * <app origin>/auth/google-photos (GOOGLE_PHOTOS_REDIRECT_URL overrides it).
 *
 * GOOGLE_PHOTOS_AUTH_URL, GOOGLE_PHOTOS_TOKEN_URL and GOOGLE_PHOTOS_PICKER_URL point the calls at
 * a stand-in for tests (tests/browser/gphotos-mock.mjs).
 */
import { env } from "@/lib/env.server";
import { NATIVE_SCHEME } from "@/lib/native";

type Sql = Awaited<ReturnType<typeof import("@/lib/db").getSql>>;

export const PICKER_SCOPE = "https://www.googleapis.com/auth/photospicker.mediaitems.readonly";
const AUTH_URL = () => env("GOOGLE_PHOTOS_AUTH_URL") ?? "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = () => env("GOOGLE_PHOTOS_TOKEN_URL") ?? "https://oauth2.googleapis.com/token";
export const PICKER_URL = () => (env("GOOGLE_PHOTOS_PICKER_URL") ?? "https://photospicker.googleapis.com/v1").replace(/\/+$/, "");
const STATE_MS = 15 * 60_000;

export function photosKeys() {
  const id = env("GOOGLE_PHOTOS_CLIENT_ID");
  const secret = env("GOOGLE_PHOTOS_CLIENT_SECRET");
  return id && secret ? { id, secret } : null;
}

export function redirectUri(origin: string) {
  return env("GOOGLE_PHOTOS_REDIRECT_URL") ?? `${origin.replace(/\/+$/, "")}/auth/google-photos`;
}

/** Google's sign-in page for the picker scope, remembering who asked. */
export async function connectUrl(sql: Sql, userId: string, origin: string, native: boolean) {
  const keys = photosKeys();
  if (!keys) throw new Error("Google Photos isn't set up on this server yet.");
  const state = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
  await sql`delete from google_photos_states where created_at < now() - interval '15 minutes'`;
  await sql`insert into google_photos_states (state, user_id, native) values (${state}, ${userId}, ${native})`;
  const url = new URL(AUTH_URL());
  url.searchParams.set("client_id", keys.id);
  url.searchParams.set("redirect_uri", redirectUri(origin));
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", PICKER_SCOPE);
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("state", state);
  return url.toString();
}

type TokenAnswer = { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string; error?: string };

async function tokenCall(body: Record<string, string>): Promise<TokenAnswer> {
  const res = await fetch(TOKEN_URL(), {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body).toString(),
    signal: AbortSignal.timeout(20_000),
  });
  const out = (await res.json().catch(() => ({}))) as TokenAnswer;
  if (!res.ok || !out.access_token) throw new Error(out.error || `Google answered ${res.status}`);
  return out;
}

function page(title: string, text: string, status = 200) {
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head><body style="font-family:system-ui,sans-serif;max-width:28rem;margin:4rem auto;padding:0 1.25rem;line-height:1.5;color:#222"><h1 style="font-size:1.25rem">${title}</h1><p>${text}</p><script>try{window.opener&&window.opener.postMessage({atlas:"google-photos"},"*");setTimeout(function(){window.close()},1200)}catch(e){}</script></body></html>`;
  return new Response(html, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}

/** Where Google sends you back: keep the link, then back to the app. */
export async function handleCallback(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const state = url.searchParams.get("state") ?? "";
  const code = url.searchParams.get("code") ?? "";
  const { getSql } = await import("@/lib/db");
  const sql = await getSql();
  const rows = state
    ? await sql<{ user_id: string; native: boolean; created_at: string }>`delete from google_photos_states where state = ${state} returning user_id, native, created_at`
    : [];
  const row = rows[0];
  const back = (ok: boolean) => (row?.native ? Response.redirect(`${NATIVE_SCHEME}://auth/google-photos?ok=${ok ? 1 : 0}`, 302) : null);
  if (!row || Date.now() - new Date(row.created_at).getTime() > STATE_MS) {
    return page("That link has expired", "Go back to The American Atlas and try connecting Google Photos again.", 400);
  }
  const keys = photosKeys();
  if (!code || !keys) return back(false) ?? page("Not connected", "Google Photos wasn't connected. You can close this tab and try again.", 400);
  try {
    const got = await tokenCall({
      code,
      client_id: keys.id,
      client_secret: keys.secret,
      redirect_uri: redirectUri(url.origin),
      grant_type: "authorization_code",
    });
    const expires = new Date(Date.now() + Math.max(60, (got.expires_in ?? 3600) - 60) * 1000).toISOString();
    await sql`
      insert into google_photos_links (user_id, access_token, refresh_token, expires_at)
      values (${row.user_id}, ${got.access_token!}, ${got.refresh_token ?? null}, ${expires})
      on conflict (user_id) do update set access_token = excluded.access_token,
        refresh_token = coalesce(excluded.refresh_token, google_photos_links.refresh_token),
        expires_at = excluded.expires_at, updated_at = now()
    `;
  } catch {
    return back(false) ?? page("Not connected", "Google didn't finish connecting. You can close this tab and try again.", 502);
  }
  return back(true) ?? page("Google Photos connected", "You can close this tab and go back to The American Atlas.");
}

/** A working access token for this person, refreshed when it's about to run out; null when not linked. */
export async function accessToken(sql: Sql, userId: string): Promise<string | null> {
  const rows = await sql<{ access_token: string; refresh_token: string | null; expires_at: string }>`
    select access_token, refresh_token, expires_at from google_photos_links where user_id = ${userId}
  `;
  const row = rows[0];
  if (!row) return null;
  if (new Date(row.expires_at).getTime() > Date.now() + 30_000) return row.access_token;
  const keys = photosKeys();
  if (!row.refresh_token || !keys) return null;
  try {
    const got = await tokenCall({ refresh_token: row.refresh_token, client_id: keys.id, client_secret: keys.secret, grant_type: "refresh_token" });
    const expires = new Date(Date.now() + Math.max(60, (got.expires_in ?? 3600) - 60) * 1000).toISOString();
    await sql`update google_photos_links set access_token = ${got.access_token!}, expires_at = ${expires}, updated_at = now() where user_id = ${userId}`;
    return got.access_token!;
  } catch {
    // Revoked at Google's end (or the key changed): forget the link so the app offers to connect again.
    await sql`delete from google_photos_links where user_id = ${userId}`;
    return null;
  }
}

export async function picker<T>(token: string, path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${PICKER_URL()}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(20_000),
  });
  if (res.status === 401 || res.status === 403) throw new Error("Google Photos needs connecting again.");
  if (!res.ok) throw new Error(`Google Photos answered ${res.status}.`);
  return (res.status === 204 ? {} : await res.json()) as T;
}

/** Photo addresses from the picker only: Google's own photo host, or the test stand-in. */
export function mediaAllowed(baseUrl: string) {
  try {
    const url = new URL(baseUrl);
    if (url.protocol === "https:" && url.hostname.endsWith(".googleusercontent.com")) return true;
    const override = env("GOOGLE_PHOTOS_PICKER_URL");
    return Boolean(override && url.origin === new URL(override).origin);
  } catch {
    return false;
  }
}
