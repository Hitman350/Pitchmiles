import { modeSwitchBody } from '@pitchmiles/shared';
import { Router } from 'express';
import { parse } from '../../errors.ts';
import { scenarioLimiter } from '../../middleware/security.ts';
import { modeSwitchScenario } from './service.ts';

export function scenarioRoutes() {
  const router = Router();
  router.post('/mode-switch', scenarioLimiter(), async (req, res) => {
    res.json(await modeSwitchScenario(parse(modeSwitchBody, req.body)));
  });
  return router;
}
