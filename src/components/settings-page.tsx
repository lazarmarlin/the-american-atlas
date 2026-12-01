import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, MessageCircle } from "lucide-react";
import { useDrive } from "@/lib/drive-settings";
import { speak } from "@/lib/voice";
import { BORDER_COLORS, useSettings } from "@/lib/atlas-settings";
import { authEnabled, signOut } from "@/lib/auth/client";
import { clearGhostLocal } from "@/lib/ghost-trail";
import { clearGhostCache } from "@/lib/ghost-cache";
import { hasGateSessionMarker } from "@/lib/auth/gate-session-marker";
import { useOfflinePack } from "@/lib/offline-pack";
import { memoryReminders, setMemoryReminders } from "@/lib/memories";
import { askBatteryUnrestricted, batteryUnrestricted, notificationStatus, openNotificationSettings } from "@/lib/power";
import { apiOrigin, nativeApp } from "@/lib/native";
import type { SettingsPageId } from "@/lib/settings-route";
import { requestTrackingPermission } from "@/lib/background-location";
import { formatBytes, useOfflineMaps } from "@/lib/offline-maps";
import { loadMeta, type StateInfo } from "@/lib/atlas-model";
import { type Profile } from "@/lib/profile";
import { vaultSaveMarker, vaultSaveProfile } from "@/lib/vault";
import { YouMarkerFace } from "@/components/you-marker-face";
import { HomeCard } from "@/components/home-card";
import { GhostColors, GhostHours } from "@/components/ghost-panel";
import { PhotoFinder } from "@/components/photos-panel";
import type { RecordingTrip } from "@/lib/photo-file";
import { AppVersion } from "@/components/update-prompt";
import { isMarkerColor, isMarkerIcon, MARKER_COLORS, MARKER_ICONS, markerId, markerLabel } from "@/lib/you-marker";
import { ChatLookScreen } from "@/components/chat-look";
import { readLook, type ChatLook } from "@/lib/chat-look";
import type { PhotoInfo } from "@/lib/photos";
import { listGroups, type ChatGroup } from "@/lib/chat-groups";
import { listFriends, type FriendRow } from "@/lib/friends";
import { DEFAULT_REACTIONS, MAX_REACTIONS, isEmoji, markOf } from "@/lib/reaction-emoji";
import { cachedFriends, cachedGroups } from "@/lib/chat-cache";
import type { Thread } from "@/lib/messages";
import { useBackClose } from "@/lib/sheet-back";

