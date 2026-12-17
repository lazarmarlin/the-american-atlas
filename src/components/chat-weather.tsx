// The conversation's weather (src/lib/chat-weather.ts): a small chip over the chat; tap it for the
// forecast and the week.
import { useMemo, useState } from "react";
import { chatWeather, climate, forecast, WEATHER, type Beat } from "@/lib/chat-weather";

export function ChatWeatherChip({ beats }: { beats: Beat[] }) {
  const [open, setOpen] = useState(false);
  const weather = useMemo(() => chatWeather(beats), [beats]);
  const info = WEATHER[weather];
  return (
    <div className="relative">
      <button
        type="button"
        data-testid="chat-weather"
        data-weather={weather}
        aria-label={`Conversation weather: ${info.name}`}
        onClick={() => setOpen((v) => !v)}
        className="grid size-9 place-items-center rounded-full text-lg active:bg-elevated"
      >
        <span aria-hidden>{info.icon}</span>
      </button>
      {open ? <WeatherCard beats={beats} onClose={() => setOpen(false)} /> : null}
    </div>
  );
}

function WeatherCard({ beats, onClose }: { beats: Beat[]; onClose: () => void }) {
  const weather = chatWeather(beats);
  const info = WEATHER[weather];
  const week = climate(beats);
  const line = forecast(beats);
  return (
    <>
      <button type="button" aria-label="Close" className="fixed inset-0 z-[60] cursor-default" onClick={onClose} />
      <div role="dialog" aria-label="Conversation weather" className="absolute top-full right-0 z-[61] mt-1 w-64 rounded-2xl border border-line bg-bg p-3 shadow-xl">
        <div className="flex items-center gap-2.5">
          <span className="text-3xl" aria-hidden>
            {info.icon}
          </span>
          <div className="min-w-0">
            <p className="font-serif text-lg leading-tight">{info.name}</p>
            <p className="text-xs text-muted">{info.line}</p>
          </div>
        </div>
        {line ? <p className="mt-2 text-sm">{line}</p> : null}
        <p className="mt-3 text-[11px] font-medium tracking-wide text-faint uppercase">This week</p>
        <div className="mt-1 grid grid-cols-7 text-center">
          {week.map((d, i) => (
            <div key={i} className="flex flex-col items-center gap-0.5">
              <span className="text-base" aria-label={d.weather ? WEATHER[d.weather].name : "Quiet"}>
                {d.weather ? WEATHER[d.weather].icon : "·"}
              </span>
              <span className="text-[10px] text-faint">{d.day}</span>
            </div>
          ))}
        </div>
        <p className="mt-2 text-[11px] text-faint">Worked out on your phone from when messages come and how long they are, never what they say.</p>
      </div>
    </>
  );
}
