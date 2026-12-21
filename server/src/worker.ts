/** The standalone job runner (its own container in docker-compose). */
import { loadEnv } from './config/env.ts';
import { connectDb, disconnectDb } from './db/connect.ts';
import { startRunner } from './jobs/runner.ts';
import { logger } from './logger.ts';

const env = loadEnv();
await connectDb(env.MONGODB_URI);
const runner = startRunner({ maxThreads: env.MAX_THREADS, logger });

const shutdown = async (signal: string) => {
  logger.info({ signal }, 'Runner shutting down');
  await runner.stop();
  await disconnectDb();
  process.exit(0);
};
process.once('SIGTERM', () => void shutdown('SIGTERM'));
process.once('SIGINT', () => void shutdown('SIGINT'));
