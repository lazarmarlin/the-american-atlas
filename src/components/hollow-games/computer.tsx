/**
 * The computer in the corner of your station: a beige monitor with Squatchslist and the three shops'
 * websites, each in its own old-web look, and your mail. Anything ordered here comes by mail: paid now,
 * on your porch the next morning.
 */
import { lazy, Suspense, useEffect, useState } from "react";
import { Glyph } from "@/components/glyph";
import { useWallet } from "@/lib/hunt-wallet";
import { GameFrame, INK, Toast } from "@/components/hollow-games/frame";
import { allKinds, cantBuy, isKit, itemName, kindGlyph, makesAt, priceOf, type Kind, type Make } from "@/components/hollow-games/shop-data";
import { collectMail, mailName, orderByMail, useMail, whenArrives } from "@/components/hollow-games/mail";
import type { ShopId } from "@/lib/brands";
import * as sfx from "@/lib/sfx";

const Squatchslist = lazy(() => import("@/components/hunt-squatchslist").then((m) => ({ default: m.Squatchslist })));

type Win = "sq" | ShopId | "mail";
const SITES: Record<ShopId, { name: string; title: string; url: string; bar: string; bg: string; ink: string; head: string; line: string; h: string; sub: string }> = {
  ridgeway: { name: "Ridgeway", title: "Ridgeway Outfitters Online", url: "http://www.ridgeway-outfitters.com/shop/", bar: "#2f5a3a", bg: "#f4eedc", ink: "#2a2620", head: "#2f5a3a", line: "#b8ad8e", h: "Ridgeway Outfitters", sub: "Plain gear and the dependable names. Since 1958." },
  cheapskate: { name: "Cheapskate", title: "CHEAPSKATE OUTDOORS!!! - DEALS", url: "http://www.cheapskate-outdoors.biz/deals/deals.html", bar: "#c41e3a", bg: "#fff23a", ink: "#000", head: "#c41e3a", line: "#c41e3a", h: "★ CHEAPSKATE OUTDOORS ★", sub: "WHY PAY MORE?? (please don't answer that)" },
  pro: { name: "Pro Shop", title: "Squatchmaster Pro Shop | Official", url: "https://www.squatchmaster.com/pro/", bar: "#1a1d22", bg: "#16181c", ink: "#eef0f2", head: "#e2c06a", line: "#3a3f48", h: "SQUATCHMASTER", sub: "For when you absolutely, positively have to photograph a legend." },
};
const TABS: [Win, string][] = [
  ["sq", "Squatchslist"],
  ["ridgeway", "Ridgeway"],
  ["cheapskate", "Cheapskate"],
  ["pro", "Pro Shop"],
  ["mail", "Mail"],
];

