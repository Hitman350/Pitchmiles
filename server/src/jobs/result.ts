import { leagueMatches, type ProblemSettings, problemFor } from '../data/problems.ts';
import { basesFor, reference } from '../data/reference.ts';
import { analyseSeason } from '../engine/analysis.ts';
import { round } from '../engine/legs.ts';
import type { AnnealResult } from '../engine/optimiser/anneal.ts';
import { lowerBound } from '../engine/optimiser/lowerBound.ts';
import { standardDeviation } from '../engine/stats.ts';
import type { Match } from '../engine/types.ts';

/** Cloud Carbon Footprint coefficients: average watts per vCPU and data-centre PUE. */
export const CPU_WATTS = 3.5;
export const PUE = 1.135;
/** Grid intensity of the Singapore region the API runs in (Our World in Data, 2025). */
export const GRID_G_PER_KWH = 497;

/** Upper bound: process.cpuUsage() is process-wide, so it includes any API work done at the same time. */
export const computeCo2G = (cpuSeconds: number) =>
  (cpuSeconds / 3600) * (CPU_WATTS / 1000) * PUE * GRID_G_PER_KWH;

export interface OptimisedFixture {
  id: string;
  date: string;
  slot: string;
  venue: string;
  teams: [string, string];
  homeTeam: string | null;
  originalDate: string;
  originalSlot: string;
}

/** Everything the before-vs-after scorecard shows: travel, rest and fairness. */
const totalsOf = (a: ReturnType<typeof analyseSeason>) => ({
  ...a.totals,
  cvKm: a.fairness.cvKm,
  kmGap: a.fairness.kmGap,
  meanRestDifference: a.fairness.meanRestDifference,
  shortRestMatches: a.teams.reduce((s, t) => s + t.totals.shortRestMatches, 0),
});

/**
 * Turns per-seed annealing results into a stored run: the best schedule as a fixture list,
 * original / mode-switched / optimised totals for the league stage, per-team savings, the lower bound
 * and the spread across seeds.
 */
export function buildRunResult(
  season: number,
  settings: ProblemSettings,
  seeds: AnnealResult[],
  cpuSeconds: number,
) {
  const p = problemFor(season, settings);
  const league = leagueMatches(season);
  const best = seeds.reduce((b, s) => (s.best.cost < b.best.cost ? s : b));

  const fixtures: OptimisedFixture[] = league
    .map((m) => {
      const i = p.fixtures.findIndex((f) => f.id === m.id);
      const slot = p.slots[best.bestSlotOf[i]];
      return {
        id: m.id,
        date: slot.date,
        slot: slot.time,
        venue: m.venue,
        teams: m.teams,
        homeTeam: m.homeTeam,
        originalDate: m.date,
        originalSlot: m.slot,
      };
    })
    .sort((x, y) => x.date.localeCompare(y.date) || x.slot.localeCompare(y.slot));

  const optimisedMatches: Match[] = league.map((m) => {
    const f = fixtures.find((x) => x.id === m.id) as OptimisedFixture;
    return { ...m, date: f.date, slot: f.slot as Match['slot'] };
  });

  const { network } = reference();
  const bases = basesFor(season);
  const a = settings.assumptions;
  const original = analyseSeason(network, season, league, bases, a, 'baseline');
  const switched = analyseSeason(network, season, league, bases, a, 'switch');
  const optimised = analyseSeason(
    network,
    season,
    optimisedMatches,
    bases,
    a,
    settings.modeSwitch ? 'switch' : 'baseline',
  );

  const lb = lowerBound(p).total;
  const co2s = seeds.map((s) => s.best.co2Kg);
  const mean = co2s.reduce((s, x) => s + x, 0) / co2s.length;

  return {
    best: { seed: best.seed, accepted: best.accepted, fixtures },
    comparison: {
      original: totalsOf(original),
      modeSwitched: totalsOf(switched),
      optimised: totalsOf(optimised),
      modeSwitchSavingPct: round(
        (100 * (original.totals.co2Kg - switched.totals.co2Kg)) / original.totals.co2Kg,
      ),
      reorderSavingPct: round(
        (100 * (switched.totals.co2Kg - optimised.totals.co2Kg)) / switched.totals.co2Kg,
      ),
      totalSavingPct: round((100 * (original.totals.co2Kg - optimised.totals.co2Kg)) / original.totals.co2Kg),
    },
    perTeam: optimised.teams.map((t) => {
      const o = original.teams.find((x) => x.team === t.team);
      const s = switched.teams.find((x) => x.team === t.team);
      return {
        team: t.team,
        originalCo2Kg: o?.totals.co2Kg ?? 0,
        modeSwitchedCo2Kg: s?.totals.co2Kg ?? 0,
        optimisedCo2Kg: t.totals.co2Kg,
        originalKm: o?.totals.km ?? 0,
        optimisedKm: t.totals.km,
        savingKg: round((o?.totals.co2Kg ?? 0) - t.totals.co2Kg),
      };
    }),
    lowerBoundKg: round(lb),
    gapPct: round((100 * (best.best.co2Kg - lb)) / lb),
    seeds: seeds.map((s) => ({
      seed: s.seed,
      co2Kg: round(s.best.co2Kg),
      cvKm: round(s.best.cvKm, 3),
      softBreaches: s.best.softBreaches,
      startCo2Kg: round(s.start.co2Kg),
      accepted: s.accepted,
    })),
    seedStats: {
      meanCo2Kg: round(mean),
      sdCo2Kg: round(standardDeviation(co2s)),
      min: round(Math.min(...co2s)),
      max: round(Math.max(...co2s)),
    },
    cpuSeconds: round(cpuSeconds, 2),
    computeCo2G: round(computeCo2G(cpuSeconds), 4),
  };
}

export type RunResult = ReturnType<typeof buildRunResult>;
