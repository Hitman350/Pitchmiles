import { DEFAULT_ASSUMPTIONS } from '@pitchmiles/shared';
import { describe, expect, it } from 'vitest';
import { basesFor, reference } from '../../src/data/reference.ts';
import { analyseSeason, restPairs } from '../../src/engine/analysis.ts';
import { clusterVenues, exactPam, randIndex, silhouette } from '../../src/engine/clustering.ts';
import {
  coefficientOfVariation,
  maxMinRatio,
  meanRestDifference,
  rankDescending,
} from '../../src/engine/fairness.ts';
import { canonicalJson, settingsHash } from '../../src/jobs/settingsHash.ts';
import { net } from './helpers.ts';

describe('fairness', () => {
  it('CV is 0 for equal values and matches a hand calculation', () => {
    expect(coefficientOfVariation([5, 5, 5])).toBe(0);
    // mean 2, population sd 1 → CV 0.5
    expect(coefficientOfVariation([1, 3])).toBeCloseTo(0.5);
    expect(coefficientOfVariation([])).toBe(0);
  });
  it('max-to-min ratio', () => {
    expect(maxMinRatio([2, 4, 8])).toBe(4);
  });
  it('mean rest difference skips first matches', () => {
    expect(
      meanRestDifference([
        { restA: null, restB: 2 },
        { restA: 1, restB: 4 },
        { restA: 2, restB: 2 },
      ]),
    ).toBe(1.5);
  });
  it('ranks 1 for the largest; ties share a rank', () => {
    expect(rankDescending({ A: 10, B: 30, C: 10 })).toEqual({ A: 2, B: 1, C: 2 });
  });
  it('rest pairs follow each team through the season', () => {
    const pairs = restPairs([
      { date: '2025-04-01', teams: ['A', 'B'] },
      { date: '2025-04-04', teams: ['A', 'C'] },
      { date: '2025-04-05', teams: ['B', 'C'] },
    ]);
    expect(pairs).toEqual([
      { restA: null, restB: null },
      { restA: 2, restB: null },
      { restA: 3, restB: 0 },
    ]);
  });
});

describe('clustering', () => {
  it('silhouette is high for two well-separated groups', () => {
    const d = [
      [0, 1, 10, 10],
      [1, 0, 10, 10],
      [10, 10, 0, 1],
      [10, 10, 1, 0],
    ];
    expect(silhouette(d, [0, 0, 1, 1])).toBeCloseTo(0.9);
    expect(exactPam(d, 2).labels).toSatisfy((l: number[]) => l[0] === l[1] && l[2] === l[3] && l[0] !== l[2]);
  });
  it('Rand index is 1 for the same partition under different labels', () => {
    expect(randIndex([0, 0, 1], [1, 1, 0])).toBe(1);
  });
  it('clusters the small network so Delhi and Jaipur are together and PAM agrees in part', () => {
    const r = clusterVenues(
      net,
      ['delhi', 'jaipur', 'kolkata', 'guwahati', 'chennai', 'wankhede'],
      DEFAULT_ASSUMPTIONS,
    );
    expect(r.labels.delhi).toBe(r.labels.jaipur);
    expect(r.k).toBeGreaterThanOrEqual(2);
    expect(r.pam.randIndexVsHierarchical).toBeGreaterThan(0.5);
    expect(r.dendrogram.children).toHaveLength(2);
  });
});

describe('season analysis on the real data', () => {
  const ref = reference();
  it('2025 ranks RCB most burdened and SRH least, as Wisden did', () => {
    const s = analyseSeason(ref.network, 2025, ref.matches, basesFor(2025), DEFAULT_ASSUMPTIONS, 'baseline');
    expect(s.fairness.mostBurdened).toBe('RCB');
    expect(s.fairness.leastBurdened).toBe('SRH');
    expect(s.teams).toHaveLength(10);
  });
  it('mode switching never raises CO2', () => {
    for (const season of [2022, 2023, 2024, 2025, 2026]) {
      const base = analyseSeason(
        ref.network,
        season,
        ref.matches,
        basesFor(season),
        DEFAULT_ASSUMPTIONS,
        'baseline',
      );
      const sw = analyseSeason(
        ref.network,
        season,
        ref.matches,
        basesFor(season),
        DEFAULT_ASSUMPTIONS,
        'switch',
      );
      expect(sw.totals.co2Kg).toBeLessThanOrEqual(base.totals.co2Kg);
    }
  });
});

describe('settings hash', () => {
  it('ignores key order', () => {
    expect(settingsHash({ a: 1, b: { c: 2, d: 3 } }, [1, 2])).toBe(
      settingsHash({ b: { d: 3, c: 2 }, a: 1 }, [1, 2]),
    );
  });
  it('changes with any value or the seed list', () => {
    const h = settingsHash({ a: 1 }, [1, 2]);
    expect(settingsHash({ a: 2 }, [1, 2])).not.toBe(h);
    expect(settingsHash({ a: 1 }, [1, 3])).not.toBe(h);
  });
  it('canonical JSON sorts nested keys', () => {
    expect(canonicalJson({ b: [{ z: 1, y: 2 }], a: null })).toBe('{"a":null,"b":[{"y":2,"z":1}]}');
  });
});
