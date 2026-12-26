/**
 * Alerts: everything in the app that can send a phone notification, on one screen, each with its
 * own switch. In Settings (Alerts) and, for the hunt, from Money and the hedge funds.
 */
import { useEffect, useState, type ReactNode } from "react";
import { BellRing, ChevronRight } from "lucide-react";
import { BottomSheet } from "@/components/sheet";
import { alertOn, setAlertOn, type AlertKind } from "@/lib/alert-prefs";
import { memoryReminders, setMemoryReminders } from "@/lib/memories";
import { askBatteryUnrestricted, batteryUnrestricted, notificationStatus, openNotificationSettings } from "@/lib/power";
import { apiOrigin, nativeApp } from "@/lib/native";

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="mt-6 first:mt-0">
      <p className="mb-2 px-1 text-xs tracking-widest text-faint uppercase">{label}</p>
      <div className="divide-y divide-line rounded-card border border-line bg-surface px-3 [&>*]:py-3">{children}</div>
    </section>
  );
}

function Row({ label, hint, on, onChange }: { label: string; hint: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="flex items-center gap-3 text-sm">
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{label}</span>
        <span className="block text-xs text-muted">{hint}</span>
      </span>
      <input type="checkbox" aria-label={label} checked={on} onChange={(e) => onChange(e.target.checked)} className="size-5 shrink-0 accent-[var(--color-accent)]" />
    </label>
  );
}

/** A switch from lib/alert-prefs. Turning a hunt one off takes back what's already scheduled. */
function KindRow({ kind, label, hint }: { kind: AlertKind; label: string; hint: string }) {
  const [on, setOn] = useState(true);
  useEffect(() => setOn(alertOn(kind)), [kind]);
  return (
    <Row
      label={label}
      hint={hint}
      on={on}
      onChange={(next) => {
        setOn(next);
        setAlertOn(kind, next);
        if (!next) void import("@/lib/hunt-notify").then(({ cancelHuntKind }) => cancelHuntKind(kind));
      }}
    />
  );
}

function MemoriesRow() {
  const [on, setOn] = useState(true);
  useEffect(() => setOn(memoryReminders()), []);
  return (
    <Row
      label="On this day"
      hint="Once a day, a place you visited on this date in a past year."
      on={on}
      onChange={(next) => {
        setOn(next);
        setMemoryReminders(next);
      }}
    />
  );
}

/** Telegrams out loud (message-watch.ts): the notification taps out the Morse. */
function TelegraphRow() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    void import("@/lib/message-watch").then((m) => setOn(m.telegraphSoundOn()));
  }, []);
  return (
    <Row
      label="Telegrams out loud"
      hint="When a telegram comes in, its notification beeps out the Morse, so you can read it by ear without opening your phone. On vibrate, it buzzes it instead."
      on={on}
      onChange={(next) => {
        setOn(next);
        void import("@/lib/message-watch").then((m) => m.setTelegraphSound(next));
      }}
    />
  );
}

/** All of them. */
export function AlertsList() {
  return (
    <div>
      {nativeApp ? (
        <Group label="This phone">
          <PhoneSection />
        </Group>
      ) : (
        <p className="mb-6 rounded-lg bg-elevated px-3 py-2 text-sm text-muted">Alerts come to the phone app. These switches are for this browser; set them on the phone too.</p>
      )}
      <Group label="Atlas">
        <KindRow kind="places" label="Places added" hint="When travel tracking adds a town, county, road or site you passed." />
        <KindRow kind="friends" label="Friends sharing" hint="When a friend starts sharing their location." />
        <KindRow kind="streak" label="Chat streaks" hint="A few hours before a streak with a friend runs out, if you haven't sent them anything today." />
        <MemoriesRow />
        {nativeApp ? <TelegraphRow /> : null}
        <p className="text-xs text-muted">Messages and thumbs-up: quiet a chat in Settings › Chats.</p>
      </Group>
      <Group label="Cryptid Hunt">
        <DailyToggle />
        <KindRow kind="trailcam" label="Trail cam sightings" hint="When one of your trail cams catches something walking past." />
        <KindRow kind="radar" label="Cryptid radar" hint="When your cryptid radar picks something up nearby." />
        <KindRow kind="paper" label="The local paper" hint="When a new issue of the local paper comes out." />
        <KindRow kind="critter" label="Critter replies" hint="When someone answers you on Critter." />
        <KindRow kind="story" label="Hollow Creek stories" hint="When a new chapter of the story comes out (8 AM Eastern)." />
        <KindRow kind="squatch" label="New on Squatchslist" hint="Mondays, when the week's new pets, furniture and secret recipes go up." />
        <ShareAlertsToggle />
        <FundAlertsToggle />
      </Group>
    </div>
  );
}

