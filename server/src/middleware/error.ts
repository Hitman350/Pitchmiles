import type { ErrorRequestHandler, RequestHandler } from 'express';
import mongoose from 'mongoose';
import { ZodError } from 'zod';
import { AppError } from '../errors.ts';

/** Field-level messages keyed by dotted path, e.g. { "assumptions.partySize": ["Too small: ..."] }. */
export function fieldErrors(err: ZodError) {
  const fields: Record<string, string[]> = {};
  for (const issue of err.issues) {
    const key = issue.path.join('.') || '(body)';
    fields[key] = [...(fields[key] ?? []), issue.message];
  }
  return { fieldErrors: fields };
}

export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(new AppError(404, 'NOT_FOUND', `No route for ${req.method} ${req.path}`));
};

/**
 * The single place errors become responses: { error: { code, message, details } }.
 * Express 5 sends rejected promises from async handlers here by itself.
 */
export function errorHandler(isProduction: boolean): ErrorRequestHandler {
  return (err, req, res, _next) => {
    let status = 500;
    let body: { code: string; message: string; details?: unknown } = {
      code: 'INTERNAL',
      message: 'Something went wrong',
    };

    if (err instanceof ZodError) {
      status = 400;
      body = { code: 'VALIDATION_ERROR', message: 'The request is invalid', details: fieldErrors(err) };
    } else if (err instanceof AppError) {
      status = err.status;
      body = { code: err.code, message: err.message, details: err.details };
      if (err.retryAfterSeconds) res.setHeader('Retry-After', String(err.retryAfterSeconds));
    } else if (err instanceof mongoose.Error.CastError) {
      status = 404;
      body = { code: 'NOT_FOUND', message: 'Not found' };
    } else if ((err as { code?: number })?.code === 11000) {
      status = 409;
      body = { code: 'CONFLICT', message: 'The same run is already queued or running' };
    } else if ((err as { type?: string })?.type === 'entity.too.large') {
      status = 413;
      body = { code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large' };
    } else if ((err as { type?: string })?.type === 'entity.parse.failed') {
      status = 400;
      body = { code: 'INVALID_JSON', message: 'Request body is not valid JSON' };
    }

    if (status >= 500) {
      req.log?.error({ err }, 'Unhandled error');
      if (!isProduction) body.details = { stack: (err as Error)?.stack };
    }
    res.status(status).json({ error: body });
  };
}
