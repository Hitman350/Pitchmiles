import {
  type Assumptions,
  assumptionsSchema,
  DEFAULT_ASSUMPTIONS,
  FAIRNESS_STEPS,
  OPTIMISABLE_SEASONS,
  type OptimisationBody,
  SEASONS,
} from '@pitchmiles/shared';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ApiError, exportUrl } from '../api/client.ts';
import { useOptimisation, useScenario, useSeason, useStartOptimisation } from '../api/hooks.ts';
import type { OptimisationResult } from '../api/types.ts';
import { ChartTooltip, CricketBall, QueryState, Segmented, Tile } from '../components/ui.tsx';
import { fmtInt, fmtKm, fmtPct, fmtT, MODE_LABEL, TEAM_NAMES } from '../format.ts';

const axis = { stroke: 'var(--text-secondary)', fontSize: 12 };

type NumberKey =
  'partySize' | 'maxTrainHours' | 'maxBusKm' | 'charterKgPerKm' | 'coachKgPerKm' | 'railKgPerPaxKm';
const NUMBER_FIELDS: { key: NumberKey; label: string; step: number }[] = [
  { key: 'partySize', label: 'Travelling party (people)', step: 1 },
  { key: 'maxTrainHours', label: 'Max day-train hours', step: 0.5 },
  { key: 'maxBusKm', label: 'Max coach km', step: 10 },
  { key: 'charterKgPerKm', label: 'Charter kg CO2 per km', step: 0.1 },
  { key: 'coachKgPerKm', label: 'Coach kg CO2 per km', step: 0.05 },
  { key: 'railKgPerPaxKm', label: 'Rail kg CO2 per passenger-km', step: 0.0005 },
];
const BOOL_FIELDS: { key: 'railEnabled' | 'overnightTrains' | 'radiativeForcing'; label: string }[] = [
  { key: 'railEnabled', label: 'Allow trains' },
  { key: 'overnightTrains', label: 'Allow overnight trains' },
  { key: 'radiativeForcing', label: 'Count non-CO2 effects of flying (×1.9)' },
];

