/**
 * The Exchange on the phone: the players' pushes on prices (fetched once a market day, kept on the
 * phone) and your stock holdings. `version` bumps when the pushes arrive, so prices redraw.
 */
import { create } from "zustand";
import { setDemand, type Demand } from "@/lib/exchange";
import { marketDay } from "@/lib/photo-market";
import type { Portfolio, Tax } from "@/lib/stocks";
import type { Sales } from "@/lib/bounty";

const KEY = "exchange-demand";

/** The Bureau's notice: you hit an item's daily limit. */
export type Notice = { item: string; limit: number; sold: number };
type State = {
  version: number;
  portfolio: Portfolio | null;
  setPortfolio: (p: Portfolio) => void;
  sales: Sales | null;
  notice: Notice | null;
  setNotice: (n: Notice | null) => void;
  /** The wealth tax, if one's owed or being waited out. */
  tax: Tax | null;
};
export const useExchange = create<State>((set) => ({
  version: 0,
  portfolio: null,
  setPortfolio: (portfolio) => set({ portfolio }),
  sales: null,
  notice: null,
  setNotice: (notice) => set({ notice }),
  tax: null,
}));

export async function loadTax() {
  try {
    const { myTax } = await import("@/lib/stocks");
    useExchange.setState({ tax: await myTax() });
  } catch {
    /* offline */
  }
}

export async function loadSales() {
  try {
    const { mySales } = await import("@/lib/bounty");
    useExchange.setState({ sales: await mySales() });
  } catch {
    /* offline */
  }
}

/** An error from a sale: the Bureau's notice (shown as a pop-up), or null if it's some other error. */
export function bureauNotice(err: unknown): Notice | null {
  const msg = err instanceof Error ? err.message : String(err);
  const m = /FBRO:(\{.*\})/.exec(msg);
  if (!m) return null;
  try {
    return JSON.parse(m[1]!) as Notice;
  } catch {
    return null;
  }
}

function apply(demand: Demand) {
  setDemand(demand);
  useExchange.setState((s) => ({ version: s.version + 1 }));
}

let loading: Promise<void> | null = null;
let loadingDay = -1;
/** Today's pushes: from the phone if it has today's, else from the server (once a day). */
export function loadDemand(): Promise<void> {
  const today = marketDay();
  if (loading && loadingDay === today) return loading;
  loadingDay = today;
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "null") as { day: number; demand: Demand } | null;
    if (kept?.demand) apply(kept.demand);
    if (kept?.day === today) return (loading = Promise.resolve());
  } catch {
    /* fetch it */
  }
  loading = import("@/lib/stocks")
    .then(({ marketDemand }) => marketDemand())
    .then((r) => {
      apply(r.demand);
      try {
        localStorage.setItem(KEY, JSON.stringify(r));
      } catch {
        /* fine */
      }
    })
    .catch(() => {
      loading = null;
    });
  return loading;
}

export async function loadPortfolio() {
  try {
    const { myPortfolio } = await import("@/lib/stocks");
    useExchange.getState().setPortfolio(await myPortfolio());
  } catch {
    /* signed out or offline */
  }
}

// Share alerts (share-alerts.ts) follow your holdings: rescheduled whenever they change.
let lastHeld = "";
useExchange.subscribe((s) => {
  const held = (s.portfolio?.holdings ?? []).map((h) => ({ sym: h.sym, shares: h.shares }));
  const key = JSON.stringify(held);
  if (!s.portfolio || key === lastHeld) return;
  lastHeld = key;
  void import("@/lib/share-alerts").then(({ scheduleShareAlerts }) => scheduleShareAlerts(held)).catch(() => {});
});
