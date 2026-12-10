import dotenv from "dotenv";
import path from "node:path";

dotenv.config();
dotenv.config({ path: path.resolve(process.cwd(), "../.env") });

export const config = {
  port: Number(process.env.NODE_API_PORT || 4000),
  nodeEnv: process.env.NODE_ENV || "development",
  isProd: process.env.NODE_ENV === "production" || process.env.VERCEL === "1",
  frontendOrigins: (process.env.ELYRA_ALLOWED_ORIGINS || "http://localhost:5173,http://127.0.0.1:5173")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean),
  javaBackendUrl: (process.env.JAVA_BACKEND_URL || "http://localhost:8085").replace(/\/+$/, ""),
  aiServiceUrl: (process.env.ELYRA_AI_SERVICE_URL || "http://localhost:8001").replace(/\/+$/, ""),
  aiInternalToken: process.env.ELYRA_AI_INTERNAL_SERVICE_TOKEN || "dev-internal-ai-secret-change-in-production",
  accessCookieName: "elyra_access_token",
  refreshCookieName: "elyra_refresh_token",
  csrfCookieName: "XSRF-TOKEN",
  accessCookieMaxAgeMs: 15 * 60 * 1000,
  refreshCookieMaxAgeMs: 7 * 24 * 60 * 60 * 1000,
};
