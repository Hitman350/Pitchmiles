import { randomUUID } from 'node:crypto';
import express from 'express';
import { pinoHttp } from 'pino-http';
import { logger } from './logger.ts';
import { errorHandler, notFoundHandler } from './middleware/error.ts';
import { applySecurity } from './middleware/security.ts';
import { clusterRoutes } from './modules/clusters/routes.ts';
import { findingRoutes } from './modules/findings/routes.ts';
import { healthRoutes } from './modules/health/routes.ts';
import { optimisationRoutes } from './modules/optimisations/routes.ts';
import { scenarioRoutes } from './modules/scenarios/routes.ts';
import { seasonRoutes } from './modules/seasons/routes.ts';
import { teamRoutes } from './modules/teams/routes.ts';

export interface AppOptions {
  corsOrigins: string[];
  isProduction: boolean;
}

/** Builds the Express app without listening, so tests can drive it with Supertest. */
export function createApp({ corsOrigins, isProduction }: AppOptions) {
  const app = express();

  app.use(
    pinoHttp({
      logger,
      genReqId: (_req, res) => {
        const id = randomUUID();
        res.setHeader('X-Request-Id', id);
        return id;
      },
      autoLogging: { ignore: (req) => req.url === '/healthz' },
    }),
  );
  applySecurity(app, corsOrigins);

  app.use(healthRoutes);
  app.use('/api/seasons', seasonRoutes);
  app.use('/api/teams', teamRoutes);
  app.use('/api/scenarios', scenarioRoutes());
  app.use('/api/clusters', clusterRoutes);
  app.use('/api/optimisations', optimisationRoutes());
  app.use('/api/findings', findingRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler(isProduction));
  return app;
}
