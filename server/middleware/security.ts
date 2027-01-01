import type { NextFunction, Request, Response } from 'express';

const FORBIDDEN_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function containsPrototypePollutionKey(value: unknown, depth = 0): boolean {
  if (depth > 16 || value === null || typeof value !== 'object') {
    return false;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      if (containsPrototypePollutionKey(value[i], depth + 1)) {
        return true;
      }
    }
    return false;
  }
  const obj = value as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (FORBIDDEN_OBJECT_KEYS.has(key)) {
      return true;
    }
    if (containsPrototypePollutionKey(obj[key], depth + 1)) {
      return true;
    }
  }
  return false;
}

export function prototypePollutionGuard(req: Request, res: Response, next: NextFunction): void {
  if (
    containsPrototypePollutionKey(req.body) ||
    containsPrototypePollutionKey(req.query) ||
    containsPrototypePollutionKey(req.params)
  ) {
    res.status(400).json({
      success: false,
      data: null,
      error: 'Dữ liệu yêu cầu chứa khóa không hợp lệ.',
    });
    return;
  }
  next();
}

export function securityHeadersMiddleware(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('Permissions-Policy', 'camera=(self), geolocation=(self), microphone=()');
  res.setHeader(
    'Content-Security-Policy',
    "frame-ancestors 'self' https://soistore.id.vn https://www.soistore.id.vn https://*.run.app https://*.google.com https://*.googleusercontent.com",
  );
  next();
}
