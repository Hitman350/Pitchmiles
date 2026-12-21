import { SeasonSummaryModel, TeamSeasonModel } from '../../db/models.ts';
import { notFound } from '../../errors.ts';

/** 2022 was a bio-bubble season: league matches in Mumbai and Pune only, no real home venues. */
export const BUBBLE_SEASON = 2022;

/** Every season's totals under both policies, plus each franchise's km rank per season (repeat burden). */
export async function listSeasons() {
  const summaries = await SeasonSummaryModel.find().sort({ season: 1 }).lean();
  const seasons = [...new Set(summaries.map((s) => s.season))];
  return {
    seasons: seasons.map((season) => {
      const baseline = summaries.find((s) => s.season === season && s.policy === 'baseline');
      const modeSwitch = summaries.find((s) => s.season === season && s.policy === 'switch');
      const optimised = summaries.find((s) => s.season === season && s.policy === 'optimised');
      return {
        season,
        bubble: season === BUBBLE_SEASON,
        baseline: baseline?.totals,
        modeSwitch: modeSwitch?.totals,
        // The saved full reschedule (null in 2022, the bubble season).
        optimised: optimised?.totals ?? null,
        fairness: baseline?.fairness,
      };
    }),
    ranks: Object.fromEntries(
      summaries
        .filter((s) => s.policy === 'baseline')
        .map((s) => [s.season, s.ranks as Record<string, number>]),
    ),
  };
}

/** One season: team ranking by km and CO2 under both policies, and fairness metrics. */
export async function seasonDetail(season: number) {
  const [summaries, teams] = await Promise.all([
    SeasonSummaryModel.find({ season }).lean(),
    TeamSeasonModel.find({ season }, { legs: 0 }).lean(),
  ]);
  if (!summaries.length) throw notFound(`Season ${season}`);
  const baseline = summaries.find((s) => s.policy === 'baseline');
  const modeSwitch = summaries.find((s) => s.policy === 'switch');
  const optimised = summaries.find((s) => s.policy === 'optimised');
  const ids = [...new Set(teams.map((t) => t.team))];
  const rows = ids
    .map((team) => {
      const b = teams.find((t) => t.team === team && t.policy === 'baseline');
      const s = teams.find((t) => t.team === team && t.policy === 'switch');
      const o = teams.find((t) => t.team === team && t.policy === 'optimised');
      return {
        team,
        rank: b?.rank,
        base: b?.base,
        baseline: b?.totals,
        modeSwitch: s?.totals,
        optimised: o?.totals ?? null,
      };
    })
    .sort((x, y) => (x.rank ?? 0) - (y.rank ?? 0));
  return {
    season,
    bubble: season === BUBBLE_SEASON,
    totals: {
      baseline: baseline?.totals,
      modeSwitch: modeSwitch?.totals,
      optimised: optimised?.totals ?? null,
    },
    fairness: baseline?.fairness,
    teams: rows,
  };
}
