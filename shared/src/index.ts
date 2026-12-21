import { z } from 'zod';

/** Seasons with data. 2022 is the bio-bubble season (Mumbai and Pune only). */
export const SEASONS = [2022, 2023, 2024, 2025, 2026] as const;
/** Seasons the optimiser runs on: 2022 had almost no travel to save. */
export const OPTIMISABLE_SEASONS = [2023, 2024, 2025, 2026] as const;

export const seasonParam = z.coerce
  .number()
  .int()
  .refine((s) => (SEASONS as readonly number[]).includes(s), { message: 'Season must be 2022 to 2026' });

export const teamParam = z.enum(['CSK', 'DC', 'GT', 'KKR', 'LSG', 'MI', 'PBKS', 'RR', 'RCB', 'SRH']);
export type TeamId = z.infer<typeof teamParam>;

/** Travel assumptions a user can change; the README lists the defaults and their sources. */
export const assumptionsSchema = z.strictObject({
  partySize: z.number().int().min(10).max(100).default(45),
  maxTrainHours: z.number().min(1).max(12).default(7),
  maxBusKm: z.number().min(50).max(600).default(350),
  overnightTrains: z.boolean().default(true),
  railEnabled: z.boolean().default(true),
  charterKgPerKm: z.number().min(1).max(30).default(10.7),
  coachKgPerKm: z.number().min(0.1).max(3).default(0.9),
  railKgPerPaxKm: z.number().min(0.001).max(0.05).default(0.0078),
  radiativeForcing: z.boolean().default(false),
});
export type Assumptions = z.infer<typeof assumptionsSchema>;
export const DEFAULT_ASSUMPTIONS: Assumptions = assumptionsSchema.parse({});

export const modeSwitchBody = z.strictObject({
  season: seasonParam,
  assumptions: assumptionsSchema.default(DEFAULT_ASSUMPTIONS),
});
export type ModeSwitchBody = z.infer<typeof modeSwitchBody>;

/** Fairness weight takes fixed steps only, so the set of cache keys stays small. */
export const FAIRNESS_STEPS = [0, 0.25, 0.5, 1] as const;
export const MAX_ITERATIONS_CAP = 400_000;

export const optimisationBody = z.strictObject({
  season: z.coerce
    .number()
    .int()
    .refine((s) => (OPTIMISABLE_SEASONS as readonly number[]).includes(s), {
      message: 'Optimiser runs on seasons 2023 to 2026',
    }),
  seeds: z.number().int().min(1).max(8).default(2),
  maxIterations: z.number().int().min(1_000).max(MAX_ITERATIONS_CAP).default(150_000),
  fairnessWeight: z.literal(FAIRNESS_STEPS).default(0.25),
  modeSwitch: z.boolean().default(true),
  restPriority: z.enum(['off', 'balanced', 'protect']).default('balanced'),
});
export type RestPriority = OptimisationBody['restPriority'];
export type OptimisationBody = z.infer<typeof optimisationBody>;

export const objectIdParam = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid id');
export const exportQuery = z.strictObject({ format: z.enum(['csv', 'json']).default('json') });

export type Mode = 'coach' | 'dayTrain' | 'overnightTrain' | 'charter' | 'none';

export interface Leg {
  from: string;
  to: string;
  date: string;
  restDays: number;
  mode: Mode;
  km: number;
  hours: number;
  co2Kg: number;
  needsCoordination: boolean;
}

export interface TeamSeasonTotals {
  team: TeamId;
  km: number;
  hours: number;
  co2Kg: number;
  flights: number;
  longestLegKm: number;
  shortRestMatches: number;
  /** Legs over 1,000 km directly after another leg over 1,000 km. */
  backToBackLongLegs: number;
}

export type JobStatus = 'queued' | 'running' | 'done' | 'failed';
