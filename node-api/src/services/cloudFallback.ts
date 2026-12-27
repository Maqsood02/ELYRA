import crypto from "node:crypto";
import { config } from "../config/env.js";

export interface CloudUser {
  id: string;
  name: string;
  email: string;
  role: string;
  createdAt: string;
  cameraPreferences: string;
  privacyPreferences: string;
  notificationPreferences: string;
  theme: string;
}

const CLOUD_TOKEN_PREFIX = "vcloud.";
const SIGNING_SECRET =
  process.env.ELYRA_CLOUD_SESSION_SECRET ||
  process.env.ELYRA_AI_INTERNAL_SERVICE_TOKEN ||
  "elyra-vercel-cloud-signing-secret";

export function isCloudModeEnabled(): boolean {
  return Boolean(process.env.VERCEL && !process.env.JAVA_BACKEND_URL);
}

export function buildCloudUser(name: string, email: string): CloudUser {
  const cleanEmail = email.trim().toLowerCase();
  const id = crypto.createHash("sha256").update(cleanEmail).digest("hex").slice(0, 24);
  const isAdmin = config.adminEmails.includes(cleanEmail);
  return {
    id,
    name: name.trim() || cleanEmail.split("@")[0] || "Researcher",
    email: cleanEmail,
    role: isAdmin ? "ROLE_ADMIN" : "ROLE_USER",
    createdAt: new Date().toISOString(),
    cameraPreferences: "{}",
    privacyPreferences: "{}",
    notificationPreferences: "{}",
    theme: "liquid-glass-emerald",
  };
}

export function signCloudToken(user: CloudUser): string {
  const payload = Buffer.from(
    JSON.stringify({
      user,
      exp: Date.now() + config.refreshCookieMaxAgeMs,
    }),
    "utf8"
  ).toString("base64url");
  const sig = crypto.createHmac("sha256", SIGNING_SECRET).update(payload).digest("base64url");
  return `${CLOUD_TOKEN_PREFIX}${payload}.${sig}`;
}

export function verifyCloudToken(token: string | undefined): CloudUser | null {
  if (!token || !token.startsWith(CLOUD_TOKEN_PREFIX)) return null;
  const raw = token.slice(CLOUD_TOKEN_PREFIX.length);
  const dotIdx = raw.indexOf(".");
  if (dotIdx <= 0) return null;
  const payload = raw.slice(0, dotIdx);
  const sig = raw.slice(dotIdx + 1);
  const expectedSig = crypto
    .createHmac("sha256", SIGNING_SECRET)
    .update(payload)
    .digest("base64url");

  if (sig.length !== expectedSig.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig, "utf8"), Buffer.from(expectedSig, "utf8"))) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      user: CloudUser;
      exp: number;
    };
    if (!parsed?.user || typeof parsed.exp !== "number" || Date.now() > parsed.exp) {
      return null;
    }
    return parsed.user;
  } catch {
    return null;
  }
}

export function getCloudDemoAnalytics() {
  const now = new Date().toISOString();
  return {
    overview: {
      totalSessions: 3,
      totalFramesAnalyzed: 820,
      totalDurationSeconds: 420,
      dominantExpression: "happy",
      averageConfidence: 0.89,
      latestSession: {
        id: "cloud-sess-001",
        title: "Live Webcam Expression Session",
        sessionStart: now,
        sessionEnd: now,
        durationSeconds: 120,
        modelVersion: "1.0.0-fer2013",
        dominantExpression: "happy",
        averageConfidence: 0.91,
        totalFrames: 240,
        createdAt: now,
      },
    },
    distribution: {
      totalOccurrences: 820,
      items: [
        { expressionClass: "happy", occurrenceCount: 280, percentage: 34.1, averageConfidence: 0.91 },
        { expressionClass: "neutral", occurrenceCount: 196, percentage: 23.9, averageConfidence: 0.88 },
        { expressionClass: "surprise", occurrenceCount: 124, percentage: 15.1, averageConfidence: 0.89 },
        { expressionClass: "sad", occurrenceCount: 82, percentage: 10.0, averageConfidence: 0.84 },
        { expressionClass: "angry", occurrenceCount: 64, percentage: 7.8, averageConfidence: 0.85 },
        { expressionClass: "fear", occurrenceCount: 44, percentage: 5.4, averageConfidence: 0.82 },
        { expressionClass: "disgust", occurrenceCount: 30, percentage: 3.7, averageConfidence: 0.81 },
      ],
    },
    trends: {
      recentSessions: [],
      points: [
        { date: "Day 1", frameCount: 210, averageConfidence: 0.84, dominantExpression: "happy", angry: 15, disgust: 5, fear: 10, happy: 80, neutral: 50, sad: 20, surprise: 30 },
        { date: "Day 2", frameCount: 290, averageConfidence: 0.88, dominantExpression: "happy", angry: 18, disgust: 8, fear: 12, happy: 112, neutral: 75, sad: 25, surprise: 40 },
        { date: "Today", frameCount: 320, averageConfidence: 0.91, dominantExpression: "happy", angry: 16, disgust: 7, fear: 11, happy: 138, neutral: 78, sad: 22, surprise: 48 },
      ],
    },
  };
}
