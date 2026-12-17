/**
 * Where friends who share their location with you are now (the map's friend markers), for a chat to
 * use without asking the server again: a letter's travel time, the other half of a split sky.
 */
type Spot = { lat: number; lon: number };
const spots = new Map<string, Spot>();

export function setFriendSpots(pins: { id: string; lat: number; lon: number }[]) {
  spots.clear();
  for (const pin of pins) spots.set(pin.id, { lat: pin.lat, lon: pin.lon });
}

export const friendSpot = (id: string): Spot | null => spots.get(id) ?? null;
