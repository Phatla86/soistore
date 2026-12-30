import type { NextFunction, Request, Response } from 'express';
import { logger } from './logger';

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, statusCode = 400, code = 'BAD_REQUEST') {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function sendSuccess<T extends Record<string, unknown>>(
  res: Response,
  payload: T,
  statusCode = 200,
): void {
  res.status(statusCode).json({
    success: true,
    data: payload,
    ...payload,
  });
}

export function sendError(
  res: Response,
  message: string,
  statusCode = 400,
  extra?: Record<string, unknown>,
): void {
  res.status(statusCode).json({
    success: false,
    data: null,
    error: message,
    ...(extra || {}),
  });
}

export function globalErrorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (res.headersSent) return;

  if (err instanceof AppError) {
    sendError(res, err.message, err.statusCode);
    return;
  }

  const isJsonSyntax =
    err instanceof SyntaxError && 'status' in err && (err as { status?: number }).status === 400;
  if (isJsonSyntax) {
    sendError(res, 'Dữ liệu JSON không hợp lệ.', 400);
    return;
  }

  const message = err instanceof Error ? err.message : 'Lỗi hệ thống nội bộ.';
  logger.error('express', 'Unhandled route error', {
    method: req.method,
    path: req.path,
    error: message.slice(0, 300),
  });
  sendError(res, 'Đã xảy ra lỗi hệ thống. Vui lòng thử lại sau.', 500);
}
