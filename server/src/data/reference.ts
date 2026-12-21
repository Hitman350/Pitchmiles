/**
 * Loads the committed reference data from data/*.json once. Everything here is read-only and small,
 * so it is kept in memory; MongoDB holds the matches and the computed aggregates.
 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildNetwork, type Network } from '../engine/distance.ts';
import type { Match, Route, Venue } from '../engine/types.ts';

const DATA_DIR = fileURLToPath(new URL('../../../data/', import.meta.url));
const read = (name: string) => JSON.parse(readFileSync(`${DATA_DIR}${name}`, 'utf8'));

export interface Phase {
  id: number;
  from: string;
  to: string;
  reason: string;
}
export interface Blackout {
  venue: string;
  date: string;
  reason: string;
}

export type VenueRecord = Venue & { aliases: string[] };

export interface ReferenceData {
  venues: VenueRecord[];
  routes: Route[];
  network: Network;
  matches: Match[];
  homeVenues: Record<string, Record<string, string[]>>;
  franchises: Record<string, { name: string; aliases: string[] }>;
  phases: Record<string, Phase[]>;
  blackouts: Blackout[];
  /** Saved lowest-CO2 reschedules by season (scripts/optimise-seasons.ts). */
  optimised: Record<string, SavedSchedule>;
}

export interface SavedSchedule {
  seed: number;
  co2Kg: number;
  fixtures: { id: string; date: string; slot: Match['slot'] }[];
}

let cached: ReferenceData | undefined;

export function reference(): ReferenceData {
  if (cached) return cached;
  const venues: VenueRecord[] = read('venues.json').venues;
  const routes: Route[] = read('routes.json').routes;
  const home = read('home-venues.json');
  const rules = read('blackouts.json');
  cached = {
    venues,
    routes,
    network: buildNetwork(venues, routes),
    matches: read('matches.json'),
    homeVenues: home.seasons,
    franchises: home.franchises,
    phases: rules.phases,
    blackouts: rules.blackouts,
    // Optional: scripts/optimise-seasons.ts creates it, and reads this module while it runs.
    optimised: existsSync(`${DATA_DIR}optimised-schedules.json`)
      ? read('optimised-schedules.json').seasons
      : {},
  };
  return cached;
}

/** Each team's travel base for a season: its first home venue, or the bubble base in 2022. */
export function basesFor(season: number, ref: ReferenceData = reference()): Record<string, string> {
  const s = ref.homeVenues[String(season)] as Record<string, string[] | string>;
  if (!s) throw new Error(`No home venues for ${season}`);
  const bubble = (s as { bubbleBase?: string }).bubbleBase;
  return Object.fromEntries(
    Object.keys(ref.franchises).map((team) => [team, bubble ?? (s[team] as string[])[0]]),
  );
}
