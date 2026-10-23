import dotenv from 'dotenv';
dotenv.config();

export const config = {
  port: parseInt(process.env.PORT || '4000', 10),
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  redisUrl: process.env.REDIS_URL || '',
  databaseUrl: process.env.DATABASE_URL || '',
  // Token bắt buộc cho các API quản trị/ghi dữ liệu khi chạy production
  adminToken: process.env.ADMIN_TOKEN || '',
  isProduction: process.env.NODE_ENV === 'production',
  // Đọc Excel từ đường dẫn local chỉ nên bật khi thật sự cần (mặc định tắt để tránh đọc file tùy ý)
  allowLocalExcelSync: process.env.ALLOW_LOCAL_EXCEL_SYNC === 'true',
  // MongoDB settings
  mongoDbUri: process.env.DATABASE_URL || 'mongodb://localhost:27017/banpick',
  mongoPoolSize: parseInt(process.env.MONGO_POOL_SIZE || '10', 10),
  mongoTimeout: parseInt(process.env.MONGO_TIMEOUT || '5000', 10),
};