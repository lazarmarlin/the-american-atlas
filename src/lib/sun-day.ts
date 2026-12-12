/**
 * The sun's day at a place in more detail than sun.ts (the usual astronomy, as in SunCalc): for
 * the golden hour at a place (the light photographers want, the sun between 6° up and setting) and
 * sunset. Times are Dates (show them in local time); null when the sun doesn't get there that day
 * (the far north in summer and winter).
 */
const RAD = Math.PI / 180;
const DAY_MS = 86_400_000;
const J1970 = 2440588;
const J2000 = 2451545;
const E = RAD * 23.4397;

const toJulian = (date: Date) => date.getTime() / DAY_MS - 0.5 + J1970;
const fromJulian = (j: number) => new Date((j + 0.5 - J1970) * DAY_MS);
const toDays = (date: Date) => toJulian(date) - J2000;
const declination = (l: number) => Math.asin(Math.sin(E) * Math.sin(l));
const solarMeanAnomaly = (d: number) => RAD * (357.5291 + 0.98560028 * d);
function eclipticLongitude(m: number) {
  const c = RAD * (1.9148 * Math.sin(m) + 0.02 * Math.sin(2 * m) + 0.0003 * Math.sin(3 * m));
  return m + c + RAD * 102.9372 + Math.PI;
}
const J0 = 0.0009;
const julianCycle = (d: number, lw: number) => Math.round(d - J0 - lw / (2 * Math.PI));
const approxTransit = (ht: number, lw: number, n: number) => J0 + (ht + lw) / (2 * Math.PI) + n;
const solarTransitJ = (ds: number, m: number, l: number) => J2000 + ds + 0.0053 * Math.sin(m) - 0.0069 * Math.sin(2 * l);
const hourAngle = (h: number, phi: number, d: number) => Math.acos((Math.sin(h) - Math.sin(phi) * Math.sin(d)) / (Math.cos(phi) * Math.cos(d)));

export type SunDay = {
  /** The sun comes up, and goes down (its top edge at the horizon). */
  sunrise: Date | null;
  sunset: Date | null;
  /** The morning golden hour ends (the sun 6° up), and the evening one starts. */
  morningGoldenEnd: Date | null;
  eveningGoldenStart: Date | null;
  /** The sky's dark enough for the first stars (the sun 6° down). */
  dusk: Date | null;
};

/** The sun's day at a place, for the day `date` falls on there (about). */
export function sunDay(date: Date, lat: number, lon: number): SunDay {
  const lw = RAD * -lon;
  const phi = RAD * lat;
  const d = toDays(date);
  const n = julianCycle(d, lw);
  const ds = approxTransit(0, lw, n);
  const m = solarMeanAnomaly(ds);
  const l = eclipticLongitude(m);
  const dec = declination(l);
  const noon = solarTransitJ(ds, m, l);
  const at = (deg: number): [Date | null, Date | null] => {
    const w = hourAngle(deg * RAD, phi, dec);
    if (!Number.isFinite(w)) return [null, null];
    const set = solarTransitJ(approxTransit(w, lw, n), m, l);
    const rise = noon - (set - noon);
    return [fromJulian(rise), fromJulian(set)];
  };
  const [sunrise, sunset] = at(-0.833);
  const [goldenMorning, goldenEvening] = at(6);
  const [, dusk] = at(-6);
  return { sunrise, sunset, morningGoldenEnd: goldenMorning, eveningGoldenStart: goldenEvening, dusk };
}

/** "6:12 PM" in this phone's time. */
export const clockOf = (d: Date) => d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
