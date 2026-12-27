import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load server/.env first, then fall back to repo root .env so both layouts work.
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

function toInt(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function toBool(value, fallback) {
  if (value === undefined || value === '') return fallback;
  return String(value).toLowerCase() === 'true';
}

function normalizeOrigin(origin) {
  return String(origin || '')
    .trim()
    .replace(/\/+$/, '');
}

export function getAllowedOrigins() {
  const raw = [process.env.FRONTEND_URL || '', process.env.CLIENT_ORIGIN || env.clientOrigin || '']
    .join(',')
    .split(',')
    .map(normalizeOrigin)
    .filter(Boolean);
  return [...new Set(raw)];
}

export const env = {
  port: toInt(process.env.PORT, 5000),
  nodeEnv: process.env.NODE_ENV || 'development',
  isTest: process.env.NODE_ENV === 'test',
  clientOrigin: process.env.FRONTEND_URL || process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  mongodbUri: process.env.MONGODB_URI || '',
  get jwtSecret() {
    return process.env.JWT_SECRET || '';
  },
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '24h',
  adminName: process.env.ADMIN_NAME || 'Match Admin',
  adminEmail: process.env.ADMIN_EMAIL || '',
  adminPassword: process.env.ADMIN_PASSWORD || '',
  adminDbName: process.env.ADMIN_DB_NAME || 'krikbuzz_admin',
  eventBusAdapter: (process.env.EVENT_BUS_ADAPTER || 'ipc').toLowerCase(),
  redisUrl: process.env.REDIS_URL || 'redis://localhost:6379',
  demoMatchId: process.env.DEMO_MATCH_ID || 'demo',
  simulatorAutostart: toBool(process.env.SIMULATOR_AUTOSTART, true),
  simulatorIntervalMs: toInt(process.env.SIMULATOR_INTERVAL_MS, 2500),
  simulatorCyclePauseMs: toInt(process.env.SIMULATOR_CYCLE_PAUSE_MS, 15000),
  simulatorLeaseTtlMs: toInt(process.env.SIMULATOR_LEASE_TTL_MS, 20000),
  simulatorLeaseRenewMs: toInt(process.env.SIMULATOR_LEASE_RENEW_MS, 4000),
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  geminiModerationFallbackModels: (
    process.env.GEMINI_MODERATION_FALLBACK_MODELS || 'gemini-3.1-flash-lite'
  )
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean),
  geminiTimeoutMs: toInt(process.env.GEMINI_TIMEOUT_MS, 10000),
  moderationTimeoutMs: toInt(process.env.MODERATION_TIMEOUT_MS, 10000),
  commentaryMaxRpm: toInt(process.env.COMMENTARY_MAX_RPM, 2),
  commentaryQueueMax: toInt(process.env.COMMENTARY_QUEUE_MAX, 15),
  cricketApiKey: process.env.CRICKET_API_KEY || '',
  cricketApiBaseUrl: process.env.CRICKET_API_BASE_URL || 'https://api.cricapi.com/v1',
  cricketApiCacheMs: toInt(process.env.CRICKET_API_CACHE_MS, 300000),
  wsMaxClients: toInt(process.env.WS_MAX_CLIENTS, 5000),
  readCacheTtlMs: toInt(process.env.READ_CACHE_TTL_MS, 1500),
};

export function assertServerEnv() {
  const missing = [];
  if (!env.mongodbUri) missing.push('MONGODB_URI');
  if (!env.jwtSecret || env.jwtSecret.length < 16) missing.push('JWT_SECRET (>= 16 chars)');
  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }
}
