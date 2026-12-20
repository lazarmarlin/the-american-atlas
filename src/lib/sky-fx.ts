/** The Living sky's extras: their switches and labels (no server code, so settings can load it). */
export const SKY_FX = [
  { id: "sunpath", label: "The real sun and moon", hint: "They sit where they really are and move across, and the colors change minute by minute." },
  { id: "horizon", label: "A horizon", hint: "Hills, plains, desert, coast or town, by where you are. Windows light up at night." },
  { id: "tilt", label: "Tilt", hint: "Tip your phone and the sky shifts a little, nearer things more." },
  { id: "wildlife", label: "Wildlife", hint: "Birds at dawn, bats at dusk, fireflies on summer nights, geese in spring and fall." },
  { id: "seasons", label: "Seasons", hint: "Blossoms, summer heat, falling leaves, December lights." },
  { id: "events", label: "Sky events", hint: "The full moon's name, Venus and Jupiter, satellites, northern lights far enough north." },
  { id: "fireflies", label: "Messages leave a light", hint: "Every message sends a little light up the sky, so a busy chat fills it." },
  { id: "mood", label: "Conversation weather", hint: "A stormy chat brings dark clouds; a quiet one clears the sky." },
  { id: "stars", label: "Shooting stars", hint: "Double-tap the sky to send one across everyone's sky in the chat." },
  { id: "together", label: "Together", hint: "When your skies match (the same rain, the same moon), they blend." },
  { id: "cameo", label: "Something on the ridge", hint: "Now and then, at dusk or night. Double-tap it to log the sighting." },
] as const;
export type SkyFx = "sky" | (typeof SKY_FX)[number]["id"];
const IDS = new Set<string>(["sky", ...SKY_FX.map((f) => f.id)]);
/** On for someone who never touched the switches. */
export const SKY_FX_DEFAULT: SkyFx[] = ["sunpath", "horizon", "fireflies"];

export function cleanFx(value: unknown): SkyFx[] | null {
  if (!Array.isArray(value)) return null;
  return [...new Set(value.filter((v): v is SkyFx => typeof v === "string" && IDS.has(v)))].slice(0, 20);
}

