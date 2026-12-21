import { Router } from 'express';
import { pingDb } from '../../db/connect.ts';

export const healthRoutes = Router();

/** Liveness: the process is up. No database call, so a slow database never restarts the service. */
healthRoutes.get('/healthz', (_req, res) => {
  res.json({ status: 'ok' });
});

/** Readiness: 503 until MongoDB answers a ping. */
healthRoutes.get('/readyz', async (_req, res) => {
  const ok = await pingDb();
  res.status(ok ? 200 : 503).json({ status: ok ? 'ready' : 'starting', database: ok });
});
