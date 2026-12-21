import { venueClusters } from '../../data/problems.ts';
import { reference } from '../../data/reference.ts';

/** Venue clusters (average linkage on travel hours), the silhouette per k, the PAM check and the dendrogram. */
export function clusters() {
  const result = venueClusters();
  const venues = reference()
    .venues.filter((v) => result.venues.includes(v.id))
    .map((v) => ({
      id: v.id,
      name: v.name,
      city: v.city,
      lat: v.lat,
      lon: v.lon,
      cluster: result.labels[v.id],
    }));
  return { ...result, venues };
}
