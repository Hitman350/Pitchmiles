import { SEASONS } from '@pitchmiles/shared';
import { useNavigate, useParams } from 'react-router';
import { useTeamRoute } from '../api/hooks.ts';
import { RouteMap } from '../components/RouteMap.tsx';
import { ModeBadge, ModeLegend, QueryState, Segmented, Tile } from '../components/ui.tsx';
import { fmtInt, fmtKm, fmtPct, fmtT, TEAM_NAMES, TEAMS } from '../format.ts';
import { useSeasonParam } from './Overview.tsx';

export function Team() {
  const params = useParams();
  const team = (TEAMS as readonly string[]).includes(params.team ?? '') ? (params.team as string) : 'RCB';
  const [season, setSeason] = useSeasonParam();
  const navigate = useNavigate();
  const route = useTeamRoute(team, season);
  const d = route.data;
  const venueName = new Map(d?.venues.map((v) => [v.id, v.city]) ?? []);
  const name = (id: string) => venueName.get(id) ?? id;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{TEAM_NAMES[team]}</h1>
          <p className="muted">
            The season's route, leg by leg, with the lowest-CO2 mode that qualifies under the default
            assumptions.
          </p>
        </div>
        <div className="filters">
          <label className="field">
            Team
            <select value={team} onChange={(e) => navigate(`/team/${e.target.value}?season=${season}`)}>
              {TEAMS.map((t) => (
                <option key={t} value={t}>
                  {TEAM_NAMES[t]}
                </option>
              ))}
            </select>
          </label>
          <Segmented label="Season" options={SEASONS} value={season} onChange={setSeason} />
        </div>
      </div>

      <QueryState isLoading={route.isLoading} error={route.error} />
      {d && (
        <>
          <section className="tiles">
            <Tile label="Distance rank" value={`${d.rank} of 10`} sub="1 = travelled the most" />
            <Tile
              label="Distance"
              value={fmtKm(d.totals.baseline.km)}
              sub={`longest leg ${fmtKm(d.totals.baseline.longestLegKm)}`}
            />
            <Tile
              label="CO2, current practice"
              value={fmtT(d.totals.baseline.co2Kg)}
              sub={`${d.totals.baseline.flights} charter flights`}
            />
            <Tile
              label="CO2, mode switch"
              value={fmtT(d.totals.modeSwitch.co2Kg)}
              sub={`${d.totals.modeSwitch.flights} flights; ${d.legs.filter((l) => l.needsCoordination).length} rail legs`}
            />
            {d.totals.optimised && (
              <Tile
                label="CO2, full reschedule"
                value={fmtT(d.totals.optimised.co2Kg)}
                sub={`${fmtPct((100 * (d.totals.baseline.co2Kg - d.totals.optimised.co2Kg)) / d.totals.baseline.co2Kg, 0)} less than today`}
              />
            )}
            <Tile
              label="Short-rest matches"
              value={d.totals.baseline.shortRestMatches}
              sub="1 rest day or fewer"
            />
          </section>

          <section className="card">
            <div className="page-head">
              <h2>Route map, {season}</h2>
              <ModeLegend />
            </div>
            <RouteMap venues={d.venues} legs={d.legs} base={d.base} />
          </section>

          <section className="card">
            <h2>Legs</h2>
            <p className="muted small">
              Rest days = days between matches minus one. A gap of more than 7 days sends the team home. Rail
              legs need reserved coaches booked 30 days ahead, a security escort and a kit truck.
            </p>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>From</th>
                    <th>To</th>
                    <th className="num">Rest days</th>
                    <th>Current practice</th>
                    <th>Recommended</th>
                    <th className="num">km</th>
                    <th className="num">CO2 (kg)</th>
                    <th className="num">Saving (kg)</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {d.legs.map((l, i) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: legs have no id and keep their order
                    <tr key={i}>
                      <td>{l.date}</td>
                      <td>{name(l.from)}</td>
                      <td>{name(l.to)}</td>
                      <td className="num">
                        {l.restDays <= 1 && <span className="flag short-rest">Short rest</span>} {l.restDays}
                      </td>
                      <td>
                        <ModeBadge mode={l.baselineMode} />
                      </td>
                      <td>
                        <ModeBadge mode={l.mode} />
                      </td>
                      <td className="num">{fmtInt(l.km)}</td>
                      <td className="num">{fmtInt(l.co2Kg)}</td>
                      <td className="num">{fmtInt(l.baselineCo2Kg - l.co2Kg)}</td>
                      <td>
                        {l.needsCoordination && (
                          <span className="flag">Needs BCCI and Railways coordination</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="small muted">Short rest = 1 rest day or fewer before the match.</p>
              <button
                type="button"
                className="btn secondary"
                onClick={() => downloadCsv(`${team}-${season}-legs.csv`, legsCsv(d.legs, name))}
              >
                Download legs (CSV)
              </button>
            </div>
          </section>
        </>
      )}
    </>
  );
}

type TeamLeg = NonNullable<ReturnType<typeof useTeamRoute>['data']>['legs'][number];

/** Same rule as the server export: a leading ' stops spreadsheets running a cell as a formula. */
function csvCell(value: unknown): string {
  let s = value == null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

function legsCsv(legs: TeamLeg[], name: (id: string) => string): string {
  const header = 'date,from,to,restDays,currentMode,recommendedMode,km,co2Kg,savingKg,needsRailCoordination';
  const rows = legs.map((l) =>
    [
      l.date,
      name(l.from),
      name(l.to),
      l.restDays,
      l.baselineMode,
      l.mode,
      l.km,
      l.co2Kg,
      Math.round((l.baselineCo2Kg - l.co2Kg) * 10) / 10,
      l.needsCoordination,
    ]
      .map(csvCell)
      .join(','),
  );
  return `${header}\n${rows.join('\n')}\n`;
}

function downloadCsv(filename: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
