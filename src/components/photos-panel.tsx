import { createPortal } from "react-dom";
import { ArrowDownUp, Search } from "lucide-react";
import { ScreenHeader } from "@/components/screen-header";
import { getFile } from "@/lib/file-get";
import { useEffect, useMemo, useRef, useState } from "react";
import { matchPlace, readPhotoFile, tripFor, type RecordingTrip } from "@/lib/photo-file";
import { loadParkShapes, matchPark, choosePhotoPlace } from "@/lib/park-photo";
import { deletePhoto, loadPhoto, savePhoto, setPhotoAudience, type PhotoAudience, type PhotoInfo } from "@/lib/photos";
import { listFriends } from "@/lib/friends";
import { canScanLibrary, forgetAdded, HOME_RADII, homeSkip, lastScanAt, loadLibraryPhoto, nearHome, rememberAdded, scanAllowed, scanLibrary, setHomeSkip, skipSuggested } from "@/lib/photo-scan";
import { useHome } from "@/lib/home-store";
import { nativeApp } from "@/lib/native";
import { deleteLocalPhoto, listLocalPhotos, photoImage, markUploaded, saveLocalPhoto, setLocalShared, type LocalPhoto } from "@/lib/photo-local";
import { pushBack, useBackClose } from "@/lib/sheet-back";
import { GooglePhotosButton } from "@/components/google-photos-button";
import { spotAt, type TrailPoint } from "@/lib/photo-trail";
import { useGhost } from "@/lib/ghost-trail";

/** Your trails on this phone (the live one and saved ones), for placing photos by when they were taken. */
function ghostTrails(): TrailPoint[][] {
  const { live, saved } = useGhost.getState();
  return [live, ...saved.map((trail) => trail.points)];
}

/** A phone photo as a JPEG data URL under `limit` characters, trying lower quality if needed. */
async function phonePhoto(uri: string, edge: number, limit: number) {
  for (const quality of [78, 64, 50]) {
    const url = await loadLibraryPhoto(uri, edge, quality);
    if (url.length <= limit) return url;
  }
  throw new Error("That photo is too large to add.");
}

type Place = { id: string; name: string; lat: number | null; lon: number | null; category: string; state?: string };

/** Newest first by when the photo was taken; photos with no date go last. */
function byTaken(a: { takenAt?: number | null }, b: { takenAt?: number | null }) {
  return (b.takenAt ?? -Infinity) - (a.takenAt ?? -Infinity) || 0;
}

function placeLabel(place: Place) {
  return place.state ? `${place.name}, ${place.state}` : place.name;
}

function matchesPlace(place: Place, query: string) {
  const name = place.name.toLowerCase();
  if (name.includes(query)) return true;
  const parts = query.split(/\s+/).filter(Boolean);
  const state = (place.state ?? "").toLowerCase();
  const last = parts[parts.length - 1] ?? "";
  if (parts.length < 2 || !state || state !== last) return false;
  return name.includes(parts.slice(0, -1).join(" "));
}

