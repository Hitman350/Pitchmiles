import type { Assumptions, Mode } from '@pitchmiles/shared';

export const RADIATIVE_FORCING = 1.9;
export const CHARTER_KMH = 750;
/** Airport transfers, boarding and taxiing for a charter. */
export const CHARTER_OVERHEAD_HOURS = 1.5;
export const COACH_KMH = 55;
export const COACHES_PER_TEAM = 2;

export interface LegCost {
  km: number;
  hours: number;
  co2Kg: number;
}

/**
 * CO2 and journey time for one team moving one leg by one mode.
 * A charter is one aircraft per team, so its CO2 doesn't depend on party size; rail is per passenger.
 * Rail distance is taken as the road distance (the two are close on these corridors).
 */
export function legCost(
  mode: Mode,
  dist: { airKm: number; roadKm: number },
  trainHours: number,
  a: Assumptions,
): LegCost {
  switch (mode) {
    case 'none':
      return { km: 0, hours: 0, co2Kg: 0 };
    case 'charter':
      return {
        km: dist.airKm,
        hours: dist.airKm / CHARTER_KMH + CHARTER_OVERHEAD_HOURS,
        co2Kg: dist.airKm * a.charterKgPerKm * (a.radiativeForcing ? RADIATIVE_FORCING : 1),
      };
    case 'coach':
      return {
        km: dist.roadKm,
        hours: dist.roadKm / COACH_KMH,
        co2Kg: dist.roadKm * a.coachKgPerKm * COACHES_PER_TEAM,
      };
    case 'dayTrain':
    case 'overnightTrain':
      return { km: dist.roadKm, hours: trainHours, co2Kg: dist.roadKm * a.railKgPerPaxKm * a.partySize };
  }
}
