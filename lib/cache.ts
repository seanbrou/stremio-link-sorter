// In-memory TTL cache for stream results
// Avoids hammering providers on repeat lookups within the TTL window

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
  hits: number;
}

class StreamCache {
  private cache = new Map<string, CacheEntry<any>>();
  private defaultTTL: number;
  private maxSize: number;
  private stats = { hits: 0, misses: 0, evictions: 0 };

  constructor(defaultTTLMs = 5 * 60 * 1000, maxEntries = 500) {
    this.defaultTTL = defaultTTLMs;
    this.maxSize = maxEntries;
  }

  // Build a cache key from type + id
  key(type: string, id: string): string {
    return `${type}:${id}`;
  }

  get<T>(key: string): T | null {
    const entry = this.cache.get(key);
    if (!entry) {
      this.stats.misses++;
      return null;
    }
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      this.stats.evictions++;
      this.stats.misses++;
      return null;
    }
    entry.hits++;
    this.stats.hits++;
    return entry.data;
  }

  set<T>(key: string, data: T, ttlMs?: number): void {
    // Evict oldest if at capacity
    if (this.cache.size >= this.maxSize) {
      let oldestKey = '';
      let oldestExpiry = Infinity;
      for (const [k, v] of this.cache) {
        if (v.expiresAt < oldestExpiry) {
          oldestExpiry = v.expiresAt;
          oldestKey = k;
        }
      }
      if (oldestKey) {
        this.cache.delete(oldestKey);
        this.stats.evictions++;
      }
    }

    this.cache.set(key, {
      data,
      expiresAt: Date.now() + (ttlMs ?? this.defaultTTL),
      hits: 0,
    });
  }

  invalidate(key: string): void {
    this.cache.delete(key);
  }

  clear(): void {
    this.cache.clear();
  }

  getStats() {
    return {
      size: this.cache.size,
      maxSize: this.maxSize,
      ...this.stats,
    };
  }
}

// Singleton instance
export const streamCache = new StreamCache();

// Higher-level cache helpers for stream results
export interface CachedStreamResult {
  streams: any[];
  timestamp: number;
}

export function getCachedStreams(type: string, id: string): CachedStreamResult | null {
  return streamCache.get<CachedStreamResult>(streamCache.key(type, id));
}

export function setCachedStreams(type: string, id: string, streams: any[], ttlMs?: number): void {
  streamCache.set(streamCache.key(type, id), {
    streams,
    timestamp: Date.now(),
  }, ttlMs);
}

// For debugging
export function getCacheStats() {
  return streamCache.getStats();
}
