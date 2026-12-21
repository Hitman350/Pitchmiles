import type { Schedule } from './evaluator.ts';
import type { SeasonProblem } from './problem.ts';
import { randInt } from './rng.ts';

/**
 * Neighbourhood moves. Every slot is always filled, so each move is a permutation of fixtures
 * among slots of one phase; slot 0 (the pinned opener) is never touched.
 *
 * A "move one match to a free slot" move doesn't apply: the season's real slots are all used.
 */
export interface Move {
  kind: 'swap' | 'swapDays' | 'reverseBlock' | 'roadTrip';
  fixtures: number[];
  slots: number[];
}

/** Slots grouped by phase and by date, prepared once per problem. */
export interface MoveTables {
  /** Movable slots (not slot 0) in each phase, in play order. */
  phaseSlots: Map<number, number[]>;
  /** Dates as lists of slots; only dates without slot 0. */
  days: { phase: number; slots: number[] }[];
}

export function moveTables(p: SeasonProblem): MoveTables {
  const phaseSlots = new Map<number, number[]>();
  const byDay = new Map<number, { phase: number; slots: number[] }>();
  p.slots.forEach((s, i) => {
    if (i === p.fixtures[p.pinnedFixture].originalSlot) return;
    phaseSlots.set(s.phase, [...(phaseSlots.get(s.phase) ?? []), i]);
    const d = byDay.get(s.day) ?? { phase: s.phase, slots: [] };
    d.slots.push(i);
    byDay.set(s.day, d);
  });
  // A date that shares its day with the pinned slot would lose a slot here; drop it from day swaps.
  const pinnedDay = p.slots[p.fixtures[p.pinnedFixture].originalSlot].day;
  byDay.delete(pinnedDay);
  return { phaseSlots, days: [...byDay.values()] };
}

/** Exchange two fixtures' slots. */
function swap(sch: Schedule, s1: number, s2: number): Move {
  const f1 = sch.fixtureAt[s1];
  const f2 = sch.fixtureAt[s2];
  return { kind: 'swap', fixtures: [f1, f2], slots: [s2, s1] };
}

function randomSwap(sch: Schedule, t: MoveTables, rng: () => number): Move | null {
  const phases = [...t.phaseSlots.values()].filter((s) => s.length > 1);
  if (!phases.length) return null;
  const slots = phases[randInt(rng, phases.length)];
  const i = randInt(rng, slots.length);
  let j = randInt(rng, slots.length - 1);
  if (j >= i) j++;
  return swap(sch, slots[i], slots[j]);
}

/** Swap every fixture of one date with another date of the same phase and match count. */
function swapDays(sch: Schedule, t: MoveTables, rng: () => number): Move | null {
  const d1 = t.days[randInt(rng, t.days.length)];
  const options = t.days.filter(
    (d) => d !== d1 && d.phase === d1.phase && d.slots.length === d1.slots.length,
  );
  if (!options.length) return null;
  const d2 = options[randInt(rng, options.length)];
  const fixtures = [...d1.slots, ...d2.slots].map((s) => sch.fixtureAt[s]);
  return { kind: 'swapDays', fixtures, slots: [...d2.slots, ...d1.slots] };
}

/** Reverse the order of fixtures across a run of 2 to 10 consecutive slots in one phase. */
function reverseBlock(sch: Schedule, t: MoveTables, rng: () => number): Move | null {
  const phases = [...t.phaseSlots.values()].filter((s) => s.length > 2);
  if (!phases.length) return null;
  const slots = phases[randInt(rng, phases.length)];
  const len = 2 + randInt(rng, Math.min(9, slots.length - 1));
  const start = randInt(rng, slots.length - len + 1);
  const block = slots.slice(start, start + len);
  return {
    kind: 'reverseBlock',
    fixtures: block.map((s) => sch.fixtureAt[s]),
    slots: [...block].reverse(),
  };
}

/**
 * Road trip: take a team's away match A and its next match C, and pull another away match B in the
 * same venue cluster into C's slot, so the team goes A → B without crossing the country in between.
 */
function roadTrip(sch: Schedule, _t: MoveTables, rng: () => number): Move | null {
  const { p } = sch;
  const team = randInt(rng, p.teams.length);
  const order = [...sch.teamFix[team]].sort((x, y) => sch.slotOf[x] - sch.slotOf[y]);
  const pinnedSlot = p.fixtures[p.pinnedFixture].originalSlot;
  const i = randInt(rng, order.length - 1);
  const a = order[i];
  const c = order[i + 1];
  if (p.fixtures[a].home === team) return null;
  const cluster = p.cluster[p.fixtures[a].venue];
  const candidates = order.filter(
    (b, k) =>
      k > i + 1 &&
      p.fixtures[b].home !== team &&
      p.cluster[p.fixtures[b].venue] === cluster &&
      p.fixtures[b].phase === p.fixtures[c].phase,
  );
  if (!candidates.length || sch.slotOf[c] === pinnedSlot) return null;
  const b = candidates[randInt(rng, candidates.length)];
  return { ...swap(sch, sch.slotOf[b], sch.slotOf[c]), kind: 'roadTrip' };
}

/** Pick a move: about 55% swap, 20% day swap, 15% block reversal, 10% road trip. Falls back to a swap. */
export function proposeMove(sch: Schedule, t: MoveTables, rng: () => number): Move | null {
  const r = rng();
  const move =
    r < 0.55
      ? null
      : r < 0.75
        ? swapDays(sch, t, rng)
        : r < 0.9
          ? reverseBlock(sch, t, rng)
          : roadTrip(sch, t, rng);
  return move ?? randomSwap(sch, t, rng);
}
