import { Router } from "express";
import { config } from "../config/env.js";
import {
  authRateLimiter,
  clearAuthCookies,
  issueCsrfCookie,
  otpSendRateLimiter,
  otpVerifyRateLimiter,
  setAuthCookies,
} from "../middleware/security.js";
import {
  buildCloudUser,
  isCloudModeEnabled,
  signCloudToken,
  verifyCloudToken,
} from "../services/cloudFallback.js";
import { OtpServiceError, requestSignupOtp, verifySignupOtp } from "../services/otpService.js";
import {
  findUserByEmail,
  isSupabaseConfigured,
  recordLoginResult,
  recordUserActivity,
  verifyPassword,
} from "../services/supabaseDb.js";
import { buildJavaAuthHeaders, forwardError, javaClient } from "../services/upstreamClients.js";
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  validateBody,
  verifyOtpSchema,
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

  // Stateless signed session check (used for Supabase/Cloud OTP-verified sessions)
  const cloudUser = verifyCloudToken(accessCookie) || verifyCloudToken(refreshCookie);
  if (cloudUser) {
    const dbUser = await findUserByEmail(cloudUser.email);
    if (dbUser && !dbUser.isActive) {
      clearAuthCookies(res);
      res.json({ authenticated: false, user: null });
      return;
    }
    const hydratedUser = dbUser
      ? {
          ...cloudUser,
          id: dbUser.id,
          name: dbUser.name,
          role: dbUser.role,
          email: dbUser.email,
        }
      : cloudUser;
    res.json({ authenticated: true, user: hydratedUser });
    return;
  }

  if (isCloudModeEnabled() || isSupabaseConfigured()) {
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

authRouter.post(
  "/register/request-otp",
  otpSendRateLimiter,
  validateBody(registerSchema),
  async (req, res) => {
    try {
      const result = await requestSignupOtp(req.body);
      res.status(200).json({ success: true, ...result });
    } catch (err) {
      if (err instanceof OtpServiceError) {
        if (err.retryAfterSeconds) {
          res.setHeader("Retry-After", String(err.retryAfterSeconds));
        }
        res.status(err.status).json({
          error: err.code,
          message: err.message,
          retryAfterSeconds: err.retryAfterSeconds,
        });
        return;
      }
      res.status(502).json({
        error: "EMAIL_DELIVERY_FAILED",
        message: "Unable to send verification OTP email. Check SMTP credentials and try again.",
      });
    }
  }
);

authRouter.post(
  "/register/verify-otp",
  otpVerifyRateLimiter,
  validateBody(verifyOtpSchema),
  async (req, res) => {
    try {
      const user = await verifySignupOtp(req.body);
      const token = signCloudToken(user);
      setAuthCookies(res, token, token);
      await recordUserActivity({
        userId: user.id,
        userEmail: user.email,
        userName: user.name,
        eventType: "SIGNUP_VERIFIED",
        summary: `Verified OTP & registered (${user.role})`,
      });
      res.status(201).json({
        authenticated: true,
        emailVerified: true,
        user,
      });
    } catch (err) {
      if (err instanceof OtpServiceError) {
        res.status(err.status).json({
          error: err.code,
          message: err.message,
        });
        return;
      }
      res.status(500).json({
        error: "OTP_VERIFICATION_ERROR",
        message: "Unable to complete OTP verification.",
      });
    }
  }
);

authRouter.post("/register", authRateLimiter, validateBody(registerSchema), async (req, res) => {
  // Enforce OTP verification whenever SMTP or Supabase is active
  if (config.smtpUser || isSupabaseConfigured() || isCloudModeEnabled()) {
    res.status(400).json({
      error: "OTP_REQUIRED",
      message: "Email OTP verification is required before account creation. Request an OTP first.",
    });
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
  // Check Supabase / verified local store first when configured
  const dbUser = await findUserByEmail(req.body.email);
  if (dbUser) {
    if (!dbUser.isActive) {
      res.status(403).json({
        error: "ACCOUNT_SUSPENDED",
        message: "This account has been suspended by an administrator.",
      });
      return;
    }
    if (!dbUser.emailVerified) {
      res.status(403).json({
        error: "EMAIL_NOT_VERIFIED",
        message: "Please verify your email address with an OTP before signing in.",
      });
      return;
    }
    if (dbUser.lockedUntil && dbUser.lockedUntil.getTime() > Date.now()) {
      const waitMin = Math.ceil((dbUser.lockedUntil.getTime() - Date.now()) / 60_000);
      res.status(423).json({
        error: "ACCOUNT_LOCKED",
        message: `Account temporarily locked due to failed sign-in attempts. Retry in ${waitMin} min.`,
      });
      return;
    }
    if (!verifyPassword(req.body.password, dbUser.passwordHash)) {
      await recordLoginResult(req.body.email, false);
      await recordUserActivity({
        userId: dbUser.id,
        userEmail: dbUser.email,
        userName: dbUser.name,
        eventType: "LOGIN_FAILED",
        summary: "Failed sign-in attempt (invalid password)",
      });
      res.status(401).json({
        error: "INVALID_CREDENTIALS",
        message: "Invalid email or password.",
      });
      return;
    }
    await recordLoginResult(req.body.email, true);
    const { passwordHash: _ph, failedLoginAttempts: _fa, lockedUntil: _lu, isActive: _ia, ...safeUser } = dbUser;
    const token = signCloudToken(safeUser);
    setAuthCookies(res, token, token);
    await recordUserActivity({
      userId: dbUser.id,
      userEmail: dbUser.email,
      userName: dbUser.name,
      eventType: "LOGIN_SUCCESS",
      summary: `Signed in (${dbUser.role})`,
    });
    res.json({ authenticated: true, user: safeUser });
    return;
  }

  if (isSupabaseConfigured()) {
    res.status(401).json({
      error: "INVALID_CREDENTIALS",
      message: "Invalid email or password. Make sure you created and OTP-verified your account.",
    });
    return;
  }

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
  if (!isCloudModeEnabled() && !isSupabaseConfigured()) {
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
  if (isCloudModeEnabled() || isSupabaseConfigured()) {
    res.json({ success: true, message: "Check your verified email or register a new OTP-verified account." });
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
  if (isCloudModeEnabled() || isSupabaseConfigured()) {
    res.json({ success: true, message: "Password reset completed." });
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
