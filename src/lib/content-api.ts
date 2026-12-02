/**
 * Live content for phones (content.ts): what's live now and links to its pictures, plus the admin
 * side: publish a pack or a picture straight to R2 from the app (no build, no app update), and take
 * one down again. Admins are the emails in the server setting ADMIN_EMAILS.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { checkPack, IMAGE_NAME, imageKey, packKey, PACK_KINDS, type LiveBundle, type Manifest, type PackKind } from "@/lib/content";

/** Admins: the emails in the server setting ADMIN_EMAILS (comma-separated), as for the economy (bounty.ts). */
async function admin(userId: string) {
  const { getSql } = await import("@/lib/db");
  const { env } = await import("@/lib/env.server");
  const list = (env("ADMIN_EMAILS") ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  const sql = await getSql();
  const rows = list.length ? await sql<{ email: string }>`select email from "user" where id = ${userId}` : [];
  if (!list.includes(String(rows[0]?.email ?? "").toLowerCase())) throw new Error("Admins only.");
}
async function hashOf(bytes: Uint8Array) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as unknown as ArrayBuffer));
  return [...d.slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** What's live, unless the phone already has this version. */
export const liveContent = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ v: Number(((input ?? {}) as { v?: unknown }).v ?? -1) }))
  .handler(async ({ data }): Promise<LiveWire | { same: true; v: number }> => {
    const { liveBundle } = await import("@/lib/content.server");
    const bundle = await liveBundle();
    if (bundle.v === data.v) return { same: true, v: bundle.v };
    return { v: bundle.v, packs: bundle.packs.map((p) => ({ id: p.id, kind: p.kind, json: JSON.stringify(p.body) })), images: bundle.images, replace: bundle.replace ?? [] };
  });

/** The bundle as it travels: each pack's body as JSON text. */
export type LiveWire = { v: number; packs: { id: string; kind: PackKind; json: string }[]; images: Record<string, string>; replace: string[] };
export const fromWire = (w: LiveWire): LiveBundle => ({ v: w.v, images: w.images, replace: w.replace, packs: w.packs.map((p) => ({ id: p.id, kind: p.kind, body: JSON.parse(p.json) as unknown })) });

/** Signed links for live pictures (the phone downloads each once and keeps it). */
export const liveImageLinks = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const names = ((input ?? {}) as { names?: unknown }).names;
    return { names: (Array.isArray(names) ? names : []).map(String).filter((n) => IMAGE_NAME.test(n)).slice(0, 60) };
  })
  .handler(async ({ data }) => {
    const { liveBundle } = await import("@/lib/content.server");
    const { linkTo } = await import("@/lib/files.server");
    const { images } = await liveBundle();
    const out: Record<string, { v: string; url: string }> = {};
    for (const name of data.names) if (images[name]) out[name] = { v: images[name]!, url: await linkTo(imageKey(name, images[name]!)) };
    return out;
  });

// --- Admin

export type LiveAdmin = { admin: boolean; on?: boolean; v?: number; packs?: { id: string; kind: PackKind; src: string; at: number }[]; images?: { name: string; src: string }[] };

/** The manifest, for the admin screen ({ admin: false } for everyone else). */
export const liveAdmin = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<LiveAdmin> => {
    try {
      await admin(context.userId);
    } catch {
      return { admin: false };
    }
    const { filesOn } = await import("@/lib/files.server");
    if (!filesOn()) return { admin: true, on: false };
    const { readManifest } = await import("@/lib/content.server");
    const m = await readManifest();
    return {
      admin: true,
      on: true,
      v: m.v,
      packs: m.packs.map((p) => ({ id: p.id, kind: p.kind, src: p.src, at: p.at })).sort((a, b) => b.at - a.at),
      images: Object.entries(m.images)
        .filter(([, i]) => i.src === "admin")
        .map(([name, i]) => ({ name, src: i.src })),
    };
  });

/** Check a pack without publishing it. */
export const checkLivePack = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => readPack(input))
  .handler(async ({ context, data }) => {
    await admin(context.userId);
    return checkPack(data.kind, data.body);
  });

