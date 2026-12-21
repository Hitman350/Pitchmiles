import { DEFAULT_ASSUMPTIONS, type OptimisationBody } from '@pitchmiles/shared';
import { JobModel, OptimisationRunModel } from '../../db/models.ts';
import { AppError, notFound } from '../../errors.ts';
import { MAX_QUEUED, queuedCount } from '../../jobs/queue.ts';
import type { OptimisedFixture } from '../../jobs/result.ts';
import { settingsHash } from '../../jobs/settingsHash.ts';

/** Seeds 1..n: the seed list is part of the cache key, so the same request always means the same runs. */
const seedList = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

/**
 * Queues an optimisation, or returns the cached run for identical settings.
 * 409 if the same run is already queued or running (unique partial index); 429 if the queue is full.
 */
export async function createOptimisation(body: OptimisationBody) {
  const settings = {
    assumptions: DEFAULT_ASSUMPTIONS,
    modeSwitch: body.modeSwitch,
    fairnessWeight: body.fairnessWeight,
    restPriority: body.restPriority,
    maxIterations: body.maxIterations,
  };
  const seeds = seedList(body.seeds);
  const hash = settingsHash({ season: body.season, ...settings }, seeds);

  const cached = await OptimisationRunModel.findOne({ settingsHash: hash }, { jobId: 1 }).lean();
  if (cached) return { status: 200, body: { id: String(cached.jobId), status: 'done', cached: true } };

  if ((await queuedCount()) >= MAX_QUEUED) {
    throw new AppError(429, 'QUEUE_FULL', 'The optimiser queue is full; try again in a minute', {
      retryAfterSeconds: 60,
    });
  }
  const job = await JobModel.create({
    status: 'queued',
    season: body.season,
    settingsHash: hash,
    settings,
    seeds,
  });
  return { status: 202, body: { id: String(job._id), status: 'queued', cached: false } };
}

export async function getOptimisation(id: string) {
  const [job, run] = await Promise.all([
    JobModel.findById(id).lean(),
    OptimisationRunModel.findOne({ jobId: id }, { _id: 0, jobId: 0, 'best.fixtures': 0 }).lean(),
  ]);
  if (!job && !run) throw notFound('Optimisation');
  return {
    id,
    status: job?.status ?? 'done',
    season: job?.season ?? run?.season,
    progress: job?.progress,
    error: job?.error ?? null,
    createdAt: job?.createdAt,
    finishedAt: job?.finishedAt,
    result: run ?? null,
  };
}

const CSV_COLUMNS = ['id', 'date', 'slot', 'venue', 'home', 'away', 'originalDate', 'originalSlot'] as const;

/** Spreadsheets run cells starting with these as formulas; a leading ' makes them plain text. */
export function csvCell(value: unknown): string {
  let s = value == null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

export function toCsv(fixtures: OptimisedFixture[]): string {
  const rows = fixtures.map((f) => {
    const away = f.teams.find((t) => t !== f.homeTeam) ?? f.teams[1];
    const home = f.homeTeam ?? f.teams[0];
    return [f.id, f.date, f.slot, f.venue, home, away, f.originalDate, f.originalSlot].map(csvCell).join(',');
  });
  return `${CSV_COLUMNS.join(',')}\n${rows.join('\n')}\n`;
}

export async function exportFixtures(id: string) {
  const run = await OptimisationRunModel.findOne({ jobId: id }, { season: 1, 'best.fixtures': 1 }).lean();
  if (!run) throw notFound('Finished optimisation');
  return { season: run.season, fixtures: (run.best as { fixtures: OptimisedFixture[] }).fixtures };
}
