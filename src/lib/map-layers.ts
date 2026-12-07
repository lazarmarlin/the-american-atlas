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
type Saved = { base: MapBase; three: boolean };
function readSaved(): Saved {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Saved> | null;
    const base = MAP_BASES.some((b) => b.id === raw?.base) ? (raw!.base as MapBase) : "map";
    return { base, three: raw?.three === true };
  } catch {
    return { base: "map", three: false };
  }
}

export const useMapBase = create<Saved & { set: (next: Partial<Saved>) => void }>((setState, get) => ({
  ...(typeof window === "undefined" ? { base: "map" as MapBase, three: false } : readSaved()),
  set: (next) => {
    setState(next);
    const { base, three } = get();
    try {
      localStorage.setItem(KEY, JSON.stringify({ base, three }));
    } catch {
      // Private mode: just for now, then.
    }
  },
}));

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
