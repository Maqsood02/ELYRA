import { Router } from "express";
import { z } from "zod";
import { config } from "../config/env.js";

export const avaturnRouter = Router();

type FetchLike = typeof fetch;
let fetchOverride: FetchLike | null = null;

export function setAvaturnFetchForTest(fn: FetchLike | null): void {
  fetchOverride = fn;
}

function getHttpFetch(): FetchLike {
  return fetchOverride ?? fetch;
}

const MAX_SELFIE_BYTES = 8 * 1024 * 1024;
const ALLOWED_PROXY_HOST_SUFFIXES = [".avaturn.me", ".avaturn.dev", ".amazonaws.com"];

const sessionRequestSchema = z.object({
  userId: z.string().trim().min(1).max(120).optional(),
  avatarId: z.string().trim().min(1).max(120).optional(),
  sessionType: z.enum(["create", "create_or_edit_existing", "edit_existing"]).default("create_or_edit_existing"),
});

const selfieUploadSchema = z.object({
  consentGranted: z.literal(true, {
    errorMap: () => ({ message: "Explicit user consent is required before processing facial images." }),
  }),
  bodyType: z.enum(["male", "female"]).default("male"),
  telephoto: z.boolean().default(false),
  userId: z.string().trim().min(1).max(120).optional(),
  imageFrontal: z.string().min(64),
  imageSide1: z.string().min(64).optional(),
  imageSide2: z.string().min(64).optional(),
});

function parseBase64ImageDataUrl(raw: string): { mime: string; buffer: Buffer } | null {
  const match = raw.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) return null;
  const mime = match[1].toLowerCase() === "image/jpg" ? "image/jpeg" : match[1].toLowerCase();
  const buf = Buffer.from(match[2].replace(/\s+/g, ""), "base64");
  if (!buf.length || buf.length > MAX_SELFIE_BYTES) return null;
  return { mime, buffer: buf };
}

function resolveFallbackSdkUrl(): string {
  if (config.avaturnSubdomain) {
    return config.avaturnSubdomain.startsWith("http")
      ? config.avaturnSubdomain.replace(/\/+$/, "")
      : `https://${config.avaturnSubdomain}.avaturn.dev`;
  }
  return config.avaturnDemoUrl;
}