function PlacePick({
  place,
  empty,
  marks,
  onPick,
  label,
  className,
}: {
  place: Place | null;
  empty: string;
  marks: Place[];
  onPick: (place: Place) => void;
  /** Button text instead of the place name. */
  label?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  useEffect(() => {
    if (!open) return;
    return pushBack(() => {
      setOpen(false);
      return true;
    });
  }, [open]);
  const choices = useMemo(() => [...marks].sort((a, b) => placeLabel(a).localeCompare(placeLabel(b))), [marks]);
  const q = query.trim().toLowerCase();
  const hits = q.length < 2 ? [] : choices.filter((mark) => matchesPlace(mark, q)).slice(0, 30);

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => {
          setQuery("");
          setOpen(true);
        }}
        className={className ?? "block h-9 w-full max-w-full min-w-0 truncate rounded-md border border-line bg-bg px-2 text-left text-sm text-ink"}
      >
        {label ?? (place ? placeLabel(place) : empty)}
      </button>
      {open ? createPortal(
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 px-3 pt-[max(1rem,env(safe-area-inset-top))] pb-6"
          onClick={() => setOpen(false)}
        >
          <div
            role="dialog"
            aria-label="Pick a place"
            className="max-h-full w-full max-w-sm overflow-y-auto rounded-card border border-line bg-surface p-3"
            onClick={(event) => event.stopPropagation()}
          >
            <p className="text-xs tracking-widest text-faint uppercase">Place</p>
            <input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search places you've added"
              className="mt-2 h-11 w-full rounded-lg border border-line bg-bg px-3 text-sm text-ink outline-none"
            />
            {q.length < 2 ? <p className="mt-3 text-sm text-muted">Type at least two letters.</p> : null}
            {q.length >= 2 && hits.length === 0 ? <p className="mt-3 text-sm text-muted">No place named that.</p> : null}
            {hits.length ? (
              <ul className="mt-2 max-h-64 overflow-y-auto">
                {hits.map((mark) => (
                  <li key={mark.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onPick(mark);
                        setOpen(false);
                      }}
                      className="flex h-11 w-full items-center text-left text-sm"
                    >
                      <span className="min-w-0 flex-1 truncate">{placeLabel(mark)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            <button type="button" onClick={() => setOpen(false)} className="mt-2 h-11 w-full rounded-lg border border-line text-sm">
              Close
            </button>
          </div>
        </div>,
        document.body,
      ) : null}
    </>
  );
}

type Candidate = {
  key: string;
  thumb: string;
  /** Empty for a camera-roll photo until it's added; read from `uri` then. */
  image: string;
  uri?: string;
  lat: number | null;
  lon: number | null;
  takenAt: number | null;
  place: Place | null;
  /** Matched from the photo's location, not picked by hand. */
  matched: boolean;
  /** The place isn't on the atlas yet; adding the photo adds it too. */
  isNew?: boolean;
  /** The saved photo's id once added, so it can be taken back out. */
  savedId?: string;
  added: boolean;
};

const PAGE = 36;

/** One photo in the review grid. Its thumbnail loads when it scrolls into view. */
function ReviewTile({
  row,
  busy,
  marks,
  selected,
  selecting,
  onThumb,
  onToggle,
  onPick,
  onHold,
  onSelect,
}: {
  row: Candidate;
  busy: boolean;
  marks: Place[];
  selected: boolean;
  selecting: boolean;
  onThumb: (row: Candidate, thumb: string) => void;
  onToggle: (row: Candidate) => void;
  onPick: (row: Candidate, place: Place) => void;
  onHold: (row: Candidate) => void;
  onSelect: (row: Candidate) => void;
}) {
  const ref = useRef<HTMLLIElement>(null);
  const hold = useRef<number | null>(null);
  const held = useRef(false);
  useEffect(() => {
    if (row.thumb || !row.uri || !ref.current) return;
    const uri = row.uri;
    const watch = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        watch.disconnect();
        void phonePhoto(uri, 280, 80000)
          .then((thumb) => onThumb(row, thumb))
          .catch(() => undefined);
      },
      { rootMargin: "300px" },
    );
    watch.observe(ref.current);
    return () => watch.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [row.key, row.thumb]);

  return (
    <li ref={ref} className="min-w-0">
      <button
        type="button"
        aria-pressed={selecting ? selected : row.added}
        aria-label={selecting ? (selected ? "Selected" : "Select this photo") : row.added ? "Added. Tap to take it back out" : row.place ? "Add this photo" : "Pick a place first"}
        disabled={!selecting && (busy || !row.place)}
        onPointerDown={() => {
          held.current = false;
          hold.current = window.setTimeout(() => {
            held.current = true;
            onHold(row);
          }, 420);
        }}
        onPointerUp={() => {
          if (hold.current) window.clearTimeout(hold.current);
          hold.current = null;
        }}
        onPointerCancel={() => {
          if (hold.current) window.clearTimeout(hold.current);
          hold.current = null;
        }}
        onClick={() => {
          if (held.current) {
            held.current = false;
            return;
          }
          if (selecting) onSelect(row);
          else onToggle(row);
        }}
        className={
          "relative block aspect-square w-full overflow-hidden rounded-md border-2 bg-elevated disabled:opacity-60 " +
          (selected ? "border-accent" : row.added ? "border-accent" : "border-transparent")
        }
      >
        {row.thumb ? <img src={row.thumb} alt="" className="size-full object-cover" /> : null}
        {selected ? <span className="absolute top-1 right-1 grid size-6 place-items-center rounded-full bg-accent text-xs text-bg">✓</span> : null}
        <span
          className={
            "absolute right-1 bottom-1 rounded-full px-2 py-0.5 text-[11px] " +
            (row.added ? "bg-accent text-bg" : "bg-black/60 text-white")
          }
        >
          {row.added ? "Added ✓" : "Add"}
        </span>
      </button>
      <span className="mt-0.5 flex min-w-0 items-center justify-between gap-1">
        <span className="truncate text-[11px] text-faint">
          {row.takenAt ? new Date(row.takenAt).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "No date"}
        </span>
        {!row.added ? (
          <PlacePick
            place={row.place}
            empty=""
            label="Move"
            marks={marks}
            onPick={(place) => onPick(row, place)}
            className="shrink-0 px-1 text-[11px] text-muted underline"
          />
        ) : null}
      </span>
    </li>
  );
}

/**
 * The photos a scan found, on their own screen: grouped by place, a grid of
 * thumbnails, more loading as you scroll. Tap a photo to add it, tap again to
 * take it back out.
 */
function PhotoReview({
  rows,
  marks,
  busy,
  note,
  onClose,
  onPick,
  onThumb,
  onToggle,
  onAddMany,
  onSkip,
}: {
  rows: Candidate[];
  marks: Place[];
  busy: boolean;
  note: string | null;
  onClose: () => void;
  onPick: (row: Candidate, place: Place) => void;
  onThumb: (row: Candidate, thumb: string) => void;
  onToggle: (row: Candidate) => void;
  onAddMany: (rows: Candidate[]) => void;
  onSkip: (rows: Candidate[]) => void;
}) {
  const [limit, setLimit] = useState(PAGE);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const body = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);

  useBackClose(onClose);

  useEffect(() => {
    if (!end.current || limit >= rows.length) return;
    const watch = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setLimit((n) => n + PAGE);
      },
      { root: body.current, rootMargin: "400px" },
    );
    watch.observe(end.current);
    return () => watch.disconnect();
  }, [limit, rows.length]);

  // Group by place: newest photos first, so places come in the order you were last at them.
  const groups: { key: string; place: Place | null; isNew: boolean; rows: Candidate[] }[] = [];
  const byKey = new Map<string, (typeof groups)[number]>();
  for (const row of [...rows].sort(byTaken)) {
    const key = row.place?.id ?? "none";
    let group = byKey.get(key);
    if (!group) {
      group = { key, place: row.place, isNew: Boolean(row.isNew), rows: [] };
      byKey.set(key, group);
      groups.push(group);
    }
    group.rows.push(row);
  }
  let budget = limit;
  const added = rows.filter((row) => row.added).length;
  const remaining = rows.filter((row) => row.place && !row.added);
  const chosen = rows.filter((row) => picked.has(row.key));
  const selecting = picked.size > 0;
  const togglePick = (row: Candidate) =>
    setPicked((cur) => {
      const next = new Set(cur);
      if (next.has(row.key)) next.delete(row.key);
      else next.add(row.key);
      return next;
    });

  return createPortal(
    <div role="dialog" aria-label="Review photos" className="fixed inset-0 z-50 flex flex-col bg-bg screen-top">
      <ScreenHeader title={selecting ? `${picked.size} selected` : "Review photos"} subtitle={`${added} of ${rows.length} added`} onBack={onClose} backLabel="Back to photos" />
      {note ? <p className="shrink-0 px-4 pt-2 text-xs text-muted">{note}</p> : null}
      <div ref={body} className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-3 pb-4">
        {groups.map((group) => {
          // Counts and "Add N" cover the whole group; only the first `limit` photos overall are drawn.
          const open = group.rows.filter((row) => row.place && !row.added);
          const drawn = group.rows.slice(0, Math.max(0, budget));
          budget -= drawn.length;
          if (!drawn.length) return null;
          return (
            <section key={group.key} className="mt-4 min-w-0">
              <div className="flex min-w-0 items-center gap-2">
                <div className="min-w-0 flex-1">
                  {group.isNew ? <p className="text-[11px] tracking-widest text-accent uppercase">New place</p> : null}
                  <p className="truncate text-sm">{group.place ? placeLabel(group.place) : "No place yet"}</p>
                  <p className="text-xs text-faint">
                    {group.rows.length} {group.rows.length === 1 ? "photo" : "photos"}
                  </p>
                </div>
                <PlacePick
                  place={group.place}
                  empty=""
                  label={group.place ? "Change" : "Pick a place"}
                  marks={marks}
                  onPick={(place) => group.rows.filter((row) => !row.added).forEach((row) => onPick(row, place))}
                  className="h-9 shrink-0 rounded-lg border border-line px-3 text-xs"
                />
                {group.place && open.length ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onAddMany(open)}
                    className="h-9 shrink-0 rounded-lg border border-ink bg-elevated px-3 text-xs disabled:text-faint"
                  >
                    Add {open.length}
                  </button>
                ) : null}
              </div>
              <ul className="mt-2 grid grid-cols-3 gap-2">
                {drawn.map((row) => (
                  <ReviewTile
                    key={row.key}
                    row={row}
                    busy={busy}
                    marks={marks}
                    selected={picked.has(row.key)}
                    selecting={selecting}
                    onThumb={onThumb}
                    onToggle={onToggle}
                    onPick={onPick}
                    onHold={(item) => setPicked((cur) => new Set(cur).add(item.key))}
                    onSelect={togglePick}
                  />
                ))}
              </ul>
            </section>
          );
        })}
        {limit < rows.length ? (
          <div ref={end} className="py-6 text-center text-xs text-faint">
            Loading more…
          </div>
        ) : null}
      </div>
      <div className="flex shrink-0 gap-2 border-t border-line px-3 pt-2 safe-bottom">
        {selecting ? (
          <>
            <button
              type="button"
              disabled={busy || !chosen.some((row) => row.place && !row.added)}
              onClick={() => onAddMany(chosen.filter((row) => row.place && !row.added))}
              className="h-11 flex-1 rounded-lg border border-ink bg-elevated text-sm disabled:border-line disabled:text-faint"
            >
              Add {chosen.filter((row) => row.place && !row.added).length || ""}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                onSkip(chosen);
                setPicked(new Set());
              }}
              className="h-11 flex-1 rounded-lg border border-line text-sm"
            >
              Don't suggest
            </button>
            <button type="button" onClick={() => setPicked(new Set())} className="h-11 rounded-lg border border-line px-3 text-sm">
              Cancel
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              disabled={busy || !remaining.length}
              onClick={() => onAddMany(remaining)}
              className="h-11 flex-1 rounded-lg border border-ink bg-elevated text-sm disabled:border-line disabled:text-faint"
            >
              {busy ? "Adding…" : remaining.length ? `Add all ${remaining.length}` : "All added"}
            </button>
            <button type="button" onClick={onClose} className="h-11 flex-1 rounded-lg border border-line text-sm">
              Done
            </button>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}

