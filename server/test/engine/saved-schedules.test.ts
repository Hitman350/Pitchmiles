import { DEFAULT_ASSUMPTIONS, OPTIMISABLE_SEASONS } from '@pitchmiles/shared';
import { describe, expect, it } from 'vitest';
import { leagueMatches, optimisedLeagueMatches, problemFor } from '../../src/data/problems.ts';
import { basesFor, reference } from '../../src/data/reference.ts';
import { analyseSeason } from '../../src/engine/analysis.ts';
import { Schedule } from '../../src/engine/optimiser/evaluator.ts';
import { checkSchedule } from '../../src/engine/optimiser/feasibility.ts';
import { identity } from '../../src/engine/optimiser/problem.ts';

/** The saved full reschedules (data/optimised-schedules.json) are what the Overview headline shows. */
describe('saved full reschedules', () => {
  const settings = { assumptions: DEFAULT_ASSUMPTIONS, modeSwitch: true, fairnessWeight: 0 };

  for (const season of OPTIMISABLE_SEASONS) {
    it(`${season}: follows every rule of the season and adds no short rest`, () => {
      const p = problemFor(season, settings);
      const saved = reference().optimised[season];
      const slotIndex = new Map(p.slots.map((s, i) => [`${s.date} ${s.time}`, i]));
      const slotOf = Int32Array.from(
        p.fixtures.map((f) => {
          const fx = saved.fixtures.find((x) => x.id === f.id);
          return slotIndex.get(`${fx?.date} ${fx?.slot}`) ?? -1;
        }),
      );
      expect(checkSchedule(p, slotOf)).toEqual([]);

      // No worse for players than today: no more team-matches on 1 rest day than the real season.
      const shortRest = (s: Int32Array) => new Schedule(p, s).team.reduce((n, t) => n + t.shortRest, 0);
      expect(shortRest(slotOf)).toBeLessThanOrEqual(shortRest(identity(p.fixtures.length)));
    });

    it(`${season}: keeps every pairing and venue, and emits less than today and than the mode switch`, () => {
      const real = leagueMatches(season);
      const moved = optimisedLeagueMatches(season);
      expect(moved?.map((m) => [m.id, m.teams, m.venue])).toEqual(real.map((m) => [m.id, m.teams, m.venue]));

      const net = reference().network;
      const co2 = (ms: typeof real, policy: 'baseline' | 'switch') =>
        analyseSeason(net, season, ms, basesFor(season), DEFAULT_ASSUMPTIONS, policy).totals.co2Kg;
      const optimised = co2(moved ?? [], 'switch');
      expect(optimised).toBeLessThan(co2(real, 'switch'));
      expect(optimised).toBeLessThan(co2(real, 'baseline'));
    });
  }

  it('has no reschedule for the 2022 bubble season', () => {
    expect(optimisedLeagueMatches(2022)).toBeNull();
  });
});
