/**
 * Runs one optimiser seed in a worker thread, so CPU work never blocks the API's event loop.
 * Messages to the parent: { type: 'progress', ... } and finally { type: 'done', result }.
 */
import { parentPort, workerData } from 'node:worker_threads';
import { type ProblemSettings, problemFor } from '../data/problems.ts';
import { anneal } from '../engine/optimiser/anneal.ts';

export interface SeedTask {
  season: number;
  settings: ProblemSettings;
  seed: number;
  maxIterations: number;
}

const task = workerData as SeedTask;
const problem = problemFor(task.season, task.settings);
const result = anneal(problem, {
  seed: task.seed,
  maxIterations: task.maxIterations,
  progressEvery: Math.max(1000, Math.floor(task.maxIterations / 100)),
  onProgress: (p) => parentPort?.postMessage({ type: 'progress', ...p }),
});
parentPort?.postMessage({ type: 'done', result });
