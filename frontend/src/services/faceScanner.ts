import type { AvatarGender } from "../components/Avatar3D";

export type RgbColor = [number, number, number];

export interface UserAppearanceProfile {
  skinRgb: RgbColor;
  skinHex: string;
  hairRgb: RgbColor;
  hairHex: string;
  eyeRgb: RgbColor;
  eyeHex: string;
  lipRgb: RgbColor;
  lipHex: string;
  faceWidthScale: number;
  jawWidthScale: number;
  noseWidthScale: number;
  mouthWidthScale: number;
  hasBeard: boolean;
}

export interface FaceProfileScanResult {
  gender: AvatarGender;
  confidence: number;
  framesScanned: number;
  anglesCaptured: Array<"front" | "left" | "right">;
  box: { x: number; y: number; width: number; height: number };
  appearance?: UserAppearanceProfile;
}

type FaceApiModule = typeof import("@vladmandic/face-api");

let faceApiPromise: Promise<FaceApiModule> | null = null;
let modelsLoadedPromise: Promise<void> | null = null;
let cropCanvas: HTMLCanvasElement | null = null;
let sampleCanvas: HTMLCanvasElement | null = null;

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

export function rgbToHex(rgb: RgbColor): string {
  return (
    "#" +
    rgb
      .map((c) => clampByte(c).toString(16).padStart(2, "0"))
      .join("")
  );
}

function lumaOf(rgb: RgbColor): number {
  return 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
}

function gammaLiftRgb(rgb: RgbColor, exponent: number): RgbColor {
  if (exponent <= 1.001) return rgb;
  const inv = 1 / exponent;
  return [
    clampByte(255 * Math.pow(rgb[0] / 255, inv)),
    clampByte(255 * Math.pow(rgb[1] / 255, inv)),
    clampByte(255 * Math.pow(rgb[2] / 255, inv)),
  ];
}

function normalizeWarmSkinCast(rgb: RgbColor): RgbColor {
  let [r, g, b] = rgb;
  // Remove strong yellow-green room wall bounce when G sits abnormally close to R
  if (r > 30 && g > r * 0.83) {
    g = Math.round(r * 0.77 + 3);
  }
  if (g > 20 && b > g * 0.85) {
    b = Math.round(g * 0.81);
  }
  return [clampByte(r), clampByte(g), clampByte(b)];
}

function samplePatchPixels(
  data: Uint8ClampedArray,
  imgW: number,
  imgH: number,
  nx: number,
  ny: number,
  radiusPx: number
): RgbColor[] {
  const cx = Math.max(0, Math.min(imgW - 1, Math.round(nx * imgW)));
  const cy = Math.max(0, Math.min(imgH - 1, Math.round(ny * imgH)));
  const out: RgbColor[] = [];
  for (let dy = -radiusPx; dy <= radiusPx; dy++) {
    const py = cy + dy;
    if (py < 0 || py >= imgH) continue;
    for (let dx = -radiusPx; dx <= radiusPx; dx++) {
      const px = cx + dx;
      if (px < 0 || px >= imgW) continue;
      const idx = (py * imgW + px) * 4;
      out.push([data[idx], data[idx + 1], data[idx + 2]]);
    }
  }
  return out;
}

function trimmedMedianRgb(
  pixels: RgbColor[],
  lowPct = 0.2,
  highPct = 0.85
): RgbColor | null {
  if (pixels.length === 0) return null;
  const sorted = [...pixels].sort((a, b) => lumaOf(a) - lumaOf(b));
  const start = Math.floor(sorted.length * lowPct);
  const end = Math.max(start + 1, Math.ceil(sorted.length * highPct));
  const slice = sorted.slice(start, end);
  return slice[Math.floor(slice.length / 2)];
}

export type VisualFrameSource = HTMLVideoElement | HTMLImageElement | HTMLCanvasElement;

function getSourceInfo(source: VisualFrameSource): { width: number; height: number; ready: boolean } {
  if (typeof HTMLVideoElement !== "undefined" && source instanceof HTMLVideoElement) {
    return {
      width: source.videoWidth,
      height: source.videoHeight,
      ready: source.readyState >= 2 && source.videoWidth > 0 && source.videoHeight > 0,
    };
  }
  if (typeof HTMLImageElement !== "undefined" && source instanceof HTMLImageElement) {
    return {
      width: source.naturalWidth || source.width,
      height: source.naturalHeight || source.height,
      ready: source.complete && (source.naturalWidth || source.width) > 0,
    };
  }
  const c = source as HTMLCanvasElement;
  return {
    width: c.width,
    height: c.height,
    ready: c.width > 0 && c.height > 0,
  };
}

