/**
 * A tiny protobuf reader and writer: just enough of the wire format for
 * Signal's backup files (Backup.proto, LocalArchive.proto, the older
 * Backups.proto). Fields are read by number, the way the .proto files list them.
 */

const te = new TextEncoder();
const td = new TextDecoder();

/** Builds one message. Fields are written in the order they're added. */
export class PbWriter {
  private parts: Uint8Array[] = [];
  private size = 0;

  private push(bytes: Uint8Array) {
    this.parts.push(bytes);
    this.size += bytes.length;
  }

  private tag(field: number, wire: number) {
    this.push(varint(field * 8 + wire));
  }

  /** uint32 / uint64 / bool / enum. Zero is skipped (proto3 default) unless `always`. */
  num(field: number, value: number | bigint | boolean | null | undefined, always = false) {
    if (value == null) return this;
    const n = typeof value === "boolean" ? (value ? 1 : 0) : value;
    if (!always && (n === 0 || n === 0n)) return this;
    this.tag(field, 0);
    this.push(varint(n));
    return this;
  }

  bytes(field: number, value: Uint8Array | null | undefined, always = false) {
    if (!value || (!always && !value.length)) return this;
    this.tag(field, 2);
    this.push(varint(value.length));
    this.push(value);
    return this;
  }

  str(field: number, value: string | null | undefined, always = false) {
    if (value == null || (!always && !value)) return this;
    return this.bytes(field, te.encode(value), true);
  }

  /** A nested message (written even when empty: an empty message still says "this one"). */
  msg(field: number, value: PbWriter | null | undefined) {
    if (!value) return this;
    return this.bytes(field, value.finish(), true);
  }

  finish(): Uint8Array {
    const out = new Uint8Array(this.size);
    let at = 0;
    for (const part of this.parts) {
      out.set(part, at);
      at += part.length;
    }
    return out;
  }
}

export function pb() {
  return new PbWriter();
}

export function varint(value: number | bigint): Uint8Array {
  let n = BigInt(value);
  if (n < 0n) n = BigInt.asUintN(64, n);
  const out: number[] = [];
  do {
    let byte = Number(n & 0x7fn);
    n >>= 7n;
    if (n > 0n) byte |= 0x80;
    out.push(byte);
  } while (n > 0n);
  return Uint8Array.from(out);
}

/** A message read from bytes: each field number's values, in order. */
export class PbReader {
  private fields = new Map<number, (bigint | Uint8Array)[]>();

  constructor(bytes: Uint8Array) {
    let at = 0;
    while (at < bytes.length) {
      const [key, a] = readVarint(bytes, at);
      at = a;
      const field = Number(key >> 3n);
      const wire = Number(key & 7n);
      let value: bigint | Uint8Array;
      if (wire === 0) {
        const [v, b] = readVarint(bytes, at);
        value = v;
        at = b;
      } else if (wire === 2) {
        const [len, b] = readVarint(bytes, at);
        const end = b + Number(len);
        if (end > bytes.length) throw new Error("Cut-off protobuf field");
        value = bytes.subarray(b, end);
        at = end;
      } else if (wire === 1) {
        value = bytes.subarray(at, at + 8);
        at += 8;
      } else if (wire === 5) {
        value = bytes.subarray(at, at + 4);
        at += 4;
      } else {
        throw new Error(`Unknown protobuf wire type ${wire}`);
      }
      const list = this.fields.get(field);
      if (list) list.push(value);
      else this.fields.set(field, [value]);
    }
  }

  has(field: number) {
    return this.fields.has(field);
  }

  num(field: number): number {
    const v = this.fields.get(field)?.at(-1);
    return typeof v === "bigint" ? Number(v) : 0;
  }

  bool(field: number) {
    return this.num(field) !== 0;
  }

  bytes(field: number): Uint8Array | null {
    const v = this.fields.get(field)?.at(-1);
    return v instanceof Uint8Array ? v : null;
  }

  str(field: number): string {
    const v = this.bytes(field);
    return v ? td.decode(v) : "";
  }

  msg(field: number): PbReader | null {
    const v = this.bytes(field);
    return v ? new PbReader(v) : null;
  }

  msgs(field: number): PbReader[] {
    return (this.fields.get(field) ?? []).filter((v): v is Uint8Array => v instanceof Uint8Array).map((v) => new PbReader(v));
  }

  /** Little-endian double (wire type 1). */
  double(field: number): number {
    const v = this.fields.get(field)?.at(-1);
    if (!(v instanceof Uint8Array) || v.length !== 8) return 0;
    return new DataView(v.buffer, v.byteOffset, 8).getFloat64(0, true);
  }
}

export function readVarint(bytes: Uint8Array, at: number): [bigint, number] {
  let result = 0n;
  let shift = 0n;
  for (;;) {
    if (at >= bytes.length) throw new Error("Cut-off varint");
    const byte = bytes[at++];
    result |= BigInt(byte & 0x7f) << shift;
    if (!(byte & 0x80)) return [result, at];
    shift += 7n;
    if (shift > 70n) throw new Error("Varint too long");
  }
}

/** Messages one after another, each with its length first (a varint). */
export function delimited(messages: Uint8Array[]): Uint8Array {
  const parts = messages.flatMap((m) => [varint(m.length), m]);
  return concat(parts);
}

/** Splits varint-length-delimited messages. */
export function* readDelimited(bytes: Uint8Array): Generator<Uint8Array> {
  let at = 0;
  while (at < bytes.length) {
    const [len, a] = readVarint(bytes, at);
    const end = a + Number(len);
    if (end > bytes.length) throw new Error("The backup is cut off.");
    yield bytes.subarray(a, end);
    at = end;
  }
}

export function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
