/** A friend's Cryptid Hunt level and rank, for their profile. */
import { useEffect, useState } from "react";
import type { HuntBoardRow } from "@/lib/hunt";
import { creatureById } from "@/lib/cryptids";
import { PART_GLYPH } from "@/lib/hunt-charms";
import { Glyph } from "@/components/glyph";
import { PART_GLYPH_NAME } from "@/lib/glyph-map";

let board: { at: number; job: Promise<HuntBoardRow[]> } | null = null;
function loadBoard() {
  if (!board || Date.now() - board.at > 5 * 60_000) {
    board = {
      at: Date.now(),
      job: import("@/lib/hunt").then(({ huntBoard }) => huntBoard()).catch(() => {
        board = null;
        return [] as HuntBoardRow[];
      }),
    };
  }
  return board.job;
}

export function HuntRankLine({ friendId, name }: { friendId: string; name: string }) {
  const [row, setRow] = useState<HuntBoardRow | null>(null);
  useEffect(() => {
    let live = true;
    void loadBoard().then((rows) => live && setRow(rows.find((r) => r.id === friendId) ?? null));
    return () => {
      live = false;
    };
  }, [friendId]);
  if (!row || (!row.catches && row.level <= 1)) return null;
  return (
    <p className="mt-3 flex items-center gap-2 px-2 text-sm">
      <span className="rounded-full border border-accent px-2 py-0.5 text-xs font-bold text-accent">Lv {row.level}</span>
      <span>
        {name.split(" ")[0]} is a <span className="font-semibold">{row.rank}</span> · {row.catches} {row.catches === 1 ? "catch" : "catches"}, {row.kinds} kinds
        {row.charms.length ? ` · wearing ${row.charms.map((k) => creatureById.get(k)?.name).filter(Boolean).join(", ")} ${row.charms.length === 1 ? "charm" : "charms"} ` : ""}
        {row.charms.map((k, i) => {
          const c = creatureById.get(k);
          return c ? <Glyph key={i} name={PART_GLYPH_NAME[c.body]} emoji={PART_GLYPH[c.body]} size={18} /> : null;
        })}
      </span>
    </p>
  );
}
