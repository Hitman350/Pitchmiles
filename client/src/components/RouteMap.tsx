import type { Mode } from '@pitchmiles/shared';
import 'leaflet/dist/leaflet.css';
import type { FeatureCollection } from 'geojson';
import { CircleMarker, GeoJSON, MapContainer, Polyline, TileLayer, Tooltip } from 'react-leaflet';
import india from '../assets/india.json';
import states from '../assets/india-states.json';
import { fmtKm, MODE_COLOR, MODE_DASH, MODE_LABEL } from '../format.ts';

export interface MapVenue {
  id: string;
  name: string;
  city: string;
  lat: number;
  lon: number;
}

export interface MapLeg {
  from: string;
  to: string;
  mode: Mode;
  km: number;
  date: string;
}

/**
 * Esri terrain plus Esri's borders-and-places layer (which leaves disputed lines out), with India's official
 * boundary (Survey of India, including all of Jammu & Kashmir and Ladakh) and state borders drawn on top.
 * Simplified from DataMeet's india-composite (CC0) and states (CC BY 4.0) GeoJSON.
 */
export function IndiaOutline() {
  return (
    <>
      <TileLayer
        attribution="Terrain and places: Esri, US National Park Service"
        url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Physical_Map/MapServer/tile/{z}/{y}/{x}"
        maxNativeZoom={8}
      />
      <TileLayer url="https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}" />
      <GeoJSON
        data={states as FeatureCollection}
        interactive={false}
        style={{ color: 'var(--turf)', weight: 0.8, opacity: 0.45, dashArray: '4 3' }}
        attribution='States: <a href="https://github.com/datameet/maps">DataMeet</a> (CC BY 4.0)'
      />
      <GeoJSON
        data={india as FeatureCollection}
        interactive={false}
        style={{ color: 'var(--turf)', weight: 1.6, fill: false }}
        attribution='India boundary: <a href="https://github.com/datameet/maps">DataMeet</a> (CC0)'
      />
    </>
  );
}

/** Maps frame the whole country, so the full official boundary is always in view. */
export const INDIA_BOUNDS: [[number, number], [number, number]] = [
  [6.5, 68],
  [37.3, 97.5],
];

export function RouteMap({ venues, legs, base }: { venues: MapVenue[]; legs: MapLeg[]; base?: string }) {
  const at = new Map(venues.map((v) => [v.id, [v.lat, v.lon] as [number, number]]));
  return (
    <div className="map">
      <MapContainer
        key={venues.map((v) => v.id).join()}
        bounds={INDIA_BOUNDS}
        zoomSnap={0.25}
        scrollWheelZoom={false}
        style={{ height: '100%' }}
      >
        <IndiaOutline />
        {legs
          .filter((l) => l.mode !== 'none' && at.has(l.from) && at.has(l.to))
          .map((l, i) => (
            <Polyline
              // biome-ignore lint/suspicious/noArrayIndexKey: legs have no id and keep their order
              key={i}
              positions={[at.get(l.from) as [number, number], at.get(l.to) as [number, number]]}
              pathOptions={{
                color: MODE_COLOR[l.mode],
                weight: 2.5,
                opacity: 0.85,
                dashArray: MODE_DASH[l.mode],
              }}
            >
              <Tooltip sticky>
                {l.date}: {l.from} → {l.to}, {MODE_LABEL[l.mode]}, {fmtKm(l.km)}
              </Tooltip>
            </Polyline>
          ))}
        {venues.map((v) => (
          <CircleMarker
            key={v.id}
            center={[v.lat, v.lon]}
            radius={v.id === base ? 8 : 5}
            pathOptions={{
              color: 'var(--surface-1)',
              weight: 2,
              fillColor: 'var(--text-primary)',
              fillOpacity: 1,
            }}
          >
            <Tooltip>
              {v.name}, {v.city}
              {v.id === base ? ' (base)' : ''}
            </Tooltip>
          </CircleMarker>
        ))}
      </MapContainer>
    </div>
  );
}
