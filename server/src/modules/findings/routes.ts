import { Router } from 'express';
import { findings } from './service.ts';

export const findingRoutes = Router();

findingRoutes.get('/', async (_req, res) => {
  res.json(await findings());
});
