import { seasonParam } from '@pitchmiles/shared';
import { Router } from 'express';
import { parse } from '../../errors.ts';
import { listSeasons, seasonDetail } from './service.ts';

export const seasonRoutes = Router();

seasonRoutes.get('/', async (_req, res) => {
  res.json(await listSeasons());
});

seasonRoutes.get('/:season', async (req, res) => {
  res.json(await seasonDetail(parse(seasonParam, req.params.season)));
});
