/**
 * Loads venues and matches into MongoDB and stores the batch analysis of every season
 * (team legs, totals, fairness) under both mode policies. Idempotent: every write is an upsert,
 * so running it twice leaves the same data.
 *
 * Run: npm run seed (needs MONGODB_URI)
 */
import { fileURLToPath } from 'node:url';
import { DEFAULT_ASSUMPTIONS, SEASONS } from '@pitchmiles/shared';
import { connectDb, disconnectDb } from '../db/connect.ts';
import {
  MatchModel,
  SeasonSummaryModel,
  type STORED_POLICIES,
  TeamSeasonModel,
  VenueModel,
} from '../db/models.ts';
import { analyseSeason } from '../engine/analysis.ts';
import type { ModePolicy } from '../engine/modes.ts';
import type { Match } from '../engine/types.ts';
import { logger } from '../logger.ts';
import { leagueMatches, optimisedLeagueMatches } from './problems.ts';
import { basesFor, reference } from './reference.ts';

export async function seed() {
  const ref = reference();
  await VenueModel.bulkWrite(
    ref.venues.map(({ id, ...v }) => ({
      replaceOne: { filter: { _id: id }, replacement: { _id: id, ...v }, upsert: true },
    })),
  );

  // Each league match also stores its date and slot in the saved full reschedule, so the schedule lives in the DB.
  const rescheduled = new Map(
    Object.values(ref.optimised).flatMap((s) =>
      s.fixtures.map((f) => [f.id, { date: f.date, slot: f.slot }]),
    ),
  );
  await MatchModel.bulkWrite(
    ref.matches.map(({ id, ...m }) => ({
      replaceOne: {
        filter: { _id: id },
        replacement: { _id: id, ...m, rescheduled: rescheduled.get(id) ?? null },
        upsert: true,
      },
    })),
  );

  for (const season of SEASONS) {
    // League stage only: playoff travel rewards winning, not the fixture list.
    const league = leagueMatches(season);
    const rescheduled = optimisedLeagueMatches(season);
    const runs: { policy: (typeof STORED_POLICIES)[number]; matches: Match[]; modes: ModePolicy }[] = [
      { policy: 'baseline', matches: league, modes: 'baseline' },
      { policy: 'switch', matches: league, modes: 'switch' },
    ];
    if (rescheduled) runs.push({ policy: 'optimised', matches: rescheduled, modes: 'switch' });
    for (const { policy, matches, modes } of runs) {
      const a = analyseSeason(ref.network, season, matches, basesFor(season), DEFAULT_ASSUMPTIONS, modes);
      await TeamSeasonModel.bulkWrite(
        a.teams.map((t) => ({
          replaceOne: {
            filter: { season, team: t.team, policy },
            replacement: {
              season,
              team: t.team,
              policy,
              base: t.base,
              // Mongoose types subdocument arrays as DocumentArray; plain leg objects are what it stores.
              legs: t.legs as unknown as never,
              totals: t.totals,
              rank: a.ranks[t.team],
            },
            upsert: true,
          },
        })),
      );
      await SeasonSummaryModel.replaceOne(
        { season, policy },
        { season, policy, totals: a.totals, fairness: a.fairness, ranks: a.ranks },
        { upsert: true },
      );
    }
  }
  logger.info(
    { venues: ref.venues.length, matches: ref.matches.length, seasons: SEASONS.length },
    'Seed complete',
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('Set MONGODB_URI to seed');
    process.exit(1);
  }
  await connectDb(uri);
  await seed();
  await disconnectDb();
}
