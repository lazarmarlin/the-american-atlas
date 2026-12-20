/**
 * Hollow Creek's game screens, opened from the town (lib/hollow-creek.ts: { to: "game", game }).
 * Each one is its place's own screen, drawn as the place, over the same data and server calls as
 * the classic Basecamp screens.
 */
import type { GameId, HollowGo } from "@/lib/hollow-creek";
import { TickerBoard } from "@/components/hollow-games/ticker-board";
import { PhoneStocks } from "@/components/hollow-games/phone-stocks";
import { Murkari } from "@/components/hollow-games/murkari";
import { Hardware } from "@/components/hollow-games/hardware";
import { Cheapskate } from "@/components/hollow-games/cheapskate";
import { ProShop } from "@/components/hollow-games/pro-shop";
import { JobBoard } from "@/components/hollow-games/job-board";
import { Corkboard } from "@/components/hollow-games/corkboard";
import { Kennels } from "@/components/hollow-games/kennels";
import { Notebook } from "@/components/hollow-games/notebook";
import { Computer } from "@/components/hollow-games/computer";
import { Catalog } from "@/components/hollow-games/catalog";
import { Reports } from "@/components/hollow-games/reports";
import { Wagers } from "@/components/hollow-games/wagers";
import { Darkroom } from "@/components/hollow-games/darkroom";

export default function HollowGame({ id, onClose, onGo }: { id: GameId; onClose: () => void; onGo: (go: Exclude<HollowGo, { to: "reveal" }>) => void }) {
  switch (id) {
    case "exchange":
      return <TickerBoard onBack={onClose} onClassic={() => (onClose(), onGo({ to: "basecamp", tab: "money", key: "money", view: "markets", sub: "stocks" }))} />;
    case "stocks":
      return <PhoneStocks onBack={onClose} />;
    case "murkari":
      return <Murkari onBack={onClose} />;
    case "hardware":
      return <Hardware onBack={onClose} />;
    case "cheapskate":
      return <Cheapskate onBack={onClose} />;
    case "proshop":
      return <ProShop onBack={onClose} />;
    case "jobs":
      return <JobBoard onBack={onClose} onWanted={() => (onClose(), onGo({ to: "basecamp", tab: "money", key: "money", view: "jobs", sub: "wanted" }))} />;
    case "corkboard":
      return <Corkboard onBack={onClose} />;
    case "kennels":
      return <Kennels onBack={onClose} />;
    case "notebook":
      return <Notebook onBack={onClose} />;
    case "computer":
      return <Computer onBack={onClose} />;
    case "catalog":
      return <Catalog onBack={onClose} />;
    case "reports":
      return <Reports onBack={onClose} />;
    case "wagers":
      return <Wagers onBack={onClose} />;
    case "darkroom":
      return <Darkroom onBack={onClose} onDesk={() => (onClose(), onGo({ to: "basecamp", tab: "money", key: "money", view: "friends" }))} />;
  }
}
