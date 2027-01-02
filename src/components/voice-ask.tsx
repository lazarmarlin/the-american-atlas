/**
 * "Turn on spoken announcements?", asked when a driving game starts: in Drive mode its questions and
 * cards are read aloud instead of popping up. Asked once per game, and not if the voice is on already.
 */
import { create } from "zustand";
import { Volume2 } from "lucide-react";
import { Sheet } from "@/components/friend-chat";
import { useDrive } from "@/lib/drive-settings";
import { useQuietDrive } from "@/lib/quiet-drive";
import { speak } from "@/lib/voice";

const KEY = "atlas.voice-asked";
const useAsk = create<{ open: boolean }>(() => ({ open: false }));

function askedFor(): string[] {
  try {
    const rows = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown;
    return Array.isArray(rows) ? rows.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

/** A driving game on this board just started (or was opened for the first time). */
// eslint-disable-next-line react-refresh/only-export-components
export function askForVoice(board: string) {
  if (useDrive.getState().voice !== "off" || useQuietDrive.getState().moving) return;
  const asked = askedFor();
  if (asked.includes(board)) return;
  try {
    localStorage.setItem(KEY, JSON.stringify([...asked, board].slice(-100)));
  } catch {
    /* asked again next time */
  }
  useAsk.setState({ open: true });
}

export function VoiceAsk() {
  const open = useAsk((s) => s.open);
  const close = () => useAsk.setState({ open: false });
  if (!open) return null;
  return (
    <Sheet label="Turn on spoken announcements?" onClose={close} top>
      <p className="text-sm text-muted">While you drive, this game's questions and cards are read aloud, so nobody has to look at the screen. Without the voice you'd miss them.</p>
      <button
        type="button"
        onClick={() => {
          useDrive.getState().set({ voice: "highlights" });
          close();
          speak("Spoken announcements are on.");
        }}
        className="mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-ink text-[15px] text-bg"
      >
        <Volume2 className="size-4" aria-hidden />
        Turn on
      </button>
      <p className="mt-2 text-xs text-faint">You can change it in Drive mode or in Settings.</p>
    </Sheet>
  );
}
