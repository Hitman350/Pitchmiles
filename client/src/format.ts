import type { Mode } from '@pitchmiles/shared';

const int = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const one = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 });

export const fmtInt = (x: number | null | undefined) => (x == null ? '–' : int.format(x));
export const fmtKm = (x: number | null | undefined) => (x == null ? '–' : `${int.format(x)} km`);
/** Tonnes from kg. */
export const fmtT = (kg: number | null | undefined) => (kg == null ? '–' : `${one.format(kg / 1000)} t`);
export const fmtPct = (x: number | null | undefined, digits = 1) =>
  x == null ? '–' : `${x.toFixed(digits)}%`;

export const MODE_LABEL: Record<Mode, string> = {
  charter: 'Charter flight',
  coach: 'Team coach',
  dayTrain: 'Day train',
  overnightTrain: 'Overnight train',
  none: 'No travel',
};

/**
 * Mode colours come from CSS custom properties (styles.css), so the map, table and charts match.
 * Only three hues pass the colour-blind checks together, so both train modes share the rail hue
 * and the overnight train is told apart by a dashed line (MODE_DASH) and its text label.
 */
export const MODE_COLOR: Record<Mode, string> = {
  charter: 'var(--mode-charter)',
  coach: 'var(--mode-coach)',
  dayTrain: 'var(--mode-rail)',
  overnightTrain: 'var(--mode-rail)',
  none: 'var(--text-secondary)',
};

export const MODE_DASH: Record<Mode, string | undefined> = {
  charter: '2 6',
  coach: undefined,
  dayTrain: undefined,
  overnightTrain: '10 6',
  none: undefined,
};

export const TEAMS = ['CSK', 'DC', 'GT', 'KKR', 'LSG', 'MI', 'PBKS', 'RCB', 'RR', 'SRH'] as const;

export const TEAM_NAMES: Record<string, string> = {
  CSK: 'Chennai Super Kings',
  DC: 'Delhi Capitals',
  GT: 'Gujarat Titans',
  KKR: 'Kolkata Knight Riders',
  LSG: 'Lucknow Super Giants',
  MI: 'Mumbai Indians',
  PBKS: 'Punjab Kings',
  RCB: 'Royal Challengers Bengaluru',
  RR: 'Rajasthan Royals',
  SRH: 'Sunrisers Hyderabad',
};