export function Computer({ onBack }: { onBack: () => void }) {
  const wallet = useWallet((s) => s.wallet);
  const mail = useMail((s) => s.mail);
  const [win, setWin] = useState<Win>("sq");
  const [cart, setCart] = useState<{ shop: ShopId; k: Kind; m: Make }[]>([]);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    void collectMail().then(() => {
      const p = useMail.getState().porch;
      if (!p?.came.length) return;
      setToast(`The mail came: ${p.came.join(", ")}.`);
      useMail.getState().clearPorch();
    });
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3000);
    return () => window.clearTimeout(t);
  }, [toast]);
  const total = wallet ? cart.reduce((s, c) => s + (priceOf(wallet, c.k, c.m) ?? 0), 0) : 0;
  const order = async () => {
    setBusy(true);
    let sent = 0;
    let why = "";
    const left: typeof cart = [];
    for (const c of cart) {
      try {
        await orderByMail(c.shop, c.k, c.m);
        sent++;
      } catch (e) {
        left.push(c);
        why ||= e instanceof Error ? e.message : "That didn't go through.";
      }
    }
    setCart(left);
    setBusy(false);
    if (sent) sfx.cash();
    setToast(left.length ? `Ordered ${sent}. ${why}` : `Ordered. It'll be on your porch ${whenArrives(useMail.getState().mail?.at(-1)?.arrives ?? Date.now())}.`);
  };
  const site = win !== "sq" && win !== "mail" ? SITES[win] : null;
  const stock = site && wallet ? allKinds.flatMap((k) => makesAt(win as ShopId, k).filter((m) => priceOf(wallet, k, m)).map((m) => ({ k, m }))) : [];
  const inCart = (k: Kind, m: Make) => cart.some((c) => c.k === k && c.m === m);

  return (
    <GameFrame title="Your computer" sub="Order from home: the same shops, by mail" keeper={{ who: "A sticky note on the monitor", says: "Anything you order from here comes by mail. On the porch by morning.", mark: "✎", tint: "#b8902a" }} onBack={onBack}>
      <main className="mx-2 flex min-h-0 flex-1 flex-col rounded-[14px_14px_10px_10px] p-3 pb-2" style={{ background: "linear-gradient(#e8e0c8, #d4caae)", boxShadow: "inset 0 -4px 0 #b8ad8e, 0 4px 10px rgba(0,0,0,.3)" }}>
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg" style={{ background: "#2f6f6a", boxShadow: `inset 0 0 0 3px ${INK}, inset 0 0 18px rgba(0,0,0,.45)` }}>
          <div className="m-2 mb-1 flex min-h-0 flex-1 flex-col border-2 bg-white" style={{ borderColor: INK, boxShadow: "3px 3px 0 rgba(0,0,0,.35)" }}>
            <div className="flex shrink-0 items-center gap-1.5 px-1.5 py-0.5 text-[12px] font-bold text-white" style={{ background: site?.bar ?? (win === "mail" ? "#5a4a2a" : "#000080") }}>
              <span className="min-w-0 flex-1 truncate">{site?.title ?? (win === "mail" ? "Your mail - Creekside Mail" : "Squatchslist - Hollow Creek")}</span>
            </div>
            <div className="shrink-0 truncate border-b bg-[#ececec] px-1.5 py-0.5 font-mono text-[12px] text-[#333]" style={{ borderColor: "#b0b0b0" }}>
              {site?.url ?? (win === "mail" ? "mail://porch/on-its-way" : "http://www.squatchslist.com/hollow-creek/")}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto" style={{ background: site?.bg ?? "#fff", color: site?.ink ?? "#000" }}>
              {win === "sq" ? (
                <Suspense fallback={<p className="p-3 font-serif text-sm italic">connecting… (the phone line is busy)</p>}>
                  <Squatchslist />
                </Suspense>
              ) : win === "mail" ? (
                <div className="p-3 font-serif">
                  <p className="text-[20px] font-bold">On its way</p>
                  {!mail?.length ? <p className="mt-2 text-[14px] italic">Nothing in the mail. Order something from a shop, or from the Big Book on your coffee table.</p> : null}
                  <ul className="mt-2 grid gap-1.5">
                    {(mail ?? []).map((l) => (
                      <li key={l.id} className="border-b pb-1.5 text-[14px]" style={{ borderColor: "#ddd" }}>
                        📦 {mailName(l)} <span className="text-[12px] text-[#555]">· ${l.price} · on your porch {whenArrives(l.arrives)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : site ? (
                <div className="px-2.5 py-2 font-serif">
                  <p className="text-center text-[22px] font-bold" style={{ color: site.head }}>
                    {site.h}
                  </p>
                  <p className="mt-0.5 mb-2 text-center text-[12.5px] italic">{site.sub}</p>
                  <p className="mb-2 border-2 border-dashed px-1.5 py-1 text-center text-[12.5px]" style={{ borderColor: site.head }}>
                    Ships by mail. On your porch the next morning.
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {stock.map(({ k, m }) => {
                      const why = cantBuy(wallet!, k, m);
                      const hit = inCart(k, m);
                      return (
                        <div key={`${k}|${m}`} className="border p-1.5 text-center" style={{ borderColor: site.line }}>
                          <Glyph name={k} emoji={kindGlyph(k)} size={28} paper={win !== "pro"} />
                          <span className="block text-[13px] leading-tight">{itemName(k, m)}</span>
                          <b className="block text-[14px]" style={{ color: site.head }}>
                            ${priceOf(wallet!, k, m)}
                          </b>
                          <button type="button" disabled={hit || (Boolean(why) && why !== "Not enough cash.")} onClick={() => setCart((c) => [...c, { shop: win as ShopId, k, m }])} className="mt-1 border-2 px-2 py-0.5 font-sans text-[12px] text-black disabled:opacity-50" style={{ borderStyle: "outset", borderColor: "#ddd", background: "#e8e8e8" }}>
                            {hit ? "In cart ✓" : why && why !== "Not enough cash." ? (isKit(k) ? "You have one" : "Bag's full") : "Add to cart"}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
          <div role="tablist" aria-label="Windows" className="flex shrink-0 gap-1 bg-[#c8c8c8] p-1" style={{ borderTop: "2px solid #f2f2f2" }}>
            {TABS.map(([id, name]) => (
              <button key={id} type="button" role="tab" aria-selected={win === id} onClick={() => setWin(id)} className="h-[30px] min-w-0 flex-1 truncate px-0.5 font-sans text-[12px] font-bold text-black" style={{ background: win === id ? "#e0e0e0" : "#c8c8c8", border: `2px ${win === id ? "inset" : "outset"} #eee` }}>
                {name}
                {id === "mail" && mail?.length ? ` (${mail.length})` : ""}
              </button>
            ))}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2 px-1 pt-2">
          <span className="text-[12px] font-bold tracking-[.12em]" style={{ color: "#5a5446" }}>
            CREEKSIDE 2000
          </span>
          <span className="min-w-0 flex-1 truncate text-right text-[12px]" style={{ color: "#4a4438" }}>
            {cart.length ? `Cart: ${cart.length} · $${total}` : "Cart's empty"}
          </span>
          {cart.length ? (
            <button type="button" disabled={busy || !wallet || total > wallet.cash} onClick={() => void order()} className="h-9 shrink-0 rounded-full px-3 text-[12.5px] font-semibold disabled:opacity-50" style={{ background: INK, color: "#f5eede" }}>
              {busy ? "Ordering…" : wallet && total > wallet.cash ? "Not enough cash" : "Order by mail"}
            </button>
          ) : null}
        </div>
      </main>
      <Toast text={toast} />
    </GameFrame>
  );
}

