import type { Assumptions } from '@pitchmiles/shared';
import type { Network } from '../distance.ts';
import { AMPLE_REST, BREAK_DAYS } from '../legs.ts';
import { chooseMode, type ModePolicy } from '../modes.ts';
import { dayNumber, type Match } from '../types.ts';

/** Rest-day buckets in the leg-cost table: 0, 1, 2 and 3 or more. */
export const REST_BUCKETS = 4;

export interface Slot {
  date: string;
  day: number;
  time: '15:30' | '19:30';
  phase: number;
}

export interface Fixture {
  id: string;
  venue: number;
  teams: [number, number];
  /** Index of the home team, or −1 for a neutral match. */
  home: number;
  /** The slot it was played in. */
  originalSlot: number;
  phase: number;
}

/**
 * Everything the optimiser needs for one season, as flat arrays indexed by number for speed.
 * Built once from the real league schedule; every rule value is taken from that schedule,
 * so the real schedule is always feasible under the same rules.
 */
export interface SeasonProblem {
  season: number;
  teams: string[];
  venues: string[];
  slots: Slot[];
  fixtures: Fixture[];
  /** Base venue index per team. */
  bases: number[];
  /** Smallest real gap in days between a team's consecutive matches. */
  minTeamGap: number;
  /** Smallest real gap in days between matches at each venue (0 when a venue hosted once). */
  venueMinGap: number[];
  /** allowed[venue * slots + slot]: the venue is in its real date window and not blacked out. */
  allowed: Uint8Array;
  /** The fixture played first (the champion's opener) stays in slot 0. */
  pinnedFixture: number;
  /** Longest real run of consecutive away (or neutral) matches for any team. */
  maxAwayRun: number;
  /** co2[(from * V + to) * 4 + bucket] and km[...]: cost of one team's leg. */
  co2: Float64Array;
  km: Float64Array;
  cluster: number[];
  fairnessWeight: number;
  /** CO2-equivalent kg added per team-match on 1 rest day beyond shortRestFree; 0 means short rest is free. */
  shortRestPenaltyKg: number;
  /** Team-matches on 1 rest day that cost nothing (e.g. the real season's count: "no worse than today"). */
  shortRestFree: number;
}

export interface ProblemInput {
  season: number;
  league: Match[];
  network: Network;
  bases: Record<string, string>;
  phases: { id: number; from: string; to: string }[];
  blackouts: { venue: string; date: string }[];
  assumptions: Assumptions;
  policy: ModePolicy;
  fairnessWeight: number;
  shortRestPenaltyKg?: number;
  shortRestFree?: number;
  /** Venue id to cluster label, used by the road-trip move. */
  clusters?: Record<string, number>;
}

const byPlayOrder = (x: Match, y: Match) => x.date.localeCompare(y.date) || x.slot.localeCompare(y.slot);

