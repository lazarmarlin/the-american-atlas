/**
 * Star Route, the freight and mail game (test app only for now). The game is a plain page of its own in
 * public/star-route, shown full screen in a frame. It asks for your home and where you've been through
 * window.starRoute, draws its map from the Atlas's files on the phone, and keeps its own save. Nothing it
 * does changes your Atlas.
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft } from "lucide-react";
import { loadCounties, type StateInfo } from "@/lib/atlas-model";
import { countyContaining } from "@/lib/counties";
import { loadHome, useHome } from "@/lib/home-store";
import type { Mark } from "@/lib/marks";
import { useBackClose } from "@/lib/sheet-back";

type StarRouteData = {
  home: { lat: number; lon: number } | null;
  /** Every county you have, with the last day you were there ("" when nobody wrote it down). */
  last: Record<string, string>;
  /** Census ids of the towns you've collected. */
  towns: string[];
  /** Airports, by their four letters (KBNA). */
  air: string[];
};
declare global {
  interface Window {
    starRoute?: () => Promise<StarRouteData>;
  }
}

/** Your home, kept on this phone so the game still opens with no signal. */
const HOME_KEY = "star-route-home";
const RECENT = 45 * 864e5;

function lastDay(mark: Mark) {
  const days = [mark.visitedOn, ...mark.visits.map((v) => v.visitedOn)].filter((d): d is string => /^\d{4}-\d\d-\d\d/.test(d ?? ""));
  const latest = days.sort().at(-1)?.slice(0, 10);
  if (latest) return latest;
  return mark.addedAt ? new Date(mark.addedAt).toLocaleDateString("en-CA") : "";
}

async function gather(marks: Mark[], states: StateInfo[]): Promise<StarRouteData> {
  await loadHome();
  const saved = useHome.getState().home;
  let home = saved?.at ? { lat: saved.at.lat, lon: saved.at.lon } : null;
  try {
    if (home) localStorage.setItem(HOME_KEY, JSON.stringify(home));
    // null: the server couldn't be asked. A home that was taken away comes back as one without a spot.
    else if (!saved) home = JSON.parse(localStorage.getItem(HOME_KEY) ?? "null");
    else localStorage.removeItem(HOME_KEY);
  } catch {
    /* fine */
  }
  const last: Record<string, string> = {};
  const been = (id: string, day: string) => {
    if (last[id] === undefined || day > last[id]) last[id] = day;
  };
  const towns: string[] = [];
  const air: string[] = [];
  for (const m of marks) {
    if (m.id.startsWith("county:")) been(m.id, lastDay(m));
    else if (m.id.startsWith("p:town:")) towns.push(m.id.split(":")[3] ?? "");
    else if (m.id.startsWith("p:airport:")) air.push(m.id.split(":")[3] ?? "");
  }
  // Any place you've been to lately means you were in its county.
  for (const m of marks) {
    if (m.id.startsWith("county:") || m.lat == null || m.lon == null) continue;
    const { lat, lon } = m;
    const day = lastDay(m);
    if (!day || Date.now() - Date.parse(day) > RECENT) continue;
    for (const s of states) {
      if (lon < s.w || lon > s.e || lat < s.s || lat > s.n) continue;
      const county = countyContaining(lat, lon, await loadCounties(s.abbr));
      if (county) {
        been(county.id, day);
        break;
      }
    }
  }
  return { home, last, towns, air };
}

export default function StarRoute({ marks, states, onClose }: { marks: Mark[]; states: StateInfo[]; onClose: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const latest = useRef({ marks, states });
  latest.current = { marks, states };
  const [ready, setReady] = useState(false);
  useEffect(() => {
    window.starRoute = () => gather(latest.current.marks, latest.current.states);
    setReady(true);
    return () => {
      delete window.starRoute;
    };
  }, []);
  // Back closes what's open in the game first, then the game.
  useBackClose(() => {
    const open = [...(frame.current?.contentDocument?.querySelectorAll<HTMLDialogElement>("dialog[open]") ?? [])].at(-1);
    if (open && !["start", "bust", "tele"].includes(open.id)) open.close();
    else onClose();
  });
  return createPortal(
    <section role="dialog" aria-label="Star Route" className="fixed inset-0 z-[90] flex flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]" style={{ background: "#3a1b24", color: "#fff6dc" }}>
      <header className="flex h-11 shrink-0 items-center px-2">
        <button type="button" onClick={onClose} className="flex h-11 items-center gap-1 px-2 text-sm font-medium">
          <ChevronLeft className="size-4" aria-hidden="true" />
          Back to the Atlas
        </button>
      </header>
      {ready ? <iframe ref={frame} src="/star-route/index.html" title="Star Route" className="min-h-0 w-full flex-1 border-0" style={{ background: "#f4ead0" }} /> : null}
    </section>,
    document.body,
  );
}
