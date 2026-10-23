import crypto from 'crypto';
import { RequestHandler } from 'express';
import { config } from '../config';

const safeEqual = (provided: string, expected: string): boolean => {
  const providedBuffer = Buffer.from(provided);
  const expectedBuffer = Buffer.from(expected);
  if (providedBuffer.length !== expectedBuffer.length) return false;
  return crypto.timingSafeEqual(providedBuffer, expectedBuffer);
};

export const requireAdmin: RequestHandler = (req, res, next) => {
  if (!config.adminToken) {
    // Production phải cấu hình ADMIN_TOKEN; môi trường dev giữ hành vi cũ để tiện thử nghiệm
    if (config.isProduction) {
      return res.status(503).json({ error: 'Admin API chưa được cấu hình (thiếu ADMIN_TOKEN)' });
    }
    return next();
  }

  const provided = req.header('x-admin-token') || '';
  if (!safeEqual(provided, config.adminToken)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  return next();
};
