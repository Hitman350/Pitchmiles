import type { Route, Venue } from './types.ts';

const EARTH_RADIUS_KM = 6371;
/** Roads are longer than the straight line; 1.3 is a common detour factor for India. */
export const ROAD_DETOUR_FACTOR = 1.3;

export function haversineKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

/** Venues plus the curated hub-to-hub routes, indexed for quick lookups. */
export interface Network {
  venues: Map<string, Venue>;
  routes: Map<string, Route>;
}

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

export function buildNetwork(venues: Venue[], routes: Route[]): Network {
  return {
    venues: new Map(venues.map((v) => [v.id, v])),
    routes: new Map(routes.map((r) => [pairKey(r.a, r.b), r])),
  };
}

export function venueOf(net: Network, id: string): Venue {
  const v = net.venues.get(id);
  if (!v) throw new Error(`Unknown venue ${id}`);
  return v;
}

/** The listed rail/road route between two venues' hubs, if any. Venues in the same hub have none. */
export function routeBetween(net: Network, from: string, to: string): Route | undefined {
  const a = venueOf(net, from).hub;
  const b = venueOf(net, to).hub;
  return a === b ? undefined : net.routes.get(pairKey(a, b));
}

export function airKm(net: Network, from: string, to: string): number {
  return haversineKm(venueOf(net, from), venueOf(net, to));
}

/** Listed road km for the hub pair, otherwise straight-line distance times 1.3 (also within one hub). */
export function roadKm(net: Network, from: string, to: string): number {
  return routeBetween(net, from, to)?.roadKm ?? airKm(net, from, to) * ROAD_DETOUR_FACTOR;
}
