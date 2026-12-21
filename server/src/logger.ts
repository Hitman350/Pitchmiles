import pino from 'pino';

/** JSON logs. IP addresses, cookies and auth headers are never written. */
export const logger = pino({
  level: process.env.LOG_LEVEL ?? (process.env.NODE_ENV === 'test' ? 'silent' : 'info'),
  redact: {
    paths: [
      'req.remoteAddress',
      'req.remotePort',
      'req.headers["x-forwarded-for"]',
      'req.headers["x-real-ip"]',
      'req.headers.cookie',
      'req.headers.authorization',
    ],
    remove: true,
  },
});

export type Logger = typeof logger;
