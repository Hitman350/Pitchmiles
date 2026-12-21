import { buildNetwork } from '../../src/engine/distance.ts';
import type { Route, Venue } from '../../src/engine/types.ts';

/** A small hand-made network with real coordinates, for rule-by-rule checks. */
export const venues: Venue[] = [
  { id: 'delhi', name: 'Delhi', city: 'Delhi', hub: 'delhi', lat: 28.6379, lon: 77.2432 },
  { id: 'jaipur', name: 'Jaipur', city: 'Jaipur', hub: 'jaipur', lat: 26.894, lon: 75.803 },
  { id: 'kolkata', name: 'Kolkata', city: 'Kolkata', hub: 'kolkata', lat: 22.5646, lon: 88.3433 },
  { id: 'chennai', name: 'Chennai', city: 'Chennai', hub: 'chennai', lat: 13.0628, lon: 80.2793 },
  { id: 'guwahati', name: 'Guwahati', city: 'Guwahati', hub: 'guwahati', lat: 26.1445, lon: 91.7362 },
  { id: 'wankhede', name: 'Wankhede', city: 'Mumbai', hub: 'mumbai', lat: 18.9389, lon: 72.8258 },
  { id: 'dypatil', name: 'DY Patil', city: 'Navi Mumbai', hub: 'mumbai', lat: 19.042, lon: 73.027 },
];

export const routes: Route[] = [
  { a: 'delhi', b: 'jaipur', roadKm: 280, dayTrainHours: 4.5, overnightTrainHours: null },
  { a: 'kolkata', b: 'guwahati', roadKm: 1030, dayTrainHours: null, overnightTrainHours: 14 },
];

export const net = buildNetwork(venues, routes);
