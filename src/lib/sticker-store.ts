/**
 * Your own stickers on the phone (my-stickers.ts keeps them with your account): the list, each one's
 * picture (kept here once fetched: they never change), and making a sticker from a picture.
 */
import { create } from "zustand";
import { kvStore } from "@/lib/idb-kv";
import type { MySticker } from "@/lib/my-stickers";

const pictures = kvStore("atlas-stickers");

type State = { list: MySticker[] | null; images: Record<string, string>; loading: boolean };
export const useMyStickers = create<State>(() => ({ list: null, images: {}, loading: false }));

/** The list, and the pictures it's missing (from the phone first, else the server). */
export async function loadMyStickers(force = false) {
  const now = useMyStickers.getState();
  if (now.loading || (now.list && !force)) return;
  useMyStickers.setState({ loading: true });
  try {
    const { listMyStickers, myStickerImage } = await import("@/lib/my-stickers");
    const list = await listMyStickers();
    useMyStickers.setState({ list });
    for (const s of list) {
      if (useMyStickers.getState().images[s.id]) continue;
      let image = await pictures.get<string>(s.id).catch(() => null);
      if (!image) {
        image = (await myStickerImage({ data: { id: s.id } }).catch(() => null))?.image ?? null;
        if (image) void pictures.put(s.id, image).catch(() => undefined);
      }
      if (image) useMyStickers.setState((st) => ({ images: { ...st.images, [s.id]: image! } }));
    }
  } finally {
    useMyStickers.setState({ loading: false });
  }
}

/** Keep a sticker (a picture already made into one). */
export async function addMySticker(image: string) {
  const { saveMySticker } = await import("@/lib/my-stickers");
  const s = await saveMySticker({ data: { image } });
  void pictures.put(s.id, image).catch(() => undefined);
  useMyStickers.setState((st) => ({ list: [s, ...(st.list ?? [])], images: { ...st.images, [s.id]: image } }));
  return s;
}

export async function deleteMySticker(id: string) {
  const { removeMySticker } = await import("@/lib/my-stickers");
  await removeMySticker({ data: { id } });
  void pictures.drop([id]).catch(() => undefined);
  useMyStickers.setState((st) => ({ list: (st.list ?? []).filter((s) => s.id !== id) }));
}

/** Whether it's already one of yours (the same picture). */
export function haveSticker(image: string) {
  return Object.values(useMyStickers.getState().images).includes(image);
}

const MAX_SIDE = 512;
const MAX_CHARS = 200_000;

/**
 * A picture made into a sticker: no bigger than 512 px, empty (see-through) edges trimmed, as WebP
 * (see-through kept) where the phone can make it, else PNG; smaller until it's under ~150 KB.
 */
/**
 * Whether a picture is a cut-out (a sticker copied from Google Photos, say): see-through around
 * most of its edge. A plain photo isn't, and goes as a photo.
 */
export async function looksLikeSticker(file: Blob): Promise<boolean> {
  if (file.type && !/png|webp|gif/.test(file.type)) return false;
  const bitmap = await createImageBitmap(file).catch(() => null);
  const img = bitmap ?? (await loadImage(file).catch(() => null));
  if (!img) return false;
  const w0 = img.width;
  const h0 = img.height;
  if (!w0 || !h0) return false;
  const k = Math.min(1, 160 / Math.max(w0, h0));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w0 * k));
  c.height = Math.max(1, Math.round(h0 * k));
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(img as CanvasImageSource, 0, 0, c.width, c.height);
  const { data, width, height } = g.getImageData(0, 0, c.width, c.height);
  let edge = 0;
  let clear = 0;
  for (let x = 0; x < width; x++)
    for (const y of [0, height - 1]) {
      edge++;
      if (data[(y * width + x) * 4 + 3]! < 24) clear++;
    }
  for (let y = 1; y < height - 1; y++)
    for (const x of [0, width - 1]) {
      edge++;
      if (data[(y * width + x) * 4 + 3]! < 24) clear++;
    }
  return edge > 0 && clear / edge >= 0.5;
}

export async function makeSticker(file: Blob): Promise<string> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  const img = bitmap ?? (await loadImage(file));
  const w0 = "width" in img ? img.width : 0;
  const h0 = "height" in img ? img.height : 0;
  if (!w0 || !h0) throw new Error("That picture couldn't be opened.");
  // Trim see-through edges (a cut-out on a big empty canvas).
  const probe = document.createElement("canvas");
  const ps = Math.min(1, 1024 / Math.max(w0, h0));
  probe.width = Math.max(1, Math.round(w0 * ps));
  probe.height = Math.max(1, Math.round(h0 * ps));
  const pg = probe.getContext("2d", { willReadFrequently: true })!;
  pg.drawImage(img as CanvasImageSource, 0, 0, probe.width, probe.height);
  const box = opaqueBox(pg.getImageData(0, 0, probe.width, probe.height));
  const sx = box ? box.x / ps : 0;
  const sy = box ? box.y / ps : 0;
  const sw = box ? box.w / ps : w0;
  const sh = box ? box.h / ps : h0;
  const webp = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 1;
    return c.toDataURL("image/webp").startsWith("data:image/webp");
  })();
  for (let side = MAX_SIDE; side >= 128; side = Math.round(side * 0.8)) {
    const scale = Math.min(1, side / Math.max(sw, sh));
    const out = document.createElement("canvas");
    out.width = Math.max(1, Math.round(sw * scale));
    out.height = Math.max(1, Math.round(sh * scale));
    const g = out.getContext("2d")!;
    g.drawImage(img as CanvasImageSource, sx, sy, sw, sh, 0, 0, out.width, out.height);
    for (const q of webp ? [0.9, 0.8, 0.65] : [1]) {
      const url = webp ? out.toDataURL("image/webp", q) : out.toDataURL("image/png");
      if (url.length <= MAX_CHARS) return url;
    }
  }
  throw new Error("That picture's too detailed for a sticker. Try a smaller one.");
}

function loadImage(file: Blob) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That picture couldn't be opened."));
    };
    img.src = url;
  });
}

/** The box around everything that isn't see-through (null: nothing to trim, or nothing at all). */
function opaqueBox(data: ImageData) {
  const { width, height } = data;
  let x0 = width;
  let y0 = height;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (data.data[(y * width + x) * 4 + 3]! > 8) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) return null;
  if (x0 === 0 && y0 === 0 && x1 === width - 1 && y1 === height - 1) return null;
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}