/** For the hunt: a row that opens Alerts in a sheet. */
export function AlertsButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="flex w-full items-center gap-3 rounded-card border border-line bg-surface p-3 text-left text-sm">
        <BellRing className="size-5 shrink-0 text-muted" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block font-medium">Alerts</span>
          <span className="block text-xs text-muted">The daily heads-up, trail cams, shares, funds and the rest: all in one place.</span>
        </span>
        <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden="true" />
      </button>
      {open ? (
        <BottomSheet title="Alerts" tall onClose={() => setOpen(false)}>
          <div className="min-h-0 overflow-y-auto overscroll-contain px-4 pb-6">
            <AlertsList />
          </div>
        </BottomSheet>
      ) : null}
    </>
  );
}

/** Share alerts, on or off. */
function ShareAlertsToggle() {
  const [on, setOn] = useState(true);
  const [pct, setPct] = useState(3);
  useEffect(() => {
    void import("@/lib/share-alerts").then(({ shareAlertsOn, alertPct }) => {
      setOn(shareAlertsOn());
      setPct(alertPct());
    });
  }, []);
  const resched = async (next: boolean) => {
    const { useExchange } = await import("@/lib/exchange-store");
    const held = (useExchange.getState().portfolio?.holdings ?? []).map((h) => ({ sym: h.sym, shares: h.shares }));
    const { setShareAlerts } = await import("@/lib/share-alerts");
    await setShareAlerts(next, held);
  };
  return (
    <div className="text-sm">
    <label className="flex items-center gap-3">
      <span className="min-w-0 flex-1">
        <span className="block font-medium">Share alerts</span>
        <span className="block text-xs text-muted">A notification when a stock you own is up or down {pct}% on the day (and again at {pct * 2}%), and at the close after a big day. No need to keep the app open.</span>
      </span>
      <input
        type="checkbox"
        aria-label="Share alerts"
        checked={on}
        onChange={(e) => {
          const next = e.target.checked;
          setOn(next);
          void resched(next);
        }}
        className="size-5 accent-[var(--color-accent)]"
      />
    </label>
    {on ? (
      <div className="mt-2 flex items-center gap-1.5" role="radiogroup" aria-label="Alert me at">
        <span className="mr-1 text-xs text-muted">Alert me at</span>
        {[2, 3, 5].map((v) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={pct === v}
            onClick={async () => {
              setPct(v);
              (await import("@/lib/share-alerts")).setAlertPct(v);
              void resched(true);
            }}
            className={"h-8 rounded-full px-3 text-[13px] " + (pct === v ? "bg-ink font-medium text-bg" : "border border-line text-muted")}
          >
            {v}%
          </button>
        ))}
      </div>
    ) : null}
    </div>
  );
}

/** The daily heads-up, on or off. */
function DailyToggle() {
  const [on, setOn] = useState(true);
  useEffect(() => {
    void import("@/lib/hunt-daily").then(({ dailyOn }) => setOn(dailyOn()));
  }, []);
  return (
    <label className="flex items-center gap-3 text-sm">
      <span className="min-w-0 flex-1">
        <span className="block font-medium">Daily heads-up</span>
        <span className="block text-xs text-muted">One notification in the early evening when the sky, the weather or the market has something for you.</span>
      </span>
      <input
        type="checkbox"
        aria-label="Daily heads-up"
        checked={on}
        onChange={(e) => {
          const next = e.target.checked;
          setOn(next);
          void import("@/lib/hunt-daily").then(({ setDaily }) => setDaily(next));
          try {
            localStorage.removeItem("hunt-daily-at");
          } catch {
            /* fine */
          }
        }}
        className="size-5 accent-[var(--color-accent)]"
      />
    </label>
  );
}

