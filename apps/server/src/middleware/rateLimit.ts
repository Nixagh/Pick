import type { NextFunction, Request, RequestHandler, Response } from 'express';

interface RateLimiterOptions {
  windowMs: number;
  limit: number;
  message: string;
  keyPrefix?: string;
}

interface Bucket {
  count: number;
  resetAt: number;
}

// Đếm theo IP trong RAM: đủ cho single-instance; cần store chia sẻ nếu scale ngang.
export function createRateLimiter({
  windowMs,
  limit,
  message,
  keyPrefix = '',
}: RateLimiterOptions): RequestHandler {
  const buckets = new Map<string, Bucket>();

  setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(key);
    }
  }, Math.max(windowMs, 60_000)).unref();

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const key = `${keyPrefix}${req.ip || req.socket.remoteAddress || 'unknown'}`;
    const bucket = buckets.get(key);

    if (!bucket || bucket.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }

    if (bucket.count >= limit) {
      const retryAfterSeconds = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      return res.status(429).json({ error: message });
    }

    bucket.count += 1;
    return next();
  };
}
