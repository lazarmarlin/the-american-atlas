/**
 * Bureau contracts on the server (contracts.ts has the rules): this week's board, taking one,
 * dropping it, and getting paid. Progress is checked against what you've really done since you
 * took it: catches, filed photos, night recordings, and bait you've cooked.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { contractByKey, contractsFor, progress, stepCount, stepText, type Contract, type Done } from "@/lib/contracts";
import { bountyWeek, isNight } from "@/lib/photo-market";

type Sql = Awaited<ReturnType<typeof import("@/lib/db").getSql>>;
async function openSql() {
  const { getSql } = await import("@/lib/db");
  return getSql();
}
const ms = (v: unknown) => (v == null ? 0 : v instanceof Date ? v.getTime() : new Date(String(v)).getTime());
const KEY_RE = /^\d{1,6}:[a-z-]{2,30}$/;

async function doneSince(sql: Sql, userId: string, since: number): Promise<Done> {
  const { creatureById, sunHour } = await import("@/lib/cryptids");
  const from = new Date(since).toISOString();
  const [catches, photos, recordings, cooked] = await Promise.all([
    sql<{ kind: string; spot_id: string; spot_kind: string; county: string; state: string; lon: number; caught_at: unknown }>`
      select kind, spot_id, spot_kind, county, state, lon, caught_at from cryptid_specimens
      where user_id = ${userId} and not test and gifted_from is null and caught_at > ${from} order by caught_at limit 500
    `,
    sql<{ kind: string; grade: number | null; clear: boolean; filed_at: unknown }>`
      select kind, grade, clear, filed_at from cryptid_photos
      where user_id = ${userId} and not hoax and filed_at > ${from} order by filed_at limit 500
    `,
    sql<{ kind: string | null; at: unknown }>`select kind, at from hunt_recordings where user_id = ${userId} and at > ${from} order by at limit 200`,
    sql<{ collected_at: unknown }>`select collected_at from cryptid_cooking where user_id = ${userId} and collected_at is not null and collected_at > ${from} order by collected_at limit 200`,
  ]);
  return {
    catches: catches.map((c) => {
      const at = ms(c.caught_at);
      return { kind: c.kind, tier: creatureById.get(c.kind)?.tier ?? null, spot: c.spot_id, spotKind: c.spot_kind, county: c.county, state: c.state, at, night: isNight(sunHour(at, Number(c.lon))) };
    }),
    photos: photos.map((p) => ({ kind: p.kind, tier: creatureById.get(p.kind)?.tier ?? null, grade: p.grade == null ? null : Number(p.grade), clear: Boolean(p.clear), at: ms(p.filed_at) })),
    recordings: recordings.map((r) => ({ heard: Boolean(r.kind), at: ms(r.at) })),
    cooked: cooked.map((c) => ({ at: ms(c.collected_at) })),
  };
}

export type ContractView = {
  key: string;
  id: string;
  title: string;
  client: string;
  blurb: string;
  pay: number;
  trophy: string;
  level: number;
  until: number;
  steps: { text: string; doneAt: number | null; have: number; need: number }[];
  state: "open" | "taken" | "done" | "paid" | "locked" | "expired";
  takenAt: number | null;
};

function view(c: Contract, row: { taken_at: unknown; done_at: unknown; dropped: boolean } | undefined, done: Done | null, level: number, now: number): ContractView {
  const takenAt = row && !row.dropped ? ms(row.taken_at) : null;
  const marks = takenAt && done ? progress(c.list, takenAt, done) : c.list.map(() => null);
  // "2 of 3" counts from when the step before it was done.
  const starts = [takenAt ?? 0, ...marks.slice(0, -1).map((m) => m ?? 0)];
  const steps = c.list.map((s, i) => ({
    text: stepText(s),
    doneAt: marks[i] ?? null,
    have: takenAt && done && (i === 0 || marks[i - 1]) ? Math.min(stepCount(s, starts[i]!, done), "n" in s ? s.n : 1) : 0,
    need: "n" in s ? s.n : 1,
  }));
  const state: ContractView["state"] = row?.done_at
    ? "paid"
    : takenAt && marks.every((m) => m != null)
      ? "done"
      : takenAt
        ? now > c.until
          ? "expired"
          : "taken"
        : level < (c.level ?? 0)
          ? "locked"
          : now > c.until
            ? "expired"
            : "open";
  return { key: c.key, id: c.id, title: c.title, client: c.client, blurb: c.blurb, pay: c.pay, trophy: c.trophy, level: c.level ?? 0, until: c.until, steps, state, takenAt };
}

async function board(sql: Sql, userId: string) {
  const { userLevel } = await import("@/lib/hunt");
  const now = Date.now();
  const week = bountyWeek(now);
  const list = contractsFor(week);
  const [rows, level] = await Promise.all([
    sql<{ contract: string; taken_at: unknown; done_at: unknown; dropped: boolean }>`select contract, taken_at, done_at, dropped from hunt_contracts where user_id = ${userId} and contract like ${`${week}:%`}`,
    userLevel(sql, userId),
  ]);
  const byKey = new Map(rows.map((r) => [r.contract, r]));
  const open = rows.find((r) => !r.done_at && !r.dropped);
  const done = open ? await doneSince(sql, userId, ms(open.taken_at)) : null;
  return { week, level: level.level, contracts: list.map((c) => view(c, byKey.get(c.key), byKey.get(c.key) === open ? done : null, level.level, now)) };
}

export const myContracts = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => board(await openSql(), context.userId));

/** Take a contract (one at a time; taking another drops the one you had). */
export const takeContract = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: { key: string }) => {
    if (!KEY_RE.test(d?.key ?? "")) throw new Error("Bad contract.");
    return d;
  })
  .handler(async ({ data, context }) => {
    const sql = await openSql();
    const c = contractByKey(data.key);
    if (!c || c.week !== bountyWeek()) throw new Error("That contract's not on the board this week.");
    const { userLevel } = await import("@/lib/hunt");
    if ((await userLevel(sql, context.userId)).level < (c.level ?? 0)) throw new Error(`That one's for hunters at level ${c.level} and up.`);
    const had = await sql<{ done_at: unknown }>`select done_at from hunt_contracts where user_id = ${context.userId} and contract = ${c.key}`;
    if (had[0]?.done_at) throw new Error("You've already finished that one this week.");
    await sql`update hunt_contracts set dropped = true where user_id = ${context.userId} and done_at is null and not dropped and contract <> ${c.key}`;
    // Taking it again (after dropping it) starts it over.
    await sql`
      insert into hunt_contracts (user_id, contract) values (${context.userId}, ${c.key})
      on conflict (user_id, contract) do update set taken_at = now(), dropped = false where hunt_contracts.done_at is null
    `;
    return board(sql, context.userId);
  });

