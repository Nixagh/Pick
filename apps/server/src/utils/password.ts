import crypto from 'crypto';

const KEY_LENGTH = 64;
const SCRYPT_PREFIX = 'scrypt';

const deriveKey = (password: string, salt: string): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, KEY_LENGTH, (err, derived) => {
      if (err) reject(err);
      else resolve(derived);
    });
  });

export const hashPassword = async (password: string): Promise<string> => {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await deriveKey(password, salt);
  return `${SCRYPT_PREFIX}$${salt}$${derived.toString('hex')}`;
};

export const verifyPassword = async (password: string, stored: string): Promise<boolean> => {
  const [scheme, salt, hex] = (stored || '').split('$');
  if (scheme !== SCRYPT_PREFIX || !salt || !hex) return false;

  const expected = Buffer.from(hex, 'hex');
  const derived = await deriveKey(password, salt);
  if (expected.length !== derived.length) return false;
  return crypto.timingSafeEqual(expected, derived);
};
