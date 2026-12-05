/**
 * The part of the screen the keyboard isn't covering. Screens that stop above the tab bar (Boards,
 * Chats) fill exactly this while the keyboard's up, over the tab bar, so nothing (the map) shows
 * through between them and the keyboard, however the phone resizes the page.
 */
import { useEffect, useRef, useState } from "react";

const read = () => {
  const vv = typeof window !== "undefined" ? window.visualViewport : null;
  return vv ? { top: vv.offsetTop, height: vv.height } : { top: 0, height: typeof window !== "undefined" ? window.innerHeight : 0 };
};

export function useKeyboardArea() {
  const [area, setArea] = useState(read);
  // The tallest the screen's been (turning the phone resets it): much shorter than that, the keyboard's up.
  const tallest = useRef(0);
  const wide = useRef(0);
  useEffect(() => {
    const vv = window.visualViewport;
    const update = () => {
      const now = read();
      if (window.innerWidth !== wide.current) {
        wide.current = window.innerWidth;
        tallest.current = 0;
      }
      tallest.current = Math.max(tallest.current, now.height, window.innerHeight, document.documentElement.clientHeight);
      setArea(now);
    };
    update();
    vv?.addEventListener("resize", update);
    vv?.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    return () => {
      vv?.removeEventListener("resize", update);
      vv?.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);
  // A text box has focus too (a shorter screen for another reason isn't the keyboard).
  const typing = typeof document !== "undefined" && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? "");
  const up = tallest.current > 0 && area.height < tallest.current * 0.8 && typing;
  return { ...area, up };
}
