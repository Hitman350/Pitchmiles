import cors from 'cors';
import express, { type Express } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { AppError } from '../errors.ts';

export function applySecurity(app: Express, origins: string[]) {
  app.disable('x-powered-by');
  // Render puts exactly one proxy in front of the app; `true` would let clients fake their IP.
  app.set('trust proxy', 1);
  // The client is on another site (Vercel), so resources must be loadable cross-origin; CORS still limits who can read them.
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(
    cors({
      origin: origins,
      credentials: false,
      methods: ['GET', 'POST'],
      exposedHeaders: ['X-Request-Id', 'Retry-After'],
    }),
  );
  app.use(express.json({ limit: '10kb' }));
}

function limiter(windowMs: number, limit: number, what: string) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) => {
      next(
        new AppError(429, 'RATE_LIMITED', `Too many ${what}; try again later`, {
          retryAfterSeconds: Math.ceil(windowMs / 1000),
        }),
      );
    },
  });
}

/** Per IP: 5 optimisation runs per 15 minutes. Created per app so tests start fresh. */
export const optimisationLimiter = () => limiter(15 * 60_000, 5, 'optimisation runs');
/** Per IP: 30 mode-switch scenarios per minute. */
export const scenarioLimiter = () => limiter(60_000, 30, 'scenario requests');
