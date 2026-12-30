type RateEntry = {
  count: number;
  windowStart: number;
  lastUsed: number;
};

const WINDOW_MS = 60_000;
const MAX_REQUESTS = 60;
const MAX_ORIGINS = 10_000;

const origins = new Map<string, RateEntry>();

function evictLeastRecentlyUsed(): void {
  let oldestKey: string | undefined;
  let oldest = Number.POSITIVE_INFINITY;
  for (const [key, entry] of origins) {
    if (entry.lastUsed < oldest) {
      oldest = entry.lastUsed;
      oldestKey = key;
    }
  }
  if (oldestKey) {
    origins.delete(oldestKey);
  }
}

export function allowLoginGet(origin: string, now = Date.now()): boolean {
  const current = origins.get(origin);
  if (!current || now - current.windowStart >= WINDOW_MS) {
    if (!current && origins.size >= MAX_ORIGINS) {
      evictLeastRecentlyUsed();
    }
    origins.set(origin, { count: 1, windowStart: now, lastUsed: now });
    return true;
  }
  current.lastUsed = now;
  current.count += 1;
  return current.count <= MAX_REQUESTS;
}

export function resetLoginGetRateLimit(): void {
  origins.clear();
}
