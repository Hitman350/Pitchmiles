import type { Mode } from '@pitchmiles/shared';
import type { CSSProperties, ReactNode } from 'react';
import { ApiError } from '../api/client.ts';
import { MODE_COLOR, MODE_DASH, MODE_LABEL } from '../format.ts';

export function Tile({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="tile">
      <div className="label">{label}</div>
      <div className="value">{value}</div>
      {sub && <div className="sub">{sub}</div>}
    </div>
  );
}

export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <fieldset className="segmented" aria-label={label}>
      {options.map((o) => (
        <button key={o} type="button" aria-pressed={o === value} onClick={() => onChange(o)}>
          {o}
        </button>
      ))}
    </fieldset>
  );
}

export function QueryState({ isLoading, error }: { isLoading: boolean; error: unknown }) {
  if (error) {
    const message = error instanceof ApiError ? error.message : 'Could not reach the server.';
    return <div className="error">{message}</div>;
  }
  if (isLoading)
    return (
      <p className="muted loading">
        <CricketBall className="spin" /> Loading…
      </p>
    );
  return null;
}

/** A red leather ball with its stitched seam; spins while loading and rolls along progress bars. */
export function CricketBall({ className = '', style }: { className?: string; style?: CSSProperties }) {
  return (
    <svg className={`ball ${className}`} style={style} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="11" fill="#b3202a" />
      <path
        d="M8 1.8c3.2 3.4 3.2 17 0 20.4M16 1.8c-3.2 3.4-3.2 17 0 20.4"
        stroke="#f4e4cf"
        strokeWidth="1.1"
        strokeDasharray="1.4 1.3"
        fill="none"
      />
    </svg>
  );
}

export function ModeBadge({ mode }: { mode: Mode }) {
  const dash = MODE_DASH[mode];
  return (
    <span className="badge">
      <span
        className={`swatch ${dash === '10 6' ? 'dashed' : dash ? 'dotted' : ''}`}
        style={{ borderColor: MODE_COLOR[mode] }}
        aria-hidden
      />
      {MODE_LABEL[mode]}
    </span>
  );
}

export function ModeLegend() {
  return (
    <div className="legend">
      {(['charter', 'coach', 'dayTrain', 'overnightTrain'] as Mode[]).map((m) => (
        <ModeBadge key={m} mode={m} />
      ))}
    </div>
  );
}

/** Recharts tooltip body in the app's own style. */
export function ChartTooltip({
  title,
  rows,
}: {
  title: ReactNode;
  rows: { label: string; value: ReactNode; color?: string }[];
}) {
  return (
    <div className="chart-tooltip">
      <div className="t">{title}</div>
      {rows.map((r) => (
        <div key={r.label} className="badge">
          {r.color && <span className="swatch" style={{ borderColor: r.color }} aria-hidden />}
          {r.label}: <strong>{r.value}</strong>
        </div>
      ))}
    </div>
  );
}
