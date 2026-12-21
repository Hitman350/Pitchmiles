import { setTimeout as sleep } from 'node:timers/promises';
import { DEFAULT_ASSUMPTIONS } from '@pitchmiles/shared';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.ts';
import { leagueMatches } from '../../src/data/problems.ts';
import { basesFor, reference } from '../../src/data/reference.ts';
import { seed } from '../../src/data/seed.ts';
import { connectDb, disconnectDb } from '../../src/db/connect.ts';
import { JobModel, MatchModel } from '../../src/db/models.ts';
import { analyseSeason } from '../../src/engine/analysis.ts';
import { startRunner } from '../../src/jobs/runner.ts';
import { logger } from '../../src/logger.ts';
import { csvCell } from '../../src/modules/optimisations/service.ts';

const ORIGIN = 'http://localhost:5173';
let mongo: MongoMemoryServer;
const app = () => createApp({ corsOrigins: [ORIGIN], isProduction: true });

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await connectDb(mongo.getUri('pitchmiles-test'));
  await seed();
});

afterAll(async () => {
  await disconnectDb();
  await mongo.stop();
});

describe('health', () => {
  it('liveness and readiness are up', async () => {
    const a = app();
    expect((await request(a).get('/healthz')).body).toEqual({ status: 'ok' });
    const ready = await request(a).get('/readyz');
    expect(ready.status).toBe(200);
    expect(ready.body.database).toBe(true);
  });
});

