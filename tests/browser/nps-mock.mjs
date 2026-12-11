// A stand-in for the National Park Service API (developer.nps.gov) on 8094: a few parks and their alerts.
import http from "node:http";
const parks = [
  { parkCode: "zion", fullName: "Zion National Park", latitude: "37.29839254", longitude: "-113.0265138", url: "https://www.nps.gov/zion/index.htm", description: "Follow the paths where native people and pioneers walked. Gaze up at massive sandstone cliffs.", images: [{ url: "https://www.nps.gov/common/zion.jpg" }] },
  { parkCode: "brca", fullName: "Bryce Canyon National Park", latitude: "37.58399652", longitude: "-112.1830368", url: "https://www.nps.gov/brca/index.htm" },
  { parkCode: "grca", fullName: "Grand Canyon National Park", latitude: "36.17280161", longitude: "-112.6836024", url: "https://www.nps.gov/grca/index.htm" },
  { parkCode: "acad", fullName: "Acadia National Park", latitude: "44.409286", longitude: "-68.247501", url: "https://www.nps.gov/acad/index.htm" },
];
const alerts = [
  { parkCode: "zion", title: "Angels Landing permits required", description: "<p>A permit is required to hike Angels Landing.</p>", category: "Information", url: "https://www.nps.gov/zion/planyourvisit/angels-landing.htm", lastIndexedDate: "2026-12-01 10:00:00.0" },
  { parkCode: "zion", title: "Kolob Terrace Road closed for winter", description: "The road is closed past Lava Point until spring.", category: "Park Closure", url: "", lastIndexedDate: "2026-12-03 10:00:00.0" },
  { parkCode: "grca", title: "North Rim closed for the season", description: "Services on the North Rim are closed until May.", category: "Park Closure", url: "", lastIndexedDate: "2026-11-01 10:00:00.0" },
];
http.createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  res.setHeader("content-type", "application/json");
  if (u.searchParams.get("api_key") !== "test-nps") { res.statusCode = 403; return res.end("{}"); }
  if (u.pathname.endsWith("/parks")) return res.end(JSON.stringify({ total: String(parks.length), data: parks }));
  if (u.pathname.endsWith("/alerts")) return res.end(JSON.stringify({ total: String(alerts.length), data: alerts }));
  res.statusCode = 404; res.end("{}");
}).listen(8094, "127.0.0.1");
