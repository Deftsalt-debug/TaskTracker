import axios from 'axios';
import { getToken, signOut } from '../auth';

const api = axios.create({ baseURL: '/api', timeout: 12000 });
api.interceptors.request.use(
  (config) => {
    const token = getToken();
    if (token && !config.headers.Authorization) config.headers.Authorization = 'Bearer ' + token;
    return config;
  },
  undefined,
  { synchronous: true },
);

api.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    if (
      axios.isAxiosError(error) &&
      error.response?.status === 401 &&
      !error.config?.url?.startsWith('/auth/') &&
      error.config?.headers.Authorization === 'Bearer ' + getToken()
    )
      signOut();
    return Promise.reject(error);
  },
);

export function errorMessage(
  error: unknown,
  fallback = 'Could not finish the request. Try again.',
): string {
  if (axios.isAxiosError(error)) {
    if (!error.response) return 'Cannot reach the server. Check your connection and try again.';
    return error.response.data?.message || fallback;
  }
  if (error instanceof DOMException) return 'Allow browser storage to keep this workspace signed in.';
  return fallback;
}

export default api;
