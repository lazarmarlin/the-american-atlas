// A stand-in for Cloudflare R2 (the S3 calls the app makes), in memory.
import http from "node:http";
export const store = new Map(); // key -> { body: Buffer, type, at }
export const state = { failPut: false, puts: 0, gets: 0, direct: 0, deletes: 0, lists: 0, bad: [] };
const BUCKET = "/atlas";
export function startMock(port = 8098) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    const chunks = []; for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks);
    res.setHeader("access-control-allow-origin", "*");
    if (req.method === "OPTIONS") { res.setHeader("access-control-allow-methods", "GET, PUT, HEAD"); res.setHeader("access-control-allow-headers", "*"); res.end(); return; }
    // Control: /__ctl?failPut=1 | /__ctl?orphan=key&ageH=48
    if (url.pathname === "/__ctl") {
      if (url.searchParams.has("failPut")) state.failPut = url.searchParams.get("failPut") === "1";
      if (url.searchParams.has("orphan")) store.set(url.searchParams.get("orphan"), { body: Buffer.from("x"), type: "image/jpeg", at: Date.now() - Number(url.searchParams.get("ageH") ?? 48) * 3600000 });
      if (url.searchParams.has("drop")) store.delete(url.searchParams.get("drop"));
      if (url.searchParams.has("reset")) { store.clear(); Object.assign(state, { failPut: false, puts: 0, gets: 0, direct: 0, deletes: 0, lists: 0, bad: [] }); }
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ ok: true, state, keys: [...store].map(([key, f]) => ({ key, type: f.type, size: f.body.length, at: f.at, b64: url.searchParams.has("bytes") ? f.body.toString("base64") : undefined })) })); return;
    }
    const signedHeader = /^AWS4-HMAC-SHA256 Credential=k\/\d{8}\/auto\/s3\/aws4_request/.test(req.headers.authorization ?? "");
    const signedQuery = url.searchParams.get("X-Amz-Algorithm") === "AWS4-HMAC-SHA256" && url.searchParams.has("X-Amz-Signature") && /^k\/\d{8}\/auto\/s3\/aws4_request$/.test(url.searchParams.get("X-Amz-Credential") ?? "");
    if (!signedHeader && !signedQuery) { state.bad.push(`${req.method} ${url.pathname}`); res.statusCode = 403; res.end("unsigned"); return; }
    if (!url.pathname.startsWith(BUCKET)) { res.statusCode = 404; res.end(); return; }
    const key = decodeURIComponent(url.pathname.slice(BUCKET.length + 1));
    if (req.method === "PUT") {
      state.puts++;
      if (signedQuery) state.directPuts = (state.directPuts ?? 0) + 1;
      if (state.failPut) { res.statusCode = 500; res.end("down"); return; }
      store.set(key, { body, type: req.headers["content-type"] ?? "application/octet-stream", at: Date.now() });
      res.end(); return;
    }
    if (req.method === "HEAD") {
      const f = store.get(key);
      if (!f) { res.statusCode = 404; res.end(); return; }
      res.setHeader("content-type", f.type); res.setHeader("content-length", String(f.body.length)); res.end(); return;
    }
    if (req.method === "DELETE") { state.deletes++; store.delete(key); res.statusCode = 204; res.end(); return; }
    if (req.method === "GET" && !key && url.searchParams.get("list-type") === "2") {
      state.lists++;
      const after = url.searchParams.get("start-after") ?? ""; const max = Number(url.searchParams.get("max-keys") ?? 1000);
      const keys = [...store.keys()].sort().filter((k) => k > after);
      const page = keys.slice(0, max);
      res.setHeader("content-type", "application/xml");
      res.end(`<?xml version="1.0"?><ListBucketResult><IsTruncated>${keys.length > max}</IsTruncated>${page.map((k) => `<Contents><Key>${k}</Key><LastModified>${new Date(store.get(k).at).toISOString()}</LastModified><Size>${store.get(k).body.length}</Size></Contents>`).join("")}</ListBucketResult>`);
      return;
    }
    if (req.method === "GET") {
      state.gets++;
      if (signedQuery) state.direct++;
      const f = store.get(key);
      if (!f) { res.statusCode = 404; res.end(); return; }
      res.setHeader("content-type", f.type); res.end(f.body); return;
    }
    res.statusCode = 405; res.end();
  });
  server.listen(port);
  return server;
}
