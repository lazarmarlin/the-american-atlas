// Deck codes: a deck as a short line of text to share (in a chat, a note, anywhere) and paste back.
// Cards go by their set numbers, so a code still works after new cards are added.
import { CARDS, deckProblem } from "@/lib/sightings/cards";

const BY_NO = new Map(CARDS.map((c) => [c.no, c.id]));
const NO_OF = new Map(CARDS.map((c) => [c.id, c.no]));

/** "SG1-" then each card's number in base 36, with "*2" when there are two. */
export function deckCode(cards: string[]): string {
  const count = new Map<string, number>();
  for (const id of cards) count.set(id, (count.get(id) ?? 0) + 1);
  const parts = [...count.entries()]
    .map(([id, n]) => [NO_OF.get(id) ?? -1, n] as const)
    .filter(([no]) => no >= 0)
    .sort((a, b) => a[0] - b[0])
    .map(([no, n]) => no.toString(36) + (n > 1 ? `*${n}` : ""));
  return `SG1-${parts.join(".")}`;
}

/** A code back into cards, or why it can't be. */
export function fromDeckCode(text: string): { cards: string[] } | { error: string } {
  const m = text.trim().match(/SG1-([0-9a-z.*]+)/i);
  if (!m) return { error: "That isn't a deck code (they start with SG1-)." };
  const cards: string[] = [];
  for (const part of m[1]!.toLowerCase().split(".")) {
    const [no, n] = part.split("*");
    const id = BY_NO.get(parseInt(no ?? "", 36));
    if (!id) return { error: "That code has a card that isn't in the set." };
    for (let i = 0; i < Math.min(2, Number(n ?? 1) || 1); i++) cards.push(id);
  }
  const problem = deckProblem(cards);
  return problem ? { error: `That deck doesn't work: ${problem}` } : { cards };
}
