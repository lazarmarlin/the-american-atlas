/**
 * The base map's water labels, with the official U.S. names (the Geographic Names Information
 * System): the Gulf of America (renamed in 2025) and Lake America (Lake Ontario, renamed in
 * August 2026). OpenStreetMap, where the map's labels come from, keeps the old names.
 */
export const WATER_RENAMES: [string, string][] = [
  ["Gulf of Mexico", "Gulf of America"],
  ["Lake Ontario", "Lake America"],
];

type MapLike = {
  getStyle: () => { layers?: { id: string; type: string; "source-layer"?: string }[] } | undefined;
  getLayoutProperty: (layer: string, name: string) => unknown;
  setLayoutProperty: (layer: string, name: string, value: unknown) => void;
};

const done = new WeakSet<object>();

/** Swap the names in every water label layer (once a map; after a style change, again). */
export function renameWaters(map: MapLike) {
  for (const layer of map.getStyle()?.layers ?? []) {
    if (layer.type !== "symbol" || (layer["source-layer"] !== "water_name" && layer["source-layer"] !== "waterway")) continue;
    const field = map.getLayoutProperty(layer.id, "text-field");
    if (!Array.isArray(field) || done.has(field)) continue;
    // The name in any of the fields the style might show.
    const name = ["coalesce", ["get", "name:en"], ["get", "name_en"], ["get", "name:latin"], ["get", "name"], ""];
    const next = ["case", ...WATER_RENAMES.flatMap(([from, to]) => [["in", from, name], to]), field];
    done.add(next);
    map.setLayoutProperty(layer.id, "text-field", next);
  }
}
