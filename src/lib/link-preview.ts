/**
 * Link previews for chat messages (friend-chat.tsx › LinkCard): a page's title, site and picture.
 * YouTube from its oEmbed (title, channel, thumbnail); anything else from the page's Open Graph tags
 * (Instagram, news sites, …). The server fetches only public addresses (never one inside a private
 * network), small and quick, and keeps the answer a week by a hash of the address, except for links
 * in encrypted chats (`keep: false`), which aren't kept at all. The picture comes back as a data URL,
 * so it shows without the phone fetching from the other site.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";

export type LinkPreview = { url: string; title: string; site: string; image: string | null };

const PAGE_BYTES = 600_000;
const IMAGE_BYTES = 450_000;
const WAIT_MS = 6000;

/** Addresses inside a private network (or this machine): never fetched. */
export function privateAddress(ip: string) {
  const v4 = ip.replace(/^::ffff:/, "");
  if (/^\d+\.\d+\.\d+\.\d+$/.test(v4)) {
    const [a, b] = v4.split(".").map(Number) as [number, number];
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v6 = ip.toLowerCase();
  return v6 === "::1" || v6 === "::" || v6.startsWith("fc") || v6.startsWith("fd") || v6.startsWith("fe80");
}

async function allowed(raw: string): Promise<URL | null> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password) return null;
  const { lookup } = await import("node:dns/promises");
  const found = await lookup(url.hostname, { all: true }).catch(() => []);
  if (!found.length) return null;
  // Tests run a page on this machine; nowhere else may.
  const devLocal = process.env.NODE_ENV !== "production" && process.env.LINK_PREVIEW_LOCAL === "1";
  if (found.some((a) => privateAddress(a.address)) && !devLocal) return null;
  return url;
}

/** Fetches a public address (following up to three redirects, each checked), at most `max` bytes. */
async function grab(raw: string, max: number, accept: string): Promise<{ url: URL; type: string; bytes: Uint8Array } | null> {
  let next = raw;
  for (let hop = 0; hop < 4; hop++) {
    const url = await allowed(next);
    if (!url) return null;
    const res = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(WAIT_MS),
      headers: {
        // Many sites (Instagram among them) give their preview tags to link-preview fetchers like this one.
        "user-agent": "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
        accept,
        "accept-language": "en-US,en;q=0.8",
      },
    }).catch(() => null);
    if (!res) return null;
    if (res.status >= 300 && res.status < 400) {
      const to = res.headers.get("location");
      if (!to) return null;
      next = new URL(to, url).toString();
      continue;
    }
    if (!res.ok || !res.body) return null;
    const reader = res.body.getReader();
    const parts: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > max) {
        // A page: the start's enough (the tags are in the head). A picture: too big, skipped.
        if (accept.startsWith("image")) {
          void reader.cancel();
          return null;
        }
        parts.push(value.slice(0, value.length - (size - max)));
        void reader.cancel();
        break;
      }
      parts.push(value);
    }
    const bytes = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) {
      bytes.set(p, at);
      at += p.length;
    }
    return { url, type: res.headers.get("content-type") ?? "", bytes };
  }
  return null;
}

const decode = (s: string) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/\s+/g, " ")
    .trim();

/** The preview tags in a page's HTML: Open Graph, then Twitter's, then the <title>. */
export function readTags(html: string, base: string): { title: string; site: string; image: string | null } {
  const meta = new Map<string, string>();
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = m[0];
    const key = /(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase();
    const value = /content\s*=\s*["']([^"']*)["']/i.exec(tag)?.[1] ?? /content\s*=\s*([^\s>]+)/i.exec(tag)?.[1];
    if (key && value != null && !meta.has(key)) meta.set(key, decode(value));
  }
  const title = meta.get("og:title") ?? meta.get("twitter:title") ?? decode(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "");
  let site = meta.get("og:site_name") ?? "";
  if (!site) {
    try {
      site = new URL(base).hostname.replace(/^www\./, "");
    } catch {
      /* none */
    }
  }
  const img = meta.get("og:image:secure_url") ?? meta.get("og:image") ?? meta.get("twitter:image") ?? meta.get("twitter:image:src") ?? null;
  let image: string | null = null;
  if (img) {
    try {
      image = new URL(img, base).toString();
    } catch {
      image = null;
    }
  }
  return { title: title.slice(0, 200), site: site.slice(0, 60), image };
}

const YOUTUBE = /^(?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be)$/i;

async function pictureOf(src: string | null): Promise<string | null> {
  if (!src) return null;
  const got = await grab(src, IMAGE_BYTES, "image/avif,image/webp,image/jpeg,image/png,image/*");
  if (!got || !/^image\/(jpeg|png|webp|gif|avif)/i.test(got.type)) return null;
  return `data:${got.type.split(";")[0]};base64,${Buffer.from(got.bytes).toString("base64")}`;
}

async function fetchPreview(raw: string): Promise<LinkPreview | null> {
  const url = new URL(raw);
  if (YOUTUBE.test(url.hostname)) {
    const o = await grab(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(raw)}`, 50_000, "application/json");
    if (o) {
      try {
        const j = JSON.parse(new TextDecoder().decode(o.bytes)) as { title?: string; author_name?: string; thumbnail_url?: string };
        return { url: raw, title: String(j.title ?? "").slice(0, 200), site: j.author_name ? `YouTube · ${j.author_name}`.slice(0, 60) : "YouTube", image: await pictureOf(j.thumbnail_url ?? null) };
      } catch {
        /* fall through to the page */
      }
    }
  }
  const page = await grab(raw, PAGE_BYTES, "text/html,application/xhtml+xml");
  if (!page) return null;
  // Not a page: an image is its own preview.
  if (/^image\//i.test(page.type)) return { url: raw, title: "", site: url.hostname.replace(/^www\./, ""), image: await pictureOf(raw) };
  if (!/html/i.test(page.type)) return null;
  const tags = readTags(new TextDecoder().decode(page.bytes), page.url.toString());
  if (!tags.title && !tags.image) return null;
  return { url: raw, title: tags.title, site: tags.site, image: await pictureOf(tags.image) };
}

async function keyOf(url: string) {
  const { createHash } = await import("node:crypto");
  return createHash("sha256").update(url).digest("hex");
}

export const linkPreview = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as { url?: unknown; keep?: unknown };
    const url = String(row.url ?? "").slice(0, 2000);
    if (!/^https?:\/\/\S+$/i.test(url)) throw new Error("Not a link");
    return { url, keep: row.keep !== false };
  })
  .handler(async ({ data }): Promise<LinkPreview | null> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const key = await keyOf(data.url);
    if (data.keep) {
      const rows = await sql<{ title: string; site: string; image: string | null }>`
        select title, site, image from link_previews where key = ${key} and fetched_at > now() - interval '7 days'
      `.catch(() => []);
      const hit = rows[0];
      if (hit) return hit.title || hit.image ? { url: data.url, ...hit } : null;
    }
    const got = await fetchPreview(data.url).catch(() => null);
    if (data.keep) {
      // Kept even when there's nothing to show, so a page without tags isn't fetched over and over.
      await sql`
        insert into link_previews (key, title, site, image) values (${key}, ${got?.title ?? ""}, ${got?.site ?? ""}, ${got?.image ?? null})
        on conflict (key) do update set title = excluded.title, site = excluded.site, image = excluded.image, fetched_at = now()
      `.catch(() => undefined);
    }
    return got;
  });
