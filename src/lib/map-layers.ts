/**
 * What's under the map: the usual drawn map, satellite (USGS aerial photos, public domain, the
 * lower 48 and more, sharp to about a city block), or terrain (hills shaded from elevation:
 * the AWS open terrain tiles). Roads, labels and everything the app draws stay on top. Terrain
 * and satellite can go 3D (the ground raised, the map tilted).
 *
 * The choice is kept on the phone (localStorage) and applied to the map with applyMapBase.
 */
import { create } from "zustand";
import type { Map as MlMap, LayerSpecification } from "maplibre-gl";

export type MapBase = "map" | "satellite" | "terrain";
export const MAP_BASES: { id: MapBase; name: string; line: string }[] = [
  { id: "map", name: "Map", line: "The usual drawn map" },
  { id: "satellite", name: "Satellite", line: "Aerial photos, with roads and names" },
  { id: "terrain", name: "Terrain", line: "Hills and mountains, shaded" },
];

/** USGS The National Map: orthoimagery (public domain). Tiles go to zoom 16; closer, they're stretched. */
export const SATELLITE_TILES = "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}";
/** Elevation (Terrarium-encoded PNGs) from the AWS open data terrain tiles. */
export const TERRAIN_TILES = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
export const BASE_CREDITS: Record<MapBase, string> = {
  map: "",
  satellite: "Imagery: USGS",
  terrain: "Elevation: AWS Terrain Tiles",
};

const KEY = "atlas-map-base";
/** What's under the map, 3D, and what's on top of it (any mix): radar, fires, smoke. */
type Saved = { base: MapBase; three: boolean; radar: boolean; fires: boolean; smoke: boolean };
const NOTHING_ON: Saved = { base: "map", three: false, radar: false, fires: false, smoke: false };
function readSaved(): Saved {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Saved> | null;
    const base = MAP_BASES.some((b) => b.id === raw?.base) ? (raw!.base as MapBase) : "map";
    return { base, three: raw?.three === true, radar: raw?.radar === true, fires: raw?.fires === true, smoke: raw?.smoke === true };
  } catch {
    return NOTHING_ON;
  }
}

export const useMapBase = create<Saved & { set: (next: Partial<Saved>) => void }>((setState, get) => ({
  ...(typeof window === "undefined" ? NOTHING_ON : readSaved()),
  set: (next) => {
    setState(next);
    const { base, three, radar, fires, smoke } = get();
    try {
      localStorage.setItem(KEY, JSON.stringify({ base, three, radar, fires, smoke }));
    } catch {
      // Private mode: just for now, then.
    }
  },
}));

/* ---------------------------------------------------------------- on top */

/**
 * Weather radar: NOAA's NEXRAD, the whole country stitched into one picture every 5 minutes, as
 * map tiles from the Iowa Environmental Mesonet. The last 50 minutes come as frames to play.
 */
export const RADAR_FRAMES = ["m50m", "m40m", "m30m", "m20m", "m10m", ""] as const;
export const radarTiles = (frame: string, bucket: number) =>
  `https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/nexrad-n0q-900913${frame ? `-${frame}` : ""}/{z}/{x}/{y}.png?t=${bucket}`;
/** Which 5 minutes the radar's from (new tiles once it moves on). */
export const radarBucket = (now = Date.now()) => Math.floor(now / 300_000);
/** The radar loop: playing or not, and which frame is showing (the last is now). */
export const useRadarLoop = create<{ playing: boolean; frame: number; set: (next: { playing?: boolean; frame?: number }) => void }>((setState) => ({
  playing: false,
  frame: RADAR_FRAMES.length - 1,
  set: (next) => setState(next),
}));
export const radarLabel = (frame: number) => (RADAR_FRAMES[frame] ? `${Number(RADAR_FRAMES[frame]!.slice(1, -1))} min ago` : "Now");

export const OVERLAY_CREDITS = { radar: "Radar: NOAA via Iowa Mesonet", fires: "Fires: NIFC", smoke: "Smoke: NOAA HMS" } as const;

/** The first of the base map's names: radar and smoke go under them, so place names stay readable. */
function underNames(map: MlMap): string | undefined {
  return map.getStyle()?.layers.find((l) => l.type === "symbol" && (l as { "source-layer"?: string })["source-layer"])?.id;
}

const vis = (map: MlMap, id: string, on: boolean) => {
  if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
};

/** Radar on (the frame showing, the others hidden) or off. */
export function applyRadar(map: MlMap, on: boolean, frame: number, bucket: number) {
  if (on) {
    const before = underNames(map);
    RADAR_FRAMES.forEach((f, i) => {
      const id = `atlas-radar-${i}`;
      const src = map.getSource(id) as { setTiles?: (t: string[]) => void; _atlasBucket?: number } | undefined;
      if (!src) {
        map.addSource(id, { type: "raster", tiles: [radarTiles(f, bucket)], tileSize: 256, maxzoom: 8, attribution: "NOAA NEXRAD via Iowa Environmental Mesonet" });
        (map.getSource(id) as { _atlasBucket?: number })._atlasBucket = bucket;
      } else if (src._atlasBucket !== bucket) {
        src.setTiles?.([radarTiles(f, bucket)]);
        src._atlasBucket = bucket;
      }
      if (!map.getLayer(id)) map.addLayer({ id, type: "raster", source: id, paint: { "raster-opacity": 0, "raster-fade-duration": 0 } } as LayerSpecification, before);
      // Every frame stays drawn (so its tiles are loaded for the loop); only the one showing is seen.
      map.setPaintProperty(id, "raster-opacity", i === frame ? 0.72 : 0);
    });
  }
  RADAR_FRAMES.forEach((_, i) => vis(map, `atlas-radar-${i}`, on));
}

