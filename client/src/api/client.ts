/** The API origin; empty in development, where Vite proxies /api to the local server. */
export const API_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');

/** An API error in the server's { error: { code, message, details } } shape. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new ApiError(
      res.status,
      body?.error?.code ?? 'HTTP_ERROR',
      body?.error?.message ?? `Request failed (${res.status})`,
      body?.error?.details,
    );
  }
  return res.json() as Promise<T>;
}

export const post = <T>(path: string, body: unknown) =>
  api<T>(path, { method: 'POST', body: JSON.stringify(body) });

export const exportUrl = (id: string, format: 'csv' | 'json') =>
  `${API_URL}/api/optimisations/${id}/export?format=${format}`;
