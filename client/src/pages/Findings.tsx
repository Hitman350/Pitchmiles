import 'leaflet/dist/leaflet.css';
import { CircleMarker, MapContainer, Tooltip as MapTooltip } from 'react-leaflet';
import { Bar, BarChart, CartesianGrid, ErrorBar, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useClusters, useFindings } from '../api/hooks.ts';
import { Dendrogram } from '../components/Dendrogram.tsx';
import { INDIA_BOUNDS, IndiaOutline } from '../components/RouteMap.tsx';
import { ChartTooltip, QueryState } from '../components/ui.tsx';
import { fmtInt, fmtPct, TEAM_NAMES } from '../format.ts';

const axis = { stroke: 'var(--text-secondary)', fontSize: 12 };
/** Three validated categorical slots; clusters are also labelled A, B, C so colour is never the only cue. */
const CLUSTER_COLORS = ['var(--series-1)', 'var(--series-2)', 'var(--series-3)'];
const clusterLetter = (c: number) => String.fromCharCode(65 + c);

function ClusterSection() {
  const q = useClusters();
  const d = q.data;
  if (!d) return <QueryState isLoading={q.isLoading} error={q.error} />;
  const names = Object.fromEntries(d.venues.map((v) => [v.id, v.city]));
  const clusterOf = Object.fromEntries(d.venues.map((v) => [v.id, v.cluster]));
  const groups = [...new Set(d.venues.map((v) => v.cluster))].sort();

  return (
    <section className="card">
      <h2>Venue clusters</h2>
      <p className="muted small">
        Average-linkage clustering of the 2023 to 2026 venues on travel hours by the fastest qualifying mode.
        k is chosen by silhouette; exact k-medoids (PAM) is the robustness check (Rand index{' '}
        {d.pam.randIndexVsHierarchical.toFixed(2)}, where 1 means the same grouping). Clusters seed the
        optimiser's road-trip move.
      </p>
      <div className="legend" style={{ marginBottom: '0.5rem' }}>
        {groups.map((g) => (
          <span key={g} className="badge">
            <span className="swatch" style={{ borderColor: CLUSTER_COLORS[g % 3] }} aria-hidden />
            Cluster {clusterLetter(g)}:{' '}
            {d.venues
              .filter((v) => v.cluster === g)
              .map((v) => v.city)
              .join(', ')}
          </span>
        ))}
      </div>
      <div className="grid-2">
        <div className="map">
          <MapContainer
            bounds={INDIA_BOUNDS}
            zoomSnap={0.25}
            scrollWheelZoom={false}
            style={{ height: '100%' }}
          >
            <IndiaOutline />
            {d.venues.map((v) => (
              <CircleMarker
                key={v.id}
                center={[v.lat, v.lon]}
                radius={8}
                pathOptions={{
                  color: 'var(--surface-1)',
                  weight: 2,
                  fillColor: CLUSTER_COLORS[v.cluster % 3],
                  fillOpacity: 1,
                }}
              >
                <MapTooltip>
                  {v.name}, {v.city}: cluster {clusterLetter(v.cluster)}
                </MapTooltip>
              </CircleMarker>
            ))}
          </MapContainer>
        </div>
        <div>
          <Dendrogram root={d.dendrogram} names={names} clusterOf={clusterOf} />
          <table>
            <thead>
              <tr>
                <th>k</th>
                <th className="num">Silhouette</th>
                <th className="num">Dendrogram gap (h)</th>
              </tr>
            </thead>
            <tbody>
              {d.silhouetteByK.map((s) => (
                <tr key={s.k} style={s.k === d.k ? { fontWeight: 650 } : undefined}>
                  <td>
                    {s.k}
                    {s.k === d.k ? ' (chosen)' : ''}
                  </td>
                  <td className="num">{s.silhouette.toFixed(3)}</td>
                  <td className="num">{s.mergeGap.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="small muted">With about 15 venues the silhouette is a tie-breaker, not proof.</p>
        </div>
      </div>
    </section>
  );
}

export function Findings() {
  const q = useFindings();
  const d = q.data;

  const homeData =
    d?.results
      .filter((r) => r.homeWin)
      .map((r) => {
        const h = r.homeWin as NonNullable<typeof r.homeWin>;
        return {
          ...h,
          season: String(r.season),
          rate: Math.round(h.rate * 1000) / 10,
          err: [Math.round((h.rate - h.low) * 1000) / 10, Math.round((h.high - h.rate) * 1000) / 10],
        };
      }) ?? [];

  return (
    <>
      <div>
        <h1>Findings</h1>
        <p className="muted">
          How unevenly travel falls across seasons, whether home advantage held up, and how the numbers
          compare with published figures.
        </p>
      </div>
      <QueryState isLoading={q.isLoading} error={q.error} />
      {d && (
        <>
          <section className="card">
            <h2>Fairness across seasons</h2>
            <p className="muted small">
              Coefficient of variation (CV) of team km: 0 means every team travelled the same distance. Rest
              difference: the mean gap in rest days between the two teams in a match. Current-practice modes.
            </p>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Season</th>
                    <th className="num">CV of km</th>
                    <th className="num">Max/min km</th>
                    <th className="num">Mean rest difference (days)</th>
                    <th>Most travelled</th>
                    <th>Least travelled</th>
                    <th className="num">Gap</th>
                  </tr>
                </thead>
                <tbody>
                  {d.fairness.map((f) => (
                    <tr key={f.season}>
                      <td>
                        {f.season}
                        {f.season === 2022 ? ' (bubble)' : ''}
                      </td>
                      <td className="num">{f.cvKm.toFixed(3)}</td>
                      <td className="num">{f.maxMinKmRatio.toFixed(2)}</td>
                      <td className="num">{f.meanRestDifference.toFixed(2)}</td>
                      <td>{f.mostBurdened}</td>
                      <td>{f.leastBurdened}</td>
                      <td className="num">{fmtInt(f.kmGap)} km</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="card">
            <h2>Does travel decide matches?</h2>
            <p>
              Not measurably. We checked 1,132 IPL matches (2008–2026) and every bowler and batter in them.
              Travelling 1,000 km more than the opponent didn't change the odds of winning (odds ratio 1.07,
              95% interval 0.92–1.25), and it changed a bowler's economy by less than 0.1 runs per over.
              Rest-day differences, season-long travel and injuries showed no clear link either. 32 tests in
              all, none significant after correcting for multiple tests.
            </p>
            <p className="small muted">
              What it means: a greener schedule shouldn't help or hurt any team on the field, so the case for
              it rests on cost, carbon and player welfare. "No effect found" isn't proof of zero effect: the
              data can't rule out small effects.
            </p>
          </section>

          <div className="grid-2">
            <section className="card">
              <h2>Home-win rate with 95% intervals</h2>
              <p className="muted small">
                Completed league matches with a home team (neutral games excluded). Bars show Wilson 95%
                intervals: they overlap heavily, so no season differs clearly. 2022 had no home grounds, so it
                has no rate.
              </p>
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={homeData} margin={{ top: 10, right: 16, bottom: 0, left: 0 }}>
                  <CartesianGrid stroke="var(--grid)" vertical={false} />
                  <XAxis
                    dataKey="season"
                    tick={axis}
                    tickLine={false}
                    axisLine={{ stroke: 'var(--border)' }}
                  />
                  <YAxis
                    tick={axis}
                    tickLine={false}
                    axisLine={false}
                    width={40}
                    domain={[0, 100]}
                    unit="%"
                  />
                  <Tooltip
                    cursor={{ fill: 'var(--grid)' }}
                    content={({ active, payload }) => {
                      const p = payload?.[0]?.payload;
                      return active && p ? (
                        <ChartTooltip
                          title={p.season}
                          rows={[
                            { label: 'Home wins', value: `${p.homeWins} of ${p.matches}` },
                            { label: 'Rate', value: fmtPct(p.rate) },
                            {
                              label: '95% interval',
                              value: `${fmtPct(p.low * 100)} to ${fmtPct(p.high * 100)}`,
                            },
                          ]}
                        />
                      ) : null;
                    }}
                  />
                  <Bar
                    isAnimationActive={false}
                    dataKey="rate"
                    fill="var(--series-1)"
                    radius={[4, 4, 0, 0]}
                    barSize={36}
                  >
                    <ErrorBar
                      isAnimationActive={false}
                      direction="y"
                      dataKey="err"
                      width={8}
                      stroke="var(--text-primary)"
                      strokeWidth={1.5}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
              <table>
                <thead>
                  <tr>
                    <th>Season</th>
                    <th className="num">Home wins</th>
                    <th className="num">Rate (95% interval)</th>
                    <th className="num">Spread of team win rates (SD)</th>
                  </tr>
                </thead>
                <tbody>
                  {d.results.map((r) => (
                    <tr key={r.season}>
                      <td>{r.season}</td>
                      <td className="num">
                        {r.homeWin ? `${r.homeWin.homeWins} / ${r.homeWin.matches}` : 'n/a'}
                      </td>
                      <td className="num">
                        {r.homeWin
                          ? `${fmtPct(r.homeWin.rate * 100)} (${fmtPct(r.homeWin.low * 100, 0)} to ${fmtPct(r.homeWin.high * 100, 0)})`
                          : 'n/a'}
                      </td>
                      <td className="num">{r.winRateSpread.toFixed(3)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            <section className="card">
              <h2>2025 check against Wisden</h2>
              <p className="muted small">
                Wisden published each team's planned km before the 2025 season. Our league-stage figure uses
                the same schedule, but includes the trip home during the May suspension and measures
                straight-line flights.
              </p>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Team</th>
                      <th className="num">Wisden</th>
                      <th className="num">Ours (league)</th>
                      <th className="num">Difference</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.wisden2025.map((w) => (
                      <tr key={w.team}>
                        <td>{TEAM_NAMES[w.team]}</td>
                        <td className="num">{fmtInt(w.wisdenKm)}</td>
                        <td className="num">{fmtInt(w.leagueKm)}</td>
                        <td className="num">{fmtPct(w.leagueDiffPct)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="small muted">
                {d.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            </section>
          </div>
        </>
      )}
      <ClusterSection />
    </>
  );
}
