// Stand-in for Google's token and profile endpoints (server side), for testing own-key Google sign-in.
import { readFileSync } from "node:fs";
const real = globalThis.fetch;
const who = () => JSON.parse(readFileSync(process.env.FAKE_GOOGLE_USER || "tests/browser/.run/fake-google-user.json", "utf8"));
globalThis.fetch = async (input, init) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (url.startsWith("https://oauth2.googleapis.com/token")) {
    return new Response(JSON.stringify({ access_token: "fake-access", token_type: "Bearer", expires_in: 3600, scope: "openid profile email" }), { headers: { "content-type": "application/json" } });
  }
  if (url.startsWith("https://openidconnect.googleapis.com/v1/userinfo")) {
    const u = who();
    return new Response(JSON.stringify({ sub: u.sub, email: u.email, email_verified: true, name: u.name, picture: "" }), { headers: { "content-type": "application/json" } });
  }
  return real(input, init);
};
