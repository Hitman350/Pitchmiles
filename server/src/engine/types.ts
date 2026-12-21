/** Reference data shapes. They match the JSON files in data/. */

export interface Venue {
  id: string;
  name: string;
  city: string;
  hub: string;
  lat: number;
  lon: number;
}

export interface Route {
  a: string;
  b: string;
  roadKm: number;
  dayTrainHours: number | null;
  overnightTrainHours: number | null;
}

export interface Match {
  id: string;
  season: number;
  date: string;
  slot: '15:30' | '19:30';
  venue: string;
  teams: [string, string];
  homeTeam: string | null;
  stage: 'league' | 'playoff';
  matchNumber: number | null;
  playoffStage: string | null;
  winner: string | null;
  resultType: 'win' | 'tie' | 'no result' | 'abandoned';
  source: 'cricsheet' | 'manual';
}

/** Days since 1970-01-01 for an ISO date. Whole days keep the rest-day maths exact. */
export function dayNumber(isoDate: string): number {
  return Math.round(Date.parse(`${isoDate}T00:00:00Z`) / 86_400_000);
}

export function isoFromDay(day: number): string {
  return new Date(day * 86_400_000).toISOString().slice(0, 10);
}
