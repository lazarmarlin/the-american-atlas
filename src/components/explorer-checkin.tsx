/**
 * The safety check-in on screen (explorer-checkin.ts): on an explorer place's card, check in with a
 * friend (who, and how long you'll be), and save the map around it for no signal; while you're
 * checked in, a banner over the map with the time left, "I'm out, safe", and more time. The banner
 * sends where you are every couple of minutes.
 */
import { useEffect, useState } from "react";
import { create } from "zustand";
import { CloudDownload, ShieldCheck, TriangleAlert } from "lucide-react";
import type { Checkin } from "@/lib/explorer-checkin";
import type { FriendRow } from "@/lib/friends";

type Store = { checkin: Checkin | null; loaded: boolean; refresh: () => Promise<void>; set: (c: Checkin | null) => void };
export const useCheckin = create<Store>((set) => ({
  checkin: null,
  loaded: false,
  refresh: async () => {
    const { myCheckin } = await import("@/lib/explorer-checkin");
    set({ checkin: await myCheckin().catch(() => null), loaded: true });
  },
  set: (checkin) => set({ checkin, loaded: true }),
}));

const clock = (at: number) => new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
function left(at: number) {
  const m = Math.round((at - Date.now()) / 60_000);
  if (m <= 0) return `${-m} min overdue`;
  return m < 90 ? `in ${m} min` : `in ${Math.floor(m / 60)} h ${m % 60} min`;
}
const here = () =>
  new Promise<{ lat: number; lon: number } | null>((resolve) => {
    if (!("geolocation" in navigator)) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    );
  });

const DURATIONS: [number, string][] = [
  [30, "30 min"],
  [60, "1 hour"],
  [120, "2 hours"],
  [180, "3 hours"],
  [360, "6 hours"],
];

