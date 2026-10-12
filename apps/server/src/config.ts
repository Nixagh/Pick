import dotenv from 'dotenv';
dotenv.config();

export const config = {
  port: parseInt(process.env.PORT || '4000', 10),
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  redisUrl: process.env.REDIS_URL || '',
  databaseUrl: process.env.DATABASE_URL || '',
  // MongoDB settings
  mongoDbUri: process.env.DATABASE_URL || 'mongodb://localhost:27017/banpick',
  mongoPoolSize: parseInt(process.env.MONGO_POOL_SIZE || '10', 10),
  mongoTimeout: parseInt(process.env.MONGO_TIMEOUT || '5000', 10),
};