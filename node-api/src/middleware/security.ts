import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import rateLimit from "express-rate-limit";
import { config } from "../config/env.js";

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: "RATE_LIMITED",
    message: "Too many authentication requests. Please wait before retrying.",
  },
});

export const otpSendRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: "OTP_RATE_LIMITED",
    message: "Too many OTP email requests from this network. Please wait 15 minutes before trying again.",
  },
});

export const otpVerifyRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: "OTP_VERIFY_RATE_LIMITED",
    message: "Too many OTP verification attempts. Please wait before retrying.",
  },
});

export const inferenceRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 180,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: "INFERENCE_RATE_LIMITED",
    message: "Inference frame rate limit exceeded. Reduce sampling frequency.",
  },
});

export const generalRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 600,
  standardHeaders: true,
  legacyHeaders: false,
});

export function issueCsrfCookie(res: Response): string {
  const token = crypto.randomBytes(24).toString("hex");
  res.cookie(config.csrfCookieName, token, {
    httpOnly: false,
    sameSite: "lax",
    secure: config.isProd,
    path: "/",
  });
  return token;
}

export function setAuthCookies(res: Response, accessToken: string, refreshToken: string): void {
  res.cookie(config.accessCookieName, accessToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: config.isProd,
    maxAge: config.accessCookieMaxAgeMs,
    path: "/",
  });
  res.cookie(config.refreshCookieName, refreshToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: config.isProd,
    maxAge: config.refreshCookieMaxAgeMs,
    path: "/api/auth",
  });
  issueCsrfCookie(res);
}

export function clearAuthCookies(res: Response): void {
  res.clearCookie(config.accessCookieName, { path: "/" });
  res.clearCookie(config.refreshCookieName, { path: "/api/auth" });
}

const CSRF_EXEMPT_PATHS = new Set([
  "/api/auth/login",
  "/api/auth/register",
  "/api/auth/register/request-otp",
  "/api/auth/register/verify-otp",
  "/api/auth/refresh",
  "/api/auth/forgot-password",
  "/api/auth/reset-password",
]);

export function verifyCsrfProtection(req: Request, res: Response, next: NextFunction): void {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method) || CSRF_EXEMPT_PATHS.has(req.path)) {
    next();
    return;
  }
  const cookieToken = req.cookies?.[config.csrfCookieName];
  const headerToken = req.header("X-XSRF-TOKEN");

  if (!cookieToken || !headerToken || cookieToken.length !== headerToken.length) {
    res.status(403).json({
      error: "CSRF_VALIDATION_FAILED",
      message: "Missing or invalid CSRF token.",
    });
    return;
  }

  const valid = crypto.timingSafeEqual(
    Buffer.from(cookieToken, "utf8"),
    Buffer.from(headerToken, "utf8")
  );
  if (!valid) {
    res.status(403).json({
      error: "CSRF_VALIDATION_FAILED",
      message: "CSRF token mismatch.",
    });
    return;
  }
  next();
}

