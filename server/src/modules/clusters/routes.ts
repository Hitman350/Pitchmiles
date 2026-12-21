import { Router } from 'express';
import { clusters } from './service.ts';

export const clusterRoutes = Router();

clusterRoutes.get('/', (_req, res) => {
  res.json(clusters());
});
