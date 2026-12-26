/**
 * Morse code for the chat's telegraph (chat-telegraph.tsx). A telegram is an ordinary chat text, so
 * any app version (and encryption) just sees the dots and dashes, with the sender's speed on a hidden
 * last line (chat-tags.ts):
 *
 *   .... . .-.. .-.. --- / - .... . .-. .
 *   telegram:{"wpm":12}
 *
 * Letters are split by a space, words by " / ". Anything that isn't Morse decodes to "?".
 */
export const MORSE: Record<string, string> = {
  A: ".-", B: "-...", C: "-.-.", D: "-..", E: ".", F: "..-.", G: "--.", H: "....", I: "..", J: ".---",
  K: "-.-", L: ".-..", M: "--", N: "-.", O: "---", P: ".--.", Q: "--.-", R: ".-.", S: "...", T: "-",
  U: "..-", V: "...-", W: ".--", X: "-..-", Y: "-.--", Z: "--..",
  "0": "-----", "1": ".----", "2": "..---", "3": "...--", "4": "....-", "5": ".....", "6": "-....", "7": "--...", "8": "---..", "9": "----.",
  ".": ".-.-.-", ",": "--..--", "?": "..--..", "'": ".----.", "!": "-.-.--", "/": "-..-.", "(": "-.--.", ")": "-.--.-", "&": ".-...",
  ":": "---...", ";": "-.-.-.", "=": "-...-", "+": ".-.-.", "-": "-....-", '"': ".-..-.", "@": ".--.-.",
};
const BACK = new Map(Object.entries(MORSE).map(([k, v]) => [v, k]));

/** One letter's code to its letter ("?" if it isn't one). */
export const letterOf = (code: string) => BACK.get(code) ?? "?";
/** The letters a code could still become (for the live guess while keying). */
export const startsOf = (code: string) => (code ? Object.entries(MORSE).filter(([, v]) => v.startsWith(code)).map(([k]) => k) : []);

/** Words per minute to the length of a dot, in ms (PARIS timing). */
export const unitMs = (wpm: number) => 1200 / wpm;
export const SPEEDS = [
  { id: "slow", label: "Slow", wpm: 8 },
  { id: "normal", label: "Normal", wpm: 12 },
  { id: "fast", label: "Fast", wpm: 18 },
] as const;

/** Text to Morse: letters it can't send are dropped, runs of spaces become one word gap. */
export function encode(text: string): string {
  return text
    .toUpperCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .split(/\s+/)
    .map((w) => [...w].map((c) => MORSE[c]).filter(Boolean).join(" "))
    .filter(Boolean)
    .join(" / ");
}

/** Morse to words: [code, letter] for each letter, one list per word. */
export function decodeWords(morse: string): [string, string][][] {
  return morse
    .trim()
    .split(/\s*\/\s*/)
    .map((w) =>
      w
        .split(/\s+/)
        .filter(Boolean)
        .map((code) => [code, letterOf(code)] as [string, string]),
    )
    .filter((w) => w.length);
}
export const decode = (morse: string) => decodeWords(morse).map((w) => w.map(([, l]) => l).join("")).join(" ");

const TAG = "telegram:";
export const MAX_MORSE = 470;

export function telegramBody(morse: string, wpm: number): string {
  return `${morse.trim().slice(0, MAX_MORSE)}\n${TAG}${JSON.stringify({ wpm: Math.round(wpm) })}`;
}
export const isTelegramBody = (body: string) => /\ntelegram:\{[^\n]*\}$/.test(body);
export function readTelegram(body: string): { morse: string; wpm: number } | null {
  const end = body.lastIndexOf(`\n${TAG}`);
  if (end < 0) return null;
  const morse = body.slice(0, end).trim();
  if (!/^[.\-/ ]+$/.test(morse)) return null;
  let wpm = 12;
  try {
    const k = JSON.parse(body.slice(end + 1 + TAG.length)) as { wpm?: unknown };
    if (typeof k.wpm === "number" && k.wpm >= 4 && k.wpm <= 40) wpm = k.wpm;
  } catch {
    /* the default speed */
  }
  return { morse, wpm };
}

/**
 * When each mark sounds, for playing a telegram back: [start ms, length ms, letter index], plus the
 * total. Dot 1 unit, dash 3, between marks 1, between letters 3, between words 7.
 */
export function schedule(morse: string, wpm: number) {
  const u = unitMs(wpm);
  const marks: { at: number; len: number; letter: number }[] = [];
  const letterEnds: number[] = [];
  let t = 0;
  let letter = 0;
  decodeWords(morse).forEach((word, wi) => {
    if (wi) t += 4 * u; // 3 already added after the last letter: 7 in all
    for (const [code] of word) {
      [...code].forEach((m, i) => {
        if (i) t += u;
        const len = m === "-" ? 3 * u : u;
        marks.push({ at: t, len, letter });
        t += len;
      });
      letterEnds.push(t);
      letter += 1;
      t += 3 * u;
    }
  });
  return { marks, letterEnds, total: t };
}
