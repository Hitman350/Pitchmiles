/**
 * Finds the lowest-CO2 legal reschedule of each season's league stage and saves it to
 * data/optimised-schedules.json, which the seed reads (so the app and tests need no long runs).
 *
 * Same optimiser as the in-app runs, given far more time: SEEDS independent runs of ITERATIONS each,
 * in parallel worker threads. Settings: recommended travel modes, fairness weight 0, and the 'balanced'
 * rest priority (a steep charge per team-match on 1 rest day beyond the real season's count). Of the seeds, it
 * keeps the lowest-CO2 schedule
 * with no more short-rest team-matches than the real season ("no worse for players than today").
 * Every saved schedule must pass the strict feasibility checker (the season's real rules: rest gaps,
 * venue gaps and windows, blackouts, phases, opener pinned), or the script fails.
 *
 * Run: npm run data:optimise   (about 20 minutes on 12 cores)
 */
import { writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import { DEFAULT_ASSUMPTIONS, OPTIMISABLE_SEASONS } from '@pitchmiles/shared';
import {
  leagueMatches,
  type ProblemSettings,
  problemFor,
  shortRestCount,
} from '../server/src/data/problems.ts';
import type { AnnealResult } from '../server/src/engine/optimiser/anneal.ts';
import { checkSchedule } from '../server/src/engine/optimiser/feasibility.ts';
import { ENGINE_VERSION } from '../server/src/engine/version.ts';
import type { SeedTask } from '../server/src/jobs/seedWorker.ts';

const SEEDS = [1, 2, 3, 4, 5, 6];
const ITERATIONS = 16_000_000;
const OUT = new URL('../data/optimised-schedules.json', import.meta.url);
const WORKER = new URL('../server/src/jobs/seedWorker.ts', import.meta.url);
const settings: ProblemSettings = {
  assumptions: DEFAULT_ASSUMPTIONS,
  modeSwitch: true,
  fairnessWeight: 0,
  restPriority: 'balanced',
};

const shortRest = (season: number, slotOf: number[]) => shortRestCount(problemFor(season, settings), slotOf);

function runSeed(task: SeedTask): Promise<AnnealResult> {
  return new Promise((resolve, reject) => {
    const w = new Worker(WORKER, { workerData: task });
    w.on('message', (m) => m.type === 'done' && resolve(m.result));
    w.on('error', reject);
    w.on('exit', (code) => code !== 0 && reject(new Error(`Worker exited with ${code}`)));
  });
}

/** Runs tasks with at most `limit` at once. */
async function pool<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const lane = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane));
  return out;
}

const tasks: SeedTask[] = OPTIMISABLE_SEASONS.flatMap((season) =>
  SEEDS.map((seed) => ({ season, settings, seed, maxIterations: ITERATIONS })),
);
const started = Date.now();
const results = await pool(tasks, Math.max(1, availableParallelism() - 2), async (t) => {
  const r = await runSeed(t);
  console.log(
    `${t.season} seed ${t.seed}: ${Math.round(r.best.co2Kg / 1000)} t, short rest ${shortRest(t.season, r.bestSlotOf)}`,
  );
  return r;
});

const seasons: Record<string, unknown> = {};
for (const season of OPTIMISABLE_SEASONS) {
  const p = problemFor(season, settings);
  const real = p.shortRestFree;
  const mine = results.filter((_, i) => tasks[i].season === season);
  const ok = mine.filter((r) => shortRest(season, r.bestSlotOf) <= real);
  if (!ok.length) throw new Error(`${season}: no seed kept short rest at or below the real ${real}`);
  const best = ok.reduce((b, r) => (r.best.co2Kg < b.best.co2Kg ? r : b));
  const problems = checkSchedule(p, Int32Array.from(best.bestSlotOf));
  if (problems.length) throw new Error(`${season}: best schedule breaks the rules: ${problems.join('; ')}`);

  const byId = new Map(p.fixtures.map((f, i) => [f.id, p.slots[best.bestSlotOf[i]]]));
  seasons[season] = {
    seed: best.seed,
    co2Kg: Math.round(best.best.co2Kg),
    shortRestTeamMatches: shortRest(season, best.bestSlotOf),
    realShortRestTeamMatches: real,
    fixtures: leagueMatches(season).map((m) => {
      const slot = byId.get(m.id);
      if (!slot) throw new Error(`${season}: fixture ${m.id} has no slot`);
      return { id: m.id, date: slot.date, slot: slot.time };
    }),
  };
}

const file = {
  note: 'Lowest-CO2 legal reschedule of each league stage. Built by scripts/optimise-seasons.ts; do not edit.',
  engineVersion: ENGINE_VERSION,
  settings: {
    modeSwitch: true,
    fairnessWeight: 0,
    restPriority: 'balanced',
    seeds: SEEDS,
    iterationsPerSeed: ITERATIONS,
  },
  seasons,
};
writeFileSync(OUT, `${JSON.stringify(file, null, 1)}\n`);
console.log(`Saved data/optimised-schedules.json in ${Math.round((Date.now() - started) / 1000)} s`);
process.exit(0);
