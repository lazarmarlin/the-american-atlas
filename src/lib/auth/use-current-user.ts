import { useEffect, useMemo, useSyncExternalStore } from "react";
import { authClient, authEnabled } from "./client";

/** Normalized user shape used across the app, auth on or off. */
export type AppUser = {
  id: string;
  displayName: string | null;
  primaryEmail: string | null;
  profileImageUrl: string | null;
  /** True when this is the sandbox/dev fallback (auth not configured). */
  isDevFallback: boolean;
};

/**
 * Stable fallback user, used ONLY when auth is disabled
 * (`VITE_AUTH_ENABLED=false`, the shipped default). With auth on, the sandbox
 * live preview does real sign-in via the baked preview client. Its id is
 * `"dev-user"` — the SAME id `verify.server.ts` returns server-side — so per-user
 * rows written in that mode belong to one consistent owner.
 */
export const DEV_USER: AppUser = {
  id: "dev-user",
  displayName: "Dev User",
  primaryEmail: "dev@example.com",
  profileImageUrl: null,
  isDevFallback: true,
};

/** `useCurrentUserState()` result: the user plus the session-loading flag. */
export type CurrentUserState = {
  /** The user — `null` BOTH while the session loads and when signed out. */
  user: AppUser | null;
  /** True while the session is still resolving — don't treat `user: null` as signed out yet. */
  isPending: boolean;
};

const DEV_STATE: CurrentUserState = { user: DEV_USER, isPending: false };

/**
 * Current user + loading state. Same behavior in live preview and when deployed:
 *   - Auth enabled -> the real signed-in user; `user` is `null` while
 *                            the session resolves (`isPending: true`) and when
 *                            signed out (`isPending: false`). Session comes from
 *                            Better Auth `useSession()` → `/api/auth/get-session`
 *                            (cookie when deployed; bearer in live preview).
 *   - Auth disabled (`VITE_AUTH_ENABLED=false`) -> `DEV_USER`, never pending.
 *
 * Protect a route by waiting out `isPending` before acting on `user` —
 * redirecting on `user: null` alone bounces signed-in visitors to sign-in on
 * every hard reload:
 *
 *   import { RedirectToSignIn } from "@/lib/auth/gates";
 *   const { user, isPending } = useCurrentUserState();
 *   if (isPending) return null;              // still resolving — don't redirect yet
 *   if (!user) return <RedirectToSignIn />;  // definitely signed out
 *
 * `authEnabled` is a module-level constant fixed at load, so the guarded hook
 * call keeps a stable hook order across every render of a given component.
 */
export function useCurrentUserState(): CurrentUserState {
  if (!authEnabled) return DEV_STATE;
  // eslint-disable-next-line react-hooks/rules-of-hooks -- authEnabled is constant for the app's lifetime
  return useSessionUserState();
}

/**
 * The last user the server confirmed, kept on this device. A bad connection shouldn't look like a
 * sign-out: when the session check can't reach the server (offline, a timeout, a 5xx), you stay
 * signed in as this user until the server itself says there's no session. Cleared by `signOut()`.
 */
const LAST_USER_KEY = "atlas.last-user";
type Cached = { id: string; name: string | null; email: string | null; image: string | null };
function rawLastUser(): string | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage.getItem(LAST_USER_KEY);
  } catch {
    return null;
  }
}
const noSubscribe = () => () => {};
const onServer = () => null;
function parseLastUser(raw: string | null): Cached | null {
  try {
    const v = raw ? (JSON.parse(raw) as Cached) : null;
    return v && typeof v.id === "string" ? v : null;
  } catch {
    return null;
  }
}
export function writeLastUser(v: Cached | null) {
  try {
    if (v) window.localStorage.setItem(LAST_USER_KEY, JSON.stringify(v));
    else window.localStorage.removeItem(LAST_USER_KEY);
  } catch {
    /* not kept */
  }
}

function useSessionUserState(): CurrentUserState {
  const { data, isPending, error, refetch } = authClient.useSession();
  const live = data?.user;
  // What the server said, when it said it: a user, or (answering fine) nobody.
  useEffect(() => {
    if (live) writeLastUser({ id: live.id, name: live.name ?? null, email: live.email ?? null, image: live.image ?? null });
    else if (!isPending && !error && data === null) writeLastUser(null);
  }, [live?.id, live?.name, live?.email, live?.image, isPending, error, data]); // eslint-disable-line react-hooks/exhaustive-deps
  // Couldn't reach the server: try again, backing off, until it answers (coming back online also retries).
  const unreachable = Boolean(error) && (error as { status?: number }).status !== 401;
  useEffect(() => {
    if (!unreachable) return;
    let tries = 0;
    let t = 0;
    const again = () => {
      t = window.setTimeout(() => {
        tries += 1;
        void refetch?.();
        again();
      }, Math.min(60_000, 3000 * 2 ** tries));
    };
    again();
    return () => window.clearTimeout(t);
  }, [unreachable, refetch]);
  // No answer yet, or no answer at all: the last confirmed user, if there is one.
  // Read after hydration (the server never has it), so the first render matches the server's.
  const lastRaw = useSyncExternalStore(noSubscribe, rawLastUser, onServer);
  const cached = !live && (isPending || unreachable) ? parseLastUser(lastRaw) : null;
  const id = live?.id ?? cached?.id;
  const displayName = live ? (live.name ?? null) : (cached?.name ?? null);
  const primaryEmail = live ? (live.email ?? null) : (cached?.email ?? null);
  const profileImageUrl = live ? (live.image ?? null) : (cached?.image ?? null);
  const user = useMemo<AppUser | null>(
    () => (id ? { id, displayName, primaryEmail, profileImageUrl, isDevFallback: false } : null),
    [id, displayName, primaryEmail, profileImageUrl],
  );
  const pending = isPending && !cached;
  return useMemo(() => ({ user, isPending: pending }), [user, pending]);
}

/**
 * Convenience view of `useCurrentUserState().user` for display (e.g.
 * `user?.displayName ?? "Guest"`). NOTE: `null` means *loading OR signed out* —
 * for redirects/guards use `useCurrentUserState()` and check `isPending`.
 */
export function useCurrentUser(): AppUser | null {
  return useCurrentUserState().user;
}