/**
 * Extracts skin tone, hair color, eye iris color, facial hair presence,
 * and normalized facial width/jaw proportions directly from a video/image frame
 * using MediaPipe's 468 facial landmarks.
 */
export function extractUserAppearance(
  source: VisualFrameSource,
  landmarks: Array<{ x: number; y: number; z?: number }> | undefined,
  box: { x: number; y: number; width: number; height: number }
): UserAppearanceProfile | null {
  const { width: srcW, height: srcH, ready } = getSourceInfo(source);
  if (!ready) {
    return null;
  }

  // Draw current frame onto reusable canvas at capped width for fast CPU sampling
  if (!sampleCanvas) {
    sampleCanvas = document.createElement("canvas");
  }
  const targetW = Math.min(640, srcW);
  const targetH = Math.max(
    180,
    Math.round((targetW / srcW) * srcH)
  );
  sampleCanvas.width = targetW;
  sampleCanvas.height = targetH;
  const ctx = sampleCanvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;

  ctx.drawImage(source, 0, 0, targetW, targetH);
  const { data } = ctx.getImageData(0, 0, targetW, targetH);

  const lm = landmarks && landmarks.length >= 455 ? landmarks : null;
  const pt = (idx: number, fallbackX: number, fallbackY: number) =>
    lm && lm[idx] ? { x: lm[idx].x, y: lm[idx].y } : { x: fallbackX, y: fallbackY };

  // 1. Sample background luminance near upper left & right corners outside the head
  const bgPixels = [
    ...samplePatchPixels(data, targetW, targetH, Math.max(0.02, box.x - 0.08), Math.max(0.03, box.y), 4),
    ...samplePatchPixels(data, targetW, targetH, Math.min(0.98, box.x + box.width + 0.08), Math.max(0.03, box.y), 4),
  ];
  const bgMedian = trimmedMedianRgb(bgPixels, 0.25, 0.9) ?? [120, 120, 120];
  const bgLuma = lumaOf(bgMedian);

  // 2. Skin tone from mid-lower cheeks (avoiding bright glare on forehead & beard shadows)
  const leftCheek = pt(118, box.x + box.width * 0.3, box.y + box.height * 0.52);
  const leftMid = pt(205, box.x + box.width * 0.34, box.y + box.height * 0.6);
  const rightCheek = pt(347, box.x + box.width * 0.7, box.y + box.height * 0.52);
  const rightMid = pt(425, box.x + box.width * 0.66, box.y + box.height * 0.6);
  const skinRawPixels = [
    ...samplePatchPixels(data, targetW, targetH, leftCheek.x, leftCheek.y, 4),
    ...samplePatchPixels(data, targetW, targetH, leftMid.x, leftMid.y, 4),
    ...samplePatchPixels(data, targetW, targetH, rightCheek.x, rightCheek.y, 4),
    ...samplePatchPixels(data, targetW, targetH, rightMid.x, rightMid.y, 4),
  ];
  // Trim top specular glare and deepest beard/lash shadows cleanly
  const rawSkin = trimmedMedianRgb(skinRawPixels, 0.22, 0.58) ?? [155, 112, 86];
  const rawSkinLuma = lumaOf(rawSkin);

  // Perceptual gamma lift preserves melanin saturation under backlighting (no olive washout)
  let liftExp = 1.0;
  if (bgLuma > rawSkinLuma + 30 && rawSkinLuma < 118) {
    liftExp = Math.min(1.38, 1.0 + 0.36 * ((bgLuma - rawSkinLuma) / 145));
  } else if (rawSkinLuma < 80 && bgLuma < 110) {
    liftExp = 1.22;
  }
  const skinRgb = normalizeWarmSkinCast(gammaLiftRgb(rawSkin, liftExp));

  // 3. Hair color sampled directly above forehead top (landmark 10) inside hairline
  const topHead = pt(10, box.x + box.width * 0.5, box.y + box.height * 0.12);
  const chinBottom = pt(152, box.x + box.width * 0.5, box.y + box.height * 0.92);
  const faceNormH = Math.max(0.08, chinBottom.y - topHead.y);
  const hairCenterY = Math.max(0.02, topHead.y - faceNormH * 0.11);
  const hairPixels = [
    ...samplePatchPixels(data, targetW, targetH, topHead.x - box.width * 0.08, hairCenterY, 4),
    ...samplePatchPixels(data, targetW, targetH, topHead.x, hairCenterY, 4),
    ...samplePatchPixels(data, targetW, targetH, topHead.x + box.width * 0.08, hairCenterY, 4),
  ];
  // Keep dark hair crisp jet-black without turning charcoal grey
  const rawHair = trimmedMedianRgb(hairPixels, 0.1, 0.42) ?? [30, 26, 24];
  const hairRgb =
    lumaOf(rawHair) < 68
      ? ([
          Math.max(18, Math.round(rawHair[0] * 0.85)),
          Math.max(16, Math.round(rawHair[1] * 0.85)),
          Math.max(16, Math.round(rawHair[2] * 0.85)),
        ] as RgbColor)
      : gammaLiftRgb(rawHair, Math.min(1.16, liftExp));

  // 4. Eye iris color from midpoints of left & right eye apertures
  const leftOuter = pt(33, box.x + box.width * 0.3, box.y + box.height * 0.42);
  const leftInner = pt(133, box.x + box.width * 0.43, box.y + box.height * 0.42);
  const rightInner = pt(362, box.x + box.width * 0.57, box.y + box.height * 0.42);
  const rightOuter = pt(263, box.x + box.width * 0.7, box.y + box.height * 0.42);
  const leftIrisX = (leftOuter.x + leftInner.x) * 0.5;
  const leftIrisY = (leftOuter.y + leftInner.y) * 0.5;
  const rightIrisX = (rightInner.x + rightOuter.x) * 0.5;
  const rightIrisY = (rightInner.y + rightOuter.y) * 0.5;
  const irisPixels = [
    ...samplePatchPixels(data, targetW, targetH, leftIrisX, leftIrisY, 2),
    ...samplePatchPixels(data, targetW, targetH, rightIrisX, rightIrisY, 2),
  ].filter((p) => lumaOf(p) < 170);
  const rawEye = trimmedMedianRgb(irisPixels, 0.2, 0.52) ?? [44, 30, 22];
  // Dark irises stay rich warm dark brown (never neutral silver/blue-grey from webcam specular)
  const eyeRgb: RgbColor =
    lumaOf(rawEye) < 88 && rawEye[2] <= rawEye[0] + 6
      ? [
          clampByte(Math.max(36, rawEye[0] * 0.95)),
          clampByte(Math.max(24, rawEye[1] * 0.78)),
          clampByte(Math.max(18, rawEye[2] * 0.65)),
        ]
      : gammaLiftRgb(rawEye, Math.min(1.18, liftExp));

  // Harmonized natural lip color (derived cleanly from skin luminance + rosy undertone)
  const lowerLipPt = pt(14, box.x + box.width * 0.5, box.y + box.height * 0.72);
  const rawLip =
    trimmedMedianRgb(samplePatchPixels(data, targetW, targetH, lowerLipPt.x, lowerLipPt.y, 2), 0.25, 0.7) ??
    skinRgb;
  const harmonizedLip: RgbColor = [
    clampByte(skinRgb[0] * 0.62 + rawLip[0] * 0.25 + 22),
    clampByte(skinRgb[1] * 0.58 + rawLip[1] * 0.22 + 4),
    clampByte(skinRgb[2] * 0.58 + rawLip[2] * 0.2 + 6),
  ];

  // 5. Beard / facial hair cue comparing jaw & chin luma against upper cheek luma
  const jawLeft = pt(172, box.x + box.width * 0.26, box.y + box.height * 0.76);
  const jawRight = pt(397, box.x + box.width * 0.74, box.y + box.height * 0.76);
  const chinPatch = pt(200, chinBottom.x, chinBottom.y - faceNormH * 0.14);
  const beardPixels = [
    ...samplePatchPixels(data, targetW, targetH, jawLeft.x, jawLeft.y, 3),
    ...samplePatchPixels(data, targetW, targetH, jawRight.x, jawRight.y, 3),
    ...samplePatchPixels(data, targetW, targetH, chinPatch.x, chinPatch.y, 3),
  ];
  const rawChin = trimmedMedianRgb(beardPixels, 0.15, 0.6) ?? rawSkin;
  const hasBeard =
    lumaOf(rawChin) < rawSkinLuma * 0.84 && lumaOf(rawChin) < 120;

  // 6. Facial width, jaw fullness, nose width & mouth width in true aspect-ratio pixel space
  let faceWidthScale = 1.0;
  let jawWidthScale = 1.0;
  let noseWidthScale = 1.0;
  let mouthWidthScale = 1.0;
  if (lm) {
    const distPx = (a: { x: number; y: number }, b: { x: number; y: number }) =>
      Math.hypot((a.x - b.x) * srcW, (a.y - b.y) * srcH);

    const cheekW = distPx(pt(234, 0.3, 0.5), pt(454, 0.7, 0.5));
    const faceH = distPx(topHead, chinBottom);
    const jawW = distPx(jawLeft, jawRight);
    const noseW = distPx(pt(129, 0.45, 0.58), pt(358, 0.55, 0.58));
    const mouthW = distPx(pt(61, 0.4, 0.72), pt(291, 0.6, 0.72));

    if (faceH > 20 && cheekW > 20) {
      const widthRatio = cheekW / faceH;
      faceWidthScale = Math.max(
        0.92,
        Math.min(1.18, Math.round((widthRatio / 0.76) * 100) / 100)
      );
      const jawRatio = jawW / cheekW;
      jawWidthScale = Math.max(
        0.93,
        Math.min(1.16, Math.round((jawRatio / 0.79) * 100) / 100)
      );
      noseWidthScale = Math.max(
        0.9,
        Math.min(1.18, Math.round(((noseW / cheekW) / 0.25) * 100) / 100)
      );
      mouthWidthScale = Math.max(
        0.9,
        Math.min(1.16, Math.round(((mouthW / cheekW) / 0.36) * 100) / 100)
      );
    }
  }

  return {
    skinRgb,
    skinHex: rgbToHex(skinRgb),
    hairRgb,
    hairHex: rgbToHex(hairRgb),
    eyeRgb,
    eyeHex: rgbToHex(eyeRgb),
    lipRgb: harmonizedLip,
    lipHex: rgbToHex(harmonizedLip),
    faceWidthScale,
    jawWidthScale,
    noseWidthScale,
    mouthWidthScale,
    hasBeard,
  };
}

