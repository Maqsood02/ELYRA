import type { AvatarGender } from "../components/Avatar3D";

export type RgbColor = [number, number, number];

export type FaceShapeType = "oval" | "round" | "square" | "heart" | "long";
export type BeardDensity = "none" | "stubble" | "trimmed" | "full";
export type AvatarHairStyle =
  | "short-textured"
  | "side-part"
  | "curly-top"
  | "buzz"
  | "layered-long"
  | "bob";

export interface RealFaceLandmark {
  x: number;
  y: number;
  z: number;
}

export interface UserAppearanceProfile {
  skinRgb: RgbColor;
  skinHex: string;
  hairRgb: RgbColor;
  hairHex: string;
  eyeRgb: RgbColor;
  eyeHex: string;
  lipRgb: RgbColor;
  lipHex: string;
  shirtRgb?: RgbColor;
  faceWidthScale: number;
  faceHeightScale?: number;
  cheekboneWidthScale?: number;
  jawWidthScale: number;
  chinWidthScale?: number;
  foreheadHeightScale?: number;
  noseWidthScale: number;
  noseLengthScale?: number;
  mouthWidthScale: number;
  lipFullnessScale?: number;
  eyeSizeScale?: number;
  eyeSpacingScale?: number;
  browThicknessScale?: number;
  faceShape?: FaceShapeType;
  hairStyle?: AvatarHairStyle;
  hasMustache?: boolean;
  beardDensity?: BeardDensity;
  hasBeard: boolean;
  hasGlasses?: boolean;
  realFaceImageUrl?: string;
  realFaceLandmarks?: RealFaceLandmark[];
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

let realFaceCropCanvas: HTMLCanvasElement | null = null;

function buildRealFaceCapture(
  source: VisualFrameSource,
  srcW: number,
  srcH: number,
  box: { x: number; y: number; width: number; height: number },
  lm: Array<{ x: number; y: number; z?: number }> | null
): { realFaceImageUrl?: string; realFaceLandmarks?: RealFaceLandmark[] } {
  try {
    if (!realFaceCropCanvas) {
      realFaceCropCanvas = document.createElement("canvas");
    }
    const size = 512;
    realFaceCropCanvas.width = size;
    realFaceCropCanvas.height = size;
    const rctx = realFaceCropCanvas.getContext("2d");
    if (!rctx) return {};

    // Square centered crop in source pixels with generous margin for hairline, ears, and jawline
    const cx = (box.x + box.width * 0.5) * srcW;
    const cy = (box.y + box.height * 0.48) * srcH;
    const halfSpan = Math.max(box.width * srcW * 0.72, box.height * srcH * 0.68);
    const sx = Math.max(0, cx - halfSpan);
    const sy = Math.max(0, cy - halfSpan);
    const sSize = Math.min(halfSpan * 2, srcW - sx, srcH - sy);
    if (sSize < 32) return {};

    rctx.clearRect(0, 0, size, size);
    rctx.drawImage(source, sx, sy, sSize, sSize, 0, 0, size, size);
    const realFaceImageUrl = realFaceCropCanvas.toDataURL("image/jpeg", 0.92);

    const realFaceLandmarks: RealFaceLandmark[] | undefined =
      lm && lm.length >= 468
        ? lm.slice(0, 468).map((p) => ({
            x: (p.x * srcW - sx) / sSize,
            y: (p.y * srcH - sy) / sSize,
            z: ((p.z ?? 0) * srcW) / sSize,
          }))
        : undefined;

    return { realFaceImageUrl, realFaceLandmarks };
  } catch {
    return {};
  }
}

export interface FacialHairMetrics {
  rawSkinLuma: number;
  rawHairLuma: number;
  mustacheLuma: number;
  chinLuma: number;
  jawSideLuma: number;
}

/**
 * Pure lighting-invariant classifier for mustache & beard density using lit cheek skin vs facial-hair patches.
 * Supports full beards, goatees, and chinstrap/jawline beards (with or without mustache), while rejecting
 * clean-shaven faces with directional lighting shadows.
 */
export function classifyFacialHairFromLumas(m: FacialHairMetrics): {
  hasMustache: boolean;
  hasBeard: boolean;
  beardDensity: BeardDensity;
} {
  const skin = Math.max(28, m.rawSkinLuma);
  const effHair = Math.min(58, m.rawHairLuma);
  const span = Math.max(20, skin - effHair);

  const mustacheRatio = m.mustacheLuma / skin;
  const chinRatio = m.chinLuma / skin;
  const jawSideRatio = m.jawSideLuma / skin;

  const mustacheHairScore = (skin - m.mustacheLuma) / span;
  const chinHairScore = (skin - m.chinLuma) / span;
  const jawHairScore = (skin - m.jawSideLuma) / span;

  const hasMustache =
    (mustacheRatio < 0.72 && mustacheHairScore >= 0.36) ||
    (mustacheRatio < 0.64 && m.mustacheLuma < 86);

  let beardDensity: BeardDensity = "none";
  if (
    hasMustache &&
    jawSideRatio < 0.68 &&
    jawHairScore >= 0.44 &&
    chinHairScore >= 0.48
  ) {
    beardDensity = "full";
  } else if (
    // Mustache + chin/jaw beard (e.g. goatee/trimmed beard)
    (hasMustache && (chinRatio < 0.76 || chinHairScore >= 0.38 || jawSideRatio < 0.75)) ||
    // Jawline/chinstrap beard (with or without prominent mustache)
    (jawSideRatio < 0.69 && jawHairScore >= 0.42 && (chinRatio < 0.72 || chinHairScore >= 0.38)) ||
    (chinRatio < 0.64 && jawSideRatio < 0.73 && chinHairScore >= 0.46 && m.chinLuma < 84)
  ) {
    beardDensity = "trimmed";
  } else if (
    (hasMustache && (chinHairScore >= 0.28 || jawHairScore >= 0.28)) ||
    (chinRatio < 0.65 && jawSideRatio < 0.70 && chinHairScore >= 0.44 && m.chinLuma < 84)
  ) {
    beardDensity = "stubble";
  }

  return {
    hasMustache,
    hasBeard: beardDensity !== "none",
    beardDensity,
  };
}

/**
 * Extracts skin tone, hair color, eye iris color, facial hair presence,
 * normalized facial width/jaw proportions, and paired real-face 3D mesh texture.
 */
export function extractUserAppearance(
  source: VisualFrameSource,
  landmarks: Array<{ x: number; y: number; z?: number }> | undefined,
  box: { x: number; y: number; width: number; height: number },
  landmarks68?: Array<{ x: number; y: number }>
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

  // 2. Skin tone from mid-cheeks + center lower forehead (avoiding glare & deep beard shadow)
  const leftCheek = pt(118, box.x + box.width * 0.3, box.y + box.height * 0.5);
  const leftMid = pt(205, box.x + box.width * 0.34, box.y + box.height * 0.58);
  const rightCheek = pt(347, box.x + box.width * 0.7, box.y + box.height * 0.5);
  const rightMid = pt(425, box.x + box.width * 0.66, box.y + box.height * 0.58);
  const foreheadPatch = pt(151, box.x + box.width * 0.5, box.y + box.height * 0.28);
  const skinRawPixels = [
    ...samplePatchPixels(data, targetW, targetH, leftCheek.x, leftCheek.y, 4),
    ...samplePatchPixels(data, targetW, targetH, leftMid.x, leftMid.y, 4),
    ...samplePatchPixels(data, targetW, targetH, rightCheek.x, rightCheek.y, 4),
    ...samplePatchPixels(data, targetW, targetH, rightMid.x, rightMid.y, 4),
    ...samplePatchPixels(data, targetW, targetH, foreheadPatch.x, foreheadPatch.y, 4),
  ];
  // Trim top specular glare and deepest beard/lash shadows cleanly
  const rawSkin = trimmedMedianRgb(skinRawPixels, 0.25, 0.62) ?? [155, 112, 86];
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

  // Side-hair drape cue beside jaw/ears to infer short vs layered-long styling
  const leftTempleOut = pt(234, box.x + box.width * 0.16, box.y + box.height * 0.52);
  const rightTempleOut = pt(454, box.x + box.width * 0.84, box.y + box.height * 0.52);
  const sideHairPixels = [
    ...samplePatchPixels(data, targetW, targetH, Math.max(0.02, leftTempleOut.x - box.width * 0.08), leftTempleOut.y + faceNormH * 0.2, 3),
    ...samplePatchPixels(data, targetW, targetH, Math.min(0.98, rightTempleOut.x + box.width * 0.08), rightTempleOut.y + faceNormH * 0.2, 3),
  ];
  const sideHairMedian = trimmedMedianRgb(sideHairPixels, 0.2, 0.6) ?? bgMedian;
  const hairDist = (c1: RgbColor, c2: RgbColor) =>
    Math.hypot(c1[0] - c2[0], c1[1] - c2[1], c1[2] - c2[2]);
  const hasLongSideHair =
    hairDist(sideHairMedian, hairRgb) < 58 && hairDist(sideHairMedian, bgMedian) > 36;
  const topVsSkinContrast = rawSkinLuma - lumaOf(rawHair);
  const hairStyle: AvatarHairStyle = hasLongSideHair
    ? "layered-long"
    : topVsSkinContrast < 15
      ? "buzz"
      : "short-textured";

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
    clampByte(skinRgb[0] * 0.6 + rawLip[0] * 0.25 + 24),
    clampByte(skinRgb[1] * 0.55 + rawLip[1] * 0.22 + 5),
    clampByte(skinRgb[2] * 0.56 + rawLip[2] * 0.2 + 7),
  ];

