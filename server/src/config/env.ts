import { z } from 'zod';

const bool = z.enum(['true', 'false']).transform((v) => v === 'true');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
  MONGODB_URI: z.string().startsWith('mongodb', 'MONGODB_URI must be a mongodb:// or mongodb+srv:// URI'),
  /** Comma-separated list of allowed browser origins. */
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  ENABLE_WORKER: bool.default(false),
  MAX_THREADS: z.coerce.number().int().min(1).max(16).default(1),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});

export type Env = z.infer<typeof envSchema>;

/** Checks the environment at boot; exits with a clear message instead of failing later. */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const fields = z.flattenError(result.error).fieldErrors;
    console.error('Invalid environment variables:', JSON.stringify(fields, null, 2));
    process.exit(1);
  }
  return result.data;
}

export const corsOrigins = (env: Pick<Env, 'CORS_ORIGIN'>) =>
  env.CORS_ORIGIN.split(',')
    .map((s) => s.trim())
    .filter(Boolean);
