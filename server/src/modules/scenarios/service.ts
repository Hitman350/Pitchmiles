import type { ModeSwitchBody } from '@pitchmiles/shared';
import { leagueMatches } from '../../data/problems.ts';
import { basesFor, reference } from '../../data/reference.ts';
import { analyseSeason } from '../../engine/analysis.ts';

const pct = (before: number, after: number) =>
  before > 0 ? Math.round((1000 * (before - after)) / before) / 10 : 0;

/** Current practice against mode switching under the user's assumptions, per team and for the league. */
export async function modeSwitchScenario({ season, assumptions }: ModeSwitchBody) {
  const matches = leagueMatches(season);
  const { network } = reference();
  const bases = basesFor(season);
  const baseline = analyseSeason(network, season, matches, bases, assumptions, 'baseline');
  const switched = analyseSeason(network, season, matches, bases, assumptions, 'switch');

  return {
    season,
    assumptions,
    league: {
      baseline: baseline.totals,
      modeSwitch: switched.totals,
      co2SavingKg: Math.round(baseline.totals.co2Kg - switched.totals.co2Kg),
      co2SavingPct: pct(baseline.totals.co2Kg, switched.totals.co2Kg),
      railLegs: switched.teams.reduce((s, t) => s + t.legs.filter((l) => l.needsCoordination).length, 0),
    },
    teams: switched.teams.map((t) => {
      const b = baseline.teams.find((x) => x.team === t.team);
      const before = b?.totals.co2Kg ?? 0;
      return {
        team: t.team,
        baseline: b?.totals,
        modeSwitch: t.totals,
        co2SavingKg: Math.round(before - t.totals.co2Kg),
        co2SavingPct: pct(before, t.totals.co2Kg),
        modes: countModes(t.legs.map((l) => l.mode)),
      };
    }),
  };
}

function countModes(modes: string[]) {
  const out: Record<string, number> = {};
  for (const m of modes) if (m !== 'none') out[m] = (out[m] ?? 0) + 1;
  return out;
}