export function SettingsPage({
  onPickHome,
  profile,
  email,
  page,
  onPage,
  onBack,
  onSaved,
  onSync,
  onTour,
  marks,
  trip,
  onPhotosSaved,
  onPhotoRemoved,
  meId,
}: {
  /** Close settings and drop your home pin on the map. */
  onPickHome: () => void;
  profile: Profile;
  email: string | null;
  page: SettingsPageId;
  onPage: (page: SettingsPageId) => void;
  onBack: () => void;
  onSaved: (profile: Profile) => void;
  onSync: () => Promise<void>;
  onTour: () => void;
  marks: { id: string; name: string; lat: number | null; lon: number | null; category: string }[];
  trip: RecordingTrip;
  onPhotosSaved: (rows: PhotoInfo[]) => void;
  onPhotoRemoved?: (id: string) => void;
  meId: string;
}) {
  const icons = useSettings((s) => s.icons);
  const stateBorder = useSettings((s) => s.stateBorder);
  const countyColor = useSettings((s) => s.countyColor);
  const trackTravel = useSettings((s) => s.trackTravel);
  const setIcons = useSettings((s) => s.setIcons);
  const setStateBorder = useSettings((s) => s.setStateBorder);
  const setCountyColor = useSettings((s) => s.setCountyColor);
  const setTrackTravel = useSettings((s) => s.setTrackTravel);
  const fastAdd = useSettings((s) => s.fastAdd);
  const setFastAdd = useSettings((s) => s.setFastAdd);
  const showParks = useSettings((s) => s.showParks);
  const showTowns = useSettings((s) => s.showTowns);
  const showReservations = useSettings((s) => s.showReservations);
  const followState = useSettings((s) => s.followState);
  const setFollowState = useSettings((s) => s.setFollowState);
  const showPhotos = useSettings((s) => s.showPhotos);
  const townColor = useSettings((s) => s.townColor);
  const reservationColor = useSettings((s) => s.reservationColor);
  const setShowParks = useSettings((s) => s.setShowParks);
  const showBestiary = useSettings((s) => s.showBestiary);
  const setShowBestiary = useSettings((s) => s.setShowBestiary);
  const setShowTowns = useSettings((s) => s.setShowTowns);
  const setShowReservations = useSettings((s) => s.setShowReservations);
  const setShowPhotos = useSettings((s) => s.setShowPhotos);
  const showFriendPhotos = useSettings((s) => s.showFriendPhotos);
  const setShowFriendPhotos = useSettings((s) => s.setShowFriendPhotos);
  const setTownColor = useSettings((s) => s.setTownColor);
  const setReservationColor = useSettings((s) => s.setReservationColor);
  const markerIcon = useSettings((s) => s.markerIcon);
  const markerColor = useSettings((s) => s.markerColor);
  const setMarkerIcon = useSettings((s) => s.setMarkerIcon);
  const setMarkerColor = useSettings((s) => s.setMarkerColor);
  const ghostHours = useSettings((s) => s.ghostHours);
  const setGhostHours = useSettings((s) => s.setGhostHours);
  const ghostColor = useSettings((s) => s.ghostColor);
  const setGhostColor = useSettings((s) => s.setGhostColor);
  const keepGhost = useSettings((s) => s.keepGhost);
  const enhancePhotos = useSettings((s) => s.enhancePhotos);
  const setEnhancePhotos = useSettings((s) => s.setEnhancePhotos);
  const setKeepGhost = useSettings((s) => s.setKeepGhost);
  const pack = useOfflinePack();
  const [remindOn, setRemindOn] = useState(memoryReminders);
  const packPct = pack.total ? Math.min(100, Math.round((pack.done / pack.total) * 100)) : 0;
  const [name, setName] = useState(profile.name);
  const [photo, setPhoto] = useState(profile.photo);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncNote, setSyncNote] = useState<string | null>(null);
  const [trackNote, setTrackNote] = useState<string | null>(null);
  const [pendingIcon, setPendingIcon] = useState<string | null>(null);
  const [markerNote, setMarkerNote] = useState<string | null>(null);

  useEffect(() => {
    setName(profile.name);
    setPhoto(profile.photo);
  }, [profile.name, profile.photo]);

  async function save() {
    setBusy(true);
    setNote(null);
    try {
      const next = { name: name.trim(), photo, markerIcon: profile.markerIcon, markerColor: profile.markerColor };
      if (!next.name) throw new Error("Add a name");
      await vaultSaveProfile(next);
      onSaved(next);
      setNote(typeof navigator !== "undefined" && navigator.onLine ? "Saved" : "Saved on this device. It will sync when you're back online.");
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Couldn't save that.");
    } finally {
      setBusy(false);
    }
  }

  async function commitMarker(icon: string, color: string) {
    if (!isMarkerIcon(icon) || !isMarkerColor(color)) return;
    setMarkerIcon(icon);
    setMarkerColor(color);
    setPendingIcon(null);
    const next = { name: profile.name, photo: profile.photo, markerIcon: icon, markerColor: color };
    try {
      await vaultSaveMarker(icon, color);
      onSaved(next);
      setMarkerNote(
        typeof navigator !== "undefined" && navigator.onLine
          ? "Saved to your account"
          : "Saved on this device. It will sync when you're back online.",
      );
    } catch (err) {
      setMarkerNote(err instanceof Error ? err.message : "Couldn't save that marker.");
    }
  }

  return (
    <main className="safe-top safe-bottom mx-auto flex min-h-dvh w-full max-w-lg flex-col bg-bg px-4 text-ink">
      <button
        type="button"
        onClick={onBack}
        className="mt-3 flex h-11 items-center gap-1 text-sm text-muted"
      >
        <ChevronLeft className="size-4" aria-hidden="true" />
        {page === "menu" ? "Map" : "Settings"}
      </button>
      <p className="mt-2 text-xs tracking-widest text-faint uppercase">{nativeApp ? "Android app" : "Field atlas"}</p>
      <h1 className="font-serif text-4xl leading-none">
        {page === "account" ? "Account" : page === "tracking" ? "Tracking" : page === "map" ? "Map" : page === "photos" ? "Photos" : page === "atlas" ? "Atlas" : page === "chats" ? "Chats" : "Settings"}
      </h1>

      {page === "menu" ? (
        <nav className="mt-8 grid gap-2">
          {(
            [
              ["account", "Account", "Sync and profile"],
              ["tracking", "Tracking", "Travel tracking, notifications, ghost trail, your marker, and fast add"],
              ["map", "Map", "Markers, borders, and overlays"],
              ["photos", "Photos", "The camera, camera roll and the map"],
              ["chats", "Chats", "Names, bubbles, wallpapers, and quiet"],
              ["atlas", "Atlas", nativeApp ? "Offline maps and the tour" : "Offline maps, offline atlas, and the tour"],
            ] as const
          ).map(([id, label, detail]) => (
            <button
              key={id}
              type="button"
              onClick={() => onPage(id)}
              className="flex min-h-16 flex-col items-start justify-center rounded-lg border border-line px-3 py-3 text-left"
            >
              <span className="font-serif text-2xl leading-none">{label}</span>
              <span className="mt-1 text-sm text-muted">{detail}</span>
            </button>
          ))}
        </nav>
      ) : null}

      {page === "chats" ? (
        <>
          <ReactionRow />
          <ChatLooks meId={meId} />
        </>
      ) : null}

      {page === "account" ? (
      <>
      <AppVersion />
      <p className="mt-2 text-xs text-faint">
        Map data ©{" "}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" className="underline">
          OpenStreetMap contributors
        </a>
        , tiles by{" "}
        <a href="https://openfreemap.org" target="_blank" rel="noopener noreferrer" className="underline">
          OpenFreeMap
        </a>
        .
      </p>
      <section className="mt-8">
        <h2 className="font-serif text-2xl">Sync</h2>
        <p className="mt-1 text-sm text-muted">
          Upload your changes and refresh the atlas.
        </p>
        <button
          type="button"
          disabled={syncing || pack.running}
          onClick={() => {
            setSyncing(true);
            setSyncNote(null);
            void (async () => {
              try {
                await onSync();
              } catch (err) {
                setSyncNote(err instanceof Error ? err.message : "Couldn't sync the account.");
                return;
              } finally {
                setSyncing(false);
              }
              const problem = nativeApp ? null : await pack.refresh();
              setSyncNote(
                nativeApp
                  ? "Synced. Your account is up to date."
                  : problem
                    ? `Account synced. ${problem}`
                    : "Synced. Your account and the atlas are up to date.",
              );
            })();
          }}
          className="mt-3 flex h-12 w-full items-center justify-center rounded-lg border border-ink bg-elevated text-sm disabled:text-faint"
        >
          {syncing ? "Syncing your account…" : pack.running ? `Updating the atlas… ${packPct}%` : "Sync everything"}
        </button>
        {pack.running ? (
          <div className="mt-3">
            <div className="h-2 overflow-hidden rounded-full bg-elevated">
              <div className="h-full bg-accent" style={{ width: `${packPct}%` }} />
            </div>
            <p className="mt-1 text-xs text-faint">
              {pack.done.toLocaleString()} of {pack.total.toLocaleString()} lists
            </p>
          </div>
        ) : null}
        {syncNote ? <p className="mt-2 text-sm text-muted">{syncNote}</p> : null}
      </section>

      <section className="mt-8">
        <h2 className="font-serif text-2xl">Profile</h2>
        <div className="mt-4 flex items-center gap-3">
          {photo ? (
            <img src={photo} alt="" className="size-16 rounded-full object-cover" />
          ) : (
            <span className="grid size-16 place-items-center rounded-full bg-elevated font-serif text-2xl">
              {(name || "?").charAt(0).toUpperCase()}
            </span>
          )}
          <div className="min-w-0">
            <label className="flex h-11 cursor-pointer items-center rounded-lg border border-line px-3 text-sm">
              Choose photo
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (!file) return;
                  shrinkPhoto(file).then(setPhoto).catch((err: unknown) => {
                    setNote(err instanceof Error ? err.message : "Couldn't use that photo");
                  });
                }}
              />
            </label>
            {photo ? (
              <button type="button" onClick={() => setPhoto("")} className="mt-1 text-xs text-faint">
                Remove photo
              </button>
            ) : null}
          </div>
        </div>
        <label className="mt-4 block text-xs text-muted">
          Name
          <input
            value={name}
            onChange={(event) => setName(event.target.value.slice(0, 40))}
            className="mt-1 h-11 w-full rounded-lg border border-line bg-bg px-3 text-base text-ink outline-none"
          />
        </label>
        {email ? <p className="mt-2 text-xs text-faint">{email}</p> : null}
        <button
          type="button"
          disabled={busy}
          onClick={() => void save()}
          className="mt-3 flex h-11 w-full items-center justify-center rounded-lg border border-line text-sm disabled:text-faint"
        >
          {busy ? "Saving…" : "Save profile"}
        </button>
        {note ? <p className="mt-2 text-sm text-muted">{note}</p> : null}
        {authEnabled && !hasGateSessionMarker() ? (
          <button
            type="button"
            disabled={signingOut}
            onClick={() => {
              setSigningOut(true);
              // Trails are on the account; take this account's copy off the device first.
              // And stop the phone's own message check, so this account's messages don't keep notifying.
              void import("@/lib/message-watch")
                .then(({ stopMessageWatch }) => stopMessageWatch())
                .then(() => clearGhostLocal())
                .then(() => signOut())
                .catch(() => setSigningOut(false));
            }}
            className="mt-3 h-11 w-full rounded-lg border border-line text-sm text-muted disabled:text-faint"
          >
            {signingOut ? "Signing out…" : "Sign out"}
          </button>
        ) : null}
      </section>
      </>
      ) : null}

      {page === "tracking" ? (
      <>
      <section className="mt-8">
        <h2 className="font-serif text-2xl">Travel tracking</h2>
        <p className="mt-1 text-sm text-muted">
          {nativeApp
            ? "Adds the towns, counties, roads and sites you pass, even with the screen off."
            : "Adds the towns, counties, roads and sites you pass while the app is open. The phone app also tracks with the screen off."}
        </p>
        <button
          type="button"
          aria-pressed={trackTravel}
          onClick={() => {
            if (trackTravel) {
              setTrackNote(null);
              setTrackTravel(false);
              return;
            }
            if (!nativeApp) {
              setTrackTravel(true);
              return;
            }
            void requestTrackingPermission().then(async (result) => {
              if (result === "denied") {
                setTrackNote("Android didn't allow location. Allow it all the time for The American Atlas, then turn tracking on again.");
                const { BackgroundGeolocation } = await import("@capgo/background-geolocation");
                await BackgroundGeolocation.openSettings().catch(() => {});
                return;
              }
              if (result !== "always") {
                setTrackNote("To keep tracking with the screen off, choose Allow all the time.");
                const { BackgroundGeolocation } = await import("@capgo/background-geolocation");
                await BackgroundGeolocation.openSettings().catch(() => {});
              } else {
                setTrackNote(null);
              }
              setTrackTravel(true);
            });
          }}
          className={"mt-3 h-12 w-full rounded-lg border text-sm " + (trackTravel ? "border-ink bg-elevated" : "border-line")}
        >
          {trackTravel ? "Tracking on" : "Tracking off"}
        </button>
        <p className="mt-2 text-xs text-faint">This device only.</p>
        {trackNote ? <p className="mt-2 text-sm text-muted">{trackNote}</p> : null}
      </section>

      <DrivingSettings />

      <section className="mt-8">
        <h2 className="font-serif text-2xl">Ghost trail</h2>
        <p className="mt-1 text-sm text-muted">
          A fading path behind you while tracking.
        </p>
        <GhostHours hours={ghostHours} onChange={setGhostHours} />
        <GhostColors color={ghostColor} onChange={setGhostColor} />
        <SwitchRow
          label="Keep the live trail on your account"
          on={keepGhost}
          onToggle={() => {
            const next = !keepGhost;
            setKeepGhost(next);
            if (!next) void clearGhostCache().catch(() => {});
          }}
        />
        <p className="mt-2 text-sm text-muted">
          Keeps the last 24 hours with your account.
        </p>
      </section>

      <section className="mt-8">
        <h2 className="font-serif text-2xl">Your location</h2>
        <div className="mt-3 flex items-center gap-3">
          <YouMarkerFace icon={markerIcon} color={markerColor} size={64} />
          <p className="text-sm text-muted">
            Now: {markerLabel(markerIcon)}
          </p>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {MARKER_COLORS.map((color) => (
            <button
              key={color.id}
              type="button"
              aria-pressed={markerColor.toLowerCase() === color.id}
              onClick={() => {
                setMarkerColor(color.id);
                if (isMarkerIcon(markerIcon)) void commitMarker(markerIcon, color.id);
              }}
              className={
                "flex h-12 items-center justify-center gap-2 rounded-lg border text-sm " +
                (markerColor.toLowerCase() === color.id ? "border-ink bg-elevated" : "border-line")
              }
            >
              <span className="size-3 rounded-full" style={{ background: color.id }} />
              {color.label}
            </button>
          ))}
        </div>
        <div className="mt-3 h-72 overflow-y-auto rounded-lg border border-line p-2">
          <div className="grid grid-cols-3 gap-2">
            {MARKER_ICONS.map((icon) => (
              <button
                key={icon.id}
                type="button"
                aria-pressed={markerId(markerIcon) === icon.id}
                onClick={() => setPendingIcon(icon.id)}
                className={
                  "flex flex-col items-center rounded-lg border px-1 py-2 " +
                  (markerId(markerIcon) === icon.id ? "border-ink bg-elevated" : "border-line")
                }
              >
                <YouMarkerFace icon={icon.id} color={markerColor} size={48} />
                <span className="mt-1 text-xs text-muted">{icon.label}</span>
              </button>
            ))}
          </div>
        </div>
        {markerNote ? <p className="mt-2 text-sm text-muted">{markerNote}</p> : null}
      </section>

      <section className="mt-8">
        <h2 className="font-serif text-2xl">Fast add</h2>
        <p className="mt-1 text-sm text-muted">
          Tap a place on the map to add it instantly.
        </p>
        <SwitchRow label="Fast add" on={fastAdd} onToggle={() => setFastAdd(!fastAdd)} />
      </section>

      {nativeApp ? <NotificationsSection /> : null}

      {nativeApp ? (
        <section className="mt-8">
          <h2 className="font-serif text-2xl">On this day</h2>
          <p className="mt-1 text-sm text-muted">
            Places you visited on this date in past years.
          </p>
          <SwitchRow
            label="Reminders"
            on={remindOn}
            onToggle={() => {
              setMemoryReminders(!remindOn);
              setRemindOn(!remindOn);
            }}
          />
        </section>
      ) : null}
      </>
      ) : null}

      {page === "atlas" ? (
      <>
      <section className="mt-8">
        <h2 className="font-serif text-2xl">Your home</h2>
        <p className="mt-1 text-sm text-muted">Mark where you live. It stays private: friends never see it.</p>
        <HomeCard onPickOnMap={onPickHome} className="mt-3" />
      </section>

      {nativeApp ? null : (
      <section className="mt-8">
        <h2 className="font-serif text-2xl">Offline atlas</h2>
        <p className="mt-1 text-sm text-muted">
          Keep every place on this phone for use without signal.
        </p>
        <button
          type="button"
          aria-pressed={pack.ready || pack.running}
          onClick={() => void (pack.ready || pack.running ? pack.clear() : pack.start())}
          className={"mt-3 h-12 w-full rounded-lg border text-sm " + (pack.ready || pack.running ? "border-ink bg-elevated" : "border-line")}
        >
          {pack.running ? `Saving the atlas… ${packPct}%` : pack.ready ? "Offline atlas on" : "Offline atlas off"}
        </button>
        {pack.running || (pack.done > 0 && !pack.ready) ? (
          <div className="mt-3">
            <div className="h-2 overflow-hidden rounded-full bg-elevated">
              <div className="h-full bg-accent" style={{ width: `${packPct}%` }} />
            </div>
            <p className="mt-1 text-xs text-faint">
              {pack.done.toLocaleString()} of {pack.total.toLocaleString()} lists
            </p>
          </div>
        ) : null}
        {pack.error ? <p className="mt-2 text-sm text-accent">{pack.error}</p> : null}
      </section>
      )}

      <OfflineMapsSection />

      <section className="mt-8">
        <h2 className="font-serif text-2xl">Tour</h2>
        <button type="button" onClick={onTour} className="mt-3 h-12 w-full rounded-lg border border-line text-sm">
          Replay the tour
        </button>
      </section>
      </>
      ) : null}

      {page === "photos" ? (
        <>
        <section className="mt-8">
          <h2 className="font-serif text-2xl">Camera</h2>
          <p className="mt-1 text-sm text-muted">Pictures you take in the app, for chats.</p>
          <SwitchRow
            label="Make pictures look their best"
            hint="Brighter, richer colours and sharper detail. Off: just as the camera took it."
            on={enhancePhotos}
            onToggle={() => setEnhancePhotos(!enhancePhotos)}
          />
        </section>
        <section className="mt-8">
          <h2 className="font-serif text-2xl">Camera roll</h2>
          <p className="mt-1 text-sm text-muted">
            Only the photos you pick are checked.
          </p>
          <div className="mt-3">
            <PhotoFinder marks={marks} trip={trip} onSaved={onPhotosSaved} onRemoved={onPhotoRemoved} />
          </div>
          <p className="mt-6 text-sm text-muted">Photo pins on the map</p>
          <SwitchRow label="Your photos" on={showPhotos} onToggle={() => setShowPhotos(!showPhotos)} tight />
          <SwitchRow label="Friends' photos" on={showFriendPhotos} onToggle={() => setShowFriendPhotos(!showFriendPhotos)} tight />
        </section>
        </>
      ) : null}

      {page === "map" ? (
      <>
      <section className="mt-8">
        <h2 className="font-serif text-2xl">Map markers</h2>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            aria-pressed={icons}
            onClick={() => setIcons(true)}
            className={"h-12 rounded-lg border text-sm " + (icons ? "border-ink bg-elevated" : "border-line")}
          >
            Icons
          </button>
          <button
            type="button"
            aria-pressed={!icons}
            onClick={() => setIcons(false)}
            className={"h-12 rounded-lg border text-sm " + (!icons ? "border-ink bg-elevated" : "border-line")}
          >
            Dots
          </button>
        </div>
      </section>

      <section className="mt-8">
        <h2 className="font-serif text-2xl">States you've been to</h2>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {BORDER_COLORS.map((color) => (
            <button
              key={color.id}
              type="button"
              aria-pressed={stateBorder.toLowerCase() === color.id}
              onClick={() => setStateBorder(color.id)}
              className={
                "flex h-12 items-center justify-center gap-2 rounded-lg border text-sm " +
                (stateBorder.toLowerCase() === color.id ? "border-ink bg-elevated" : "border-line")
              }
            >
              <span className="size-3 rounded-full" style={{ background: color.id }} />
              {color.label}
            </button>
          ))}
        </div>
      </section>

      <section className="mt-8">
        <h2 className="font-serif text-2xl">Counties you've been to</h2>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {BORDER_COLORS.map((color) => (
            <button
              key={color.id}
              type="button"
              aria-pressed={countyColor.toLowerCase() === color.id}
              onClick={() => setCountyColor(color.id)}
              className={
                "flex h-12 items-center justify-center gap-2 rounded-lg border text-sm " +
                (countyColor.toLowerCase() === color.id ? "border-ink bg-elevated" : "border-line")
              }
            >
              <span className="size-3 rounded-full" style={{ background: color.id }} />
              {color.label}
            </button>
          ))}
        </div>
      </section>

      <section className="mt-8">
        <h2 className="font-serif text-2xl">Parks</h2>
        <SwitchRow label="Show parks" on={showParks} onToggle={() => setShowParks(!showParks)} />
      </section>

      <section className="mt-8">
        <h2 className="font-serif text-2xl">Cryptid bestiary</h2>
        <SwitchRow label="Shade states by creatures caught" on={showBestiary} onToggle={() => setShowBestiary(!showBestiary)} />
        <p className="mt-1 text-xs text-muted">Each state's own creatures (its regional legends and its legendary): the more you've caught, the deeper the green.</p>
      </section>

      <section className="mt-8">
        <h2 className="font-serif text-2xl">Cities and towns</h2>
        <SwitchRow label="Show cities and towns" on={showTowns} onToggle={() => setShowTowns(!showTowns)} />
        <div className="mt-3 grid grid-cols-3 gap-2">
          {BORDER_COLORS.map((color) => (
            <button
              key={color.id}
              type="button"
              aria-pressed={townColor.toLowerCase() === color.id}
              onClick={() => setTownColor(color.id)}
              className={
                "flex h-12 items-center justify-center gap-2 rounded-lg border text-sm " +
                (townColor.toLowerCase() === color.id ? "border-ink bg-elevated" : "border-line")
              }
            >
              <span className="size-3 rounded-full" style={{ background: color.id }} />
              {color.label}
            </button>
          ))}
        </div>
      </section>

      <section className="mt-8">
        <h2 className="font-serif text-2xl">Moving between states</h2>
        <p className="mt-1 text-sm text-muted">
          Moving the map into another state switches to it.
        </p>
        <SwitchRow label="Follow the map" on={followState} onToggle={() => setFollowState(!followState)} />
      </section>

      <section className="mt-8">
        <h2 className="font-serif text-2xl">Reservations</h2>
        <p className="mt-1 text-sm text-muted">
          Tap one to add it. Driving through adds it too.
        </p>
        <SwitchRow label="Show reservations" on={showReservations} onToggle={() => setShowReservations(!showReservations)} />
        <div className="mt-3 grid grid-cols-3 gap-2">
          {BORDER_COLORS.map((color) => (
            <button
              key={color.id}
              type="button"
              aria-pressed={reservationColor.toLowerCase() === color.id}
              onClick={() => setReservationColor(color.id)}
              className={
                "flex h-12 items-center justify-center gap-2 rounded-lg border text-sm " +
                (reservationColor.toLowerCase() === color.id ? "border-ink bg-elevated" : "border-line")
              }
            >
              <span className="size-3 rounded-full" style={{ background: color.id }} />
              {color.label}
            </button>
          ))}
        </div>
      </section>
      </>
      ) : null}
      {pendingIcon ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="marker-confirm-title"
        >
          <div className="w-full max-w-xs rounded-xl border border-line bg-bg p-5 text-center">
            <div className="flex justify-center">
              <YouMarkerFace icon={pendingIcon} color={markerColor} size={112} />
            </div>
            <h2 id="marker-confirm-title" className="mt-3 font-serif text-3xl">
              Use this marker?
            </h2>
            <p className="mt-1 text-sm text-muted">{markerLabel(pendingIcon)}</p>
            <button
              type="button"
              onClick={() => void commitMarker(pendingIcon, markerColor)}
              className="mt-4 h-12 w-full rounded-lg border border-ink bg-elevated text-sm"
            >
              Yes, that's the one
            </button>
            <button
              type="button"
              onClick={() => setPendingIcon(null)}
              className="mt-2 h-12 w-full rounded-lg border border-line text-sm"
            >
              Pick a different one
            </button>
          </div>
        </div>
      ) : null}
    </main>
  );
}

