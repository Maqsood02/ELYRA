import { Router } from "express";
import { z } from "zod";
import { config } from "../config/env.js";

export const metapersonRouter = Router();

type FetchLike = typeof fetch;
let fetchOverride: FetchLike | null = null;

export function setMetapersonFetchForTest(fn: FetchLike | null): void {
  fetchOverride = fn;
}

function getHttpFetch(): FetchLike {
  return fetchOverride ?? fetch;
}

const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
const ALLOWED_METAPERSON_GLB_SUFFIXES = [".avatarsdk.com", ".amazonaws.com"];

const createAvatarSchema = z.object({
  consentGranted: z.literal(true, {
    errorMap: () => ({ message: "Explicit user consent is required before MetaPerson processing." }),
  }),
  name: z.string().trim().min(1).max(80).default("ELYRA_ARKit_Avatar"),
  photoFrontal: z.string().min(64),
});

function parseBase64Photo(raw: string): { mime: string; buffer: Buffer } | null {
  const match = raw.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) return null;
  const mime = match[1].toLowerCase() === "image/jpg" ? "image/jpeg" : match[1].toLowerCase();
  const buffer = Buffer.from(match[2].replace(/\s+/g, ""), "base64");
  if (!buffer.length || buffer.length > MAX_PHOTO_BYTES) return null;
  return { mime, buffer };
}

export function isAllowedMetapersonGlbUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_METAPERSON_GLB_SUFFIXES.some((s) => host === s.slice(1) || host.endsWith(s));
  } catch {
    return false;
  }
}

async function fetchMetaPersonAccessToken(): Promise<string> {
  const httpFetch = getHttpFetch();
  const basic = Buffer.from(`${config.avatarSdkClientId}:${config.avatarSdkClientSecret}`).toString("base64");
  const body = new URLSearchParams({ grant_type: "client_credentials" });
  const res = await httpFetch(`${config.avatarSdkApiBaseUrl}/o/token/`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${basic}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
  });
  const json = (await res.json().catch(() => ({}))) as { access_token?: string; error_description?: string };
  if (!res.ok || !json.access_token) {
    throw new Error(json.error_description || `MetaPerson OAuth failed (HTTP ${res.status}).`);
  }
  return json.access_token;
}

metapersonRouter.get("/status", (_req, res) => {
  res.json({
    apiConfigured: Boolean(config.avatarSdkClientId && config.avatarSdkClientSecret),
    iframeUrl: config.metapersonIframeUrl,
    localPipelineReady: true,
  });
});

metapersonRouter.post("/avatars", async (req, res) => {
  const parsed = createAvatarSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({
      error: "CONSENT_OR_PHOTO_REQUIRED",
      message: parsed.error.issues[0]?.message || "Valid consent and frontal facial image are required.",
    });
    return;
  }

  const photo = parseBase64Photo(parsed.data.photoFrontal);
  if (!photo) {
    res.status(400).json({
      error: "INVALID_PHOTO_FORMAT",
      message: "Photo must be a valid JPEG, PNG, or WebP under 8 MB.",
    });
    return;
  }

  if (!config.avatarSdkClientId || !config.avatarSdkClientSecret) {
    res.status(503).json({
      error: "METAPERSON_CREDENTIALS_NOT_CONFIGURED",
      message:
        "Set AVATAR_SDK_CLIENT_ID and AVATAR_SDK_CLIENT_SECRET on the server to use MetaPerson Cloud Reconstruction, or use local 3-view ARKit 3D head reconstruction.",
    });
    return;
  }

  try {
    const token = await fetchMetaPersonAccessToken();
    const form = new FormData();
    form.append("pipeline", "body_0.3");
    form.append("pipeline_subtype", "metaperson_2.0");
    form.append("name", parsed.data.name);
    form.append(
      "parameters",
      JSON.stringify({
        blendshapes: ["mobile_51"],
        export: { format: "glb", lod: 0 },
      })
    );
    form.append(
      "photo",
      new Blob([new Uint8Array(photo.buffer)], { type: photo.mime }),
      `frontal.${photo.mime.split("/")[1] || "jpg"}`
    );

    const httpFetch = getHttpFetch();
    const createRes = await httpFetch(`${config.avatarSdkApiBaseUrl}/avatars/`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: form,
    });
    const created = (await createRes.json().catch(() => ({}))) as {
      code?: string;
      status?: string;
      url?: string;
      message?: string;
    };

    if (!createRes.ok || !created.code) {
      res.status(502).json({
        error: "METAPERSON_CREATE_FAILED",
        message: created.message || `MetaPerson avatar creation failed (HTTP ${createRes.status}).`,
      });
      return;
    }

    res.status(201).json({
      avatarCode: created.code,
      status: created.status || "Queued",
      avatarUrl: created.url ?? null,
    });
  } catch (err) {
    res.status(502).json({
      error: "METAPERSON_API_ERROR",
      message: err instanceof Error ? err.message : "MetaPerson Cloud API error.",
    });
  }
});

