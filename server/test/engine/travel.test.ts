import { DEFAULT_ASSUMPTIONS } from '@pitchmiles/shared';
import { describe, expect, it } from 'vitest';
import { leagueMatches } from '../../src/data/problems.ts';
import { basesFor, reference } from '../../src/data/reference.ts';
import { analyseSeason } from '../../src/engine/analysis.ts';
import { legCost } from '../../src/engine/co2.ts';
import { airKm, buildNetwork, haversineKm, roadKm } from '../../src/engine/distance.ts';
import { buildLegs, totalsOf } from '../../src/engine/legs.ts';
import { chooseMode } from '../../src/engine/modes.ts';
import { net } from './helpers.ts';

const a = DEFAULT_ASSUMPTIONS;

describe('distance', () => {
  it('haversine is zero for one point and matches a known distance', () => {
    expect(haversineKm({ lat: 10, lon: 10 }, { lat: 10, lon: 10 })).toBe(0);
    // Delhi to Kolkata is about 1,300 km in a straight line.
    expect(airKm(net, 'delhi', 'kolkata')).toBeGreaterThan(1250);
    expect(airKm(net, 'delhi', 'kolkata')).toBeLessThan(1350);
  });

  it('uses listed road km when a route exists, otherwise straight line times 1.3', () => {
    expect(roadKm(net, 'delhi', 'jaipur')).toBe(280);
    expect(roadKm(net, 'delhi', 'chennai')).toBeCloseTo(airKm(net, 'delhi', 'chennai') * 1.3);
  });

  it('venues in one hub (Wankhede to DY Patil) go by road with no listed route', () => {
    expect(roadKm(net, 'wankhede', 'dypatil')).toBeLessThan(40);
  });
});

describe('co2', () => {
  const dist = { airKm: 1000, roadKm: 1200 };
  it('charter is per aircraft and ignores party size', () => {
    const c = legCost('charter', dist, 0, a);
    expect(c.co2Kg).toBeCloseTo(10_700);
    expect(legCost('charter', dist, 0, { ...a, partySize: 90 }).co2Kg).toBeCloseTo(10_700);
    expect(c.hours).toBeCloseTo(1000 / 750 + 1.5);
  });
  it('radiative forcing multiplies charter CO2 by 1.9', () => {
    expect(legCost('charter', dist, 0, { ...a, radiativeForcing: true }).co2Kg).toBeCloseTo(10_700 * 1.9);
  });
  it('coach is per vehicle, two coaches per team', () => {
    expect(legCost('coach', dist, 0, a).co2Kg).toBeCloseTo(1200 * 0.9 * 2);
  });
  it('rail is per passenger', () => {
    expect(legCost('dayTrain', dist, 5, a).co2Kg).toBeCloseTo(1200 * 0.0078 * 45);
    expect(legCost('dayTrain', dist, 5, a).hours).toBe(5);
  });
});

describe('mode choice', () => {
  it('Delhi to Jaipur with 1 rest day picks the day train', () => {
    const c = chooseMode(net, 'delhi', 'jaipur', 1, a);
    expect(c.mode).toBe('dayTrain');
    expect(c.needsCoordination).toBe(true);
  });
  it('Delhi to Jaipur picks the coach when rail is switched off', () => {
    expect(chooseMode(net, 'delhi', 'jaipur', 1, { ...a, railEnabled: false }).mode).toBe('coach');
  });
  it('a day train needs at least one rest day', () => {
    expect(chooseMode(net, 'delhi', 'jaipur', 0, a).mode).toBe('coach');
  });
  it('Kolkata to Chennai picks charter', () => {
    expect(chooseMode(net, 'kolkata', 'chennai', 3, a).mode).toBe('charter');
  });
  it('an overnight train needs two rest days and the overnight switch', () => {
    expect(chooseMode(net, 'kolkata', 'guwahati', 2, a).mode).toBe('overnightTrain');
    expect(chooseMode(net, 'kolkata', 'guwahati', 1, a).mode).toBe('charter');
    expect(chooseMode(net, 'kolkata', 'guwahati', 3, { ...a, overnightTrains: false }).mode).toBe('charter');
  });
  it('a train over the hour limit is skipped', () => {
    expect(chooseMode(net, 'delhi', 'jaipur', 1, { ...a, maxTrainHours: 4 }).mode).toBe('coach');
  });
  it('baseline flies everything over 350 km and buses the rest', () => {
    expect(chooseMode(net, 'delhi', 'jaipur', 1, a, 'baseline').mode).toBe('coach');
    expect(chooseMode(net, 'kolkata', 'guwahati', 3, a, 'baseline').mode).toBe('charter');
  });
  it('staying at the same venue is no travel', () => {
    expect(chooseMode(net, 'delhi', 'delhi', 0, a)).toMatchObject({ mode: 'none', co2Kg: 0 });
  });
});

