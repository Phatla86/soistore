import type { NextFunction, Request, Response } from 'express';

export function createRateLimiter(windowMs: number, maxRequests: number, label: string) {
  const hits = new Map<string, number[]>();

  return (req: Request, res: Response, next: NextFunction): void => {
    const forwarded = req.headers['x-forwarded-for'];
    const rawIp =
      (typeof forwarded === 'string' ? forwarded.split(',')[0]?.trim() : '') ||
      req.socket.remoteAddress ||
      'unknown';
    const now = Date.now();
    const windowStart = now - windowMs;
    const recent = (hits.get(rawIp) || []).filter((ts) => ts > windowStart);

    if (recent.length >= maxRequests) {
      res.setHeader('Retry-After', String(Math.ceil(windowMs / 1000)));
      res.status(429).json({
        success: false,
        error: `Quá nhiều yêu cầu (${label}). Vui lòng thử lại sau ít phút.`,
      });
      return;
    }

    recent.push(now);
    hits.set(rawIp, recent);

    if (hits.size > 2000) {
      for (const [k, v] of hits.entries()) {
        if (v.every((ts) => ts <= windowStart)) hits.delete(k);
      }
    }

    next();
  };
}

export const orderRateLimiter = createRateLimiter(60_000, 20, 'tạo đơn / thanh toán');
export const notifyRateLimiter = createRateLimiter(60_000, 20, 'gửi thông báo / email');
export const aiRateLimiter = createRateLimiter(60_000, 15, 'trợ lý AI');
export const uploadRateLimiter = createRateLimiter(60_000, 30, 'tải ảnh lên');
export const passcodeRateLimiter = createRateLimiter(5 * 60_000, 10, 'xác thực quản trị');
export const analyticsRateLimiter = createRateLimiter(60_000, 60, 'ghi nhận lượt truy cập');
export const webhookRateLimiter = createRateLimiter(60_000, 60, 'webhook thanh toán');
