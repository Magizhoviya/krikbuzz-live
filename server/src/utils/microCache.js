const DEFAULT_MAX_ENTRIES = 200;

/**
 * Tiny bounded TTL micro-cache for high-traffic read endpoints (matches,
 * scorecards, leaderboards). Absorbs reconnect storms and cold-load bursts
 * while invalidating immediately on state-changing events.
 */
export function createMicroCache({ defaultTtlMs = 1500, maxEntries = DEFAULT_MAX_ENTRIES } = {}) {
  const store = new Map();

  function get(key) {
    if (defaultTtlMs <= 0 || process.env.NODE_ENV === 'test') return undefined;
    const entry = store.get(key);
    if (!entry) return undefined;
    if (Date.now() > entry.expiresAt) {
      store.delete(key);
      return undefined;
    }
    return entry.value;
  }

  function set(key, value, ttlMs = defaultTtlMs) {
    if (ttlMs <= 0 || process.env.NODE_ENV === 'test') return value;
    if (store.size >= maxEntries && !store.has(key)) {
      const oldestKey = store.keys().next().value;
      if (oldestKey !== undefined) store.delete(oldestKey);
    }
    store.set(key, { value, expiresAt: Date.now() + ttlMs });
    return value;
  }

  function del(key) {
    store.delete(key);
  }

  function delByPrefix(prefix) {
    for (const key of store.keys()) {
      if (key.startsWith(prefix)) store.delete(key);
    }
  }

  function clear() {
    store.clear();
  }

  return { get, set, del, delByPrefix, clear };
}
