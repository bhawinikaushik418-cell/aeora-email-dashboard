// API client for the Aeora FastAPI backend.
// In local dev, VITE_API_BASE_URL is empty and Vite proxies /api to http://127.0.0.1:8000.
// In Vercel production, set VITE_API_BASE_URL to your deployed backend URL.

const RAW_BASE = import.meta.env.VITE_API_BASE_URL || "";
export const API_BASE = RAW_BASE.replace(/\/+$/, "");

const TOKEN_STORAGE_KEY = "aeora_admin_token";
let unauthorizedHandler = null;

export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = fn;
}

export function getAuthToken() {
  try {
    return sessionStorage.getItem(TOKEN_STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

export function setAuthToken(token) {
  try {
    if (token) {
      sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors (private browsing restrictions).
  }
}

async function request(path, options = {}) {
  const url = `${API_BASE}${path}`;
  const isFormData = options.body instanceof FormData;
  const token = getAuthToken();

  const headers = {
    ...(isFormData ? {} : { "Content-Type": "application/json" }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  const response = await fetch(url, { ...options, headers });

  if (response.status === 401 && !options.skipAuthRedirect) {
    setAuthToken("");
    unauthorizedHandler?.();
  }

  let data = null;
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    data = await response.json();
  }

  if (!response.ok) {
    const message =
      (data && (data.detail || data.message)) ||
      `Request failed (${response.status})`;
    const err = new Error(message);
    err.status = response.status;
    throw err;
  }

  return data;
}

export const api = {
  // Authentication
  getAuthStatus: () => request("/api/auth/status", { skipAuthRedirect: true }),
  login: (username, password) =>
    request("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
      skipAuthRedirect: true,
    }),
  logout: () =>
    request("/api/auth/logout", {
      method: "POST",
      skipAuthRedirect: true,
    }).catch(() => {}),

  getConfig: () => request("/api/config"),
  getStats: () => request("/api/stats"),

  // Recipients
  listRecipients: ({ search = "", role = "", status = "" } = {}) => {
    const params = new URLSearchParams();
    if (search) params.set("search", search);
    if (role && role !== "All") params.set("role", role);
    if (status && status !== "All") params.set("status", status);
    const qs = params.toString();
    return request(`/api/recipients${qs ? `?${qs}` : ""}`);
  },
  createRecipient: (payload) =>
    request("/api/recipients", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateRecipient: (id, payload) =>
    request(`/api/recipients/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  deleteRecipient: (id) =>
    request(`/api/recipients/${id}`, {
      method: "DELETE",
    }),
  uploadExcel: (file) => {
    const formData = new FormData();
    formData.append("file", file);
    return request("/api/recipients/upload", {
      method: "POST",
      body: formData,
    });
  },
  downloadSampleExcel: async () => {
    const token = getAuthToken();
    const response = await fetch(`${API_BASE}/api/recipients/sample-excel`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (response.status === 401) {
      setAuthToken("");
      unauthorizedHandler?.();
      throw new Error("Please sign in again to download the sample file.");
    }
    if (!response.ok) {
      throw new Error("Could not download sample Excel file.");
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "aeora_sample_recipients.xlsx";
    link.click();
    URL.revokeObjectURL(url);
  },

  // Template
  getTemplate: () => request("/api/template"),
  saveTemplate: (payload) =>
    request("/api/template", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  // Sending
  previewSend: (payload) =>
    request("/api/send/preview", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  startSend: (payload) =>
    request("/api/send", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  sendDirect: (payload) =>
    request("/api/send/direct", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getActiveJob: () => request("/api/send/active"),
  getJobStatus: (jobId) => request(`/api/send/status/${jobId}`),

  // Logs
  listLogs: ({ mode = "production", status = "", search = "" } = {}) => {
    const params = new URLSearchParams({ mode });
    if (status && status !== "All") params.set("status", status);
    if (search) params.set("search", search);
    return request(`/api/logs?${params.toString()}`);
  },
  clearTestLogs: () =>
    request("/api/logs/test", {
      method: "DELETE",
    }),
};