/** Fund alerts, on or off (off to start). */
function FundAlertsToggle({ stakes }: { stakes?: { key: string; units: number }[] }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    void import("@/lib/fund-alerts").then(({ fundAlertsOn }) => setOn(fundAlertsOn()));
  }, []);
  return (
    <label className="flex items-center gap-3 text-sm">
      <span className="min-w-0 flex-1">
        <span className="block font-medium">Fund alerts</span>
        <span className="block text-xs text-muted">A notification when a hedge fund you're in drops 3% or more on the day, and, if you're in Ponzi Pines, when people start talking and when it pauses redemptions.</span>
      </span>
      <input
        type="checkbox"
        aria-label="Fund alerts"
        checked={on}
        onChange={(e) => {
          const next = e.target.checked;
          setOn(next);
          void (async () => {
            const { setFundAlerts } = await import("@/lib/fund-alerts");
            const list = stakes ?? (await (await import("@/lib/funds")).myFundStakes());
            await setFundAlerts(next, list);
          })().catch(() => {});
        }}
        className="size-5 shrink-0 accent-accent"
      />
    </label>
  );
}


/**
 * Whether the phone lets the app notify (places added, messages, thumbs-up,
 * friends sharing, On this day), with a way to fix it and a test.
 */
/**
 * Push (Firebase): whether it's in use on this phone, and a test that pokes
 * your own phones through the server and says where it broke if it did.
 */
function PushCard() {
  const [state, setState] = useState<import("@/lib/message-watch").PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    void import("@/lib/message-watch").then(({ pushState }) => pushState()).then(setState);
  }, []);
  async function test() {
    setBusy(true);
    setNote(null);
    try {
      const { refreshPush } = await import("@/lib/message-watch");
      const now = await refreshPush();
      setState(now);
      if (now && !now.firebase) {
        setNote("This build doesn't have Firebase in it. Update the app; if this stays, the GOOGLE_SERVICES_JSON secret is missing.");
        return;
      }
      const { testPush } = await import("@/lib/push");
      const report = await testPush();
      if (!report.configured) {
        setNote(report.problems[0] ?? "The server doesn't have its Firebase key: add FIREBASE_SERVICE_ACCOUNT where the app's server secrets live, then redeploy.");
      } else if (!report.phones) {
        setNote("The server has its key, but no phone is registered for your account. Close and reopen the app, then test again.");
      } else if (report.sent) {
        setNote(`Sent to ${report.sent} ${report.sent === 1 ? "phone" : "phones"}. A "Push works" notification should show in a few seconds.${report.problems.length ? ` (${report.problems.join(" ")})` : ""}`);
        // See whether it landed here.
        const sentAt = Date.now();
        window.setTimeout(async () => {
          const { pushState } = await import("@/lib/message-watch");
          const after = await pushState();
          setState(after);
          if (after && after.lastPoke < sentAt - 2000) setNote("Google took it, but it hasn't reached this phone yet. Check that this phone's Firebase project matches the server's key.");
        }, 12_000);
      } else {
        setNote(report.problems.join(" ") || "Google didn't take it.");
      }
    } catch (err) {
      const text = err instanceof Error ? err.message : "";
      setNote(
        /fetch|network|load failed/i.test(text)
          ? `The server didn't answer properly (it may have crashed, or still be deploying). Open ${(apiOrigin || window.location.origin).replace(/^https?:\/\//, "")}/api/push-status in a browser to see how push stands on the server.`
          : text || "Couldn't run the test.",
      );
    } finally {
      setBusy(false);
    }
  }
  if (!state) return null;
  const last = state.lastPoke ? new Date(state.lastPoke) : null;
  return (
    <div className="mt-3 rounded-lg border border-line px-3 py-3">
      <p className="text-sm">{state.on ? "Push is on" : state.firebase ? "Push isn't on yet" : "Push isn't in this build"}</p>
      <p className="mt-0.5 text-xs text-faint">
        {state.on ? "Messages arrive right away, even with the app closed." : "Messages are checked every so often instead."}
        {last ? ` Last push ${last.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}.` : ""}
      </p>
      <button type="button" disabled={busy} onClick={() => void test()} className="mt-2 h-11 w-full rounded-lg border border-line text-sm disabled:text-faint">
        {busy ? "Testing…" : "Test push"}
      </button>
      {note ? <p className="mt-2 text-sm text-muted">{note}</p> : null}
    </div>
  );
}

