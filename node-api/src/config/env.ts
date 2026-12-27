import dotenv from "dotenv";
import path from "node:path";

if (!process.env.VITEST) {
  dotenv.config();
  dotenv.config({ path: path.resolve(process.cwd(), "../.env") });
}

function resolvePostgresUrl(): string {
  const candidates = [
    process.env.SUPABASE_DB_URL,
    process.env.DATABASE_URL,
    process.env.POSTGRES_URL,
    process.env.POSTGRES_PRISMA_URL,
    process.env.POSTGRES_URL_NON_POOLING,
  ];
  for (const val of candidates) {
    if (val && /^postgres(ql)?:\/\//i.test(val.trim())) {
      return val.trim();
    }
  }
  return "";
}

const DEFAULT_ADMIN_EMAILS = ["elyra.emotionalai@gmail.com"];

function resolveAdminEmails(): string[] {
  const configured = (process.env.ELYRA_ADMIN_EMAILS || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  const smtp = (process.env.SMTP_USER || "").trim().toLowerCase();
  return Array.from(new Set([...DEFAULT_ADMIN_EMAILS, ...configured, ...(smtp ? [smtp] : [])]));
}

export const config = {
  port: Number(process.env.NODE_API_PORT || 4000),
  nodeEnv: process.env.NODE_ENV || "development",
  isProd: process.env.NODE_ENV === "production" || process.env.VERCEL === "1",
  adminEmails: resolveAdminEmails(),
  frontendOrigins: (process.env.ELYRA_ALLOWED_ORIGINS || "http://localhost:5173,http://127.0.0.1:5173")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean),
  javaBackendUrl: (process.env.JAVA_BACKEND_URL || "http://localhost:8085").replace(/\/+$/, ""),
  aiServiceUrl: (process.env.ELYRA_AI_SERVICE_URL || "http://localhost:8001").replace(/\/+$/, ""),
  aiInternalToken: process.env.ELYRA_AI_INTERNAL_SERVICE_TOKEN || "dev-internal-ai-secret-change-in-production",
  supabaseDbUrl: resolvePostgresUrl(),
  avaturnApiKey: (process.env.AVATURN_API_KEY || "").trim(),
  avaturnSubdomain: (process.env.AVATURN_SUBDOMAIN || "").trim(),
  avaturnApiBaseUrl: (process.env.AVATURN_API_BASE_URL || "https://api.avaturn.me").replace(/\/+$/, ""),
  avaturnDemoUrl: (process.env.AVATURN_DEMO_URL || "https://demo.avaturn.dev").replace(/\/+$/, ""),
  avatarSdkClientId: (process.env.AVATAR_SDK_CLIENT_ID || "").trim(),
  avatarSdkClientSecret: (process.env.AVATAR_SDK_CLIENT_SECRET || "").trim(),
  avatarSdkApiBaseUrl: (process.env.AVATAR_SDK_API_BASE_URL || "https://api.avatarsdk.com").replace(/\/+$/, ""),
  metapersonIframeUrl: (process.env.METAPERSON_IFRAME_URL || "https://metaperson.avatarsdk.com/iframe.html").trim(),
  smtpHost: process.env.SMTP_HOST || "smtp.gmail.com",
  smtpPort: Number(process.env.SMTP_PORT || 465),
  smtpSecure: (process.env.SMTP_SECURE || "true").toLowerCase() !== "false",
  smtpUser: process.env.SMTP_USER || "",
  smtpPass: (process.env.SMTP_PASS || "").replace(/\s+/g, ""),
  smtpFrom: process.env.SMTP_FROM || `EmotiSense AI <${process.env.SMTP_USER || "elyra.emotionalai@gmail.com"}>`,
  accessCookieName: "elyra_access_token",
  refreshCookieName: "elyra_refresh_token",
  csrfCookieName: "XSRF-TOKEN",
  accessCookieMaxAgeMs: 15 * 60 * 1000,
  refreshCookieMaxAgeMs: 7 * 24 * 60 * 60 * 1000,
};
