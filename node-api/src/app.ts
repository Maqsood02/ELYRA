import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { config } from "./config/env.js";
import { generalRateLimiter, verifyCsrfProtection } from "./middleware/security.js";
import { authRouter } from "./routes/authRoutes.js";
import { adminRouter } from "./routes/adminRoutes.js";
import { avaturnRouter } from "./routes/avaturnRoutes.js";
import { inferenceRouter } from "./routes/inferenceRoutes.js";
import { metapersonRouter } from "./routes/metapersonRoutes.js";
import { proxyRouter } from "./routes/proxyRoutes.js";

export function createApp() {
  const app = express();

  app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "same-site" },
    })
  );
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || config.frontendOrigins.includes(origin) || origin.endsWith(".vercel.app")) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization", "X-XSRF-TOKEN", "X-Requested-With"],
      exposedHeaders: ["X-Report-SHA256", "Content-Disposition"],
    })
  );
  app.use(generalRateLimiter);
  app.use(cookieParser());
  app.use("/api/model/upload", express.raw({ type: "application/octet-stream", limit: "35mb" }));
  app.use("/api/avaturn", express.json({ limit: "15mb" }));
  app.use("/api/metaperson", express.json({ limit: "15mb" }));
  app.use(express.json({ limit: "3mb" }));
  app.use(verifyCsrfProtection);

  app.get("/api/health", (_req, res) => {
    res.json({
      status: "UP",
      service: "elyra-node-api",
      timestamp: new Date().toISOString(),
    });
  });

  app.use("/api/auth", authRouter);
  app.use("/api/admin", adminRouter);
  app.use("/api/avaturn", avaturnRouter);
  app.use("/api/metaperson", metapersonRouter);
  app.use("/api/inference", inferenceRouter);
  app.use("/api", proxyRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: "NOT_FOUND", message: "API route not found." });
  });

  return app;
}