export type HazardData = import("@/lib/hazards").Hazards;

/** Fires (dots sized by acres, and their mapped edges) and smoke (by how thick). */
export function applyHazards(map: MlMap, fires: boolean, smoke: boolean, data: HazardData | null) {
  const before = underNames(map);
  if (data) {
    const put = (id: string, fc: GeoJSON.FeatureCollection) => {
      const src = map.getSource(id) as { setData?: (d: GeoJSON.FeatureCollection) => void } | undefined;
      if (src?.setData) src.setData(fc);
      else map.addSource(id, { type: "geojson", data: fc });
    };
    if (smoke) put("atlas-smoke", data.smoke);
    if (fires) {
      put("atlas-fire-areas", data.areas);
      put("atlas-fires", data.fires);
    }
  }
  if (smoke && map.getSource("atlas-smoke") && !map.getLayer("atlas-smoke"))
    map.addLayer(
      {
        id: "atlas-smoke",
        type: "fill",
        source: "atlas-smoke",
        paint: {
          "fill-color": ["match", ["get", "density"], "heavy", "#5a4a3f", "medium", "#8a7a6c", "#b3a99d"],
          "fill-opacity": ["match", ["get", "density"], "heavy", 0.5, "medium", 0.36, 0.22],
        },
      } as LayerSpecification,
      before,
    );
  if (fires && map.getSource("atlas-fire-areas") && !map.getLayer("atlas-fire-area")) {
    map.addLayer({ id: "atlas-fire-area", type: "fill", source: "atlas-fire-areas", paint: { "fill-color": "#e2451f", "fill-opacity": 0.22 } } as LayerSpecification, before);
    map.addLayer({ id: "atlas-fire-edge", type: "line", source: "atlas-fire-areas", paint: { "line-color": "#e2451f", "line-width": 1.4, "line-opacity": 0.8 } } as LayerSpecification, before);
  }
  if (fires && map.getSource("atlas-fires") && !map.getLayer("atlas-fire-dot")) {
    // On top of everything, so they're easy to tap.
    map.addLayer({
      id: "atlas-fire-dot",
      type: "circle",
      source: "atlas-fires",
      paint: {
        "circle-color": ["match", ["get", "kind"], "planned", "#f2a33a", "#e2451f"],
        "circle-radius": ["interpolate", ["linear"], ["ln", ["max", 1, ["coalesce", ["get", "acres"], 1]]], 0, 4, 7, 8, 12, 14],
        "circle-stroke-color": "#fff7e8",
        "circle-stroke-width": 1.5,
        "circle-opacity": 0.92,
      },
    } as LayerSpecification);
  }
  vis(map, "atlas-smoke", smoke);
  vis(map, "atlas-fire-area", fires);
  vis(map, "atlas-fire-edge", fires);
  vis(map, "atlas-fire-dot", fires);
}

/** The base style's ground: what satellite photos and hill shading go over (all else stays on top). */
const GROUND = new Set(["water", "landcover", "landuse", "park", "waterway", "aeroway", "mountain_peak_area"]);

/**
 * The layer the extras go just under: the first of the base map's that isn't ground (roads,
 * buildings, borders, names), so all of those, and everything the app draws, stay on top.
 */
function slotAbove(map: MlMap): string | undefined {
  const layers = map.getStyle()?.layers ?? [];
  const ours = new Set(["atlas-sat", "atlas-hill"]);
  return layers.find((l) => {
    if (ours.has(l.id) || l.type === "background") return false;
    const sl = (l as { "source-layer"?: string })["source-layer"];
    // Only the base map's own vector layers (the app's own have no source-layer).
    return sl ? !GROUND.has(sl) : l.type === "symbol";
  })?.id;
}

/**
 * A tile of water to repeat over lakes and the sea under satellite: deep blue-green, darker in
 * patches, with faint ripples. Drawn here (no picture to download), the same every time.
 */
