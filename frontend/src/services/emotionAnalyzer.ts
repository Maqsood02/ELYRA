import { FaceLandmarker, FilesetResolver } from "@mediapipe/tasks-vision";
import type { EmotionClass } from "../types/elyra";
import type { AvatarGender } from "../components/Avatar3D";
import type { LiveFaceReaction } from "../hooks/useFaceTracking";
import {
  classifyGenderOnFaceBox,
  extractUserAppearance,
  type UserAppearanceProfile,
} from "./faceScanner";

let imageLandmarkerPromise: Promise<FaceLandmarker> | null = null;

async function getImageLandmarker(): Promise<FaceLandmarker> {
  if (!imageLandmarkerPromise) {
    imageLandmarkerPromise = (async () => {
      const vision = await FilesetResolver.forVisionTasks("/mediapipe/wasm");
      return FaceLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: "/mediapipe/face_landmarker.task",
          delegate: "CPU",
        },
        runningMode: "IMAGE",
        numFaces: 4,
        outputFaceBlendshapes: true,
        minFaceDetectionConfidence: 0.35,
        minFacePresenceConfidence: 0.35,
      });
    })().catch((err) => {
      imageLandmarkerPromise = null;
      throw err;
    });
  }
  return imageLandmarkerPromise;
}

/**
 * Calibrated 7-class facial expression classifier driven by MediaPipe's 52 ARKit blendshapes.
 * Accepts an optional per-user resting baseline (captured while looking neutral during scan)
 * so resting brow/eye anatomy never triggers false "Angry", while smiles, frowns, brow furrows,
 * wide eyes, jaw drops, and nose sneers classify all 7 emotions accurately.
 */
export function classifyBlendshapesToEmotion(
  bs: Record<string, number>,
  baseline?: Record<string, number>
): {
  predictedExpression: EmotionClass;
  confidence: number;
  probabilities: Record<EmotionClass, number>;
} {
  const b = (k: string, floor = 0) => {
    const raw = bs[k] || 0;
    const base = baseline ? (baseline[k] || 0) * 0.85 : floor;
    return Math.max(0, raw - base);
  };

  const smile = (b("mouthSmileLeft") + b("mouthSmileRight")) * 0.5;
  const cheekSquint = (b("cheekSquintLeft") + b("cheekSquintRight")) * 0.5;
  const frown = (b("mouthFrownLeft") + b("mouthFrownRight")) * 0.5;
  // Natural relaxed eyebrows often emit 0.12-0.25 browDown when uncalibrated; use higher resting floor
  const browDown = (b("browDownLeft", 0.18) + b("browDownRight", 0.18)) * 0.5;
  const browInnerUp = b("browInnerUp", 0.06);
  const browOuterUp = (b("browOuterUpLeft", 0.06) + b("browOuterUpRight", 0.06)) * 0.5;
  const eyeWide = (b("eyeWideLeft", 0.06) + b("eyeWideRight", 0.06)) * 0.5;
  const eyeSquint = (b("eyeSquintLeft", 0.12) + b("eyeSquintRight", 0.12)) * 0.5;
  const jawOpen = b("jawOpen", 0.04);
  const sneer = (b("noseSneerLeft", 0.05) + b("noseSneerRight", 0.05)) * 0.5;
  const upperLip = (b("mouthUpperUpLeft", 0.05) + b("mouthUpperUpRight", 0.05)) * 0.5;
  const mouthPress = (b("mouthPressLeft", 0.08) + b("mouthPressRight", 0.08)) * 0.5;
  const mouthStretch = (b("mouthStretchLeft", 0.06) + b("mouthStretchRight", 0.06)) * 0.5;
  const mouthShrugLower = b("mouthShrugLower", 0.06);

  // Thresholded active cues across all 7 emotions
  const smileCue =
    Math.max(0, smile - 0.1) * 2.7 +
    Math.max(0, cheekSquint - 0.08) * 1.15;

  const angryCue =
    Math.max(0, browDown - 0.14) * 2.35 +
    Math.max(0, mouthPress - 0.12) * 1.1 +
    (browDown > 0.16 && (eyeSquint > 0.14 || mouthPress > 0.12 || sneer > 0.1) ? 0.35 : 0);

  const sadCue =
    Math.max(0, frown - 0.1) * 2.5 +
    Math.max(0, mouthShrugLower - 0.14) * 0.9 +
    (smile < 0.14 && browDown < 0.22 ? Math.max(0, browInnerUp - 0.1) * 1.75 : 0);

  const surpriseCue =
    Math.max(0, jawOpen - 0.12) * 2.1 +
    Math.max(0, browOuterUp - 0.1) * 1.75 +
    Math.max(0, eyeWide - 0.12) * 1.1;

  const fearCue =
    Math.max(0, eyeWide - 0.12) * 2.1 +
    Math.max(0, browInnerUp - 0.1) * 1.45 +
    Math.max(0, mouthStretch - 0.1) * 1.55 +
    (jawOpen > 0.1 && jawOpen < 0.55 && browDown < 0.16 ? 0.25 : 0);

  const disgustCue =
    Math.max(0, sneer - 0.1) * 2.7 +
    Math.max(0, upperLip - 0.12) * 1.45 +
    (sneer > 0.1 && (browDown > 0.08 || cheekSquint > 0.1) ? 0.3 : 0);

  const activePeak = Math.max(smileCue, angryCue, sadCue, surpriseCue, fearCue, disgustCue);
  const neutralCue = Math.max(0.05, 0.82 - activePeak * 1.35);

  const rawScores: Record<EmotionClass, number> = {
    angry: 0.02 + angryCue,
    disgust: 0.015 + disgustCue,
    fear: 0.02 + fearCue,
    happy: 0.025 + smileCue,
    neutral: neutralCue,
    sad: 0.025 + sadCue,
    surprise: 0.02 + surpriseCue,
  };

  const total = Object.values(rawScores).reduce((a, b) => a + b, 0);
  const probabilities = {} as Record<EmotionClass, number>;
  let topEmotion: EmotionClass = "neutral";
  let topProb = 0;

  for (const [k, v] of Object.entries(rawScores) as Array<[EmotionClass, number]>) {
    const p = Math.round((v / total) * 1000) / 1000;
    probabilities[k] = p;
    if (p > topProb) {
      topProb = p;
      topEmotion = k;
    }
  }

  return {
    predictedExpression: topEmotion,
    confidence: topProb,
    probabilities,
  };
}

