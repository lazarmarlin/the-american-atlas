/**
 * Your own pin (my-pins.ts): dropping one where you held a finger on the map (a name, a color and a
 * note), and one you tapped (its note, directions, change it, or take it off the map).
 */
import { useState } from "react";
import { BottomSheet, ConfirmSheet } from "@/components/sheet";
import { PIN_COLORS, removeMyPin, saveMyPin, type MyPin } from "@/lib/my-pins";

export function MyPinSheet({ pin, at, onSaved, onRemoved, onClose }: { pin: MyPin | null; at: { lat: number; lon: number } | null; onSaved: (pin: MyPin) => void; onRemoved: (id: string) => void; onClose: () => void }) {
  const [editing, setEditing] = useState(!pin);
  const [name, setName] = useState(pin?.name ?? "");
  const [color, setColor] = useState<string>(pin?.color ?? PIN_COLORS[0]);
  const [note, setNote] = useState(pin?.note ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const where = pin ?? at;
  if (!where) return null;

  async function save() {
    setBusy(true);
    setErr(null);
    try {
      const saved = await saveMyPin({ data: { id: pin?.id ?? null, name: name.trim() || "Dropped pin", color, note, lat: where!.lat, lon: where!.lon } });
      onSaved(saved);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't save it.");
    } finally {
      setBusy(false);
    }
  }

  if (removing && pin)
    return (
      <ConfirmSheet
        title={`Remove ${pin.name}?`}
        body="It comes off your map. It never counted toward your places, so nothing else changes."
        ok="Remove"
        danger
        onOk={() => void removeMyPin({ data: { id: pin.id } }).then(() => onRemoved(pin.id))}
        onClose={() => setRemoving(false)}
      />
    );

  return (
    <BottomSheet title={editing ? (pin ? "Change this pin" : "Drop a pin here") : pin!.name} onClose={onClose}>
      <div className="px-4 pb-4 select-none [-webkit-touch-callout:none]">
        <p className="text-xs text-faint tabular-nums">
          {where.lat.toFixed(5)}, {where.lon.toFixed(5)} · only you see your pins, and they don't count toward places or badges
        </p>
        {editing ? (
          <>
            <input
              value={name}
              onChange={(e) => setName(e.target.value.slice(0, 60))}
              placeholder="Name it (Grandma's, the good fishing spot)"
              aria-label="Pin name"
              className="mt-3 h-11 w-full rounded-lg border border-line bg-bg px-3 text-sm text-ink outline-none select-text"
            />
            <div className="mt-3 flex gap-2" role="radiogroup" aria-label="Pin color">
              {PIN_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={color === c}
                  aria-label={`Color ${c}`}
                  onClick={() => setColor(c)}
                  className={"size-9 rounded-full border-2 " + (color === c ? "border-ink" : "border-transparent")}
                >
                  <span className="mx-auto block size-6 rounded-full ring-2 ring-surface" style={{ background: c }} />
                </button>
              ))}
            </div>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value.slice(0, 500))}
              placeholder="A note (optional)"
              aria-label="Pin note"
              rows={2}
              className="mt-3 w-full rounded-lg border border-line bg-bg px-3 py-2 text-sm text-ink outline-none select-text"
            />
            {err ? <p className="mt-2 text-sm text-muted">{err}</p> : null}
            <button type="button" disabled={busy} onClick={() => void save()} className="mt-3 h-11 w-full rounded-lg bg-ink text-sm text-bg disabled:opacity-50">
              {busy ? "Saving…" : pin ? "Save" : "Drop the pin"}
            </button>
          </>
        ) : (
          <>
            {pin!.note ? <p className="mt-3 text-sm whitespace-pre-wrap">{pin!.note}</p> : null}
            <p className="mt-2 text-xs text-faint">Dropped {new Date(pin!.at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</p>
            <div className="mt-3 grid grid-cols-3 gap-2">
              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${pin!.lat},${pin!.lon}`}
                target="_blank"
                rel="noopener noreferrer"
                className="grid h-11 place-items-center rounded-lg border border-line text-sm"
              >
                Directions
              </a>
              <button type="button" onClick={() => setEditing(true)} className="h-11 rounded-lg border border-line text-sm">
                Change
              </button>
              <button type="button" onClick={() => setRemoving(true)} className="h-11 rounded-lg border border-line text-sm text-accent">
                Remove
              </button>
            </div>
          </>
        )}
      </div>
    </BottomSheet>
  );
}
