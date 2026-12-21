import type { Assumptions, Leg, TeamId, TeamSeasonTotals } from '@pitchmiles/shared';
import type { Network } from './distance.ts';
import { coefficientOfVariation, maxMinRatio, meanRestDifference, rankDescending } from './fairness.ts';
import { buildLegs, round, type TeamStop, totalsOf } from './legs.ts';
import type { ModePolicy } from './modes.ts';
import { dayNumber, type Match } from './types.ts';

export interface TeamSeason {
  team: TeamId;
  base: string;
  legs: Leg[];
  totals: TeamSeasonTotals;
}

export interface SeasonAnalysis {
  season: number;
  policy: ModePolicy;
  teams: TeamSeason[];
  totals: { km: number; hours: number; co2Kg: number; flights: number };
  fairness: {
    cvKm: number;
    maxMinKmRatio: number;
    meanRestDifference: number;
    mostBurdened: TeamId;
    leastBurdened: TeamId;
    kmGap: number;
  };
  ranks: Record<string, number>;
}

/** Matches in play order: by date, then the 15:30 slot before 19:30. */
export function sortMatches<T extends Pick<Match, 'date' | 'slot'>>(matches: T[]): T[] {
  return [...matches].sort((x, y) => x.date.localeCompare(y.date) || x.slot.localeCompare(y.slot));
}

export function teamStops(matches: Match[], team: string): TeamStop[] {
  return sortMatches(matches.filter((m) => m.teams.includes(team))).map((m) => ({
    date: m.date,
    venue: m.venue,
  }));
}

/** Travel, totals and fairness for every team in one season (league and playoffs). */
export function analyseSeason(
  net: Network,
  season: number,
  matches: Match[],
  bases: Record<string, string>,
  a: Assumptions,
  policy: ModePolicy = 'baseline',
): SeasonAnalysis {
  const seasonMatches = sortMatches(matches.filter((m) => m.season === season));
  const teamIds = [...new Set(seasonMatches.flatMap((m) => m.teams))].sort() as TeamId[];

  const teams: TeamSeason[] = teamIds.map((team) => {
    const base = bases[team];
    if (!base) throw new Error(`No base for ${team} in ${season}`);
    const stops = teamStops(seasonMatches, team);
    const legs = buildLegs(net, base, stops, a, policy);
    return { team, base, legs, totals: totalsOf(team, legs, stops) };
  });

  const km = Object.fromEntries(teams.map((t) => [t.team, t.totals.km])) as Record<TeamId, number>;
  const kms = teams.map((t) => t.totals.km);
  const byKm = [...teams].sort((x, y) => y.totals.km - x.totals.km);

  return {
    season,
    policy,
    teams,
    totals: {
      km: round(kms.reduce((s, x) => s + x, 0)),
      hours: round(teams.reduce((s, t) => s + t.totals.hours, 0)),
      co2Kg: round(teams.reduce((s, t) => s + t.totals.co2Kg, 0)),
      flights: teams.reduce((s, t) => s + t.totals.flights, 0),
    },
    fairness: {
      cvKm: round(coefficientOfVariation(kms), 3),
      maxMinKmRatio: round(maxMinRatio(kms), 2),
      meanRestDifference: round(meanRestDifference(restPairs(seasonMatches)), 2),
      mostBurdened: byKm[0].team,
      leastBurdened: byKm[byKm.length - 1].team,
      kmGap: round(byKm[0].totals.km - byKm[byKm.length - 1].totals.km),
    },
    ranks: rankDescending(km),
  };
}

/** Each team's rest days before each match; null for a team's first match. */
export function restPairs(sorted: Pick<Match, 'date' | 'teams'>[]) {
  const lastDay = new Map<string, number>();
  return sorted.map((m) => {
    const day = dayNumber(m.date);
    const rest = m.teams.map((t) => {
      const prev = lastDay.get(t);
      lastDay.set(t, day);
      return prev == null ? null : day - prev - 1;
    });
    return { restA: rest[0], restB: rest[1] };
  });
}
