import { env } from '../../config/env.js';

const SOURCE_NAME = 'CricketData.org (CricAPI)';
const MAX_DETAIL_CACHE_ENTRIES = 100;

function sanitizeErrorMessage(raw, apiKey) {
  let msg = String(raw || 'Provider error').slice(0, 120);
  if (apiKey && msg.includes(apiKey)) {
    msg = msg.replaceAll(apiKey, '[redacted]');
  }
  return msg;
}

/**
 * Normalizes CricketData.org match list items without inventing missing fields.
 * Missing scorecards/commentary explicitly report "Not available".
 */
function normalizeMatch(item) {
  const statusText = String(item?.status || 'Not available');
  const matchEnded = Boolean(item?.matchEnded);
  const matchStarted = Boolean(item?.matchStarted);
  const state = matchEnded ? 'completed' : matchStarted ? 'live' : 'upcoming';

  return {
    matchId: String(item?.id || ''),
    name: item?.name || 'Match',
    matchType: item?.matchType || 'Not available',
    status: state,
    statusText,
    venue: item?.venue || 'Not available',
    date: item?.dateTimeGMT || item?.date || null,
    teams: Array.isArray(item?.teams) ? item.teams : [],
    score: Array.isArray(item?.score) ? item.score : [],
    source: SOURCE_NAME,
    predictionsEnabled: false,
    isRealMatch: true,
    commentary: 'Not available',
  };
}

export function createCricketProvider({
  apiKeyGetter = () => process.env.CRICKET_API_KEY || env.cricketApiKey || '',
  baseUrlGetter = () =>
    process.env.CRICKET_API_BASE_URL || env.cricketApiBaseUrl || 'https://api.cricapi.com/v1',
  cacheTtlMs = env.cricketApiCacheMs,
  fetchFn = globalThis.fetch,
} = {}) {
  let listCache = { data: null, fetchedAt: 0 };
  const detailCache = new Map();

  function isConfigured() {
    return Boolean(apiKeyGetter().trim());
  }

  async function fetchJson(path, params = {}) {
    const apiKey = apiKeyGetter().trim();
    if (!apiKey) {
      return { configured: false, ok: false, error: 'Real match provider key is not configured.' };
    }
    const url = new URL(`${baseUrlGetter().replace(/\/+$/, '')}${path}`);
    url.searchParams.set('apikey', apiKey);
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetchFn(url.toString(), { signal: controller.signal });
      if (!res.ok) {
        return { configured: true, ok: false, error: `Provider HTTP ${res.status}` };
      }
      const body = await res.json();
      if (body?.status === 'failure') {
        return {
          configured: true,
          ok: false,
          error: sanitizeErrorMessage(body.reason || 'Provider returned failure status.', apiKey),
        };
      }
      return { configured: true, ok: true, data: body.data };
    } catch (err) {
      return {
        configured: true,
        ok: false,
        error:
          err?.name === 'AbortError'
            ? 'Provider request timed out.'
            : sanitizeErrorMessage(err?.message || 'Upstream request failed.', apiKey),
      };
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    source: SOURCE_NAME,
    isConfigured,
    clearCache() {
      listCache = { data: null, fetchedAt: 0 };
      detailCache.clear();
    },
    async getCurrentMatches() {
      if (!isConfigured()) {
        return {
          configured: false,
          stale: false,
          source: SOURCE_NAME,
          lastUpdated: null,
          matches: [],
          message: 'Real match feed is not configured (set CRICKET_API_KEY on the server).',
        };
      }

      const now = Date.now();
      if (listCache.data && now - listCache.fetchedAt < cacheTtlMs) {
        return {
          configured: true,
          stale: false,
          cached: true,
          source: SOURCE_NAME,
          lastUpdated: new Date(listCache.fetchedAt).toISOString(),
          matches: listCache.data,
        };
      }

      const result = await fetchJson('/currentMatches', { offset: 0 });
      if (!result.ok) {
        // Serve stale cache rather than crashing or affecting demo mode.
        if (listCache.data) {
          return {
            configured: true,
            stale: true,
            cached: true,
            source: SOURCE_NAME,
            lastUpdated: new Date(listCache.fetchedAt).toISOString(),
            matches: listCache.data,
            message: `Feed temporarily unavailable (${result.error}). Showing cached data.`,
          };
        }
        return {
          configured: true,
          stale: true,
          cached: false,
          source: SOURCE_NAME,
          lastUpdated: null,
          matches: [],
          message: `Real match feed unavailable (${result.error}). Demo match is unaffected.`,
        };
      }

      const normalized = Array.isArray(result.data) ? result.data.map(normalizeMatch) : [];
      listCache = { data: normalized, fetchedAt: now };
      return {
        configured: true,
        stale: false,
        cached: false,
        source: SOURCE_NAME,
        lastUpdated: new Date(now).toISOString(),
        matches: normalized,
      };
    },
    async getMatchScorecard(matchId) {
      if (!isConfigured()) {
        return {
          configured: false,
          stale: false,
          source: SOURCE_NAME,
          lastUpdated: null,
          scorecard: null,
          message: 'Real match feed is not configured (set CRICKET_API_KEY on the server).',
        };
      }

      const now = Date.now();
      const cached = detailCache.get(matchId);
      if (cached && now - cached.fetchedAt < cacheTtlMs) {
        return {
          configured: true,
          stale: false,
          cached: true,
          source: SOURCE_NAME,
          lastUpdated: new Date(cached.fetchedAt).toISOString(),
          scorecard: cached.data,
        };
      }

      const result = await fetchJson('/match_scorecard', { id: matchId });
      if (!result.ok) {
        if (cached) {
          return {
            configured: true,
            stale: true,
            cached: true,
            source: SOURCE_NAME,
            lastUpdated: new Date(cached.fetchedAt).toISOString(),
            scorecard: cached.data,
            message: `Feed temporarily unavailable (${result.error}). Showing cached scorecard.`,
          };
        }
        return {
          configured: true,
          stale: true,
          cached: false,
          source: SOURCE_NAME,
          lastUpdated: null,
          scorecard: null,
          message: `Scorecard not available (${result.error}).`,
        };
      }

      const d = result.data || null;
      const normalized = d
        ? {
            ...normalizeMatch(d),
            tossWinner: d.tossWinner || null,
            tossChoice: d.tossChoice || null,
            innings: Array.isArray(d.scorecard) ? d.scorecard : null,
            inningsNotice: Array.isArray(d.scorecard) ? null : 'Not available',
          }
        : null;

      if (detailCache.size >= MAX_DETAIL_CACHE_ENTRIES) {
        const oldestKey = detailCache.keys().next().value;
        detailCache.delete(oldestKey);
      }
      detailCache.set(matchId, { data: normalized, fetchedAt: now });
      return {
        configured: true,
        stale: false,
        cached: false,
        source: SOURCE_NAME,
        lastUpdated: new Date(now).toISOString(),
        scorecard: normalized,
      };
    },
  };
}
