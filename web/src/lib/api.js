import { config } from "../config";

const BASE_URL = config.apiUrl ? `${config.apiUrl}/api` : "/api";

async function handleResponse(response) {
  if (response.status === 401) {
    localStorage.removeItem("token");
    // With the token gone, RequireAuth redirects to /login and remembers the full address to return to.
    window.location.reload();
    throw new Error("Unauthorized");
  }

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    const error = new Error(
      errorData.error || `Request failed: ${response.statusText}`,
    );
    // Only for our API's own answers: a proxy's 404 or 502 page during a redeploy says nothing about the request.
    if (errorData.error) error.status = response.status;
    throw error;
  }

  if (response.status === 204) {
    return {};
  }

  return response.json();
}

function getAuthHeaders() {
  const token = localStorage.getItem("token");
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function makeRequest(endpoint, options = {}) {
  const url = `${BASE_URL}${endpoint}`;
  const { signal, ...rest } = options;
  const fetchConfig = {
    ...rest,
    headers: getAuthHeaders(),
    ...(signal ? { signal } : {}),
  };

  const response = await fetch(url, fetchConfig);
  return await handleResponse(response);
}

function buildQuery(params) {
  const entries = Object.entries(params).filter(([, v]) => v != null && v !== '');
  if (!entries.length) return '';
  return '?' + new URLSearchParams(entries).toString();
}

// The API caps a page at 100 rows (api/src/lib/pagination.js).
const MAX_PAGE_SIZE = 100;

export const resource = (name) => ({
  list: (params, { signal } = {}) => {
    const query = params ? buildQuery(params) : '';
    return makeRequest(`/${name}${query}`, { signal });
  },
  // Every row, for dropdowns: page 1 reports how many more pages there are.
  listAll: async (params = {}, { signal } = {}) => {
    const page = (n) =>
      makeRequest(`/${name}${buildQuery({ ...params, page: n, limit: MAX_PAGE_SIZE })}`, { signal });
    const first = await page(1);
    // /api/users answers with a plain array and no paging, so there is nothing more to load.
    if (Array.isArray(first)) return first;
    const totalPages = first.meta?.totalPages ?? 1;
    const rest = await Promise.all(
      Array.from({ length: Math.max(0, totalPages - 1) }, (_, i) => page(i + 2)),
    );
    return [first, ...rest].flatMap((result) => result.data);
  },
  get: (id, { signal } = {}) => makeRequest(`/${name}/${id}`, { signal }),
  create: (data) =>
    makeRequest(`/${name}`, {
      method: "POST",
      body: JSON.stringify(data),
    }),
  update: (id, data, { signal } = {}) =>
    makeRequest(`/${name}/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
      signal,
    }),
  remove: (id) =>
    makeRequest(`/${name}/${id}`, {
      method: "DELETE",
    }),
});
