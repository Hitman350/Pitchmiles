import { DEFAULT_ASSUMPTIONS } from '@pitchmiles/shared';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { problemFor } from '../../src/data/problems.ts';
import { anneal } from '../../src/engine/optimiser/anneal.ts';
import { Schedule } from '../../src/engine/optimiser/evaluator.ts';
import { checkSchedule } from '../../src/engine/optimiser/feasibility.ts';
import {
  bruteForceTour,
  floydWarshall,
  heldKarp,
  lowerBound,
} from '../../src/engine/optimiser/lowerBound.ts';
import { moveTables, proposeMove } from '../../src/engine/optimiser/moves.ts';
import { identity } from '../../src/engine/optimiser/problem.ts';
import { mulberry32 } from '../../src/engine/optimiser/rng.ts';

const settings = { assumptions: DEFAULT_ASSUMPTIONS, modeSwitch: true, fairnessWeight: 0.25 };
const p2026 = problemFor(2026, settings);
const start = () => identity(p2026.fixtures.length);

describe('rng', () => {
  it('the same seed gives the same sequence; different seeds differ', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const xs = Array.from({ length: 5 }, () => a());
    expect(Array.from({ length: 5 }, () => b())).toEqual(xs);
    expect(mulberry32(43)()).not.toBe(xs[0]);
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
  });
});

describe('feasibility checker', () => {
  it.each([2023, 2024, 2025, 2026])('the real %i schedule is feasible under its own rules', (season) => {
    const p = problemFor(season, settings);
    expect(checkSchedule(p, identity(p.fixtures.length))).toEqual([]);
  });

  it('flags a team playing twice in a day', () => {
    const p = p2026;
    // Find a double-header date and move one of a team's other matches into its free slot.
    let found = false;
    for (let s1 = 1; s1 < p.slots.length - 1 && !found; s1++) {
      const s2 = s1 + 1;
      if (p.slots[s1].day !== p.slots[s2].day) continue;
      const team = p.fixtures[s1].teams[0];
      const other = p.fixtures.findIndex(
        (f, i) => i > 0 && i !== s1 && f.teams.includes(team) && f.phase === p.slots[s2].phase,
      );
      const slotOf = start();
      [slotOf[other], slotOf[s2]] = [s2, other];
      expect(checkSchedule(p, slotOf).some((m) => m.includes('0 days between matches'))).toBe(true);
      found = true;
    }
    expect(found).toBe(true);
  });

  it('flags a moved opener, a taken slot and a phase change', () => {
    const p = problemFor(2025, settings);
    const s = identity(p.fixtures.length);
    [s[0], s[1]] = [s[1], s[0]];
    expect(checkSchedule(p, s)).toContain('The opening match moved');

    const dup = identity(p.fixtures.length);
    dup[2] = dup[3];
    expect(checkSchedule(p, dup)[0]).toMatch(/invalid or taken twice/);

    const phase = identity(p.fixtures.length);
    const last = p.fixtures.length - 1; // phase 2 (after the suspension)
    [phase[1], phase[last]] = [phase[last], phase[1]];
    expect(checkSchedule(p, phase).some((m) => m.includes('out of phase'))).toBe(true);
  });

  it('flags a venue used outside its window or on a blackout date', () => {
    const p = problemFor(2024, settings);
    const s = identity(p.fixtures.length);
    // Swap a Guwahati match (only used in mid-May 2024) with the first match of the same phase in April.
    const guwahati = p.fixtures.findIndex((f) => p.venues[f.venue] === 'guwahati');
    const early = p.slots.findIndex((sl) => sl.phase === p.fixtures[guwahati].phase);
    [s[early], s[guwahati]] = [s[guwahati], s[early]];
    expect(checkSchedule(p, s).some((m) => m.includes('unavailable'))).toBe(true);
  });
});

