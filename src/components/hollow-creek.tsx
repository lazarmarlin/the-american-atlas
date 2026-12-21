/**
 * Hollow Creek: the Hunt's town. Main Street is the drawing; each building opens a room, and each spot
 * in a room opens a screen the Hunt already has (Basecamp's tabs, the papers, the trail cams, the cards).
 * The phone and the backpack are always at the bottom, and Head out goes back to the map.
 * The places, rooms and what each action opens live in lib/hollow-creek.ts.
 */
import { SheetGrab, useSwipeDown } from "@/components/sheet-grab";
import { createPortal } from "react-dom";
import { lazy, Suspense, useEffect, useMemo, useState, useRef } from "react";
import { ArrowLeft, Armchair, Inbox as InboxIcon, Lock, ShoppingBag, Search, Signpost, Backpack, BookOpen, Camera, Cctv, ChefHat, FlaskConical, GraduationCap, IdCard, Map as MapIcon, Monitor, Newspaper, PawPrint, Smartphone, TrendingUp, Trophy, Wallet as WalletIcon, X } from "lucide-react";
import { Glyph } from "@/components/glyph";
import { StationTab } from "@/components/hunt-station";
import { goToScreen } from "@/components/screen-tabs";
import { Talk } from "@/components/talk";
import { SoundToggle } from "@/components/sound-toggle";
import * as sfx from "@/lib/sfx";
import { TEST_APP, WINDOW_MS } from "@/lib/cryptids";
import { useWalkthrough, Walkthrough } from "@/components/hollow-walkthrough";
import { InkIcon } from "@/components/hunt-journal";
import { RoadPlanner } from "@/components/road-planner";
import { TipCard } from "@/components/tip-card";
import { useBackClose } from "@/lib/sheet-back";
import { ADDED_BUILDINGS, homeOf, MAIN_STREET, PLACES, placeBadge, placeOpen, portraitOf, townFirst, voiceOf, type GameId, type HollowCounts, type HollowGo, type HollowPlace, type HollowRoom, type HollowSpot } from "@/lib/hollow-creek";
import type { HuntBag } from "@/lib/hunt";

const LongRoad = lazy(() => import("@/components/long-road"));
const HollowGame = lazy(() => import("@/components/hollow-games"));

const PAPER = "#f5eede";
const INK = "#2a2620";
const MUTED = "#6b6455";
const LINE = "#d6ccb6";
const GOLD = "#e2b15a";

/** "Thursday evening": the town's clock is your clock. */
/** A spot near you with something out this window. */
export type OutThere = { name: string; kind: string; miles: number; until: number; lat: number; lon: number };
/** The forecast: what's at a spot near you in a window, now or up to 8 hours on. */
export type Forecast = { window: number; from: number; until: number; spot: string; tile: string; held: boolean; name: string; kind: string; miles: number; creature: string; tier: string; gear: string[]; sure: boolean };

function whenNow(d = new Date()) {
  const h = d.getHours();
  const part = h < 5 ? "night" : h < 12 ? "morning" : h < 17 ? "afternoon" : h < 20 ? "evening" : "night";
  return { words: `${d.toLocaleDateString(undefined, { weekday: "long" })} ${part}`, dark: h >= 20 || h < 6, dusk: h >= 17 && h < 20 };
}

function Badge({ n, small = false }: { n: number; small?: boolean }) {
  if (!n) return null;
  return (
    <span className={"inline-flex items-center justify-center rounded-full bg-[#e23d2b] px-1.5 font-semibold text-[#fff8f2] " + (small ? "h-[18px] min-w-[18px] text-[12px]" : "h-5 min-w-5 text-[12px]")}>
      {n > 99 ? "99+" : n}
    </span>
  );
}

/** The wooden bar along the bottom (in town, and under the hunt card outside). */
const WOOD = { background: "linear-gradient(#6b4a2a, #543820)", boxShadow: "inset 0 2px 0 #8a6a44, inset 0 4px 0 rgba(0,0,0,.18), 0 -3px 10px rgba(74,48,24,.25)" };

/** What the phone's badge counts: the kinds of thing waiting for you (its Inbox's lines), not every card pack. */
const waiting = (c: HollowCounts) => [c.papers, c.cams, c.cards, c.dish, c.repairs].filter((n) => (n ?? 0) > 0).length;

/** The backpack or the phone, on the bar. */
function PocketButton({ which, counts, onClick }: { which: "pack" | "phone"; counts: HollowCounts; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex w-16 flex-col items-center gap-0.5 text-xs">
      <span className="relative grid size-12 place-items-center rounded-full bg-[#f8f2e3] text-[#2a2620]" style={{ boxShadow: "0 0 0 2px #c08a2c, 0 2px 0 #3a2616" }}>
        {which === "pack" ? <InkIcon name="bag" size={28} /> : <Smartphone className="size-6" aria-hidden />}
        {which === "phone" ? (
          <span className="absolute -top-1 -right-1">
            <Badge n={waiting(counts)} small />
          </span>
        ) : null}
      </span>
      {which === "pack" ? "Backpack" : "Phone"}
    </button>
  );
}

/**
 * Outside, the same bar as in town: your backpack and your phone go everywhere, and the middle
 * button takes you back to town. Their sheets open over the map.
 */
export function OutsideBar({ counts, cash, level, onTown, onGo }: { counts: HollowCounts; cash: number | null; level: { level: number; rank: string }; onTown: () => void; onGo: (g: Exclude<HollowGo, { to: "reveal" }>) => void }) {
  const [sheet, setSheet] = useState<"phone" | "pack" | null>(null);
  useBackClose(() => setSheet(null), Boolean(sheet));
  return (
    <>
      <nav aria-label="Backpack, town and phone" className="pointer-events-auto mt-2 flex w-full max-w-md items-center justify-between gap-3 rounded-[22px] px-3 py-2 text-[#f5eede]" style={WOOD}>
        <PocketButton which="pack" counts={counts} onClick={() => (sfx.swoosh(), setSheet("pack"))} />
        <button type="button" onClick={onTown} className="flex h-[52px] flex-1 items-center justify-center gap-2 rounded-full bg-[#8a3b2e] text-base font-semibold text-[#fff8f2]" style={{ boxShadow: "0 0 0 2px #c08a2c, 0 3px 0 #3a2616" }}>
          <Signpost className="size-5" aria-hidden /> Into town
        </button>
        <PocketButton which="phone" counts={counts} onClick={() => (sfx.swoosh(), setSheet("phone"))} />
      </nav>
      {sheet ? (
        <div className="journal hollow-paper pointer-events-auto fixed inset-0 z-[64]">
          <Sheet title={sheet === "phone" ? "Your phone" : "Your backpack"} onClose={() => setSheet(null)}>
            {sheet === "phone" ? <PhoneApps cash={cash} counts={counts} onGo={onGo} /> : <PackItems level={level} counts={counts} onGo={onGo} />}
          </Sheet>
        </div>
      ) : null}
    </>
  );
}