/** "Only you", "All friends", or the names of the friends it's shared with. */
function audienceLabel(photo: PhotoInfo, names: Map<string, string>) {
  if (photo.shared) return "All your friends";
  const picked = photo.sharedWith ?? [];
  if (!picked.length) return "Only you";
  const shown = picked.map((id) => names.get(id) ?? "a friend");
  return shown.length <= 2 ? shown.join(" and ") : `${shown.slice(0, 2).join(", ")} and ${shown.length - 2} more`;
}

/** Pick who sees a photo: only you, all friends, or the friends you check. */
function ShareSheet({
  photo,
  friends,
  onClose,
  onSave,
}: {
  photo: PhotoInfo;
  friends: Map<string, string>;
  onClose: () => void;
  onSave: (audience: PhotoAudience, friends: string[]) => Promise<void>;
}) {
  const [audience, setAudience] = useState<PhotoAudience>(photo.shared ? "all" : photo.sharedWith?.length ? "some" : "private");
  const [picked, setPicked] = useState<string[]>(photo.sharedWith ?? []);
  const [busy, setBusy] = useState(false);
  useBackClose(onClose);
  const list = [...friends.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  const option = (id: PhotoAudience, label: string, hint: string) => (
    <button
      type="button"
      role="radio"
      aria-checked={audience === id}
      onClick={() => setAudience(id)}
      className={"block w-full rounded-lg border px-3 py-2 text-left " + (audience === id ? "border-ink bg-elevated" : "border-line")}
    >
      <span className="block text-sm">{label}</span>
      <span className="block text-xs text-muted">{hint}</span>
    </button>
  );
  const ready = audience !== "some" || picked.length > 0;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end bg-black/50" role="dialog" aria-label="Share photo" onClick={onClose}>
      <div
        className="max-h-[85dvh] w-full overflow-y-auto rounded-t-2xl border-t border-line bg-surface px-4 pt-4 safe-bottom"
        onClick={(event) => event.stopPropagation()}
      >
        <p className="font-serif text-xl">Who can see this photo?</p>
        <div role="radiogroup" className="mt-3 grid gap-2">
          {option("private", "Only you", "Not shared with anyone.")}
          {option("all", "All friends", "Everyone you're friends with, including friends you add later.")}
          {option("some", "Friends I pick", "Only the friends you check below.")}
        </div>
        {audience === "some" ? (
          list.length ? (
            <ul className="mt-3 grid gap-1">
              {list.map(([id, name]) => {
                const on = picked.includes(id);
                return (
                  <li key={id}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      onClick={() => setPicked((cur) => (on ? cur.filter((x) => x !== id) : [...cur, id]))}
                      className={"flex h-11 w-full items-center gap-3 rounded-lg border px-3 text-sm " + (on ? "border-ink bg-elevated" : "border-line")}
                    >
                      <span className={"grid size-5 place-items-center rounded border text-xs " + (on ? "border-ink" : "border-line")}>{on ? "✓" : ""}</span>
                      <span className="truncate">{name}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-muted">Add a friend first, from the Friends tab.</p>
          )
        ) : null}
        <div className="mt-4 mb-3 flex gap-2">
          <button
            type="button"
            disabled={!ready || busy}
            onClick={() => {
              setBusy(true);
              void onSave(audience, audience === "some" ? picked : []).finally(() => setBusy(false));
            }}
            className="h-11 flex-1 rounded-lg border border-ink bg-elevated text-sm disabled:border-line disabled:text-faint"
          >
            {busy ? "Saving…" : "Save"}
          </button>
          <button type="button" onClick={onClose} className="h-11 flex-1 rounded-lg border border-line text-sm">
            Cancel
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function PhotoFinder({
  marks,
  trip,
  onSaved,
  onRemoved,
  suggest,
  addPlace,
}: {
  marks: Place[];
  trip: RecordingTrip;
  onSaved: (rows: PhotoInfo[]) => void;
  onRemoved?: (id: string) => void;
  /** An atlas place, not yet added, where a photo was taken. */
  suggest?: (lat: number, lon: number) => Promise<Place | null>;
  addPlace?: (place: Place, takenAt: number | null) => Promise<void>;
}) {
  const input = useRef<HTMLInputElement>(null);
  // Leaving out photos near home (a setting, kept on this phone).
  const homeAt = useHome((st) => st.home?.at ?? null);
  const [skipHome, setSkipHomeState] = useState(homeSkip);
  const changeSkipHome = (next: { on: boolean; feet: number }) => {
    setHomeSkip(next);
    setSkipHomeState(next);
  };
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [rows, setRows] = useState<Candidate[] | null>(null);
  const autoRan = useRef(false);
  const [reviewing, setReviewing] = useState(false);
  const suggestCache = useRef(new Map<string, Promise<Place | null>>());

  /** Phone only: read the camera roll's photos with their locations and offer the ones taken at places on the atlas. */
  async function scanPhone(quiet = false) {
    setBusy(true);
    if (!quiet) setNote(null);
    try {
      const [found, shapes] = await Promise.all([
        scanLibrary((p) => !quiet && setNote(`Looking through your photos… ${p.checked.toLocaleString()} so far.`)),
        loadParkShapes().catch(() => null),
      ]);
      const next: Candidate[] = [];
      let elsewhere = 0;
      let byHome = 0;
      let lookups = 0;
      // Near home (a setting): left out.
      const skipHome = homeSkip();
      const home = skipHome.on ? homeAt : null;
      // Photos taken in the same spot (about 10 m) are matched once.
      const matched = new Map<string, Place | null>();
      // Newest first, so the latest trips come first when there are lots.
      const photos = [...found.photos].sort((a, b) => (b.takenAt || 0) - (a.takenAt || 0));
      for (const photo of photos) {
        if (home && nearHome(photo.lat, photo.lon, home, skipHome.feet)) {
          byHome += 1;
          continue;
        }
        const spot = `${photo.lat.toFixed(4)},${photo.lon.toFixed(4)}`;
        let place = matched.get(spot);
        if (place === undefined) {
          const byPoint = matchPlace(photo.lat, photo.lon, marks);
          const park = shapes ? matchPark(photo.lat, photo.lon, marks, shapes) : null;
          place = choosePhotoPlace(photo.lat, photo.lon, byPoint, park);
          matched.set(spot, place);
        }
        let isNew = false;
        // Places not on your map yet: looked up (a lot of spots the first time: the rest next scan).
        if (!place && suggest && (lookups < 300 || suggestCache.current.has(`${photo.lat.toFixed(2)},${photo.lon.toFixed(2)}`))) {
          // Photos taken together share a lookup (about half a mile apart).
          const cell = `${photo.lat.toFixed(2)},${photo.lon.toFixed(2)}`;
          let pending = suggestCache.current.get(cell);
          if (!pending) {
            lookups += 1;
            pending = suggest(photo.lat, photo.lon).catch(() => null);
            suggestCache.current.set(cell, pending);
          }
          place = await pending;
          isNew = Boolean(place);
        }
        if (!place) {
          elsewhere += 1;
          continue;
        }
        if (next.length >= 1000) continue;
        next.push({
          key: photo.uri,
          uri: photo.uri,
          // Thumbnails load as rows scroll into view.
          thumb: "",
          image: "",
          lat: photo.lat,
          lon: photo.lon,
          takenAt: photo.takenAt || null,
          place,
          matched: true,
          isNew,
          added: false,
        });
      }
      const shown = next;
      if (quiet && !shown.length) return;
      setRows(shown.length ? shown : null);
      if (shown.length && !quiet) setReviewing(true);
      const parts = [
        shown.length
          ? `Found ${shown.length} ${shown.length === 1 ? "photo" : "photos"} taken at atlas places.${
              shown.some((row) => row.isNew) ? " Ones marked New add that place too." : ""
            }`
          : "No new photos were taken at atlas places.",
        elsewhere ? `${elsewhere.toLocaleString()} ${elsewhere === 1 ? "was" : "were"} taken away from any atlas place.` : "",
        byHome ? `${byHome.toLocaleString()} near home ${byHome === 1 ? "was" : "were"} left out.` : "",
        found.noLocation ? `${found.noLocation.toLocaleString()} had no location saved.` : "",
        found.complete ? "" : "That's as far back as it got this time: the next scan carries on further back.",
      ].filter(Boolean);
      setNote(`${parts.join(" ")}${shown.length ? " Nothing is saved until you add them." : ""}`);
    } catch (err) {
      if (!quiet) setNote(err instanceof Error ? err.message : "Couldn't read your photos.");
    } finally {
      setBusy(false);
    }
  }

  // Once the app may read photos, look for new ones each time the gallery opens (at most hourly).
  useEffect(() => {
    if (autoRan.current || !canScanLibrary() || !scanAllowed() || !marks.length) return;
    if (Date.now() - lastScanAt() < 3_600_000) return;
    autoRan.current = true;
    void scanPhone(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [marks.length]);

  /**
   * Read chosen photos and match the ones with a location to places. `google`: picked in Google
   * Photos, which removes the location but keeps the time taken (the file's date), so photos taken
   * while you were recording are placed from your trail or trip route.
   */
  async function scan(files: File[], google?: { spots: ({ lat: number; lon: number } | null)[] }) {
    if (!files.length) return;
    setBusy(true);
    setNote(null);
    const shapes = await loadParkShapes().catch(() => null);
    const next: Candidate[] = [];
    let unreadable = 0;
    let noLocation = 0;
    let byTrail = 0;
    const trails = google ? ghostTrails() : [];
    for (const [i, file] of files.slice(0, 40).entries()) {
      try {
        const read = await readPhotoFile(file);
        let gps: { lat: number; lon: number } | null = read.gps;
        if (!gps && google && file.lastModified) {
          const hit = spotAt(trails, file.lastModified) ?? google.spots[i] ?? null;
          if (hit) {
            gps = { lat: hit.lat, lon: hit.lon };
            byTrail += 1;
          }
        }
        if (!gps) noLocation += 1;
        const byPoint = gps ? matchPlace(gps.lat, gps.lon, marks) : null;
        const park = gps && shapes ? matchPark(gps.lat, gps.lon, marks, shapes) : null;
        let place = gps ? choosePhotoPlace(gps.lat, gps.lon, byPoint, park) : null;
        // Not at one of your places: an atlas place there, if there is one (marked New).
        let isNew = false;
        if (gps && !place && suggest) {
          place = await suggest(gps.lat, gps.lon).catch(() => null);
          isNew = Boolean(place);
        }
        next.push({
          key: `${file.name}-${file.size}-${next.length}`,
          isNew,
          thumb: read.thumb,
          image: read.image,
          lat: gps?.lat ?? null,
          lon: gps?.lon ?? null,
          takenAt: read.gps?.takenAt ?? (file.lastModified || null),
          place,
          matched: Boolean(place),
          added: false,
        });
      } catch {
        unreadable += 1;
      }
    }
    setRows(next);
    const matched = next.filter((row) => row.matched).length;
    const parts = [
      byTrail ? `${byTrail} ${byTrail === 1 ? "was" : "were"} placed from your route at the time.` : "",
      matched ? `${matched} ${matched === 1 ? "matches" : "match"} a place you've added.` : "",
      next.length - matched ? `Pick a place for the other ${next.length - matched}.` : "",
      google && noLocation ? "Google Photos doesn't share where photos were taken." : "",
      !google && noLocation && noLocation === next.length ? "Android may remove the location from photos it shares with apps." : "",
      unreadable ? `${unreadable} couldn't be read.` : "",
    ].filter(Boolean);
    setNote(next.length ? `${parts.join(" ")} Nothing is saved until you add them.` : "Those couldn't be read.");
    if (next.length) setReviewing(true);
    setBusy(false);
  }

  /** Save one candidate's photo (and its place, if new). */
  async function saveRow(row: Candidate): Promise<PhotoInfo> {
    const id = `ph-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    const place = row.place!;
    const image = row.image || (row.uri ? await phonePhoto(row.uri, 720, 160000) : "");
    if (!image) throw new Error("Couldn't read a photo.");
    const thumb = row.thumb || (row.uri ? await phonePhoto(row.uri, 280, 80000) : "");
    if (row.isNew && addPlace && !marks.some((mark) => mark.id === place.id)) await addPlace(place, row.takenAt);
    const info: PhotoInfo = {
      id,
      poiId: place.id,
      tripId: tripFor(trip, place.id),
      caption: "",
      takenAt: row.takenAt,
      lat: place.lat ?? row.lat,
      lon: place.lon ?? row.lon,
      shared: false,
      thumb,
    };
    if (nativeApp) await saveLocalPhoto({ ...info, image, uploaded: false, uri: row.uri });
    else await savePhoto({ data: { ...info, image } });
    if (row.uri) rememberAdded([row.uri]);
    setRows((list) => list?.map((item) => (item.key === row.key ? { ...item, added: true, savedId: id } : item)) ?? list);
    return info;
  }

  async function addOne(row: Candidate) {
    if (!row.place || row.added) return;
    setBusy(true);
    try {
      const info = await saveRow(row);
      onSaved([info]);
      setNote(nativeApp ? "Added. It's on this phone until you upload it." : "Added.");
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Couldn't add that photo.");
    } finally {
      setBusy(false);
    }
  }

  /** Tapping "Added" again takes the photo back out. A place it added stays. */
  async function undoRow(row: Candidate) {
    if (!row.savedId) return;
    setBusy(true);
    try {
      if (nativeApp) await deleteLocalPhoto(row.savedId);
      await deletePhoto({ data: row.savedId }).catch(() => undefined);
      if (row.uri) forgetAdded(row.uri);
      setRows((list) => list?.map((item) => (item.key === row.key ? { ...item, added: false, savedId: undefined } : item)) ?? list);
      onRemoved?.(row.savedId);
      setNote("Taken back out.");
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Couldn't remove that photo.");
    } finally {
      setBusy(false);
    }
  }

  async function addMany(list: Candidate[]) {
    const chosen = list.filter((row) => row.place && !row.added);
    if (!chosen.length) {
      setNote("Pick a place for at least one photo.");
      return;
    }
    setBusy(true);
    const saved: PhotoInfo[] = [];
    for (const row of chosen) {
      try {
        saved.push(await saveRow(row));
      } catch (err) {
        setNote(err instanceof Error ? err.message : "Couldn't add a photo.");
        break;
      }
    }
    if (saved.length) onSaved(saved);
    if (saved.length) setNote(`Added ${saved.length} ${saved.length === 1 ? "photo" : "photos"}${nativeApp ? " to this phone" : ""}.`);
    setBusy(false);
  }

  const googleButton = (
    <GooglePhotosButton
      busy={busy}
      onNote={setNote}
      onPicked={({ files, photos }) => void scan(files, { spots: photos.map((photo) => photo.spot) })}
    />
  );

  return (
    <div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(event) => {
          // Copy the list first: clearing the input empties the FileList it gave us.
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          void scan(files);
        }}
      />
      {canScanLibrary() ? (
        <>
          <button
            type="button"
            disabled={busy}
            onClick={() => void scanPhone()}
            className="h-11 w-full rounded-lg border border-ink bg-elevated text-sm disabled:border-line disabled:text-faint"
          >
            {busy ? "Looking through your photos…" : "Scan my camera roll"}
          </button>
          <p className="mt-2 text-xs text-muted">
            Goes through your whole camera roll, however far back, for photos taken at your places (and places you haven't added yet). The first time takes a while on a big roll; after that only new photos. Nothing uploads until you add it.
          </p>
          <div className="mt-3 rounded-lg border border-line px-3 py-2.5">
            <div className="flex items-center gap-3">
              <p className="min-w-0 flex-1 text-sm">
                Leave out photos near home
                {!homeAt ? <span className="block text-xs text-faint">Set your home first (Settings › Your home).</span> : null}
              </p>
              <button
                type="button"
                role="switch"
                aria-checked={skipHome.on}
                aria-label="Leave out photos near home"
                disabled={!homeAt}
                onClick={() => changeSkipHome({ ...skipHome, on: !skipHome.on })}
                className={"relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-40 " + (skipHome.on && homeAt ? "bg-ink" : "bg-line")}
              >
                <span className={"absolute top-1 size-5 rounded-full bg-bg transition-all " + (skipHome.on && homeAt ? "left-6" : "left-1")} />
              </button>
            </div>
            {skipHome.on && homeAt ? (
              <div className="mt-2 flex flex-wrap gap-1.5" role="radiogroup" aria-label="How far from home">
                {HOME_RADII.map((r) => (
                  <button
                    key={r.feet}
                    type="button"
                    role="radio"
                    aria-checked={skipHome.feet === r.feet}
                    onClick={() => changeSkipHome({ ...skipHome, feet: r.feet })}
                    className={"h-8 rounded-full border px-3 text-xs " + (skipHome.feet === r.feet ? "border-ink bg-elevated" : "border-line text-muted")}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => input.current?.click()}
            className="mt-2 h-11 w-full rounded-lg border border-line text-sm text-muted disabled:text-faint"
          >
            Choose photos instead
          </button>
          {googleButton}
        </>
      ) : (
        <>
          <button
            type="button"
            disabled={busy}
            onClick={() => input.current?.click()}
            className="h-11 w-full rounded-lg border border-ink bg-elevated text-sm disabled:border-line disabled:text-faint"
          >
            {busy ? "Reading photos…" : "Find photos of places you've been"}
          </button>
          <p className="mt-2 text-xs text-muted">
            Photos with a location match a place automatically.
          </p>
          {googleButton}
        </>
      )}
      {note ? <p className="mt-2 text-sm text-muted">{note}</p> : null}
      {rows?.length ? (
        <div className="mt-3 rounded-lg border border-line px-3 py-3">
          <p className="text-sm">
            {rows.filter((row) => row.added).length
              ? `${rows.filter((row) => row.added).length} of ${rows.length} photos added.`
              : `${rows.length} ${rows.length === 1 ? "photo" : "photos"} ready to review.`}
          </p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={() => setReviewing(true)}
              className="h-11 flex-1 rounded-lg border border-ink bg-elevated text-sm"
            >
              Review photos
            </button>
            <button type="button" onClick={() => setRows(null)} className="h-11 flex-1 rounded-lg border border-line text-sm">
              {rows.some((row) => row.added) ? "Done" : "Not now"}
            </button>
          </div>
        </div>
      ) : null}
      {reviewing && rows?.length ? (
        <PhotoReview
          rows={rows}
          marks={marks}
          busy={busy}
          note={note}
          onClose={() => setReviewing(false)}
          onPick={(row, place) =>
            setRows((list) => list?.map((item) => (item.key === row.key ? { ...item, place, isNew: false } : item)) ?? list)
          }
          onThumb={(row, thumb) => setRows((list) => list?.map((item) => (item.key === row.key ? { ...item, thumb } : item)) ?? list)}
          onToggle={(row) => void (row.added ? undoRow(row) : addOne(row))}
          onAddMany={(list) => void addMany(list)}
          onSkip={(list) => {
            skipSuggested(list.map((row) => row.uri).filter((uri): uri is string => Boolean(uri)));
            const keys = new Set(list.map((row) => row.key));
            setRows((cur) => cur?.filter((row) => !keys.has(row.key)) ?? cur);
            setNote(list.length === 1 ? "That photo won't be suggested again." : `${list.length} photos won't be suggested again.`);
          }}
        />
      ) : null}
    </div>
  );
}

export function PhotosPanel({
  photos,
  marks,
  trips,
  trip,
  onChange,
  suggest,
  addPlace,
}: {
  photos: PhotoInfo[];
  marks: Place[];
  trips: { id: string; name: string }[];
  trip: RecordingTrip;
  onChange: (photos: PhotoInfo[]) => void;
  suggest?: (lat: number, lon: number) => Promise<Place | null>;
  addPlace?: (place: Place, takenAt: number | null) => Promise<void>;
}) {
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [group, setGroup] = useState<"place" | "trip" | "month">("place");
  const [newestFirst, setNewestFirst] = useState(true);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState("");
  const searchBox = useRef<HTMLInputElement>(null);
  /**
   * Move the search box to the top of the menu, above the keyboard, with the
   * photos below it. Again once the keyboard has finished opening.
   */
  function liftSearch() {
    const lift = () => {
      const box = searchBox.current;
      if (!box) return;
      let scroller = box.parentElement;
      while (scroller && !(scroller.scrollHeight > scroller.clientHeight && /(auto|scroll)/.test(getComputedStyle(scroller).overflowY))) {
        scroller = scroller.parentElement;
      }
      if (!scroller) return;
      const gap = box.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 8;
      if (Math.abs(gap) > 2) scroller.scrollBy({ top: gap });
    };
    for (const ms of [0, 120, 350, 700]) window.setTimeout(lift, ms);
  }
  useEffect(() => {
    if (!searching) return;
    const vv = window.visualViewport;
    const again = () => {
      if (document.activeElement === searchBox.current) liftSearch();
    };
    vv?.addEventListener("resize", again);
    return () => vv?.removeEventListener("resize", again);
  }, [searching]);
  const [open, setOpen] = useState<PhotoInfo | null>(null);
  const [sharing, setSharing] = useState(false);
  const [friendNames, setFriendNames] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    void listFriends()
      .then((rows) => setFriendNames(new Map(rows.map((row) => [row.id, row.name]))))
      .catch(() => {});
  }, []);
  const [full, setFull] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [local, setLocal] = useState<LocalPhoto[]>([]);
  const [menu, setMenu] = useState<PhotoInfo | null>(null);
  const names = new Map(marks.map((mark) => [mark.id, mark.name]));
  const tripNames = new Map(trips.map((trip) => [trip.id, trip.name]));

  useEffect(() => {
    if (!nativeApp) return;
    listLocalPhotos().then(setLocal).catch(() => setLocal([]));
  }, [photos.length]);

  const allPhotos = useMemo(() => {
    const byId = new Map(photos.map((p) => [p.id, p]));
    for (const lp of local) if (!byId.has(lp.id)) byId.set(lp.id, lp);
    return [...byId.values()].sort(byTaken);
  }, [photos, local]);

  useEffect(() => {
    if (!open) return;
    return pushBack(() => {
      setOpen(null);
      return true;
    });
  }, [open]);

  useEffect(() => {
    if (!menu) return;
    return pushBack(() => {
      setMenu(null);
      return true;
    });
  }, [menu]);

  async function openPhoto(photo: PhotoInfo) {
    setOpen(photo);
    setFull(null);
    setNote(null);
    setConfirmRemove(false);
    try {
      if (nativeApp) {
        const lp = local.find((p) => p.id === photo.id);
        if (lp) {
          setFull(lp.image);
          return;
        }
      }
      setFull(await photoImage(photo.id, () => getFile((link) => loadPhoto({ data: { id: photo.id, link } }))));
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Couldn't open that photo.");
    }
  }

  function step(delta: number) {
    if (!open) return;
    // Prev and Next follow the order on screen.
    const list = [...groups.values()].flat();
    const idx = list.findIndex((p) => p.id === open.id);
    const next = list[(idx + delta + list.length) % list.length];
    if (next) void openPhoto(next);
  }

  async function uploadOne(photo: PhotoInfo) {
    const lp = local.find((p) => p.id === photo.id);
    if (!lp) return;
    try {
      await upload(lp);
      setLocal((prev) => prev.map((p) => (p.id === photo.id ? { ...p, uploaded: true } : p)));
      setNote("Uploaded.");
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Couldn't upload.");
    }
  }

  /** Send a phone-only photo to the account (needed before friends can see it). */
  async function upload(lp: LocalPhoto, shared = lp.shared) {
    await savePhoto({
      data: {
        id: lp.id,
        poiId: lp.poiId,
        tripId: lp.tripId,
        caption: lp.caption,
        takenAt: lp.takenAt,
        lat: lp.lat,
        lon: lp.lon,
        thumb: lp.thumb,
        image: lp.image,
      },
    });
    if (shared) await setPhotoAudience({ data: { id: lp.id, audience: "all", friends: [] } });
    await markUploaded(lp.id);
  }

  async function removeLocal(photo: PhotoInfo, fromServer = false) {
    if (fromServer) {
      // A phone-only photo isn't on the account; nothing to remove there.
      await deletePhoto({ data: photo.id }).catch(() => undefined);
    }
    await deleteLocalPhoto(photo.id);
    setLocal((prev) => prev.filter((p) => p.id !== photo.id));
    onChange(photos.filter((p) => p.id !== photo.id));
    setOpen(null);
    setMenu(null);
  }

  /** Set who sees a photo. A phone-only photo is uploaded first, since friends only see photos on the account. */
  async function setAudience(photo: PhotoInfo, audience: PhotoAudience, friends: string[]) {
    const lp = local.find((p) => p.id === photo.id);
    const shared = audience === "all";
    const sharedWith = audience === "some" ? friends : [];
    try {
      if (lp && !lp.uploaded) {
        if (audience === "private") {
          await setLocalShared(photo.id, false, []);
        } else {
          await upload(lp, false);
          setLocal((prev) => prev.map((p) => (p.id === photo.id ? { ...p, uploaded: true } : p)));
        }
      }
      if (!lp || lp.uploaded || audience !== "private") {
        const saved = await setPhotoAudience({ data: { id: photo.id, audience, friends } });
        if (lp) await setLocalShared(photo.id, saved.shared, saved.sharedWith);
      }
      const next = { ...photo, shared, sharedWith };
      onChange(photos.map((item) => (item.id === photo.id ? next : item)));
      setLocal((prev) => prev.map((p) => (p.id === photo.id ? { ...p, shared, sharedWith } : p)));
      setOpen(next);
      setNote(
        audience === "private"
          ? "Only you can see it."
          : audience === "all"
            ? "Shared with all your friends."
            : `Shared with ${friends.length} ${friends.length === 1 ? "friend" : "friends"}.`,
      );
      setSharing(false);
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Couldn't update sharing.");
    }
  }

  async function remove(photo: PhotoInfo) {
    onChange(photos.filter((item) => item.id !== photo.id));
    setOpen(null);
    try {
      if (local.some((p) => p.id === photo.id)) {
        await deleteLocalPhoto(photo.id);
        setLocal((prev) => prev.filter((p) => p.id !== photo.id));
      }
      await deletePhoto({ data: photo.id });
    } catch (err) {
      onChange(photos);
      setNote(err instanceof Error ? err.message : "Couldn't remove that photo.");
    }
  }

  // Search matches the place, its state, the trip, or the month and year.
  const q = query.trim().toLowerCase();
  const monthOf = (photo: PhotoInfo) =>
    photo.takenAt ? new Date(photo.takenAt).toLocaleDateString(undefined, { month: "long", year: "numeric" }) : "No date";
  // Oldest first still keeps photos with no date at the end.
  const ordered = newestFirst ? allPhotos : [...allPhotos.filter((p) => p.takenAt)].reverse().concat(allPhotos.filter((p) => !p.takenAt));
  const shown = ordered.filter(
    (photo) =>
      !q ||
      [names.get(photo.poiId) ?? "", photo.poiId.split(":")[2] ?? "", (photo.tripId && tripNames.get(photo.tripId)) || "", monthOf(photo)]
        .join(" ")
        .toLowerCase()
        .includes(q),
  );
  const groups = new Map<string, PhotoInfo[]>();
  for (const photo of shown) {
    const key =
      group === "trip"
        ? (photo.tripId && tripNames.get(photo.tripId)) || "Not on a trip"
        : group === "month"
          ? photo.takenAt
            ? new Date(photo.takenAt).toLocaleDateString(undefined, { month: "long", year: "numeric" })
            : "No date"
          : names.get(photo.poiId) || "Place";
    groups.set(key, [...(groups.get(key) ?? []), photo]);
  }

  if (open) {
    return (
      <div className="px-2 pb-4">
        <button type="button" onClick={() => setOpen(null)} className="h-11 px-2 text-sm text-muted">
          All photos
        </button>
        <div className="mt-1 flex items-center justify-between px-2">
          <button type="button" onClick={() => step(-1)} className="h-10 rounded-lg border border-line px-3 text-sm">Prev</button>
          <button type="button" onClick={() => step(1)} className="h-10 rounded-lg border border-line px-3 text-sm">Next</button>
        </div>
        {full ? (
          <img src={full} alt="" className="mt-1 max-h-[60dvh] w-full rounded-lg bg-bg object-contain" />
        ) : (
          <img src={open.thumb} alt="" className="mt-1 max-h-[60dvh] w-full rounded-lg bg-bg object-contain opacity-60 blur-sm" />
        )}
        <p className="mt-2 px-2 font-serif text-xl">{names.get(open.poiId) || "Place"}</p>
        <p className="px-2 text-xs text-muted">
          {open.takenAt ? new Date(open.takenAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "No date on the photo"}
          {open.tripId && tripNames.get(open.tripId) ? ` · ${tripNames.get(open.tripId)}` : ""}
        </p>
        {note ? <p className="mt-2 px-2 text-sm text-muted">{note}</p> : null}
        <div className="mt-3 flex items-center gap-2 rounded-lg border border-line px-3 py-2">
          <p className="min-w-0 flex-1 text-sm">
            <span className="block text-xs text-faint">Who can see it</span>
            <span className="block truncate">{audienceLabel(open, friendNames)}</span>
          </p>
          <button
            type="button"
            onClick={() => setSharing(true)}
            className="h-11 shrink-0 rounded-lg border border-ink bg-elevated px-4 text-sm"
          >
            {open.shared || open.sharedWith?.length ? "Change" : "Share"}
          </button>
        </div>
        {sharing ? (
          <ShareSheet
            photo={open}
            friends={friendNames}
            onClose={() => setSharing(false)}
            onSave={(audience, picked) => setAudience(open, audience, picked)}
          />
        ) : null}
        {nativeApp && local.some((p) => p.id === open.id && !p.uploaded) ? (
          <>
            <p className="mt-2 px-2 text-xs text-faint">Only on this phone. Upload it to keep it with your account.</p>
            <button type="button" onClick={() => void uploadOne(open)} className="mt-1 h-11 w-full rounded-lg border border-line text-sm">
              Upload to my account
            </button>
          </>
        ) : null}
        {confirmRemove ? (
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={() => void remove(open)} className="h-11 flex-1 rounded-lg border border-accent text-sm text-accent">
              Remove it
            </button>
            <button type="button" onClick={() => setConfirmRemove(false)} className="h-11 flex-1 rounded-lg border border-line text-sm">
              Keep it
            </button>
          </div>
        ) : (
          <button type="button" onClick={() => setConfirmRemove(true)} className="mt-2 h-11 w-full rounded-lg border border-line text-sm text-muted">
            Remove photo
          </button>
        )}
      </div>
    );
  }

  return (
    <div className={"px-2 " + (searching ? "pb-[70dvh]" : "pb-4")}>
      <h2 className="px-2 font-serif text-2xl">Photos</h2>
      <div className="mt-3 px-2">
        <PhotoFinder
          marks={marks}
          trip={trip}
          suggest={suggest}
          addPlace={addPlace}
          onSaved={(rows) => onChange([...rows, ...photos])}
          onRemoved={(id) => onChange(photos.filter((photo) => photo.id !== id))}
        />
      </div>
      <div className="mt-4 flex gap-2 px-2">
        <button
          type="button"
          aria-label={searching ? "Close search" : "Search photos"}
          aria-pressed={searching}
          onClick={() => {
            setSearching(!searching);
            setQuery("");
          }}
          className={"grid h-10 w-10 shrink-0 place-items-center rounded-lg border " + (searching ? "border-ink bg-elevated" : "border-line text-muted")}
        >
          <Search className="size-4" />
        </button>
        {(["place", "trip", "month"] as const).map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={group === id}
            onClick={() => setGroup(id)}
            className={"h-10 flex-1 rounded-lg border text-xs capitalize " + (group === id ? "border-ink bg-elevated" : "border-line text-muted")}
          >
            {id}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setNewestFirst(!newestFirst)}
          aria-label={newestFirst ? "Newest first. Tap for oldest first" : "Oldest first. Tap for newest first"}
          className="flex h-10 shrink-0 items-center gap-1 rounded-lg border border-line px-2 text-xs text-muted"
        >
          <ArrowDownUp className="size-3.5" />
          {newestFirst ? "Newest" : "Oldest"}
        </button>
      </div>
      {searching ? (
        <div className="mt-2 px-2">
          <input
            ref={searchBox}
            autoFocus
            value={query}
            onFocus={() => liftSearch()}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Place, state, trip, or month"
            aria-label="Search photos"
            className="h-11 w-full rounded-lg border border-line bg-bg px-3 text-base text-ink outline-none"
          />
          {q ? (
            <p className="mt-1 text-xs text-faint">
              {shown.length} {shown.length === 1 ? "photo" : "photos"}
            </p>
          ) : null}
        </div>
      ) : null}
      {photos.length === 0 ? <p className="mt-4 px-2 text-sm text-muted">No photos yet.</p> : null}
      {menu ? createPortal(
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 px-3 pt-[max(1rem,env(safe-area-inset-top))] pb-6" onClick={() => setMenu(null)}>
          <div className="max-h-full w-full max-w-sm overflow-y-auto rounded-card border border-line bg-surface p-3" onClick={(e) => e.stopPropagation()}>
            <p className="text-sm font-medium">{names.get(menu.poiId) || "Photo"}</p>
            {nativeApp && local.some((p) => p.id === menu.id && !p.uploaded) ? (
              <button type="button" onClick={() => void uploadOne(menu)} className="mt-2 h-11 w-full rounded-lg border border-ink text-sm">Upload</button>
            ) : null}
            <button type="button" onClick={() => void removeLocal(menu, true)} className="mt-2 h-11 w-full rounded-lg border border-accent text-sm text-accent">Delete from atlas</button>
            <button type="button" onClick={() => setMenu(null)} className="mt-2 h-11 w-full rounded-lg border border-line text-sm">Cancel</button>
          </div>
        </div>,
        document.body,
      ) : null}
      {[...groups.entries()].map(([label, items]) => (
        <section key={label} className="mt-4">
          <h3 className="px-2 font-serif text-lg">{label}</h3>
          <ul className="mt-2 grid grid-cols-3 gap-2 px-2">
            {items.map((photo) => {
              const lp = local.find((p) => p.id === photo.id);
              const uploaded = !nativeApp || lp?.uploaded !== false;
              return (
                <li key={photo.id}>
                  <button
                    type="button"
                    onClick={() => void openPhoto(photo)}
                    onContextMenu={(e) => { e.preventDefault(); setMenu(photo); }}
                    className="relative block w-full text-left"
                  >
                    <img src={photo.thumb} alt="" className="aspect-square w-full rounded-md object-cover" />
                    {nativeApp && !uploaded ? (
                      <span className="absolute right-1 top-1 rounded-full bg-black/60 px-1 text-[9px] text-white">local</span>
                    ) : null}
                    {photo.shared || photo.sharedWith?.length ? (
                      <span className="absolute bottom-1 left-1 rounded-full bg-black/65 px-1.5 py-0.5 text-[10px] text-white">
                        {photo.shared ? "Shared" : `Shared · ${photo.sharedWith!.length}`}
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

/**
 * One place's photos, full screen, opened from its card on the map. Back (or
 * Close) returns to the card.
 */
export function PhotoViewer({
  photos,
  startId,
  title,
  onClose,
}: {
  photos: PhotoInfo[];
  startId: string;
  title: string;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(() => Math.max(0, photos.findIndex((photo) => photo.id === startId)));
  const [full, setFull] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const photo = photos[index];

  useBackClose(onClose);

  useEffect(() => {
    if (!photo) return;
    let live = true;
    setFull(null);
    setNote(null);
    void (async () => {
      try {
        const image = await photoImage(photo.id, () => getFile((link) => loadPhoto({ data: { id: photo.id, link } })));
        if (live) setFull(image);
      } catch (err) {
        if (live) setNote(err instanceof Error ? err.message : "Couldn't open that photo.");
      }
    })();
    return () => {
      live = false;
    };
  }, [photo]);

  if (!photo) return null;
  const step = (delta: number) => setIndex((i) => (i + delta + photos.length) % photos.length);

  return createPortal(
    <div role="dialog" aria-label={`Photos of ${title}`} className="fixed inset-0 z-50 flex flex-col bg-bg screen-top">
      <ScreenHeader title={title} onBack={onClose} />
      <div className="flex min-h-0 flex-1 items-center justify-center p-3">
        <img
          src={full ?? photo.thumb}
          alt=""
          className={"max-h-full max-w-full rounded-lg object-contain " + (full ? "" : "opacity-60 blur-sm")}
        />
      </div>
      <div className="shrink-0 border-t border-line px-3 pt-2 safe-bottom">
        <p className="text-center text-xs text-muted">
          {photo.takenAt
            ? new Date(photo.takenAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })
            : "No date"}
          {photos.length > 1 ? ` · ${index + 1} of ${photos.length}` : ""}
          {photo.shared || photo.sharedWith?.length ? " · Shared" : ""}
        </p>
        {note ? <p className="mt-1 text-center text-xs text-muted">{note}</p> : null}
        {photos.length > 1 ? (
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={() => step(-1)} className="h-11 flex-1 rounded-lg border border-line text-sm">
              Previous
            </button>
            <button type="button" onClick={() => step(1)} className="h-11 flex-1 rounded-lg border border-line text-sm">
              Next
            </button>
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
