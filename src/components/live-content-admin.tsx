/**
 * Admins only (Money › Wallet): publish live content (content.ts) straight to Cloudflare. Paste a
 * pack of AI-written JSON (Critter posts or accounts, a story, gear ads) or add a picture, and every
 * phone has it within half an hour (or the next time the app comes to the front), with no app update.
 */
import { useEffect, useState } from "react";
import { Picker } from "@/components/picker";
import { useConfirm } from "@/components/sheet";
import { PACK_KINDS, PACK_NAMES, type PackKind } from "@/lib/content";
import type { LiveAdmin } from "@/lib/content-api";

const btn = "h-10 shrink-0 rounded-lg border border-line px-3 text-sm font-semibold disabled:text-faint";
const primary = "h-10 shrink-0 rounded-lg bg-accent px-3 text-sm font-semibold text-accent-ink disabled:opacity-50";
const input = "h-10 w-full rounded-lg border border-line bg-transparent px-3 text-sm";

const HINTS: Record<PackKind, string> = {
  "critter-posts": 'A JSON array of posts: [{ "kind": "sighting", "text": "… {creature} at {place} …" }] (see critter/README.md).',
  "critter-accounts": 'A JSON array of accounts: [{ "name", "handle", "bio", "emoji", "kinds": ["sighting"] }].',
  story: "One story as a JSON object (see stories/README.md). Same id as a live one replaces it.",
  ads: 'A JSON array of ads: [{ "id": "…", "brand": "nightowl", "text": "…", "image": "ad-…" }] (image optional: publish the picture below).',
  squatch: 'One JSON object: { "sellers": [], "decor": [], "pets": [], "recipes": [] } (see squatch/README.md). Pictures: decor-<id> and sq-seller-<handle, lowercase>.',
};

