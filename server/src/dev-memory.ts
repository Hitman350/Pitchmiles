/**
 * Local development with no Docker and no Atlas: an in-memory MongoDB, seeded, with the API and
 * the job runner in one process. Data is lost when it stops.
 */
import { MongoMemoryServer } from 'mongodb-memory-server';
import { loadEnv } from './config/env.ts';
import { seed } from './data/seed.ts';
import { connectDb, disconnectDb } from './db/connect.ts';
import { logger } from './logger.ts';
import { start } from './server.ts';

const mongo = await MongoMemoryServer.create();
const uri = mongo.getUri('pitchmiles');
logger.info('In-memory MongoDB started');
await connectDb(uri);
await seed();
await disconnectDb();
await start(
  loadEnv({
    ...process.env,
    MONGODB_URI: uri,
    ENABLE_WORKER: 'true',
    MAX_THREADS: process.env.MAX_THREADS ?? '2',
  }),
);
process.once('exit', () => void mongo.stop());
