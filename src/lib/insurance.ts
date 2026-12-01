/**
 * Gear insurance from Sasquatch Mutual: a week's policy. While it's on, gear the weather wrecks
 * (soaked in the rain, lost in the snow, cracked on the ice, taken by a storm) is replaced, up
 * to CLAIMS a policy. Bad luck that isn't the weather (a dog runs off with it) isn't covered.
 * The premium goes by the next few days' forecast where you are: it rises before storms.
 */
import type { WeatherKind } from "@/lib/weather-ahead";

export const POLICY_DAYS = 7;
export const CLAIMS = 3;
export const BASE_PREMIUM = 14;
export const INSURER = "Sasquatch Mutual";
const RISK: Record<WeatherKind, number> = { clear: 1, cloud: 1, fog: 1.3, rain: 1.8, snow: 2.2, ice: 2.4, storm: 3 };

/** The premium for the forecast's worst day (and how many rough days are coming). */
export function premiumFor(days: WeatherKind[]): number {
  const worst = Math.max(1, ...days.map((d) => RISK[d] ?? 1));
  const rough = days.filter((d) => (RISK[d] ?? 1) >= 1.8).length;
  return Math.round(BASE_PREMIUM * worst * (1 + 0.1 * rough));
}

export type Policy = { until: number; claims: number; premium: number };
export const policyOn = (p: Policy | null | undefined, now = Date.now()) => Boolean(p && p.until > now && p.claims < CLAIMS);
