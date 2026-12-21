/**
 * Your Bounty Bucks and film on the phone: loaded from the server, and a shot
 * comes off the film right away (the server is told, and has the last word).
 */
import { create } from "zustand";
import type { Wallet } from "@/lib/bounty";
import { petAlong, setKitLife, setLabels, setOwnedKit } from "@/lib/hunt-kit";
import { raccoonSave } from "@/lib/station";

type WalletState = {
  wallet: Wallet | null;
  set: (wallet: Wallet) => void;
  /** Where you'd sell from: your state now, and your local paper's name. */
  where: { state: string; paper: string };
  setWhere: (where: { state: string; paper: string }) => void;
};

export const useWallet = create<WalletState>((set) => ({
  wallet: null,
  set: (raw) => {
    // A server older than the app leaves new fields out: fill them in, so nothing reads undefined.
    const wallet: Wallet = {
      ...raw,
      kit: raw.kit ?? [],
      gear: raw.gear ?? {},
      prices: raw.prices ?? {},
      filmChart: raw.filmChart?.length ? raw.filmChart : [raw.filmBuy ?? 0, raw.filmBuy ?? 0],
      looks: raw.looks ?? ["red"],
      slabLook: raw.slabLook ?? "red",
      cred: raw.cred ?? 50,
      stations: raw.stations ?? ["tent"],
      station: raw.station ?? "tent",
      styles: raw.styles ?? {},
      sellPrices: raw.sellPrices ?? {},
    };
    // Kept on the phone, so the hunt opens with no signal.
    try {
      localStorage.setItem(WALLET_KEY, JSON.stringify(raw));
    } catch {
      /* not kept */
    }
    setOwnedKit(wallet.kit);
    setLabels(raw.brands);
    setKitLife(raw.kitLife);
    set({ wallet });
  },
  where: { state: "", paper: "" },
  setWhere: (where) => set({ where }),
}));

let loading: Promise<Wallet | null> | null = null;
const WALLET_KEY = "hunt-wallet-kept";
/** The wallet last seen, for no signal. */
function keptWallet(): Wallet | null {
  try {
    const raw = localStorage.getItem(WALLET_KEY);
    return raw ? (JSON.parse(raw) as Wallet) : null;
  } catch {
    return null;
  }
}

export function loadWallet(): Promise<Wallet | null> {
  loading ??= import("@/lib/bounty")
    .then(({ myWallet }) => myWallet())
    .then((w) => {
      useWallet.getState().set(w);
      return w;
    })
    .catch(() => {
      // No signal: the one kept on the phone.
      if (!useWallet.getState().wallet) {
        const kept = keptWallet();
        if (kept) useWallet.getState().set(kept);
      }
      return useWallet.getState().wallet;
    })
    .finally(() => {
      loading = null;
    });
  return loading;
}

/** Film for one shot: false when there's none (or it isn't known yet and the server says none). */
export async function takeShot(): Promise<boolean> {
  const w = useWallet.getState().wallet ?? (await loadWallet());
  if (!w) return true; // No connection: the shot happens; the catch needs the server anyway.
  if (w.film <= 0) return false;
  // A raccoon along (fed): now and then a shot doesn't use film.
  const coon = petAlong("raccoon");
  if (coon && Math.random() < raccoonSave(coon)) return true;
  useWallet.getState().set({ ...w, film: w.film - 1 });
  void import("@/lib/bounty")
    .then(({ spendFilm }) => spendFilm())
    .then((r) => {
      const now = useWallet.getState().wallet;
      if (now) useWallet.getState().set({ ...now, film: r.film });
    })
    .catch(async (err) => {
      // No signal: the roll's used on the phone, and the server hears later (field-log.ts).
      const { noSignal, addNote } = await import("@/lib/field-log");
      if (noSignal(err)) await addNote({ kind: "film", at: Date.now(), label: "Used a shot of film", data: {} });
    });
  return true;
}
