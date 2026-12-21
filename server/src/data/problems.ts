import { type Assumptions, DEFAULT_ASSUMPTIONS, type RestPriority } from '@pitchmiles/shared';
import { type ClusterResult, clusterVenues } from '../engine/clustering.ts';
import { Schedule } from '../engine/optimiser/evaluator.ts';
import { buildProblem, identity, type SeasonProblem } from '../engine/optimiser/problem.ts';
import type { Match } from '../engine/types.ts';
import { basesFor, reference } from './reference.ts';

/** Venues used from 2023 on: the 2022-only Mumbai and Pune grounds would only add noise. */
export function clusterVenueIds(): string[] {
  return [
    ...new Set(
      reference()
        .matches.filter((m) => m.season >= 2023)
        .map((m) => m.venue),
    ),
  ].sort();
}

let clusterCache: ClusterResult | undefined;
/** Venue clusters with the default assumptions (they seed the optimiser's road-trip move). */
export function venueClusters(): ClusterResult {
  clusterCache ??= clusterVenues(reference().network, clusterVenueIds(), DEFAULT_ASSUMPTIONS);
  return clusterCache;
}

export interface ProblemSettings {
  assumptions: Assumptions;
  modeSwitch: boolean;
  fairnessWeight: number;
  /** How hard to avoid team-matches on 1 rest day. Omitted means 'off'. */
  restPriority?: RestPriority;
}

/**
 * CO2-equivalent charge per team-match on 1 rest day. 'balanced' charges only for short rest beyond the real
 * season's count ("no worse than today"); 'protect' charges for every one. Tested: lower charges overshoot the
 * real count, and a hard cap traps the search.
 */
const SHORT_REST_PENALTY_KG = 20_000;

/** Team-matches played on 1 rest day (or fewer) in a schedule. */
export function shortRestCount(p: SeasonProblem, slotOf: ArrayLike<number>): number {
  return new Schedule(p, Int32Array.from(slotOf)).shortRest();
}

export function leagueMatches(season: number) {
  return reference().matches.filter((m) => m.season === season && m.stage === 'league');
}

/**
 * The season's league matches moved to the saved lowest-CO2 reschedule (same pairings and venues,
 * new dates and slots), or null if no reschedule is saved for that season (2022, the bubble).
 */
export function optimisedLeagueMatches(season: number): Match[] | null {
  const saved = reference().optimised[season];
  if (!saved) return null;
  const at = new Map(saved.fixtures.map((f) => [f.id, f]));
  return leagueMatches(season).map((m) => {
    const f = at.get(m.id);
    if (!f) throw new Error(`Saved reschedule for ${season} is missing fixture ${m.id}`);
    return { ...m, date: f.date, slot: f.slot };
  });
}

export function problemFor(season: number, s: ProblemSettings): SeasonProblem {
  const ref = reference();
  const p = buildProblem({
    season,
    league: leagueMatches(season),
    network: ref.network,
    bases: basesFor(season),
    phases: ref.phases[String(season)],
    blackouts: ref.blackouts,
    assumptions: s.assumptions,
    policy: s.modeSwitch ? 'switch' : 'baseline',
    fairnessWeight: s.fairnessWeight,
    clusters: venueClusters().labels,
  });
  const priority = s.restPriority ?? 'off';
  if (priority !== 'off') p.shortRestPenaltyKg = SHORT_REST_PENALTY_KG;
  if (priority === 'balanced') p.shortRestFree = shortRestCount(p, identity(p.fixtures.length));
  return p;
}
