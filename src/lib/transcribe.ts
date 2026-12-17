/**
 * Voice note transcripts, made on this phone so the audio never leaves it (voice notes are
 * end-to-end encrypted). A worker (transcribe.worker.ts) runs Whisper in the browser; the first
 * use downloads it once (about 100 MB, kept by the browser), on Wi-Fi unless asked for on cellular.
 *
 * Transcripts are kept on the phone by message id, so each note is only worked out once. One
 * note at a time, newest asked first.
 */
import { create } from "zustand";

const STORE = "atlas-transcripts";
const READY = "atlas-whisper-ready";
const MAX_KEPT = 1500;
/** Longer notes are worked out on the first few minutes only (the model's slow on a phone). */
const MAX_SECONDS = 5 * 60;

type State = {
  /** message id → transcript ("" when nobody spoke). */
  texts: Record<string, string>;
  /** Being worked out now, or waiting. */
  busy: string | null;
  waiting: string[];
  failed: Record<string, true>;
  /** The model downloading: 0..1, or null. */
  download: number | null;
  /** Not downloaded yet and on cellular: waiting for Wi-Fi, or a tap. */
  heldForWifi: boolean;
};

function readKept(): Record<string, string> {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE) ?? "{}");
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

function keep(texts: Record<string, string>) {
  try {
    const entries = Object.entries(texts);
    const trimmed = entries.length > MAX_KEPT ? Object.fromEntries(entries.slice(-MAX_KEPT)) : texts;
    localStorage.setItem(STORE, JSON.stringify(trimmed));
  } catch {
    /* full: they're worked out again next time */
  }
}

export const useTranscripts = create<State>(() => ({ texts: readKept(), busy: null, waiting: [], failed: {}, download: null, heldForWifi: false }));

const modelHere = () => {
  try {
    return localStorage.getItem(READY) === "1";
  } catch {
    return false;
  }
};

/** On cellular data (or saving data), as far as the phone says. */
function onCellular() {
  const c = (navigator as Navigator & { connection?: { type?: string; saveData?: boolean } }).connection;
  return Boolean(c && (c.saveData || c.type === "cellular"));
}

let worker: Worker | null = null;
const replies = new Map<string, { resolve: (text: string) => void; reject: (err: Error) => void }>();
const sources = new Map<string, () => Promise<string>>();
let allowCellular = false;

function theWorker() {
  if (worker) return worker;
  worker = new Worker(new URL("./transcribe.worker.ts", import.meta.url), { type: "module" });
  worker.onmessage = (event: MessageEvent<{ id?: string; text?: string; error?: string; progress?: number; ready?: boolean }>) => {
    const msg = event.data;
    if (typeof msg.progress === "number") {
      useTranscripts.setState({ download: msg.progress });
      return;
    }
    if (msg.id) {
      const wait = replies.get(msg.id);
      replies.delete(msg.id);
      if (msg.error !== undefined) wait?.reject(new Error(msg.error));
      else wait?.resolve(msg.text ?? "");
    }
  };
  worker.onerror = () => {
    for (const wait of replies.values()) wait.reject(new Error("The transcriber stopped."));
    replies.clear();
    worker = null;
  };
  return worker;
}

/** A voice note (a data: or blob URL) as 16 kHz mono samples, what the model reads. */
async function samples(url: string): Promise<Float32Array> {
  const bytes = await (await fetch(url)).arrayBuffer();
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctx();
  try {
    const decoded = await ctx.decodeAudioData(bytes);
    const length = Math.ceil(Math.min(decoded.duration, MAX_SECONDS) * 16000);
    const offline = new OfflineAudioContext(1, Math.max(1, length), 16000);
    const src = offline.createBufferSource();
    src.buffer = decoded;
    src.connect(offline.destination);
    src.start();
    return (await offline.startRendering()).getChannelData(0);
  } finally {
    void ctx.close().catch(() => undefined);
  }
}

function run(id: string, audio: Float32Array): Promise<string> {
  return new Promise((resolve, reject) => {
    replies.set(id, { resolve, reject });
    theWorker().postMessage({ id, audio }, [audio.buffer]);
  });
}

async function next() {
  const state = useTranscripts.getState();
  if (state.busy || !state.waiting.length) return;
  if (!modelHere() && onCellular() && !allowCellular) {
    useTranscripts.setState({ heldForWifi: true });
    return;
  }
  const [id, ...rest] = state.waiting;
  const source = sources.get(id!);
  useTranscripts.setState({ busy: id!, waiting: rest, heldForWifi: false });
  try {
    if (!source) throw new Error("No audio");
    const text = await run(id!, await samples(await source()));
    try {
      localStorage.setItem(READY, "1");
    } catch {
      /* fine */
    }
    const texts = { ...useTranscripts.getState().texts, [id!]: text };
    keep(texts);
    useTranscripts.setState({ texts, download: null });
  } catch {
    useTranscripts.setState((s) => ({ failed: { ...s.failed, [id!]: true }, download: null }));
  } finally {
    sources.delete(id!);
    useTranscripts.setState({ busy: null });
    void next();
  }
}

/** Ask for a voice note's transcript (on screen): worked out when its turn comes, newest asked first. */
export function wantTranscript(id: string, audio: () => Promise<string>) {
  const state = useTranscripts.getState();
  if (id in state.texts || state.failed[id] || state.busy === id) return;
  sources.set(id, audio);
  useTranscripts.setState({ waiting: [id, ...state.waiting.filter((w) => w !== id)] });
  void next();
}

/** A note scrolled away before its turn: not worked out for now. */
export function dropTranscript(id: string) {
  sources.delete(id);
  useTranscripts.setState((s) => ({ waiting: s.waiting.filter((w) => w !== id) }));
}

/** "Download now" on cellular: go ahead with the one-time download. */
export function allowTranscriptDownload() {
  allowCellular = true;
  useTranscripts.setState({ heldForWifi: false });
  void next();
}

/** Try one again (it failed: no audio yet, or the download broke off). */
export function retryTranscript(id: string, audio: () => Promise<string>) {
  useTranscripts.setState((s) => {
    const failed = { ...s.failed };
    delete failed[id];
    return { failed };
  });
  wantTranscript(id, audio);
}

// Back on Wi-Fi with notes waiting: carry on.
if (typeof window !== "undefined") {
  const c = (navigator as Navigator & { connection?: EventTarget }).connection;
  c?.addEventListener?.("change", () => {
    if (useTranscripts.getState().heldForWifi && !onCellular()) {
      useTranscripts.setState({ heldForWifi: false });
      void next();
    }
  });
}
