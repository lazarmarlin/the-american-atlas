/**
 * The tabs along the bottom: Map, Chats, the camera, Boards, and You (your
 * places, trips, badges and friends: the menu that used to slide up). Always
 * there, so messages are one tap away from anywhere.
 */
import { useEffect, useRef } from "react";
import { Camera, ListTodo, Map as MapIcon, MessageCircle } from "lucide-react";
import { YouMarkerFace } from "@/components/you-marker-face";
import { InkIcon } from "@/components/hunt-journal";

export type AppTab = "map" | "chats" | "boards" | "you";

/** A squircle (a superellipse: a rounded square whose sides ease into the corners) filling a box, inset a little. */
function squircle(size: number, inset: number, n = 4.4) {
  const r = size / 2 - inset;
  const c = size / 2;
  const points: string[] = [];
  for (let i = 0; i < 72; i++) {
    const t = (i / 72) * Math.PI * 2;
    const cos = Math.cos(t);
    const sin = Math.sin(t);
    const x = c + r * Math.sign(cos) * Math.abs(cos) ** (2 / n);
    const y = c + r * Math.sign(sin) * Math.abs(sin) ** (2 / n);
    points.push(`${x.toFixed(2)} ${y.toFixed(2)}`);
  }
  return `M${points.join("L")}Z`;
}
const RING = squircle(56, 0);
const FACE = squircle(56, 4);

/**
 * The raised camera button in the middle of the tab bar. Chats and Boards open
 * above the bar and would cover its top, so they draw a copy of it (floating)
 * in exactly the same spot: it stays whole on every tab.
 */
export function CameraButton({ onCamera, floating = false }: { onCamera: () => void; floating?: boolean }) {
  return (
    <button
      type="button"
      onClick={onCamera}
      aria-label="Take a picture to send"
      className={"cam-bump grid size-14 place-items-center text-accent-ink active:scale-95 " + (floating ? "fixed" : "absolute")}
    >
      <svg viewBox="0 0 56 56" className="absolute inset-0 size-full drop-shadow-md" aria-hidden="true">
        <path d={RING} fill="var(--color-surface)" />
        <path d={FACE} fill="var(--color-accent)" />
      </svg>
      <Camera className="relative size-6" strokeWidth={2} />
    </button>
  );
}

export function AppTabBar({
  active,
  unread,
  boardsDot,
  icon,
  color,
  onTab,
  onCamera,
  journal = false,
}: {
  /** While the Hunt's on: the bar is the field journal's (paper, leather, ink icons). */
  journal?: boolean;
  active: AppTab;
  unread: number;
  /** Something on a board needs a look (car care due). */
  boardsDot: boolean;
  /** Your map avatar, on the You tab. */
  icon: string;
  color: string;
  onTab: (tab: AppTab) => void;
  onCamera: () => void;
}) {
  const bar = useRef<HTMLElement>(null);
  // Chats and Boards open above the bar: they need its height.
  useEffect(() => {
    const node = bar.current;
    if (!node) return;
    const root = document.documentElement;
    const set = () => root.style.setProperty("--tabs-h", `${node.offsetHeight}px`);
    set();
    // The border box: the bar's padding is the phone's bottom inset, which shrinks while the keyboard
    // is up on Android and grows back after. Watching only the content missed that, and Chats and
    // Boards were left stopping short, over the top of the bar.
    const watch = new ResizeObserver(set);
    watch.observe(node, { box: "border-box" });
    // And whenever the screen changes size (the keyboard closing), once things have settled.
    const later = () => window.requestAnimationFrame(set);
    window.addEventListener("resize", later);
    window.visualViewport?.addEventListener("resize", later);
    document.addEventListener("focusout", later);
    return () => {
      watch.disconnect();
      window.removeEventListener("resize", later);
      window.visualViewport?.removeEventListener("resize", later);
      document.removeEventListener("focusout", later);
      root.style.removeProperty("--tabs-h");
    };
  }, []);

  const tab = (id: AppTab, label: string, glyph: React.ReactNode, extra?: React.ReactNode) => (
    <button
      type="button"
      onClick={() => onTab(id)}
      aria-current={active === id ? "page" : undefined}
      aria-label={id === "chats" && unread ? `Chats, ${unread} new` : label}
      className={"relative flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] " + (active === id ? "text-ink" : "text-muted")}
    >
      <span className={"relative grid h-7 w-12 place-items-center transition-colors " + (journal ? "journal-tab " : "rounded-full ") + (active === id ? (journal ? "!border-[#6b4a2a] !bg-[#fffaf0]" : "bg-elevated") : "")}>
        {glyph}
        {extra}
      </span>
      <span className={active === id ? "font-medium" : ""}>{label}</span>
    </button>
  );

  return (
    <nav
      ref={bar}
      aria-label="Main"
      className={"app-tabs relative z-20 flex items-end border-t px-1 " + (journal ? "journal hollow-paper journal-screen border-[#4a3018] text-ink shadow-[inset_0_3px_0_#6b4a2a]" : "border-line bg-surface")}
    >
      {tab("map", "Map", journal ? <InkIcon name="map" size={22} on={active === "map"} /> : <MapIcon className="size-5" strokeWidth={active === "map" ? 2.2 : 1.8} />)}
      {tab(
        "chats",
        "Chats",
        journal ? <InkIcon name="letters" size={22} on={active === "chats"} /> : <MessageCircle className="size-5" strokeWidth={active === "chats" ? 2.2 : 1.8} />,
        unread ? (
          <span className="absolute -top-1 right-1 grid h-4 min-w-4 place-items-center rounded-full bg-accent px-1 text-[10px] font-semibold text-accent-ink">{unread > 99 ? "99+" : unread}</span>
        ) : null,
      )}
      <div className="h-14 flex-1" aria-hidden="true" />
      <CameraButton onCamera={onCamera} />
      {tab(
        "boards",
        "Boards",
        journal ? <InkIcon name="boards" size={22} on={active === "boards"} /> : <ListTodo className="size-5" strokeWidth={active === "boards" ? 2.2 : 1.8} />,
        boardsDot ? <span className="absolute top-0 right-2.5 size-2.5 rounded-full border-2 border-surface bg-accent" aria-label="Car care due" /> : null,
      )}
      {tab(
        "you",
        "You",
        <span className={"grid size-7 place-items-center rounded-full " + (active === "you" ? "" : "opacity-90")}>
          <YouMarkerFace icon={icon} color={color} size={26} />
        </span>,
      )}
    </nav>
  );
}
