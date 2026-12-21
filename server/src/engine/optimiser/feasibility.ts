import type { SeasonProblem } from './problem.ts';

/**
 * The strict checker. Written plainly and separately from the annealer's fast bookkeeping, so the two
 * can be compared in tests. Returns one message per violation; an empty list means feasible.
 *
 * Pair rules count once per consecutive pair (a team's or a venue's matches in play order), which is
 * the same unit the annealer counts in.
 */
export function checkSchedule(p: SeasonProblem, slotOf: Int32Array): string[] {
  const out: string[] = [];
  const S = p.slots.length;

  // Structure: every fixture in a distinct slot, in its own phase, opener pinned.
  if (slotOf.length !== p.fixtures.length) out.push('Assignment has the wrong length');
  const used = new Set<number>();
  p.fixtures.forEach((f, i) => {
    const s = slotOf[i];
    if (s < 0 || s >= S || used.has(s)) out.push(`Fixture ${f.id}: slot ${s} is invalid or taken twice`);
    used.add(s);
    if (p.slots[s] && p.slots[s].phase !== f.phase)
      out.push(`Fixture ${f.id}: moved out of phase ${f.phase}`);
  });
  if (slotOf[p.pinnedFixture] !== p.fixtures[p.pinnedFixture].originalSlot)
    out.push('The opening match moved');
  if (out.length) return out; // the rules below assume a valid permutation

  // Venue window and blackouts.
  p.fixtures.forEach((f, i) => {
    if (!p.allowed[f.venue * S + slotOf[i]]) {
      out.push(`Fixture ${f.id}: ${p.venues[f.venue]} is unavailable on ${p.slots[slotOf[i]].date}`);
    }
  });

  // A team plays at most once a day, with at least the season's minimum gap between matches.
  p.teams.forEach((team, t) => {
    const days = p.fixtures
      .map((f, i) => ({ f, s: slotOf[i] }))
      .filter(({ f }) => f.teams.includes(t))
      .map(({ s }) => s)
      .sort((x, y) => x - y)
      .map((s) => p.slots[s].day);
    for (let i = 1; i < days.length; i++) {
      if (days[i] - days[i - 1] < p.minTeamGap) {
        out.push(`${team}: only ${days[i] - days[i - 1]} days between matches (minimum ${p.minTeamGap})`);
      }
    }
  });

  // One match per venue per day, with at least the venue's minimum real gap.
  p.venues.forEach((venue, v) => {
    const days = p.fixtures
      .map((f, i) => ({ f, s: slotOf[i] }))
      .filter(({ f }) => f.venue === v)
      .map(({ s }) => s)
      .sort((x, y) => x - y)
      .map((s) => p.slots[s].day);
    for (let i = 1; i < days.length; i++) {
      const gap = days[i] - days[i - 1];
      if (gap === 0 || gap < p.venueMinGap[v]) out.push(`${venue}: matches ${gap} days apart`);
    }
  });

  return out;
}