/**
 * Averages multiple front-angle biometric appearance captures into a stable profile.
 */
export function averageAppearanceProfiles(
  profiles: UserAppearanceProfile[]
): UserAppearanceProfile | undefined {
  if (profiles.length === 0) return undefined;
  const n = profiles.length;
  const avgTuple = (pick: (p: UserAppearanceProfile) => RgbColor): RgbColor => [
    clampByte(profiles.reduce((s, p) => s + pick(p)[0], 0) / n),
    clampByte(profiles.reduce((s, p) => s + pick(p)[1], 0) / n),
    clampByte(profiles.reduce((s, p) => s + pick(p)[2], 0) / n),
  ];

  const skinRgb = avgTuple((p) => p.skinRgb);
  const hairRgb = avgTuple((p) => p.hairRgb);
  const eyeRgb = avgTuple((p) => p.eyeRgb);
  const lipRgb = avgTuple((p) => p.lipRgb);
  const avgNum = (pick: (p: UserAppearanceProfile) => number) =>
    Math.round((profiles.reduce((s, p) => s + pick(p), 0) / n) * 100) / 100;
  const beardVotes = profiles.filter((p) => p.hasBeard).length;

  return {
    skinRgb,
    skinHex: rgbToHex(skinRgb),
    hairRgb,
    hairHex: rgbToHex(hairRgb),
    eyeRgb,
    eyeHex: rgbToHex(eyeRgb),
    lipRgb,
    lipHex: rgbToHex(lipRgb),
    faceWidthScale: avgNum((p) => p.faceWidthScale),
    jawWidthScale: avgNum((p) => p.jawWidthScale),
    noseWidthScale: avgNum((p) => p.noseWidthScale),
    mouthWidthScale: avgNum((p) => p.mouthWidthScale),
    hasBeard: beardVotes >= Math.ceil(n / 2),
  };
}

