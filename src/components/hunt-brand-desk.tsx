/**
 * The brand desk (Money, above the shops): your sponsor, a recall going on, dividends, the weekend
 * drop, the repair bench, spare kit and gear reviews. Rules: brand-events.ts; server: brand-life.ts.
 */
import { Picker } from "@/components/picker";
import { useEffect, useState } from "react";
import { Glyph } from "@/components/glyph";
import { GLYPH_NAMES } from "@/lib/glyph-names";
import { badgeOf, brandById, type BrandId, type EquipKind } from "@/lib/brands";
import { brandedName, emojiOf, earningsOf, weekOf, stipendOf } from "@/lib/brand-events";
import { marketDay, money } from "@/lib/photo-market";
import { useWallet } from "@/lib/hunt-wallet";
import type { Desk } from "@/lib/brand-life";

const has = (n: string) => GLYPH_NAMES.has(n);
const Badge = ({ id, size = 32 }: { id: BrandId; size?: number }) => {
  const b = brandById.get(id)!;
  return <Glyph name={badgeOf(b, has)} emoji={b.emoji} size={size} />;
};
const dayName = (day: number) => new Date(day * 86_400_000 + 17 * 3_600_000).toLocaleDateString(undefined, { weekday: "long" });
const btn = "h-10 shrink-0 rounded-lg border border-line px-3 text-sm font-semibold disabled:text-faint";
const primary = "h-10 shrink-0 rounded-lg bg-accent px-3 text-sm font-semibold text-accent-ink disabled:opacity-50";