  // 5. Lighting-invariant beard & mustache detection strictly INSIDE facial jaw/chin/philtrum (zero background wall/shirt bleed)
  const lerpPt = (a: { x: number; y: number }, b: { x: number; y: number }, t: number) => ({
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  });
  const p68 = landmarks68 && landmarks68.length >= 68 ? landmarks68 : null;
  const mouthL = p68 ? p68[48] : pt(61, box.x + box.width * 0.38, box.y + box.height * 0.72);
  const mouthR = p68 ? p68[54] : pt(291, box.x + box.width * 0.62, box.y + box.height * 0.72);
  const lowerLipB = p68 ? p68[57] : pt(17, box.x + box.width * 0.5, box.y + box.height * 0.76);
  const noseBasePt = p68 ? p68[33] : pt(2, box.x + box.width * 0.5, box.y + box.height * 0.6);
  const upperLipTopPt = p68 ? p68[51] : pt(0, box.x + box.width * 0.5, box.y + box.height * 0.69);

  // Pull jaw & chin sample points 22-28% inward from silhouette edge so white walls/shirts never contaminate hair readings
  const jawLeftA = p68
    ? lerpPt(p68[4], mouthL, 0.24)
    : lerpPt(pt(136, box.x + box.width * 0.24, box.y + box.height * 0.74), mouthL, 0.22);
  const jawLeftB = p68
    ? lerpPt(p68[5], mouthL, 0.24)
    : lerpPt(pt(150, box.x + box.width * 0.29, box.y + box.height * 0.8), mouthL, 0.22);
  const jawRightA = p68
    ? lerpPt(p68[12], mouthR, 0.24)
    : lerpPt(pt(365, box.x + box.width * 0.76, box.y + box.height * 0.74), mouthR, 0.22);
  const jawRightB = p68
    ? lerpPt(p68[11], mouthR, 0.24)
    : lerpPt(pt(379, box.x + box.width * 0.71, box.y + box.height * 0.8), mouthR, 0.22);

