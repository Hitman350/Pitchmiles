import mongoose, { type Types } from 'mongoose';
import { JobModel } from '../db/models.ts';

/** A running job with no heartbeat for this long is taken back by another runner. */
export const HEARTBEAT_TIMEOUT_MS = 30_000;
/** After this many claims a job that keeps losing its worker is marked failed. */
export const MAX_ATTEMPTS = 2;
/** At most this many jobs may wait in the queue; more gets 429. */
export const MAX_QUEUED = 3;

// sanitizeFilter is on globally, so each operator object we write ourselves is marked trusted
// (trusted() covers only the object it wraps, not nested ones).
const before = (d: Date) => mongoose.trusted({ $lt: d });

/**
 * Atomically claims the oldest queued job, or a running job whose worker stopped sending heartbeats.
 * Jobs that already used up their attempts are marked failed first.
 */
export async function claimJob(workerId: string) {
  const stale = new Date(Date.now() - HEARTBEAT_TIMEOUT_MS);
  await JobModel.updateMany(
    { status: 'running', lockedAt: before(stale), attempts: mongoose.trusted({ $gte: MAX_ATTEMPTS }) },
    { $set: { status: 'failed', error: 'The worker stopped responding twice', finishedAt: new Date() } },
  );
  return JobModel.findOneAndUpdate(
    {
      $or: [{ status: 'queued' }, { status: 'running', lockedAt: before(stale) }],
      attempts: mongoose.trusted({ $lt: MAX_ATTEMPTS }),
    },
    { $set: { status: 'running', lockedAt: new Date(), workerId }, $inc: { attempts: 1 } },
    { sort: { createdAt: 1 }, returnDocument: 'after' },
  ).lean();
}

export interface JobProgress {
  iteration: number;
  totalIterations: number;
  bestCo2Kg: number | null;
  seedsDone: number;
}

/** Writes progress and refreshes the heartbeat. Returns false if this worker no longer owns the job. */
export async function heartbeat(jobId: Types.ObjectId, workerId: string, progress?: JobProgress) {
  const set: Record<string, unknown> = { lockedAt: new Date() };
  if (progress) set.progress = progress;
  const r = await JobModel.updateOne({ _id: jobId, workerId, status: 'running' }, { $set: set });
  return r.matchedCount === 1;
}

export async function completeJob(jobId: Types.ObjectId) {
  await JobModel.updateOne({ _id: jobId }, { $set: { status: 'done', finishedAt: new Date(), error: null } });
}

export async function failJob(jobId: Types.ObjectId, error: string) {
  await JobModel.updateOne({ _id: jobId }, { $set: { status: 'failed', finishedAt: new Date(), error } });
}

/** Puts a job back in the queue (used on shutdown), without spending one of its attempts. */
export async function requeueJob(jobId: Types.ObjectId) {
  await JobModel.updateOne(
    { _id: jobId, status: 'running' },
    { $set: { status: 'queued', lockedAt: null, workerId: null }, $inc: { attempts: -1 } },
  );
}

export const queuedCount = () => JobModel.countDocuments({ status: 'queued' });
