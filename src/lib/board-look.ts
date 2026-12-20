/** Each board kind's look (icon, colour, words), and board dates and money in words. */
import { Eye, CaseSensitive, CircleDot, Crown, Dices, Ellipsis, KeyRound, Layers, LayoutGrid, Link2, ListChecks, SquareDashed, Ghost, Music, Brush, CloudSun, Compass, Medal, Route, Target, Ship, ScrollText, Lightbulb, Milestone, Columns4, Hash, MessageCircleQuestion, Scale, Signpost, Swords, Thermometer, Beef, ClipboardCheck, Fuel, Grid2x2Check, Grid3x3, HelpCircle, ListTodo, Luggage, Mail, Map as MapIcon, MapPinned, NotebookPen, Receipt, RectangleHorizontal, Star, Store, Timer, Trophy, Type, UtensilsCrossed, Wallet, Wrench } from "lucide-react";
import type { BoardKind } from "@/lib/boards";

type Look = { icon: typeof ListTodo; tint: string; label: string; done: string; doneSection: string; empty: string; add: string };

/** Each kind's icon, colour (used small: the icon tile, checks, and the progress bar), and words. */
export const KIND_LOOK: Record<BoardKind, Look> = {
  todo: { icon: ListTodo, tint: "#8fb47c", label: "To-do", done: "done", doneSection: "Done", empty: "Nothing on the list yet.", add: "Add something to do" },
  pack: { icon: Luggage, tint: "#e0a640", label: "Packing list", done: "packed", doneSection: "In the bag", empty: "Nothing to pack yet.", add: "Add something to pack" },
  trip: { icon: MapIcon, tint: "#e8705f", label: "Trip plan", done: "been", doneSection: "Been", empty: "No stops yet. Add the first one.", add: "Add a stop" },
  wish: { icon: Star, tint: "#c39be6", label: "Wish list", done: "been", doneSection: "Been there", empty: "No places yet. Find one below; it ticks itself off when you get there.", add: "Search for a place" },
  finder: { icon: Compass, tint: "#e2a04a", label: "Place finder", done: "been", doneSection: "Been there", empty: "Search above; anything you keep goes on the list here.", add: "Search for places" },
  lyrics: { icon: Music, tint: "#c96b9a", label: "Lyrics", done: "", doneSection: "", empty: "", add: "" },
  explore: { icon: Ghost, tint: "#a3876e", label: "Explorer", done: "been", doneSection: "Been there", empty: "", add: "" },
  collect: { icon: Medal, tint: "#e0c050", label: "Collections", done: "been", doneSection: "Been there", empty: "Pick a collection above.", add: "" },
  every: { icon: Route, tint: "#c4432f", label: "Every ___ in ___", done: "been", doneSection: "Been there", empty: "Pick what and where above.", add: "" },
  along: { icon: Route, tint: "#e8705f", label: "Along my route", done: "been", doneSection: "Been there", empty: "Pick where you're starting and going above.", add: "" },
  reach: { icon: Target, tint: "#6fc3ad", label: "Within reach", done: "been", doneSection: "Been there", empty: "Pick how much driving you've got above.", add: "" },
  today: { icon: CloudSun, tint: "#74aee0", label: "Today's picks", done: "been", doneSection: "Been there", empty: "", add: "" },
  car: { icon: Wrench, tint: "#74aee0", label: "Car care", done: "done", doneSection: "Done", empty: "Nothing to keep track of yet. Pick a few below.", add: "Add a job" },
  split: { icon: Receipt, tint: "#6fc3ad", label: "Split costs", done: "settled", doneSection: "Settled", empty: "No costs yet. Add the first one below.", add: "What was it for?" },
  meals: { icon: UtensilsCrossed, tint: "#e39a6b", label: "Camp meals", done: "got", doneSection: "Got it", empty: "Nothing on the list yet.", add: "Add a meal or something to buy" },
  check: { icon: ClipboardCheck, tint: "#74aee0", label: "Pre-trip check", done: "checked", doneSection: "Checked", empty: "Pick what to check below.", add: "Add something to check" },
  postcards: { icon: Mail, tint: "#d98fb0", label: "Postcards", done: "sent", doneSection: "Sent", empty: "Add who gets one.", add: "Add a name" },
  budget: { icon: Wallet, tint: "#6fc3ad", label: "Trip budget", done: "spent", doneSection: "Spent", empty: "Nothing spent yet.", add: "What was it?" },
  fuel: { icon: Fuel, tint: "#e0a640", label: "Fuel log", done: "filled", doneSection: "Filled", empty: "No fill-ups yet.", add: "Add a fill-up" },
  journal: { icon: NotebookPen, tint: "#c9b37a", label: "Trip journal", done: "written", doneSection: "Written", empty: "Write the first line.", add: "How was today?" },
  bestof: { icon: Trophy, tint: "#e0c050", label: "Best of the trip", done: "picked", doneSection: "Picked", empty: "Add a few categories to pick.", add: "Add a category" },
  plates: { icon: RectangleHorizontal, tint: "#7fb3e6", label: "License plates", done: "spotted", doneSection: "Spotted", empty: "Tap a state when someone spots its plate.", add: "" },
  bingo: { icon: Grid3x3, tint: "#e8705f", label: "Road trip bingo", done: "marked", doneSection: "Marked", empty: "", add: "" },
  alpha: { icon: Type, tint: "#c39be6", label: "Alphabet race", done: "found", doneSection: "Found", empty: "", add: "" },
  cows: { icon: Beef, tint: "#a8c47c", label: "Cow count", done: "counted", doneSection: "Counted", empty: "", add: "" },
  chains: { icon: Store, tint: "#e39a6b", label: "Chain spotting", done: "spotted", doneSection: "Spotted", empty: "Pick a region below.", add: "" },
  guess: { icon: Timer, tint: "#6fc3ad", label: "State line guess", done: "guessed", doneSection: "Rounds", empty: "", add: "" },
  county: { icon: MapPinned, tint: "#74aee0", label: "Name that county", done: "right", doneSection: "Answered", empty: "", add: "" },
  trivia: { icon: HelpCircle, tint: "#e0c050", label: "State trivia", done: "right", doneSection: "Answered", empty: "", add: "" },
  ttt: { icon: Hash, tint: "#e8705f", label: "Tic-tac-toe", done: "played", doneSection: "Played", empty: "", add: "" },
  four: { icon: Columns4, tint: "#e0a640", label: "Four in a row", done: "played", doneSection: "Played", empty: "", add: "" },
  duel: { icon: Swords, tint: "#8b7ad6", label: "Cryptid duel", done: "played", doneSection: "Played", empty: "", add: "" },
  hotcold: { icon: Thermometer, tint: "#e36a4f", label: "Hot or cold", done: "played", doneSection: "Played", empty: "", add: "" },
  twenty: { icon: MessageCircleQuestion, tint: "#74aee0", label: "Twenty questions", done: "asked", doneSection: "Asked", empty: "", add: "" },
  wyrroad: { icon: Signpost, tint: "#6fc3ad", label: "Would you rather: road", done: "picked", doneSection: "Picked", empty: "", add: "" },
  roadtrivia: { icon: Milestone, tint: "#e0a640", label: "Road trip trivia", done: "answered", doneSection: "Answered", empty: "", add: "" },
  draw: { icon: Brush, tint: "#e36a9a", label: "Draw it", done: "drawn", doneSection: "Drawn", empty: "", add: "" },
  ships: { icon: Ship, tint: "#3d8fd4", label: "Battleship", done: "played", doneSection: "Played", empty: "", add: "" },
  quiz: { icon: Lightbulb, tint: "#7c6fd6", label: "Trivia", done: "answered", doneSection: "Answered", empty: "", add: "" },
  madlibs: { icon: ScrollText, tint: "#c98a3e", label: "Mad Libs", done: "told", doneSection: "Stories", empty: "", add: "" },
  wyr: { icon: Scale, tint: "#d98fb0", label: "Would you rather", done: "picked", doneSection: "Picked", empty: "", add: "" },
  squares: { icon: Grid2x2Check, tint: "#4fae7a", label: "City squares", done: "filled", doneSection: "Filled", empty: "", add: "" },
  hangman: { icon: CaseSensitive, tint: "#e36a4f", label: "Hangman", done: "played", doneSection: "Played", empty: "", add: "" },
  dots: { icon: SquareDashed, tint: "#3d8fd4", label: "Dots and boxes", done: "played", doneSection: "Played", empty: "", add: "" },
  checkers: { icon: Crown, tint: "#c4473a", label: "Checkers", done: "played", doneSection: "Played", empty: "", add: "" },
  reversi: { icon: CircleDot, tint: "#4fae7a", label: "Reversi", done: "played", doneSection: "Played", empty: "", add: "" },
  mancala: { icon: Ellipsis, tint: "#c98a3e", label: "Mancala", done: "played", doneSection: "Played", empty: "", add: "" },
  memory: { icon: Layers, tint: "#8b7ad6", label: "Memory match", done: "played", doneSection: "Played", empty: "", add: "" },
  codes: { icon: KeyRound, tint: "#e0a640", label: "Code breaker", done: "played", doneSection: "Played", empty: "", add: "" },
  wordchain: { icon: Link2, tint: "#6fc3ad", label: "Word chain", done: "played", doneSection: "Played", empty: "", add: "" },
  categories: { icon: ListChecks, tint: "#d98fb0", label: "Categories", done: "played", doneSection: "Played", empty: "", add: "" },
  wordgrid: { icon: LayoutGrid, tint: "#74aee0", label: "Word grid", done: "played", doneSection: "Played", empty: "", add: "" },
  dice: { icon: Dices, tint: "#e8705f", label: "Road dice", done: "played", doneSection: "Played", empty: "", add: "" },
  sightings: { icon: Eye, tint: "#2d4b37", label: "Sightings", done: "played", doneSection: "Played", empty: "", add: "" },
};

