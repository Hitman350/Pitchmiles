import type { TeamId } from '@pitchmiles/shared';
import mongoose from 'mongoose';
import { TeamSeasonModel, VenueModel } from '../../db/models.ts';
import { notFound } from '../../errors.ts';

/** A team's season route: legs under current practice and with mode switching, plus venue coordinates for the map. */
export async function teamRoute(team: TeamId, season: number) {
  const docs = await TeamSeasonModel.find({ team, season }).lean();
  const baseline = docs.find((d) => d.policy === 'baseline');
  const modeSwitch = docs.find((d) => d.policy === 'switch');
  const optimised = docs.find((d) => d.policy === 'optimised');
  if (!baseline || !modeSwitch) throw notFound(`${team} in ${season}`);

  const venueIds = [...new Set(modeSwitch.legs.flatMap((l) => [l.from, l.to]))].filter(
    (v): v is string => !!v,
  );
  const venues = await VenueModel.find({ _id: mongoose.trusted({ $in: venueIds }) }, { aliases: 0 }).lean();

  return {
    team,
    season,
    base: baseline.base,
    rank: baseline.rank,
    totals: {
      baseline: baseline.totals,
      modeSwitch: modeSwitch.totals,
      optimised: optimised?.totals ?? null,
    },
    // Legs line up one to one: both policies use the same match order.
    legs: modeSwitch.legs.map((l, i) => ({
      ...l,
      baselineMode: baseline.legs[i]?.mode,
      baselineCo2Kg: baseline.legs[i]?.co2Kg,
    })),
    venues: venues.map((v) => ({ id: v._id, name: v.name, city: v.city, lat: v.lat, lon: v.lon })),
  };
}
