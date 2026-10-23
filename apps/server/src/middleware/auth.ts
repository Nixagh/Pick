import { Request, RequestHandler } from 'express';
import { AuthUserView, authService } from '../services/authService';
import { AUTH_COOKIE, readCookie } from '../utils/authCookie';

export interface AuthedRequest extends Request {
  authUser?: AuthUserView;
}

const resolveRequestUser = async (req: Request): Promise<AuthUserView | null> => {
  try {
    return await authService.resolveToken(readCookie(req, AUTH_COOKIE));
  } catch {
    return null;
  }
};

export const requireAuth: RequestHandler = async (req, res, next) => {
  const user = await resolveRequestUser(req);
  if (!user) {
    res.status(401).json({ error: 'Bạn cần đăng nhập để thực hiện thao tác này' });
    return;
  }
  (req as AuthedRequest).authUser = user;
  next();
};

export const optionalAuth: RequestHandler = async (req, _res, next) => {
  const user = await resolveRequestUser(req);
  if (user) (req as AuthedRequest).authUser = user;
  next();
};
