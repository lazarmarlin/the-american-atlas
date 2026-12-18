import http from "node:http";
import fs from "node:fs";
// Stand-in for the Anthropic Messages API: answers by what's asked.
http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const j = JSON.parse(body || "{}");
    fs.writeFileSync("tests/browser/.run/claude-last.json", body);
    const u = j.messages?.[0]?.content ?? "";
    let text;
    // Trip ideas (trip-ideas-ai.ts): picks the last two destinations, in reverse, with a reason each.
    if (/trip ideas/.test(j.system ?? "")) {
      fs.writeFileSync("tests/browser/.run/claude-trip.json", body);
      const ids = [...u.matchAll(/- id (\S+):/g)].map((m) => m[1].replace(/:$/, ""));
      const picks = ids.slice(-2).reverse().map((id) => ({ id, why: `Picked for you: ${id} fits what you said.` }));
      res.setHeader("content-type", "application/json");
      return res.end(JSON.stringify({ content: [{ type: "text", text: JSON.stringify({ picks }) }], stop_reason: "end_turn" }));
    }
    // Place write-ups (write-up-ai.ts): a search, then a few sentences citing it; "Nowhere" finds nothing.
    if (/short write-ups for places/.test(j.system ?? "")) {
      fs.appendFileSync("tests/browser/.run/claude-writeups.log", u.replace(/\n/g, " | ") + "\n");
      const name = (/Name: (.*)/.exec(u) ?? [])[1] ?? "It";
      const state = (/State: (.*)/.exec(u) ?? [])[1] ?? "";
      res.setHeader("content-type", "application/json");
      if (/Busy/.test(name)) { res.statusCode = 529; return res.end(JSON.stringify({ type: "error", error: { type: "overloaded_error", message: "Overloaded" } })); }
      if (/Nowhere/.test(name)) return res.end(JSON.stringify({ content: [{ type: "server_tool_use", id: "srv_1", name: "web_search", input: { query: name } }, { type: "web_search_tool_result", tool_use_id: "srv_1", content: [] }, { type: "text", text: "NONE" }], stop_reason: "end_turn" }));
      return res.end(JSON.stringify({ content: [
        { type: "text", text: "Let me look that up." },
        { type: "server_tool_use", id: "srv_1", name: "web_search", input: { query: name } },
        { type: "web_search_tool_result", tool_use_id: "srv_1", content: [{ type: "web_search_result", url: "https://www.example.com/place", title: "Local guide" }] },
        { type: "text", text: `${name} is a well-loved stop in ${state}, known for its local history. `, citations: [{ type: "web_search_result_location", url: "https://www.example.com/place", title: "Local guide", cited_text: "well-loved" }] },
        { type: "text", text: "Visitors can stop by most weekends from spring through fall." },
      ], stop_reason: "end_turn" }));
    }
    // Ask AI in chats (chat-ai.ts): a web search, then an answer citing it.
    if ((j.tools ?? []).some((t) => t.type?.startsWith("web_search"))) {
      fs.writeFileSync("tests/browser/.run/claude-ask.json", body);
      res.setHeader("content-type", "application/json");
      return res.end(JSON.stringify({ content: [
        { type: "text", text: "Let me look that up." },
        { type: "server_tool_use", id: "srv_1", name: "web_search", input: { query: u } },
        { type: "web_search_tool_result", tool_use_id: "srv_1", content: [{ type: "web_search_result", url: "https://www.example.com/lakeview", title: "Lakeview Motel" }] },
        { type: "text", text: "Two good cheap ones nearby:\n\n" },
        { type: "text", text: "- Lakeview Motel, about $89 a night\n- Presque Isle Inn, about $110", citations: [{ type: "web_search_result_location", url: "https://www.example.com/lakeview", title: "Lakeview Motel", cited_text: "Rooms from $89" }] },
      ], stop_reason: "end_turn" }));
    }
    if (/Write one post from each of these accounts/.test(u)) {
      fs.writeFileSync("tests/browser/.run/claude-funds.json", body);
      const hs = [...u.matchAll(/@(\w+)(?=[,)])/g)].map((m) => m[1]);
      const part = /The morning/.test(u) ? "morning" : "close";
      text = JSON.stringify([...hs.map((h, i) => ({ handle: h, text: `AI fund post (${part}) from ${h}: we are geniuses.`, minute: 0 })), { handle: "NotAFund", text: "ignored" }]);
    } else if (/Write 24 posts/.test(u)) text = JSON.stringify(Array.from({ length: 24 }, (_, i) => ({ handle: ["RangerBev_Ret", "DougPemberton", "BucksWildChip", "TrailCamTerry"][i % 4], text: `AI post number ${i}: something big near the reservoir.`, minute: 300 + i * 10 })));
    else if (/Write 3 comments/.test(u)) {
      const hs = [...(j.system ?? "").matchAll(/@(\w+) \(/g)].map((m) => m[1]);
      text = "Sure! " + JSON.stringify([{ handle: hs[0], text: "That's a bear." }, { handle: hs[1], text: "Packing the plaster kit now!" }, { handle: "NotARealAccount", text: "ignored" }]);
    }
    else if (/Make this week's new things/.test(u)) { const wk = (/This is week (\d+)/.exec(u) ?? [0, "0"])[1]; text = "Here you go:\n" + JSON.stringify({
      sellers: [{ handle: "UncleRaysAttic", name: "Uncle Ray's Attic", emoji: "📦", bio: "Ray's moving to Florida. The attic is not.", sells: "decor", art: "a cheerful old man in suspenders holding a dusty box" }],
      decor: [
        { id: "moose-lamp", name: "Moose antler floor lamp", emoji: "🦌", slot: "floor", comfort: 2, price: 70, seller: "UncleRaysAttic", blurb: "Lights up the room. Antlers catch hats. Moose not included.", art: "a floor lamp made from moose antlers with a fringed shade", accent: "amber" },
        { id: "cuckoo", name: "Cuckoo clock (the bird's tired)", emoji: "🕰️", slot: "wall", comfort: 1, price: 30, seller: "UncleRaysAttic", blurb: "Bird comes out, sighs, goes back in.", art: "a carved cuckoo clock with a sleepy bird", accent: "red" },
        { id: "bad", name: "Too cheap", emoji: "x", slot: "floor", comfort: 3, price: 5, seller: "UncleRaysAttic", blurb: "breaks the price rule" },
      ],
      pets: [
        { id: "waffles", name: "Waffles", species: "pig", breed: null, variant: null, quirk: "lucky", price: 150, seller: "PawpawsCritterRescue", blurb: "Found a dollar on every walk. Every single walk." },
        { id: "nope", name: "Nope", species: "dragon", quirk: "lucky", price: 150, seller: "PawpawsCritterRescue", blurb: "not a real species" },
      ],
      recipes: [
        { id: "porch-pie", food: "Porch Light Pot Pie", needs: { flour: 1, meat: 1 }, effect: "any", blurb: "Set it on the porch. They come.", fail: "", price: 40, seller: "MidnightMarge" },
        { id: "sad-salad", food: "Sad Desk Salad", needs: { produce: 2 }, effect: "dud", blurb: "Healthy! Light! Cryptids love it, probably.", fail: "Nothing came for the salad. Nobody ever does.", price: 15, seller: "ChefNoReally" },
        { id: "maybe-meatballs", food: "Maybe Meatballs", needs: { meat: 2, flour: 1 }, effect: "sometimes", blurb: "Works most Tuesdays.", fail: "Not a Tuesday, apparently.", price: 25, seller: "ChefNoReally" },
      ],
    }).replaceAll("UncleRaysAttic", `UncleRays${wk}`).replaceAll("Moose antler floor lamp", `Moose antler floor lamp No. ${wk}`).replaceAll("Cuckoo clock (the bird's tired)", `Cuckoo clock No. ${wk}`).replaceAll("Porch Light Pot Pie", `Porch Light Pot Pie No. ${wk}`).replaceAll("Sad Desk Salad", `Sad Desk Salad No. ${wk}`).replaceAll("Maybe Meatballs", `Maybe Meatballs No. ${wk}`); }
    else text = "Bev here: I've seen things, kid. Most were elk.";
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ content: [{ type: "text", text }] }));
  });
}).listen(8096, "127.0.0.1");
