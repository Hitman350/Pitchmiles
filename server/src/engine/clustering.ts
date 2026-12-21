import type { Assumptions } from '@pitchmiles/shared';
import { agnes, type Cluster } from 'ml-hclust';
import type { Network } from './distance.ts';
import { AMPLE_REST } from './legs.ts';
import { modeCandidates } from './modes.ts';

/**
 * Travel-time matrix between venues: hours by the fastest mode that qualifies with 3+ rest days
 * (flight hours when nothing else qualifies). Symmetric, zero on the diagonal.
 * Fastest rather than lowest-CO2: a 14-hour sleeper would otherwise make rail-linked neighbours
 * look further apart than a flight across the country.
 */
export function travelHoursMatrix(net: Network, venueIds: string[], a: Assumptions): number[][] {
  return venueIds.map((from) =>
    venueIds.map((to) =>
      Math.min(...modeCandidates(net, from, to, AMPLE_REST, a, 'switch').map((c) => c.hours)),
    ),
  );
}

/** Mean silhouette over all points, from a precomputed distance matrix. Singleton clusters score 0. */
export function silhouette(dist: number[][], labels: number[]): number {
  const n = labels.length;
  let total = 0;
  for (let i = 0; i < n; i++) {
    const sums = new Map<number, { sum: number; count: number }>();
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const s = sums.get(labels[j]) ?? { sum: 0, count: 0 };
      s.sum += dist[i][j];
      s.count++;
      sums.set(labels[j], s);
    }
    const own = sums.get(labels[i]);
    if (!own) continue; // singleton
    const a = own.sum / own.count;
    let b = Number.POSITIVE_INFINITY;
    for (const [label, s] of sums) if (label !== labels[i]) b = Math.min(b, s.sum / s.count);
    total += (b - a) / Math.max(a, b);
  }
  return total / n;
}

/** Labels 0..k-1 from cutting an average-linkage tree into k groups. */
export function cutTree(tree: Cluster, k: number, n: number): number[] {
  const labels = new Array<number>(n).fill(-1);
  tree.group(k).children.forEach((child, label) => {
    for (const i of child.indices()) labels[i] = label;
  });
  return labels;
}

/** Exact k-medoids: tries every set of k medoids (fine for about 15 venues and k ≤ 6). */
export function exactPam(dist: number[][], k: number): { medoids: number[]; labels: number[]; cost: number } {
  const n = dist.length;
  let best = { medoids: [] as number[], labels: [] as number[], cost: Number.POSITIVE_INFINITY };
  const combo: number[] = [];
  const visit = (start: number) => {
    if (combo.length === k) {
      let cost = 0;
      const labels = new Array<number>(n);
      for (let i = 0; i < n; i++) {
        let bestM = 0;
        for (let m = 1; m < k; m++) if (dist[i][combo[m]] < dist[i][combo[bestM]]) bestM = m;
        labels[i] = bestM;
        cost += dist[i][combo[bestM]];
      }
      if (cost < best.cost) best = { medoids: [...combo], labels, cost };
      return;
    }
    for (let i = start; i < n; i++) {
      combo.push(i);
      visit(i + 1);
      combo.pop();
    }
  };
  visit(0);
  return best;
}

/** Share of venue pairs on which two partitions agree (together in both, or apart in both). */
export function randIndex(x: number[], y: number[]): number {
  let agree = 0;
  let pairs = 0;
  for (let i = 0; i < x.length; i++) {
    for (let j = i + 1; j < x.length; j++) {
      pairs++;
      if ((x[i] === x[j]) === (y[i] === y[j])) agree++;
    }
  }
  return pairs ? agree / pairs : 1;
}

export interface DendrogramNode {
  height: number;
  venue?: string;
  children?: DendrogramNode[];
}

function toDendrogram(c: Cluster, venueIds: string[]): DendrogramNode {
  if (c.isLeaf) return { height: 0, venue: venueIds[c.index] };
  return { height: c.height, children: c.children.map((ch) => toDendrogram(ch, venueIds)) };
}

export interface ClusterResult {
  venues: string[];
  k: number;
  labels: Record<string, number>;
  silhouetteByK: { k: number; silhouette: number; mergeGap: number }[];
  pam: { labels: Record<string, number>; medoids: string[]; randIndexVsHierarchical: number };
  dendrogram: DendrogramNode;
}

/**
 * Average-linkage clustering of venues on travel hours, k chosen from 2 to 6 by silhouette.
 * Exact PAM with the same k is the robustness check.
 */
export function clusterVenues(
  net: Network,
  venueIds: string[],
  a: Assumptions,
  kRange = [2, 6],
): ClusterResult {
  const dist = travelHoursMatrix(net, venueIds, a);
  const tree = agnes(dist, { method: 'average', isDistanceMatrix: true });

  // Merge heights, highest first: the gap between the (k-1)th and kth is the "largest dendrogram gap" signal.
  const heights: number[] = [];
  tree.traverse((c) => {
    if (!c.isLeaf) heights.push(c.height);
  });
  heights.sort((x, y) => y - x);

  const scores = [];
  for (let k = kRange[0]; k <= Math.min(kRange[1], venueIds.length - 1); k++) {
    scores.push({
      k,
      silhouette: silhouette(dist, cutTree(tree, k, venueIds.length)),
      mergeGap: (heights[k - 2] ?? 0) - (heights[k - 1] ?? 0),
    });
  }
  const best = scores.reduce((b, s) => (s.silhouette > b.silhouette + 1e-9 ? s : b));
  const labels = cutTree(tree, best.k, venueIds.length);
  const pam = exactPam(dist, best.k);
  const byVenue = (ls: number[]) => Object.fromEntries(venueIds.map((v, i) => [v, ls[i]]));

  return {
    venues: venueIds,
    k: best.k,
    labels: byVenue(labels),
    silhouetteByK: scores.map((s) => ({ ...s, silhouette: Math.round(s.silhouette * 1000) / 1000 })),
    pam: {
      labels: byVenue(pam.labels),
      medoids: pam.medoids.map((i) => venueIds[i]),
      randIndexVsHierarchical: Math.round(randIndex(labels, pam.labels) * 1000) / 1000,
    },
    dendrogram: toDendrogram(tree, venueIds),
  };
}
