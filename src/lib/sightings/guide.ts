// The beginner's guide (guide.md, the same text as the project doc), read into blocks the
// How to play tab and the printable rulebook both draw.
import GUIDE_MD from "@/lib/sightings/guide.md?raw";

/** A run of text: bold, italic, or plain. */
export type Span = { text: string; b?: boolean; i?: boolean };
export type GuideBlock =
  | { t: "h3"; text: string }
  | { t: "p"; spans: Span[] }
  | { t: "ul" | "ol"; items: Span[][] }
  | { t: "table"; head: Span[][]; rows: Span[][][] }
  | { t: "code"; text: string };
export type GuideSection = { title: string; blocks: GuideBlock[] };

/** `**bold**` and `*italic*` (the only marks the guide uses). */
export function spansOf(text: string): Span[] {
  const out: Span[] = [];
  const re = /\*\*([^*]+)\*\*|\*([^*]+)\*/g;
  let last = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) out.push({ text: text.slice(last, m.index) });
    out.push(m[1] !== undefined ? { text: m[1], b: true } : { text: m[2]!, i: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((c) => spansOf(c.trim().replace(/\\\|/g, "|")));

export function parseGuide(md: string): GuideSection[] {
  const lines = md.replace(/\r/g, "").split("\n");
  const sections: GuideSection[] = [{ title: "", blocks: [] }];
  const add = (b: GuideBlock) => sections[sections.length - 1]!.blocks.push(b);
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (!line.trim()) {
      i++;
      continue;
    }
    if (line.startsWith("```")) {
      const body: string[] = [];
      i++;
      while (i < lines.length && !lines[i]!.startsWith("```")) body.push(lines[i++]!);
      i++;
      add({ t: "code", text: body.join("\n") });
      continue;
    }
    if (line.startsWith("## ")) {
      sections.push({ title: line.slice(3).trim(), blocks: [] });
      i++;
      continue;
    }
    if (line.startsWith("### ")) {
      add({ t: "h3", text: line.slice(4).trim() });
      i++;
      continue;
    }
    if (line.startsWith("|")) {
      const head = cells(line);
      i += 2; // the header and its --- line
      const rows: Span[][][] = [];
      while (i < lines.length && lines[i]!.startsWith("|")) rows.push(cells(lines[i++]!));
      add({ t: "table", head, rows });
      continue;
    }
    const ul = /^\s*[-*] /;
    const ol = /^\s*\d+\. /;
    if (ul.test(line) || ol.test(line)) {
      const kind = ol.test(line) ? "ol" : "ul";
      const re = kind === "ol" ? ol : ul;
      const items: Span[][] = [];
      while (i < lines.length && re.test(lines[i]!)) items.push(spansOf(lines[i++]!.replace(re, "")));
      add({ t: kind, items });
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i]!.trim() && !/^(#|\||```|\s*[-*] |\s*\d+\. )/.test(lines[i]!)) para.push(lines[i++]!.trim());
    add({ t: "p", spans: spansOf(para.join(" ")) });
  }
  return sections;
}

/** The guide: an untitled lead, then one section per heading. */
export const GUIDE: GuideSection[] = parseGuide(GUIDE_MD);

/** Pages the rulebook and this guide take in the printable PDF (the Cards screen test checks them). */
export const PRINT_PAGES = { rules: 1, guide: 12 };
