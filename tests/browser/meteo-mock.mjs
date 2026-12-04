import http from "node:http";
// Open-Meteo stand-in: snow on the ground and three days below freezing.
http.createServer((req, res) => {
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify({ current: { weather_code: 3, wind_speed_10m: 5, snow_depth: 0.12 }, daily: { temperature_2m_max: [18, 22, 25, 30], weather_code: [95, 3, 61, 3] } }));
}).listen(8097, "127.0.0.1");
