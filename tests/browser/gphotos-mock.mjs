// A stand-in for Google sign-in and the Google Photos Picker API on 8093: allowing access sends you
// straight back with a code; a pick is "made" when its picker page is opened; the picked items and
// their times are set by the test (POST /setup). Photos come without a location, as Google's do.
import http from "node:http";
import sharp from "sharp";
const ORIGIN = "http://127.0.0.1:8093";
let items = [];
const sessions = new Map();
const log = [];
let n = 0;
const jpeg = await sharp({ create: { width: 1600, height: 1200, channels: 3, background: { r: 60, g: 120, b: 90 } } }).jpeg({ quality: 80 }).toBuffer();
const json = (res, body, status = 200) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
const body = (req) => new Promise((r) => { let s = ""; req.on("data", (c) => (s += c)); req.on("end", () => r(s)); });
const authed = (req) => /^Bearer at-/.test(req.headers.authorization ?? "");
http.createServer(async (req, res) => {
  const u = new URL(req.url, ORIGIN);
  const p = u.pathname;
  log.push(`${req.method} ${p}`);
  if (p === "/setup" && req.method === "POST") { items = JSON.parse(await body(req)).items; return json(res, { ok: true }); }
  if (p === "/log") return json(res, { log, sessions: [...sessions.entries()] });
  if (p === "/o/oauth2/auth") {
    const back = new URL(u.searchParams.get("redirect_uri"));
    const ok = u.searchParams.get("client_id") === "test-gp" && /photospicker/.test(u.searchParams.get("scope") ?? "");
    back.searchParams.set("state", u.searchParams.get("state") ?? "");
    if (ok) back.searchParams.set("code", "good-code"); else back.searchParams.set("error", "access_denied");
    res.writeHead(302, { location: back.toString() }); return res.end();
  }
  if (p === "/token" && req.method === "POST") {
    const f = new URLSearchParams(await body(req));
    if (f.get("client_secret") !== "test-gp-secret") return json(res, { error: "invalid_client" }, 401);
    if (f.get("grant_type") === "authorization_code" && f.get("code") === "good-code") return json(res, { access_token: "at-1", refresh_token: "rt-1", expires_in: 3600 });
    if (f.get("grant_type") === "refresh_token" && f.get("refresh_token") === "rt-1") return json(res, { access_token: "at-2", expires_in: 3600 });
    return json(res, { error: "invalid_grant" }, 400);
  }
  const pick = p.match(/^\/pick\/([\w-]+)(\/autoclose)?$/);
  if (pick) {
    const s = sessions.get(pick[1]); if (s) s.set = true;
    res.writeHead(200, { "content-type": "text/html" }); return res.end("<p>Picked.</p>");
  }
  const media = p.match(/^\/media\/([\w-]+)=w(\d+)-h(\d+)$/);
  if (media) {
    if (!authed(req)) { res.writeHead(403); return res.end(); }
    res.writeHead(200, { "content-type": "image/jpeg" }); return res.end(jpeg);
  }
  if (!p.startsWith("/v1/")) return json(res, {}, 404);
  if (!authed(req)) return json(res, { error: "unauthenticated" }, 401);
  if (p === "/v1/sessions" && req.method === "POST") {
    const id = `s-${++n}`; sessions.set(id, { set: false, deleted: false });
    return json(res, { id, pickerUri: `${ORIGIN}/pick/${id}`, pollingConfig: { pollInterval: "1s", timeoutIn: "600s" }, expireTime: new Date(Date.now() + 600_000).toISOString() });
  }
  const sess = p.match(/^\/v1\/sessions\/([\w-]+)$/);
  if (sess) {
    const s = sessions.get(sess[1]); if (!s) return json(res, {}, 404);
    if (req.method === "DELETE") { s.deleted = true; return json(res, {}); }
    return json(res, { id: sess[1], mediaItemsSet: s.set });
  }
  if (p === "/v1/mediaItems") {
    const s = sessions.get(u.searchParams.get("sessionId")); if (!s?.set) return json(res, { error: "FAILED_PRECONDITION" }, 400);
    return json(res, { mediaItems: items.map((it) => ({ id: it.id, createTime: it.createTime, type: it.type ?? "PHOTO", mediaFile: { baseUrl: `${ORIGIN}/media/${it.id}`, mimeType: it.type === "VIDEO" ? "video/mp4" : "image/jpeg", filename: `${it.id}.jpg` } })) });
  }
  json(res, {}, 404);
}).listen(8093, "127.0.0.1");
