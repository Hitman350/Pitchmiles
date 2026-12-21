import type { Assumptions, Mode } from '@pitchmiles/shared';
import { type LegCost, legCost } from './co2.ts';
import { airKm, type Network, roadKm, routeBetween } from './distance.ts';

/**
 * 'baseline' is current IPL practice: coach for short hops, charter for everything else.
 * 'switch' picks the lowest-CO2 mode among those that qualify.
 */
export type ModePolicy = 'baseline' | 'switch';

/** Current practice: legs over 350 km are flown. Fixed, so the baseline doesn't move with the sliders. */
export const BASELINE_MAX_BUS_KM = 350;

export interface ModeChoice extends LegCost {
  mode: Mode;
  /** Rail legs need FTR coaches booked 30 days ahead, a security escort and a kit truck. */
  needsCoordination: boolean;
}

/** Every mode that qualifies for this leg under the rules (charter always does). */
export function modeCandidates(
  net: Network,
  from: string,
  to: string,
  restDays: number,
  a: Assumptions,
  policy: ModePolicy = 'switch',
): ModeChoice[] {
  if (from === to) return [{ mode: 'none', km: 0, hours: 0, co2Kg: 0, needsCoordination: false }];

  const dist = { airKm: airKm(net, from, to), roadKm: roadKm(net, from, to) };
  const pick = (mode: Mode, trainHours = 0): ModeChoice => ({
    mode,
    ...legCost(mode, dist, trainHours, a),
    needsCoordination: mode === 'dayTrain' || mode === 'overnightTrain',
  });

  if (policy === 'baseline') return [pick(dist.roadKm <= BASELINE_MAX_BUS_KM ? 'coach' : 'charter')];

  const candidates: ModeChoice[] = [pick('charter')];
  if (dist.roadKm <= a.maxBusKm) candidates.push(pick('coach'));

  const route = routeBetween(net, from, to);
  if (route && a.railEnabled) {
    const day = route.dayTrainHours;
    if (day != null && day <= a.maxTrainHours && restDays >= 1) candidates.push(pick('dayTrain', day));
    const night = route.overnightTrainHours;
    if (night != null && a.overnightTrains && restDays >= 2) candidates.push(pick('overnightTrain', night));
  }
  return candidates;
}

/** The lowest-CO2 qualifying mode; ties keep the earlier candidate. */
export function chooseMode(
  net: Network,
  from: string,
  to: string,
  restDays: number,
  a: Assumptions,
  policy: ModePolicy = 'switch',
): ModeChoice {
  return modeCandidates(net, from, to, restDays, a, policy).reduce((best, c) =>
    c.co2Kg < best.co2Kg ? c : best,
  );
}
