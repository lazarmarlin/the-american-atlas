// A stand-in for GIPHY's search (api.giphy.com/v1/gifs) on 8091: a page of GIFs whose pictures live on
// media*.giphy.com, which the GIF test fakes in the browser with a local clip.
import http from "node:http";
const gif = (i, w, h) => ({
  id: `g${i}`,
  title: `Test pattern ${i} GIF by Atlas`,
  images: {
    fixed_height: { url: `https://media2.giphy.com/media/g${i}/200.gif`, webp: `https://media2.giphy.com/media/g${i}/200.webp`, mp4: `https://media2.giphy.com/media/g${i}/200.mp4`, width: String(w), height: "200" },
    original: { mp4: `https://media2.giphy.com/media/g${i}/giphy.mp4`, width: String(w * 2), height: String(h * 2) },
  },
});
http.createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  res.setHeader("content-type", "application/json");
  if (u.searchParams.get("api_key") !== "test-giphy") { res.statusCode = 403; return res.end("{}"); }
  const off = Number(u.searchParams.get("offset") || 0);
  const data = Array.from({ length: 12 }, (_, k) => gif(off + k, [356, 200, 270][k % 3], 200));
  res.end(JSON.stringify({ data, pagination: { offset: off, count: data.length, total_count: 24 } }));
}).listen(8091, "127.0.0.1");