async function getFaceApi(): Promise<FaceApiModule> {
  if (!faceApiPromise) {
    faceApiPromise = import("@vladmandic/face-api");
  }
  return faceApiPromise;
}

export async function ensureFaceScannerLoaded(): Promise<FaceApiModule> {
  const faceapi = await getFaceApi();
  if (!modelsLoadedPromise) {
    const modelBase = "/models/face-api";
    modelsLoadedPromise = Promise.all([
      faceapi.nets.tinyFaceDetector.loadFromUri(modelBase),
      faceapi.nets.ageGenderNet.loadFromUri(modelBase),
    ]).then(() => undefined);
  }
  await modelsLoadedPromise;
  return faceapi;
}

/**
 * Crops the MediaPipe-detected face box from the video element, applies gentle
 * luminance normalization if backlit, and passes it directly into AgeGenderNet.
 */
export async function classifyGenderOnFaceBox(
  source: VisualFrameSource,
  box?: { x: number; y: number; width: number; height: number }
): Promise<{
  gender: AvatarGender;
  probability: number;
  box: { x: number; y: number; width: number; height: number };
} | null> {
  const { width: srcW, height: srcH, ready } = getSourceInfo(source);
  if (!ready) {
    return null;
  }

  const faceapi = await ensureFaceScannerLoaded();

  if (box) {
    if (!cropCanvas) {
      cropCanvas = document.createElement("canvas");
    }
    cropCanvas.width = 160;
    cropCanvas.height = 160;
    const ctx = cropCanvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;

    // Include slight extra margin for hair/jawline context expected by AgeGenderNet
    const padX = box.width * 0.1;
    const padY = box.height * 0.12;
    const nx = Math.max(0, box.x - padX);
    const ny = Math.max(0, box.y - padY);
    const nw = Math.min(1 - nx, box.width + padX * 2);
    const nh = Math.min(1 - ny, box.height + padY * 2);

    const sx = Math.floor(nx * srcW);
    const sy = Math.floor(ny * srcH);
    const sw = Math.max(32, Math.floor(nw * srcW));
    const sh = Math.max(32, Math.floor(nh * srcH));

    ctx.filter = "none";
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, 160, 160);

    // Inspect average face luminance and compensate for strong backlighting
    const imgData = ctx.getImageData(24, 24, 112, 112).data;
    let sum = 0;
    for (let i = 0; i < imgData.length; i += 16) {
      sum += 0.299 * imgData[i] + 0.587 * imgData[i + 1] + 0.114 * imgData[i + 2];
    }
    const avgLuma = sum / (imgData.length / 16);
    if (avgLuma < 105) {
      const boost = Math.min(2.1, 125 / Math.max(25, avgLuma));
      ctx.filter = `brightness(${boost.toFixed(2)}) contrast(1.14)`;
      ctx.drawImage(source, sx, sy, sw, sh, 0, 0, 160, 160);
      ctx.filter = "none";
    }

    const result = await faceapi.nets.ageGenderNet.predictAgeAndGender(cropCanvas);
    const pred = Array.isArray(result) ? result[0] : result;
    if (!pred || !pred.gender) return null;

    return {
      gender: String(pred.gender).toLowerCase() === "male" ? "male" : "female",
      probability: Number(pred.genderProbability ?? 0.5),
      box,
    };
  }

  // Fallback when MediaPipe box is unavailable
  const detection = await faceapi
    .detectSingleFace(
      source,
      new faceapi.TinyFaceDetectorOptions({ scoreThreshold: 0.25, inputSize: 320 })
    )
    .withAgeAndGender();

  if (!detection) return null;

  const b = detection.detection.box;
  return {
    gender: String(detection.gender).toLowerCase() === "male" ? "male" : "female",
    probability: Number(detection.genderProbability ?? 0.5),
    box: {
      x: Math.max(0, b.x / srcW),
      y: Math.max(0, b.y / srcH),
      width: Math.min(1, b.width / srcW),
      height: Math.min(1, b.height / srcH),
    },
  };
}
