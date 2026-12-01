/** The hunt's latest location (from its live watch), for things that need where you are right now (the chest). */
export type HuntFix = { lat: number; lon: number; accuracy: number | null; at: number };
let latest: HuntFix | null = null;
export const setHuntFix = (fix: HuntFix) => {
  latest = fix;
};
/** The latest fix if it's recent enough. */
export const huntFix = (maxAgeMs = 60_000) => (latest && Date.now() - latest.at <= maxAgeMs ? latest : null);
