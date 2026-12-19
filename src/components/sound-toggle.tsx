/** The speaker button: turns every game sound on or off (Hollow Creek, the Long Road, Sightings). */
import { useEffect, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { onSoundChange, setSoundOn, soundOn, tap } from "@/lib/sfx";

export function SoundToggle({ className = "", style }: { className?: string; style?: React.CSSProperties }) {
  const [on, setOn] = useState(true);
  useEffect(() => {
    setOn(soundOn());
    return onSoundChange(() => setOn(soundOn()));
  }, []);
  return (
    <button
      type="button"
      aria-label={on ? "Sound on. Turn it off" : "Sound off. Turn it on"}
      aria-pressed={on}
      onClick={() => {
        setSoundOn(!on);
        if (!on) tap();
      }}
      className={className}
      style={style}
    >
      {on ? <Volume2 className="size-5" aria-hidden /> : <VolumeX className="size-5" aria-hidden />}
    </button>
  );
}
