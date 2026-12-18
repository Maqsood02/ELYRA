export interface FaceBoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PixelQualityMetrics {
  brightness: number;
  overexposedRatio: number;
  underexposedRatio: number;
  sideBalanceDelta: number;
  sharpnessVariance: number;
}

export interface SelfieQualityChecks {
  singleFace: boolean;
  centered: boolean;
  distance: boolean;
  frontalPose: boolean;
  lighting: boolean;
  exposure: boolean;
  sharpness: boolean;
}

export interface SelfieQualityReport {
  ready: boolean;
  score: number;
  checks: SelfieQualityChecks;
  metrics: PixelQualityMetrics;
  issues: string[];
  summary: string;
}

/**
 * Evaluates lighting uniformity, exposure clipping, and Laplacian focus sharpness
 * on a cropped RGBA facial ROI buffer. Pure function for fast deterministic testing.
 */
export function evaluatePixelLightingAndSharpness(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): PixelQualityMetrics {
  const total = width * height;
  if (!total || width < 4 || height < 4) {
    return {
      brightness: 0,
      overexposedRatio: 0,
      underexposedRatio: 1,
      sideBalanceDelta: 0,
      sharpnessVariance: 0,
    };
  }

  const luma = new Float32Array(total);
  let sum = 0;
  let over = 0;
  let under = 0;
  let leftSum = 0;
  let leftCount = 0;
  let rightSum = 0;
  let rightCount = 0;
  const halfW = width * 0.5;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const p = idx * 4;
      const lum = 0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2];
      luma[idx] = lum;
      sum += lum;
      if (lum >= 245) over++;
      else if (lum <= 32) under++;

      if (x < halfW) {
        leftSum += lum;
        leftCount++;
      } else {
        rightSum += lum;
        rightCount++;
      }
    }
  }

  // Discrete 4-neighbor Laplacian variance across interior pixels measures image focus/sharpness
  let lapSum = 0;
  let lapSqSum = 0;
  let lapCount = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const c = y * width + x;
      const lap =
        luma[c - 1] +
        luma[c + 1] +
        luma[c - width] +
        luma[c + width] -
        4 * luma[c];
      lapSum += lap;
      lapSqSum += lap * lap;
      lapCount++;
    }
  }

  const lapMean = lapCount ? lapSum / lapCount : 0;
  const sharpnessVariance = lapCount
    ? Math.max(0, lapSqSum / lapCount - lapMean * lapMean)
    : 0;

  return {
    brightness: sum / total,
    overexposedRatio: over / total,
    underexposedRatio: under / total,
    sideBalanceDelta: Math.abs(
      (leftCount ? leftSum / leftCount : 0) - (rightCount ? rightSum / rightCount : 0)
    ),
    sharpnessVariance,
  };
}

/**
 * Validates whether a live camera or uploaded frame meets Avaturn 3D reconstruction
 * criteria (1 centered frontal face, balanced lighting, no overexposure, sharp focus).
 */
