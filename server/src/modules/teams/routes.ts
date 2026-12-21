import { seasonParam, teamParam } from '@pitchmiles/shared';
import { Router } from 'express';
import { parse } from '../../errors.ts';
import { teamRoute } from './service.ts';

export const teamRoutes = Router();

teamRoutes.get('/:id/seasons/:season', async (req, res) => {
  res.json(await teamRoute(parse(teamParam, req.params.id), parse(seasonParam, req.params.season)));
});