  const chinFlankL = p68
    ? lerpPt(p68[7], lowerLipB, 0.26)
    : lerpPt(pt(176, box.x + box.width * 0.41, box.y + box.height * 0.86), lowerLipB, 0.26);
  const chinFlankR = p68
    ? lerpPt(p68[9], lowerLipB, 0.26)
    : lerpPt(pt(400, box.x + box.width * 0.59, box.y + box.height * 0.86), lowerLipB, 0.26);
  const chinBottomInset = p68
    ? lerpPt(p68[8], lowerLipB, 0.28)
    : lerpPt(pt(152, chinBottom.x, chinBottom.y), lowerLipB, 0.28);
  const chinMid = p68
    ? lerpPt(p68[8], lowerLipB, 0.44)
    : pt(199, chinBottom.x, chinBottom.y - faceNormH * 0.065);

  const mustacheCenterY = lerpPt(noseBasePt, upperLipTopPt, 0.52).y;
  const upperLipCenter = { x: upperLipTopPt.x, y: mustacheCenterY };
  const upperLipLeft = { x: lerpPt(upperLipTopPt, mouthL, 0.42).x, y: mustacheCenterY };
  const upperLipRight = { x: lerpPt(upperLipTopPt, mouthR, 0.42).x, y: mustacheCenterY };

