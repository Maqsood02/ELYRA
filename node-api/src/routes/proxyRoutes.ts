import { Router } from "express";
import { config } from "../config/env.js";
import { clearAuthCookies } from "../middleware/security.js";
import {
  getCloudDemoAnalytics,
  isCloudModeEnabled,
  verifyCloudToken,
} from "../services/cloudFallback.js";
import {
  createSupabaseAnalysisSession,
  findUserByEmail,
  isSupabaseConfigured,
  listSupabaseSessions,
  recordUserActivity,
} from "../services/supabaseDb.js";
import { aiClient, buildJavaAuthHeaders, forwardError, javaClient } from "../services/upstreamClients.js";

export const proxyRouter = Router();

proxyRouter.all("/users*", async (req, res) => {
  const cloudUser = verifyCloudToken(req.cookies?.[config.accessCookieName]);
  if (cloudUser || isCloudModeEnabled() || isSupabaseConfigured()) {
    if (req.method === "GET" && req.path === "/users/me" && cloudUser) {
      res.json(cloudUser);
      return;
    }
    if (req.method === "PUT" && req.path === "/users/me" && cloudUser) {
      res.json({ ...cloudUser, ...req.body });
      return;
    }
    if (req.method === "DELETE" && req.path === "/users/me") {
      clearAuthCookies(res);
      res.json({ success: true });
      return;
    }
    res.status(401).json({ error: "UNAUTHORIZED", message: "Sign in to access user profile." });
    return;
  }

  try {
    const upstream = await javaClient.request({
      url: `/api${req.path}`,
      method: req.method,
      data: req.body,
      params: req.query,
      headers: buildJavaAuthHeaders(req),
    });
    if (req.method === "DELETE" && req.path === "/users/me" && upstream.status >= 200 && upstream.status < 300) {
      clearAuthCookies(res);
    }
    res.status(upstream.status).json(upstream.data);
  } catch (err) {
    forwardError(res, err, "User service is temporarily unavailable.");
  }
});

proxyRouter.all("/analysis*", async (req, res) => {
  const cloudUser = verifyCloudToken(req.cookies?.[config.accessCookieName]);
  if (isSupabaseConfigured() && cloudUser) {
    if (req.method === "POST" && req.path === "/analysis/sessions") {
      const title = req.body?.title || "Live Facial Expression Session";
      const created = await createSupabaseAnalysisSession(
        cloudUser.id,
        title,
        req.body?.modelVersion || "1.0.0-fer2013"
      );
      await recordUserActivity({
        userId: cloudUser.id,
        userEmail: cloudUser.email,
        userName: cloudUser.name,
        eventType: "SESSION_STARTED",
        summary: `Started analysis session: ${title}`,
      });
      res.status(201).json(created);
      return;
    }
    if (req.path === "/analysis/sessions") {
      const page = Number(req.query.page || 0);
      const size = Number(req.query.size || 8);
      const list = await listSupabaseSessions(cloudUser.id, page, size);
      res.json(list);
      return;
    }
    res.json({ success: true });
    return;
  }

  if (isCloudModeEnabled() || cloudUser) {
    const demo = getCloudDemoAnalytics();
    if (req.method === "POST" && req.path === "/analysis/sessions") {
      res.status(201).json({
        ...demo.overview.latestSession,
        id: `cloud-sess-${Date.now()}`,
        title: req.body?.title || "Live Facial Expression Session",
      });
      return;
    }
    if (req.path === "/analysis/sessions") {
      res.json({
        content: [demo.overview.latestSession],
        page: 0,
        size: 8,
        totalElements: 1,
        totalPages: 1,
      });
      return;
    }
    res.json({ success: true });
    return;
  }

  try {
    const upstream = await javaClient.request({
      url: `/api${req.path}`,
      method: req.method,
      data: req.body,
      params: req.query,
      headers: buildJavaAuthHeaders(req),
    });
    res.status(upstream.status).json(upstream.data);
  } catch (err) {
    forwardError(res, err, "Analysis service is temporarily unavailable.");
  }
});

