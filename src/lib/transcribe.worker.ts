/**
 * Voice note transcripts, made on the phone (transcribe.ts sends the audio here): Whisper (base,
 * English) running in the browser through transformers.js, loaded from its CDN the first time.
 * Its files (about 100 MB) are kept by the browser, so it's a one-time download.
 *
 * In: { id, audio: Float32Array at 16 kHz mono }. Out: { id, text } or { id, error }, and
 * { progress } while the model downloads.
 */
const LIB = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js";
const MODEL = "onnx-community/whisper-base.en";

type Recognizer = (audio: Float32Array, options: Record<string, unknown>) => Promise<{ text: string } | { text: string }[]>;
let recognizer: Promise<Recognizer> | null = null;

function load(): Promise<Recognizer> {
  recognizer ??= (async () => {
    const lib = await import(/* @vite-ignore */ LIB);
    lib.env.allowLocalModels = false;
    lib.env.useBrowserCache = true;
    const files = new Map<string, { loaded: number; total: number }>();
    const pipe = await lib.pipeline("automatic-speech-recognition", MODEL, {
      dtype: { encoder_model: "q8", decoder_model_merged: "q8" },
      device: "wasm",
      progress_callback: (p: { status: string; file?: string; loaded?: number; total?: number }) => {
        if (p.status !== "progress" || !p.file) return;
        files.set(p.file, { loaded: p.loaded ?? 0, total: p.total ?? 0 });
        let loaded = 0;
        let total = 0;
        for (const f of files.values()) {
          loaded += f.loaded;
          total += f.total;
        }
        self.postMessage({ progress: total ? loaded / total : 0 });
      },
    });
    return pipe as Recognizer;
  })().catch((err) => {
    recognizer = null;
    throw err;
  });
  return recognizer;
}

self.onmessage = async (event: MessageEvent<{ id: string; audio: Float32Array } | { warm: true }>) => {
  const data = event.data;
  if ("warm" in data) {
    try {
      await load();
      self.postMessage({ ready: true });
    } catch (err) {
      self.postMessage({ ready: false, error: String((err as Error)?.message ?? err) });
    }
    return;
  }
  try {
    const run = await load();
    const out = await run(data.audio, { chunk_length_s: 30, stride_length_s: 5 });
    const text = (Array.isArray(out) ? out.map((o) => o.text).join(" ") : out.text).replace(/\s+/g, " ").trim();
    self.postMessage({ id: data.id, text });
  } catch (err) {
    self.postMessage({ id: data.id, error: String((err as Error)?.message ?? err) });
  }
};
