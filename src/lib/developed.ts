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

/**
 * Developed prints you've carried down to the photo desk at the Bureau: they're there now, not
 * waiting in the darkroom.
 */
const CARRIED = "hunt-darkroom-carried";

export function carriedSet(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(CARRIED) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}

export function markCarried(ids: string[]) {
  if (!ids.length) return;
  try {
    localStorage.setItem(CARRIED, JSON.stringify([...new Set([...carriedSet(), ...ids])].slice(-300)));
  } catch {
    // Fine: it stays in the darkroom here.
  }
}
