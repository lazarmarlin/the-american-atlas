// Tapping the song line: a search for it in the app it's playing in.
import { songLink } from "../src/lib/song-link";
let fails = 0;
const check = (label: string, ok: boolean, got?: unknown) => { if (!ok) fails++; console.log((ok ? "PASS " : "FAIL ") + label, ok ? "" : JSON.stringify(got)); };
const s = songLink({ title: "Shake It Off", artist: "Taylor Swift", app: "Spotify" });
check("Spotify: open.spotify.com search for the song and artist", s === "https://open.spotify.com/search/Shake%20It%20Off%20Taylor%20Swift", s);
const y = songLink({ title: "Shake It Off", artist: "Taylor Swift", app: "YouTube Music" });
check("YouTube Music: music.youtube.com search", y.startsWith("https://music.youtube.com/search?q=Shake%20It%20Off"), y);
const a = songLink({ title: "Rock & Roll / Pt. 2", artist: "", app: "Apple Music" });
check("odd characters are escaped, no artist is fine", a === "https://music.apple.com/us/search?term=Rock%20%26%20Roll%20%2F%20Pt.%202", a);
const u = songLink({ title: "Some Song", artist: "Someone", app: "Samsung Music" });
check("an app with no search link: a web search", u.startsWith("https://www.google.com/search?q=Some%20Song%20Someone"), u);
const n = songLink({ title: "Some Song", artist: "Someone", app: "" });
check("no app at all: a web search", n.startsWith("https://www.google.com/search?q="), n);
if (fails) process.exit(1);
console.log("ALL PASS");
