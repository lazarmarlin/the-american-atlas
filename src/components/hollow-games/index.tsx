/**
 * Hollow Creek's game screens, opened from the town (lib/hollow-creek.ts: { to: "game", game }).
 * Each one is its place's own screen, drawn as the place, over the same data and server calls as
 * the classic Basecamp screens.
 */
import type { GameId, HollowGo } from "@/lib/hollow-creek";
import { TickerBoard } from "@/components/hollow-games/ticker-board";
import { Hardware } from "@/components/hollow-games/hardware";
import { Cheapskate } from "@/components/hollow-games/cheapskate";
import { ProShop } from "@/components/hollow-games/pro-shop";

export default function HollowGame({ id, onClose, onGo }: { id: GameId; onClose: () => void; onGo: (go: Exclude<HollowGo, { to: "reveal" }>) => void }) {
  switch (id) {
    case "exchange":
      return <TickerBoard onBack={onClose} onClassic={() => (onClose(), onGo({ to: "basecamp", tab: "money", key: "money", view: "markets", sub: "stocks" }))} />;
    case "hardware":
      return <Hardware onBack={onClose} />;
    case "cheapskate":
      return <Cheapskate onBack={onClose} />;
    case "proshop":
      return <ProShop onBack={onClose} />;
  }
}
