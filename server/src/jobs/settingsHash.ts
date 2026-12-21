import { createHash } from 'node:crypto';
import { ENGINE_VERSION } from '../engine/version.ts';

/** JSON with object keys sorted at every level, so key order never changes the result. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/** SHA-256 over the canonical settings, the seed list and the engine version. */
export function settingsHash(settings: Record<string, unknown>, seeds: number[]): string {
  return createHash('sha256')
    .update(canonicalJson({ settings, seeds, engine: ENGINE_VERSION }))
    .digest('hex');
}
