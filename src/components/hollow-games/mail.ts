/**
 * Mail order, on the phone: what's on its way to your porch (kept here so the computer, the catalog
 * and the station all show the same), ordering, and collecting what's come.
 */
import { create } from "zustand";
import type { MailLine } from "@/lib/bounty";
import { useWallet } from "@/lib/hunt-wallet";
import { isKit, itemOf, kindName, lower, shortName, type Kind, type Make } from "@/components/hollow-games/shop-data";

export const useMail = create<{ mail: MailLine[] | null; set: (m: MailLine[]) => void; /** What the last collection handed over, until it's been shown. */ porch: { came: string[]; waiting: string[] } | null; clearPorch: () => void }>((set) => ({
  mail: null,
  set: (mail) => set({ mail }),
  porch: null,
  clearPorch: () => set({ porch: null }),
}));

/** Order one thing by mail from a shop (or the catalog). Throws the shop's own words. */
export async function orderByMail(shop: "ridgeway" | "cheapskate" | "pro" | "catalog", kind: Kind, m: Make) {
  const { mailOrder } = await import("@/lib/bounty");
  const r = await mailOrder({ data: { item: itemOf(kind), brand: m === "plain" ? null : m, shop } });
  useWallet.getState().set(r.wallet);
  useMail.getState().set(r.mail);
}

/** What's in the mail, with anything that's arrived handed over: what came, and what's waiting for room. */
export async function collectMail(): Promise<{ came: string[]; waiting: string[] }> {
  try {
    const { myMail } = await import("@/lib/bounty");
    const r = await myMail();
    useWallet.getState().set(r.wallet);
    useMail.getState().set(r.mail);
    if (r.came.length || r.waiting.length) useMail.setState({ porch: { came: r.came, waiting: r.waiting } });
    return { came: r.came, waiting: r.waiting };
  } catch {
    return { came: [], waiting: [] };
  }
}

export function mailName(line: MailLine) {
  const kind = line.item.slice(line.item.startsWith("kit:") ? 4 : 5) as Kind;
  return `${line.brand ? `${shortName(line.brand)} ` : ""}${line.brand ? lower(kindName(kind)) : kindName(kind)}`;
}

/** "tomorrow at 8 AM", "today at 8 AM". */
export function whenArrives(at: number, now = Date.now()) {
  const d = new Date(at);
  const today = new Date(now);
  const tomorrow = new Date(now + 86_400_000);
  const same = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  const time = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  if (at <= now) return "here now";
  return `${same(d, today) ? "today" : same(d, tomorrow) ? "tomorrow" : d.toLocaleDateString(undefined, { weekday: "long" })} at ${time}`;
}

export { isKit };
