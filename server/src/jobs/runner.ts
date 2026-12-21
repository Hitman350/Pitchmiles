import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import { setTimeout as sleep } from 'node:timers/promises';
import { Worker } from 'node:worker_threads';
import type { ProblemSettings } from '../data/problems.ts';
import { OptimisationRunModel } from '../db/models.ts';
import type { AnnealResult } from '../engine/optimiser/anneal.ts';
import type { Logger } from '../logger.ts';
import { claimJob, completeJob, failJob, heartbeat, type JobProgress, requeueJob } from './queue.ts';
import { buildRunResult } from './result.ts';
import type { SeedTask } from './seedWorker.ts';

/** Each seed's worker is stopped after this long, and the job fails with that reason. */
export const SEED_TIMEOUT_MS = 120_000;
const PROGRESS_WRITE_MS = 1_000;
const HEARTBEAT_MS = 10_000;
const WORKER_URL = new URL('./seedWorker.ts', import.meta.url);

type ClaimedJob = NonNullable<Awaited<ReturnType<typeof claimJob>>>;

export interface RunnerOptions {
  maxThreads: number;
  logger: Logger;
  pollMs?: number;
}

/**
 * Polls the jobs collection and runs each optimisation, one worker thread per seed,
 * at most maxThreads at once. stop() stops claiming, ends running workers and requeues the job.
 */
export function startRunner({ maxThreads, logger, pollMs = 1_000 }: RunnerOptions) {
  const workerId = `${hostname()}-${process.pid}-${randomUUID().slice(0, 8)}`;
  const live = new Set<Worker>();
  let stopping = false;

  function runSeed(task: SeedTask, onProgress: (iteration: number, bestCo2Kg: number) => void) {
    return new Promise<AnnealResult>((resolve, reject) => {
      const worker = new Worker(WORKER_URL, {
        workerData: task,
        resourceLimits: { maxOldGenerationSizeMb: 128 },
      });
      live.add(worker);
      let settled = false;
      const finish = (fn: () => void) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        live.delete(worker);
        fn();
      };
      const timer = setTimeout(() => {
        void worker.terminate();
        finish(() => reject(new Error(`Seed ${task.seed} timed out after ${SEED_TIMEOUT_MS / 1000} s`)));
      }, SEED_TIMEOUT_MS);
      worker.on('message', (m) => {
        if (m.type === 'progress') onProgress(m.iteration, m.bestCo2Kg);
        if (m.type === 'done') finish(() => resolve(m.result));
      });
      worker.on('error', (err) => finish(() => reject(err)));
      worker.on('exit', (code) =>
        finish(() => reject(new Error(`Seed ${task.seed} worker stopped (exit ${code})`))),
      );
    });
  }

  async function runJob(job: ClaimedJob) {
    const log = logger.child({ jobId: String(job._id) });
    const settings = job.settings as ProblemSettings & { maxIterations: number };
    const seeds = job.seeds;
    const done = new Map<number, number>();
    const progress: JobProgress = {
      iteration: 0,
      totalIterations: seeds.length * settings.maxIterations,
      bestCo2Kg: null,
      seedsDone: 0,
    };
    let lastWrite = 0;
    const write = () => {
      lastWrite = Date.now();
      return heartbeat(job._id, workerId, { ...progress });
    };
    const beat = setInterval(() => void write().catch(() => {}), HEARTBEAT_MS);

    log.info({ season: job.season, seeds }, 'Job started');
    const cpuStart = process.cpuUsage();
    try {
      const results: AnnealResult[] = [];
      const queue = [...seeds];
      const lane = async () => {
        for (let seed = queue.shift(); seed !== undefined; seed = queue.shift()) {
          const task: SeedTask = {
            season: job.season,
            settings,
            seed,
            maxIterations: settings.maxIterations,
          };
          const r = await runSeed(task, (iteration, bestCo2Kg) => {
            done.set(seed, iteration);
            progress.iteration = [...done.values()].reduce((s, x) => s + x, 0);
            progress.bestCo2Kg = Math.min(progress.bestCo2Kg ?? Number.POSITIVE_INFINITY, bestCo2Kg);
            if (Date.now() - lastWrite >= PROGRESS_WRITE_MS) void write().catch(() => {});
          });
          results.push(r);
          progress.seedsDone++;
        }
      };
      await Promise.all(Array.from({ length: Math.min(maxThreads, seeds.length) }, lane));

      const cpu = process.cpuUsage(cpuStart);
      const result = buildRunResult(job.season, settings, results, (cpu.user + cpu.system) / 1e6);
      await OptimisationRunModel.create({
        jobId: job._id,
        season: job.season,
        settingsHash: job.settingsHash,
        settings: job.settings,
        ...result,
      });
      await write();
      await completeJob(job._id);
      log.info({ gapPct: result.gapPct, saving: result.comparison.totalSavingPct }, 'Job done');
    } catch (err) {
      if (stopping) {
        await requeueJob(job._id);
        log.warn('Job requeued on shutdown');
      } else {
        const message = err instanceof Error ? err.message : String(err);
        await failJob(job._id, message);
        log.error({ err }, 'Job failed');
      }
    } finally {
      clearInterval(beat);
    }
  }

  const loop = (async () => {
    while (!stopping) {
      try {
        const job = await claimJob(workerId);
        if (job) await runJob(job);
        else await sleep(pollMs);
      } catch (err) {
        if (!stopping) logger.error({ err }, 'Runner loop error');
        await sleep(pollMs);
      }
    }
  })();

  logger.info({ workerId, maxThreads }, 'Job runner started');
  return {
    workerId,
    async stop() {
      stopping = true;
      await Promise.all([...live].map((w) => w.terminate()));
      await loop;
    },
  };
}