/** On the card: check in with a friend before you go in, and save the map around it. */
export function CheckinPanel({ place }: { place: { id: string; name: string; lat: number | null; lon: number | null } }) {
  const { checkin, set, refresh, loaded } = useCheckin();
  const [open, setOpen] = useState(false);
  const [friends, setFriends] = useState<FriendRow[] | null>(null);
  const [friend, setFriend] = useState<string | null>(null);
  const [minutes, setMinutes] = useState(60);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    if (!loaded) void refresh();
  }, [loaded, refresh]);
  useEffect(() => {
    if (!open || friends) return;
    void import("@/lib/friends").then(({ listFriends }) => listFriends().then((f) => {
      setFriends(f);
      if (f.length === 1) setFriend(f[0]!.id);
    })).catch(() => setFriends([]));
  }, [open, friends]);

  async function start() {
    if (!friend || busy || place.lat == null || place.lon == null) return;
    setBusy(true);
    setProblem(null);
    try {
      const { startCheckin } = await import("@/lib/explorer-checkin");
      set(await startCheckin({ data: { friendId: friend, placeId: place.id, placeName: place.name, lat: place.lat, lon: place.lon, minutes, zone: Intl.DateTimeFormat().resolvedOptions().timeZone } }));
      setOpen(false);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "That didn't go. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 grid gap-2" data-testid="checkin-panel">
      {checkin ? (
        <p className="flex items-start gap-2 rounded-xl bg-[#4fae7a]/12 px-3 py-2 text-sm">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-[#2f8a57]" aria-hidden="true" />
          <span>
            Checked in at <b>{checkin.placeName}</b> with {checkin.friendName}: out by {clock(checkin.dueAt)}. The banner over the map has I'm out and more time.
          </span>
        </p>
      ) : open ? (
        <div className="grid gap-2 rounded-xl border border-line bg-surface p-3" role="group" aria-label="Check in">
          <p className="text-sm">Pick a friend and when you'll be out. If you haven't checked out by then, they get where your phone was last.</p>
          {friends === null ? <p className="text-sm text-faint">Your friends…</p> : null}
          {friends && !friends.length ? <p className="text-sm text-muted">Add a friend first (Friends tab): check-ins go to a friend.</p> : null}
          {friends?.length ? (
            <div className="flex flex-wrap gap-1.5" aria-label="Who to tell">
              {friends.map((f) => (
                <button key={f.id} type="button" aria-pressed={friend === f.id} onClick={() => setFriend(f.id)} className={"h-8 rounded-full border px-3 text-sm " + (friend === f.id ? "border-ink bg-ink text-bg" : "border-line bg-bg")}>
                  {f.name}
                </button>
              ))}
            </div>
          ) : null}
          <div className="flex flex-wrap gap-1.5" aria-label="How long">
            {DURATIONS.map(([m, words]) => (
              <button key={m} type="button" aria-pressed={minutes === m} onClick={() => setMinutes(m)} className={"h-8 rounded-full border px-3 text-sm " + (minutes === m ? "border-ink bg-ink text-bg" : "border-line bg-bg")}>
                {words}
              </button>
            ))}
          </div>
          {problem ? <p className="text-xs text-[#b8473a]">{problem}</p> : null}
          <div className="flex gap-2">
            <button type="button" disabled={!friend || busy} onClick={() => void start()} className="h-10 rounded-full bg-ink px-4 text-sm font-semibold text-bg disabled:opacity-50">
              {busy ? "Checking in…" : `Check in: out by ${clock(Date.now() + minutes * 60_000)}`}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="h-10 rounded-full border border-line px-3 text-sm">
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className="flex h-10 items-center justify-center gap-2 rounded-full border border-line text-sm font-medium">
          <ShieldCheck className="size-4" /> Going in? Check in with a friend
        </button>
      )}
      {place.lat != null && place.lon != null ? <SaveArea id={place.id} name={place.name} lat={place.lat} lon={place.lon} /> : null}
    </div>
  );
}

/** Save the map around a place (street level, a few miles across) before the signal goes. */
function SaveArea({ id, name, lat, lon }: { id: string; name: string; lat: number; lon: number }) {
  const [maps, setMaps] = useState<typeof import("@/lib/offline-maps") | null>(null);
  useEffect(() => {
    void import("@/lib/offline-maps").then((m) => {
      setMaps(m);
      void m.useOfflineMaps.getState().load();
    });
  }, []);
  const store = maps?.useOfflineMaps;
  const [, tick] = useState(0);
  useEffect(() => store?.subscribe(() => tick((n) => n + 1)), [store]);
  if (!maps || !store) return null;
  const st = store.getState();
  const key = `area:${id}`;
  const saved = st.regions.find((r) => r.abbr === key);
  const saving = st.saving?.abbr === key ? st.saving : null;
  // About four miles each way.
  const box = { w: lon - 0.075, e: lon + 0.075, s: lat - 0.055, n: lat + 0.055 };
  return (
    <div data-testid="save-area">
      {saved ? (
        <p className="text-xs text-muted">The map around here is saved ({maps.formatBytes(saved.bytes)}): it'll draw with no signal.</p>
      ) : saving ? (
        <p className="text-xs text-muted">Saving the map around here… {saving.total ? Math.round((saving.done / saving.total) * 100) : 0}%</p>
      ) : (
        <button type="button" onClick={() => void st.saveArea(key, name, box)} className="flex h-9 w-full items-center justify-center gap-2 rounded-full border border-line text-xs">
          <CloudDownload className="size-4" /> Save the map around here for no signal
        </button>
      )}
      {st.error && !saving ? <p className="mt-1 text-xs text-[#b8473a]">{st.error}</p> : null}
    </div>
  );
}

/** Over the map while you're checked in: time left, I'm out, more time. Sends where you are every couple of minutes. */
export function CheckinBanner() {
  const { checkin, set, refresh, loaded } = useCheckin();
  const [, tick] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!loaded) void refresh();
  }, [loaded, refresh]);
  useEffect(() => {
    if (!checkin) return;
    const t = window.setInterval(() => tick((n) => n + 1), 30_000);
    // Where you are, now and every two minutes, so your friend gets a fresh "last seen".
    const ping = async () => {
      const at = await here();
      if (!at) return;
      const { pingCheckin } = await import("@/lib/explorer-checkin");
      set(await pingCheckin({ data: at }).catch(() => checkin));
    };
    void ping();
    const p = window.setInterval(() => void ping(), 120_000);
    return () => {
      window.clearInterval(t);
      window.clearInterval(p);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkin?.id]);
  if (!checkin) return null;
  const overdue = Date.now() > checkin.dueAt;
  async function out() {
    setBusy(true);
    try {
      const at = await here();
      const { endCheckin } = await import("@/lib/explorer-checkin");
      await endCheckin({ data: at ?? {} });
      set(null);
    } finally {
      setBusy(false);
    }
  }
  async function more() {
    setBusy(true);
    try {
      const { extendCheckin } = await import("@/lib/explorer-checkin");
      set(await extendCheckin({ data: { minutes: 30 } }));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div role="status" className={"pointer-events-auto rounded-2xl border px-3 py-2 text-sm shadow-lg " + (overdue ? "border-[#e8705f] bg-[#fbe6e2] text-[#7a2a20]" : "border-line bg-surface")} data-testid="checkin-banner">
      <p className="flex items-start gap-2">
        {overdue ? <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> : <ShieldCheck className="mt-0.5 size-4 shrink-0 text-[#2f8a57]" aria-hidden="true" />}
        <span className="min-w-0">
          {overdue ? (
            <>
              <b>You're overdue at {checkin.placeName}.</b> {checkin.alerted ? `${checkin.friendName} has been told where your phone was last.` : `${checkin.friendName} is about to be told.`} If you're OK, check out.
            </>
          ) : (
            <>
              Checked in at <b>{checkin.placeName}</b>: out by {clock(checkin.dueAt)} ({left(checkin.dueAt)}). {checkin.friendName} hears if you don't check out.
            </>
          )}
        </span>
      </p>
      <div className="mt-2 flex gap-2">
        <button type="button" disabled={busy} onClick={() => void out()} className="h-9 flex-1 rounded-full bg-ink text-sm font-semibold text-bg disabled:opacity-60">
          I'm out, safe
        </button>
        <button type="button" disabled={busy} onClick={() => void more()} className="h-9 rounded-full border border-line bg-bg px-3 text-sm disabled:opacity-60">
          +30 min
        </button>
      </div>
    </div>
  );
}
