import crypto from 'crypto';

export type LogLevel = 'info' | 'warn' | 'error' | 'debug';
export type LogCategory = 'HTTP' | 'SOCKET' | 'AUTH' | 'CALL' | 'E2EE' | 'MEDIA' | 'ADMIN' | 'SYSTEM';

export interface SystemLogEntry {
  id: string;
  timestamp: string;
  level: LogLevel;
  category: LogCategory;
  message: string;
  method?: string;
  url?: string;
  statusCode?: number;
  durationMs?: number;
  userContext?: string;
  metadata?: Record<string, any>;
}

type LogSubscriber = (entry: SystemLogEntry) => void;

class LogBufferService {
  private readonly maxEntries = 2000;
  private entries: SystemLogEntry[] = [];
  private subscribers = new Set<LogSubscriber>();

  push(entry: Omit<SystemLogEntry, 'id' | 'timestamp'>): SystemLogEntry {
    const fullEntry: SystemLogEntry = {
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      ...entry,
    };

    this.entries.push(fullEntry);
    if (this.entries.length > this.maxEntries) {
      this.entries.shift();
    }

    this.subscribers.forEach((fn) => {
      try {
        fn(fullEntry);
      } catch {}
    });

    return fullEntry;
  }

  subscribe(fn: LogSubscriber): () => void {
    this.subscribers.add(fn);
    return () => {
      this.subscribers.delete(fn);
    };
  }

  query(filters?: {
    level?: string;
    category?: string;
    search?: string;
    limit?: number;
  }): { entries: SystemLogEntry[]; total: number } {
    let result = this.entries;

    if (filters?.level && filters.level !== 'ALL') {
      result = result.filter((e) => e.level === filters.level);
    }

    if (filters?.category && filters.category !== 'ALL') {
      result = result.filter((e) => e.category === filters.category);
    }

    if (filters?.search?.trim()) {
      const q = filters.search.trim().toLowerCase();
      result = result.filter(
        (e) =>
          e.message.toLowerCase().includes(q) ||
          (e.url && e.url.toLowerCase().includes(q)) ||
          (e.userContext && e.userContext.toLowerCase().includes(q)) ||
          (e.metadata && JSON.stringify(e.metadata).toLowerCase().includes(q))
      );
    }

    const total = result.length;
    const limit = Math.min(Math.max(Number(filters?.limit) || 200, 1), 1000);
    const sliced = result.slice(-limit).reverse();

    return { entries: sliced, total };
  }

  clear(): number {
    const count = this.entries.length;
    this.entries = [];
    this.push({
      level: 'info',
      category: 'ADMIN',
      message: `System log buffer cleared (${count} entries removed)`,
    });
    return count;
  }
}

export const logBufferService = new LogBufferService();
