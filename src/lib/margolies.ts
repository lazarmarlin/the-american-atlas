/**
 * Roadside attractions from John Margolies' Roadside America photographs (Library of Congress, no
 * known restrictions; scripts/import-margolies.py). Each has the year he shot it, his photo, and the
 * town (the place's spot is the town's, not the exact one). Some are gone now.
 */
export type Margolies = { year: string; photo: string; page: string; town: string };

type Rows = Record<string, [string, string, string, string]>;
let job: Promise<Rows> | null = null;
const all = (): Promise<Rows> =>
  (job ??= fetch("/atlas/margolies.json")
    .then((r) => (r.ok ? (r.json() as Promise<Rows>) : ({} as Rows)))
    .catch(() => {
      job = null;
      return {} as Rows;
    }));

export const isMargolies = (id: string) => /^p:roadside:[A-Z]{2}:mrg\d+$/.test(id);

export async function margoliesFor(id: string): Promise<Margolies | null> {
  if (!isMargolies(id)) return null;
  const row = (await all())[id];
  if (!row) return null;
  const [year, num, lccn, town] = row;
  return {
    year,
    photo: num ? `https://tile.loc.gov/storage-services/service/pnp/mrg/${num}r.jpg` : "",
    page: `https://www.loc.gov/pictures/collection/mrg/item/${lccn}/`,
    town,
  };
}

/** Every one's year, for lists ("Photographed 1987"). */
export async function margoliesYears(): Promise<Map<string, string>> {
  return new Map(Object.entries(await all()).map(([id, r]) => [id, r[0]]));
}
