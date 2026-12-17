/**
 * Conversation weather: the feel of a chat lately, worked out on the phone from when messages
 * came, how long they were and who sent them. Never from the words.
 */
export type Weather = "sunny" | "breezy" | "fog" | "heat" | "storm" | "cozy" | "snow" | "rainbow" | "cloudy";
export const WEATHER: Record<Weather, { icon: string; name: string; line: string }> = {
  sunny: { icon: "☀️", name: "Sunny", line: "Lively and even: you're both talking." },
  breezy: { icon: "🌬️", name: "Breezy", line: "Quick, short back-and-forth." },
  fog: { icon: "🌫️", name: "Fog", line: "Quiet lately, with long gaps." },
  heat: { icon: "🔥", name: "Heat wave", line: "Fast and long: a lot being said." },
  storm: { icon: "⛈️", name: "Storm", line: "Both typing fast, late at night." },
  cozy: { icon: "🪵", name: "Cozy fire", line: "Slow, long messages on an evening." },
  snow: { icon: "❄️", name: "Snow day", line: "A lazy weekend chat." },
  rainbow: { icon: "🌈", name: "Rainbow", line: "Calm after a storm." },
  cloudy: { icon: "⛅", name: "Partly cloudy", line: "Mostly one side talking." },
};

export type Beat = { at: number; from: string; len: number };

const median = (xs: number[]) => {
  if (!xs.length) return Infinity;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)]!;
};

/** The weather of one stretch of messages (oldest first). */
function weatherOf(beats: Beat[], now: number): Weather {
  const last = beats.at(-1);
  if (!last || beats.length < 3 || now - last.at > 6 * 3600_000) return "fog";
  const gaps = beats.slice(1).map((b, i) => (b.at - beats[i]!.at) / 1000);
  const gap = median(gaps);
  const len = beats.reduce((n, b) => n + b.len, 0) / beats.length;
  const turns = beats.slice(1).filter((b, i) => b.from !== beats[i]!.from).length / (beats.length - 1);
  const when = new Date(last.at);
  const hour = when.getHours();
  const weekend = when.getDay() === 0 || when.getDay() === 6;
  if (turns < 0.15) return "cloudy";
  if ((hour >= 23 || hour < 4) && gap < 90 && beats.length >= 8) return "storm";
  if (gap < 60 && len > 60) return "heat";
  if (gap < 90 && len <= 60) return "breezy";
  if (hour >= 18 && hour < 23 && len > 70 && gap >= 120 && gap <= 1200) return "cozy";
  if (weekend && gap >= 300 && gap <= 3600) return "snow";
  if (gap > 3 * 3600) return "fog";
  return "sunny";
}

/** The last couple of hours of talk (up to 30 messages), and the stretch before it. */
function stretches(beats: Beat[]) {
  const last = beats.at(-1);
  if (!last) return { now: [] as Beat[], before: [] as Beat[] };
  const from = last.at - 2 * 3600_000;
  const now = beats.filter((b) => b.at >= from).slice(-30);
  const before = beats.filter((b) => b.at < (now[0]?.at ?? from) && b.at >= from - 4 * 3600_000).slice(-30);
  return { now, before };
}

export function chatWeather(beats: Beat[], now = Date.now()): Weather {
  const sorted = [...beats].sort((a, b) => a.at - b.at);
  const { now: recent, before } = stretches(sorted);
  const w = weatherOf(recent, now);
  if (w !== "storm" && before.length >= 8 && weatherOf(before, before.at(-1)!.at) === "storm") return "rainbow";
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

/** The past week, a day at a time (oldest first): each day's weather, or null when you didn't talk. */
export function climate(beats: Beat[], now = Date.now()): { day: string; weather: Weather | null }[] {
  const out: { day: string; weather: Weather | null }[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i);
    const start = d.getTime();
    const end = start + 86400_000;
    const day = beats.filter((b) => b.at >= start && b.at < end).sort((a, b) => a.at - b.at);
    out.push({ day: d.toLocaleDateString(undefined, { weekday: "narrow" }), weather: day.length >= 3 ? weatherOf(day.slice(-30), day.at(-1)!.at) : null });
  }
  return out;
}
