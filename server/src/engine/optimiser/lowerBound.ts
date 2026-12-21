import { REST_BUCKETS, type SeasonProblem } from './problem.ts';

/** All-pairs shortest paths, so the matrix obeys the triangle inequality (a valid relaxation). */
export function floydWarshall(m: number[][]): number[][] {
  const d = m.map((row) => [...row]);
  const n = d.length;
  for (let k = 0; k < n; k++) {
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) if (d[i][k] + d[k][j] < d[i][j]) d[i][j] = d[i][k] + d[k][j];
    }
  }
  return d;
}

/**
 * Exact shortest closed tour from node `start` through every node in `visit` (Held-Karp, O(2^n · n²)).
 * Fine for the 10 or so venues one team visits.
 */
export function heldKarp(d: number[][], start: number, visit: number[]): number {
  const nodes = visit.filter((v) => v !== start);
  const n = nodes.length;
  if (n === 0) return 0;
  const full = (1 << n) - 1;
  // best[mask * n + j]: shortest path from start through the nodes in mask, ending at nodes[j].
  const best = new Float64Array((full + 1) * n).fill(Number.POSITIVE_INFINITY);
  for (let j = 0; j < n; j++) best[(1 << j) * n + j] = d[start][nodes[j]];
  for (let mask = 1; mask <= full; mask++) {
    for (let j = 0; j < n; j++) {
      const cur = best[mask * n + j];
      if (!(mask & (1 << j)) || cur === Number.POSITIVE_INFINITY) continue;
      for (let k = 0; k < n; k++) {
        if (mask & (1 << k)) continue;
        const next = (mask | (1 << k)) * n + k;
        const cost = cur + d[nodes[j]][nodes[k]];
        if (cost < best[next]) best[next] = cost;
      }
    }
  }
  let result = Number.POSITIVE_INFINITY;
  for (let j = 0; j < n; j++) result = Math.min(result, best[full * n + j] + d[nodes[j]][start]);
  return result;
}

/** Brute force over every order. Only for checking heldKarp on small cases in tests. */
export function bruteForceTour(d: number[][], start: number, visit: number[]): number {
  const nodes = visit.filter((v) => v !== start);
  let best = Number.POSITIVE_INFINITY;
  const go = (at: number, left: number[], cost: number) => {
    if (!left.length) {
      best = Math.min(best, cost + d[at][start]);
      return;
    }
    left.forEach((v, i) => {
      go(v, [...left.slice(0, i), ...left.slice(i + 1)], cost + d[at][v]);
    });
  };
  go(start, nodes, 0);
  return best;
}

/**
 * A lower bound on league-stage travel CO2 for any schedule: per team, the cheapest tour from its base
 * through every venue it must visit, on the 3+ rest-day cost (the cheapest a leg can be), made metric.
 * Valid but loose: it ignores dates entirely.
 */
export function lowerBound(p: SeasonProblem): { total: number; perTeam: number[] } {
  const V = p.venues.length;
  const matrix = Array.from({ length: V }, (_, a) =>
    Array.from({ length: V }, (_, b) => p.co2[(a * V + b) * REST_BUCKETS + REST_BUCKETS - 1]),
  );
  const d = floydWarshall(matrix);
  const perTeam = p.teams.map((_, t) => {
    const venues = new Set(p.fixtures.filter((f) => f.teams.includes(t)).map((f) => f.venue));
    return heldKarp(d, p.bases[t], [...venues]);
  });
  return { total: perTeam.reduce((s, x) => s + x, 0), perTeam };
}