function ModeSwitchSection() {
  const [season, setSeason] = useState(2025);
  const [draft, setDraft] = useState<Record<string, unknown>>({ ...DEFAULT_ASSUMPTIONS });
  const [applied, setApplied] = useState<Assumptions>(DEFAULT_ASSUMPTIONS);
  const parsed = assumptionsSchema.safeParse(draft);
  const errors = parsed.success
    ? {}
    : Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message]));

  // Recalculate shortly after the last valid edit.
  useEffect(() => {
    if (!parsed.success) return;
    const t = setTimeout(() => setApplied(parsed.data), 400);
    return () => clearTimeout(t);
  }, [parsed.success, parsed.data]);

  const scenario = useScenario(season, applied);
  const s = scenario.data;

  return (
    <section className="card">
      <div className="page-head">
        <div>
          <h2>1. Mode switch: what if teams took the train or the coach?</h2>
          <p className="muted small">
            Change the assumptions; savings recalculate. Current practice flies every leg over 350 km.
          </p>
        </div>
        <Segmented label="Season" options={SEASONS} value={season} onChange={setSeason} />
      </div>

      <div className="form-grid">
        {NUMBER_FIELDS.map((f) => (
          <label key={f.key} className="field">
            {f.label}
            <input
              type="number"
              step={f.step}
              value={String(draft[f.key] ?? '')}
              aria-invalid={!!errors[f.key]}
              onChange={(e) =>
                setDraft({ ...draft, [f.key]: e.target.value === '' ? undefined : Number(e.target.value) })
              }
            />
            {errors[f.key] && <span className="field-error">{errors[f.key]}</span>}
          </label>
        ))}
        {BOOL_FIELDS.map((f) => (
          <label key={f.key} className="check">
            <input
              type="checkbox"
              checked={Boolean(draft[f.key])}
              onChange={(e) => setDraft({ ...draft, [f.key]: e.target.checked })}
            />
            {f.label}
          </label>
        ))}
        <button type="button" className="btn secondary" onClick={() => setDraft({ ...DEFAULT_ASSUMPTIONS })}>
          Reset to defaults
        </button>
      </div>

      <QueryState isLoading={scenario.isLoading} error={scenario.error} />
      {s && (
        <>
          <div className="tiles" style={{ marginTop: '1rem' }}>
            <Tile label="CO2, current practice" value={fmtT(s.league.baseline.co2Kg)} />
            <Tile label="CO2, mode switch" value={fmtT(s.league.modeSwitch.co2Kg)} />
            <Tile label="Saving" value={fmtPct(s.league.co2SavingPct)} sub={fmtT(s.league.co2SavingKg)} />
            <Tile
              label="Flights avoided"
              value={fmtInt(s.league.baseline.flights - s.league.modeSwitch.flights)}
              sub={`${s.league.railLegs} rail legs need coordination`}
            />
          </div>
          <div className="table-wrap" style={{ marginTop: '1rem' }}>
            <table>
              <thead>
                <tr>
                  <th>Team</th>
                  <th className="num">CO2 now</th>
                  <th className="num">CO2 switched</th>
                  <th className="num">Saving</th>
                  <th>Legs by mode (switched)</th>
                </tr>
              </thead>
              <tbody>
                {s.teams.map((t) => (
                  <tr key={t.team}>
                    <td>{TEAM_NAMES[t.team]}</td>
                    <td className="num">{fmtT(t.baseline.co2Kg)}</td>
                    <td className="num">{fmtT(t.modeSwitch.co2Kg)}</td>
                    <td className="num">{fmtPct(t.co2SavingPct)}</td>
                    <td className="small">
                      {Object.entries(t.modes)
                        .map(([m, n]) => `${n} ${MODE_LABEL[m as keyof typeof MODE_LABEL].toLowerCase()}`)
                        .join(' · ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

const ITERATION_OPTIONS = [50_000, 150_000, 300_000];

function OptimiserSection() {
  const [form, setForm] = useState<OptimisationBody>({
    season: 2026,
    seeds: 2,
    maxIterations: 150_000,
    fairnessWeight: 0.25,
    modeSwitch: true,
    restPriority: 'balanced',
  });
  // The run id lives in the URL (?run=…), so a result can be reloaded or shared.
  const [params, setParams] = useSearchParams();
  const runId = /^[a-f0-9]{24}$/i.test(params.get('run') ?? '') ? params.get('run') : null;
  const setRunId = (id: string | null) =>
    setParams(
      (p) => {
        if (id) p.set('run', id);
        else p.delete('run');
        return p;
      },
      { replace: true },
    );
  const start = useStartOptimisation();
  const run = useOptimisation(runId);
  const status = run.data?.status;
  const progress = run.data?.progress;
  const pct = progress?.totalIterations ? (100 * progress.iteration) / progress.totalIterations : 0;
  const busy = start.isPending || status === 'queued' || status === 'running';

  const submit = () => {
    setRunId(null);
    start.mutate(form, { onSuccess: (r) => setRunId(r.id) });
  };

  const startError =
    start.error instanceof ApiError && start.error.status === 409
      ? 'This exact run is already in progress. Wait for it to finish, then run again to get the cached result.'
      : start.error?.message;

  return (
    <section className="card">
      <h2>2. Reorder fixtures with the optimiser</h2>
      <p className="muted small">
        Keeps every pairing, venue and date slot of the real league stage, and reassigns which fixture is
        played when, within each season's rules (rest days, venue gaps, election blackouts, phases). Simulated
        annealing runs in background worker threads; each seed is an independent run.
      </p>
      <p className="muted small">
        Rest priority: Balanced avoids adding matches on 1 rest day beyond the real season's; Protect rest
        avoids them all, at a higher CO2 cost. Runs here are short (seconds), so you can try settings. The
        full-reschedule figures on the Overview come from the same optimiser run much longer offline (6 seeds
        × 16 million iterations each, rest priority Balanced), so they save more.
      </p>
      <div className="form-grid">
        <label className="field">
          Season
          <select value={form.season} onChange={(e) => setForm({ ...form, season: Number(e.target.value) })}>
            {OPTIMISABLE_SEASONS.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label className="field">
          Seeds (1 to 8)
          <input
            type="number"
            min={1}
            max={8}
            value={form.seeds}
            onChange={(e) =>
              setForm({ ...form, seeds: Math.min(8, Math.max(1, Number(e.target.value) || 1)) })
            }
          />
        </label>
        <label className="field">
          Iterations per seed
          <select
            value={form.maxIterations}
            onChange={(e) => setForm({ ...form, maxIterations: Number(e.target.value) })}
          >
            {ITERATION_OPTIONS.map((n) => (
              <option key={n} value={n}>
                {fmtInt(n)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Fairness weight
          <select
            value={form.fairnessWeight}
            onChange={(e) =>
              setForm({
                ...form,
                fairnessWeight: Number(e.target.value) as OptimisationBody['fairnessWeight'],
              })
            }
          >
            {FAIRNESS_STEPS.map((w) => (
              <option key={w} value={w}>
                {w}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Rest priority
          <select
            value={form.restPriority}
            onChange={(e) =>
              setForm({ ...form, restPriority: e.target.value as OptimisationBody['restPriority'] })
            }
          >
            <option value="off">Off (CO2 only)</option>
            <option value="balanced">Balanced</option>
            <option value="protect">Protect rest</option>
          </select>
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={form.modeSwitch}
            onChange={(e) => setForm({ ...form, modeSwitch: e.target.checked })}
          />
          Use mode switching while reordering
        </label>
        <button type="button" className="btn" disabled={busy} onClick={submit}>
          {busy ? 'Running…' : 'Run optimiser'}
        </button>
      </div>

      {startError && (
        <div className="error" style={{ marginTop: '1rem' }}>
          {startError}
        </div>
      )}
      {run.error && <QueryState isLoading={false} error={run.error} />}

      {runId && (status === 'queued' || status === 'running') && (
        <div style={{ marginTop: '1rem' }} role="status">
          <p className="small muted">
            {status === 'queued'
              ? 'Queued: waiting for the job runner…'
              : `Running: ${fmtInt(progress?.iteration)} of ${fmtInt(progress?.totalIterations)} iterations, ${progress?.seedsDone ?? 0} seeds done${progress?.bestCo2Kg ? `, best so far ${fmtT(progress.bestCo2Kg)}` : ''}.`}
          </p>
          <div className="progress-track" aria-hidden>
            <div className="progress">
              <div style={{ width: `${pct}%` }} />
            </div>
            <CricketBall className="roll" style={{ left: `${pct}%` }} />
          </div>
        </div>
      )}
      {status === 'failed' && (
        <div className="error" style={{ marginTop: '1rem' }}>
          The run failed: {run.data?.error}
        </div>
      )}
      {status === 'done' && run.data?.result && runId && (
        <>
          <h3 style={{ marginTop: '1.25rem' }}>Results for {run.data.season}</h3>
          <Results id={runId} season={run.data.season} r={run.data.result} />
        </>
      )}
    </section>
  );
}

type Side = OptimisationResult['comparison']['original'];

/** Rows of the before-vs-after scorecard. Lower is better on every row. */
const SCORECARD: { label: string; value: (t: Side) => number; show: (x: number) => string }[] = [
  { label: 'CO2', value: (t) => t.co2Kg / 1000, show: (x) => `${fmtInt(Math.round(x))} t` },
  { label: 'Distance', value: (t) => t.km, show: (x) => fmtKm(x) },
  { label: 'Charter flights', value: (t) => t.flights, show: (x) => fmtInt(x) },
  { label: 'Hours travelling', value: (t) => t.hours, show: (x) => fmtInt(x) },
  {
    label: 'Matches on 1 rest day or less (all teams)',
    value: (t) => t.shortRestMatches,
    show: (x) => fmtInt(x),
  },
  {
    label: 'Rest-day imbalance between opponents (days)',
    value: (t) => t.meanRestDifference,
    show: (x) => x.toFixed(2),
  },
  { label: 'Travel gap, most vs least travelled team', value: (t) => t.kmGap, show: (x) => fmtKm(x) },
];

function Scorecard({ before, after }: { before: Side; after: Side }) {
  return (
    <div className="table-wrap">
      <h3>What changes for the teams</h3>
      <table>
        <thead>
          <tr>
            <th />
            <th className="num">Current schedule</th>
            <th className="num">Optimised</th>
            <th className="num">Change</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {SCORECARD.map((row) => {
            const b = row.value(before);
            const a = row.value(after);
            // Compare what is shown, so a row never says "Better" while both numbers look the same.
            const same = row.show(a) === row.show(b);
            const verdict = same ? 'Same' : a < b ? 'Better' : 'Worse';
            return (
              <tr key={row.label}>
                <td>{row.label}</td>
                <td className="num">{row.show(b)}</td>
                <td className="num">{row.show(a)}</td>
                <td className="num">
                  {same || b === 0 ? '–' : `${a > b ? '+' : ''}${fmtPct((100 * (a - b)) / b)}`}
                </td>
                <td className={verdict === 'Worse' ? 'worse' : verdict === 'Same' ? 'muted' : undefined}>
                  {verdict}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="small muted">
        Current schedule = the real fixture order with today's travel (coach up to 350 km, otherwise flights).
        Optimised = the new order with the recommended travel. League stage only. Lower is better on every
        row.
      </p>
    </div>
  );
}

function Results({ id, season, r }: { id: string; season: number; r: OptimisationResult }) {
  // The best reschedule found offline for this season (longer search), shown next to this run for comparison.
  const saved = useSeason(season).data?.totals.optimised;
  const c = r.comparison;
  const bars = [
    { name: 'Current practice', co2: Math.round(c.original.co2Kg / 1000), fill: 'var(--series-1)' },
    { name: 'Mode switch', co2: Math.round(c.modeSwitched.co2Kg / 1000), fill: 'var(--series-2)' },
    { name: 'This run', co2: Math.round(c.optimised.co2Kg / 1000), fill: 'var(--series-3)' },
    ...(saved
      ? [{ name: 'Best saved reschedule', co2: Math.round(saved.co2Kg / 1000), fill: 'var(--accent)' }]
      : []),
  ];
  const teams = r.perTeam.map((t) => ({
    team: t.team,
    original: Math.round(t.originalCo2Kg / 1000),
    switched: Math.round(t.modeSwitchedCo2Kg / 1000),
    optimised: Math.round(t.optimisedCo2Kg / 1000),
  }));

  return (
    <div style={{ display: 'grid', gap: '1rem', marginTop: '1rem' }}>
      <div className="tiles">
        <Tile
          label="This run's saving"
          value={fmtPct(c.totalSavingPct)}
          sub="league stage, against current practice"
        />
        {saved && (
          <Tile
            label="Best saved reschedule"
            value={fmtPct((100 * (c.original.co2Kg - saved.co2Kg)) / c.original.co2Kg)}
            sub="same optimiser, longer offline search (shown on the Overview)"
          />
        )}
        <Tile label="From mode switch" value={fmtPct(c.modeSwitchSavingPct)} />
        <Tile label="From reordering" value={fmtPct(c.reorderSavingPct)} sub="on top of the mode switch" />
        <Tile
          label="Distance"
          value={fmtKm(c.optimised.km)}
          sub={`was ${fmtKm(c.original.km)}; CV ${c.original.cvKm.toFixed(2)} → ${c.optimised.cvKm.toFixed(2)}`}
        />
        <Tile
          label="Gap to lower bound"
          value={fmtPct(r.gapPct, 0)}
          sub={`bound ${fmtT(r.lowerBoundKg)}; loose, ignores dates`}
        />
        <Tile
          label="Compute footprint"
          value={`${r.computeCo2G.toFixed(3)} g CO2`}
          sub={`${r.cpuSeconds.toFixed(1)} CPU-s; upper bound, Singapore grid`}
        />
      </div>

      <Scorecard before={c.original} after={c.optimised} />

      <div className="grid-2">
        <div>
          <h3>League-stage CO2 (tonnes)</h3>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={bars} margin={{ top: 10, right: 16, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="var(--grid)" vertical={false} />
              <XAxis dataKey="name" tick={axis} tickLine={false} axisLine={{ stroke: 'var(--border)' }} />
              <YAxis tick={axis} tickLine={false} axisLine={false} width={48} />
              <Tooltip
                cursor={{ fill: 'var(--grid)' }}
                content={({ active, payload }) =>
                  active && payload?.length ? (
                    <ChartTooltip
                      title={payload[0].payload.name}
                      rows={[{ label: 'CO2', value: `${fmtInt(Number(payload[0].value))} t` }]}
                    />
                  ) : null
                }
              />
              <Bar
                isAnimationActive={false}
                dataKey="co2"
                radius={[4, 4, 0, 0]}
                barSize={48}
                label={{ position: 'top', fontSize: 12, fill: 'var(--text-primary)' }}
              >
                {bars.map((b) => (
                  <Cell key={b.name} fill={b.fill} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div>
          <h3>Per team (tonnes CO2)</h3>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={teams} margin={{ top: 10, right: 16, bottom: 0, left: 0 }} barGap={2}>
              <CartesianGrid stroke="var(--grid)" vertical={false} />
              <XAxis dataKey="team" tick={axis} tickLine={false} axisLine={{ stroke: 'var(--border)' }} />
              <YAxis tick={axis} tickLine={false} axisLine={false} width={40} />
              <Tooltip
                cursor={{ fill: 'var(--grid)' }}
                content={({ active, payload, label }) =>
                  active && payload?.length ? (
                    <ChartTooltip
                      title={TEAM_NAMES[String(label)]}
                      rows={payload.map((p) => ({
                        label: String(p.name),
                        value: `${fmtInt(Number(p.value))} t`,
                        color: String(p.color),
                      }))}
                    />
                  ) : null
                }
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar
                isAnimationActive={false}
                name="Current"
                dataKey="original"
                fill="var(--series-1)"
                radius={[4, 4, 0, 0]}
              />
              <Bar
                isAnimationActive={false}
                name="Mode switch"
                dataKey="switched"
                fill="var(--series-2)"
                radius={[4, 4, 0, 0]}
              />
              <Bar
                isAnimationActive={false}
                name="Reordered"
                dataKey="optimised"
                fill="var(--series-3)"
                radius={[4, 4, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Seed</th>
              <th className="num">Start CO2</th>
              <th className="num">Best CO2</th>
              <th className="num">CV of km</th>
              <th className="num">Soft-rule breaches</th>
            </tr>
          </thead>
          <tbody>
            {r.seeds.map((s) => (
              <tr key={s.seed}>
                <td>
                  {s.seed}
                  {s.seed === r.best.seed ? ' (best)' : ''}
                </td>
                <td className="num">{fmtT(s.startCo2Kg)}</td>
                <td className="num">{fmtT(s.co2Kg)}</td>
                <td className="num">{s.cvKm.toFixed(3)}</td>
                <td className="num">{s.softBreaches}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="small muted">
          Across seeds: mean {fmtT(r.seedStats.meanCo2Kg)}, spread (SD) {fmtT(r.seedStats.sdCo2Kg)}. Every
          saved schedule passed the strict feasibility checker. Results are good schedules, not proven
          optimal.
        </p>
      </div>

      <div className="filters">
        <a className="btn secondary" href={exportUrl(id, 'csv')}>
          Download fixtures (CSV)
        </a>
        <a className="btn secondary" href={exportUrl(id, 'json')}>
          Download fixtures (JSON)
        </a>
      </div>
    </div>
  );
}

export function Optimise() {
  return (
    <>
      <div>
        <h1>Cut the travel</h1>
        <p className="muted">Two levers: change how teams travel, then change the order they play in.</p>
      </div>
      <ModeSwitchSection />
      <OptimiserSection />
    </>
  );
}
