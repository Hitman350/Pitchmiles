import type { Assumptions, OptimisationBody } from '@pitchmiles/shared';
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { api, post } from './client.ts';
import type {
  ClustersResponse,
  FindingsResponse,
  OptimisationStatus,
  ScenarioResponse,
  SeasonDetail,
  SeasonsResponse,
  TeamRoute,
} from './types.ts';

export const useSeasons = () =>
  useQuery({ queryKey: ['seasons'], queryFn: () => api<SeasonsResponse>('/api/seasons') });

export const useSeason = (season: number) =>
  useQuery({
    queryKey: ['season', season],
    queryFn: () => api<SeasonDetail>(`/api/seasons/${season}`),
    placeholderData: keepPreviousData,
  });

export const useTeamRoute = (team: string, season: number) =>
  useQuery({
    queryKey: ['team', team, season],
    queryFn: () => api<TeamRoute>(`/api/teams/${team}/seasons/${season}`),
    placeholderData: keepPreviousData,
  });

export const useScenario = (season: number, assumptions: Assumptions) =>
  useQuery({
    queryKey: ['scenario', season, assumptions],
    queryFn: () => post<ScenarioResponse>('/api/scenarios/mode-switch', { season, assumptions }),
    placeholderData: keepPreviousData,
    retry: false,
  });

export const useClusters = () =>
  useQuery({
    queryKey: ['clusters'],
    queryFn: () => api<ClustersResponse>('/api/clusters'),
    staleTime: Infinity,
  });

export const useFindings = () =>
  useQuery({ queryKey: ['findings'], queryFn: () => api<FindingsResponse>('/api/findings') });

export const useStartOptimisation = () =>
  useMutation({
    mutationFn: (body: OptimisationBody) =>
      post<{ id: string; status: string; cached: boolean }>('/api/optimisations', body),
  });

/** Polls every 1.5 s until the run is done or failed. */
export const useOptimisation = (id: string | null) =>
  useQuery({
    queryKey: ['optimisation', id],
    queryFn: () => api<OptimisationStatus>(`/api/optimisations/${id}`),
    enabled: !!id,
    refetchInterval: (q) => {
      const s = q.state.data?.status;
      return s === 'done' || s === 'failed' ? false : 1500;
    },
  });
