import { DEFAULT_ASSUMPTIONS } from '@pitchmiles/shared';
import { describe, expect, it } from 'vitest';
import { basesFor, reference } from '../../src/data/reference.ts';
import { analyseSeason } from '../../src/engine/analysis.ts';

/** Checks on the committed data/matches.json, built by scripts/build-matches.ts. */
const { matches, network } = reference();
const season = (s: number) => matches.filter((m) => m.season === s);

describe('matches.json', () => {
  it('has the expected match count per season, with the missing fixtures added', () => {
    expect([2022, 2023, 2024, 2025, 2026].map((s) => season(s).length)).toEqual([74, 74, 74, 75, 74]);
    expect(matches.filter((m) => m.source === 'manual')).toHaveLength(4);
  });

  it('tags 4 playoff matches per season, with stage names', () => {
    for (const s of [2022, 2023, 2024, 2025, 2026]) {
      const playoffs = season(s).filter((m) => m.stage === 'playoff');
      expect(playoffs).toHaveLength(4);
      expect(playoffs.map((m) => m.playoffStage)).toContain('Final');
    }
  });

  it('every team plays 14 league matches, except PBKS and DC in 2025 (the replayed match)', () => {
    for (const s of [2022, 2023, 2024, 2025, 2026]) {
      const counts = new Map<string, number>();
      for (const m of season(s).filter((x) => x.stage === 'league')) {
        for (const t of m.teams) counts.set(t, (counts.get(t) ?? 0) + 1);
      }
      for (const [team, n] of counts) {
        expect(n, `${s} ${team}`).toBe(s === 2025 && (team === 'PBKS' || team === 'DC') ? 15 : 14);
      }
    }
  });

  it('keeps no-result and abandoned matches for travel, with no winner', () => {
    const dharamsala = matches.find((m) => m.date === '2025-05-08' && m.venue === 'dharamsala');
    expect(dharamsala).toMatchObject({ resultType: 'no result', winner: null });
    const abandoned = matches.filter((m) => m.resultType === 'abandoned');
    expect(abandoned).toHaveLength(4);
    expect(abandoned.every((m) => m.winner === null)).toBe(true);
  });

  it('maps both RCB names to one franchise', () => {
    expect(season(2023).some((m) => m.teams.includes('RCB'))).toBe(true);
    expect(season(2025).some((m) => m.teams.includes('RCB'))).toBe(true);
  });

  it('marks 2022 as having no home teams, and 2025 post-suspension neutral matches as neutral', () => {
    expect(season(2022).every((m) => m.homeTeam === null)).toBe(true);
    const replay = matches.find((m) => m.date === '2025-05-24' && m.venue === 'jaipur');
    expect(replay?.teams.sort()).toEqual(['DC', 'PBKS']);
    expect(replay?.homeTeam).toBeNull();
  });

  it('gives double-header dates a 15:30 and a 19:30 slot', () => {
    const byDate = Object.groupBy(matches, (m) => m.date);
    for (const ms of Object.values(byDate)) {
      if (ms && ms.length === 2) expect(ms.map((m) => m.slot).sort()).toEqual(['15:30', '19:30']);
      if (ms && ms.length === 1) expect(ms[0].slot).toBe('19:30');
    }
  });

  it('the 2025 suspension sends teams home and back', () => {
    const s = analyseSeason(network, 2025, matches, basesFor(2025), DEFAULT_ASSUMPTIONS, 'baseline');
    const rcb = s.teams.find((t) => t.team === 'RCB');
    // RCB played on 3 May then not until 17 May at home: a leg back to base during the break.
    const homeLegs = rcb?.legs.filter(
      (l) => l.to === 'bengaluru' && l.date > '2025-05-03' && l.date < '2025-05-17',
    );
    expect(homeLegs?.length).toBeGreaterThan(0);
  });

  it('ids are unique and matches are sorted by date', () => {
    expect(new Set(matches.map((m) => m.id)).size).toBe(matches.length);
    const dates = matches.map((m) => m.date);
    expect([...dates].sort()).toEqual(dates);
  });
});
