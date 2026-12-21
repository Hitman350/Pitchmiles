import { Schedule } from './evaluator.ts';
import { checkSchedule } from './feasibility.ts';
import { moveTables, proposeMove } from './moves.ts';
import { identity, type SeasonProblem } from './problem.ts';
import { mulberry32 } from './rng.ts';

export interface AnnealOptions {
  seed: number;
  maxIterations: number;
  /** Called every `progressEvery` iterations and once at the end. */
  onProgress?: (p: AnnealProgress) => void;
  progressEvery?: number;
}

export interface AnnealProgress {
  iteration: number;
  maxIterations: number;
  bestCost: number;
  bestCo2Kg: number;
  currentCost: number;
  temperature: number;
  feasible: boolean;
}

export interface ScheduleSummary {
  cost: number;
  co2Kg: number;
  cvKm: number;
  softBreaches: number;
}

export interface AnnealResult {
  seed: number;
  iterations: number;
  accepted: number;
  start: ScheduleSummary;
  best: ScheduleSummary;
  /** bestSlotOf[fixture] = slot index in problem.slots. */
  bestSlotOf: number[];
}

const SAMPLE_MOVES = 1000;
const REHEAT_SHARE = 0.3;
const FINAL_TEMPERATURE_SHARE = 1e-3;
const PENALTY_STEP = 1.2;
const PENALTY_EVERY = 100;
const INITIAL_PENALTY_KG = 50_000;
/** The penalty is kept in this range so it can't run away while the search is infeasible. */
const MIN_PENALTY_KG = 50_000;
const MAX_PENALTY_KG = 1_000_000;
/** Iterations without a new best before restarting from the best schedule and reheating. */
const STALL_MIN = 2_000;
const STALL_DIVISOR = 40;

const summarise = (s: Schedule): ScheduleSummary => ({
  cost: s.softCost(),
  co2Kg: s.co2(),
  cvKm: s.kmCv(),
  softBreaches: s.soft(),
});

/**
 * Simulated annealing over the real season's slots, starting from the real schedule.
 * Hard rules are penalised during the search (adaptive weight) and the best schedule is only
 * ever replaced by a strictly feasible one, so the result is never worse than the start.
 */
export function anneal(p: SeasonProblem, opts: AnnealOptions): AnnealResult {
  const rng = mulberry32(opts.seed);
  const tables = moveTables(p);
  let sch = new Schedule(p, identity(p.fixtures.length));
  if (sch.violations() !== 0) throw new Error('The real schedule breaks its own rules; check the rule data');

  let penalty = INITIAL_PENALTY_KG;
  let current = sch.cost(penalty);
  const start = summarise(sch);
  let best = start;
  let bestSlotOf = Array.from(sch.slotOf);

  // Starting temperature: about half of sampled worsening moves should be accepted.
  // exp(−Δ/T) = 0.5 at the median worsening Δ gives T = median / ln 2.
  // Only moves that stay feasible are sampled, so T is on the scale of the objective, not the penalty.
  const worse: number[] = [];
  for (let i = 0; i < SAMPLE_MOVES; i++) {
    const m = proposeMove(sch, tables, rng);
    if (!m) continue;
    const undo = sch.apply(m.fixtures, m.slots);
    const delta = sch.violations() === 0 ? sch.softCost() - start.cost : 0;
    undo();
    if (delta > 0) worse.push(delta);
  }
  worse.sort((x, y) => x - y);
  const t0 = worse.length ? worse[Math.floor(worse.length / 2)] / Math.LN2 : 1;
  const cooling = FINAL_TEMPERATURE_SHARE ** (1 / opts.maxIterations);
  const stallLimit = Math.max(STALL_MIN, Math.floor(opts.maxIterations / STALL_DIVISOR));
  const every = opts.progressEvery ?? 5_000;

  let temperature = t0;
  let accepted = 0;
  let sinceImprovement = 0;

  for (let it = 1; it <= opts.maxIterations; it++) {
    const m = proposeMove(sch, tables, rng);
    if (m) {
      const undo = sch.apply(m.fixtures, m.slots);
      const next = sch.cost(penalty);
      const delta = next - current;
      if (delta <= 0 || rng() < Math.exp(-delta / temperature)) {
        current = next;
        accepted++;
        if (sch.violations() === 0) {
          const cost = sch.softCost();
          if (cost < best.cost - 1e-9) {
            best = summarise(sch);
            bestSlotOf = Array.from(sch.slotOf);
            sinceImprovement = 0;
          }
        }
      } else {
        undo();
      }
    }

    // Adapt the hard-rule penalty: harsher while infeasible, softer while feasible.
    if (it % PENALTY_EVERY === 0) {
      penalty = sch.violations() > 0 ? penalty * PENALTY_STEP : penalty / PENALTY_STEP;
      penalty = Math.min(MAX_PENALTY_KG, Math.max(MIN_PENALTY_KG, penalty));
      current = sch.cost(penalty);
    }

    temperature *= cooling;
    // Stalled: restart from the best feasible schedule and reheat. Most random moves break a hard rule,
    // so without this the search can drift through infeasible schedules and never come back.
    if (++sinceImprovement > stallLimit) {
      sch = new Schedule(p, Int32Array.from(bestSlotOf));
      current = sch.cost(penalty);
      temperature = Math.max(temperature, REHEAT_SHARE * t0);
      sinceImprovement = 0;
    }

    if (opts.onProgress && (it % every === 0 || it === opts.maxIterations)) {
      opts.onProgress({
        iteration: it,
        maxIterations: opts.maxIterations,
        bestCost: best.cost,
        bestCo2Kg: best.co2Kg,
        currentCost: current,
        temperature,
        feasible: sch.violations() === 0,
      });
    }
  }

  const problems = checkSchedule(p, Int32Array.from(bestSlotOf));
  if (problems.length) throw new Error(`Best schedule failed the checker: ${problems[0]}`);
  return { seed: opts.seed, iterations: opts.maxIterations, accepted, start, best, bestSlotOf };
}