metapersonRouter.get("/avatars/:code/status", async (req, res) => {
  const code = (req.params.code || "").trim();
  if (!/^[A-Za-z0-9_-]{4,80}$/.test(code)) {
    res.status(400).json({ error: "INVALID_AVATAR_CODE", message: "Invalid avatar code." });
    return;
  }
  if (!config.avatarSdkClientId || !config.avatarSdkClientSecret) {
    res.status(503).json({ error: "METAPERSON_CREDENTIALS_NOT_CONFIGURED", message: "MetaPerson credentials missing." });
    return;
  }
  try {
    const token = await fetchMetaPersonAccessToken();
    const httpFetch = getHttpFetch();
    const up = await httpFetch(`${config.avatarSdkApiBaseUrl}/avatars/${encodeURIComponent(code)}/`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = (await up.json().catch(() => ({}))) as {
      code?: string;
      status?: string;
      progress?: number;
      mesh?: string;
    };
    if (!up.ok) {
      res.status(up.status).json({ error: "METAPERSON_STATUS_ERROR", message: "Could not read MetaPerson avatar status." });
      return;
    }
    res.json({
      avatarCode: data.code || code,
      status: data.status || "Computing",
      progress: data.progress ?? 0,
      modelReady: data.status === "Completed",
    });
  } catch (err) {
    res.status(502).json({
      error: "METAPERSON_STATUS_FAILED",
      message: err instanceof Error ? err.message : "Failed to poll MetaPerson status.",
    });
  }
});

metapersonRouter.get("/avatars/:code/model", async (req, res) => {
  const code = (req.params.code || "").trim();
  if (!/^[A-Za-z0-9_-]{4,80}$/.test(code)) {
    res.status(400).json({ error: "INVALID_AVATAR_CODE", message: "Invalid avatar code." });
    return;
  }
  if (!config.avatarSdkClientId || !config.avatarSdkClientSecret) {
    res.status(503).json({ error: "METAPERSON_CREDENTIALS_NOT_CONFIGURED", message: "MetaPerson credentials missing." });
    return;
  }
  try {
    const token = await fetchMetaPersonAccessToken();
    const httpFetch = getHttpFetch();
    const up = await httpFetch(`${config.avatarSdkApiBaseUrl}/avatars/${encodeURIComponent(code)}/model`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!up.ok) {
      res.status(up.status).json({ error: "METAPERSON_MODEL_ERROR", message: `Model fetch returned HTTP ${up.status}.` });
      return;
    }
    const buf = await up.arrayBuffer();
    res.setHeader("Content-Type", "model/gltf-binary");
    res.setHeader("Content-Disposition", `inline; filename="metaperson-${code}.glb"`);
    res.send(Buffer.from(buf));
  } catch (err) {
    res.status(502).json({
      error: "METAPERSON_MODEL_FAILED",
      message: err instanceof Error ? err.message : "Failed to download MetaPerson GLB.",
    });
  }
});

metapersonRouter.get("/proxy-glb", async (req, res) => {
  const targetUrl = typeof req.query.url === "string" ? req.query.url.trim() : "";
  if (!isAllowedMetapersonGlbUrl(targetUrl)) {
    res.status(400).json({
      error: "INVALID_METAPERSON_GLB_URL",
      message: "Only HTTPS avatarsdk.com / CDN model URLs can be proxied.",
    });
    return;
  }
  try {
    const httpFetch = getHttpFetch();
    const up = await httpFetch(targetUrl);
    if (!up.ok) {
      res.status(up.status).json({ error: "GLB_FETCH_FAILED", message: `HTTP ${up.status}` });
      return;
    }
    const arr = await up.arrayBuffer();
    res.setHeader("Content-Type", "model/gltf-binary");
    res.send(Buffer.from(arr));
  } catch (err) {
    res.status(502).json({
      error: "GLB_PROXY_FAILED",
      message: err instanceof Error ? err.message : "Proxy fetch failed.",
    });
  }
});
