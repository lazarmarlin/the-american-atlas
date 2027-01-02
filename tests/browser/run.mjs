// Runs the browser tests against the dev server (bash tests/browser/start.sh first), one after another,
// and prints what failed. `node tests/browser/run.mjs` runs the core set (every pull request);
// `--all` runs every *-test.mjs here; or name the tests: `node tests/browser/run.mjs squatch-test home-test`.
// Each test prints PASS/FAIL lines and ends with "ALL PASS" or "N FAILED".
import { spawn } from "node:child_process";
import { readdirSync } from "node:fs";

const CORE = [
  "friends-safe-test",
  "friends-safe-ui-test",
  "quiet-drive-test",
  "star-route-save-test",
  "delete-account-test",
  "theme-test",
  "home-test",
  "notify-tap-test",
  "town-test",
  "squatch-test",
  "squatch-book-test",
  "squatch-shops-test",
  "squatch-bait-test",
  "squatch-week-test",
  "squatch-market-test",
  "market-test",
  "pets-test",
  "kit-life-test",
  "owned-test",
  "album-test",
  "whats-new-test",
  "heading-test",
  "e2e-chat-test",
  "reach-test",
  "e2e-more-test",
  "backup-test",
  "into-chat-test",
  "chat-games-test",
  "kv-safe-test",
  "chat-clump-test",
  "old-photos-test",
  "storage-report-test",
  "game-nudge-test",
  "road-trivia-test",
  "cryptid-send-test",
  "share-in-test",
  "hunt-event-test",
  "share-sealed-test",
  "show-in-chat-test",
  "custom-sticker-test",
  "paste-sticker-test",
  "ask-ai-test",
  "send-reach-test",
  "map-layers-test",
  "map-overlays-test",
  "park-alerts-test",
  "google-photos-test",
  "notify-reply-test",
  "board-archive-test",
  "place-finder-test", "write-up-test", "settings-open-test", "place-boards-test",
  "photo-viewer-test",
  "draw-ships-test",
  "madlibs-test",
  "quiz-test",
  "keyboard-tabs-test",
  "hunt-desktop-test",
  "chat-near-bottom-test",
  "turn-chip-test",
  "board-bump-test",
  "push-pull-test",
  "chat-search-test",
  "backup-copies-test",
  "squares-chain-test",
  "squares-legs-test",
  "card-density-test",
  "quick-round-test",
  "pin-touch-test",
  "critter-share-test",
  "now-playing-test",
  "link-preview-test",
];
const args = process.argv.slice(2);
const names = args.includes("--all") ? readdirSync("tests/browser").filter((f) => f.endsWith("-test.mjs")).map((f) => f.slice(0, -4)).sort() : args.length ? args : CORE;

const run = (name) =>
  new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(process.execPath, [`tests/browser/${name}.mjs`], { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    const timer = setTimeout(() => child.kill("SIGKILL"), 10 * 60_000);
    child.on("close", (code) => {
      clearTimeout(timer);
      const ok = code === 0 && /ALL PASS/.test(out);
      const fails = out.split("\n").filter((l) => l.startsWith("FAIL"));
      resolve({ name, ok, fails, out, secs: Math.round((Date.now() - started) / 1000) });
    });
  });

const results = [];
for (const name of names) {
  const r = await run(name);
  results.push(r);
  console.log(`${r.ok ? "ok  " : "FAIL"} ${name} (${r.secs}s)`);
  if (!r.ok) {
    for (const f of r.fails) console.log(`     ${f.slice(0, 300)}`);
    if (!r.fails.length) console.log(r.out.split("\n").filter(Boolean).slice(-12).map((l) => `     ${l.slice(0, 300)}`).join("\n"));
  }
}
const bad = results.filter((r) => !r.ok);
console.log(`\n${results.length - bad.length} of ${results.length} passed${bad.length ? `; failed: ${bad.map((r) => r.name).join(", ")}` : ""}`);
process.exit(bad.length ? 1 : 0);