describe('cross-cutting', () => {
  it('sets a request id and security headers, and hides x-powered-by', async () => {
    const res = await request(app()).get('/healthz').set('Origin', ORIGIN);
    expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['access-control-allow-origin']).toBe(ORIGIN);
  });

  it('does not allow other origins', async () => {
    const res = await request(app()).get('/healthz').set('Origin', 'https://evil.example');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('unknown routes are 404 in the standard error shape', async () => {
    const res = await request(app()).get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('invalid JSON is 400 and an oversized body is 413', async () => {
    const bad = await request(app())
      .post('/api/scenarios/mode-switch')
      .set('Content-Type', 'application/json')
      .send('{"season":');
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('INVALID_JSON');
    const big = await request(app())
      .post('/api/scenarios/mode-switch')
      .send({ season: 2025, pad: 'x'.repeat(11_000) });
    expect(big.status).toBe(413);
  });
});

describe('seeding', () => {
  it('is idempotent', async () => {
    const before = await MatchModel.countDocuments();
    await seed();
    expect(await MatchModel.countDocuments()).toBe(before);
    expect(before).toBe(371);
  });

  it('stores the saved full reschedule on every league match of 2023 to 2026', async () => {
    const saved = reference().optimised['2025'].fixtures[0];
    const m = await MatchModel.findById(saved.id).lean();
    expect(m?.rescheduled).toEqual({ date: saved.date, slot: saved.slot });
    expect(
      await MatchModel.countDocuments({
        season: mongoose.trusted({ $gte: 2023 }),
        stage: 'league',
        rescheduled: null,
      }),
    ).toBe(0);
    expect(
      await MatchModel.countDocuments({ stage: 'playoff', rescheduled: mongoose.trusted({ $ne: null }) }),
    ).toBe(0);
  });
});

describe('seasons', () => {
  it('lists every season with totals and ranks', async () => {
    const res = await request(app()).get('/api/seasons');
    expect(res.status).toBe(200);
    expect(res.body.seasons.map((s: { season: number }) => s.season)).toEqual([2022, 2023, 2024, 2025, 2026]);
    expect(res.body.seasons[0].bubble).toBe(true);
    expect(res.body.ranks['2025'].CSK).toBe(1);
  });

  it('gives one season with a team ranking', async () => {
    const res = await request(app()).get('/api/seasons/2025');
    expect(res.status).toBe(200);
    expect(res.body.teams).toHaveLength(10);
    expect(res.body.teams[0].team).toBe('CSK');
    expect(res.body.fairness.mostBurdened).toBe('CSK');
    expect(res.body.totals.modeSwitch.co2Kg).toBeLessThan(res.body.totals.baseline.co2Kg);
  });

  it('counts league matches only, because playoff travel depends on results', async () => {
    const res = await request(app()).get('/api/seasons/2025');
    const league = analyseSeason(
      reference().network,
      2025,
      leagueMatches(2025),
      basesFor(2025),
      DEFAULT_ASSUMPTIONS,
      'baseline',
    );
    expect(res.body.totals.baseline.km).toBeCloseTo(league.totals.km, 0);
    expect(res.body.fairness.mostBurdened).toBe(league.fairness.mostBurdened);
  });

  it('serves the saved full reschedule, except for the 2022 bubble', async () => {
    const res = await request(app()).get('/api/seasons');
    const byYear = Object.fromEntries(
      res.body.seasons.map((s: { season: number }) => [s.season, s]),
    ) as Record<number, { baseline: { co2Kg: number }; optimised: { co2Kg: number } | null }>;
    expect(byYear[2022].optimised).toBeNull();
    for (const season of [2023, 2024, 2025, 2026]) {
      expect(byYear[season].optimised?.co2Kg).toBeLessThan(byYear[season].baseline.co2Kg);
    }
  });

  it('rejects a season outside 2022 to 2026', async () => {
    const res = await request(app()).get('/api/seasons/2019');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('teams', () => {
  it('returns legs and venue coordinates', async () => {
    const res = await request(app()).get('/api/teams/RCB/seasons/2025');
    expect(res.status).toBe(200);
    expect(res.body.legs.length).toBeGreaterThan(14);
    expect(res.body.legs[0]).toHaveProperty('baselineMode');
    expect(res.body.venues.some((v: { id: string }) => v.id === 'bengaluru')).toBe(true);
  });

  it('rejects an unknown team', async () => {
    expect((await request(app()).get('/api/teams/XYZ/seasons/2025')).status).toBe(400);
  });
});

describe('mode-switch scenario', () => {
  it('compares current practice with mode switching', async () => {
    const res = await request(app()).post('/api/scenarios/mode-switch').send({ season: 2025 });
    expect(res.status).toBe(200);
    expect(res.body.league.co2SavingPct).toBeGreaterThan(0);
    expect(res.body.teams).toHaveLength(10);
    expect(res.body.assumptions.partySize).toBe(45);
  });

  it('turning rail off lowers the saving', async () => {
    const on = await request(app()).post('/api/scenarios/mode-switch').send({ season: 2025 });
    const off = await request(app())
      .post('/api/scenarios/mode-switch')
      .send({ season: 2025, assumptions: { railEnabled: false } });
    expect(off.body.league.co2SavingPct).toBeLessThan(on.body.league.co2SavingPct);
  });

  it('rejects a party size outside 10 to 100 with field details', async () => {
    const res = await request(app())
      .post('/api/scenarios/mode-switch')
      .send({ season: 2025, assumptions: { partySize: 5 } });
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body.error.details)).toContain('partySize');
  });

  it('rejects unknown keys and operator injection', async () => {
    expect(
      (await request(app()).post('/api/scenarios/mode-switch').send({ season: 2025, extra: 1 })).status,
    ).toBe(400);
    expect(
      (
        await request(app())
          .post('/api/scenarios/mode-switch')
          .send({ season: { $gt: 0 } })
      ).status,
    ).toBe(400);
  });

  it('rate-limits to 30 a minute', async () => {
    const a = app();
    for (let i = 0; i < 30; i++) await request(a).post('/api/scenarios/mode-switch').send({ season: 2022 });
    const res = await request(a).post('/api/scenarios/mode-switch').send({ season: 2022 });
    expect(res.status).toBe(429);
    expect(res.headers['retry-after']).toBe('60');
  });
});

describe('clusters and findings', () => {
  it('returns clusters with venues and a silhouette per k', async () => {
    const res = await request(app()).get('/api/clusters');
    expect(res.status).toBe(200);
    expect(res.body.k).toBeGreaterThanOrEqual(2);
    expect(res.body.venues[0]).toHaveProperty('cluster');
    expect(res.body.silhouetteByK).toHaveLength(5);
  });

  it('returns fairness, results and the Wisden comparison', async () => {
    const res = await request(app()).get('/api/findings');
    expect(res.status).toBe(200);
    expect(res.body.results[0].homeWin).toBeNull();
    const r2023 = res.body.results.find((r: { season: number }) => r.season === 2023);
    expect(r2023.homeWin.low).toBeLessThan(r2023.homeWin.rate);
    expect(res.body.wisden2025).toHaveLength(9);
  });
});

describe('optimisations', () => {
  const body = { season: 2026, seeds: 1, maxIterations: 2000, fairnessWeight: 0, modeSwitch: true };

  it('validates the body', async () => {
    const a = app();
    expect(
      (
        await request(a)
          .post('/api/optimisations')
          .send({ ...body, seeds: 9 })
      ).status,
    ).toBe(400);
    expect(
      (
        await request(a)
          .post('/api/optimisations')
          .send({ ...body, season: 2022 })
      ).status,
    ).toBe(400);
    expect(
      (
        await request(a)
          .post('/api/optimisations')
          .send({ ...body, fairnessWeight: 0.3 })
      ).status,
    ).toBe(400);
    expect(
      (
        await request(a)
          .post('/api/optimisations')
          .send({ ...body, restPriority: 'max' })
      ).status,
    ).toBe(400);
    expect(
      (
        await request(a)
          .post('/api/optimisations')
          .send({ ...body, maxIterations: 10_000_000 })
      ).status,
    ).toBe(400);
  });

  it('404s for a malformed or unknown id', async () => {
    expect((await request(app()).get('/api/optimisations/not-an-id')).status).toBe(404);
    expect((await request(app()).get('/api/optimisations/0123456789abcdef01234567')).status).toBe(404);
  });

  it('queues, rejects a duplicate, runs, caches and exports', async () => {
    const a = app();
    const created = await request(a).post('/api/optimisations').send(body);
    expect(created.status).toBe(202);
    expect(created.headers.location).toBe(`/api/optimisations/${created.body.id}`);

    const dup = await request(a).post('/api/optimisations').send(body);
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('CONFLICT');

    const runner = startRunner({ maxThreads: 1, logger, pollMs: 100 });
    let status = 'queued';
    let res: request.Response | undefined;
    for (let i = 0; i < 300 && status !== 'done' && status !== 'failed'; i++) {
      await sleep(100);
      res = await request(a).get(`/api/optimisations/${created.body.id}`);
      status = res.body.status;
    }
    await runner.stop();
    expect(res?.body.error).toBeNull();
    expect(status).toBe('done');
    const result = res?.body.result;
    expect(result.comparison.optimised.co2Kg).toBeLessThanOrEqual(result.comparison.modeSwitched.co2Kg + 1);
    expect(result.lowerBoundKg).toBeLessThan(result.comparison.optimised.co2Kg);
    for (const key of ['kmGap', 'meanRestDifference', 'shortRestMatches']) {
      expect(typeof result.comparison.optimised[key]).toBe('number');
    }
    expect(result.computeCo2G).toBeGreaterThan(0);

    const again = await request(a).post('/api/optimisations').send(body);
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({ id: created.body.id, cached: true });

    const json = await request(a).get(`/api/optimisations/${created.body.id}/export?format=json`);
    expect(json.status).toBe(200);
    expect(json.body.fixtures).toHaveLength(70);
    const csv = await request(a).get(`/api/optimisations/${created.body.id}/export?format=csv`);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.text.split('\n')[0]).toBe('id,date,slot,venue,home,away,originalDate,originalSlot');
    expect((await request(a).get(`/api/optimisations/${created.body.id}/export?format=xml`)).status).toBe(
      400,
    );
  });

  it('returns 429 when 3 jobs are already queued', async () => {
    await JobModel.insertMany(
      [1, 2, 3].map((i) => ({
        status: 'queued' as const,
        season: 2023,
        settingsHash: `fake-${i}`,
        settings: {},
        seeds: [1],
      })),
    );
    const res = await request(app())
      .post('/api/optimisations')
      .send({ ...body, season: 2023 });
    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe('QUEUE_FULL');
    expect(res.headers['retry-after']).toBe('60');
    await JobModel.deleteMany({ settingsHash: /^fake-/ });
  });

  it('rate-limits optimisation runs to 5 per 15 minutes', async () => {
    const a = app();
    for (let i = 0; i < 5; i++) await request(a).post('/api/optimisations').send({ seeds: 99 });
    expect((await request(a).post('/api/optimisations').send({ seeds: 99 })).status).toBe(429);
  });
});

describe('CSV export safety', () => {
  it('neutralises formula cells and quotes commas', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('+1')).toBe("'+1");
    expect(csvCell('-1')).toBe("'-1");
    expect(csvCell('@SUM')).toBe("'@SUM");
    expect(csvCell('\tx')).toBe("'\tx");
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('wankhede')).toBe('wankhede');
    expect(csvCell(null)).toBe('');
  });
});
