import { Router } from "express";
import { config } from "../config/env.js";
import {
  authRateLimiter,
  clearAuthCookies,
  issueCsrfCookie,
  setAuthCookies,
} from "../middleware/security.js";
import {
  buildCloudUser,
  isCloudModeEnabled,
  signCloudToken,
  verifyCloudToken,
} from "../services/cloudFallback.js";
import { buildJavaAuthHeaders, forwardError, javaClient } from "../services/upstreamClients.js";
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  validateBody,
} from "../validators/schemas.js";

export const authRouter = Router();

authRouter.get("/csrf", (_req, res) => {
  const token = issueCsrfCookie(res);
  res.json({ csrfToken: token });
});

authRouter.get("/session", async (req, res) => {
  const accessCookie = req.cookies?.[config.accessCookieName];
  const refreshCookie = req.cookies?.[config.refreshCookieName];

  if (!accessCookie && !refreshCookie) {
    res.json({ authenticated: false, user: null });
    return;
  }

  // Stateless Vercel Cloud token check
  const cloudUser = verifyCloudToken(accessCookie) || verifyCloudToken(refreshCookie);
  if (cloudUser) {
    res.json({ authenticated: true, user: cloudUser });
    return;
  }

  if (isCloudModeEnabled()) {
    clearAuthCookies(res);
    res.json({ authenticated: false, user: null });
    return;
  }

  try {
    if (accessCookie) {
      const meResp = await javaClient.get("/api/users/me", {
        headers: buildJavaAuthHeaders(req),
      });
      if (meResp.status === 200) {
        res.json({ authenticated: true, user: meResp.data });
        return;
      }
    }

    if (refreshCookie) {
      const refResp = await javaClient.post(
        "/api/auth/refresh",
        { refreshToken: refreshCookie },
        { headers: buildJavaAuthHeaders(req) }
      );
      if (refResp.status === 200 && refResp.data?.accessToken) {
        setAuthCookies(res, refResp.data.accessToken, refResp.data.refreshToken);
        const meAfter = await javaClient.get("/api/users/me", {
          headers: { Authorization: `Bearer ${refResp.data.accessToken}` },
        });
        if (meAfter.status === 200) {
          res.json({ authenticated: true, user: meAfter.data });
          return;
        }
      }
    }
  } catch {
    // Upstream offline or token invalid -> fall through cleanly without 401 console spam
  }

  clearAuthCookies(res);
  res.json({ authenticated: false, user: null });
});

authRouter.post("/register", authRateLimiter, validateBody(registerSchema), async (req, res) => {
  if (isCloudModeEnabled()) {
    const user = buildCloudUser(req.body.name, req.body.email);
    const token = signCloudToken(user);
    setAuthCookies(res, token, token);
    res.status(201).json({ authenticated: true, user });
    return;
  }

  try {
    const upstream = await javaClient.post("/api/auth/register", req.body, {
      headers: buildJavaAuthHeaders(req),
    });
    if (upstream.status >= 200 && upstream.status < 300 && upstream.data?.accessToken) {
      setAuthCookies(res, upstream.data.accessToken, upstream.data.refreshToken);
      res.status(upstream.status).json({
        authenticated: true,
        user: upstream.data.user,
      });
      return;
    }
    res.status(upstream.status).json(upstream.data);
  } catch (err) {
    forwardError(res, err, "Authentication service is temporarily unavailable.");
  }
});

authRouter.post("/login", authRateLimiter, validateBody(loginSchema), async (req, res) => {
  if (isCloudModeEnabled()) {
    const user = buildCloudUser("", req.body.email);
    const token = signCloudToken(user);
    setAuthCookies(res, token, token);
    res.json({ authenticated: true, user });
    return;
  }

  try {
    const upstream = await javaClient.post("/api/auth/login", req.body, {
      headers: buildJavaAuthHeaders(req),
    });
    if (upstream.status === 200 && upstream.data?.accessToken) {
      setAuthCookies(res, upstream.data.accessToken, upstream.data.refreshToken);
      res.json({
        authenticated: true,
        user: upstream.data.user,
      });
      return;
    }
    res.status(upstream.status).json(upstream.data);
  } catch (err) {
    forwardError(res, err, "Authentication service is temporarily unavailable.");
  }
});

authRouter.post("/refresh", authRateLimiter, async (req, res) => {
  const refreshToken = req.cookies?.[config.refreshCookieName] || req.body?.refreshToken;
  if (!refreshToken) {
    res.status(401).json({ error: "NO_REFRESH_TOKEN", message: "Refresh token cookie missing." });
    return;
  }

  const cloudUser = verifyCloudToken(refreshToken);
  if (cloudUser) {
    const freshToken = signCloudToken(cloudUser);
    setAuthCookies(res, freshToken, freshToken);
    res.json({ authenticated: true, user: cloudUser });
    return;
  }

  try {
    const upstream = await javaClient.post(
      "/api/auth/refresh",
      { refreshToken },
      { headers: buildJavaAuthHeaders(req) }
    );
    if (upstream.status === 200 && upstream.data?.accessToken) {
      setAuthCookies(res, upstream.data.accessToken, upstream.data.refreshToken);
      res.json({
        authenticated: true,
        user: upstream.data.user,
      });
      return;
    }
    clearAuthCookies(res);
    res.status(upstream.status).json(upstream.data);
  } catch (err) {
    forwardError(res, err, "Token refresh failed.");
  }
});

authRouter.post("/logout", async (req, res) => {
  const refreshToken = req.cookies?.[config.refreshCookieName];
  if (!isCloudModeEnabled()) {
    try {
      await javaClient.post(
        "/api/auth/logout",
        { refreshToken: refreshToken || null },
        { headers: buildJavaAuthHeaders(req) }
      );
    } catch {
      // Always clear browser cookies even if upstream fails
    }
  }
  clearAuthCookies(res);
  res.json({ success: true, message: "Signed out successfully." });
});

authRouter.post("/forgot-password", authRateLimiter, validateBody(forgotPasswordSchema), async (req, res) => {
  if (isCloudModeEnabled()) {
    res.json({ success: true, message: "Demo cloud mode: sign in or register directly with any email." });
    return;
  }
  try {
    const upstream = await javaClient.post("/api/auth/forgot-password", req.body, {
      headers: buildJavaAuthHeaders(req),
    });
    res.status(upstream.status).json(upstream.data);
  } catch (err) {
    forwardError(res, err, "Password reset service is temporarily unavailable.");
  }
});

authRouter.post("/reset-password", authRateLimiter, validateBody(resetPasswordSchema), async (req, res) => {
  if (isCloudModeEnabled()) {
    res.json({ success: true, message: "Demo cloud mode: password reset completed." });
    return;
  }
  try {
    const upstream = await javaClient.post("/api/auth/reset-password", req.body, {
      headers: buildJavaAuthHeaders(req),
    });
    res.status(upstream.status).json(upstream.data);
  } catch (err) {
    forwardError(res, err, "Password reset service is temporarily unavailable.");
  }
});