/** A picked picture, at most 512 px, as a webp data URL. */
async function toWebp(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("That picture didn't open."));
      i.src = url;
    });
    const scale = Math.min(1, 512 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    const out = c.toDataURL("image/webp", 0.85);
    if (!out.startsWith("data:image/webp")) throw new Error("This browser can't make webp pictures.");
    return out;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function LiveContentAdmin() {
  const [state, setState] = useState<LiveAdmin | null>(null);
  const [kind, setKind] = useState<PackKind>("critter-posts");
  const [name, setName] = useState("");
  const [json, setJson] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [imgName, setImgName] = useState("");
  const [img, setImg] = useState<string | null>(null);
  const confirm = useConfirm();
  const load = async () => {
    const { liveAdmin } = await import("@/lib/content-api");
    setState(await liveAdmin());
  };
  useEffect(() => {
    void load().catch(() => {});
  }, []);
  if (!state?.admin) return null;
  const run = async (what: () => Promise<string>) => {
    setBusy(true);
    setNote(null);
    try {
      setNote(await what());
      await load();
      void import("@/lib/content-sync").then(({ checkLiveContent }) => checkLiveContent());
    } catch (e) {
      setNote(e instanceof Error ? e.message : "That didn't work.");
    } finally {
      setBusy(false);
    }
  };
  const check = () =>
    run(async () => {
      const { checkLivePack } = await import("@/lib/content-api");
      const r = await checkLivePack({ data: { kind, name: name || "check", json } });
      setProblems(r.problems);
      return r.problems.length ? `${r.problems.length} problem${r.problems.length === 1 ? "" : "s"} (${r.count} usable).` : `Looks good: ${r.count} ready to go.`;
    });
  const publish = () =>
    run(async () => {
      const { publishLivePack } = await import("@/lib/content-api");
      const r = await publishLivePack({ data: { kind, name, json } });
      setProblems([]);
      setJson("");
      return `Published ${r.count} (${r.id}). Phones pick it up within half an hour.`;
    });
  const publishImg = () =>
    run(async () => {
      const { publishLiveImage } = await import("@/lib/content-api");
      const r = await publishLiveImage({ data: { name: imgName, data: img } });
      setImg(null);
      setImgName("");
      return `Published the picture ${r.name}.`;
    });
  const admins = (state.packs ?? []).filter((p) => p.src === "admin");
  const repo = (state.packs ?? []).filter((p) => p.src === "repo");
  return (
    <div className="rounded-card border border-dashed border-accent bg-surface p-3" aria-label="Live content">
      <p className="text-xs font-semibold tracking-wide text-accent uppercase">Live content · admin</p>
      {state.on === false ? (
        <p className="mt-1 text-sm text-muted">Cloudflare R2 isn't set up on this server, so there's nowhere to publish to.</p>
      ) : (
        <>
          <SquatchWeeks />
          <p className="mt-1 text-sm text-muted">
            New posts, accounts, stories, ads and pictures, live on every phone without an app update. {repo.length} pack{repo.length === 1 ? "" : "s"} from the app's own files, {admins.length} published here.
          </p>
          <div className="mt-3 grid gap-2">
            <Picker label="What it is" value={kind} onChange={(v) => setKind(v as PackKind)} options={PACK_KINDS.map((k) => ({ value: k, label: PACK_NAMES[k] }))} className="h-10 w-full rounded-lg border border-line px-3 text-sm" />
            <p className="text-xs text-muted">{HINTS[kind]}</p>
            <input aria-label="Pack name" value={name} onChange={(e) => setName(e.target.value)} placeholder="A name, like winter-posts" className={input} />
            <textarea aria-label="Pack JSON" value={json} onChange={(e) => setJson(e.target.value)} placeholder="Paste the JSON here" rows={6} className="w-full rounded-lg border border-line bg-transparent p-3 font-mono text-xs" />
            <div className="flex gap-2">
              <button type="button" disabled={busy || !json.trim()} onClick={() => void check()} className={btn}>
                Check
              </button>
              <button type="button" disabled={busy || !json.trim() || !name.trim()} onClick={() => void publish()} className={primary + " flex-1"}>
                Publish
              </button>
            </div>
            {problems.length ? (
              <ul className="max-h-40 overflow-y-auto rounded-lg bg-elevated p-2 text-xs" aria-label="Problems">
                {problems.slice(0, 30).map((p) => (
                  <li key={p}>✗ {p}</li>
                ))}
              </ul>
            ) : null}
          </div>
          <div className="mt-4 grid gap-2 border-t border-line pt-3">
            <p className="text-sm font-medium">A picture</p>
            <p className="text-xs text-muted">Named the way the game looks for it: cast-luann (a portrait), decor-quarry-drone (a trophy), ad-probably-snow (an ad's picture), or any glyph's name to replace it.</p>
            <input aria-label="Picture name" value={imgName} onChange={(e) => setImgName(e.target.value.trim().toLowerCase())} placeholder="cast-luann" className={input} />
            <input
              aria-label="Picture file"
              type="file"
              accept="image/*"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void toWebp(f).then(setImg, (err: Error) => setNote(err.message));
              }}
              className="text-sm"
            />
            {img ? <img src={img} alt="The picture to publish" className="size-28 rounded-lg bg-elevated object-contain" /> : null}
            <button type="button" disabled={busy || !img || !imgName} onClick={() => void publishImg()} className={primary}>
              Publish picture
            </button>
          </div>
          {note ? <p className="mt-3 rounded-xl bg-elevated px-3 py-2 text-sm">{note}</p> : null}
          {admins.length || state.images?.length ? (
            <div className="mt-4 border-t border-line pt-3">
              <p className="text-sm font-medium">Published here</p>
              <ul className="mt-1 divide-y divide-line text-sm">
                {admins.map((p) => (
                  <li key={p.id} className="flex items-center gap-2 py-2">
                    <span className="min-w-0 flex-1 truncate">
                      {PACK_NAMES[p.kind]} · {p.id.split("/").pop()}
                    </span>
                    <button type="button" className="text-xs text-muted underline" onClick={() => confirm.ask(`Take down ${p.id.split("/").pop()}?`, { body: "It comes off phones the next time they check.", ok: "Take it down", danger: true }, () => void run(async () => (await (await import("@/lib/content-api")).unpublishLive({ data: { id: p.id } }), "Taken down.")))}>
                      Take down
                    </button>
                  </li>
                ))}
                {(state.images ?? []).map((i) => (
                  <li key={i.name} className="flex items-center gap-2 py-2">
                    <span className="min-w-0 flex-1 truncate">Picture · {i.name}</span>
                    <button type="button" className="text-xs text-muted underline" onClick={() => confirm.ask(`Take down ${i.name}?`, { body: "It stops showing the next time phones check.", ok: "Take it down", danger: true }, () => void run(async () => (await (await import("@/lib/content-api")).unpublishLive({ data: { image: i.name } }), "Taken down.")))}>
                      Take down
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </>
      )}
      {confirm.sheet}
    </div>
  );
}

/** Squatchslist's weekly batch (squatch-gen.server.ts): how the last few went, and make this week's now. */
function SquatchWeeks() {
  const [st, setSt] = useState<{ weeks: { week: number; state: string; note: string; at: number; artLeft: number; artNote: string }[]; grok: boolean; ai: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const load = () =>
    void import("@/lib/squatch-desk")
      .then(({ sqWeekStatus }) => sqWeekStatus())
      .then(setSt)
      .catch(() => setSt(null));
  useEffect(load, []);
  if (!st) return null;
  return (
    <div className="mt-2 rounded-lg bg-elevated p-2.5 text-sm">
      <p className="font-semibold">Squatchslist weekly batch</p>
      <p className="text-xs text-muted">
        Every Monday the AI makes a new seller, furniture, pets and recipes{st.grok ? ", and Grok draws them" : " (no XAI_API_KEY set, so no pictures: the emoji stand in)"}. {st.ai ? "" : "No ANTHROPIC_API_KEY: it can't run."}
      </p>
      <ul className="mt-1 grid gap-0.5 text-xs">
        {st.weeks.map((w) => (
          <li key={w.week}>
            <b>Week {w.week}</b> · {w.state}
            {w.note ? ` · ${w.note}` : ""}
            {w.artLeft ? <span className="block text-[#b3261e]">Pictures still to draw: {w.artLeft}{w.artNote ? ` · last problem: ${w.artNote}` : ""}</span> : w.artNote ? <span className="block text-muted">{w.artNote}</span> : null}
          </li>
        ))}
        {!st.weeks.length ? <li className="text-muted">None made yet.</li> : null}
      </ul>
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          setMsg("Making it (a minute or two)…");
          void import("@/lib/squatch-desk")
            .then(({ sqMakeWeek }) => sqMakeWeek())
            .then((r) => setMsg(`${r.state}: ${r.note}`))
            .catch((e) => setMsg(e instanceof Error ? e.message : "That didn't work."))
            .finally(() => {
              setBusy(false);
              load();
            });
        }}
        className="mt-2 h-9 rounded-full border border-line px-3 text-xs font-semibold disabled:opacity-50"
      >
        Make this week's batch now
      </button>
      {st.weeks[0]?.artLeft ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            setMsg("Drawing (up to a minute)…");
            void import("@/lib/squatch-desk")
              .then(({ sqDrawWeekArt }) => sqDrawWeekArt())
              .then((t) => setMsg(t))
              .catch((e) => setMsg(e instanceof Error ? e.message : "That didn't work."))
              .finally(() => {
                setBusy(false);
                load();
              });
          }}
          className="mt-2 ml-2 h-9 rounded-full border border-line px-3 text-xs font-semibold disabled:opacity-50"
        >
          Draw the missing pictures now
        </button>
      ) : null}
      {msg ? <p className="mt-1 text-xs">{msg}</p> : null}
    </div>
  );
}