function PhoneSection() {
  const [status, setStatus] = useState<{ enabled: boolean; channelsOff: string[] } | null>(null);
  const [battery, setBattery] = useState(true);
  const [note, setNote] = useState<string | null>(null);
  async function check() {
    setStatus(await notificationStatus());
    setBattery(await batteryUnrestricted());
  }
  useEffect(() => {
    void check();
    // Coming back from Android's settings: look again.
    const again = () => {
      if (document.visibilityState === "visible") void check();
    };
    document.addEventListener("visibilitychange", again);
    return () => document.removeEventListener("visibilitychange", again);
  }, []);
  async function turnOn() {
    const { LocalNotifications } = await import("@capacitor/local-notifications");
    const res = await LocalNotifications.requestPermissions().catch(() => ({ display: "denied" as const }));
    // Android only asks twice; after that the switch is in its settings.
    if (res.display !== "granted") await openNotificationSettings();
    await check();
  }
  async function test() {
    setNote(null);
    const { LocalNotifications } = await import("@capacitor/local-notifications");
    try {
      await LocalNotifications.createChannel({ id: "places-added", name: "Places added", description: "When tracking adds a county, road, or place you passed.", importance: 3 }).catch(() => {});
      await LocalNotifications.schedule({
        notifications: [
          {
            id: Math.floor(Date.now() % 2147483647),
            title: "Test from The American Atlas",
            body: "Notifications are working.",
            channelId: "places-added",
            smallIcon: "ic_stat_atlas",
            iconColor: "#e2b15a",
          },
        ],
      });
      setNote("Sent. Nothing? Check Android's notification settings.");
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Couldn't send it.");
    }
  }
  return (
    <section>
      {status === null ? <p className="text-sm text-faint">Checking…</p> : null}
      {status && !status.enabled ? (
        <div className="rounded-lg border border-accent px-3 py-3">
          <p className="text-sm">Notifications are off for this app, so only the tracking notice shows.</p>
          <button type="button" onClick={() => void turnOn()} className="mt-2 h-11 w-full rounded-lg border border-ink bg-elevated text-sm">
            Turn on notifications
          </button>
        </div>
      ) : null}
      {status?.enabled && status.channelsOff.length ? (
        <div className="rounded-lg border border-line px-3 py-3">
          <p className="text-sm">Switched off in Android: {status.channelsOff.join(", ")}.</p>
          <button type="button" onClick={() => void openNotificationSettings()} className="mt-2 h-11 w-full rounded-lg border border-line text-sm">
            Open notification settings
          </button>
        </div>
      ) : null}
      {status?.enabled && !status.channelsOff.length ? <p className="text-sm text-muted">The phone lets the app notify you.</p> : null}
      <PushCard />
      {!battery ? (
        <div className="mt-3 rounded-lg border border-line px-3 py-3">
          <p className="text-sm">Android is limiting the app's battery, so it may be paused on a drive and notify late.</p>
          <button
            type="button"
            onClick={() => void askBatteryUnrestricted().then(check)}
            className="mt-2 h-11 w-full rounded-lg border border-line text-sm"
          >
            Let it run unrestricted
          </button>
        </div>
      ) : null}
      <button type="button" onClick={() => void test()} className="mt-3 h-11 w-full rounded-lg border border-line text-sm">
        Send a test notification
      </button>
      {note ? <p className="mt-2 text-sm text-muted">{note}</p> : null}
    </section>
  );
}

