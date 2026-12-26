import axios from 'axios';
import { getApiBaseUrl } from '../config/runtime.js';

const baseURL = getApiBaseUrl();

export const apiClient = axios.create({
  baseURL,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

let unauthorizedHandler = null;

export function setAuthToken(token) {
  if (token) {
    apiClient.defaults.headers.common.Authorization = `Bearer ${token}`;
  } else {
    delete apiClient.defaults.headers.common.Authorization;
  }
}

export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = typeof fn === 'function' ? fn : null;
}

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status || 0;
    const serverError = error.response?.data?.error;
    const requestUrl = String(error.config?.url || '');
    const isAuthAttempt = requestUrl.includes('/auth/login') || requestUrl.includes('/auth/signup');

    if (
      status === 401 &&
      !isAuthAttempt &&
      (serverError?.code === 'TOKEN_EXPIRED' || serverError?.code === 'INVALID_TOKEN')
    ) {
      unauthorizedHandler?.(serverError.code);
    }

    const normalized = new Error(
      serverError?.message ||
        (error.code === 'ECONNABORTED'
          ? 'Request timed out. Please try again.'
          : 'Network error. Check your connection and retry.')
    );
    normalized.status = status;
    normalized.code = serverError?.code || 'NETWORK_ERROR';
    normalized.details = serverError?.details || null;
    return Promise.reject(normalized);
  }
);
