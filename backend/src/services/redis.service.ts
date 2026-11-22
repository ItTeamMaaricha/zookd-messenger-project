import { Redis } from 'ioredis';
import { env } from '../config/env.js';

export class RedisService {
  private client: Redis | null = null;
  private inMemoryStore = new Map<string, { value: string; expiresAt?: number }>();
  public isConnected = false;

  constructor() {
    if (env.REDIS_ENABLED) {
      try {
        this.client = new Redis(env.REDIS_URL, {
          maxRetriesPerRequest: 1,
          retryStrategy(times) {
            if (times > 3) return null; // stop reconnecting after 3 tries
            return Math.min(times * 200, 1000);
          },
        });

        this.client.on('connect', () => {
          this.isConnected = true;
          console.log('✅ Connected to Redis successfully');
        });

        this.client.on('error', (err) => {
          this.isConnected = false;
          console.warn('⚠️ Redis connection error, utilizing resilient in-memory fallback:', err.message);
        });
      } catch (e: any) {
        console.warn('⚠️ Redis not initialized, utilizing resilient in-memory store:', e.message);
      }
    } else {
      console.log('ℹ️ Redis is disabled; running in resilient in-memory mode');
    }
  }

  async get(key: string): Promise<string | null> {
    if (this.isConnected && this.client) {
      return this.client.get(key);
    }
    const item = this.inMemoryStore.get(key);
    if (!item) return null;
    if (item.expiresAt && Date.now() > item.expiresAt) {
      this.inMemoryStore.delete(key);
      return null;
    }
    return item.value;
  }

  async set(key: string, value: string, expirySeconds?: number): Promise<void> {
    if (this.isConnected && this.client) {
      if (expirySeconds) {
        await this.client.set(key, value, 'EX', expirySeconds);
      } else {
        await this.client.set(key, value);
      }
      return;
    }
    this.inMemoryStore.set(key, {
      value,
      expiresAt: expirySeconds ? Date.now() + expirySeconds * 1000 : undefined,
    });
  }

  async del(key: string): Promise<void> {
    if (this.isConnected && this.client) {
      await this.client.del(key);
      return;
    }
    this.inMemoryStore.delete(key);
  }

  // Purge all keys matching a prefix (used during Master Account Deletion)
  async deleteByPattern(pattern: string): Promise<number> {
    let deletedCount = 0;
    if (this.isConnected && this.client) {
      const keys = await this.client.keys(pattern);
      if (keys.length > 0) {
        deletedCount = await this.client.del(...keys);
      }
      return deletedCount;
    }

    const regex = new RegExp(`^${pattern.replace('*', '.*')}$`);
    for (const key of this.inMemoryStore.keys()) {
      if (regex.test(key)) {
        this.inMemoryStore.delete(key);
        deletedCount++;
      }
    }
    return deletedCount;
  }
}

export const redisService = new RedisService();