export function validateSelfieFrame(
  sourceCanvas: HTMLCanvasElement,
  facesCount: number,
  faceBox: FaceBoundingBox | null,
  headPose: { yaw: number; pitch: number; roll: number } | null
): SelfieQualityReport {
  const singleFace = facesCount === 1 && faceBox !== null;
  if (!singleFace || !faceBox) {
    return {
      ready: false,
      score: 0,
      checks: {
        singleFace: false,
        centered: false,
        distance: false,
        frontalPose: false,
        lighting: false,
        exposure: false,
        sharpness: false,
      },
      metrics: {
        brightness: 0,
        overexposedRatio: 0,
        underexposedRatio: 0,
        sideBalanceDelta: 0,
        sharpnessVariance: 0,
      },
      issues: [
        facesCount > 1
          ? "Multiple faces detected. Ensure only you are in the frame."
          : "No face detected. Position your face clearly inside the oval guide.",
      ],
      summary:
        facesCount > 1
          ? "Only one face should appear in frame."
          : "Center your face inside the oval guide.",
    };
  }

  const sw = sourceCanvas.width || 640;
  const sh = sourceCanvas.height || 480;

  // Sample downscaled ROI (~112x112) covering detected face for lighting & sharpness
  const roiSize = 112;
  const roiCanvas = document.createElement("canvas");
  roiCanvas.width = roiSize;
  roiCanvas.height = roiSize;
  const rCtx = roiCanvas.getContext("2d", { willReadFrequently: true });

  let metrics: PixelQualityMetrics = {
    brightness: 135,
    overexposedRatio: 0,
    underexposedRatio: 0,
    sideBalanceDelta: 0,
    sharpnessVariance: 45,
  };

  if (rCtx) {
    const sx = Math.max(0, Math.floor(faceBox.x * sw));
    const sy = Math.max(0, Math.floor(faceBox.y * sh));
    const rw = Math.max(8, Math.min(sw - sx, Math.floor(faceBox.width * sw)));
    const rh = Math.max(8, Math.min(sh - sy, Math.floor(faceBox.height * sh)));
    rCtx.drawImage(sourceCanvas, sx, sy, rw, rh, 0, 0, roiSize, roiSize);
    const img = rCtx.getImageData(0, 0, roiSize, roiSize);
    metrics = evaluatePixelLightingAndSharpness(img.data, roiSize, roiSize);
  }

  const cx = faceBox.x + faceBox.width * 0.5;
  const cy = faceBox.y + faceBox.height * 0.5;
  const centered = Math.abs(cx - 0.5) <= 0.16 && Math.abs(cy - 0.48) <= 0.18;
  const distance = faceBox.width >= 0.19 && faceBox.width <= 0.68;

  const yaw = headPose?.yaw ?? 0;
  const pitch = headPose?.pitch ?? 0;
  const roll = headPose?.roll ?? 0;
  const frontalPose =
    Math.abs(yaw) <= 0.14 && Math.abs(pitch) <= 0.15 && Math.abs(roll) <= 0.13;

  const lighting =
    metrics.brightness >= 58 &&
    metrics.brightness <= 220 &&
    metrics.sideBalanceDelta <= 48;
  const exposure = metrics.overexposedRatio <= 0.16 && metrics.underexposedRatio <= 0.3;
  const sharpness = metrics.sharpnessVariance >= 14;

  const checks: SelfieQualityChecks = {
    singleFace,
    centered,
    distance,
    frontalPose,
    lighting,
    exposure,
    sharpness,
  };

  const issues: string[] = [];
  if (!centered) issues.push("Move closer to the center of the oval guide.");
  if (!distance) {
    issues.push(
      faceBox.width < 0.19
        ? "Move a little closer to the camera."
        : "Step slightly back so your full face and jawline fit."
    );
  }
  if (!frontalPose) issues.push("Look straight ahead at the camera with level head posture.");
  if (!lighting) {
    if (metrics.brightness < 58) issues.push("Lighting is too dim — face a window or bright light.");
    else if (metrics.brightness > 220) issues.push("Lighting is too bright — reduce direct glare.");
    else issues.push("Even out side shadows on your face for uniform reconstruction.");
  }
  if (!exposure) issues.push("Avoid harsh backlight or clipped bright spots on your face.");
  if (!sharpness) issues.push("Hold steady so your facial features capture sharply.");

  const checkValues = Object.values(checks);
  const passedCount = checkValues.filter(Boolean).length;
  const score = Math.round((passedCount / checkValues.length) * 100);
  const ready = issues.length === 0;

  return {
    ready,
    score,
    checks,
    metrics,
    issues,
    summary: ready ? "Optimal frontal capture ready" : issues[0],
  };
}

/**
 * Encodes a clean portrait JPEG crop preserving head, hair, chin, and shoulders margin
 * for realistic Avaturn 3D face reconstruction.
 */
export function encodePortraitSelfieDataUrl(
  video: HTMLVideoElement,
  mirrored = true,
  maxHeight = 1024
): string | null {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return null;

  const targetH = Math.min(maxHeight, vh);
  const targetW = Math.round((vw / vh) * targetH);
  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  if (mirrored) {
    ctx.translate(targetW, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, 0, 0, targetW, targetH);
  return canvas.toDataURL("image/jpeg", 0.94);
}
