import type { Assumptions, Leg, TeamSeasonTotals } from '@pitchmiles/shared';
import type { Network } from './distance.ts';
import { chooseMode, type ModePolicy } from './modes.ts';
import { dayNumber, isoFromDay } from './types.ts';

/** A gap longer than this many days sends the team home and back (for example the 2025 suspension). */
export const BREAK_DAYS = 7;
/** Rest assumed for legs to and from the home base: they are never squeezed between matches. */
export const AMPLE_REST = 3;
/** A leg over this length, followed by another one, counts as a back-to-back long leg. */
export const LONG_LEG_KM = 1000;

export interface TeamStop {
  date: string;
  venue: string;
}

/**
 * Turns one team's matches into legs: base → first match, match → match, last match → base.
 * Travel happens the day after a match, so restDays = days between the matches − 1.
 * Each leg's date is the date of the match it leads to (or the day after the last match for the trip home).
 */
export function buildLegs(
  net: Network,
  base: string,
  stops: TeamStop[],
  a: Assumptions,
  policy: ModePolicy = 'switch',
): Leg[] {
  const legs: Leg[] = [];
  const add = (from: string, to: string, date: string, restDays: number) => {
    const c = chooseMode(net, from, to, restDays, a, policy);
    legs.push({ from, to, date, restDays, ...c });
  };

  stops.forEach((stop, i) => {
    if (i === 0) {
      add(base, stop.venue, stop.date, AMPLE_REST);
      return;
    }
    const prev = stops[i - 1];
    const restDays = dayNumber(stop.date) - dayNumber(prev.date) - 1;
    if (restDays + 1 > BREAK_DAYS) {
      add(prev.venue, base, isoFromDay(dayNumber(prev.date) + 1), AMPLE_REST);
      add(base, stop.venue, stop.date, AMPLE_REST);
    } else {
      add(prev.venue, stop.venue, stop.date, restDays);
    }
  });

  const last = stops.at(-1);
  if (last) add(last.venue, base, isoFromDay(dayNumber(last.date) + 1), AMPLE_REST);
  return legs;
}

/** Rest days before each match after the first (break gaps included as they are). */
export function restBeforeMatches(stops: TeamStop[]): number[] {
  return stops.slice(1).map((s, i) => dayNumber(s.date) - dayNumber(stops[i].date) - 1);
}

export function totalsOf(team: TeamSeasonTotals['team'], legs: Leg[], stops: TeamStop[]): TeamSeasonTotals {
  let backToBackLongLegs = 0;
  for (let i = 1; i < legs.length; i++) {
    if (legs[i].km > LONG_LEG_KM && legs[i - 1].km > LONG_LEG_KM) backToBackLongLegs++;
  }
  return {
    team,
    km: round(legs.reduce((s, l) => s + l.km, 0)),
    hours: round(legs.reduce((s, l) => s + l.hours, 0)),
    co2Kg: round(legs.reduce((s, l) => s + l.co2Kg, 0)),
    flights: legs.filter((l) => l.mode === 'charter').length,
    longestLegKm: round(Math.max(0, ...legs.map((l) => l.km))),
    shortRestMatches: restBeforeMatches(stops).filter((r) => r <= 1).length,
    backToBackLongLegs,
  };
}

export const round = (x: number, digits = 1) => {
  const f = 10 ** digits;
  return Math.round(x * f) / f;
};
