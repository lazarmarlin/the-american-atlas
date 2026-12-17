/**
 * Condition reports on an explorer place's card (explorer-reports.ts): a warning first if the latest
 * says fenced off or posted, then what people who went say it's like (newest first), and yours.
 */
import { useEffect, useState } from "react";
import { TriangleAlert, Trash2 } from "lucide-react";
import { CONDITIONS, type Condition, type Reports } from "@/lib/explorer-reports";

const when = (at: number) => new Date(at).toLocaleDateString([], { month: "short", year: "numeric" });

export function ExplorerReports({ placeId }: { placeId: string }) {
  const [data, setData] = useState<Reports | null | undefined>(undefined);
  const [adding, setAdding] = useState(false);
  const [state, setState] = useState<Condition | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  useEffect(() => {
    let live = true;
    setData(undefined);
    void import("@/lib/explorer-reports")
      .then(({ placeReports }) => placeReports({ data: { placeId } }))
      .then((d) => live && setData(d))
      .catch(() => live && setData(null));
    return () => {
      live = false;
    };
  }, [placeId]);

  async function send() {
    if (!state || busy) return;
    setBusy(true);
    setProblem(null);
    try {
      const { addReport } = await import("@/lib/explorer-reports");
      setData(await addReport({ data: { placeId, state, note } }));
      setAdding(false);
      setState(null);
      setNote("");
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "That didn't go. Try again.");
    } finally {
      setBusy(false);
    }
  }
  async function remove(id: string) {
    const { removeReport } = await import("@/lib/explorer-reports");
    setData(await removeReport({ data: { id, placeId } }).catch(() => data ?? null));
  }

  const reports = data?.reports ?? [];
  const shown = all ? reports : reports.slice(0, 3);
  return (
    <div className="mt-3" data-testid="explorer-reports">
      {data?.warn ? (
        <p role="alert" className="mb-2 flex items-start gap-2 rounded-xl bg-[#e8705f]/12 px-3 py-2 text-sm text-[#b8473a]" data-testid="report-warning">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>
            <b>{CONDITIONS[data.warn.state].label}</b>, says the latest report ({when(data.warn.at)}). Don't go in.
          </span>
        </p>
      ) : null}
      <p className="text-sm font-semibold">What it's like now</p>
      {data === undefined ? <p className="text-sm text-faint">Looking…</p> : null}
      {data && !reports.length ? <p className="text-sm text-muted">No reports yet. Been there? Say what it's like.</p> : null}
      {reports.length ? (
        <ol className="mt-1 grid gap-1.5 border-l-2 border-line pl-3" aria-label="Condition reports">
          {shown.map((r) => (
            <li key={r.id} className="relative text-sm leading-snug">
              <span className="absolute top-1.5 -left-[17px] size-2 rounded-full bg-muted" aria-hidden="true" />
              <span className="font-medium">
                <span aria-hidden="true">{CONDITIONS[r.state].emoji}</span> {CONDITIONS[r.state].label}
              </span>
              <span className="text-xs text-faint">
                {" "}
                · {when(r.at)} · {r.by}
              </span>
              {r.mine ? (
                <button type="button" onClick={() => void remove(r.id)} aria-label="Delete my report" className="ml-1 inline-grid size-6 place-items-center rounded-full align-middle text-faint">
                  <Trash2 className="size-3.5" />
                </button>
              ) : null}
              {r.note ? <span className="block text-muted">{r.note}</span> : null}
            </li>
          ))}
        </ol>
      ) : null}
      {reports.length > 3 && !all ? (
        <button type="button" onClick={() => setAll(true)} className="mt-1 text-xs text-muted underline">
          All {reports.length} reports
        </button>
      ) : null}
      {data !== undefined && !adding ? (
        <button type="button" onClick={() => setAdding(true)} className="mt-2 flex h-9 items-center rounded-full border border-line px-3 text-sm">
          Report what it's like
        </button>
      ) : null}
      {adding ? (
        <div className="mt-2 grid gap-2" role="group" aria-label="Your report">
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(CONDITIONS) as Condition[]).map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={state === c}
                onClick={() => setState(c)}
                className={"h-8 rounded-full border px-2.5 text-xs " + (state === c ? "border-ink bg-ink text-bg" : "border-line bg-surface")}
              >
                <span aria-hidden="true">{CONDITIONS[c].emoji}</span> {CONDITIONS[c].label}
              </button>
            ))}
          </div>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value.slice(0, 280))}
            rows={2}
            placeholder="Anything the next person should know? (optional)"
            aria-label="A note for the next visitor"
            className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-base outline-none"
          />
          {problem ? <p className="text-xs text-[#b8473a]">{problem}</p> : null}
          <div className="flex gap-2">
            <button type="button" disabled={!state || busy} onClick={() => void send()} className="h-9 rounded-full bg-ink px-4 text-sm text-bg disabled:opacity-50">
              {busy ? "Sending…" : "Send report"}
            </button>
            <button type="button" onClick={() => setAdding(false)} className="h-9 rounded-full border border-line px-3 text-sm">
              Cancel
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
