/**
 * The speaker button (in Hollow Creek, on the Long Road, at the Sightings table): it opens the sound
 * menu. One switch turns every sound on or off; an overall level; and a level for each sound, with a
 * button to hear it. Kept on this phone.
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Play, Volume2, VolumeX, X } from "lucide-react";
import { useBackClose } from "@/lib/sheet-back";
import { levels, onSoundChange, setLevel, setSoundOn, SOUND_LIST, soundOn, tap, type Levels } from "@/lib/sfx";

export function SoundToggle({ className = "", style }: { className?: string; style?: React.CSSProperties }) {
  const [on, setOn] = useState(true);
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    setOn(soundOn());
    return onSoundChange(() => setOn(soundOn()));
  }, []);
  return (
    <>
      <button type="button" aria-label={on ? "Sound (on)" : "Sound (off)"} aria-haspopup="dialog" onClick={() => setMenu(true)} className={className} style={style}>
        {on ? <Volume2 className="size-5" aria-hidden /> : <VolumeX className="size-5" aria-hidden />}
      </button>
      {menu && typeof document !== "undefined" ? createPortal(<SoundMenu onClose={() => setMenu(false)} />, document.body) : null}
    </>
  );
}

const pct = (v: number) => `${Math.round(v * 100)}%`;

function SoundMenu({ onClose }: { onClose: () => void }) {
  useBackClose(onClose);
  const [on, setOn] = useState(soundOn());
  const [lv, setLv] = useState<Levels>(levels());
  useEffect(() => onSoundChange(() => (setOn(soundOn()), setLv(levels()))), []);
  const set = (id: string, v: number) => {
    setLevel(id, v);
    setLv(levels());
  };
  return (
    <div className="fixed inset-0 z-[100] flex flex-col justify-end bg-black/50" onClick={onClose}>
      <section role="dialog" aria-label="Sound" onClick={(e) => e.stopPropagation()} className="max-h-[88vh] overflow-y-auto rounded-t-[22px] bg-surface px-4 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-ink">
        <div className="flex items-center justify-between">
          <h2 className="font-serif text-2xl">Sound</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="grid size-11 place-items-center rounded-full bg-elevated">
            <X className="size-5" aria-hidden />
          </button>
        </div>

        <label className="mt-3 flex min-h-12 items-center justify-between gap-3 rounded-xl bg-elevated px-3.5">
          <span className="text-[15px] font-semibold">All sounds</span>
          <input
            type="checkbox"
            role="switch"
            aria-label="All sounds"
            checked={on}
            onChange={(e) => {
              setSoundOn(e.target.checked);
              if (e.target.checked) tap();
            }}
            className="h-6 w-11 cursor-pointer appearance-none rounded-full bg-line transition-colors before:block before:size-5 before:translate-x-0.5 before:rounded-full before:bg-white before:shadow before:transition-transform checked:bg-accent checked:before:translate-x-[22px]"
          />
        </label>

        <div className={on ? "" : "pointer-events-none opacity-40"} aria-disabled={!on}>
          <Row id="all" label="Overall" value={lv.all ?? 1} onChange={set} strong />
          {SOUND_LIST.map((g) => (
            <div key={g.group} className="mt-4">
              <h3 className="text-xs font-semibold tracking-wide text-muted uppercase">{g.group}</h3>
              {g.items.map((it) => (
                <Row key={it.id} id={it.id} label={it.label} value={lv[it.id] ?? 1} onChange={set} onTest={it.test} />
              ))}
            </div>
          ))}
          <button type="button" onClick={() => [...SOUND_LIST.flatMap((g) => g.items.map((i) => i.id)), "all"].forEach((id) => set(id, 1))} className="mt-4 h-11 w-full rounded-full border border-line text-sm font-semibold">
            Reset every level
          </button>
        </div>
      </section>
    </div>
  );
}

function Row({ id, label, value, onChange, onTest, strong = false }: { id: string; label: string; value: number; onChange: (id: string, v: number) => void; onTest?: () => void; strong?: boolean }) {
  return (
    <div className="mt-2 flex items-center gap-2.5">
      <span className={"w-[38%] min-w-0 shrink-0 truncate text-[14px] " + (strong ? "font-semibold" : "")}>{label}</span>
      <input
        type="range"
        min={0}
        max={2}
        step={0.1}
        value={value}
        aria-label={`${label} level`}
        aria-valuetext={pct(value)}
        onChange={(e) => onChange(id, Number(e.target.value))}
        onPointerUp={() => onTest?.()}
        className="h-11 min-w-0 flex-1 accent-accent"
      />
      <span className="w-10 shrink-0 text-right text-xs text-muted tabular-nums">{pct(value)}</span>
      {onTest ? (
        <button type="button" aria-label={`Hear ${label.toLowerCase()}`} onClick={onTest} className="grid size-11 shrink-0 place-items-center rounded-full bg-elevated">
          <Play className="size-4" aria-hidden />
        </button>
      ) : (
        <span className="size-11 shrink-0" />
      )}
    </div>
  );
}
