import { DEFAULT_ASSUMPTIONS } from '@pitchmiles/shared';
import { basesFor, reference } from '../../data/reference.ts';
import { loadMatches } from '../../db/matches.ts';
import { SeasonSummaryModel } from '../../db/models.ts';
import { analyseSeason } from '../../engine/analysis.ts';
import { round } from '../../engine/legs.ts';
import { standardDeviation, wilsonInterval } from '../../engine/stats.ts';
import type { Match } from '../../engine/types.ts';
import { BUBBLE_SEASON } from '../seasons/service.ts';

/** Published 2025 per-team km (Wisden, before the season). PBKS was not listed. */
export const WISDEN_2025_KM: Record<string, number> = {
  RCB: 17_084,
  CSK: 16_184,
  KKR: 13_537,
  RR: 12_730,
  MI: 12_702,
  GT: 10_405,
  LSG: 9_747,
  DC: 9_270,
  SRH: 8_536,
};

/** Completed league matches: a winner exists (ties count, decided by Super Over). */
const completed = (m: Pick<Match, 'stage' | 'winner'>) => m.stage === 'league' && m.winner != null;

export function homeWinRate(matches: Match[]) {
  const withHome = matches.filter((m) => completed(m) && m.homeTeam);
  const wins = withHome.filter((m) => m.winner === m.homeTeam).length;
  const ci = wilsonInterval(wins, withHome.length);
  return {
    homeWins: wins,
    matches: withHome.length,
    rate: round(ci.rate, 3),
    low: round(ci.low, 3),
    high: round(ci.high, 3),
  };
}

/** Spread (standard deviation) of team league win rates: a flatter table means a lower spread. */
export function winRateSpread(matches: Match[]) {
  const played = new Map<string, number>();
  const won = new Map<string, number>();
  for (const m of matches.filter(completed)) {
    for (const t of m.teams) played.set(t, (played.get(t) ?? 0) + 1);
    won.set(m.winner as string, (won.get(m.winner as string) ?? 0) + 1);
  }
  return round(standardDeviation([...played].map(([t, n]) => (won.get(t) ?? 0) / n)), 3);
}

export async function findings() {
  const [matches, summaries] = await Promise.all([
    loadMatches(),
    SeasonSummaryModel.find({ policy: 'baseline' }).sort({ season: 1 }).lean(),
  ]);
  const seasons = summaries.map((s) => s.season);

  const results = seasons.map((season) => {
    const ms = matches.filter((m) => m.season === season);
    return {
      season,
      bubble: season === BUBBLE_SEASON,
      // In the 2022 bubble no team had a real home ground, so there is no home-win rate.
      homeWin: season === BUBBLE_SEASON ? null : homeWinRate(ms),
      winRateSpread: winRateSpread(ms),
    };
  });

  // League stage only, closer to how Wisden counted before the season began.
  const ref = reference();
  const league2025 = analyseSeason(
    ref.network,
    2025,
    matches.filter((m) => m.season === 2025 && m.stage === 'league'),
    basesFor(2025),
    DEFAULT_ASSUMPTIONS,
    'baseline',
  );

  return {
    fairness: summaries.map((s) => ({ season: s.season, ...s.fairness })),
    results,
    wisden2025: Object.entries(WISDEN_2025_KM).map(([team, wisdenKm]) => {
      const league = league2025.teams.find((t) => t.team === team)?.totals.km ?? 0;
      return {
        team,
        wisdenKm,
        leagueKm: league,
        leagueDiffPct: round((100 * (league - wisdenKm)) / wisdenKm),
      };
    }),
    notes: [
      'Descriptive only: one low-travel season (2022) cannot support a causal claim.',
      'Home-win intervals are Wilson 95% intervals over completed league matches with a home team.',
      'Our 2025 km include the trip home during the 9-16 May suspension; Wisden counted the original schedule.',
    ],
  };
}
