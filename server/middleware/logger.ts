import type { NextFunction, Request, Response } from 'express';

export type LogLevel = 'info' | 'warn' | 'error';

interface StructuredLogEntry {
  timestamp: string;
  level: LogLevel;
  scope: string;
  message: string;
  meta?: Record<string, unknown>;
}

function emitLog(level: LogLevel, scope: string, message: string, meta?: Record<string, unknown>): void {
  const entry: StructuredLogEntry = {
    timestamp: new Date().toISOString(),
    level,
    scope,
    message,
    ...(meta && Object.keys(meta).length > 0 ? { meta } : {}),
  };
  const serialized = JSON.stringify(entry);
  if (level === 'error') {
    process.stderr.write(`${serialized}\n`);
    return;
  }
  if (level === 'warn') {
    process.stderr.write(`${serialized}\n`);
    return;
  }
  process.stdout.write(`${serialized}\n`);
}

export const logger = {
  info: (scope: string, message: string, meta?: Record<string, unknown>) => emitLog('info', scope, message, meta),
  warn: (scope: string, message: string, meta?: Record<string, unknown>) => emitLog('warn', scope, message, meta),
  error: (scope: string, message: string, meta?: Record<string, unknown>) => emitLog('error', scope, message, meta),
};

export function requestLoggerMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (!req.path.startsWith('/api/')) {
    next();
    return;
  }
  const startedAt = Date.now();
  res.on('finish', () => {
    const durationMs = Date.now() - startedAt;
    const status = res.statusCode;
    const level: LogLevel = status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info';
    if (req.path === '/api/health' && status < 400) return;
    emitLog(level, 'http', `${req.method} ${req.path}`, {
      status,
      durationMs,
    });
  });
  next();
}

export const httpRequestLogger = requestLoggerMiddleware;
