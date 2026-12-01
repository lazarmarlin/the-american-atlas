/**
 * The Exchange on the phone: the players' pushes on prices (fetched once a market day, kept on the
 * phone) and your stock holdings. `version` bumps when the pushes arrive, so prices redraw.
 */
import { create } from "zustand";
import { setDemand, type Demand } from "@/lib/exchange";
import { marketDay } from "@/lib/photo-market";
import type { Portfolio } from "@/lib/stocks";

const KEY = "exchange-demand";

type State = { version: number; portfolio: Portfolio | null; setPortfolio: (p: Portfolio) => void };
export const useExchange = create<State>((set) => ({
  version: 0,
  portfolio: null,
  setPortfolio: (portfolio) => set({ portfolio }),
}));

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
