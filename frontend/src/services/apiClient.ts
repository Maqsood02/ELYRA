import type {
  AdminDashboardData,
  AdminUserRecord,
  AnalysisSessionDetail,
  AnalysisSessionSummary,
  InferencePrediction,
  InsightsDistribution,
  InsightsOverview,
  InsightsTrends,
  ModelStatus,
  ModelVersionInfo,
  PagedResponse,
  ReportRecord,
  UserProfile,
  UserSummary,
} from "../types/elyra";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/+$/, "");

function readCookie(name: string): string | null {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = document.cookie.match(new RegExp("(?:^|; )" + escaped + "=([^;]*)"));
  return match ? decodeURIComponent(match[1]) : null;
}

async function ensureCsrfToken(): Promise<string> {
  const existing = readCookie("XSRF-TOKEN");
  if (existing) return existing;
  const resp = await fetch(`${API_BASE}/api/auth/csrf`, {
    method: "GET",
    credentials: "include",
  });
  const data = await resp.json();
  return data.csrfToken;
}

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let refreshPromise: Promise<boolean> | null = null;
let refreshCooldownUntil = 0;

async function tryRefreshSession(): Promise<boolean> {
  if (Date.now() < refreshCooldownUntil) {
    return false;
  }
  if (!refreshPromise) {
    refreshPromise = fetch(`${API_BASE}/api/auth/refresh`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    })
      .then((res) => {
        if (!res.ok) {
          refreshCooldownUntil = Date.now() + (res.status === 429 ? 120_000 : 60_000);
          return false;
        }
        return true;
      })
      .catch(() => {
        refreshCooldownUntil = Date.now() + 30_000;
        return false;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  retryOn401 = true,
  timeoutMs = 10000
): Promise<T> {
  const method = (options.method || "GET").toUpperCase();
  const headers = new Headers(options.headers || {});
  if (!headers.has("Content-Type") && options.body && !(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    const csrf = await ensureCsrfToken();
    headers.set("X-XSRF-TOKEN", csrf);
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...options,
      credentials: "include",
      headers,
      signal: options.signal ?? controller.signal,
    });
  } finally {
    window.clearTimeout(timer);
  }

  if (response.status === 401 && retryOn401 && !path.startsWith("/api/auth/")) {
    const refreshed = await tryRefreshSession();
    if (refreshed) {
      return request<T>(path, options, false);
    }
  }

  const contentType = response.headers.get("content-type") || "";
  const isJson = contentType.includes("application/json");
  const payload = isJson ? await response.json() : await response.text();

  if (!response.ok) {
    const detail = typeof payload === "object" && payload !== null ? payload : {};
    let msg =
      detail.detail?.message ||
      detail.message ||
      (typeof payload === "string" && !payload.trim().startsWith("<") && payload) ||
      `Request failed with status ${response.status}`;
    if (typeof payload === "string" && payload.trim().startsWith("<")) {
      msg = "Authentication service is temporarily unavailable. Please try again shortly.";
    }
    const code = detail.detail?.errorCode || detail.error || `HTTP_${response.status}`;
    throw new ApiError(response.status, code, msg, detail.details || detail.detail || detail);
  }

  return payload as T;
}

export const api = {
  auth: {
    session: () =>
      request<{ authenticated: boolean; user: UserProfile | null }>(
        "/api/auth/session",
        {},
        false,
        2000
      ),
    requestRegisterOtp: (body: { name: string; email: string; password: string }) =>
      request<{ success: boolean; message: string; expiresInSeconds: number; cooldownSeconds: number }>(
        "/api/auth/register/request-otp",
        {
          method: "POST",
          body: JSON.stringify(body),
        }
      ),
    verifyRegisterOtp: (body: { email: string; otp: string }) =>
      request<{ authenticated: boolean; emailVerified: boolean; user: UserSummary }>(
        "/api/auth/register/verify-otp",
        {
          method: "POST",
          body: JSON.stringify(body),
        }
      ),
    register: (body: { name: string; email: string; password: string }) =>
      request<{ authenticated: boolean; user: UserSummary }>("/api/auth/register", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    login: (body: { email: string; password: string }) =>
      request<{ authenticated: boolean; user: UserSummary }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    logout: () =>
      request<{ success: boolean; message: string }>("/api/auth/logout", {
        method: "POST",
        body: JSON.stringify({}),
      }),
    forgotPassword: (email: string) =>
      request<{ success: boolean; message: string }>("/api/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email }),
      }),
    resetPassword: (token: string, newPassword: string) =>
      request<{ success: boolean; message: string }>("/api/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ token, newPassword }),
      }),
  },

  users: {
    me: () => request<UserProfile>("/api/users/me"),
    updateMe: (body: {
      name: string;
      cameraPreferences?: string;
      privacyPreferences?: string;
      notificationPreferences?: string;
      theme?: string;
    }) =>
      request<UserProfile>("/api/users/me", {
        method: "PUT",
        body: JSON.stringify(body),
      }),
    changePassword: (currentPassword: string, newPassword: string) =>
      request<{ success: boolean; message: string }>("/api/users/me/password", {
        method: "PUT",
        body: JSON.stringify({ currentPassword, newPassword }),
      }),
    deleteMe: () =>
      request<{ success: boolean; message: string }>("/api/users/me", {
        method: "DELETE",
      }),
  },

  model: {
    status: () => request<ModelStatus>("/api/model/status", {}, false),
    version: () => request<ModelVersionInfo>("/api/model/version", {}, false),
    reload: () =>
      request<ModelStatus>("/api/model/reload", {
        method: "POST",
        body: JSON.stringify({}),
      }),
    upload: (file: File) =>
      request<ModelStatus>("/api/model/upload", {
        method: "POST",
        headers: {
          "Content-Type": "application/octet-stream",
          "X-Model-Filename": file.name,
        },
        body: file,
      }),
  },

  inference: {
    analyzeFrame: (body: {
      image: string;
      isPreCropped: boolean;
      selectedFaceBox?: { x: number; y: number; width: number; height: number };
      sessionId?: string;
      saveResult?: boolean;
    }) =>
      request<InferencePrediction>("/api/inference/analyze", {
        method: "POST",
        body: JSON.stringify(body),
      }),
  },

  analysis: {
    createSession: (title?: string, modelVersion?: string) =>
      request<AnalysisSessionSummary>("/api/analysis/sessions", {
        method: "POST",
        body: JSON.stringify({ title, modelVersion }),
      }),
    completeSession: (sessionId: string, durationSeconds: number) =>
      request<AnalysisSessionSummary>(`/api/analysis/sessions/${sessionId}/complete`, {
        method: "POST",
        body: JSON.stringify({ durationSeconds }),
      }),
    listSessions: (page = 0, size = 10) =>
      request<PagedResponse<AnalysisSessionSummary>>(`/api/analysis/sessions?page=${page}&size=${size}`),
    getSession: (id: string) =>
      request<AnalysisSessionDetail>(`/api/analysis/sessions/${id}`),
    deleteSession: (id: string) =>
      request<{ success: boolean; message: string }>(`/api/analysis/sessions/${id}`, {
        method: "DELETE",
      }),
  },

  insights: {
    overview: () => request<InsightsOverview>("/api/insights/overview"),
    distribution: (from?: string, to?: string) => {
      const qs = new URLSearchParams();
      if (from) qs.set("from", from);
      if (to) qs.set("to", to);
      const query = qs.toString();
      return request<InsightsDistribution>(`/api/insights/distribution${query ? `?${query}` : ""}`);
    },
    trends: (from?: string, to?: string) => {
      const qs = new URLSearchParams();
      if (from) qs.set("from", from);
      if (to) qs.set("to", to);
      const query = qs.toString();
      return request<InsightsTrends>(`/api/insights/trends${query ? `?${query}` : ""}`);
    },
  },

  reports: {
    create: (sessionId: string, title?: string) =>
      request<ReportRecord>("/api/reports", {
        method: "POST",
        body: JSON.stringify({ sessionId, title }),
      }),
    list: (page = 0, size = 10) =>
      request<PagedResponse<ReportRecord>>(`/api/reports?page=${page}&size=${size}`),
    get: (id: string) => request<ReportRecord>(`/api/reports/${id}`),
    exportPdfBlob: async (id: string): Promise<{ blob: Blob; filename: string; sha256: string | null }> => {
      const res = await fetch(`${API_BASE}/api/reports/${encodeURIComponent(id)}/export`, {
        method: "GET",
        credentials: "include",
      });
      if (!res.ok) {
        throw new ApiError(res.status, "EXPORT_FAILED", "Unable to export PDF report.");
      }
      const disposition = res.headers.get("content-disposition") || "";
      const match = disposition.match(/filename="?([^"]+)"?/i);
      return {
        blob: await res.blob(),
        filename: match?.[1] || `elyra-report-${id}.pdf`,
        sha256: res.headers.get("x-report-sha256"),
      };
    },
  },

  avaturn: {
    status: () =>
      request<{
        apiConfigured: boolean;
        subdomainConfigured: boolean;
        fallbackSdkUrl: string;
      }>("/api/avaturn/status"),
    createSession: (payload: {
      userId?: string;
      avatarId?: string;
      sessionType?: "create" | "create_or_edit_existing" | "edit_existing";
    }) =>
      request<{
        mode: "api" | "subdomain" | "demo";
        apiConfigured: boolean;
        sessionUrl: string;
        sessionId?: string | null;
        userId?: string | null;
      }>("/api/avaturn/session", {
        method: "POST",
        body: JSON.stringify(payload),
      }, true, 20000),
    uploadSelfie: (payload: {
      consentGranted: true;
      bodyType: "male" | "female";
      telephoto?: boolean;
      userId?: string;
      imageFrontal: string;
      imageSide1?: string;
      imageSide2?: string;
    }) =>
      request<{
        avatarId: string;
        userId: string;
        sessionId: string | null;
        sessionUrl: string;
      }>("/api/avaturn/avatars/selfie", {
        method: "POST",
        body: JSON.stringify(payload),
      }, true, 30000),
    proxyGlbUrl: (url: string) => `${API_BASE}/api/avaturn/proxy-glb?url=${encodeURIComponent(url)}`,
  },

  metaperson: {
    status: () =>
      request<{
        apiConfigured: boolean;
        iframeUrl: string;
        localPipelineReady: boolean;
      }>("/api/metaperson/status"),
    createAvatar: (payload: { consentGranted: true; name?: string; photoFrontal: string }) =>
      request<{ avatarCode: string; status: string; avatarUrl: string | null }>(
        "/api/metaperson/avatars",
        {
          method: "POST",
          body: JSON.stringify(payload),
        },
        true,
        30000
      ),
    getStatus: (code: string) =>
      request<{ avatarCode: string; status: string; progress: number; modelReady: boolean }>(
        `/api/metaperson/avatars/${encodeURIComponent(code)}/status`
      ),
    modelUrl: (code: string) => `${API_BASE}/api/metaperson/avatars/${encodeURIComponent(code)}/model`,
    proxyGlbUrl: (url: string) => `${API_BASE}/api/metaperson/proxy-glb?url=${encodeURIComponent(url)}`,
  },

  admin: {
    dashboard: () => request<AdminDashboardData>("/api/admin/dashboard"),
    updateUser: (
      userId: string,
      body: { role?: "ROLE_USER" | "ROLE_ADMIN"; isActive?: boolean; unlockAccount?: boolean }
    ) =>
      request<{ success: boolean; user: AdminUserRecord }>(
        `/api/admin/users/${encodeURIComponent(userId)}`,
        {
          method: "PATCH",
          body: JSON.stringify(body),
        }
      ),
    deleteUser: (userId: string) =>
      request<{ success: boolean }>(`/api/admin/users/${encodeURIComponent(userId)}`, {
        method: "DELETE",
      }),
  },
};