  // Also use the better-lit cheek brightness as skin baseline under side/backlighting
  const leftCheekLuma = lumaOf(
    trimmedMedianRgb(samplePatchPixels(data, targetW, targetH, leftCheek.x, leftCheek.y, 4), 0.3, 0.7) ?? rawSkin
  );
  const rightCheekLuma = lumaOf(
    trimmedMedianRgb(samplePatchPixels(data, targetW, targetH, rightCheek.x, rightCheek.y, 4), 0.3, 0.7) ?? rawSkin
  );
  const litSkinLuma = Math.max(rawSkinLuma, leftCheekLuma, rightCheekLuma);

  // Exclude bright specular/shirt pixels above litSkinLuma * 1.15 when sampling facial hair patches
  const maxHairLuma = Math.max(95, litSkinLuma * 1.15);
  const filterFacePx = (px: RgbColor[]) => {
    const kept = px.filter((c) => lumaOf(c) <= maxHairLuma);
    return kept.length >= 4 ? kept : px;
  };

  const leftJawPixels = filterFacePx([
    ...samplePatchPixels(data, targetW, targetH, jawLeftA.x, jawLeftA.y, 2),
    ...samplePatchPixels(data, targetW, targetH, jawLeftB.x, jawLeftB.y, 2),
  ]);
  const rightJawPixels = filterFacePx([
    ...samplePatchPixels(data, targetW, targetH, jawRightA.x, jawRightA.y, 2),
    ...samplePatchPixels(data, targetW, targetH, jawRightB.x, jawRightB.y, 2),
  ]);
  const leftJawLuma = lumaOf(trimmedMedianRgb(leftJawPixels, 0.18, 0.52) ?? rawSkin);
  const rightJawLuma = lumaOf(trimmedMedianRgb(rightJawPixels, 0.18, 0.52) ?? rawSkin);

  // Prefer the camera-facing side when head is angled so foreshortened far edges do not skew jaw readings
  const noseTipPt = pt(1, box.x + box.width * 0.5, box.y + box.height * 0.55);
  const leftSpan = Math.abs(leftTempleOut.x - noseTipPt.x);
  const rightSpan = Math.abs(rightTempleOut.x - noseTipPt.x);
  const jawSideLuma =
    leftSpan > rightSpan * 1.22
      ? leftJawLuma
      : rightSpan > leftSpan * 1.22
        ? rightJawLuma
        : Math.max(leftJawLuma, rightJawLuma) * 0.6 + Math.min(leftJawLuma, rightJawLuma) * 0.4;

  const chinPixels = filterFacePx([
    ...samplePatchPixels(data, targetW, targetH, chinBottomInset.x, chinBottomInset.y, 2),
    ...samplePatchPixels(data, targetW, targetH, chinMid.x, chinMid.y, 2),
    ...samplePatchPixels(data, targetW, targetH, chinFlankL.x, chinFlankL.y, 2),
    ...samplePatchPixels(data, targetW, targetH, chinFlankR.x, chinFlankR.y, 2),
  ]);

  // Lightweight nose-bridge frame detector for eyeglasses wearers
  const bridgePt = pt(168, box.x + box.width * 0.5, box.y + box.height * 0.38);
  const bridgePixels = samplePatchPixels(data, targetW, targetH, bridgePt.x, bridgePt.y, 2);
  const rawBridge = trimmedMedianRgb(bridgePixels, 0.1, 0.45) ?? rawSkin;
  const hasGlasses = lumaOf(rawBridge) < rawSkinLuma * 0.66 && lumaOf(rawBridge) < 92;

  const chinLuma = lumaOf(trimmedMedianRgb(chinPixels, 0.18, 0.52) ?? rawSkin);

  const mustachePixels = filterFacePx([
    ...samplePatchPixels(data, targetW, targetH, upperLipCenter.x, upperLipCenter.y, 2),
    ...samplePatchPixels(data, targetW, targetH, upperLipLeft.x, upperLipLeft.y, 2),
    ...samplePatchPixels(data, targetW, targetH, upperLipRight.x, upperLipRight.y, 2),
  ]);
  const mustacheLuma = lumaOf(trimmedMedianRgb(mustachePixels, 0.2, 0.52) ?? rawSkin);