export interface UploadedImageAnalysisResult {
  faceDetected: boolean;
  facesCount: number;
  box: { x: number; y: number; width: number; height: number } | null;
  croppedFaceDataUrl: string | null;
  emotion: EmotionClass;
  confidence: number;
  probabilities: Record<EmotionClass, number>;
  gender: AvatarGender;
  appearance?: UserAppearanceProfile;
  liveReaction?: LiveFaceReaction;
  latencyMs: number;
}

/**
 * Runs real client-side MediaPipe FaceLandmarker + Appearance/Gender scanner
 * directly on an uploaded image to detect accurate face bounding box, landmarks,
 * facial expressions (all 7 emotions), and 3D avatar matching properties.
 */
export async function analyzeUploadedImage(
  img: HTMLImageElement
): Promise<UploadedImageAnalysisResult> {
  const t0 = performance.now();
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;

  // Draw onto normalized canvas (max 720px) so MediaPipe/face-api behave fast & reliably
  const workCanvas = document.createElement("canvas");
  const scale = Math.min(1, 720 / Math.max(1, srcW, srcH));
  workCanvas.width = Math.max(64, Math.round(srcW * scale));
  workCanvas.height = Math.max(64, Math.round(srcH * scale));
  const ctx = workCanvas.getContext("2d", { willReadFrequently: true });
  if (ctx) {
    ctx.drawImage(img, 0, 0, workCanvas.width, workCanvas.height);
  }

  let landmarks: Array<{ x: number; y: number; z?: number }> = [];
  let bsMap: Record<string, number> = {};
  let box: { x: number; y: number; width: number; height: number } | null = null;
  let facesCount = 0;

  try {
    const landmarker = await getImageLandmarker();
    const res = landmarker.detect(workCanvas);
    facesCount = res.faceLandmarks?.length || 0;

    if (facesCount > 0) {
      // Pick largest face if multiple
      let bestIdx = 0;
      let bestArea = -1;
      for (let i = 0; i < facesCount; i++) {
        const lms = res.faceLandmarks[i];
        let minX = 1,
          minY = 1,
          maxX = 0,
          maxY = 0;
        for (const p of lms) {
          if (p.x < minX) minX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.x > maxX) maxX = p.x;
          if (p.y > maxY) maxY = p.y;
        }
        const area = (maxX - minX) * (maxY - minY);
        if (area > bestArea) {
          bestArea = area;
          bestIdx = i;
        }
      }

      landmarks = res.faceLandmarks[bestIdx];
      let minX = 1,
        minY = 1,
        maxX = 0,
        maxY = 0;
      for (const p of landmarks) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
      const bw = Math.max(0.05, maxX - minX);
      const bh = Math.max(0.05, maxY - minY);
      box = {
        x: Math.max(0, minX - bw * 0.08),
        y: Math.max(0, minY - bh * 0.14),
        width: Math.min(1 - Math.max(0, minX - bw * 0.08), bw * 1.16),
        height: Math.min(1 - Math.max(0, minY - bh * 0.14), bh * 1.24),
      };

      const cats = res.faceBlendshapes?.[bestIdx]?.categories;
      if (cats) {
        for (const c of cats) {
          bsMap[c.categoryName] = c.score;
        }
      }
    }
  } catch {
    imageLandmarkerPromise = null;
    // Fall back to face-api detection below if MediaPipe fails in unusual image
  }

  // Fallback detector via face-api if MediaPipe missed the face
  let genderHit: {
    gender: AvatarGender;
    probability: number;
    box: { x: number; y: number; width: number; height: number };
  } | null = null;
  try {
    genderHit = await classifyGenderOnFaceBox(workCanvas, box ?? undefined);
    if (!box && genderHit) {
      box = genderHit.box;
      facesCount = Math.max(1, facesCount);
    }
  } catch {
    // Non-fatal
  }

  let croppedFaceDataUrl: string | null = null;
  if (box && ctx) {
    const cropCanvas = document.createElement("canvas");
    cropCanvas.width = 192;
    cropCanvas.height = 192;
    const cctx = cropCanvas.getContext("2d");
    if (cctx) {
      const sx = Math.max(0, Math.floor(box.x * workCanvas.width));
      const sy = Math.max(0, Math.floor(box.y * workCanvas.height));
      const sw = Math.max(32, Math.floor(box.width * workCanvas.width));
      const sh = Math.max(32, Math.floor(box.height * workCanvas.height));
      cctx.drawImage(workCanvas, sx, sy, sw, sh, 0, 0, 192, 192);
      croppedFaceDataUrl = cropCanvas.toDataURL("image/jpeg", 0.92);
    }
  }

  const appearance = box
    ? extractUserAppearance(workCanvas, landmarks, box) ?? undefined
    : undefined;

  // Build head pose & live reaction for 3D Avatar sync
  let headPitch = 0;
  let headYaw = 0;
  let headRoll = 0;
  if (landmarks.length >= 455) {
    const leftEdge = landmarks[234];
    const rightEdge = landmarks[454];
    const nose = landmarks[1];
    const faceW = Math.max(0.02, Math.abs(rightEdge.x - leftEdge.x));
    const midX = (leftEdge.x + rightEdge.x) * 0.5;
    headYaw = Math.max(-0.35, Math.min(0.35, ((nose.x - midX) / (faceW * 0.5)) * 0.4));
    headRoll = Math.atan2(landmarks[263].y - landmarks[33].y, landmarks[263].x - landmarks[33].x) * 0.5;
    const midFaceY = (landmarks[10].y + landmarks[152].y) * 0.5;
    const faceSpan = Math.max(0.05, landmarks[152].y - landmarks[10].y);
    headPitch = Math.max(-0.25, Math.min(0.25, ((nose.y - midFaceY) / faceSpan - 0.04) * 0.7));
  }

  const classified = classifyBlendshapesToEmotion(bsMap);
  const latencyMs = Math.round((performance.now() - t0) * 10) / 10;

  return {
    faceDetected: Boolean(box),
    facesCount,
    box,
    croppedFaceDataUrl,
    emotion: classified.predictedExpression,
    confidence: classified.confidence,
    probabilities: classified.probabilities,
    gender: genderHit?.gender ?? "male",
    appearance,
    liveReaction:
      Object.keys(bsMap).length > 0
        ? {
            blendshapes: bsMap,
            headPitch,
            headYaw,
            headRoll,
          }
        : undefined,
    latencyMs,
  };
}