/** The brand desk's parts, each a Shops screen: deals (sponsors, recalls, the drop, dividends), repairs (the bench and spares), reviews. */
export type DeskPart = "deals" | "bench" | "reviews";
export function BrandDesk({ part = "deals" }: { part?: DeskPart } = {}) {
  const [desk, setDesk] = useState<Desk | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [listing, setListing] = useState<{ item: string; price: string } | null>(null);
  const wallet = useWallet((s) => s.wallet);
  useEffect(() => {
    let live = true;
    void import("@/lib/brand-life")
      .then(({ brandDesk }) => brandDesk())
      .then((d) => {
        if (!live) return;
        setDesk(d);
        useWallet.getState().set(d.wallet);
        if (d.paidNow) setNote(`Dividends paid: ${money(Math.round(d.paidNow) / 100)}.`);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
    // The wallet changes when you buy at the shops: the desk follows (spares, sponsor).
  }, [wallet?.kit.join(), JSON.stringify(wallet?.brands ?? {})]);
  if (!desk) return null;
  async function run(what: () => Promise<Desk>, done?: string) {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      const d = await what();
      setDesk(d);
      useWallet.getState().set(d.wallet);
      if (done) setNote(done);
    } catch (err) {
      setNote(err instanceof Error ? err.message : "That didn't go through.");
    } finally {
      setBusy(false);
    }
  }
  const api = () => import("@/lib/brand-life");
  const week = weekOf(marketDay());
  const reporting = earningsOf(week);
  const sp = desk.sponsor;
  return (
    <div className="grid gap-3" role="region" aria-label="Brand desk">
      {part === "deals" ? (
      <>
      {/* Sponsor */}
      <div className="rounded-card border border-line bg-surface p-3" data-section="sponsor">
        <p className="flex items-center gap-2 text-xs font-semibold tracking-wide text-muted uppercase">
          <Glyph name="sponsor-contract" emoji="🤝" size={30} /> Sponsors
        </p>
        {desk.ended ? (
          <p className="mt-2 rounded-lg bg-elevated px-2 py-1.5 text-sm">
            {desk.ended.why} {brandById.get(desk.ended.brand)!.name} has ended your sponsorship.
          </p>
        ) : null}
        {sp ? (
          <div className="mt-2 flex items-center gap-3">
            <Badge id={sp.brand} size={40} />
            <span className="min-w-0 flex-1 text-sm">
              <b>Sponsored by {brandById.get(sp.brand)!.name}</b>
              <span className="block text-xs text-muted">{money(sp.stipend)} a week, as long as all your branded kit is theirs.</span>
            </span>
            <button type="button" disabled={busy || sp.paidThisWeek} onClick={() => void run(async () => (await api()).claimStipend(), `${brandById.get(sp.brand)!.name} paid you ${money(sp.stipend)}.`)} className={primary}>
              {sp.paidThisWeek ? "Paid" : `Collect ${money(sp.stipend)}`}
            </button>
          </div>
        ) : desk.offers.length ? (
          desk.offers.map((b) => (
            <div key={b} className="mt-2 flex items-center gap-3">
              <Badge id={b} size={40} />
              <span className="min-w-0 flex-1 text-sm">
                <b>{brandById.get(b)!.name} wants to sponsor you</b>
                <span className="block text-xs text-muted">{money(stipendOf(brandById.get(b)!))} a week. Carry another brand's kit and the deal's off.</span>
              </span>
              <button type="button" disabled={busy} onClick={() => void run(async () => (await api()).acceptSponsor({ data: { brand: b } }), `You're a ${brandById.get(b)!.name} hunter now.`)} className={primary}>
                Sign
              </button>
            </div>
          ))
        ) : (
          <p className="mt-1 text-sm text-muted">
            Catch {desk.need} with a brand's kit along and it'll offer you a weekly stipend.
            {desk.progress.length ? ` So far: ${desk.progress.map((p) => `${brandById.get(p.brand)!.name} ${Math.min(p.catches, desk.need)} of ${desk.need}`).join(", ")}.` : ""}
          </p>
        )}
        {sp ? (
          <button type="button" disabled={busy} onClick={() => void run(async () => (await api()).dropSponsor(), "You're a free agent.")} className="mt-2 text-xs text-muted underline">
            End the deal
          </button>
        ) : null}
      </div>

      {/* Recall */}
      {desk.recall ? (
        <div className="rounded-card border border-[#e2553f] bg-surface p-3" data-section="recall">
          <p className="flex items-center gap-2 text-xs font-semibold tracking-wide text-[#e2553f] uppercase">
            <Glyph name="recall-notice" emoji="⚠️" size={30} /> Recall
          </p>
          <p className="mt-1 text-sm">
            <b>{brandById.get(desk.recall.brand)!.name}</b> is recalling its gear: {desk.recall.why}. Send yours back this week for a full refund.
          </p>
          {desk.recall.claimed != null ? (
            <p className="mt-2 text-sm text-muted">You sent yours back for {money(desk.recall.claimed)}.</p>
          ) : desk.recall.yours.length ? (
            <>
              <p className="mt-1 text-xs text-muted">{desk.recall.yours.map((y) => `${y.n}× ${brandedName(y.kind, desk.recall!.brand)}`).join(", ")}</p>
              <button type="button" disabled={busy} onClick={() => void run(async () => (await api()).claimRecall(), "Sent back. Refund's in your wallet.")} className={primary + " mt-2 w-full"}>
                Send it back · {money(desk.recall.yours.reduce((n, y) => n + y.refund, 0))}
              </button>
            </>
          ) : (
            <p className="mt-1 text-xs text-muted">You don't have any. Lucky.</p>
          )}
        </div>
      ) : null}

      {/* Weekend drop */}
      <div className="rounded-card border border-line bg-surface p-3" data-section="drop">
        <p className="flex items-center gap-2 text-xs font-semibold tracking-wide text-muted uppercase">
          <Glyph name="drop-box" emoji="📦" size={30} /> Weekend drop
        </p>
        {desk.drop ? (
          <div className="mt-2 flex items-center gap-3">
            <Badge id={desk.drop.brand} size={44} />
            <span className="min-w-0 flex-1 text-sm">
              <b>{brandedName(desk.drop.kind, desk.drop.brand)}</b>
              <span className="block text-xs text-muted italic">{brandById.get(desk.drop.brand)!.tagline}</span>
              <span className="block text-xs text-faint">Best in its class · tough · until Sunday night, one each</span>
            </span>
            <button
              type="button"
              disabled={busy || desk.drop.bought || (wallet?.cash ?? 0) < desk.drop.price}
              onClick={() =>
                void run(async () => {
                  const { buyBranded } = await import("@/lib/bounty");
                  useWallet.getState().set(await buyBranded({ data: { item: `kit:${desk.drop!.kind}`, brand: desk.drop!.brand, shop: "drop" } }));
                  return (await api()).brandDesk();
                }, "Got it. Don't tell anyone.")
              }
              className={primary}
            >
              {desk.drop.bought ? "Yours" : money(desk.drop.price)}
            </button>
          </div>
        ) : (
          <p className="mt-1 text-sm text-muted">
            Next drop {dayName(desk.nextDrop.day)}: the <b>{brandedName(desk.nextDrop.kind, desk.nextDrop.brand)}</b>. Friday to Sunday only.
          </p>
        )}
      </div>

      {/* Dividends */}
      <div className="rounded-card border border-line bg-surface p-3" data-section="dividends">
        <p className="flex items-center gap-2 text-xs font-semibold tracking-wide text-muted uppercase">
          <Glyph name="dividend-check" emoji="💵" size={30} /> Earnings and dividends
        </p>
        <p className="mt-1 text-sm text-muted">
          {reporting ? `This week: $${reporting.brand.sym} (${reporting.brand.name}) reports ${dayName(reporting.day)} at 10 AM. ` : "No earnings this week. "}
          Hold a brand's shares on its earnings day for a dividend: 3% of the price a share on a beat, 1% on a miss.
        </p>
        {desk.dividends.length ? <p className="mt-1 text-xs text-faint">Paid: {desk.dividends.map((d) => `$${d.sym} ${money(Math.round(d.cents) / 100)}`).join(" · ")}</p> : null}
      </div>

      </>
      ) : null}
      {/* Repair bench and spares */}
      {part === "bench" && !desk.broken.length && !desk.spares.length ? (
        <p className="rounded-card border border-dashed border-line p-3 text-sm text-muted">
          Nothing on the bench. Kit that breaks comes here to be fixed, and kit you swap out for another brand waits here as a spare.
        </p>
      ) : null}
      {part === "bench" && (desk.broken.length || desk.spares.length) ? (
        <div className="rounded-card border border-line bg-surface p-3" data-section="bench">
          <p className="flex items-center gap-2 text-xs font-semibold tracking-wide text-muted uppercase">
            <Glyph name="repair-bench" emoji="🔧" size={30} /> Repair bench and spares
          </p>
          <ul className="mt-1 divide-y divide-line">
            {desk.broken.map((b, i) => (
              <li key={`b${i}`} className="flex items-center gap-3 py-2">
                <Glyph name={b.kind} emoji={emojiOf(b.kind)} size={28} />
                <span className="min-w-0 flex-1 text-sm">
                  {brandedName(b.kind, b.brand)} <span className="text-xs text-[#e2553f]">broken</span>
                </span>
                <button type="button" disabled={busy || (wallet?.cash ?? 0) < b.cost} onClick={() => void run(async () => (await api()).repairKit({ data: { item: b.item } }), `Fixed: ${brandedName(b.kind, b.brand)}.`)} className={btn}>
                  Fix {money(b.cost)}
                </button>
                <button type="button" disabled={busy} onClick={() => void run(async () => (await api()).sellSpare({ data: { item: b.item } }), "Scrapped.")} className="text-xs text-muted underline">
                  Scrap
                </button>
              </li>
            ))}
            {desk.spares.map((s) => (
              <li key={s.item} className="py-2">
                <div className="flex items-center gap-3">
                  <Glyph name={s.kind} emoji={emojiOf(s.kind)} size={28} />
                  <span className="min-w-0 flex-1 text-sm">
                    {brandedName(s.kind, s.brand)} <span className="text-xs text-muted">spare{s.n > 1 ? ` ×${s.n}` : ""}</span>
                  </span>
                  <button type="button" disabled={busy} onClick={() => void run(async () => (await api()).useSpare({ data: { item: s.item } }), `Using the ${brandedName(s.kind, s.brand)}.`)} className={btn}>
                    Use
                  </button>
                  <button type="button" disabled={busy} onClick={() => void run(async () => (await api()).sellSpare({ data: { item: s.item } }), `Sold for ${money(s.back)}.`)} className={btn}>
                    {money(s.back)}
                  </button>
                </div>
                {listing?.item === s.item ? (
                  <div className="mt-2 flex gap-2">
                    <input inputMode="numeric" aria-label="Price for friends" value={listing.price} onChange={(e) => setListing({ item: s.item, price: e.target.value.replace(/\D/g, "") })} placeholder="$ price" className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-transparent px-3 text-sm" />
                    <button type="button" disabled={busy || !Number(listing.price)} onClick={() => void run(async () => (await api()).listSpare({ data: { item: s.item, price: Number(listing.price) } }), "Listed for your friends.").then(() => setListing(null))} className={btn}>
                      List
                    </button>
                  </div>
                ) : (
                  <button type="button" onClick={() => setListing({ item: s.item, price: "" })} className="mt-1 ml-10 text-xs text-muted underline">
                    List for friends
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {part === "reviews" ? <ReviewBox left={desk.reviewsLeft} spares={desk.spares.map((s) => ({ kind: s.kind, brand: s.brand }))} onDesk={setDesk} /> : null}
      {note ? <p className="rounded-xl bg-elevated px-3 py-2 text-sm">{note}</p> : null}
    </div>
  );
}

/** Review your gear on Critter: the accounts weigh in, and it nudges the brand's stock. */
function ReviewBox({ left, spares, onDesk }: { left: number; spares: { kind: EquipKind; brand: BrandId | null }[]; onDesk: (d: Desk) => void }) {
  const wallet = useWallet((s) => s.wallet);
  const [pick, setPick] = useState("");
  const [stars, setStars] = useState(0);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const owned = new Map<string, { kind: EquipKind; brand: BrandId }>();
  for (const [kind, labels] of Object.entries(wallet?.brands ?? {})) for (const b of Object.keys(labels ?? {})) owned.set(`${kind}|${b}`, { kind: kind as EquipKind, brand: b as BrandId });
  for (const s of spares) if (s.brand) owned.set(`${s.kind}|${s.brand}`, { kind: s.kind, brand: s.brand });
  if (!owned.size)
    return <p className="rounded-card border border-dashed border-line p-3 text-sm text-muted">Buy some branded gear first, then tell Critter what you think of it.</p>;
  const chosen = owned.get(pick);
  async function post() {
    if (!chosen || busy) return;
    setBusy(true);
    setNote(null);
    try {
      const { postReview } = await import("@/lib/brand-life");
      const r = await postReview({ data: { kind: chosen.kind, brand: chosen.brand, stars, text } });
      onDesk(r.desk);
      setText("");
      setStars(0);
      setNote("Posted on Critter. Open it there to see what people think.");
    } catch (err) {
      setNote(err instanceof Error ? err.message : "That didn't post.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="rounded-card border border-line bg-surface p-3" data-section="review">
      <p className="flex items-center gap-2 text-xs font-semibold tracking-wide text-muted uppercase">
        <Glyph name="review-stars" emoji="⭐" size={30} /> Review your gear
      </p>
      <p className="mt-1 text-xs text-muted">Post it on Critter. People will have opinions, and a good review (or a bad one) moves the brand's stock a little. {left} left today.</p>
      <Picker
        label="Gear to review"
        placeholder="Pick something you own…"
        value={pick}
        onChange={setPick}
        options={[...owned.entries()].map(([k, v]) => ({ value: k, label: brandedName(v.kind, v.brand), sub: brandById.get(v.brand)?.tagline, glyph: badgeOf(brandById.get(v.brand)!, has), emoji: brandById.get(v.brand)?.emoji }))}
        className="mt-2 h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm"
      />
      <div className="mt-2 flex gap-1" role="radiogroup" aria-label="Stars">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={stars === n} aria-label={`${n} star${n > 1 ? "s" : ""}`} onClick={() => setStars(n)} className={"size-9 rounded-lg text-xl " + (n <= stars ? "text-[#c9a54a]" : "text-faint")}>
            ★
          </button>
        ))}
      </div>
      <textarea aria-label="Your review" value={text} maxLength={200} onChange={(e) => setText(e.target.value)} placeholder="Tell Critter what you think…" className="mt-2 h-20 w-full rounded-lg border border-line bg-transparent p-2 text-sm" />
      <button type="button" disabled={busy || !chosen || !stars || text.trim().length < 3 || !left} onClick={() => void post()} className={primary + " mt-2 w-full"}>
        Post review
      </button>
      {note ? <p className="mt-2 text-sm">{note}</p> : null}
    </div>
  );
}
