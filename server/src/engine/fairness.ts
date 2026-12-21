/**
 * Fairness metrics from the sports-scheduling literature. All are pure functions of plain numbers,
 * so they are easy to check by hand.
 */

export function mean(xs: number[]): number {
  return xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0;
}

/** Coefficient of variation: population standard deviation over the mean. 0 means perfectly even. */
export function coefficientOfVariation(xs: number[]): number {
  const m = mean(xs);
  if (m === 0) return 0;
  const variance = mean(xs.map((x) => (x - m) ** 2));
  return Math.sqrt(variance) / m;
}

export function maxMinRatio(xs: number[]): number {
  const min = Math.min(...xs);
  return min > 0 ? Math.max(...xs) / min : Number.POSITIVE_INFINITY;
}

/**
 * Mean absolute rest-day difference between the two teams in each match where both had a previous match.
 * `pairs` holds, for each match, both teams' rest days before it (null for a team's first match).
 */
export function meanRestDifference(pairs: { restA: number | null; restB: number | null }[]): number {
  const diffs = pairs
    .filter((p) => p.restA != null && p.restB != null)
    .map((p) => Math.abs((p.restA as number) - (p.restB as number)));
  return mean(diffs);
}

/** Rank 1 is the largest value. Ties share the better rank. */
export function rankDescending<T extends string>(values: Record<T, number>): Record<T, number> {
  const entries = Object.entries(values) as [T, number][];
  const ranks = {} as Record<T, number>;
  for (const [key, v] of entries) ranks[key] = 1 + entries.filter(([, other]) => other > v).length;
  return ranks;
}