export const dropContract = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: { key: string }) => {
    if (!KEY_RE.test(d?.key ?? "")) throw new Error("Bad contract.");
    return d;
  })
  .handler(async ({ data, context }) => {
    const sql = await openSql();
    await sql`update hunt_contracts set dropped = true where user_id = ${context.userId} and contract = ${data.key} and done_at is null`;
    return board(sql, context.userId);
  });

/** Turn in a finished contract: the pay, and its trophy (to your room, or storage if it's full). */
export const claimContract = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: { key: string }) => {
    if (!KEY_RE.test(d?.key ?? "")) throw new Error("Bad contract.");
    return d;
  })
  .handler(async ({ data, context }) => {
    const sql = await openSql();
    const c = contractByKey(data.key);
    if (!c) throw new Error("Bad contract.");
    const row = (await sql<{ taken_at: unknown; done_at: unknown; dropped: boolean }>`select taken_at, done_at, dropped from hunt_contracts where user_id = ${context.userId} and contract = ${c.key}`)[0];
    if (!row || row.dropped) throw new Error("You haven't taken that contract.");
    if (row.done_at) throw new Error("You've been paid for that one.");
    const done = await doneSince(sql, context.userId, ms(row.taken_at));
    const marks = progress(c.list, ms(row.taken_at), done);
    if (marks.some((m) => m == null)) throw new Error("Not finished yet.");
    // Late is late: the last step has to be done before the week ran out.
    if (Math.max(...(marks as number[])) > c.until) throw new Error("You finished after the contract ran out. The Bureau doesn't pay late.");
    await sql`insert into hunt_wallet (user_id, cash, film) values (${context.userId}, 0, 0) on conflict (user_id) do nothing`;
    const paid = await sql<{ cash: number }>`
      with done as (
        update hunt_contracts set done_at = now() where user_id = ${context.userId} and contract = ${c.key} and done_at is null and not dropped returning 1
      ), pay as (
        update hunt_wallet set cash = cash + ${c.pay} where user_id = ${context.userId} and exists (select 1 from done) returning cash
      ), led as (
        insert into hunt_ledger (id, user_id, amount, reason, ref) select ${`hl-${crypto.randomUUID()}`}, ${context.userId}, ${c.pay}, 'contract', ${c.key} from done
      )
      select cash from pay
    `;
    if (!paid[0]) throw new Error("You've been paid for that one.");
    const { giveTrophy } = await import("@/lib/pets");
    const where = await giveTrophy(sql, context.userId, c.trophy);
    return { pay: c.pay, cash: Number(paid[0].cash), trophy: c.trophy, where, board: await board(sql, context.userId) };
  });

