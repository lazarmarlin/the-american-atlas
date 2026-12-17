/**
 * Squatchslist's weekly batch (squatch/README.md): once a week an AI (Anthropic, ANTHROPIC_API_KEY)
 * makes a new seller and new furniture, pets and secret recipes, Grok (xAI, XAI_API_KEY) draws the
 * furniture and the seller in the game's engraving style, and it all goes live (content.ts, a
 * "squatch" pack plus its pictures on R2) with no review and no app update.
 *
 * Started by the weekly cron (/api/squatch-weekly), by the first Squatchslist visit of a week that
 * hasn't had its batch (a fallback), or by an admin (Money › Wallet › Live content). Made once a
 * week whoever starts it (sq_weeks). Without an xAI key the pictures are skipped: the emoji stand in.
 */
import { checkSquatchPack, type SquatchPack } from "../../squatch/rules.mjs";
import { sellerGlyph } from "@/lib/squatch-shops";

type Sql = Awaited<ReturnType<typeof import("@/lib/db").getSql>>;

const MODEL = "claude-haiku-5-5";
const IMAGE_MODEL = "grok-imagine-image-2.0";

/** The house style for every picture (the same words as the hand-made prompts). */
export const ART_STYLE =
  "An old naturalist engraving, as an object on its own. Fine black ink line work and cross-hatching on cream paper, mostly black and warm gray with one small touch of muted {accent}. Centered, three-quarter view, light from the upper left, plenty of empty paper around it, nothing touching the edges. No border, no ground shadow, no text, no letters.";
export const PORTRAIT_STYLE =
  "An old naturalist engraving portrait, head and shoulders, of {who}. Fine black ink line work and cross-hatching on cream paper, mostly black and warm gray with one small touch of muted {accent}. Centered, plenty of empty paper around them. No border, no text, no letters.";

export type WeekResult = { week: number; state: "done" | "skipped" | "failed" | "busy"; note: string };

/** Make this week's batch, unless it's made (or being made). force: try again after a failure. */
export async function runSquatchWeek(opts: { force?: boolean; now?: number; ai?: unknown } = {}): Promise<WeekResult> {
  const { sqDay } = await import("@/lib/squatch");
  const { sqWeek } = await import("@/lib/squatch-shops");
  const week = sqWeek(sqDay(opts.now ?? Date.now()));
  const { getSql } = await import("@/lib/db");
  const sql = await getSql();
  const claimed = await sql<{ week: number }>`
    insert into sq_weeks (week) values (${week})
    on conflict (week) do update set state = 'making', at = now(), note = null
      where (sq_weeks.state = 'making' and sq_weeks.at < now() - interval '15 minutes')
        or (sq_weeks.state = 'failed' and (${Boolean(opts.force)} or sq_weeks.at < now() - interval '1 hour'))
    returning week
  `;
  if (!claimed[0]) {
    const row = (await sql<{ state: string; note: string | null }>`select state, note from sq_weeks where week = ${week}`)[0];
    return { week, state: row?.state === "making" ? "busy" : "skipped", note: row?.note ?? "" };
  }
  try {
    const note = await makeWeek(sql, week, opts.ai);
    await sql`update sq_weeks set state = 'done', at = now(), note = ${note} where week = ${week}`;
    // The pictures, as many as there's time for (the rest on later visits).
    const art = await drawWeekArt(sql, week, 99).catch((e) => (e instanceof Error ? e.message : "failed"));
    return { week, state: "done", note: `${note} ${typeof art === "string" ? art : art.text}` };
  } catch (e) {
    const note = e instanceof Error ? e.message.slice(0, 300) : "failed";
    await sql`update sq_weeks set state = 'failed', at = now(), note = ${note} where week = ${week}`;
    return { week, state: "failed", note };
  }
}

type ArtJob = { name: string; cut: boolean; prompt: string };