  const { hasMustache, hasBeard, beardDensity } = classifyFacialHairFromLumas({
    rawSkinLuma: litSkinLuma,
    rawHairLuma: lumaOf(rawHair),
    mustacheLuma,
    chinLuma,
    jawSideLuma,
  });

  // 6. Full 3D facial geometry & structural proportions in pixel aspect space
  let faceWidthScale = 1.0;
  let faceHeightScale = 1.0;
  let cheekboneWidthScale = 1.0;
  let jawWidthScale = 1.0;
  let chinWidthScale = 1.0;
  let foreheadHeightScale = 1.0;
  let noseWidthScale = 1.0;
  let noseLengthScale = 1.0;
  let mouthWidthScale = 1.0;
  let lipFullnessScale = 1.0;
  let eyeSizeScale = 1.0;
  let eyeSpacingScale = 1.0;
  let browThicknessScale = 1.0;
  let faceShape: FaceShapeType = "oval";

  const clampScale = (v: number, lo: number, hi: number) =>
    Math.max(lo, Math.min(hi, Math.round(v * 100) / 100));

  if (lm) {
    const distPx = (a: { x: number; y: number }, b: { x: number; y: number }) =>
      Math.hypot((a.x - b.x) * srcW, (a.y - b.y) * srcH);

    const cheekW = distPx(pt(234, 0.3, 0.5), pt(454, 0.7, 0.5));
    const midCheekW = distPx(pt(116, 0.32, 0.52), pt(345, 0.68, 0.52));
    const faceH = distPx(topHead, chinBottom);
    const jawLeft = pt(172, box.x + box.width * 0.24, box.y + box.height * 0.74);
    const jawRight = pt(397, box.x + box.width * 0.76, box.y + box.height * 0.74);
    const jawW = distPx(jawLeft, jawRight);
    const chinW = distPx(pt(148, 0.42, 0.88), pt(377, 0.58, 0.88));
    const noseW = distPx(pt(129, 0.45, 0.58), pt(358, 0.55, 0.58));
    const noseL = distPx(pt(6, 0.5, 0.42), pt(1, 0.5, 0.58));
    const mouthW = distPx(pt(61, 0.4, 0.72), pt(291, 0.6, 0.72));
    const lipH = distPx(pt(0, 0.5, 0.68), pt(17, 0.5, 0.76));
    const foreheadH = distPx(topHead, pt(9, 0.5, 0.35));
    const leftEyeH = distPx(pt(159, 0.36, 0.41), pt(145, 0.36, 0.44));
    const rightEyeH = distPx(pt(386, 0.64, 0.41), pt(374, 0.64, 0.44));
    const leftEyeW = distPx(leftOuter, leftInner);
    const rightEyeW = distPx(rightInner, rightOuter);
    const interEyeDist = distPx(leftInner, rightInner);
    const browH = distPx(pt(105, 0.36, 0.32), pt(52, 0.36, 0.34));

    if (faceH > 20 && cheekW > 20) {
      const widthRatio = cheekW / faceH;
      faceWidthScale = clampScale(widthRatio / 0.76, 0.86, 1.22);
      faceHeightScale = clampScale(0.76 / Math.max(0.45, widthRatio), 0.86, 1.18);
      cheekboneWidthScale = clampScale((midCheekW / cheekW) / 0.87, 0.88, 1.18);
      const jawRatio = jawW / cheekW;
      jawWidthScale = clampScale(jawRatio / 0.79, 0.84, 1.22);
      chinWidthScale = clampScale((chinW / Math.max(10, jawW)) / 0.36, 0.82, 1.22);
      foreheadHeightScale = clampScale((foreheadH / faceH) / 0.25, 0.85, 1.2);
      noseWidthScale = clampScale((noseW / cheekW) / 0.25, 0.84, 1.24);
      noseLengthScale = clampScale((noseL / faceH) / 0.24, 0.84, 1.2);
      mouthWidthScale = clampScale((mouthW / cheekW) / 0.36, 0.84, 1.22);
      lipFullnessScale = clampScale((lipH / Math.max(10, mouthW)) / 0.34, 0.82, 1.28);

      const avgEyeW = (leftEyeW + rightEyeW) * 0.5;
      const avgEyeH = (leftEyeH + rightEyeH) * 0.5;
      eyeSizeScale = clampScale((avgEyeH / Math.max(8, avgEyeW)) / 0.33, 0.86, 1.24);
      eyeSpacingScale = clampScale((interEyeDist / cheekW) / 0.23, 0.88, 1.16);
      browThicknessScale = clampScale((browH / faceH) / 0.042, 0.8, 1.25);

      if (faceWidthScale >= 1.08 && jawWidthScale >= 1.05) {
        faceShape = "square";
      } else if (faceWidthScale >= 1.07 && jawWidthScale < 1.05) {
        faceShape = "round";
      } else if (faceHeightScale >= 1.08 && faceWidthScale <= 0.96) {
        faceShape = "long";
      } else if (chinWidthScale <= 0.92 && cheekboneWidthScale >= 1.0) {
        faceShape = "heart";
      } else {
        faceShape = "oval";
      }
    }
  } else if (landmarks68 && landmarks68.length >= 68) {
    // 68-landmark structural fallback when MediaPipe WebGL is unavailable
    const dist68 = (i1: number, i2: number) =>
      Math.hypot(
        (landmarks68[i1].x - landmarks68[i2].x) * srcW,
        (landmarks68[i1].y - landmarks68[i2].y) * srcH
      );
    const cheekW = dist68(0, 16);
    const midCheekW = dist68(2, 14);
    const jawW = dist68(4, 12);
    const chinW = dist68(6, 10);
    // Estimate top of forehead above brows (19/24) to chin (8)
    const browY = (landmarks68[19].y + landmarks68[24].y) * 0.5;
    const faceH = Math.max(20, (landmarks68[8].y - browY) * srcH * 1.36);
    const noseW = dist68(31, 35);
    const noseL = dist68(27, 33);
    const mouthW = dist68(48, 54);
    const lipH = dist68(51, 57);
    const interEye = dist68(39, 42);
    const eyeW = (dist68(36, 39) + dist68(42, 45)) * 0.5;
    const eyeH = (dist68(37, 41) + dist68(44, 46)) * 0.5;

    if (cheekW > 20 && faceH > 20) {
      const widthRatio = cheekW / faceH;
      faceWidthScale = clampScale(widthRatio / 0.78, 0.86, 1.22);
      faceHeightScale = clampScale(0.78 / Math.max(0.45, widthRatio), 0.86, 1.18);
      cheekboneWidthScale = clampScale((midCheekW / cheekW) / 0.94, 0.88, 1.18);
      jawWidthScale = clampScale((jawW / cheekW) / 0.78, 0.84, 1.22);
      chinWidthScale = clampScale((chinW / Math.max(10, jawW)) / 0.48, 0.82, 1.22);
      noseWidthScale = clampScale((noseW / cheekW) / 0.24, 0.84, 1.24);
      noseLengthScale = clampScale((noseL / faceH) / 0.25, 0.84, 1.2);
      mouthWidthScale = clampScale((mouthW / cheekW) / 0.36, 0.84, 1.22);
      lipFullnessScale = clampScale((lipH / Math.max(10, mouthW)) / 0.32, 0.82, 1.28);
      eyeSizeScale = clampScale((eyeH / Math.max(6, eyeW)) / 0.32, 0.86, 1.24);
      eyeSpacingScale = clampScale((interEye / cheekW) / 0.24, 0.88, 1.16);

      if (faceWidthScale >= 1.08 && jawWidthScale >= 1.05) {
        faceShape = "square";
      } else if (faceWidthScale >= 1.07 && jawWidthScale < 1.05) {
        faceShape = "round";
      } else if (faceHeightScale >= 1.08 && faceWidthScale <= 0.96) {
        faceShape = "long";
      } else if (chinWidthScale <= 0.92 && cheekboneWidthScale >= 1.0) {
        faceShape = "heart";
      } else {
        faceShape = "oval";
      }
    }
  }

