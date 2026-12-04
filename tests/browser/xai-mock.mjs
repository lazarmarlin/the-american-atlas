import http from "node:http";
import fs from "node:fs";
import { createRequire } from "node:module";
const sharp = createRequire(new URL("../../package.json", import.meta.url))("sharp");
// Stand-in for xAI's images API: a dark blob on cream paper (an "engraving"), as base64.
const svg = (n) => `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"><rect width="1024" height="1024" fill="#f4ecd9"/><circle cx="512" cy="${480 + n}" r="260" fill="#3a3326"/><rect x="430" y="700" width="160" height="200" fill="#5a4a33"/><circle cx="90" cy="90" r="2" fill="#333"/></svg>`;
let n = 0;
http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", async () => {
    fs.appendFileSync("tests/browser/.run/xai-calls.log", body + "\n");
    // A prompt asking for trouble gets what a refusing API sends.
    if (body.includes("GROK-FAIL-TEST")) {
      res.statusCode = 400;
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ error: "Model not found: grok-imagine-image-2.0" }));
      return;
    }
    const png = await sharp(Buffer.from(svg(n++ % 20))).png().toBuffer();
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ data: [{ b64_json: png.toString("base64") }] }));
  });
}).listen(8095, "127.0.0.1");
