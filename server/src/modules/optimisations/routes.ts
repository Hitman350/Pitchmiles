import { exportQuery, objectIdParam, optimisationBody } from '@pitchmiles/shared';
import { Router } from 'express';
import { notFound, parse } from '../../errors.ts';
import { optimisationLimiter } from '../../middleware/security.ts';
import { createOptimisation, exportFixtures, getOptimisation, toCsv } from './service.ts';

/** A malformed id can't name a run, so it is a 404 rather than a 400. */
function runId(raw: string): string {
  const r = objectIdParam.safeParse(raw);
  if (!r.success) throw notFound('Optimisation');
  return r.data;
}

export function optimisationRoutes() {
  const router = Router();

  router.post('/', optimisationLimiter(), async (req, res) => {
    const { status, body } = await createOptimisation(parse(optimisationBody, req.body));
    if (status === 202) res.location(`/api/optimisations/${body.id}`);
    res.status(status).json(body);
  });

  router.get('/:id', async (req, res) => {
    res.json(await getOptimisation(runId(req.params.id)));
  });

  router.get('/:id/export', async (req, res) => {
    const id = runId(req.params.id);
    const { format } = parse(exportQuery, req.query);
    const { season, fixtures } = await exportFixtures(id);
    const name = `pitchmiles-${season}-optimised.${format}`;
    res.attachment(name);
    if (format === 'csv') res.type('text/csv').send(toCsv(fixtures));
    else res.json({ season, fixtures });
  });

  return router;
}
