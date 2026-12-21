import type { Match } from '../engine/types.ts';
import { MatchModel } from './models.ts';

/** Matches from MongoDB in the engine's shape (the stored _id is the match id). */
export async function loadMatches(filter: { season?: number } = {}): Promise<Match[]> {
  const docs = await MatchModel.find(filter).sort({ date: 1, slot: 1 }).lean();
  return docs.map(({ _id, ...m }) => ({
    ...m,
    id: _id,
    teams: m.teams as [string, string],
    homeTeam: m.homeTeam ?? null,
    matchNumber: m.matchNumber ?? null,
    playoffStage: m.playoffStage ?? null,
    winner: m.winner ?? null,
  }));
}
