import { createApp } from './app.ts';
import { corsOrigins, loadEnv } from './config/env.ts';
import { connectDb, disconnectDb } from './db/connect.ts';
import { startRunner } from './jobs/runner.ts';
import { logger } from './logger.ts';

/** Starts the API, plus the job runner when ENABLE_WORKER is true (Render's free tier has no background workers). */
export async function start(env = loadEnv()) {
  await connectDb(env.MONGODB_URI);
  const app = createApp({ corsOrigins: corsOrigins(env), isProduction: env.NODE_ENV === 'production' });
  const server = app.listen(env.PORT, () => logger.info({ port: env.PORT }, 'API listening'));
  const runner = env.ENABLE_WORKER ? startRunner({ maxThreads: env.MAX_THREADS, logger }) : null;

  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'Shutting down');
    server.close();
    await runner?.stop();
    await disconnectDb();
    process.exit(0);
  };
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
  process.once('SIGINT', () => void shutdown('SIGINT'));
  return server;
}

if (import.meta.main) await start();
