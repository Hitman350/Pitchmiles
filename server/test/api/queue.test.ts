import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { connectDb, disconnectDb } from '../../src/db/connect.ts';
import { JobModel } from '../../src/db/models.ts';
import { claimJob, HEARTBEAT_TIMEOUT_MS, heartbeat, requeueJob } from '../../src/jobs/queue.ts';
import { computeCo2G } from '../../src/jobs/result.ts';

let mongo: MongoMemoryServer;
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await connectDb(mongo.getUri('pitchmiles-queue'));
});
afterAll(async () => {
  await disconnectDb();
  await mongo.stop();
});
beforeEach(async () => {
  await JobModel.deleteMany({});
});

const newJob = (hash: string, extra = {}) =>
  JobModel.create({ status: 'queued', season: 2025, settingsHash: hash, settings: {}, seeds: [1], ...extra });
const longAgo = () => new Date(Date.now() - HEARTBEAT_TIMEOUT_MS - 1000);

describe('job queue', () => {
  it('claims the oldest queued job once', async () => {
    const first = await newJob('a');
    await newJob('b');
    const claimed = await claimJob('w1');
    expect(String(claimed?._id)).toBe(String(first._id));
    expect(claimed).toMatchObject({ status: 'running', workerId: 'w1', attempts: 1 });
    const second = await claimJob('w2');
    expect(second?.settingsHash).toBe('b');
    expect(await claimJob('w3')).toBeNull();
  });

  it('only the owning worker can heartbeat', async () => {
    await newJob('a');
    const job = await claimJob('w1');
    if (!job) throw new Error('no job');
    expect(await heartbeat(job._id, 'w1')).toBe(true);
    expect(await heartbeat(job._id, 'someone-else')).toBe(false);
  });

  it('reclaims a running job with no heartbeat for 30 s', async () => {
    await newJob('a', { status: 'running', lockedAt: longAgo(), workerId: 'dead', attempts: 1 });
    const claimed = await claimJob('w2');
    expect(claimed).toMatchObject({ workerId: 'w2', attempts: 2 });
  });

  it('marks a job failed after it lost its worker twice', async () => {
    const job = await newJob('a', { status: 'running', lockedAt: longAgo(), workerId: 'dead', attempts: 2 });
    expect(await claimJob('w2')).toBeNull();
    const after = await JobModel.findById(job._id).lean();
    expect(after?.status).toBe('failed');
    expect(after?.error).toMatch(/stopped responding/);
  });

  it('requeues a running job without spending an attempt', async () => {
    await newJob('a');
    const job = await claimJob('w1');
    if (!job) throw new Error('no job');
    await requeueJob(job._id);
    expect(await JobModel.findById(job._id).lean()).toMatchObject({
      status: 'queued',
      attempts: 0,
      workerId: null,
    });
  });

  it('allows only one active job per season and settings', async () => {
    await newJob('same');
    await expect(newJob('same')).rejects.toMatchObject({ code: 11000 });
    await JobModel.updateOne({ settingsHash: 'same' }, { $set: { status: 'done' } });
    await expect(newJob('same')).resolves.toBeDefined();
  });
});

describe('compute footprint', () => {
  it('follows E = cpuSeconds / 3600 × 3.5 W / 1000 × 1.135, times 497 g/kWh', () => {
    expect(computeCo2G(3600)).toBeCloseTo((3.5 / 1000) * 1.135 * 497);
    expect(computeCo2G(0)).toBe(0);
  });
});
