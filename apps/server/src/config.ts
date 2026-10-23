import dotenv from 'dotenv';
dotenv.config();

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

export const config = {
  trustProxy: parseTrustProxy(process.env.TRUST_PROXY),
  port: parseInt(process.env.PORT || '4000', 10),
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  redisUrl: process.env.REDIS_URL || '',
  databaseUrl: process.env.DATABASE_URL || '',
  // Token bắt buộc cho các API quản trị/ghi dữ liệu khi chạy production
  adminToken: process.env.ADMIN_TOKEN || '',
  isProduction,
  // Đọc Excel từ đường dẫn local chỉ nên bật khi thật sự cần (mặc định tắt để tránh đọc file tùy ý)
  allowLocalExcelSync: process.env.ALLOW_LOCAL_EXCEL_SYNC === 'true',
  // JWT cho tài khoản người chơi (username/password). Production bắt buộc cấu hình JWT_SECRET.
  jwtSecret: process.env.JWT_SECRET || (isProduction ? '' : 'dev-only-insecure-jwt-secret'),
  jwtExpiresDays: parseInt(process.env.JWT_EXPIRES_DAYS || '60', 10),
  // MongoDB settings
  mongoDbUri: process.env.DATABASE_URL || 'mongodb://localhost:27017/banpick',
  mongoPoolSize: parseInt(process.env.MONGO_POOL_SIZE || '10', 10),
  mongoTimeout: parseInt(process.env.MONGO_TIMEOUT || '5000', 10),
};