function waterTexture(): ImageData | null {
  if (typeof document === "undefined") return null;
  const size = 128;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  if (!g) return null;
  g.fillStyle = "#1d3b4c";
  g.fillRect(0, 0, size, size);
  // A seeded wobble, so the tile's the same every time (and seams line up: everything wraps).
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const wrapDraw = (draw: (dx: number, dy: number) => void) => {
    for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) draw(dx, dy);
  };
  // Soft darker and lighter patches (deep water, sun on the surface).
  for (let i = 0; i < 14; i++) {
    const x = rand() * size, y = rand() * size, r = 18 + rand() * 34, light = rand() < 0.4;
    wrapDraw((dx, dy) => {
      const grad = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
      grad.addColorStop(0, light ? "rgba(70,120,135,0.22)" : "rgba(8,24,34,0.28)");
      grad.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = grad;
      g.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
    });
  }
  // Faint ripples: short, shallow arcs.
  g.lineCap = "round";
  for (let i = 0; i < 40; i++) {
    const x = rand() * size, y = rand() * size, w = 6 + rand() * 12, a = 0.05 + rand() * 0.07;
    wrapDraw((dx, dy) => {
      g.strokeStyle = `rgba(190,220,230,${a})`;
      g.lineWidth = 0.8;
      g.beginPath();
      g.moveTo(x + dx - w / 2, y + dy);
      g.quadraticCurveTo(x + dx, y + dy - 1.6, x + dx + w / 2, y + dy);
      g.stroke();
    });
  }
  return g.getImageData(0, 0, size, size);
}

function ensure(map: MlMap, id: string, add: () => void) {
  if (!map.getSource(id)) add();
}

/** Puts the chosen base on the map (and takes the others off). Safe to call again any time. */
export function applyMapBase(map: MlMap, base: MapBase, three: boolean, light: boolean) {
  if (!map.isStyleLoaded() && !map.getStyle()) return;
  const before = slotAbove(map);
  if (base === "satellite") {
    ensure(map, "atlas-sat", () =>
      map.addSource("atlas-sat", { type: "raster", tiles: [SATELLITE_TILES], tileSize: 256, maxzoom: 16, attribution: "USGS The National Map" }),
    );
    if (!map.getLayer("atlas-sat")) map.addLayer({ id: "atlas-sat", type: "raster", source: "atlas-sat", paint: { "raster-fade-duration": 150 } } as LayerSpecification, before);
  }
  if (base === "terrain" || three) {
    ensure(map, "atlas-dem", () => map.addSource("atlas-dem", { type: "raster-dem", tiles: [TERRAIN_TILES], tileSize: 256, maxzoom: 15, encoding: "terrarium" }));
  }
  if (base === "terrain") {
    if (!map.getLayer("atlas-hill"))
      map.addLayer(
        {
          id: "atlas-hill",
          type: "hillshade",
          source: "atlas-dem",
          paint: {
            // Dark maps need a brighter light side, or the hills vanish into the dark.
            "hillshade-exaggeration": light ? 0.55 : 0.75,
            "hillshade-shadow-color": light ? "#5b5246" : "#000000",
            "hillshade-highlight-color": light ? "#ffffff" : "#c9c2ae",
            "hillshade-accent-color": light ? "#6f6556" : "#2a2720",
          },
        } as LayerSpecification,
        before,
      );
  }
  // The photos have nothing over open water (the USGS sends plain white there), so water gets its
  // own layer over them: the base map's water shapes, in a deep blue with a little texture.
  if (base === "satellite") {
    if (!map.hasImage("atlas-water")) {
      const img = waterTexture();
      if (img) map.addImage("atlas-water", img, { pixelRatio: 2 });
    }
    const water = map.getStyle()?.layers.find((l) => (l as { "source-layer"?: string })["source-layer"] === "water" && l.type === "fill") as
      | (LayerSpecification & { source: string; filter?: unknown })
      | undefined;
    if (water && !map.getLayer("atlas-sat-water")) {
      const next = map.getStyle().layers[map.getStyle().layers.findIndex((l) => l.id === "atlas-sat") + 1]?.id;
      map.addLayer(
        {
          id: "atlas-sat-water",
          type: "fill",
          source: water.source,
          "source-layer": "water",
          ...(water.filter ? { filter: water.filter } : {}),
          paint: map.hasImage("atlas-water") ? { "fill-pattern": "atlas-water", "fill-antialias": true } : { "fill-color": "#1c3a4d" },
        } as LayerSpecification,
        next,
      );
    }
  }
  if (map.getLayer("atlas-sat")) map.setLayoutProperty("atlas-sat", "visibility", base === "satellite" ? "visible" : "none");
  if (map.getLayer("atlas-sat-water")) map.setLayoutProperty("atlas-sat-water", "visibility", base === "satellite" ? "visible" : "none");
  if (map.getLayer("atlas-hill")) map.setLayoutProperty("atlas-hill", "visibility", base === "terrain" ? "visible" : "none");
  // 3D: the ground raised (a separate copy of the elevation, as MapLibre wants) and the map tipped back.
  const want3d = three && base !== "map";
  if (want3d) {
    ensure(map, "atlas-dem3d", () => map.addSource("atlas-dem3d", { type: "raster-dem", tiles: [TERRAIN_TILES], tileSize: 256, maxzoom: 15, encoding: "terrarium" }));
    if (!map.getTerrain()) {
      map.setTerrain({ source: "atlas-dem3d", exaggeration: 1.4 });
      map.touchPitch.enable();
      if (map.getPitch() < 20) map.easeTo({ pitch: 55, duration: 700 });
    }
  } else if (map.getTerrain()) {
    map.setTerrain(null);
    map.touchPitch.disable();
    map.easeTo({ pitch: 0, duration: 500 });
  }
}
