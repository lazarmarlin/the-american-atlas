/**
 * Conversation weather: the feel of a chat lately, worked out on the phone from when messages
 * came, how long they were and who sent them. Never from the words.
 */
export type Weather = "calm" | "sunny" | "breezy" | "fog" | "heat" | "storm" | "cozy" | "snow" | "rainbow" | "cloudy";
export const WEATHER: Record<Weather, { icon: string; name: string; line: string }> = {
  calm: { icon: "🌤️", name: "Calm", line: "Quiet right now." },
  sunny: { icon: "☀️", name: "Sunny", line: "Lively and even: you're both talking." },
  breezy: { icon: "🌬️", name: "Breezy", line: "Quick, short back-and-forth." },
  fog: { icon: "🌫️", name: "Fog", line: "Talking, slowly, with long gaps." },
  heat: { icon: "🔥", name: "Heat wave", line: "Fast and long: a lot being said." },
  storm: { icon: "⛈️", name: "Storm", line: "Both typing fast, late at night." },
  cozy: { icon: "🪵", name: "Cozy fire", line: "Slow, long messages on an evening." },
  snow: { icon: "❄️", name: "Snow day", line: "A lazy weekend chat." },
  rainbow: { icon: "🌈", name: "Rainbow", line: "Calm after a storm." },
  cloudy: { icon: "⛅", name: "Partly cloudy", line: "Mostly one side talking." },
};
/** Calm at night shows a moon. */
export function weatherLook(w: Weather, at = new Date()) {
  const info = WEATHER[w];
  const h = at.getHours();
  return w === "calm" && (h >= 21 || h < 6) ? { ...info, icon: "🌙", line: "Quiet right now. A clear night." } : info;
}

export type Beat = { at: number; from: string; len: number };

const median = (xs: number[]) => {
  if (!xs.length) return Infinity;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)]!;
};
const lateNight = (h: number) => h >= 23 || h < 4;

/** The weather of one stretch of talk (oldest first, at least a few messages). */
function weatherOf(beats: Beat[]): Weather {
  const gaps = beats.slice(1).map((b, i) => (b.at - beats[i]!.at) / 1000);
  const gap = median(gaps);
  const len = beats.reduce((n, b) => n + b.len, 0) / beats.length;
  const turns = beats.slice(1).filter((b, i) => b.from !== beats[i]!.from).length / Math.max(1, beats.length - 1);
  const people = new Set(beats.map((b) => b.from)).size;
  // Late at night = most of the stretch happened then, not just its last message.
  const late = beats.filter((b) => lateNight(new Date(b.at).getHours())).length / beats.length > 0.6;
  const when = new Date(beats.at(-1)!.at);
  const hour = when.getHours();
  const weekend = when.getDay() === 0 || when.getDay() === 6;
  if (people < 2 || turns < 0.15) return "cloudy";
  if (late && beats.length >= 12 && gap < 45 && turns >= 0.35) return "storm";
  if (gap < 45 && len > 60) return "heat";
  if (gap < 90 && len <= 60) return "breezy";
  if (hour >= 18 && hour < 23 && len > 70 && gap >= 120 && gap <= 1200) return "cozy";
  if (weekend && hour >= 9 && hour < 18 && gap >= 300 && gap <= 3600) return "snow";
  if (gap > 15 * 60) return "fog";
  return "sunny";
}

/** Splits talk into sittings: a gap of 45 minutes or more starts a new one. */
function sittings(beats: Beat[]): Beat[][] {
  const out: Beat[][] = [];
  for (const b of beats) {
    const cur = out.at(-1);
    if (cur && b.at - cur.at(-1)!.at < 45 * 60_000) cur.push(b);
    else out.push([b]);
  }
  return out;
}

/** The weather right now: only the last 90 minutes count, and nothing for half an hour is calm. */
export function chatWeather(beats: Beat[], now = Date.now()): Weather {
  const sorted = [...beats].filter((b) => b.at <= now + 60_000).sort((a, b) => a.at - b.at);
  const last = sorted.at(-1);
  if (!last || now - last.at > 30 * 60_000) return "calm";
  const recent = sorted.filter((b) => b.at >= now - 90 * 60_000).slice(-40);
  if (recent.length < 4) return "fog";
  const w = weatherOf(recent);
  // Calmer now, after a storm earlier tonight.
  const before = sorted.filter((b) => b.at < recent[0]!.at && b.at >= now - 4 * 3600_000).slice(-40);
  if (w !== "storm" && w !== "cloudy" && before.length >= 12 && weatherOf(before) === "storm") return "rainbow";
  return w;
}

/** "Usually picks up around 9 PM", from the hour most messages come; null with too little to go on. */
export function forecast(beats: Beat[]): string | null {
  if (beats.length < 20) return null;
  const hours = new Array(24).fill(0) as number[];
  for (const b of beats) hours[new Date(b.at).getHours()]! += 1;
  const peak = hours.indexOf(Math.max(...hours));
  const label = new Date(2026, 0, 1, peak).toLocaleTimeString(undefined, { hour: "numeric" });
  return `Usually picks up around ${label}.`;
}

/** The past week, a day at a time (oldest first): the weather of each day's longest sitting, or null when you didn't talk. */
export function climate(beats: Beat[], now = Date.now()): { day: string; weather: Weather | null }[] {
  const out: { day: string; weather: Weather | null }[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i);
    const start = d.getTime();
    const end = start + 86400_000;
    const day = beats.filter((b) => b.at >= start && b.at < end).sort((a, b) => a.at - b.at);
    const longest = sittings(day).sort((a, b) => b.length - a.length)[0];
    out.push({ day: d.toLocaleDateString(undefined, { weekday: "narrow" }), weather: longest && longest.length >= 4 ? weatherOf(longest.slice(-40)) : null });
  }
  return out;
}