proxyRouter.all("/insights*", async (req, res) => {
  if (isCloudModeEnabled() || verifyCloudToken(req.cookies?.[config.accessCookieName])) {
    const demo = getCloudDemoAnalytics();
    if (req.path === "/insights/overview") {
      res.json(demo.overview);
      return;
    }
    if (req.path === "/insights/distribution") {
      res.json(demo.distribution);
      return;
    }
    if (req.path === "/insights/trends") {
      res.json(demo.trends);
      return;
    }
  }

  try {
    const upstream = await javaClient.request({
      url: `/api${req.path}`,
      method: req.method,
      params: req.query,
      headers: buildJavaAuthHeaders(req),
    });
    res.status(upstream.status).json(upstream.data);
  } catch (err) {
    forwardError(res, err, "Insights service is temporarily unavailable.");
  }
});

proxyRouter.get("/reports/:id/export", async (req, res) => {
  try {
    const upstream = await javaClient.get(`/api/reports/${encodeURIComponent(req.params.id)}/export`, {
      headers: buildJavaAuthHeaders(req),
      responseType: "arraybuffer",
    });
    if (upstream.status !== 200) {
      const text = Buffer.from(upstream.data).toString("utf8");
      try {
        res.status(upstream.status).json(JSON.parse(text));
      } catch {
        res.status(upstream.status).send(text);
      }
      return;
    }
    res.setHeader("Content-Type", "application/pdf");
    const disposition = upstream.headers["content-disposition"];
    if (disposition) res.setHeader("Content-Disposition", disposition);
    const sha256 = upstream.headers["x-report-sha256"];
    if (sha256) res.setHeader("X-Report-SHA256", sha256);
    res.send(Buffer.from(upstream.data));
  } catch (err) {
    forwardError(res, err, "Report PDF export failed.");
  }
});

proxyRouter.all("/reports*", async (req, res) => {
  if (isCloudModeEnabled() || verifyCloudToken(req.cookies?.[config.accessCookieName])) {
    res.json({ content: [], page: 0, size: 20, totalElements: 0, totalPages: 0 });
    return;
  }

  try {
    const upstream = await javaClient.request({
      url: `/api${req.path}`,
      method: req.method,
      data: req.body,
      params: req.query,
      headers: buildJavaAuthHeaders(req),
    });
    res.status(upstream.status).json(upstream.data);
  } catch (err) {
    forwardError(res, err, "Reports service is temporarily unavailable.");
  }
});

proxyRouter.get("/model/status", async (req, res) => {
  if (!isCloudModeEnabled()) {
    try {
      const upstream = await javaClient.get("/api/model/status", {
        headers: buildJavaAuthHeaders(req),
      });
      res.status(upstream.status).json(upstream.data);
      return;
    } catch {
      // Fall through to direct AI service status check
    }
  }

  try {
    const aiResp = await aiClient.get("/health");
    res.status(aiResp.status).json(aiResp.data);
  } catch (err) {
    forwardError(res, err, "Model status service is temporarily unavailable.");
  }
});

proxyRouter.get("/model/version", async (req, res) => {
  if (!isCloudModeEnabled()) {
    try {
      const upstream = await javaClient.get("/api/model/version", {
        headers: buildJavaAuthHeaders(req),
      });
      res.status(upstream.status).json(upstream.data);
      return;
    } catch {
      // Fall through to AI health
    }
  }

  try {
    const aiResp = await aiClient.get("/health");
    const d = aiResp.data || {};
    res.status(aiResp.status).json({
      modelName: d.modelName || "Custom_CNN_Emotion_Recognition",
      version: d.modelVersion || "1.0.0-fer2013",
      inputShape: "[48, 48, 1]",
      classMapping: {
        "0": "angry",
        "1": "disgust",
        "2": "fear",
        "3": "happy",
        "4": "neutral",
        "5": "sad",
        "6": "surprise",
      },
      sha256Checksum: d.sha256Checksum || null,
    });
  } catch (err) {
    forwardError(res, err, "Model version service is temporarily unavailable.");
  }
});

