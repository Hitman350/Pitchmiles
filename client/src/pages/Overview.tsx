import { SEASONS } from '@pitchmiles/shared';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useSeason, useSeasons } from '../api/hooks.ts';
import { ChartTooltip, QueryState, Segmented, Tile } from '../components/ui.tsx';
import { fmtInt, fmtKm, fmtPct, fmtT, TEAM_NAMES, TEAMS } from '../format.ts';

export function useSeasonParam(fallback = 2025) {
  const [params, setParams] = useSearchParams();
  const raw = Number(params.get('season'));
  const season = (SEASONS as readonly number[]).includes(raw) ? raw : fallback;
  const setSeason = (s: number) =>
    setParams((p) => {
      p.set('season', String(s));
      return p;
    });
  return [season, setSeason] as const;
}

const axis = { stroke: 'var(--text-secondary)', fontSize: 12 };

export function Overview() {
  const [season, setSeason] = useSeasonParam();
  const seasons = useSeasons();
  const detail = useSeason(season);
  const d = detail.data;

  const trend =
    seasons.data?.seasons.map((s) => ({
      season: String(s.season),
      current: Math.round(s.baseline.co2Kg / 1000),
      switched: Math.round(s.modeSwitch.co2Kg / 1000),
      optimised: s.optimised ? Math.round(s.optimised.co2Kg / 1000) : null,
    })) ?? [];

  const ranking = d?.teams.map((t) => ({ team: t.team, km: Math.round(t.baseline.km) })) ?? [];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>IPL team travel, season by season</h1>
          <p className="muted">
            Every team's flights, coaches and CO2 in the league stage, from Cricsheet fixtures. "Current
            practice" flies every leg over 350 km; "mode switch" uses a train or coach where one qualifies;
            "full reschedule" also reorders the fixtures within the season's rules.
          </p>
        </div>
        <Segmented label="Season" options={SEASONS} value={season} onChange={setSeason} />
      </div>

      <QueryState isLoading={detail.isLoading} error={detail.error} />
      {d && (
        <>
          {d.bubble && (
            <div className="notice">
              2022 was a bio-bubble season: every league match was in Mumbai or Pune, so travel was mostly by
              coach. It serves as the low-travel comparison season.
            </div>
          )}
          {d.totals.optimised && <Headline totals={d.totals} />}
          <section className="tiles" aria-label={`${season} totals`}>
            <Tile
              label="CO2, current practice"
              value={fmtT(d.totals.baseline.co2Kg)}
              sub={`${fmtT(d.totals.modeSwitch.co2Kg)} with mode switch`}
            />
            <Tile label="Team travel" value={fmtKm(d.totals.baseline.km)} sub="all ten teams, league stage" />
            <Tile
              label="Charter flights"
              value={fmtInt(d.totals.baseline.flights)}
              sub={`${fmtInt(d.totals.modeSwitch.flights)} with mode switch`}
            />
            <Tile
              label="Most travelled"
              value={d.fairness.mostBurdened}
              sub={`${fmtKm(d.fairness.kmGap)} more than ${d.fairness.leastBurdened}`}
            />
            <Tile
              label="Unevenness (CV of km)"
              value={d.fairness.cvKm.toFixed(2)}
              sub={`max/min ratio ${d.fairness.maxMinKmRatio.toFixed(2)}`}
            />
          </section>
        </>
      )}

      <div className="grid-2">
        <section className="card">
          <h2>CO2 per season</h2>
          <p className="muted small">Tonnes of CO2, all teams, league stage.</p>
          <QueryState isLoading={seasons.isLoading} error={seasons.error} />
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={trend} margin={{ top: 10, right: 16, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="var(--grid)" vertical={false} />
              <XAxis dataKey="season" tick={axis} tickLine={false} axisLine={{ stroke: 'var(--border)' }} />
              <YAxis tick={axis} tickLine={false} axisLine={false} width={48} />
              <Tooltip
                content={({ active, payload, label }) =>
                  active && payload?.length ? (
                    <ChartTooltip
                      title={label}
                      rows={payload.map((p) => ({
                        label: String(p.name),
                        value: `${fmtInt(Number(p.value))} t`,
                        color: String(p.color),
                      }))}
                    />
                  ) : null
                }
              />
              <Legend wrapperStyle={{ fontSize: 13 }} />
              <Line
                isAnimationActive={false}
                name="Current practice"
                dataKey="current"
                stroke="var(--series-1)"
                strokeWidth={2}
                dot={{ r: 4 }}
                activeDot={{ r: 6 }}
              />
              <Line
                isAnimationActive={false}
                name="Mode switch"
                dataKey="switched"
                stroke="var(--series-2)"
                strokeWidth={2}
                dot={{ r: 4 }}
                activeDot={{ r: 6 }}
              />
              <Line
                isAnimationActive={false}
                name="Full reschedule"
                dataKey="optimised"
                stroke="var(--series-3)"
                strokeWidth={3}
                dot={{ r: 4 }}
                activeDot={{ r: 6 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </section>

        <section className="card">
          <h2>Team ranking, {season}</h2>
          <p className="muted small">
            Kilometres travelled under current practice. Select a team to see its route.
          </p>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={ranking} layout="vertical" margin={{ top: 0, right: 16, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="var(--grid)" horizontal={false} />
              <XAxis type="number" tick={axis} tickLine={false} axisLine={false} />
              <YAxis
                type="category"
                dataKey="team"
                tick={axis}
                tickLine={false}
                axisLine={false}
                width={44}
              />
              <Tooltip
                cursor={{ fill: 'var(--grid)' }}
                content={({ active, payload }) =>
                  active && payload?.length ? (
                    <ChartTooltip
                      title={TEAM_NAMES[payload[0].payload.team]}
                      rows={[{ label: 'Distance', value: fmtKm(Number(payload[0].value)) }]}
                    />
                  ) : null
                }
              />
              <Bar
                isAnimationActive={false}
                dataKey="km"
                fill="var(--series-1)"
                radius={[0, 4, 4, 0]}
                barSize={14}
              />
            </BarChart>
          </ResponsiveContainer>
        </section>
      </div>

      {d && (
        <section className="card">
          <h2>All teams, {season}</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Team</th>
                  <th className="num">km</th>
                  <th className="num">Flights</th>
                  <th className="num">CO2 (current)</th>
                  <th className="num">CO2 (mode switch)</th>
                  <th className="num">CO2 (full reschedule)</th>
                  <th className="num">Total saving</th>
                  <th className="num">Short-rest matches</th>
                </tr>
              </thead>
              <tbody>
                {d.teams.map((t) => (
                  <tr key={t.team}>
                    <td className="rank">{t.rank}</td>
                    <td>
                      <Link to={`/team/${t.team}?season=${season}`}>{TEAM_NAMES[t.team]}</Link>
                    </td>
                    <td className="num">{fmtInt(t.baseline.km)}</td>
                    <td className="num">{t.baseline.flights}</td>
                    <td className="num">{fmtT(t.baseline.co2Kg)}</td>
                    <td className="num">{fmtT(t.modeSwitch.co2Kg)}</td>
                    <td className="num">{fmtT(t.optimised?.co2Kg)}</td>
                    <td className="num">
                      {fmtPct(
                        (100 * (t.baseline.co2Kg - (t.optimised ?? t.modeSwitch).co2Kg)) / t.baseline.co2Kg,
                      )}
                    </td>
                    <td className="num">{t.baseline.shortRestMatches}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {seasons.data && (
        <section className="card">
          <h2>Repeat burden: each team's distance rank per season</h2>
          <p className="muted small">
            1 = travelled the most. A team ranked near the top year after year carries a repeated burden. 2022
            is the bubble season.
          </p>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Team</th>
                  {seasons.data.seasons.map((s) => (
                    <th key={s.season} className="num">
                      {s.season}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {TEAMS.map((team) => (
                  <tr key={team}>
                    <td>{team}</td>
                    {seasons.data.seasons.map((s) => {
                      const r = seasons.data.ranks[String(s.season)]?.[team];
                      return (
                        <td key={s.season} className={`rank ${r === 1 ? 'rank-1' : ''}`}>
                          {r ?? '–'}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}

type SeasonTotals = NonNullable<ReturnType<typeof useSeason>['data']>['totals'];

const pctCut = (before: number, after: number) => (100 * (before - after)) / before;

/** Ticks a scoreboard figure from `from` to `to` over about a second; jumps straight there with reduced motion. */
function useTicker(from: number, to: number) {
  const [value, setValue] = useState(from);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setValue(to);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / 1200);
      setValue(from + (to - from) * (1 - (1 - t) ** 3)); // ease-out: fast first, settling at the end
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [from, to]);
  return value;
}

/** The headline, as a scoreboard: today's schedule against the full reschedule, then the result. */
function Headline({ totals }: { totals: SeasonTotals }) {
  const { baseline, modeSwitch } = totals;
  const optimised = totals.optimised as NonNullable<SeasonTotals['optimised']>;
  const ticking = useTicker(baseline.co2Kg, optimised.co2Kg);
  return (
    <section className="scoreboard" aria-label="CO2 saved by rescheduling">
      <div>
        <div className="score-row">
          <span className="name">Today's schedule</span>
          <span className="score">{fmtT(baseline.co2Kg)}</span>
        </div>
        <div className="score-row win">
          <span className="name">Full reschedule</span>
          <span className="score">{fmtT(ticking)}</span>
        </div>
        <p className="score-result">
          Rescheduling cuts CO2 by {pctCut(baseline.co2Kg, optimised.co2Kg).toFixed(0)}%
        </p>
      </div>
      <div className="scoreboard-notes">
        <p>
          The same matches at the same venues, on the season's real match days, within its rules: rest days,
          venue gaps and election blackouts. No more matches on 1 rest day than the real season.
        </p>
        <ul>
          <li>
            <b>{fmtPct(pctCut(baseline.co2Kg, modeSwitch.co2Kg), 0)}</b> from taking trains and coaches where
            possible
          </li>
          <li>
            <b>{fmtPct(pctCut(modeSwitch.co2Kg, optimised.co2Kg), 0)}</b> more from reordering the fixtures
          </li>
          <li>
            <b>{fmtInt(baseline.flights - optimised.flights)} fewer charter flights</b> and{' '}
            {fmtKm(baseline.km - optimised.km)} less travel
          </li>
        </ul>
      </div>
    </section>
  );
}
