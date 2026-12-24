import { ApiError } from './errorHandler.js';

/**
 * In-memory sliding-window rate limiter keyed by user + scope.
 * Resets cleanly per instance and returns 429 with Retry-After metadata.
 */
export function createSlidingWindowLimiter({ maxRequests, windowMs, keyFn, message }) {
  /** @type {Map<string, number[]>} */
  const buckets = new Map();

  // Prune stale keys periodically so long-running servers do not leak memory.
  const pruneInterval = setInterval(
    () => {
      const cutoff = Date.now() - windowMs;
      for (const [key, timestamps] of buckets.entries()) {
        const active = timestamps.filter((ts) => ts > cutoff);
        if (active.length === 0) {
          buckets.delete(key);
        } else {
          buckets.set(key, active);
        }
      }
    },
    Math.max(windowMs, 30000)
  );
  pruneInterval.unref?.();

  const middleware = (req, res, next) => {
    const now = Date.now();
    const cutoff = now - windowMs;
    const key = keyFn(req);
    const existing = (buckets.get(key) || []).filter((ts) => ts > cutoff);

    if (existing.length >= maxRequests) {
      const oldestActive = existing[0];
      const retryAfterSec = Math.max(1, Math.ceil((oldestActive + windowMs - now) / 1000));
      res.set('Retry-After', String(retryAfterSec));
      return next(
        new ApiError(429, 'RATE_LIMITED', message || 'Too many requests. Please slow down.', {
          retryAfterSec,
        })
      );
    }

    existing.push(now);
    buckets.set(key, existing);
    return next();
  };

  middleware.reset = () => buckets.clear();
  return middleware;
}
