// The beginner's guide (lib/sightings/guide.md), as the app shows it: in the Cards screen's How to
// play, and as a sheet from a game in a chat.
import { Fragment, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft } from "lucide-react";
import { GUIDE, type GuideBlock, type Span } from "@/lib/sightings/guide";
import { useBackClose } from "@/lib/sheet-back";

function Spans({ spans }: { spans: Span[] }) {
  return (
    <>
      {spans.map((s, i) => (s.b ? <strong key={i}>{s.text}</strong> : s.i ? <em key={i}>{s.text}</em> : <Fragment key={i}>{s.text}</Fragment>))}
    </>
  );
}

export function GuideBlocks({ blocks }: { blocks: GuideBlock[] }) {
  return (
    <>
      {blocks.map((b, i) => {
        if (b.t === "h3") return <h4 key={i} className="mt-4 font-serif text-lg">{b.text}</h4>;
        if (b.t === "p")
          return (
            <p key={i} className="mt-2 text-[15px] leading-relaxed">
              <Spans spans={b.spans} />
            </p>
          );
        if (b.t === "ul" || b.t === "ol") {
          const List = b.t === "ul" ? "ul" : "ol";
          return (
            <List key={i} className={`mt-2 space-y-1.5 pl-5 text-[15px] leading-relaxed ${b.t === "ul" ? "list-disc" : "list-decimal"}`}>
              {b.items.map((item, j) => (
                <li key={j}>
                  <Spans spans={item} />
                </li>
              ))}
            </List>
          );
        }
        if (b.t === "code")
          return (
            <pre key={i} className="mt-2 overflow-x-auto rounded-xl bg-[#efe6d2] p-3 text-[11px] leading-snug">
              {b.text}
            </pre>
          );
        if (b.t !== "table") return null;
        return (
          <div key={i} className="mt-2 overflow-x-auto rounded-xl border border-line">
            <table className="w-full text-left text-[13px] leading-snug">
              <thead className="bg-[#efe6d2]">
                <tr>
                  {b.head.map((c, j) => (
                    <th key={j} className="px-2.5 py-1.5 align-bottom font-semibold">
                      <Spans spans={c} />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {b.rows.map((row, r) => (
                  <tr key={r} className="border-t border-line">
                    {row.map((c, j) => (
                      <td key={j} className={`px-2.5 py-1.5 align-top ${j === 0 ? "font-medium" : ""}`}>
                        <Spans spans={c} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
    </>
  );
}

/** The whole guide in a sheet, opened at a section (by its title) if asked. */
export function GuideSheet({ onClose, start }: { onClose: () => void; start?: string }) {
  useBackClose(onClose);
  const [lead, ...sections] = GUIDE;
  const [open, setOpen] = useState(start ?? sections[0]?.title ?? "");
  return createPortal(
    <div role="dialog" aria-label="How to play Sightings" className="fixed inset-0 z-[95] flex flex-col bg-bg text-ink" data-testid="sg-guide-sheet">
      <div className="flex items-center gap-1 px-2 pt-[max(env(safe-area-inset-top),0.5rem)] pb-2">
        <button type="button" aria-label="Back" onClick={onClose} className="grid size-10 place-items-center rounded-full">
          <ChevronLeft className="size-6" />
        </button>
        <p className="font-serif text-2xl">How to play</p>
      </div>
      <div className="flex-1 overflow-y-auto px-5 pb-10">
        <div className="mx-auto max-w-prose">
          {lead ? <GuideBlocks blocks={lead.blocks} /> : null}
          <div className="mt-4 space-y-2">
            {sections.map((section) => (
              <details key={section.title} open={open === section.title} onToggle={(e) => (e.currentTarget.open ? setOpen(section.title) : null)} className="group rounded-2xl border border-line bg-surface px-4 py-2">
                <summary className="cursor-pointer list-none py-1 font-serif text-lg">
                  <span className="mr-2 inline-block text-muted transition-transform group-open:rotate-90">›</span>
                  {section.title}
                </summary>
                <div className="pb-2">
                  <GuideBlocks blocks={section.blocks} />
                </div>
              </details>
            ))}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