async function avaturnApiPost<T>(endpointPath: string, body: Record<string, unknown>): Promise<T> {
  const httpFetch = getHttpFetch();
  const res = await httpFetch(`${config.avaturnApiBaseUrl}${endpointPath}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.avaturnApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let parsed: Record<string, unknown> = {};
  try {
    parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    parsed = { message: text };
  }
  if (!res.ok) {
    const errMsg =
      (typeof parsed.message === "string" && parsed.message) ||
      (typeof parsed.detail === "string" && parsed.detail) ||
      `Avaturn API responded with HTTP ${res.status}`;
    const err = new Error(errMsg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return parsed as T;
}

export function isAllowedGlbProxyUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_PROXY_HOST_SUFFIXES.some((suffix) => host === suffix.slice(1) || host.endsWith(suffix));
  } catch {
    return false;
  }
}

avaturnRouter.get("/status", (_req, res) => {
  res.json({
    apiConfigured: Boolean(config.avaturnApiKey),
    subdomainConfigured: Boolean(config.avaturnSubdomain),
    fallbackSdkUrl: resolveFallbackSdkUrl(),
  });
});

avaturnRouter.post("/session", async (req, res) => {
  const parsed = sessionRequestSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({
      error: "VALIDATION_ERROR",
      message: parsed.error.issues[0]?.message || "Invalid session request payload.",
    });
    return;
  }

  if (!config.avaturnApiKey) {
    res.json({
      mode: config.avaturnSubdomain ? "subdomain" : "demo",
      apiConfigured: false,
      sessionUrl: resolveFallbackSdkUrl(),
      userId: parsed.data.userId ?? null,
    });
    return;
  }

  try {
    let userId = parsed.data.userId;
    if (!userId) {
      const userRes = await avaturnApiPost<{ id: string }>("/api/v1/users/new", {});
      userId = userRes.id;
    }

    const sessionConfig: Record<string, unknown> = {
      type: parsed.data.avatarId ? "edit_existing" : parsed.data.sessionType,
    };
    if (parsed.data.avatarId) {
      sessionConfig.avatar_id = parsed.data.avatarId;
    }

    const sessionRes = await avaturnApiPost<{ url: string; id?: string }>("/api/v1/sessions/new", {
      user_id: userId,
      config: sessionConfig,
    });

    res.json({
      mode: "api",
      apiConfigured: true,
      sessionUrl: sessionRes.url,
      sessionId: sessionRes.id ?? null,
      userId,
    });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status && e.status >= 400 && e.status < 600 ? e.status : 502).json({
      error: "AVATURN_SESSION_FAILED",
      message: e.message || "Failed to create Avaturn session.",
    });
  }
});

avaturnRouter.post("/avatars/selfie", async (req, res) => {
  const parsed = selfieUploadSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({
      error: "CONSENT_OR_INPUT_REQUIRED",
      message: parsed.error.issues[0]?.message || "Valid facial capture and user consent are required.",
    });
    return;
  }

  const frontal = parseBase64ImageDataUrl(parsed.data.imageFrontal);
  if (!frontal) {
    res.status(400).json({
      error: "INVALID_SELFIE_IMAGE",
      message: "Front-facing facial image must be a valid JPEG, PNG, or WebP under 8 MB.",
    });
    return;
  }

  const side1 = parsed.data.imageSide1 ? parseBase64ImageDataUrl(parsed.data.imageSide1) : null;
  const side2 = parsed.data.imageSide2 ? parseBase64ImageDataUrl(parsed.data.imageSide2) : null;

  if (!config.avaturnApiKey) {
    res.status(503).json({
      error: "AVATURN_API_KEY_NOT_CONFIGURED",
      message:
        "Server-side selfie upload requires AVATURN_API_KEY. Set AVATURN_API_KEY in server environment variables or launch the interactive Avaturn Web SDK Creator to capture your selfie.",
      fallbackSdkUrl: resolveFallbackSdkUrl(),
    });
    return;
  }

  try {
    let userId = parsed.data.userId;
    if (!userId) {
      const userRes = await avaturnApiPost<{ id: string }>("/api/v1/users/new", {});
      userId = userRes.id;
    }

    const avatarRes = await avaturnApiPost<{ avatar_id: string; upload_url: string }>(
      "/api/v1/avatars/new",
      { user_id: userId }
    );

    const form = new FormData();
    form.append("body-type", parsed.data.bodyType);
    form.append("telephoto", String(parsed.data.telephoto));

    const extFrontal = frontal.mime.split("/")[1] || "jpg";
    form.append(
      "image-frontal",
      new Blob([new Uint8Array(frontal.buffer)], { type: frontal.mime }),
      `frontal.${extFrontal}`
    );

    if (side1) {
      form.append(
        "image-side-1",
        new Blob([new Uint8Array(side1.buffer)], { type: side1.mime }),
        `side1.${side1.mime.split("/")[1] || "jpg"}`
      );
    }
    if (side2) {
      form.append(
        "image-side-2",
        new Blob([new Uint8Array(side2.buffer)], { type: side2.mime }),
        `side2.${side2.mime.split("/")[1] || "jpg"}`
      );
    }

    const httpFetch = getHttpFetch();
    const uploadRes = await httpFetch(avatarRes.upload_url, {
      method: "POST",
      body: form,
    });
    if (!uploadRes.ok) {
      const errText = await uploadRes.text();
      res.status(502).json({
        error: "AVATURN_UPLOAD_FAILED",
        message: errText || `Selfie upload to Avaturn failed (HTTP ${uploadRes.status}).`,
      });
      return;
    }

    const sessionRes = await avaturnApiPost<{ url: string; id?: string }>("/api/v1/sessions/new", {
      user_id: userId,
      config: {
        type: "edit_existing",
        avatar_id: avatarRes.avatar_id,
      },
    });

    res.status(201).json({
      avatarId: avatarRes.avatar_id,
      userId,
      sessionId: sessionRes.id ?? null,
      sessionUrl: sessionRes.url,
    });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status && e.status >= 400 && e.status < 600 ? e.status : 502).json({
      error: "AVATURN_RECONSTRUCTION_FAILED",
      message: e.message || "Avaturn failed to initialize avatar reconstruction from selfie.",
    });
  }
});

avaturnRouter.get("/proxy-glb", async (req, res) => {
  const targetUrl = typeof req.query.url === "string" ? req.query.url.trim() : "";
  if (!isAllowedGlbProxyUrl(targetUrl)) {
    res.status(400).json({
      error: "INVALID_AVATURN_GLB_URL",
      message: "Only HTTPS Avaturn CDN model URLs can be proxied.",
    });
    return;
  }

  try {
    const httpFetch = getHttpFetch();
    const upstream = await httpFetch(targetUrl);
    if (!upstream.ok) {
      res.status(upstream.status).json({
        error: "GLB_FETCH_FAILED",
        message: `Failed to fetch exported Avaturn model (HTTP ${upstream.status}).`,
      });
      return;
    }
    const arr = await upstream.arrayBuffer();
    res.setHeader("Content-Type", "model/gltf-binary");
    res.setHeader("Content-Disposition", 'inline; filename="avaturn-avatar.glb"');
    res.send(Buffer.from(arr));
  } catch (err) {
    const e = err as Error;
    res.status(502).json({
      error: "GLB_PROXY_ERROR",
      message: e.message || "Could not retrieve exported Avaturn GLB binary.",
    });
  }
});