describe('legs', () => {
  const stops = [
    { date: '2025-04-01', venue: 'jaipur' },
    { date: '2025-04-03', venue: 'delhi' },
    { date: '2025-04-05', venue: 'delhi' },
    { date: '2025-04-20', venue: 'kolkata' },
  ];
  const legs = buildLegs(net, 'delhi', stops, a);

  it('runs base → matches → base, with rest days = gap − 1', () => {
    expect(legs[0]).toMatchObject({ from: 'delhi', to: 'jaipur' });
    expect(legs[1]).toMatchObject({ from: 'jaipur', to: 'delhi', restDays: 1, mode: 'dayTrain' });
    expect(legs[2]).toMatchObject({ from: 'delhi', to: 'delhi', mode: 'none' });
    expect(legs.at(-1)).toMatchObject({ from: 'kolkata', to: 'delhi', date: '2025-04-21' });
  });

  it('a gap of more than 7 days sends the team home and back', () => {
    expect(legs[3]).toMatchObject({ from: 'delhi', to: 'delhi', mode: 'none' });
    expect(legs[4]).toMatchObject({ from: 'delhi', to: 'kolkata', mode: 'charter' });
    expect(legs).toHaveLength(6);
  });

  it('totals add up and count flights and short-rest matches', () => {
    const t = totalsOf('DC', legs, stops);
    expect(t.flights).toBe(2);
    expect(t.shortRestMatches).toBe(2);
    expect(t.co2Kg).toBeCloseTo(
      legs.reduce((s, l) => s + l.co2Kg, 0),
      0,
    );
    expect(t.longestLegKm).toBeGreaterThan(1000);
  });

  it('a team with no matches has no legs', () => {
    expect(buildLegs(net, 'delhi', [], a)).toEqual([]);
  });
});

describe('mode choice: edges and guarantees', () => {
  const noRail = { ...a, railEnabled: false };
  const pair = (km: number) =>
    buildNetwork(
      [
        { id: 'x', name: 'X', city: 'X', hub: 'x', lat: 20, lon: 75 },
        { id: 'y', name: 'Y', city: 'Y', hub: 'y', lat: 22, lon: 76 },
      ],
      [{ a: 'x', b: 'y', roadKm: km, dayTrainHours: null, overnightTrainHours: null }],
    );

  it('the coach limit is inclusive', () => {
    expect(chooseMode(net, 'delhi', 'jaipur', 1, { ...noRail, maxBusKm: 280 }).mode).toBe('coach');
    expect(chooseMode(net, 'delhi', 'jaipur', 1, { ...noRail, maxBusKm: 279 }).mode).toBe('charter');
  });

  it('current practice buses up to exactly 350 km', () => {
    expect(chooseMode(pair(350), 'x', 'y', 3, a, 'baseline').mode).toBe('coach');
    expect(chooseMode(pair(351), 'x', 'y', 3, a, 'baseline').mode).toBe('charter');
  });

  it('switching rail off removes every train', () => {
    expect(chooseMode(net, 'kolkata', 'guwahati', 3, noRail).mode).toBe('charter');
  });

  it('the recommendation never emits more than today, for any pair of real venues', () => {
    const real = reference().network;
    const ids = [...real.venues.keys()];
    for (const from of ids) {
      for (const to of ids) {
        for (const rest of [0, 1, 2, 3]) {
          const rec = chooseMode(real, from, to, rest, a, 'switch').co2Kg;
          expect(rec).toBeLessThanOrEqual(chooseMode(real, from, to, rest, a, 'baseline').co2Kg);
        }
      }
    }
  });

  it('every season emits less with the recommendation than today', () => {
    const real = reference().network;
    for (const season of [2023, 2024, 2025, 2026]) {
      const run = (policy: 'baseline' | 'switch') =>
        analyseSeason(real, season, leagueMatches(season), basesFor(season), a, policy).totals.co2Kg;
      expect(run('switch')).toBeLessThan(run('baseline'));
    }
  });
});
