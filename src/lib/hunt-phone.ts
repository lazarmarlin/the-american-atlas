/**
 * Cryptid Hunt on the phone: getting an area's hunt spots. An area someone
 * already mapped comes from its file on Cloudflare R2; a new one is looked
 * up here (the phone asks overpass.ch), uploaded to R2, and checked by the
 * server, which then points everyone at it.
 *
 * In the Android app the requests go through the app's own HTTP (no browser
 * cross-site rules); on the web, plain fetch.
 */
import type { HuntSpot } from "@/lib/cryptids";
import { huntQuery, spotsFromOverpass } from "@/lib/hunt-osm";
import { nativeApp } from "@/lib/native";

async function nativeHttp() {
  if (!nativeApp) return null;
  const { CapacitorHttp } = await import("@capacitor/core");
  return CapacitorHttp;
}

async function getText(url: string, timeoutMs: number): Promise<{ status: number; text: string }> {
  const http = await nativeHttp();
  if (http) {
    const res = await http.get({ url, responseType: "text", connectTimeout: timeoutMs, readTimeout: timeoutMs });
    return { status: res.status, text: typeof res.data === "string" ? res.data : JSON.stringify(res.data) };
  }
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  return { status: res.status, text: await res.text() };
}

async function putJson(url: string, body: string) {
  const http = await nativeHttp();
  if (http) {
    const res = await http.put({ url, data: body, headers: { "Content-Type": "application/json" } });
    if (res.status < 200 || res.status >= 300) throw new Error(`Upload ${res.status}`);
    return;
  }
  const res = await fetch(url, { method: "PUT", body, headers: { "Content-Type": "application/json" } });
  if (!res.ok) throw new Error(res.status === 403 ? "Upload refused (check the R2 bucket's CORS allows PUT)" : `Upload ${res.status}`);
}

/** An area's spots from its file on R2. */
export async function downloadTile(url: string): Promise<HuntSpot[]> {
  const res = await getText(url, 20_000);
  if (res.status < 200 || res.status >= 300) throw new Error(`Couldn't download the area (${res.status})`);
  const list = JSON.parse(res.text) as unknown;
  return Array.isArray(list) ? (list as HuntSpot[]) : [];
}

/** Ask overpass.ch for a tile (a GET, the query in the address) and turn the answer into spots. */
export async function lookUpTile(tile: string, overpass: string): Promise<HuntSpot[]> {
  const url = `${overpass}?data=${encodeURIComponent(huntQuery(tile))}`;
  let res: { status: number; text: string };
  try {
    res = await getText(url, 70_000);
  } catch (err) {
    const e = err as Error;
    throw new Error(`overpass.ch: ${e?.name === "TimeoutError" ? "timed out" : (e?.message ?? "couldn't connect")}`);
  }
  if (res.status !== 200) throw new Error(`overpass.ch: ${res.status} ${res.text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 80)}`);
  const json = JSON.parse(res.text) as { elements?: unknown[]; remark?: string };
  if (!json.elements) throw new Error(`overpass.ch: ${json.remark ?? "no answer"}`);
  if (json.remark && /timed out|out of memory/i.test(json.remark)) throw new Error(`overpass.ch: ${json.remark.slice(0, 100)}`);
  return spotsFromOverpass(tile, json.elements as Parameters<typeof spotsFromOverpass>[1]);
}

export async function uploadTile(url: string, spots: HuntSpot[]) {
  await putJson(url, JSON.stringify(spots));
}
