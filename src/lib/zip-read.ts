/**
 * Reads a .zip a file at a time, straight from the Blob: only the directory
 * at the end is read up front, so a zipped Signal backup of several gigabytes
 * doesn't have to fit in memory. Stored and deflated entries, and zip64.
 */
import { Inflate, inflateSync } from "fflate";
import type { ByteSource } from "@/lib/signal-stream";

export type ZipEntry = {
  name: string;
  size: number;
  open: () => Promise<Uint8Array>;
  /** Its bytes a piece at a time (for a file too big to hold at once). */
  source: () => Promise<ByteSource>;
};

const u16 = (d: DataView, at: number) => d.getUint16(at, true);
const u32 = (d: DataView, at: number) => d.getUint32(at, true);
const u64 = (d: DataView, at: number) => Number(d.getBigUint64(at, true));

async function slice(blob: Blob, from: number, to: number) {
  return new DataView(await blob.slice(from, to).arrayBuffer());
}

async function dataStart(blob: Blob, local: number) {
  const head = await slice(blob, local, local + 30);
  if (u32(head, 0) !== 0x04034b50) throw new Error("That .zip is damaged.");
  return local + 30 + u16(head, 26) + u16(head, 28);
}

export async function readZip(blob: Blob): Promise<Map<string, ZipEntry>> {
  const tailLen = Math.min(blob.size, 65_557 + 20);
  const tail = await slice(blob, blob.size - tailLen, blob.size);
  let eocd = -1;
  for (let i = tail.byteLength - 22; i >= 0; i--) {
    if (u32(tail, i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("That isn't a .zip file.");
  let count = u16(tail, eocd + 10);
  let dirSize = u32(tail, eocd + 12);
  let dirAt = u32(tail, eocd + 16);
  // zip64: the real numbers are in the zip64 end record, pointed to just before.
  if ((dirAt === 0xffffffff || count === 0xffff || dirSize === 0xffffffff) && eocd >= 20 && u32(tail, eocd - 20) === 0x07064b50) {
    const recAt = u64(tail, eocd - 20 + 8);
    const rec = await slice(blob, recAt, recAt + 56);
    if (u32(rec, 0) !== 0x06064b50) throw new Error("That .zip is damaged.");
    count = u64(rec, 32);
    dirSize = u64(rec, 40);
    dirAt = u64(rec, 48);
  }
  const dir = await slice(blob, dirAt, dirAt + dirSize);
  const td = new TextDecoder();
  const out = new Map<string, ZipEntry>();
  let at = 0;
  for (let n = 0; n < count && at + 46 <= dir.byteLength; n++) {
    if (u32(dir, at) !== 0x02014b50) throw new Error("That .zip is damaged.");
    const method = u16(dir, at + 10);
    let csize = u32(dir, at + 20);
    let size = u32(dir, at + 24);
    const nameLen = u16(dir, at + 28);
    const extraLen = u16(dir, at + 30);
    const commentLen = u16(dir, at + 32);
    let local = u32(dir, at + 42);
    const name = td.decode(new Uint8Array(dir.buffer, dir.byteOffset + at + 46, nameLen));
    // zip64 extra field: the sizes and offset that didn't fit, in this order.
    let e = at + 46 + nameLen;
    const extraEnd = e + extraLen;
    while (e + 4 <= extraEnd) {
      const id = u16(dir, e);
      const len = u16(dir, e + 2);
      if (id === 1) {
        let p = e + 4;
        if (size === 0xffffffff) (size = u64(dir, p)), (p += 8);
        if (csize === 0xffffffff) (csize = u64(dir, p)), (p += 8);
        if (local === 0xffffffff) local = u64(dir, p);
      }
      e += 4 + len;
    }
    at = extraEnd + commentLen;
    if (name.endsWith("/")) continue;
    const entry: ZipEntry = {
      name,
      size,
      source: async () => {
        const start = await dataStart(blob, local);
        const piece = 4 << 20;
        if (method !== 0 && method !== 8) throw new Error("That .zip is packed in a way this app can't open.");
        return {
          size,
          chunks: async function* () {
            const out: Uint8Array[] = [];
            const inflate = method === 8 ? new Inflate((chunk) => out.push(chunk)) : null;
            for (let at = 0; at < csize; at += piece) {
              const part = new Uint8Array(await blob.slice(start + at, start + Math.min(csize, at + piece)).arrayBuffer());
              if (!inflate) {
                yield part;
                continue;
              }
              inflate.push(part, at + piece >= csize);
              while (out.length) yield out.shift()!;
            }
          },
        };
      },
      open: async () => {
        const start = await dataStart(blob, local);
        const data = new Uint8Array(await blob.slice(start, start + csize).arrayBuffer());
        if (method === 0) return data;
        if (method === 8) return inflateSync(data, { out: new Uint8Array(size) });
        throw new Error("That .zip is packed in a way this app can't open.");
      },
    };
    out.set(name.replace(/\\/g, "/"), entry);
  }
  return out;
}
