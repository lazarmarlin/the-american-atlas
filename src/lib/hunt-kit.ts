/** The kit you own (tripod, telephoto…), as last heard from the server: read by the camera's dice. */
let owned = new Set<string>();

export function setOwnedKit(kit: string[]) {
  owned = new Set(kit);
}

export const hasKit = (kind: string) => owned.has(kind);
