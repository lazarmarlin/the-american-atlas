// Link previews (src/lib/link-preview.ts): reading a page's preview tags, and never fetching a private address.
//   npx tsx --tsconfig tsconfig.json tests/link-preview-test.mts
import { privateAddress, readTags } from "../src/lib/link-preview.ts";

let fails = 0;
const check = (ok: unknown, what: string, x?: unknown) => {
  if (ok) console.log("ok  ", what);
  else {
    fails++;
    console.log("FAIL", what, JSON.stringify(x ?? ""));
  }
};

const insta = `<html><head><meta property="og:site_name" content="Instagram" />
<meta property="og:title" content="Ana on Instagram: &quot;Route 66 sunset 🌅&quot;" />
<meta property="og:image" content="https://scontent.cdninstagram.com/v/t51/123.jpg?x=1&amp;y=2" />
<title>Instagram</title></head><body></body></html>`;
const t = readTags(insta, "https://www.instagram.com/p/C0ffee123/");
check(t.title === 'Ana on Instagram: "Route 66 sunset 🌅"', "Instagram: the post's title, entities decoded", t);
check(t.site === "Instagram", "…its site", t);
check(t.image === "https://scontent.cdninstagram.com/v/t51/123.jpg?x=1&y=2", "…its picture, &amp; decoded", t);

const plain = `<html><head><title>The Book of Maccabees I 2:2 | The Sefaria Library</title><meta name="twitter:image" content="/img/card.png"></head></html>`;
const p = readTags(plain, "https://www.sefaria.org/I_Maccabees.2.2");
check(p.title === "The Book of Maccabees I 2:2 | The Sefaria Library" && p.site === "sefaria.org" && p.image === "https://www.sefaria.org/img/card.png", "no Open Graph: the <title>, the site's name from the address, a relative picture made whole", p);
const reversed = readTags(`<meta content="Reversed" property="og:title">`, "https://x.test/");
check(reversed.title === "Reversed", "content before property still reads", reversed);

for (const ip of ["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.5", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1"]) check(privateAddress(ip), `private: ${ip}`);
for (const ip of ["142.250.80.46", "151.101.1.69", "2606:4700::6810:84e5", "172.32.0.1"]) check(!privateAddress(ip), `public: ${ip}`);

if (fails) {
  console.log(`\n${fails} failed`);
  process.exit(1);
}
console.log("\nALL PASS");
