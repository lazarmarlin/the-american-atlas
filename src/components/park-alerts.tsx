/**
 * National Park Service alerts (park-alerts.ts): a chip on the map when a park near you has some, a
 * sheet listing them, and the alerts on a park's own card. Nothing shows when there are none (or
 * the server has no NPS key).
 */
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, ExternalLink, Info, OctagonAlert, TriangleAlert } from "lucide-react";
import { BottomSheet } from "@/components/sheet";
import { parkAlerts, type ParkAlert, type ParkAlerts } from "@/lib/park-alerts";
import { useBackClose } from "@/lib/sheet-back";

const KIND: Record<ParkAlert["kind"], { label: string; color: string; Icon: typeof Info }> = {
  closure: { label: "Closure", color: "#c2410c", Icon: OctagonAlert },
  danger: { label: "Danger", color: "#b91c1c", Icon: TriangleAlert },
  caution: { label: "Caution", color: "#b7791f", Icon: AlertTriangle },
  info: { label: "Info", color: "#2563eb", Icon: Info },
};

function AlertRow({ alert }: { alert: ParkAlert }) {
  const [open, setOpen] = useState(false);
  const k = KIND[alert.kind];
  return (
    <li className="py-2.5">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex w-full items-start gap-2 text-left">
        <k.Icon className="mt-0.5 size-4 shrink-0" style={{ color: k.color }} aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="text-[10px] font-medium tracking-[0.12em] uppercase" style={{ color: k.color }}>
            {k.label}
          </span>
          <span className="block text-sm leading-snug">{alert.title}</span>
          {alert.text ? <span className={"mt-0.5 block text-xs leading-snug text-muted " + (open ? "" : "line-clamp-2")}>{alert.text}</span> : null}
        </span>
      </button>
      {open && alert.url ? (
        <a href={alert.url} target="_blank" rel="noreferrer" className="mt-1 ml-6 inline-flex items-center gap-1 text-xs text-muted underline">
          More at nps.gov <ExternalLink className="size-3" aria-hidden />
        </a>
      ) : null}
    </li>
  );
}

export function ParkAlertList({ park }: { park: ParkAlerts }) {
  return (
    <div>
      <ul className="divide-y divide-line">
        {park.alerts.map((a, i) => (
          <AlertRow key={i} alert={a} />
        ))}
      </ul>
      <p className="mt-1 text-[11px] text-faint">
        From the National Park Service.{" "}
        {park.url ? (
          <a href={park.url} target="_blank" rel="noreferrer" className="underline">
            Park page
          </a>
        ) : null}
      </p>
    </div>
  );
}

/** On a park's card: its alerts, if the Park Service has any. */
export function ParkAlertsSection({ name, lat, lon }: { name: string; lat: number | null; lon: number | null }) {
  const [park, setPark] = useState<ParkAlerts | null>(null);
  useEffect(() => {
    let live = true;
    setPark(null);
    parkAlerts({ data: lat !== null && lon !== null ? { name, lat, lon } : { name } })
      .then((r) => live && setPark(r.parks[0]?.alerts.length ? r.parks[0] : null))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [name, lat, lon]);
  if (!park) return null;
  const worst = park.alerts[0]!.kind;
  return (
    <section aria-label="Park alerts" className="mt-3 rounded-xl border border-line px-3 pt-2 pb-2.5">
      <p className="flex items-center gap-1.5 text-[11px] tracking-[0.12em] uppercase" style={{ color: KIND[worst].color }}>
        <AlertTriangle className="size-3.5" aria-hidden />
        {park.alerts.length} park {park.alerts.length === 1 ? "alert" : "alerts"}
      </p>
      <ParkAlertList park={park} />
    </section>
  );
}

/**
 * On the map: a chip when a park within 40 miles of you has alerts (looked up when you've moved
 * 10 miles or 30 minutes on), opening the list.
 */
export function NearbyParkAlerts({ you }: { you: { lat: number; lon: number } | null }) {
  const [parks, setParks] = useState<ParkAlerts[]>([]);
  const [open, setOpen] = useState(false);
  const last = useRef<{ lat: number; lon: number; at: number } | null>(null);
  useEffect(() => {
    if (!you) return;
    const prev = last.current;
    const moved = prev ? Math.hypot((you.lat - prev.lat) * 69, (you.lon - prev.lon) * 54) : Infinity;
    if (prev && moved < 10 && Date.now() - prev.at < 30 * 60_000) return;
    last.current = { lat: you.lat, lon: you.lon, at: Date.now() };
    parkAlerts({ data: { lat: you.lat, lon: you.lon, miles: 40 } })
      .then((r) => setParks(r.parks))
      .catch(() => undefined);
  }, [you?.lat, you?.lon]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!parks.length) return null;
  const n = parks.reduce((sum, p) => sum + p.alerts.length, 0);
  const first = parks[0]!;
  const short = first.park.replace(/ National (Park|Monument|Seashore|Lakeshore|Recreation Area|Preserve|Historical Park|Historic Site)( and Preserve)?$/, "");
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-8 items-center gap-1 rounded-full border border-[#c2410c]/50 bg-surface px-2.5 text-[11px] text-ink"
      >
        <AlertTriangle className="size-3.5 text-[#c2410c]" aria-hidden />
        {parks.length === 1 ? `${short} · ${n} ${n === 1 ? "alert" : "alerts"}` : `Park alerts · ${n}`}
      </button>
      {open ? <AlertsSheet parks={parks} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function AlertsSheet({ parks, onClose }: { parks: ParkAlerts[]; onClose: () => void }) {
  useBackClose(onClose);
  return (
    <BottomSheet title="Park alerts" onClose={onClose} tall>
      <div className="overflow-y-auto px-4 pb-6">
        {parks.map((p) => (
          <section key={p.code} className="mt-3 first:mt-0">
            <h3 className="font-serif text-lg leading-tight">{p.park}</h3>
            {p.miles !== null ? <p className="text-xs text-faint">{p.miles <= 1 ? "You're here" : `About ${p.miles} miles away`}</p> : null}
            <ParkAlertList park={p} />
          </section>
        ))}
      </div>
    </BottomSheet>
  );
}
