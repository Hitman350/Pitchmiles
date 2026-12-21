import { coefficientOfVariation } from '../fairness.ts';
import { BREAK_DAYS, REST_BUCKETS, restBucket, type SeasonProblem } from './problem.ts';

/** CO2-equivalent penalty (kg) for each soft-rule breach: an afternoon match straight after a night one,
 * or an away run longer than the season's real longest. */
export const SOFT_PENALTY_KG = 500;
const AMPLE_BUCKET = REST_BUCKETS - 1;

interface TeamEval {
  co2: number;
  km: number;
  viol: number;
  soft: number;
  shortRest: number;
}

/**
 * A schedule (slotOf[fixture] = slot) with each team's and venue's cost kept separately,
 * so a move only recomputes the 2 to 4 teams and venues it touches (delta evaluation).
 */
export class Schedule {
  readonly p: SeasonProblem;
  slotOf: Int32Array;
  /** The inverse: fixtureAt[slot] = fixture. */
  readonly fixtureAt: Int32Array;
  readonly teamFix: number[][];
  readonly venueFix: number[][];
  readonly team: TeamEval[];
  readonly venueViol: Int32Array;
  maskViol = 0;

  constructor(p: SeasonProblem, slotOf: Int32Array) {
    this.p = p;
    this.slotOf = Int32Array.from(slotOf);
    this.fixtureAt = new Int32Array(slotOf.length);
    this.slotOf.forEach((s, f) => {
      this.fixtureAt[s] = f;
    });
    this.teamFix = p.teams.map((_, t) => p.fixtures.flatMap((f, i) => (f.teams.includes(t) ? [i] : [])));
    this.venueFix = p.venues.map((_, v) => p.fixtures.flatMap((f, i) => (f.venue === v ? [i] : [])));
    this.team = p.teams.map((_, t) => this.evalTeam(t));
    this.venueViol = Int32Array.from(p.venues.map((_, v) => this.evalVenue(v)));
    for (let f = 0; f < p.fixtures.length; f++) this.maskViol += this.mask(f);
  }

  private mask(f: number): number {
    return this.p.allowed[this.p.fixtures[f].venue * this.p.slots.length + this.slotOf[f]] ? 0 : 1;
  }

  private leg(from: number, to: number, bucket: number) {
    const i = (from * this.p.venues.length + to) * REST_BUCKETS + bucket;
    return { co2: this.p.co2[i], km: this.p.km[i] };
  }

  /** One team's travel, hard-rule breaches and soft-rule breaches, from scratch. */
  evalTeam(t: number): TeamEval {
    const { p, slotOf } = this;
    const order = [...this.teamFix[t]].sort((x, y) => slotOf[x] - slotOf[y]);
    const base = p.bases[t];
    const out: TeamEval = { co2: 0, km: 0, viol: 0, soft: 0, shortRest: 0 };
    const add = (from: number, to: number, bucket: number) => {
      const c = this.leg(from, to, bucket);
      out.co2 += c.co2;
      out.km += c.km;
    };

    let prevVenue = base;
    let prevSlot = -1;
    let awayRun = 0;
    for (const f of order) {
      const fx = p.fixtures[f];
      const slot = p.slots[slotOf[f]];
      if (prevSlot < 0) {
        add(base, fx.venue, AMPLE_BUCKET);
      } else {
        const prev = p.slots[prevSlot];
        const gap = slot.day - prev.day;
        if (gap < p.minTeamGap) out.viol++;
        if (gap <= 2) out.shortRest++; // 1 rest day or fewer
        if (gap > BREAK_DAYS) {
          add(prevVenue, base, AMPLE_BUCKET);
          add(base, fx.venue, AMPLE_BUCKET);
        } else {
          add(prevVenue, fx.venue, restBucket(gap));
        }
        if (prev.time === '19:30' && slot.time === '15:30' && gap <= 2) out.soft++;
      }
      awayRun = fx.home === t ? 0 : awayRun + 1;
      if (awayRun > p.maxAwayRun) out.soft++;
      prevVenue = fx.venue;
      prevSlot = slotOf[f];
    }
    add(prevVenue, base, AMPLE_BUCKET);
    return out;
  }

  evalVenue(v: number): number {
    const { p, slotOf } = this;
    const days = this.venueFix[v].map((f) => p.slots[slotOf[f]].day).sort((x, y) => x - y);
    let viol = 0;
    for (let i = 1; i < days.length; i++) {
      const gap = days[i] - days[i - 1];
      if (gap === 0 || gap < p.venueMinGap[v]) viol++;
    }
    return viol;
  }

  co2(): number {
    return this.team.reduce((s, t) => s + t.co2, 0);
  }
  kmCv(): number {
    return coefficientOfVariation(this.team.map((t) => t.km));
  }
  shortRest(): number {
    return this.team.reduce((s, t) => s + t.shortRest, 0);
  }
  violations(): number {
    return (
      this.team.reduce((s, t) => s + t.viol, 0) + this.venueViol.reduce((s, x) => s + x, 0) + this.maskViol
    );
  }
  soft(): number {
    return this.team.reduce((s, t) => s + t.soft, 0);
  }

  /** The objective without hard-rule penalties: CO2 plus the fairness term plus soft penalties. */
  softCost(): number {
    const co2 = this.co2();
    return (
      co2 +
      this.p.fairnessWeight * this.kmCv() * co2 +
      SOFT_PENALTY_KG * this.soft() +
      this.p.shortRestPenaltyKg * Math.max(0, this.shortRest() - this.p.shortRestFree)
    );
  }

  cost(penaltyWeight: number): number {
    return this.softCost() + penaltyWeight * this.violations();
  }

  /**
   * Moves fixtures to new slots (a permutation among their current slots) and updates only what they touch.
   * Returns an undo function that restores the previous state exactly.
   */
  apply(moved: number[], newSlots: number[]): () => void {
    const { p } = this;
    const oldSlots = moved.map((f) => this.slotOf[f]);
    const teams = new Set<number>();
    const venues = new Set<number>();
    for (const f of moved) {
      teams.add(p.fixtures[f].teams[0]);
      teams.add(p.fixtures[f].teams[1]);
      venues.add(p.fixtures[f].venue);
    }
    const oldTeam = [...teams].map((t) => [t, this.team[t]] as const);
    const oldVenue = [...venues].map((v) => [v, this.venueViol[v]] as const);
    const oldMask = this.maskViol;

    for (const f of moved) this.maskViol -= this.mask(f);
    moved.forEach((f, i) => {
      this.slotOf[f] = newSlots[i];
      this.fixtureAt[newSlots[i]] = f;
    });
    for (const f of moved) this.maskViol += this.mask(f);
    for (const t of teams) this.team[t] = this.evalTeam(t);
    for (const v of venues) this.venueViol[v] = this.evalVenue(v);

    return () => {
      moved.forEach((f, i) => {
        this.slotOf[f] = oldSlots[i];
        this.fixtureAt[oldSlots[i]] = f;
      });
      for (const [t, e] of oldTeam) this.team[t] = e;
      for (const [v, x] of oldVenue) this.venueViol[v] = x;
      this.maskViol = oldMask;
    };
  }
}
