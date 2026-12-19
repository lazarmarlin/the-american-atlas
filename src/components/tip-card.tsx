/** A townsfolk tip (lib/tips.ts): one line, dismissable, with the switch to turn them all off. */
import { Talk } from "@/components/talk";
import { portraitOf, voiceOf } from "@/lib/hollow-creek";
import { setTipsOff, TIPS, useTip } from "@/lib/tips";

export function TipCard({ className = "" }: { className?: string }) {
  const id = useTip((s) => s.tip);
  if (!id) return null;
  const t = TIPS[id];
  const close = () => useTip.setState({ tip: null });
  return (
    <section aria-label="A tip" className={"hollow-paper grid gap-2 rounded-xl border border-line bg-surface p-2.5 text-ink shadow-md " + className}>
      <Talk who={t.who} text={t.text} face={portraitOf(t.who) ? { src: portraitOf(t.who)!, zoom: true } : null} mark={t.who[0]} tint="#5d646b" pitch={voiceOf(t.who).pitch} voiceId={voiceOf(t.who).id} quiet onDismiss={close} />
      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => setTipsOff(true)} className="h-9 rounded-full px-3 text-[13px] text-muted underline underline-offset-2">
          No more tips
        </button>
        <button type="button" onClick={close} className="h-9 rounded-full border border-line px-4 text-[13px] font-semibold">
          Got it
        </button>
      </div>
    </section>
  );
}
