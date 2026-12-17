// Placing a photo from your trail by when it was taken (src/lib/photo-trail.ts).
import { fromTrack, spotAt } from "../src/lib/photo-trail";
let fails = 0;
const check = (label: string, ok: boolean, got?: unknown) => {
  if (!ok) fails++;
  console.log((ok ? "PASS " : "FAIL ") + label, ok ? "" : JSON.stringify(got));
};
const T = Date.UTC(2026, 6, 4, 15, 0, 0);
const min = 60_000;
const drive = [
  { lat: 37.0, lon: -113.0, t: T },
  { lat: 37.1, lon: -113.0, t: T + 10 * min },
  { lat: 37.2, lon: -113.0, t: T + 20 * min },
];
const mid = spotAt([drive], T + 5 * min);
check("between two points: halfway along", !!mid && Math.abs(mid.lat - 37.05) < 1e-9 && mid.off === 0, mid);
check("on a point: that point", spotAt([drive], T + 10 * min)?.lat === 37.1);
const after = spotAt([drive], T + 35 * min);
check("15 minutes after the trail stopped: its last point", after?.lat === 37.2 && after.off === 15 * min, after);
check("an hour after: nowhere", spotAt([drive], T + 80 * min) === null);
check("before any trail: nowhere", spotAt([drive], T - 60 * min) === null);
check("no trails: nowhere", spotAt([], T) === null);
const other = [{ lat: 40, lon: -100, t: T + 50 * min }];
check("the nearer of two trails", spotAt([drive, other], T + 48 * min)?.lat === 40);
// A gap: stopped recording for two hours. A photo in the middle isn't guessed along the gap.
const gap = [drive[2], { lat: 39, lon: -110, t: T + 140 * min }];
check("in a long gap: nowhere", spotAt([gap], T + 80 * min) === null);
check("just after the gap starts: where it started", spotAt([gap], T + 25 * min)?.lat === 37.2);
const track = fromTrack([[-113, 37, T / 1000], [-113.1, 37.1, T + min], ["x"], [1, 2]]);
check("trip route points [lon, lat, t] (seconds or ms)", track.length === 2 && track[0].t === T && track[1].lon === -113.1, track);
if (fails) { console.log(`${fails} FAILED`); process.exit(1); } else console.log("ALL PASS");
