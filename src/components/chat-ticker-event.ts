/** Tapping a $TICKER in a chat says so; the open chat shows the stock's sheet (chat-ticker.tsx). */
export const OPEN_TICKER = "atlas-open-ticker";
export function openTicker(sym: string) {
  window.dispatchEvent(new CustomEvent(OPEN_TICKER, { detail: sym }));
}