/**
 * Draw what's still to draw for a week (up to `limit` pictures, three at a time), publishing each
 * batch as it lands, so a run that's stopped part way keeps what it finished. Claimed for 4 minutes
 * so two visits don't draw the same ones. What went wrong (no key, Grok's answer, the cutout) is kept
 * in art_note, for the admin panel.
 */
export async function drawWeekArt(sql: Sql, week: number, limit = 3): Promise<{ drawn: number; left: number; text: string }> {
  const key = (await import("@/lib/env.server")).env("XAI_API_KEY");
  const got = await sql<{ art_left: unknown }>`
    update sq_weeks set art_at = now()
    where week = ${week} and art_left is not null and jsonb_array_length(art_left) > 0 and (art_at is null or art_at < now() - interval '4 minutes')
    returning art_left
  `;
  if (!got[0]) return { drawn: 0, left: 0, text: "" };
  let left = (typeof got[0].art_left === "string" ? JSON.parse(got[0].art_left) : got[0].art_left) as ArtJob[];
  if (!key) {
    await sql`update sq_weeks set art_note = ${"No XAI_API_KEY on the server: nothing drawn."} where week = ${week}`;
    return { drawn: 0, left: left.length, text: "No XAI_API_KEY: nothing drawn." };
  }
  const { writeBytes } = await import("@/lib/files.server");
  const { imageKey } = await import("@/lib/content");
  const { readManifest, writeManifest } = await import("@/lib/content.server");
  let drawn = 0;
  let problem = "";
  while (left.length && drawn < limit) {
    const batch = left.slice(0, Math.min(3, limit - drawn));
    const results = await Promise.all(
      batch.map(async (j) => {
        try {
          const img = await grokImage(key, j.prompt);
          return { j, bytes: await toGlyph(img, j.cut) };
        } catch (e) {
          problem = `${j.name}: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300);
          return { j, bytes: null };
        }
      }),
    );
    const done = results.filter((r): r is { j: ArtJob; bytes: Uint8Array } => Boolean(r.bytes));
    if (done.length) {
      const m = await readManifest();
      for (const r of done) {
        const h = await hashOf(r.bytes);
        await writeBytes(imageKey(r.j.name, h), r.bytes, "image/webp");
        m.images[r.j.name] = { h, src: "admin" };
      }
      m.v = Math.max(Date.now(), m.v + 1);
      await writeManifest(m);
    }
    drawn += done.length;
    // Drawn ones come off the list; ones that failed go to the back, for next time.
    left = [...left.slice(batch.length), ...results.filter((r) => !r.bytes).map((r) => r.j)];
    await sql`update sq_weeks set art_left = ${JSON.stringify(left)}::jsonb, art_note = ${problem || null}, art_at = now() where week = ${week}`;
    if (!done.length) break;
  }
  // Let the next visit carry on straight away.
  await sql`update sq_weeks set art_at = null where week = ${week}`;
  const text = `Drawn ${drawn}${left.length ? `, ${left.length} still to draw` : ""}${problem ? ` (last problem: ${problem})` : ""}.`;
  return { drawn, left: left.length, text };
}

/** A week whose pictures aren't all drawn yet (for the visit that carries on drawing them). */
export async function weekArtLeft(sql: Sql, week: number) {
  const r = await sql<{ n: number }>`select coalesce(jsonb_array_length(art_left), 0)::int as n from sq_weeks where week = ${week} and state = 'done' and (art_at is null or art_at < now() - interval '4 minutes')`.catch(() => []);
  return Number(r[0]?.n ?? 0);
}

/** Whether this week's batch is made (for the lazy fallback on a Squatchslist visit). */
export async function weekIsMade(sql: Sql, week: number) {
  // A run that died part way (the function was stopped) is tried again after 15 minutes, a failed one after an hour.
  return Boolean((await sql`select 1 from sq_weeks where week = ${week} and (state = 'done' or (state = 'making' and at > now() - interval '15 minutes') or (state = 'failed' and at > now() - interval '1 hour'))`)[0]);
}

async function makeWeek(sql: Sql, week: number, given?: unknown): Promise<string> {
  const { filesOn, writeBytes } = await import("@/lib/files.server");
  if (!filesOn()) throw new Error("No storage (R2) set up: nothing to publish to.");
  const { ensureLive } = await import("@/lib/content.server");
  await ensureLive();
  // 1. What's new this week, from the AI (or given, in tests).
  const raw = given ?? (await askForPack(week));
  if (!raw) throw new Error("The AI didn't answer.");
  const pack = await settle(raw, week);
  const total = pack.sellers.length + pack.decor.length + pack.pets.length + pack.recipes.length;
  if (total < 3) throw new Error(`Too little came back that passed the rules (${total}).`);
  // 2. Up it goes first (with stand-in pictures), so a slow or failing Grok never holds the week up.
  const { packKey } = await import("@/lib/content");
  const { readManifest, writeManifest } = await import("@/lib/content.server");
  const text = JSON.stringify(pack);
  const bytes = new TextEncoder().encode(text);
  const h = await hashOf(bytes);
  await writeBytes(packKey(h), bytes, "application/json");
  const m = await readManifest();
  const id = `auto/squatch/week-${week}`;
  m.packs = [...m.packs.filter((p) => p.id !== id), { id, kind: "squatch", h, src: "admin", at: Date.now() }];
  m.v = Math.max(Date.now(), m.v + 1);
  await writeManifest(m);
  // 3. Pictures, from Grok: each piece of furniture, and each new seller. Queued, then drawn a few at
  // a time (here, and again on later visits if this run is stopped first): see drawWeekArt.
  const jobs: ArtJob[] = [
    ...pack.decor.map((d) => ({ name: `decor-${d.id}`, cut: true, prompt: `${ART_STYLE.replace("{accent}", d.accent || "red")} The object: ${d.art || d.name}.` })),
    ...pack.sellers.map((s) => ({ name: sellerGlyph(s.handle), cut: false, prompt: PORTRAIT_STYLE.replace("{who}", s.art || s.name).replace("{accent}", "ochre") })),
  ];
  await sql`update sq_weeks set art_left = ${JSON.stringify(jobs)}::jsonb, art_at = null, art_note = null where week = ${week}`;
  // Up on Squatchslist today, not only from tomorrow (today's listings may already be made).
  await listToday(sql, pack).catch(() => undefined);
  return `Week ${week}: ${pack.sellers.length} seller${pack.sellers.length === 1 ? "" : "s"}, ${pack.decor.length} furniture, ${pack.pets.length} pets, ${pack.recipes.length} recipes. Pictures to draw: ${jobs.length}.`;
}


async function listToday(sql: Sql, pack: SquatchPack) {
  const { ensureLive } = await import("@/lib/content.server");
  await ensureLive();
  const { sqDay, saleSection } = await import("@/lib/squatch");
  const { PETS } = await import("@/lib/station");
  const day = sqDay();
  // Today's board not made yet: making it will list this week's things anyway.
  const made = await sql`select 1 from sq_days where day = ${day} and state in ('done', 'full')`;
  if (!made[0]) return;
  const listed = new Set((await sql<{ item: string }>`select item from sq_posts where day = ${day} and item is not null`).map((r) => r.item));
  const now = Date.now();
  const rows = [
    ...pack.decor.map((d) => ({ who: d.seller, title: d.name, body: d.blurb, item: `decor:${d.id}`, price: d.price })),
    ...pack.pets.map((p) => ({ who: p.seller, title: `${p.name}, ${PETS[p.species].name.toLowerCase()}, needs a home`, body: p.blurb, item: `pet:${p.id}`, price: p.price })),
    ...pack.recipes.map((r) => ({ who: r.seller, title: `Secret recipe: ${r.food}`, body: r.blurb, item: `recipe:${r.id}`, price: r.price })),
  ];
  for (const r of rows) {
    if (listed.has(r.item)) continue;
    await sql`insert into sq_posts (id, user_id, who, section, title, body, item, qty, price_cents, day, created_at, expires_at)
      values (${`sq-${crypto.randomUUID()}`}, ${null}, ${r.who}, ${saleSection(r.item)}, ${r.title}, ${r.body}, ${r.item}, 1, ${r.price * 100}, ${day}, ${new Date(now)}, ${new Date(now + 2 * 86_400_000)})
      on conflict do nothing`;
  }
}

/**
 * Clean up what the AI sent: through the rules, ids made this week's own (so they never clash with
 * anything before), sellers that already exist kept as they are, and nothing that's already a name.
 */
async function settle(raw: unknown, week: number): Promise<SquatchPack> {
  const { pack, problems } = checkSquatchPack(raw);
  if (!pack) throw new Error(`Nothing usable came back${problems.length ? `: ${problems.slice(0, 3).join("; ")}` : ""}.`);
  const { SELLERS, sellerByHandle } = await import("@/lib/squatch-shops");
  const { DECOR } = await import("@/lib/station");
  const { SECRET_RECIPES } = await import("@/lib/hunt-recipes");
  const own = (id: string) => `w${week}-${id}`.slice(0, 50);
  const sellers = pack.sellers.filter((s) => !sellerByHandle.has(s.handle.toLowerCase()));
  const handles = new Set([...SELLERS, ...sellers].map((s) => s.handle.toLowerCase()));
  const ok = (h: string) => handles.has(h.toLowerCase());
  const names = new Set(DECOR.map((d) => d.name.toLowerCase()));
  const foods = new Set(SECRET_RECIPES.map((r) => r.food.toLowerCase()));
  return {
    week,
    sellers,
    decor: pack.decor.filter((d) => ok(d.seller) && !names.has(d.name.toLowerCase())).map((d) => ({ ...d, id: own(d.id) })),
    pets: pack.pets.filter((p) => ok(p.seller)).map((p) => ({ ...p, id: own(p.id) })),
    recipes: pack.recipes.filter((r) => ok(r.seller) && !foods.has(r.food.toLowerCase())).map((r) => ({ ...r, id: own(r.id) })),
  };
}

/** The prompt (the same one as squatch/README.md, for making a pack by hand). */
export async function packPrompt(week: number) {
  const { SELLERS, SQ_PETS, squatchDecor } = await import("@/lib/squatch-shops");
  const { SECRET_RECIPES } = await import("@/lib/hunt-recipes");
  const { QUIRKS, PETS } = await import("@/lib/station");
  const R = await import("../../squatch/rules.mjs");
  const sellers = SELLERS.map((s) => `@${s.handle} (${s.name}, sells ${s.sells}): ${s.bio}`).join("\n");
  const quirks = Object.entries(QUIRKS).map(([id, q]) => `${id}: ${q.name} (${q.line})`).join("\n");
  const species = R.SPECIES.map((s) => `${s} (${PETS[s as keyof typeof PETS].name})`).join(", ");
  const taken = [...squatchDecor().map((d) => d.name), ...SQ_PETS.map((p) => p.name), ...SECRET_RECIPES.map((r) => r.food)].join("; ");
  return {
    system:
      "You stock Squatchslist, a Craigslist parody inside a family-friendly cryptid-hunting game set around the small town of Hollow Creek. Classified-ad voice: deadpan, specific, a little desperate, funny. No swearing, nothing sexual, no real people, no real brands, no links or contact details. You answer with one JSON object and nothing else.",
    user: `This is week ${week}. Make this week's new things.

The sellers already on Squatchslist (only sell what they sell):
${sellers}

Already for sale (don't repeat these names): ${taken}

Write one JSON object:
{
  "sellers": [ one NEW seller: { "handle": letters/numbers/_ 3-24, "name", "emoji", "bio": one funny line, "sells": "decor"|"pets"|"recipes", "art": what they look like for an engraved portrait (one sentence, no text in it) } ],
  "decor": [ 3 pieces: { "id": lowercase-with-dashes, "name", "emoji", "slot": "wall"|"floor"|"desk", "comfort": 1-3, "price": comfort 1 $${R.DECOR_PRICE[1].join("-")}, 2 $${R.DECOR_PRICE[2].join("-")}, 3 $${R.DECOR_PRICE[3].join("-")}, "seller": a decor seller's handle, "blurb": the listing (1-3 sentences), "art": what to draw (one sentence: the object itself, its details, nothing else), "accent": one muted color for a single small touch (like "brass", "red", "teal") } ],
  "pets": [ 2 pets: { "id", "name", "species": one of ${species}, "breed": null (or for hound: ${R.BREEDS.hound.join(", ")}; for cat: ${R.BREEDS.cat.join(", ")}), "variant": null or one of ${R.VARIANT_IDS.join(", ")} (rare look; at most one of the two), "quirk": one of the quirks below, "price": $${R.PET_PRICE.plain.join("-")} ($${R.PET_PRICE.rare.join("-")} with a variant), "seller": a pets seller's handle, "blurb": the listing, its personality matching its quirk } ],
  "recipes": [ 3 secret bait recipes: { "id", "food": a dish name, "needs": 2-3 total from ${R.INGREDIENT_IDS.join(", ")} like {"meat":1,"flour":1}, "effect": "any" (calls whatever's around) | "rare" (only rare creatures) | "sometimes" (half the time) | "dud" (never works), at least one dud and one that works, "blurb": the listing (never says whether it works), "fail": for sometimes/dud, what happens when nothing comes (one funny sentence; else ""), "price": $${R.RECIPE_PRICE.join("-")}, "seller": a recipes seller's handle } ]
}
The new seller may sell some of this week's things (use their handle). Quirks:
${quirks}`,
  };
}

async function askForPack(week: number): Promise<unknown> {
  const { env } = await import("@/lib/env.server");
  const key = env("ANTHROPIC_API_KEY");
  if (!key) throw new Error("No AI key (ANTHROPIC_API_KEY).");
  const { system, user } = await packPrompt(week);
  const res = await fetch(process.env.ANTHROPIC_URL || "https://api.anthropic.com/v1/messages", {
    method: "POST",
    signal: AbortSignal.timeout(75_000),
    headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model: MODEL, max_tokens: 4000, system, messages: [{ role: "user", content: user }] }),
  });
  if (!res.ok) throw new Error(`The AI said ${res.status}.`);
  const json = (await res.json()) as { content?: { type: string; text?: string }[] };
  const text = json.content?.find((c) => c.type === "text")?.text ?? "";
  const a = text.indexOf("{");
  const b = text.lastIndexOf("}");
  if (a < 0 || b <= a) throw new Error("The AI's answer had no JSON in it.");
  return JSON.parse(text.slice(a, b + 1));
}

/** One picture from Grok (xAI's images API), as bytes. */
async function grokImage(key: string, prompt: string): Promise<Uint8Array> {
  const res = await fetch(`${process.env.XAI_URL || "https://api.x.ai/v1"}/images/generations`, {
    method: "POST",
    signal: AbortSignal.timeout(75_000),
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({ model: IMAGE_MODEL, prompt, n: 1, response_format: "b64_json" }),
  });
  if (!res.ok) throw new Error(`Grok said ${res.status}: ${(await res.text().catch(() => "")).slice(0, 160)}`);
  const json = (await res.json()) as { data?: { b64_json?: string; url?: string }[] };
  const d = json.data?.[0];
  if (d?.b64_json) return Uint8Array.from(Buffer.from(d.b64_json, "base64"));
  if (d?.url) {
    const img = await fetch(d.url, { signal: AbortSignal.timeout(60_000) });
    if (!img.ok) throw new Error(`Couldn't fetch Grok's picture (${img.status})`);
    return new Uint8Array(await img.arrayBuffer());
  }
  throw new Error("Grok sent no picture");
}

/**
 * A picture as the game's glyph: 224 px webp. Furniture is cut off its paper (the paper reachable
 * from the edges goes clear, with a soft edge, and specks of ink in it go too), like every other
 * plate; a portrait keeps its paper.
 */
export async function toGlyph(input: Uint8Array, cut: boolean): Promise<Uint8Array> {
  const sharp = (await import("sharp")).default;
  if (!cut) {
    const out = await sharp(input).resize(224, 224, { fit: "cover" }).webp({ quality: 82 }).toBuffer();
    return new Uint8Array(out);
  }
  const W = 512;
  const { data, info } = await sharp(input).resize(W, W, { fit: "inside" }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  const px = (i: number) => [data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!];
  // The paper: the median of the border.
  const border: number[][] = [];
  for (let x = 0; x < w; x += 2) border.push(px(x), px((h - 1) * w + x));
  for (let y = 0; y < h; y += 2) border.push(px(y * w), px(y * w + w - 1));
  const med = [0, 1, 2].map((c) => border.map((p) => p[c]!).sort((a, b) => a - b)[border.length >> 1]!);
  const paper = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const [r, g, b] = px(i);
    paper[i] = Math.hypot(r! - med[0]!, g! - med[1]!, b! - med[2]!) < 26 ? 1 : 0;
  }
  // Paper reachable from the edges is outside.
  const outside = new Uint8Array(w * h);
  const stack: number[] = [];
  const push = (i: number) => {
    if (paper[i] && !outside[i]) {
      outside[i] = 1;
      stack.push(i);
    }
  };
  for (let x = 0; x < w; x++) {
    push(x);
    push((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    push(y * w);
    push(y * w + w - 1);
  }
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % w;
    if (x > 0) push(i - 1);
    if (x < w - 1) push(i + 1);
    if (i >= w) push(i - w);
    if (i < w * (h - 1)) push(i + w);
  }
  // Small specks of ink out in the paper go too.
  const seen = new Uint8Array(w * h);
  const keep = new Uint8Array(w * h);
  for (let s = 0; s < w * h; s++) {
    if (outside[s] || seen[s]) continue;
    const blob: number[] = [s];
    seen[s] = 1;
    for (let k = 0; k < blob.length; k++) {
      const i = blob[k]!;
      const x = i % w;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
        if (j < 0 || j >= w * h || outside[j] || seen[j]) continue;
        seen[j] = 1;
        blob.push(j);
      }
    }
    if (blob.length > 150 * (W / 1024) ** 2 * 4) for (const i of blob) keep[i] = 1;
  }
  // A soft edge (a small blur of the mask).
  const alpha = Buffer.alloc(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let sum = 0;
      let n = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const yy = y + dy;
          const xx = x + dx;
          if (yy < 0 || yy >= h || xx < 0 || xx >= w) continue;
          sum += keep[yy * w + xx]!;
          n++;
        }
      alpha[y * w + x] = Math.round((255 * sum) / n);
    }
  const rgba = Buffer.from(data);
  for (let i = 0; i < w * h; i++) rgba[i * 4 + 3] = alpha[i]!;
  // Trimmed to what's left, squared up, 224 px.
  const trimmed = await sharp(rgba, { raw: { width: w, height: h, channels: 4 } }).trim({ threshold: 1 }).png().toBuffer();
  const meta = await sharp(trimmed).metadata();
  const side = Math.max(meta.width ?? 1, meta.height ?? 1) + 16;
  const out = await sharp({ create: { width: side, height: side, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: trimmed, gravity: "center" }])
    .png()
    .toBuffer();
  return new Uint8Array(await sharp(out).resize(224, 224).webp({ quality: 82 }).toBuffer());
}

async function hashOf(bytes: Uint8Array) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as unknown as ArrayBuffer));
  return [...d.slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
