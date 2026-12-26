function trimTrailingSlash(url) {
  return String(url || '')
    .trim()
    .replace(/\/+$/, '');
}

/**
 * Resolves the API base URL for both local development (Vite proxy `/api`)
 * and production (Vercel -> Render via `VITE_API_URL` or `VITE_API_BASE_URL`).
 */
export function getApiBaseUrl() {
  const configured = trimTrailingSlash(
    import.meta.env.VITE_API_URL || import.meta.env.VITE_API_BASE_URL || ''
  );
  if (!configured) return '/api';
  if (configured.endsWith('/api')) return configured;
  return `${configured}/api`;
}

/**
 * Resolves the WebSocket URL for `/ws`:
 * 1. Explicit `VITE_WS_URL` if provided.
 * 2. Derived from `VITE_API_URL` / `VITE_API_BASE_URL` (`https` -> `wss`, `http` -> `ws`).
 * 3. Current window origin (works locally via Vite `/ws` proxy).
 */
export function getWsEndpoint() {
  const explicit = trimTrailingSlash(import.meta.env.VITE_WS_URL || '');
  if (explicit) {
    return explicit.endsWith('/ws') ? explicit : `${explicit}/ws`;
  }

  const configuredApi = trimTrailingSlash(
    import.meta.env.VITE_API_URL || import.meta.env.VITE_API_BASE_URL || ''
  );
  if (configuredApi && /^https?:\/\//i.test(configuredApi)) {
    const parsed = new URL(configuredApi);
    const wsProtocol = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${wsProtocol}//${parsed.host}/ws`;
  }

  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}
