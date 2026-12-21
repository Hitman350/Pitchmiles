import mongoose from 'mongoose';
import './models.ts';

// Strip $-operators from query filters built from input, and reject queries on unknown fields.
mongoose.set('sanitizeFilter', true);
mongoose.set('strictQuery', 'throw');

export async function connectDb(uri: string): Promise<typeof mongoose> {
  const conn = await mongoose.connect(uri, { maxPoolSize: 5, serverSelectionTimeoutMS: 5000 });
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
  return conn;
}

export async function disconnectDb() {
  await mongoose.disconnect();
}

/** True when connected and MongoDB answers a ping. */
export async function pingDb(): Promise<boolean> {
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) return false;
  try {
    await mongoose.connection.db.admin().ping();
    return true;
  } catch {
    return false;
  }
}
