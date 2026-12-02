/**
 * The day's jobs at the places in town (town-places.ts): bring what they want from your bag, at that
 * kind of real place near you, for a few dollars. One a place a day.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { castById } from "@/lib/cast";
import { JOB_FEET, jobOf, placeById, townDay, type PlaceId } from "@/lib/town-places";

const g = globalThis as { __devStoryNow?: number | null };
/** The same clock as the stories (development tests can move it). */
const clock = () => (import.meta.env.DEV && g.__devStoryNow ? g.__devStoryNow : Date.now());

/** Which places you've done today's job at. */
export const myTownJobs = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const day = townDay(clock());
    const rows = await sql<{ place: string; job: string }>`select place, job from town_job where user_id = ${context.userId} and day = ${day}`;
    return { day, done: rows.map((r) => r.place as PlaceId) };
  });

export const doTownJob = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const lat = Number(row.lat);
    const lon = Number(row.lon);
    const where = Number.isFinite(lat) && Number.isFinite(lon) && /^\d{1,5}\/\d{1,5}$/.test(String(row.tile ?? "")) ? { lat, lon, tile: String(row.tile), accuracy: Number(row.accuracy) || 0, mocked: row.mocked === true } : null;
    return { place: String(row.place ?? "") as PlaceId, where };
  })
  .handler(async ({ context, data }) => {
    const place = placeById.get(data.place);
    if (!place) throw new Error("No such place.");
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const now = clock();
    const day = townDay(now);
    const job = jobOf(place, now);
    const first = castById.get(job.who)!.name.split(" ")[0];
    const done = await sql`select 1 from town_job where user_id = ${context.userId} and day = ${day} and place = ${place.id}`;
    if (done[0]) throw new Error(`You've done ${place.name}'s job today. There'll be another tomorrow.`);
    if (place.at) {
      const w = data.where;
      if (!w) throw new Error(`Go to ${place.atWords} near you first.`);
      if (w.mocked) throw new Error("This phone is reporting a made-up location.");
      const { readServerTile } = await import("@/lib/hunt");
      const { feetBetween } = await import("@/lib/cryptids");
      const tile = await readServerTile(sql, w.tile);
      const slack = Math.min(50, Math.max(0, w.accuracy * 3.28 - 30));
      const near = (tile?.supplies ?? []).some((p) => place.at!.includes(p[1]) && feetBetween(w.lat, w.lon, p[3], p[4]) <= JOB_FEET + slack);
      if (!near) throw new Error(`${first}'s job is at ${place.atWords}: find one near you (within ${JOB_FEET} feet).`);
    }
    const kind = job.wants.startsWith("gear:") ? job.wants.slice(5) : null;
    const have = await sql<{ item: string }>`
      select item from cryptid_bag where user_id = ${context.userId} and n > 0
        and (item = ${job.wants} or (${kind}::text is not null and item like ${`brand:${kind ?? "-"}:%`}))
      order by item = ${job.wants} desc limit 1
    `;
    if (!have[0]) throw new Error(`${first} needs ${job.wantsWords}. Find some and come back.`);
    // Claim the day's job first, so a double tap can't pay twice.
    const claimed = await sql`insert into town_job (user_id, day, place, job) values (${context.userId}, ${day}, ${place.id}, ${job.id}) on conflict do nothing returning job`;
    if (!claimed[0]) throw new Error(`You've done ${place.name}'s job today. There'll be another tomorrow.`);
    const spent = await sql`update cryptid_bag set n = n - 1 where user_id = ${context.userId} and item = ${have[0].item} and n > 0 returning n`;
    if (!spent[0]) {
      await sql`delete from town_job where user_id = ${context.userId} and day = ${day} and place = ${place.id}`;
      throw new Error(`${first} needs ${job.wantsWords}. Find some and come back.`);
    }
    await sql`delete from cryptid_bag where user_id = ${context.userId} and item = ${have[0].item} and n <= 0`;
    await sql`insert into hunt_wallet (user_id) values (${context.userId}) on conflict (user_id) do nothing`;
    await sql`update hunt_wallet set cash = cash + ${job.pay} where user_id = ${context.userId}`;
    await sql`insert into hunt_ledger (id, user_id, amount, reason, ref) values (${`hl-${crypto.randomUUID()}`}, ${context.userId}, ${job.pay}, ${"town-job"}, ${job.id})`;
    return { day, place: place.id, pay: job.pay, thanks: job.thanks };
  });