proxyRouter.post("/model/reload", async (req, res) => {
  const authHeaders = buildJavaAuthHeaders(req);
  const cloudUser = verifyCloudToken(req.cookies?.[config.accessCookieName]);
  if (!authHeaders["Authorization"] && !cloudUser && !isCloudModeEnabled()) {
    res.status(401).json({ error: "UNAUTHORIZED", message: "Sign in to reload the CNN model." });
    return;
  }
  try {
    if (cloudUser) {
      const dbUser = await findUserByEmail(cloudUser.email);
      const role = dbUser?.role || cloudUser.role;
      if (role !== "ROLE_ADMIN") {
        res.status(403).json({ error: "ADMIN_ONLY", message: "Administrator privileges required to reload the model." });
        return;
      }
      await recordUserActivity({
        userId: dbUser?.id || cloudUser.id,
        userEmail: cloudUser.email,
        userName: dbUser?.name || cloudUser.name,
        eventType: "ADMIN_MODEL_RELOAD",
        summary: "Triggered Custom CNN model reload",
      });
    } else if (!isCloudModeEnabled()) {
      const userCheck = await javaClient.get("/api/users/me", { headers: authHeaders });
      if (userCheck.status !== 200) {
        res.status(401).json({ error: "UNAUTHORIZED", message: "Session expired or invalid." });
        return;
      }
      if (userCheck.data?.role !== "ROLE_ADMIN") {
        res.status(403).json({ error: "ADMIN_ONLY", message: "Administrator privileges required to reload the model." });
        return;
      }
    }
    const aiResp = await aiClient.post(
      "/internal/model/reload",
      {},
      {
        headers: { "X-Internal-Service-Token": config.aiInternalToken },
        timeout: 60000,
      }
    );
    res.status(aiResp.status).json(aiResp.data);
  } catch (err) {
    forwardError(res, err, "Unable to reload Python CNN service.");
  }
});

proxyRouter.post("/model/upload", async (req, res) => {
  const authHeaders = buildJavaAuthHeaders(req);
  const cloudUser = verifyCloudToken(req.cookies?.[config.accessCookieName]);
  if (!authHeaders["Authorization"] && !cloudUser && !isCloudModeEnabled()) {
    res.status(401).json({ error: "UNAUTHORIZED", message: "Sign in to load a trained CNN model." });
    return;
  }
  if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
    res.status(400).json({ error: "INVALID_MODEL_PAYLOAD", message: "Model binary file payload is required." });
    return;
  }
  try {
    const filename = String(req.header("X-Model-Filename") || "emotion_custom_cnn.keras");
    if (cloudUser) {
      const dbUser = await findUserByEmail(cloudUser.email);
      const role = dbUser?.role || cloudUser.role;
      if (role !== "ROLE_ADMIN") {
        res.status(403).json({ error: "ADMIN_ONLY", message: "Administrator privileges required to upload model weights." });
        return;
      }
      await recordUserActivity({
        userId: dbUser?.id || cloudUser.id,
        userEmail: cloudUser.email,
        userName: dbUser?.name || cloudUser.name,
        eventType: "ADMIN_MODEL_UPLOAD",
        summary: `Uploaded model weights file: ${filename}`,
      });
    } else if (!isCloudModeEnabled()) {
      const userCheck = await javaClient.get("/api/users/me", { headers: authHeaders });
      if (userCheck.status !== 200) {
        res.status(401).json({ error: "UNAUTHORIZED", message: "Session expired or invalid." });
        return;
      }
      if (userCheck.data?.role !== "ROLE_ADMIN") {
        res.status(403).json({ error: "ADMIN_ONLY", message: "Administrator privileges required to upload model weights." });
        return;
      }
    }
    const aiResp = await aiClient.post("/internal/model/upload", req.body, {
      headers: {
        "Content-Type": "application/octet-stream",
        "X-Internal-Service-Token": config.aiInternalToken,
        "X-Model-Filename": filename,
      },
      timeout: 60000,
      maxBodyLength: 36 * 1024 * 1024,
      maxContentLength: 36 * 1024 * 1024,
    });
    res.status(aiResp.status).json(aiResp.data);
  } catch (err) {
    forwardError(res, err, "Unable to validate uploaded CNN model.");
  }
});