function readPack(input: unknown) {
  const r = (input ?? {}) as { kind?: unknown; name?: unknown; json?: unknown };
  const kind = String(r.kind ?? "") as PackKind;
  if (!(PACK_KINDS as readonly string[]).includes(kind)) throw new Error("Pick what kind of content it is.");
  const name = String(r.name ?? "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50);
  if (!name) throw new Error("Give it a name.");
  const json = String(r.json ?? "");
  if (json.length > 400_000) throw new Error("That's too big for one pack: split it up.");
  let body: unknown;
  try {
    body = JSON.parse(json);
  } catch (e) {
    throw new Error(`That isn't valid JSON (${e instanceof Error ? e.message.split("\n")[0] : "it doesn't parse"}).`);
  }
  return { kind, name, body };
}

async function edit(change: (m: Manifest) => void) {
  const { readManifest, writeManifest } = await import("@/lib/content.server");
  const m = await readManifest();
  change(m);
  m.v = Math.max(Date.now(), m.v + 1);
  await writeManifest(m);
  return m;
}

/** Publish (or replace) a pack: live on phones within a few minutes. */
export const publishLivePack = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => readPack(input))
  .handler(async ({ context, data }) => {
    await admin(context.userId);
    const { problems, count } = checkPack(data.kind, data.body);
    if (problems.length) throw new Error(`Not published. ${problems.length} problem${problems.length === 1 ? "" : "s"}: ${problems.slice(0, 5).join("; ")}`);
    if (!count) throw new Error("There's nothing in it.");
    const text = JSON.stringify(data.body);
    const bytes = new TextEncoder().encode(text);
    const h = await hashOf(bytes);
    const { writeBytes } = await import("@/lib/files.server");
    await writeBytes(packKey(h), bytes, "application/json");
    const id = `admin/${data.kind}/${data.name}`;
    const m = await edit((m) => {
      m.packs = [...m.packs.filter((p) => p.id !== id), { id, kind: data.kind, h, src: "admin", at: Date.now() }];
    });
    return { id, count, v: m.v };
  });

/** Publish a picture (a webp data URL), named the way the game asks for it (cast-luann, decor-…, ad-…). */
export const publishLiveImage = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const r = (input ?? {}) as { name?: unknown; data?: unknown };
    const name = String(r.name ?? "").trim().toLowerCase();
    if (!IMAGE_NAME.test(name) || name.length > 60) throw new Error("Name it like the game does: lowercase words joined by dashes, like cast-luann.");
    const m = /^data:image\/webp;base64,([A-Za-z0-9+/=]+)$/.exec(String(r.data ?? ""));
    if (!m) throw new Error("Send it as a webp picture.");
    if (m[1]!.length > 1_200_000) throw new Error("That picture's too big.");
    return { name, data: m[1]! };
  })
  .handler(async ({ context, data }) => {
    await admin(context.userId);
    const bytes = Uint8Array.from(atob(data.data), (c) => c.charCodeAt(0));
    const h = await hashOf(bytes);
    const { writeBytes } = await import("@/lib/files.server");
    await writeBytes(imageKey(data.name, h), bytes, "image/webp");
    const m = await edit((m) => {
      m.images = { ...m.images, [data.name]: { h, src: "admin" } };
    });
    return { name: data.name, v: m.v };
  });

/** Take down a pack or a picture the app published (the repo's go when they leave the repo). */
export const unpublishLive = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const r = (input ?? {}) as { id?: unknown; image?: unknown };
    return { id: r.id ? String(r.id) : null, image: r.image ? String(r.image) : null };
  })
  .handler(async ({ context, data }) => {
    await admin(context.userId);
    const m = await edit((m) => {
      if (data.id) m.packs = m.packs.filter((p) => p.id !== data.id || p.src !== "admin");
      if (data.image && m.images[data.image]?.src === "admin") delete m.images[data.image];
    });
    return { v: m.v };
  });