/** Development only (browser tests): do the work for the contract you've taken (or just its first step). */
export const devContractWork = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: { key: string; steps?: number }) => d)
  .handler(async ({ data, context }) => {
    if (!import.meta.env.DEV) throw new Error("Not here.");
    const sql = await openSql();
    const c = contractByKey(data.key);
    if (!c) throw new Error("Bad contract.");
    const { CREATURES, creatureById } = await import("@/lib/cryptids");
    const u = context.userId;
    let t = Date.now();
    const next = () => new Date((t += 2)).toISOString();
    const pickKind = (s: { kind?: string; tier?: string }) => s.kind ?? CREATURES.find((k) => k.tier === (s.tier ?? "common") && !k.sacred)!.id;
    for (const s of c.list.slice(0, data.steps ?? c.list.length)) {
      if (s.t === "record") await sql`insert into hunt_recordings (id, user_id, kind, quality, spot_id, win, at) values (${`nr-${crypto.randomUUID()}`}, ${u}, ${CREATURES[0]!.id}, 50, ${`dev-${crypto.randomUUID()}`}, 1, ${next()})`;
      else if (s.t === "cook") for (let i = 0; i < s.n; i++) await sql`insert into cryptid_cooking (id, user_id, food, started_at, collected_at) values (${`ck-${crypto.randomUUID()}`}, ${u}, 'pasty', now(), ${next()})`;
      else if (s.t === "photo") {
        const kind = pickKind(s);
        await sql`insert into cryptid_photos (specimen_id, user_id, kind, quality, clear, grade, filed_at) values (${`cs-${crypto.randomUUID()}`}, ${u}, ${kind}, 90, true, ${s.grade}, ${next()})`;
      } else {
        const kind = pickKind(s);
        // Night: a catch at midnight local (lon 0 keeps it simple).
        for (let i = 0; i < s.n; i++) {
          const at = s.night ? new Date(Math.floor(t / 86_400_000) * 86_400_000 + 86_400_000 + i * 60_000).toISOString() : next();
          if (s.night) t = Math.max(t, new Date(at).getTime());
          await sql`
            insert into cryptid_specimens (id, user_id, kind, spot_id, spot_kind, county, state, lat, lon, win, traits, caught_at)
            values (${`cs-${crypto.randomUUID()}`}, ${u}, ${kind}, ${`dev-${crypto.randomUUID()}`}, ${s.spotKind ?? creatureById.get(kind)?.habitats[0] ?? "woods"}, ${`County ${i}`}, 'WI', 44, 0, ${i}, '{}'::jsonb, ${at})
          `;
        }
      }
    }
    return board(sql, context.userId);
  });