function shrinkPhoto(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Couldn't read that photo"));
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, 480 / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const g = canvas.getContext("2d");
        if (!g) {
          reject(new Error("Couldn't read that photo"));
          return;
        }
        g.drawImage(img, 0, 0, canvas.width, canvas.height);
        const url = canvas.toDataURL("image/jpeg", 0.72);
        if (url.length > 140000) reject(new Error("Use a smaller photo"));
        else resolve(url);
      };
      img.onerror = () => reject(new Error("Couldn't read that photo"));
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

/** Save a state's base map on the device for driving without a signal. */
function OfflineMapsSection() {
  const maps = useOfflineMaps();
  const { mapsAhead, set: setDrive } = useDrive();
  const [states, setStates] = useState<StateInfo[]>([]);
  const [pick, setPick] = useState("");
  useEffect(() => {
    void maps.load();
    void loadMeta()
      .then((meta) => setStates([...meta.states].sort((a, b) => a.name.localeCompare(b.name))))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const name = (abbr: string) => states.find((s) => s.abbr === abbr)?.name ?? abbr;
  const saving = maps.saving;
  const pct = saving && saving.total ? Math.round((saving.done / saving.total) * 100) : 0;
  return (
    <section className="mt-8">
      <h2 className="font-serif text-2xl">Offline maps</h2>
      <p className="mt-1 text-sm text-muted">
        Maps that work with no signal. Use Wi-Fi (20–150 MB a state).
      </p>
      <div className="mt-3 rounded-card border border-line bg-surface/60 p-3">
        <p className="text-sm">Save maps ahead</p>
        <div className="mt-2 grid grid-cols-3 gap-1 rounded-xl bg-bg/60 p-1" role="radiogroup" aria-label="Save maps ahead">
          {(
            [
              ["off", "Off"],
              ["wifi", "On Wi-Fi"],
              ["any", "Always"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={mapsAhead === id}
              onClick={() => setDrive({ mapsAhead: id })}
              className={"h-10 rounded-lg text-sm transition-colors " + (mapsAhead === id ? "bg-elevated text-ink shadow-sm" : "text-faint active:bg-elevated/50")}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="mt-1.5 text-xs text-faint">
          {mapsAhead === "off"
            ? "Only the states you save below."
            : `The state you're in and the ones close by or ahead${mapsAhead === "any" ? ", on mobile data too" : ""}. Up to 6, oldest go first.`}
        </p>
      </div>
      <div className="mt-3 flex gap-2">
        <select
          value={pick}
          onChange={(event) => setPick(event.target.value)}
          aria-label="State to save"
          className="h-12 min-w-0 flex-1 rounded-lg border border-line bg-bg px-3 text-base text-ink"
        >
          <option value="">Pick a state</option>
          {states.map((s) => (
            <option key={s.abbr} value={s.abbr}>
              {s.name}
              {maps.regions.some((r) => r.abbr === s.abbr) ? " (saved)" : ""}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={!pick || !!saving}
          onClick={() => {
            const state = states.find((s) => s.abbr === pick);
            if (state) void maps.save(state);
          }}
          className="h-12 shrink-0 rounded-lg border border-ink bg-elevated px-4 text-sm disabled:border-line disabled:text-faint"
        >
          Save map
        </button>
      </div>
      {saving ? (
        <div className="mt-3">
          <div className="h-2 overflow-hidden rounded-full bg-elevated">
            <div className="h-full bg-accent" style={{ width: `${pct}%` }} />
          </div>
          <div className="mt-1 flex items-center justify-between text-xs text-faint">
            <span>
              Saving {name(saving.abbr)}… {saving.done.toLocaleString()} of {saving.total.toLocaleString()}
            </span>
            <button type="button" onClick={maps.cancel} className="h-9 px-2 text-sm text-muted">
              Stop
            </button>
          </div>
        </div>
      ) : null}
      {maps.error ? <p className="mt-2 text-sm text-accent">{maps.error}</p> : null}
      {maps.regions.length ? (
        <ul className="mt-3 grid gap-2">
          {maps.regions.map((region) => (
            <li key={region.abbr} className="flex items-center gap-2 rounded-lg border border-line px-3 py-2">
              <span className="min-w-0 flex-1">
                <span className="block text-sm">{name(region.abbr)}</span>
                <span className="block text-xs text-faint">
                  {formatBytes(region.bytes)} · {region.auto ? "saved ahead" : "saved"} {new Date(region.savedAt).toLocaleDateString()}
                </span>
              </span>
              <button type="button" onClick={() => void maps.remove(region.abbr)} className="h-10 px-2 text-sm text-faint">
                Delete
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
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

function NotificationsSection() {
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
    <section className="mt-8">
      <h2 className="font-serif text-2xl">Notifications</h2>
      <p className="mt-1 text-sm text-muted">
        Messages, thumbs-up, places added, friends going live, and On this day.
      </p>
      {status === null ? <p className="mt-3 text-sm text-faint">Checking…</p> : null}
      {status && !status.enabled ? (
        <div className="mt-3 rounded-lg border border-accent px-3 py-3">
          <p className="text-sm">Notifications are off for this app, so only the tracking notice shows.</p>
          <button type="button" onClick={() => void turnOn()} className="mt-2 h-11 w-full rounded-lg border border-ink bg-elevated text-sm">
            Turn on notifications
          </button>
        </div>
      ) : null}
      {status?.enabled && status.channelsOff.length ? (
        <div className="mt-3 rounded-lg border border-line px-3 py-3">
          <p className="text-sm">Switched off in Android: {status.channelsOff.join(", ")}.</p>
          <button type="button" onClick={() => void openNotificationSettings()} className="mt-2 h-11 w-full rounded-lg border border-line text-sm">
            Open notification settings
          </button>
        </div>
      ) : null}
      {status?.enabled && !status.channelsOff.length ? <p className="mt-3 text-sm text-muted">Notifications are on.</p> : null}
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

/** Pick a chat, then its bubble color and wallpaper. Both stay on this phone unless the wallpaper is shared. */
/** A few to pick from; any emoji can be typed or pasted too. */
const REACTION_IDEAS = ["😂", "🔥", "😮", "🎉", "👀", "🙏", "💯", "🤠", "😍", "🤔", "👏", "🫡", "🦬", "🌵", "⛰️", "🗺️", "🍔", "⛽"];

/** Your reaction row in chats: add any emoji, tap one to take it out. Kept on your account. */
function ReactionRow() {
  const row = useSettings((state) => state.reactions);
  const setReactions = useSettings((state) => state.setReactions);
  const [typed, setTyped] = useState("");
  const [why, setWhy] = useState<string | null>(null);
  const has = (emoji: string) => row.some((item) => markOf(item) === markOf(emoji));
  const full = row.length >= MAX_REACTIONS;
  const add = (emoji: string) => {
    const t = emoji.trim();
    if (!t) return;
    if (!isEmoji(t)) {
      setWhy("That's not a single emoji.");
      return;
    }
    if (has(t)) {
      setWhy("Already in your row.");
      return;
    }
    if (full) {
      setWhy(`Up to ${MAX_REACTIONS}. Take one out first.`);
      return;
    }
    setWhy(null);
    setTyped("");
    setReactions([...row, t]);
  };
  const isDefault = row.length === DEFAULT_REACTIONS.length && row.every((item, i) => item === DEFAULT_REACTIONS[i]);
  return (
    <section className="mt-8">
      <h2 className="font-serif text-2xl">Reactions</h2>
      <p className="mt-1 text-sm text-muted">The emoji you get when you hold a message. Tap one to take it out. Friends see whatever you react with.</p>
      <ul className="mt-3 flex flex-wrap gap-2" aria-label="Your reactions">
        {row.map((emoji) => (
          <li key={emoji}>
            <button
              type="button"
              aria-label={`Take out ${emoji}`}
              disabled={row.length <= 1}
              onClick={() => setReactions(row.filter((item) => item !== emoji))}
              className="relative grid size-12 place-items-center rounded-full border border-line bg-surface text-2xl disabled:opacity-60"
            >
              {emoji}
              {row.length > 1 ? <span className="absolute -top-1 -right-1 grid size-5 place-items-center rounded-full bg-elevated text-[11px] text-muted">×</span> : null}
            </button>
          </li>
        ))}
      </ul>
      <form
        className="mt-4 flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          add(typed);
        }}
      >
        <input
          value={typed}
          onChange={(event) => {
            setWhy(null);
            setTyped(event.target.value.slice(0, 16));
          }}
          placeholder="Type or paste an emoji"
          aria-label="Add an emoji"
          enterKeyHint="done"
          disabled={full}
          className="h-11 min-w-0 flex-1 rounded-full border border-line bg-bg px-4 text-lg outline-none placeholder:text-base placeholder:text-faint focus:border-muted/60"
        />
        <button type="submit" disabled={full || !typed.trim()} className="h-11 shrink-0 rounded-full bg-ink px-5 text-[15px] font-semibold text-bg disabled:opacity-50">
          Add
        </button>
      </form>
      {why ? <p className="mt-2 text-sm text-accent">{why}</p> : null}
      <p className="mt-4 text-xs font-semibold tracking-wide text-muted uppercase">Ideas</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {REACTION_IDEAS.filter((emoji) => !has(emoji)).map((emoji) => (
          <button key={emoji} type="button" aria-label={`Add ${emoji}`} disabled={full} onClick={() => add(emoji)} className="grid size-10 place-items-center rounded-full bg-elevated text-xl disabled:opacity-40">
            {emoji}
          </button>
        ))}
      </div>
      <p className="mt-3 text-xs text-faint">
        {row.length} of {MAX_REACTIONS}
        {isDefault ? null : (
          <>
            {" · "}
            <button type="button" onClick={() => setReactions(DEFAULT_REACTIONS)} className="underline">
              Back to the usual seven
            </button>
          </>
        )}
      </p>
    </section>
  );
}

function ChatLooks({ meId }: { meId: string }) {
  const [friends, setFriends] = useState<FriendRow[] | null>(null);
  const [groups, setGroups] = useState<ChatGroup[] | null>(null);
  const [picked, setPicked] = useState<{ thread: Thread; name: string } | null>(null);
  const [look, setLook] = useState<ChatLook | null>(null);
  useBackClose(() => setPicked(null), Boolean(picked));

  useEffect(() => {
    if (!meId) return;
    let dead = false;
    void cachedFriends<FriendRow>(meId).then((saved) => {
      if (!dead && saved?.length) setFriends((cur) => cur ?? saved);
    });
    void cachedGroups<ChatGroup>(meId).then((saved) => {
      if (!dead && saved?.length) setGroups((cur) => cur ?? saved);
    });
    listFriends()
      .then((rows) => {
        if (!dead) setFriends(rows);
      })
      .catch(() => {
        if (!dead) setFriends((cur) => cur ?? []);
      });
    listGroups()
      .then((rows) => {
        if (!dead) setGroups(rows);
      })
      .catch(() => {
        if (!dead) setGroups((cur) => cur ?? []);
      });
    return () => {
      dead = true;
    };
  }, [meId]);

  if (!meId) return <p className="mt-6 text-sm text-muted">Sign in to change a chat.</p>;

  if (picked && look) {
    return (
      <ChatLookScreen
        meId={meId}
        thread={picked.thread}
        name={picked.name}
        look={look}
        onChange={setLook}
        onClose={() => setPicked(null)}
      />
    );
  }

  const ready = friends !== null || groups !== null;
  return (
    <div className="mt-6">
      <p className="text-sm text-muted">Pick a chat.</p>
      {!ready ? <p className="mt-4 text-sm text-muted">Loading…</p> : null}
      <ul className="mt-3 grid gap-2">
        {(groups ?? []).map((group) => (
          <li key={group.id}>
            <button
              type="button"
              onClick={() => {
                const thread: Thread = { kind: "group", id: group.id };
                setLook(readLook(meId, thread));
                setPicked({ thread, name: group.name });
              }}
              className="flex h-14 w-full items-center gap-3 rounded-lg border border-line px-3 text-left active:bg-elevated"
            >
              <MessageCircle className="size-[18px] shrink-0 text-muted" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">{group.name}</span>
              <span className="text-xs text-faint">trip chat</span>
              <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden="true" />
            </button>
          </li>
        ))}
        {(friends ?? []).map((friend) => (
          <li key={friend.id}>
            <button
              type="button"
              onClick={() => {
                const thread: Thread = { kind: "friend", id: friend.id };
                setLook(readLook(meId, thread));
                setPicked({ thread, name: friend.name });
              }}
              className="flex h-14 w-full items-center gap-3 rounded-lg border border-line px-3 text-left active:bg-elevated"
            >
              <MessageCircle className="size-[18px] shrink-0 text-muted" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">{friend.name}</span>
              <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      {ready && !friends?.length && !groups?.length ? <p className="mt-4 text-sm text-muted">Add a friend first, from the Friends tab.</p> : null}
    </div>
  );
}

/** Settings › Tracking › Driving: spoken announcements, Drive mode on by itself, heading-up map. */
/**
 * An on/off setting: its name, and a switch (ink when on). `bare`: no box of
 * its own (it sits in a card with others). `tight`: a smaller gap above.
 */
function SwitchRow({ label, hint, on, onToggle, bare = false, tight = false }: { label: string; hint?: string; on: boolean; onToggle: () => void; bare?: boolean; tight?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={onToggle}
      className={"flex min-h-12 w-full items-center gap-3 text-left " + (bare ? "py-1" : (tight ? "mt-2" : "mt-3") + " rounded-lg border border-line px-3 py-1.5")}
    >
      <span className="min-w-0 flex-1">
        <span className="block text-sm">{label}</span>
        {hint ? <span className="block text-xs text-faint">{hint}</span> : null}
      </span>
      <span className={"flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors " + (on ? "bg-ink" : "bg-line")}>
        <span className={"size-6 rounded-full shadow-sm transition-transform " + (on ? "translate-x-5 bg-bg" : "translate-x-0 bg-muted")} />
      </span>
    </button>
  );
}

function DrivingSettings() {
  const { voice, autoDrive, headingUp, set } = useDrive();
  const switchRow = (label: string, hint: string, on: boolean, toggle: () => void) => <SwitchRow label={label} hint={hint} on={on} onToggle={toggle} bare />;
  return (
    <section className="mt-8">
      <h2 className="font-serif text-2xl">Driving</h2>
      <div className="mt-3 rounded-card border border-line bg-surface/60 p-3">
        <p className="text-sm">Spoken announcements</p>
        <div className="mt-2 grid grid-cols-3 gap-1 rounded-xl bg-bg/60 p-1" role="radiogroup" aria-label="Spoken announcements">
          {(
            [
              ["off", "Off"],
              ["highlights", "Highlights"],
              ["all", "Everything"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={voice === id}
              onClick={() => set({ voice: id })}
              className={"h-10 rounded-lg text-sm transition-colors " + (voice === id ? "bg-elevated text-ink shadow-sm" : "text-faint active:bg-elevated/50")}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="mt-1.5 text-xs text-faint">
          {voice === "all" ? "New states, counties and places, and what's coming up." : voice === "highlights" ? "New states and counties." : "Quiet."}
        </p>
        {voice !== "off" ? (
          <button type="button" onClick={() => speak("Entering Morton County, Kansas. New county, 20 points.")} className="mt-2 h-10 rounded-lg border border-line px-3 text-sm">
            Test the voice
          </button>
        ) : null}
        <div className="my-3 border-t border-line" />
        {switchRow("Drive mode turns on by itself", "When you're driving with the app open. Off again once you've parked.", autoDrive, () => set({ autoDrive: !autoDrive }))}
        <div className="my-2 border-t border-line" />
        {switchRow("Map faces the way you're going", "In Drive mode. Zooms out at highway speed.", headingUp, () => set({ headingUp: !headingUp }))}
      </div>
    </section>
  );
}