export function buildProblem(input: ProblemInput): SeasonProblem {
  const league = [...input.league].sort(byPlayOrder);
  if (league.some((m) => m.stage !== 'league' || m.season !== input.season)) {
    throw new Error('buildProblem takes league matches of one season only');
  }

  const teams = [...new Set(league.flatMap((m) => m.teams))].sort();
  const baseIds = teams.map((t) => input.bases[t]);
  const venues = [...new Set([...league.map((m) => m.venue), ...baseIds])].sort();
  const vIndex = new Map(venues.map((v, i) => [v, i]));
  const tIndex = new Map(teams.map((t, i) => [t, i]));

  const phaseOf = (date: string) => {
    const p = input.phases.find((ph) => date >= ph.from && date <= ph.to);
    if (!p) throw new Error(`Date ${date} is in no phase for ${input.season}`);
    return p.id;
  };

  const slots: Slot[] = league.map((m) => ({
    date: m.date,
    day: dayNumber(m.date),
    time: m.slot,
    phase: phaseOf(m.date),
  }));
  const fixtures: Fixture[] = league.map((m, i) => ({
    id: m.id,
    venue: vIndex.get(m.venue) as number,
    teams: [tIndex.get(m.teams[0]) as number, tIndex.get(m.teams[1]) as number],
    home: m.homeTeam ? (tIndex.get(m.homeTeam) as number) : -1,
    originalSlot: i,
    phase: slots[i].phase,
  }));

  // Rule values from the real schedule.
  const minGap = (days: number[]) => {
    let g = Number.POSITIVE_INFINITY;
    for (let i = 1; i < days.length; i++) g = Math.min(g, days[i] - days[i - 1]);
    return g;
  };
  const teamDays = teams.map((_, t) =>
    fixtures.filter((f) => f.teams.includes(t)).map((f) => slots[f.originalSlot].day),
  );
  const minTeamGap = Math.min(...teamDays.map(minGap));
  const venueDays = venues.map((_, v) =>
    fixtures.filter((f) => f.venue === v).map((f) => slots[f.originalSlot].day),
  );
  const venueMinGap = venueDays.map((d) => (d.length > 1 ? minGap(d) : 0));

  const blocked = new Set(input.blackouts.map((b) => `${b.venue}|${b.date}`));
  const allowed = new Uint8Array(venues.length * slots.length);
  venues.forEach((venue, v) => {
    const days = venueDays[v];
    slots.forEach((s, si) => {
      const inWindow = days.length > 0 && s.day >= days[0] && s.day <= days[days.length - 1];
      allowed[v * slots.length + si] = inWindow && !blocked.has(`${venue}|${s.date}`) ? 1 : 0;
    });
  });

  const V = venues.length;
  const co2 = new Float64Array(V * V * REST_BUCKETS);
  const km = new Float64Array(V * V * REST_BUCKETS);
  for (let a = 0; a < V; a++) {
    for (let b = 0; b < V; b++) {
      for (let r = 0; r < REST_BUCKETS; r++) {
        const c = chooseMode(input.network, venues[a], venues[b], r, input.assumptions, input.policy);
        co2[(a * V + b) * REST_BUCKETS + r] = c.co2Kg;
        km[(a * V + b) * REST_BUCKETS + r] = c.km;
      }
    }
  }

  const problem: SeasonProblem = {
    season: input.season,
    teams,
    venues,
    slots,
    fixtures,
    bases: baseIds.map((b) => vIndex.get(b) as number),
    minTeamGap,
    venueMinGap,
    allowed,
    pinnedFixture: 0,
    maxAwayRun: 0,
    co2,
    km,
    cluster: venues.map((v) => input.clusters?.[v] ?? 0),
    fairnessWeight: input.fairnessWeight,
    shortRestPenaltyKg: input.shortRestPenaltyKg ?? 0,
    shortRestFree: input.shortRestFree ?? 0,
  };
  problem.maxAwayRun = Math.max(
    ...teams.map((_, t) => awayRuns(problem, t, identity(fixtures.length)).longest),
  );
  return problem;
}

export const identity = (n: number) => Int32Array.from({ length: n }, (_, i) => i);

/** A team's fixtures in play order under an assignment (slotOf[fixture] = slot). */
export function teamOrder(p: SeasonProblem, team: number, slotOf: Int32Array): number[] {
  return p.fixtures
    .map((_, i) => i)
    .filter((i) => p.fixtures[i].teams[0] === team || p.fixtures[i].teams[1] === team)
    .sort((x, y) => slotOf[x] - slotOf[y]);
}

export function awayRuns(p: SeasonProblem, team: number, slotOf: Int32Array) {
  let run = 0;
  let longest = 0;
  for (const f of teamOrder(p, team, slotOf)) {
    run = p.fixtures[f].home === team ? 0 : run + 1;
    longest = Math.max(longest, run);
  }
  return { longest };
}

export const restBucket = (gapDays: number) => Math.min(Math.max(gapDays - 1, 0), AMPLE_REST);
export { BREAK_DAYS };
