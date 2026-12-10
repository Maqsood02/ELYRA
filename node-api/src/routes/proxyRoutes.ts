import { Router } from "express";
import { config } from "../config/env.js";
import { clearAuthCookies } from "../middleware/security.js";
import { aiClient, buildJavaAuthHeaders, forwardError, javaClient } from "../services/upstreamClients.js";

export const proxyRouter = Router();

proxyRouter.all("/users*", async (req, res) => {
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
  try {
    const upstream = await javaClient.get("/api/model/status", {
      headers: buildJavaAuthHeaders(req),
    });
    res.status(upstream.status).json(upstream.data);
  } catch (err) {
    forwardError(res, err, "Model status service is temporarily unavailable.");
  }
});

proxyRouter.get("/model/version", async (req, res) => {
  try {
    const upstream = await javaClient.get("/api/model/version", {
      headers: buildJavaAuthHeaders(req),
    });
    res.status(upstream.status).json(upstream.data);
  } catch (err) {
    forwardError(res, err, "Model version service is temporarily unavailable.");
  }
});

proxyRouter.post("/model/reload", async (req, res) => {
  const authHeaders = buildJavaAuthHeaders(req);
  if (!authHeaders["Authorization"]) {
    res.status(401).json({ error: "UNAUTHORIZED", message: "Sign in to reload the CNN model." });
    return;
  }
  try {
    const userCheck = await javaClient.get("/api/users/me", { headers: authHeaders });
    if (userCheck.status !== 200) {
      res.status(401).json({ error: "UNAUTHORIZED", message: "Session expired or invalid." });
      return;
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
  if (!authHeaders["Authorization"]) {
    res.status(401).json({ error: "UNAUTHORIZED", message: "Sign in to load a trained CNN model." });
    return;
  }
  if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
    res.status(400).json({ error: "INVALID_MODEL_PAYLOAD", message: "Model binary file payload is required." });
    return;
  }
  try {
    const userCheck = await javaClient.get("/api/users/me", { headers: authHeaders });
    if (userCheck.status !== 200) {
      res.status(401).json({ error: "UNAUTHORIZED", message: "Session expired or invalid." });
      return;
    }
    const filename = String(req.header("X-Model-Filename") || "emotion_custom_cnn.keras");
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

