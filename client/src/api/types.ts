import type { Assumptions, JobStatus, Leg, Mode, TeamSeasonTotals } from '@pitchmiles/shared';

export interface Totals {
  km: number;
  hours: number;
  co2Kg: number;
  flights: number;
}

export interface Fairness {
  cvKm: number;
  maxMinKmRatio: number;
  meanRestDifference: number;
  mostBurdened: string;
  leastBurdened: string;
  kmGap: number;
}

export interface SeasonsResponse {
  seasons: {
    season: number;
    bubble: boolean;
    baseline: Totals;
    modeSwitch: Totals;
    /** The saved full reschedule; null in 2022 (bubble). */
    optimised: Totals | null;
    fairness: Fairness;
  }[];
  ranks: Record<string, Record<string, number>>;
}

export interface SeasonDetail {
  season: number;
  bubble: boolean;
  totals: { baseline: Totals; modeSwitch: Totals; optimised: Totals | null };
  fairness: Fairness;
  teams: {
    team: string;
    rank: number;
    base: string;
    baseline: TeamSeasonTotals;
    modeSwitch: TeamSeasonTotals;
    optimised: TeamSeasonTotals | null;
  }[];
}

export interface TeamRoute {
  team: string;
  season: number;
  base: string;
  rank: number;
  totals: { baseline: TeamSeasonTotals; modeSwitch: TeamSeasonTotals; optimised: TeamSeasonTotals | null };
  legs: (Leg & { baselineMode: Mode; baselineCo2Kg: number })[];
  venues: { id: string; name: string; city: string; lat: number; lon: number }[];
}

export interface ScenarioResponse {
  season: number;
  assumptions: Assumptions;
  league: {
    baseline: Totals;
    modeSwitch: Totals;
    co2SavingKg: number;
    co2SavingPct: number;
    railLegs: number;
  };
  teams: {
    team: string;
    baseline: TeamSeasonTotals;
    modeSwitch: TeamSeasonTotals;
    co2SavingKg: number;
    co2SavingPct: number;
    modes: Partial<Record<Mode, number>>;
  }[];
}

export interface DendrogramNode {
  height: number;
  venue?: string;
  children?: DendrogramNode[];
}

export interface ClustersResponse {
  k: number;
  silhouetteByK: { k: number; silhouette: number; mergeGap: number }[];
  pam: { medoids: string[]; randIndexVsHierarchical: number };
  dendrogram: DendrogramNode;
  venues: { id: string; name: string; city: string; lat: number; lon: number; cluster: number }[];
}

export interface FindingsResponse {
  fairness: (Fairness & { season: number })[];
  results: {
    season: number;
    bubble: boolean;
    homeWin: { homeWins: number; matches: number; rate: number; low: number; high: number } | null;
    winRateSpread: number;
  }[];
  wisden2025: {
    team: string;
    wisdenKm: number;
    leagueKm: number;
    leagueDiffPct: number;
  }[];
  notes: string[];
}

type ComparisonTotals = Totals & {
  cvKm: number;
  kmGap: number;
  meanRestDifference: number;
  shortRestMatches: number;
};

export interface OptimisationResult {
  season: number;
  comparison: {
    original: ComparisonTotals;
    modeSwitched: ComparisonTotals;
    optimised: ComparisonTotals;
    modeSwitchSavingPct: number;
    reorderSavingPct: number;
    totalSavingPct: number;
  };
  perTeam: {
    team: string;
    originalCo2Kg: number;
    modeSwitchedCo2Kg: number;
    optimisedCo2Kg: number;
    originalKm: number;
    optimisedKm: number;
    savingKg: number;
  }[];
  lowerBoundKg: number;
  gapPct: number;
  seeds: { seed: number; co2Kg: number; cvKm: number; softBreaches: number; startCo2Kg: number }[];
  seedStats: { meanCo2Kg: number; sdCo2Kg: number; min: number; max: number };
  cpuSeconds: number;
  computeCo2G: number;
  best: { seed: number };
}

export interface OptimisationStatus {
  id: string;
  status: JobStatus;
  season: number;
  progress?: { iteration: number; totalIterations: number; bestCo2Kg: number | null; seedsDone: number };
  error: string | null;
  result: OptimisationResult | null;
}
