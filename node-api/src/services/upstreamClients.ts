import axios, { AxiosError } from "axios";
import type { Request, Response } from "express";
import { config } from "../config/env.js";

export const javaClient = axios.create({
  baseURL: config.javaBackendUrl,
  timeout: 15000,
  validateStatus: () => true,
});

export const aiClient = axios.create({
  baseURL: config.aiServiceUrl,
  timeout: 15000,
  validateStatus: () => true,
});

export function buildJavaAuthHeaders(req: Request): Record<string, string> {
  const headers: Record<string, string> = {};
  const accessCookie = req.cookies?.[config.accessCookieName];
  if (accessCookie) {
    headers["Authorization"] = `Bearer ${accessCookie}`;
  } else if (req.headers.authorization) {
    headers["Authorization"] = req.headers.authorization;
  }
  if (req.headers["user-agent"]) {
    headers["User-Agent"] = String(req.headers["user-agent"]);
  }
  if (req.ip) {
    headers["X-Forwarded-For"] = req.ip;
  }
  return headers;
}

export function forwardError(res: Response, err: unknown, fallbackMessage: string): void {
  if (err instanceof AxiosError) {
    if (err.response) {
      res.status(err.response.status).json(err.response.data);
      return;
    }
    res.status(503).json({
      error: "UPSTREAM_UNAVAILABLE",
      message: fallbackMessage,
    });
    return;
  }
  res.status(500).json({
    error: "GATEWAY_ERROR",
    message: fallbackMessage,
  });
}