describe('evaluator', () => {
  it('counts the same violations as the strict checker, and delta equals a full recompute', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 2 ** 31 }), fc.integer({ min: 1, max: 30 }), (seed, steps) => {
        const rng = mulberry32(seed);
        const sch = new Schedule(p2026, start());
        const tables = moveTables(p2026);
        for (let i = 0; i < steps; i++) {
          const m = proposeMove(sch, tables, rng);
          if (m) sch.apply(m.fixtures, m.slots);
        }
        const fresh = new Schedule(p2026, sch.slotOf);
        expect(sch.cost(1000)).toBeCloseTo(fresh.cost(1000), 6);
        expect(sch.violations()).toBe(checkSchedule(p2026, sch.slotOf).length);
      }),
      { numRuns: 60 },
    );
  });

  it('undo restores the exact previous state', () => {
    const sch = new Schedule(p2026, start());
    const before = sch.cost(1000);
    const m = proposeMove(sch, moveTables(p2026), mulberry32(7));
    if (!m) throw new Error('no move');
    const undo = sch.apply(m.fixtures, m.slots);
    undo();
    expect(sch.cost(1000)).toBe(before);
    expect(Array.from(sch.slotOf)).toEqual(Array.from(start()));
  });

  it('every move keeps a permutation, keeps phases and never moves the opener', () => {
    const p = problemFor(2025, settings);
    const sch = new Schedule(p, identity(p.fixtures.length));
    const tables = moveTables(p);
    const rng = mulberry32(3);
    for (let i = 0; i < 2000; i++) {
      const m = proposeMove(sch, tables, rng);
      if (m) sch.apply(m.fixtures, m.slots);
    }
    const structural = checkSchedule(p, sch.slotOf).filter((x) => /slot|phase|opening/.test(x));
    expect(structural).toEqual([]);
  });
});

describe('annealing', () => {
  const run = (seed: number) => anneal(p2026, { seed, maxIterations: 20_000 });

  it('is deterministic for a seed', () => {
    expect(run(5).bestSlotOf).toEqual(run(5).bestSlotOf);
  });

  it('returns a feasible schedule that is never worse than the real one', () => {
    const r = run(11);
    expect(checkSchedule(p2026, Int32Array.from(r.bestSlotOf))).toEqual([]);
    expect(r.best.cost).toBeLessThanOrEqual(r.start.cost);
    expect(r.best.co2Kg).toBeGreaterThan(0);
  });

  it('a rest penalty cuts matches on 1 rest day', () => {
    const shortRest = (p: typeof p2026, slotOf: number[]) =>
      new Schedule(p, Int32Array.from(slotOf)).team.reduce((n, t) => n + t.shortRest, 0);
    const free = anneal(p2026, { seed: 3, maxIterations: 60_000 });
    const pRest = problemFor(2026, { ...settings, restPriority: 'protect' });
    const rested = anneal(pRest, { seed: 3, maxIterations: 60_000 });
    expect(shortRest(pRest, rested.bestSlotOf)).toBeLessThan(shortRest(p2026, free.bestSlotOf));
  });

  it('reports progress', () => {
    const seen: number[] = [];
    anneal(p2026, {
      seed: 1,
      maxIterations: 3000,
      progressEvery: 1000,
      onProgress: (x) => seen.push(x.iteration),
    });
    expect(seen).toEqual([1000, 2000, 3000]);
  });
});

describe('lower bound', () => {
  it('Held-Karp matches brute force on small random cases', () => {
    fc.assert(
      fc.property(
        fc.array(fc.array(fc.integer({ min: 1, max: 100 }), { minLength: 6, maxLength: 6 }), {
          minLength: 6,
          maxLength: 6,
        }),
        (m) => {
          const d = floydWarshall(m.map((row, i) => row.map((x, j) => (i === j ? 0 : x))));
          expect(heldKarp(d, 0, [1, 2, 3, 4, 5])).toBeCloseTo(bruteForceTour(d, 0, [1, 2, 3, 4, 5]));
        },
      ),
      { numRuns: 30 },
    );
  });

  it('Floyd-Warshall makes the matrix obey the triangle inequality', () => {
    const d = floydWarshall([
      [0, 10, 1],
      [10, 0, 1],
      [1, 1, 0],
    ]);
    expect(d[0][1]).toBe(2);
  });

  it('is below the real and the optimised CO2', () => {
    const lb = lowerBound(p2026);
    const r = anneal(p2026, { seed: 2, maxIterations: 10_000 });
    expect(lb.total).toBeGreaterThan(0);
    expect(lb.total).toBeLessThanOrEqual(r.best.co2Kg);
    expect(lb.perTeam).toHaveLength(10);
  });
});