export function itemId() {
  return `bi-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

export function agoText(ms: number) {
  const gap = Date.now() - ms;
  if (gap < 60_000) return "just now";
  if (gap < 3_600_000) return `${Math.floor(gap / 60_000)}m ago`;
  if (gap < 86_400_000) return `${Math.floor(gap / 3_600_000)}h ago`;
  if (gap < 7 * 86_400_000) return `${Math.floor(gap / 86_400_000)}d ago`;
  return new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function dayLabel(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

export function dayCount(start: string | null, end: string | null) {
  if (!start || !end) return null;
  const a = Date.parse(`${start}T12:00:00`);
  const b = Date.parse(`${end}T12:00:00`);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return null;
  return Math.round((b - a) / 86_400_000) + 1;
}

export function progressWords(kind: BoardKind, done: number, total: number) {
  if (!total) return kind === "trip" ? "No stops yet" : "Empty";
  if (done === total) return kind === "pack" ? "All packed" : kind === "trip" ? "Every stop done" : kind === "wish" ? "Been everywhere on it" : "All done";
  if (kind === "wish") return `${done} of ${total} visited`;
  return kind === "trip" ? `${done} of ${total} stops` : `${done} of ${total} ${KIND_LOOK[kind].done}`;
}

export const todayDay = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export function money(cents: number) {
  return (cents / 100).toLocaleString(undefined, { style: "currency", currency: "USD" });
}

export function parseMoney(text: string) {
  const n = Number(text.replace(/[^\d.]/g, ""));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null;
}
