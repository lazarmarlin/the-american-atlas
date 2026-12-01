/**
 * Gear insurance (Basecamp → Money): a week's policy from Sasquatch Mutual against the weather
 * wrecking your gear, priced by the forecast where you are (insurance.ts).
 */
import { useEffect, useState } from "react";
import { huntFix } from "@/lib/hunt-fix";
import { lastKnownFix } from "@/lib/nearby";
import { money } from "@/lib/photo-market";
import { loadWallet } from "@/lib/hunt-wallet";
import { BASE_PREMIUM, CLAIMS, INSURER, policyOn, type Policy } from "@/lib/insurance";

const here = () => {
  const f = huntFix(12 * 3_600_000) ?? lastKnownFix();
  return f ? { lat: f.lat, lon: f.lon } : {};
};
const ROUGH = new Set(["rain", "snow", "ice", "storm"]);

export function InsuranceCard() {
  const [quote, setQuote] = useState<{ premium: number; forecast: string[]; policy: Policy | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void import("@/lib/bounty")
      .then(({ insuranceQuote }) => insuranceQuote({ data: here() }))
      .then((q) => live && setQuote(q))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  if (!quote) return null;
  const on = policyOn(quote.policy);
  const days = quote.policy ? Math.max(0, Math.ceil((quote.policy.until - Date.now()) / 86_400_000)) : 0;
  const rough = quote.forecast.filter((k) => ROUGH.has(k)).length;
  const buy = async () => {
    setBusy(true);
    setNote(null);
    try {
      const { buyInsurance } = await import("@/lib/bounty");
      const r = await buyInsurance({ data: here() });
      setQuote({ ...quote, policy: r.policy });
      setNote(`Covered for a week. ${money(r.premium)} paid.`);
      void loadWallet();
    } catch (e) {
      setNote(e instanceof Error ? e.message : "That didn't go through.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="rounded-card border border-line bg-surface p-3" role="region" aria-label="Gear insurance">
      <p className="text-xs font-semibold tracking-wide text-muted uppercase">Gear insurance · {INSURER}</p>
      {on ? (
        <p className="mt-1 text-[15px]">
          <b>Covered</b> · {days} day{days === 1 ? "" : "s"} left · {CLAIMS - quote.policy!.claims} of {CLAIMS} claims left
        </p>
      ) : (
        <p className="mt-1 text-[15px]">
          A week's cover: <b>{money(quote.premium)}</b>
          {quote.premium > BASE_PREMIUM ? <span className="text-[#e2553f]"> · {rough ? `${rough} rough day${rough === 1 ? "" : "s"} in your forecast` : "weather's turning"}</span> : null}
        </p>
      )}
      <p className="mt-0.5 text-xs text-muted">Gear the weather wrecks (rain, snow, ice, storms) is replaced, up to {CLAIMS} times a policy. Dogs, rivers and sitting on it aren't the weather. The premium rises before storms.</p>
      {!on ? (
        <button type="button" disabled={busy} onClick={buy} className="mt-2 h-9 rounded-full bg-ink px-4 text-[13px] font-medium text-bg disabled:opacity-50">
          {quote.policy ? "Renew" : "Buy"} a week: {money(quote.premium)}
        </button>
      ) : null}
      {note ? <p className="mt-1.5 text-[12px] text-muted">{note}</p> : null}
    </div>
  );
}
