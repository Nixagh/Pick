import { Redis } from 'ioredis';

const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';

export class RedisService {
  private client: Redis;
  private static instance: RedisService;

  private constructor() {
    this.client = new Redis(REDIS_URL);
    
    this.client.on('error', (err) => console.error('Redis Client Error:', err));
    this.client.on('connect', () => console.log('Redis connected'));
  }

  public static getInstance(): RedisService {
    if (!RedisService.instance) {
      RedisService.instance = new RedisService();
    }
    return RedisService.instance;
  }

  public async getRoom(code: string): Promise<string | null> {
    return await this.client.get(`room:${code}`);
  }

  public async setRoom(code: string, data: any): Promise<void> {
    await this.client.set(`room:${code}`, JSON.stringify(data), 'EX', 3600); // 1 hour TTL
  }

  public async delRoom(code: string): Promise<void> {
    await this.client.del(`room:${code}`);
  }

  public async close(): Promise<void> {
    await this.client.quit();
  }
}

export const redisService = RedisService.getInstance();