  // 7. Sample shirt/collar tone cleanly below the chin for bust matching
  const shirtSampleY = Math.min(0.97, chinBottom.y + faceNormH * 0.45);
  const shirtPixels = samplePatchPixels(data, targetW, targetH, chinBottom.x, shirtSampleY, 4);
  const shirtRgb = trimmedMedianRgb(shirtPixels, 0.2, 0.7) ?? [34, 62, 46];

  const realCapture = buildRealFaceCapture(source, srcW, srcH, box, lm);

  return {
    skinRgb,
    skinHex: rgbToHex(skinRgb),
    hairRgb,
    hairHex: rgbToHex(hairRgb),
    eyeRgb,
    eyeHex: rgbToHex(eyeRgb),
    lipRgb: harmonizedLip,
    lipHex: rgbToHex(harmonizedLip),
    shirtRgb,
    faceWidthScale,
    faceHeightScale,
    cheekboneWidthScale,
    jawWidthScale,
    chinWidthScale,
    foreheadHeightScale,
    noseWidthScale,
    noseLengthScale,
    mouthWidthScale,
    lipFullnessScale,
    eyeSizeScale,
    eyeSpacingScale,
    browThicknessScale,
    faceShape,
    hairStyle,
    hasMustache,
    beardDensity,
    hasBeard,
    hasGlasses,
    ...realCapture,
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
  const majorityValue = <T extends string>(pick: (p: UserAppearanceProfile) => T): T => {
    const counts = new Map<T, number>();
    for (const p of profiles) {
      const val = pick(p);
      counts.set(val, (counts.get(val) ?? 0) + 1);
    }
    let best = pick(profiles[0]);
    let bestCount = -1;
    counts.forEach((cnt, key) => {
      if (cnt > bestCount) {
        best = key;
        bestCount = cnt;
      }
    });
    return best;
  };
  const beardVotes = profiles.filter((p) => p.hasBeard).length;
  const mustacheVotes = profiles.filter((p) => p.hasMustache).length;
  const glassesVotes = profiles.filter((p) => p.hasGlasses).length;
  // Require strict majority (> 50%) so a single shadowed initial frame never forces a beard on clean-shaven faces
  const strictMajority = Math.floor(n / 2) + 1;
  const beardedProfiles = profiles.filter((p) => p.hasBeard);
  const aggHasBeard = beardedProfiles.length >= strictMajority;
  const aggHasMustache = mustacheVotes >= strictMajority;
  const aggBeardDensity: BeardDensity = aggHasBeard
    ? (() => {
        const counts = new Map<BeardDensity, number>();
        for (const bp of beardedProfiles) {
          const d = bp.beardDensity && bp.beardDensity !== "none" ? bp.beardDensity : "trimmed";
          counts.set(d, (counts.get(d) ?? 0) + 1);
        }
        let best: BeardDensity = "trimmed";
        let bestCount = -1;
        counts.forEach((cnt, key) => {
          if (cnt > bestCount) {
            best = key;
            bestCount = cnt;
          }
        });
        return best;
      })()
    : "none";
  // Pick the most centered frontal real-face texture capture from the scanned samples
  const realCaptures = profiles.filter((p) => p.realFaceImageUrl && p.realFaceLandmarks?.length);
  const chosenReal =
    realCaptures.length > 0 ? realCaptures[Math.floor(realCaptures.length / 2)] : undefined;
  const shirtSample = profiles.find((p) => p.shirtRgb)?.shirtRgb;

  return {
    skinRgb,
    skinHex: rgbToHex(skinRgb),
    hairRgb,
    hairHex: rgbToHex(hairRgb),
    eyeRgb,
    eyeHex: rgbToHex(eyeRgb),
    lipRgb,
    lipHex: rgbToHex(lipRgb),
    shirtRgb: shirtSample,
    faceWidthScale: avgNum((p) => p.faceWidthScale),
    faceHeightScale: avgNum((p) => p.faceHeightScale ?? 1.0),
    cheekboneWidthScale: avgNum((p) => p.cheekboneWidthScale ?? 1.0),
    jawWidthScale: avgNum((p) => p.jawWidthScale),
    chinWidthScale: avgNum((p) => p.chinWidthScale ?? 1.0),
    foreheadHeightScale: avgNum((p) => p.foreheadHeightScale ?? 1.0),
    noseWidthScale: avgNum((p) => p.noseWidthScale),
    noseLengthScale: avgNum((p) => p.noseLengthScale ?? 1.0),
    mouthWidthScale: avgNum((p) => p.mouthWidthScale),
    lipFullnessScale: avgNum((p) => p.lipFullnessScale ?? 1.0),
    eyeSizeScale: avgNum((p) => p.eyeSizeScale ?? 1.0),
    eyeSpacingScale: avgNum((p) => p.eyeSpacingScale ?? 1.0),
    browThicknessScale: avgNum((p) => p.browThicknessScale ?? 1.0),
    faceShape: majorityValue((p) => p.faceShape ?? "oval"),
    hairStyle: majorityValue((p) => p.hairStyle ?? "short-textured"),
    hasMustache: aggHasMustache,
    beardDensity: aggBeardDensity,
    hasBeard: aggHasBeard,
    hasGlasses: glassesVotes >= strictMajority,
    realFaceImageUrl: chosenReal?.realFaceImageUrl,
    realFaceLandmarks: chosenReal?.realFaceLandmarks,
  };
}

let detectDownscaleCanvas: HTMLCanvasElement | null = null;
let cachedWebGLSupport: boolean | null = null;

/**
 * Probes WebGL support ONCE and immediately releases the temporary probe context
 * so Chrome's active WebGL context pool is never leaked.
 */
export function canUseWebGL(): boolean {
  if (cachedWebGLSupport !== null) return cachedWebGLSupport;
  try {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl2") || c.getContext("webgl");
    if (!gl) {
      cachedWebGLSupport = false;
      return false;
    }
    cachedWebGLSupport = true;
    try {
      (gl as WebGLRenderingContext).getExtension("WEBGL_lose_context")?.loseContext();
    } catch {
      // Ignore extension errors
    }
    return true;
  } catch {
    cachedWebGLSupport = false;
    return false;
  }
}

export function isFaceApiCpuMode(): boolean {
  return true;
}

export async function getConfiguredFaceApi(): Promise<FaceApiModule> {
  if (!faceApiPromise) {
    faceApiPromise = (async () => {
      const fa = await import("@vladmandic/face-api");
      const tfAny = (fa as unknown as {
        tf?: {
          removeBackend?: (name: string) => void;
          setBackend?: (name: string) => Promise<boolean>;
          ready?: () => Promise<void>;
        };
      }).tf;
      if (tfAny) {
        try {
          tfAny.removeBackend?.("wasm");
        } catch {
          // Ignore if wasm backend wasn't registered
        }
        // Keep face-api on pure CPU (192x108 downscaled) so Three.js & MediaPipe keep 100% of Chrome's WebGL budget
        try {
          await tfAny.setBackend?.("cpu");
          await tfAny.ready?.();
        } catch {
          // Best-effort CPU fallback
        }
      }
      return fa;
    })();
  }
  return faceApiPromise;
}

export async function ensureFaceScannerLoaded(): Promise<FaceApiModule> {
  const faceapi = await getConfiguredFaceApi();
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

  // Fallback when tracker box is unavailable — draw to small 160px canvas so CPU stays snappy
  if (!detectDownscaleCanvas) {
    detectDownscaleCanvas = document.createElement("canvas");
  }
  const dw = 192;
  const dh = Math.max(108, Math.round((dw / Math.max(1, srcW)) * srcH));
  detectDownscaleCanvas.width = dw;
  detectDownscaleCanvas.height = dh;
  const dctx = detectDownscaleCanvas.getContext("2d");
  if (!dctx) return null;
  dctx.drawImage(source, 0, 0, dw, dh);

  const detection = await faceapi
    .detectSingleFace(
      detectDownscaleCanvas,
      new faceapi.TinyFaceDetectorOptions({ scoreThreshold: 0.28, inputSize: 160 })
    )
    .withAgeAndGender();

  if (!detection) return null;

  const b = detection.detection.box;
  return {
    gender: String(detection.gender).toLowerCase() === "male" ? "male" : "female",
    probability: Number(detection.genderProbability ?? 0.5),
    box: {
      x: Math.max(0, b.x / dw),
      y: Math.max(0, b.y / dh),
      width: Math.max(0.02, Math.min(1, b.width / dw)),
      height: Math.max(0.02, Math.min(1, b.height / dh)),
    },
  };
}
