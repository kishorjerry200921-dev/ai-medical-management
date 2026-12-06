const API_BASE = (
  import.meta.env.VITE_API_BASE_URL
  || `http://${window.location.hostname || "localhost"}:8001`
).replace(/\/$/, "");

function messageFromError(payload, statusCode) {
  if (typeof payload === "string" && payload) return payload;
  if (payload && typeof payload === "object") {
    const messages = Object.values(payload).flatMap((value) => (
      Array.isArray(value) ? value : [value]
    )).filter((value) => typeof value === "string");
    if (messages.length) return messages.join(" ");
  }
  return `Request failed (${statusCode}). Please try again.`;
}

async function csrfToken() {
  const response = await fetch(`${API_BASE}/api/csrf/`, { credentials: "include" });
  if (!response.ok) throw new Error(`Could not prepare a secure request (${response.status}).`);
  const payload = await response.json();
  if (!payload.csrfToken) throw new Error("The server did not provide a CSRF token.");
  return payload.csrfToken;
}

async function request(path, options = {}) {
  const method = (options.method || "GET").toUpperCase();
  const headers = new Headers(options.headers || {});
  const isFormData = options.body instanceof FormData;
  if (!isFormData && options.body !== undefined) headers.set("Content-Type", "application/json");
  headers.set("Accept", "application/json");

  if (!["GET", "HEAD", "OPTIONS", "TRACE"].includes(method)) {
    headers.set("X-CSRFToken", await csrfToken());
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    method,
    headers,
    credentials: "include",
  });
  if (!response.ok) {
    const text = await response.text();
    let payload = text;
    try { payload = JSON.parse(text); } catch { /* use the response text */ }
    throw new Error(messageFromError(payload, response.status));
  }
  if (response.status === 204) return null;
  if (options.responseType === "blob") return response.blob();
  return response.json();
}

export const api = {
  get: (path) => request(path),
  post: (path, data) => request(path, { method: "POST", body: JSON.stringify(data) }),
  patch: (path, data) => request(path, { method: "PATCH", body: JSON.stringify(data) }),
  delete: (path) => request(path, { method: "DELETE" }),
  upload: (path, data, method = "PATCH") => request(path, { method, body: data }),
  blob: (path) => request(path, { responseType: "blob" }),
};

export function rowsFrom(response) {
  return Array.isArray(response) ? response : response?.results || [];
}

export function apiUrl(path) {
  return `${API_BASE}${path}`;
}
