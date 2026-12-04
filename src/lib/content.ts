/**
 * Live content: Critter posts and accounts, Hollow Creek stories, gear ads and pictures added after a
 * build went out, kept on Cloudflare R2 under hunt/content/ so phones get them without an app update.
 *
 *   hunt/content/manifest.json      what's live: { v, packs: [{ id, kind, h, src, at }], images: { name: { h, src } } }
 *   hunt/content/p/<h>.json         a pack's body (named by its hash, so it never changes)
 *   hunt/content/i/<name>.<h>.webp  a picture
 *
 * Packs come from the repo (scripts/sync-content.mjs, at every build: /critter, /stories,
 * /content/ads, and every picture in public/hunt-glyphs) or are published from the app by an admin
 * (Money › Wallet › Live content). The server reads the manifest (content.server.ts) and hands it to
 * phones (content-api.ts), which keep a copy (content-sync.ts). Both apply it here, on top of what
 * came with the app, so the server and every phone with the same version see the same thing.
 */
import { checkAccount, checkPost } from "../../critter/rules.mjs";
import { checkStory } from "../../stories/rules.mjs";
import { BRANDS, COLLABS, type BrandId } from "@/lib/brands";
import { setLiveAds, setLiveCritter, type Account, type Kind, type LiveAd, type Template } from "@/lib/critter";
import { setLiveStories } from "@/lib/storylines";
import { syncStoryDecor } from "@/lib/station";
import { setLiveGlyphs } from "@/lib/live-glyphs";
import { checkSquatchPack } from "../../squatch/rules.mjs";
import { setLiveSquatch } from "@/lib/squatch-shops";

export const PACK_KINDS = ["critter-posts", "critter-accounts", "story", "ads", "squatch"] as const;
export type PackKind = (typeof PACK_KINDS)[number];
export const PACK_NAMES: Record<PackKind, string> = { "critter-posts": "Critter posts", "critter-accounts": "Critter accounts", story: "A Hollow Creek story", ads: "Gear ads", squatch: "Squatchslist goods" };
export type Source = "repo" | "admin";
export type Pack = { id: string; kind: PackKind; h: string; src: Source; at: number };
export type Manifest = { v: number; packs: Pack[]; images: Record<string, { h: string; src: Source }> };
/** What the phone gets: every live pack's body, and the live pictures' versions. */
export type LiveBundle = { v: number; packs: { id: string; kind: PackKind; body: unknown }[]; images: Record<string, string>; /** Pictures published from the app: these win over the app's own copy of the same name. */ replace?: string[] };

export const PACK_ROOT = "hunt/content";
export const MANIFEST_KEY = `${PACK_ROOT}/manifest.json`;
export const packKey = (h: string) => `${PACK_ROOT}/p/${h}.json`;
export const imageKey = (name: string, h: string) => `${PACK_ROOT}/i/${name}.${h}.webp`;
export const IMAGE_NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const slug = (v: unknown) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(String(v ?? "")) && String(v).length <= 60;
const BRAND_IDS = new Set<string>([...BRANDS, ...COLLABS].map((b) => b.id));

/** Gear ads: [{ id, brand, text, image? }]. */
export function checkAds(body: unknown): { ads: LiveAd[]; problems: string[] } {
  const problems: string[] = [];
  const ads: LiveAd[] = [];
  if (!Array.isArray(body)) return { ads, problems: ["should be a JSON array [ … ]"] };
  body.forEach((row, i) => {
    const r = (row ?? {}) as Record<string, unknown>;
    const text = String(r.text ?? "").replace(/\s+/g, " ").trim();
    const at = `ad ${i + 1}`;
    if (!slug(r.id)) return problems.push(`${at}: id should be lowercase words joined by dashes`);
    if (!BRAND_IDS.has(String(r.brand))) return problems.push(`${at}: brand should be one of ${[...BRAND_IDS].join(", ")}`);
    if (!text) return problems.push(`${at}: no text`);
    if (text.length > 200) return problems.push(`${at}: longer than 200 characters`);
    if (r.image != null && !IMAGE_NAME.test(String(r.image))) return problems.push(`${at}: image should be a picture's name, like "ad-${String(r.id)}"`);
    ads.push({ id: String(r.id), brand: r.brand as BrandId, text, ...(r.image ? { image: String(r.image) } : {}) });
  });
  return { ads, problems };
}

/** Whether a pack's body is usable, and how many things are in it. */
export function checkPack(kind: PackKind, body: unknown): { problems: string[]; count: number } {
  if (kind === "story") {
    const { story, problems } = checkStory(body);
    return { problems, count: story ? 1 : 0 };
  }
  if (kind === "ads") {
    const { ads, problems } = checkAds(body);
    return { problems, count: ads.length };
  }
  if (kind === "squatch") {
    const { pack, problems } = checkSquatchPack(body);
    return { problems, count: pack ? pack.sellers.length + pack.decor.length + pack.pets.length + pack.recipes.length : 0 };
  }
  if (!Array.isArray(body)) return { problems: ["should be a JSON array [ … ]"], count: 0 };
  const problems: string[] = [];
  let count = 0;
  body.forEach((row, i) => {
    const r = kind === "critter-posts" ? checkPost(row) : checkAccount(row);
    if (r.error) problems.push(`#${i + 1}: ${r.error}`);
    else count++;
  });
  return { problems, count };
}

let appliedV = -1;
/** Put a bundle's content into the game (again only when its version changed). */
export function applyLive(bundle: LiveBundle) {
  if (bundle.v === appliedV) return;
  appliedV = bundle.v;
  const posts: Template[] = [];
  const accounts: Account[] = [];
  const stories: unknown[] = [];
  const ads: LiveAd[] = [];
  const squatch: unknown[] = [];
  for (const p of bundle.packs) {
    if (p.kind === "story") stories.push(p.body);
    else if (p.kind === "squatch") squatch.push(p.body);
    else if (p.kind === "ads") ads.push(...checkAds(p.body).ads);
    else if (Array.isArray(p.body))
      for (const row of p.body) {
        if (p.kind === "critter-posts") {
          const { post } = checkPost(row);
          if (post) posts.push({ kind: post.kind as Kind, text: post.text });
        } else {
          const { account } = checkAccount(row);
          if (account) accounts.push({ ...account, kinds: account.kinds as Kind[] });
        }
      }
  }
  setLiveCritter(posts, accounts);
  setLiveStories(stories);
  syncStoryDecor();
  setLiveSquatch(squatch);
  setLiveAds(ads);
  setLiveGlyphs(bundle.images, bundle.replace ?? []);
}
export const liveVersion = () => appliedV;
