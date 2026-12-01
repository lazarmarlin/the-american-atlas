// Rules for Critter content (posts and accounts), shared by the app (src/lib/critter-content.ts)
// and the check (npm run critter:check). Plain JavaScript so the check runs with plain Node.

export const KINDS = ["sighting", "skeptic", "local", "hoax", "gear", "bait", "meta"];
export const PLACEHOLDERS = ["creature", "place", "town", "state", "time", "weather"];
export const MAX_LEN = 240;

/** A post, cleaned up, or a reason it can't be used. */
export function checkPost(row) {
  if (!row || typeof row !== "object") return { error: "not an object" };
  const kind = String(row.kind ?? "").trim().toLowerCase();
  const text = String(row.text ?? "").replace(/\s+/g, " ").trim();
  if (!KINDS.includes(kind)) return { error: `unknown kind "${row.kind}" (use ${KINDS.join(", ")})` };
  if (!text) return { error: "no text" };
  if (text.length > MAX_LEN) return { error: `longer than ${MAX_LEN} characters` };
  const used = [...text.matchAll(/\{([^{}]*)\}/g)].map((m) => m[1]);
  const unknown = used.filter((p) => !PLACEHOLDERS.includes(p));
  if (unknown.length) return { error: `unknown placeholder {${unknown[0]}} (use ${PLACEHOLDERS.map((p) => `{${p}}`).join(" ")})` };
  if (!used.includes("creature") && !used.includes("place")) return { error: "needs {creature} or {place}" };
  return { post: { kind, text } };
}

/** An account, cleaned up, or a reason it can't be used. */
export function checkAccount(row) {
  if (!row || typeof row !== "object") return { error: "not an object" };
  const handle = String(row.handle ?? "").trim().replace(/^@/, "");
  const name = String(row.name ?? "").trim();
  const bio = String(row.bio ?? "").trim();
  const emoji = String(row.emoji ?? "").trim() || "🗨️";
  const kinds = (Array.isArray(row.kinds) ? row.kinds : []).map((k) => String(k).trim().toLowerCase()).filter((k) => KINDS.includes(k));
  if (!/^[A-Za-z0-9_]{2,20}$/.test(handle)) return { error: `handle "${row.handle}" must be 2-20 letters, numbers or _` };
  if (!name || name.length > 40) return { error: "name missing or over 40 characters" };
  if (bio.length > 160) return { error: "bio over 160 characters" };
  if (!kinds.length) return { error: `no usable kinds (use ${KINDS.join(", ")})` };
  return { account: { handle, name, bio, emoji, kinds } };
}
