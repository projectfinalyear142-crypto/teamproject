const root = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');
const AUTH_TOKEN_KEY = 'helpgrid_auth_token';
let authToken = null;
try { authToken = window.localStorage.getItem(AUTH_TOKEN_KEY); } catch { /* storage can be blocked in an iframe */ }

// Keep the token for normal and demo accounts. Cookies remain enabled as a second
// session mechanism, while Bearer auth also works in embedded previews.
export function setAuthToken(token) {
  authToken = token || null;
  try {
    if (authToken) window.localStorage.setItem(AUTH_TOKEN_KEY, authToken);
    else window.localStorage.removeItem(AUTH_TOKEN_KEY);
  } catch { /* the in-memory token still covers SPA navigation */ }
}

// Backwards-compatible name for the earlier preview-only implementation.
export const setPreviewSessionToken = setAuthToken;

export async function apiRequest(path, options = {}) {
  const { suppressUnauthorizedEvent = false, ...fetchOptions } = options;
  const isBinary = fetchOptions.body instanceof Blob;
  const headers = {
    ...(isBinary ? {} : { 'Content-Type': 'application/json' }),
    ...(fetchOptions.headers || {}),
  };
  if (authToken && !headers.Authorization) headers.Authorization = `Bearer ${authToken}`;
  let response;
  try {
    response = await fetch(`${root}${path}`, {
      credentials: 'include',
      ...fetchOptions,
      headers,
    });
  } catch {
    const error = new Error('We could not reach the HelpGrid server. Check that the preview API is running and try again.');
    error.status = 0;
    throw error;
  }
  const text = await response.text();
  let body = {};
  try { body = text ? JSON.parse(text) : {}; } catch { body = { error: text || 'Unexpected server response.' }; }
  if (!response.ok) {
    const error = new Error(body.error || 'Something went wrong. Please try again.');
    error.status = response.status;
    error.details = body.details;
    if (response.status === 401 && !suppressUnauthorizedEvent && !path.startsWith('/auth/login') && !path.startsWith('/auth/register')) {
      window.dispatchEvent(new Event('helpgrid:unauthorized'));
    }
    throw error;
  }
  return body;
}

export const api = {
  get: (path, options = {}) => apiRequest(path, { ...options, method: 'GET' }),
  post: (path, body, options = {}) => apiRequest(path, { ...options, method: 'POST', body: JSON.stringify(body ?? {}) }),
  put: (path, body, options = {}) => apiRequest(path, { ...options, method: 'PUT', body: JSON.stringify(body ?? {}) }),
  patch: (path, body, options = {}) => apiRequest(path, { ...options, method: 'PATCH', body: JSON.stringify(body ?? {}) }),
  delete: (path, options = {}) => apiRequest(path, { ...options, method: 'DELETE' }),
  uploadImage: (file, folder = 'general') => apiRequest(`/uploads/image?folder=${encodeURIComponent(folder)}`, {
    method: 'POST',
    headers: { 'Content-Type': file.type || 'application/octet-stream' },
    body: file,
  }),
};
