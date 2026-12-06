/**
 * A $TICKER tapped in a chat (or in a Critter post sent to one): the stock's sheet from the
 * Exchange, to look at and trade, over the chat. Loaded only when one's tapped.
 */
import { useEffect, useState } from "react";
import { TickerSheet, useHoldings, useNow } from "@/components/hunt-exchange";
import type { HuntBag } from "@/lib/hunt";

export default function ChatTicker({ sym, onClose }: { sym: string; onClose: () => void }) {
  const [bag, setBag] = useState<HuntBag | null>(null);
  useEffect(() => {
    let live = true;
    void import("@/lib/hunt")
      .then(({ huntBag }) => huntBag())
      .then((b) => live && setBag(b))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  const now = useNow();
  const holdings = useHoldings(bag, now);
  return <TickerSheet sym={sym} holdings={holdings} onSold={(_, next) => next && setBag(next)} onClose={onClose} />;
}
