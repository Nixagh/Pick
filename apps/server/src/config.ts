import path from 'path';
import dotenv from 'dotenv';
// Nạp .env của workspace trước rồi tới .env gốc repo (dotenv không ghi đè biến đã có, biến
// thật trong process.env luôn thắng). Chạy dev bằng npm workspace có cwd = apps/server nên
// nếu chỉ gọi dotenv.config() suông sẽ bỏ sót các biến đặt ở .env gốc (GAME_API_*, DATABASE_URL…).
dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const isProduction = process.env.NODE_ENV === 'production';

// Số hop proxy tin cậy (Nginx/load balancer) để req.ip là IP người dùng thật.
// Chỉ bật khi server thật sự nằm sau proxy, nếu không client có thể giả mạo X-Forwarded-For.
const parseTrustProxy = (raw: string | undefined): boolean | number => {
  const value = raw?.trim().toLowerCase();
  if (!value || value === 'false' || value === '0') return false;
  if (value === 'true') return true;
  const hops = Number(value);
  return Number.isInteger(hops) && hops > 0 ? hops : false;
};

const parseBoolean = (raw: string | undefined, fallback: boolean): boolean => {
  const value = raw?.trim().toLowerCase();
  if (!value) return fallback;
  if (['true', '1', 'yes', 'on'].includes(value)) return true;
  if (['false', '0', 'no', 'off'].includes(value)) return false;
  return fallback;
};

const parsePositiveInt = (raw: string | undefined, fallback: number): number => {
  const value = Number(raw);
  return Number.isInteger(value) && value > 0 ? value : fallback;
};

export const config = {
  trustProxy: parseTrustProxy(process.env.TRUST_PROXY),
  port: parseInt(process.env.PORT || '4000', 10),
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5000',
  // Token bắt buộc cho các API quản trị/ghi dữ liệu khi chạy production
  adminToken: process.env.ADMIN_TOKEN || '',
  isProduction,
  // Deploy có HTTPS hay không (mặc định bật ở production). Đặt false khi chạy thuần HTTP
  // để cookie đăng nhập không gắn Secure và CSP không ép tài nguyên sang https.
  httpsEnabled: parseBoolean(process.env.HTTPS_ENABLED, isProduction),
  // JWT cho tài khoản người chơi (username/password). Production bắt buộc cấu hình JWT_SECRET.
  jwtSecret: process.env.JWT_SECRET || (isProduction ? '' : 'dev-only-insecure-jwt-secret'),
  jwtExpiresDays: parseInt(process.env.JWT_EXPIRES_DAYS || '60', 10),
  // Game server dùng cho rank-sync (docs/game-history-nodejs-adapter.md).
  gameApiBaseUrl: (process.env.GAME_API_BASE_URL || 'http://zzb-server2023.dragonest.com')
    .trim()
    .replace(/\/+$/, ''),
  gameApiServer: (process.env.GAME_API_SERVER || 'global').trim(),
  gameApiTimeoutMs: parsePositiveInt(process.env.GAME_API_TIMEOUT_MS, 10_000),
  // Nhạc nền do admin tải lên được lưu trên đĩa của server và phát qua /media/bgm.
  bgmUploadDir: process.env.BGM_UPLOAD_DIR?.trim() || path.resolve(__dirname, '../uploads/bgm'),
  bgmMaxFileBytes: parsePositiveInt(process.env.BGM_MAX_FILE_MB, 30) * 1024 * 1024,
  // Ảnh icon huy hiệu do admin tải lên, phục vụ qua /media/badges.
  badgeUploadDir:
    process.env.BADGE_UPLOAD_DIR?.trim() || path.resolve(__dirname, '../uploads/badges'),
  badgeMaxFileBytes: parsePositiveInt(process.env.BADGE_MAX_FILE_MB, 1) * 1024 * 1024,
  // Icon huy hiệu dựng sẵn theo catalogue, đóng gói cùng repo và phục vụ qua /media/badges.
  badgeAssetsDir:
    process.env.BADGE_ASSETS_DIR?.trim() || path.resolve(__dirname, '../assets/badges'),
  // Ảnh ngoại trang tĩnh (khung avatar/vật phẩm) được đóng gói cùng repo.
  cosmeticsDir:
    process.env.COSMETICS_DIR?.trim() || path.resolve(__dirname, '../assets/cosmetics'),
  // Ảnh đại diện người dùng tải lên (PNG/JPEG/WebP/GIF), phục vụ qua /media/avatars.
  avatarUploadDir:
    process.env.AVATAR_UPLOAD_DIR?.trim() || path.resolve(__dirname, '../uploads/avatars'),
  avatarMaxFileBytes: parsePositiveInt(process.env.AVATAR_MAX_FILE_MB, 3) * 1024 * 1024,
  // Tài khoản game riêng cho Round statistics (chỉ dùng để login lấy session gọi /combat/round).
  gameApiUsername: (process.env.GAME_API_USERNAME || '').trim(),
  gameApiPassword: process.env.GAME_API_PASSWORD || '',
  // Catalog + ảnh mirror của Round statistics (đóng gói cùng repo).
  roundStatsDir:
    process.env.ROUND_STATS_DIR?.trim() || path.resolve(__dirname, '../assets/round-stats'),
};
