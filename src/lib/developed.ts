/**
 * Which photos you've developed in your station's darkroom, on this phone (the server keeps the truth:
 * developPhoto refuses a second develop). The darkroom and the photo desk both read it.
 */
const KEY = "hunt-developed";

export function developedSet(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(KEY) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}

export function markDeveloped(id: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify([...developedSet(), id].slice(-300)));
  } catch {
    // Fine: it shows as undeveloped here, and the server knows better.
  }
}
