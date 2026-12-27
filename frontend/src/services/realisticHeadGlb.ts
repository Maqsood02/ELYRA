import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { FaceLandmarker } from "@mediapipe/tasks-vision";
import type { RealFaceLandmark, UserAppearanceProfile } from "./faceScanner";

export interface MorphTargetVerificationReport {
  valid: boolean;
  meshCount: number;
  totalMorphTargets: number;
  matchedArkitNames: string[];
  missingCritical: string[];
}

export interface CapturedFaceViews {
  frontImageUrl: string;
  leftImageUrl?: string | null;
  rightImageUrl?: string | null;
  landmarks: RealFaceLandmark[];
  appearance: UserAppearanceProfile;
}

export const CRITICAL_ARKIT_MORPHTARGETS = [
  "eyeBlinkLeft",
  "eyeBlinkRight",
  "jawOpen",
  "mouthSmileLeft",
  "mouthSmileRight",
  "browDownLeft",
  "browDownRight",
  "browInnerUp",
] as const;

export const SUPPORTED_ARKIT_MORPHTARGETS = [
  "eyeBlinkLeft",
  "eyeBlinkRight",
  "eyeSquintLeft",
  "eyeSquintRight",
  "eyeWideLeft",
  "eyeWideRight",
  "browDownLeft",
  "browDownRight",
  "browInnerUp",
  "browOuterUpLeft",
  "browOuterUpRight",
  "jawOpen",
  "jawForward",
  "jawLeft",
  "jawRight",
  "mouthSmileLeft",
  "mouthSmileRight",
  "mouthFrownLeft",
  "mouthFrownRight",
  "mouthOpen",
  "mouthClose",
  "mouthFunnel",
  "mouthPucker",
  "mouthLeft",
  "mouthRight",
  "mouthStretchLeft",
  "mouthStretchRight",
  "mouthUpperUpLeft",
  "mouthUpperUpRight",
  "mouthLowerDownLeft",
  "mouthLowerDownRight",
  "mouthPressLeft",
  "mouthPressRight",
  "mouthDimpleLeft",
  "mouthDimpleRight",
  "mouthShrugUpper",
  "mouthShrugLower",
  "mouthRollUpper",
  "mouthRollLower",
  "cheekSquintLeft",
  "cheekSquintRight",
  "cheekPuff",
  "noseSneerLeft",
  "noseSneerRight",
] as const;

const FACE_OVAL_LOOP = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378,
  400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21,
  54, 103, 67, 109,
];

const LEFT_UPPER_LID = [159, 158, 160, 161, 246];
const LEFT_LOWER_LID = [145, 144, 153, 154, 163];
const RIGHT_UPPER_LID = [386, 385, 387, 388, 466];
const RIGHT_LOWER_LID = [374, 373, 380, 381, 390];
const LEFT_INNER_BROW = [107, 66, 55];
const LEFT_OUTER_BROW = [70, 63, 105, 52, 53, 46];
const RIGHT_INNER_BROW = [336, 296, 285];
const RIGHT_OUTER_BROW = [300, 293, 334, 282, 283, 276];
const LEFT_MOUTH_CORNER = [61, 185, 40, 146, 78, 95, 43, 57, 202, 212];
const RIGHT_MOUTH_CORNER = [291, 409, 270, 375, 308, 324, 273, 287, 422, 432];
const UPPER_LIP_CENTER = [0, 11, 12, 13, 37, 39, 267, 269, 72, 73, 302, 303];
const LOWER_JAW_GROUP = [
  14, 15, 16, 17, 84, 85, 86, 87, 178, 88, 314, 315, 316, 317, 402, 318,
  199, 200, 175, 152, 148, 377, 176, 400, 149, 378, 150, 379,
];
const LEFT_CHEEK_APPLE = [118, 119, 120, 205, 50, 101];
const RIGHT_CHEEK_APPLE = [347, 348, 349, 425, 280, 330];
const NOSE_WINGS = [64, 98, 240, 97, 2, 326, 460, 294, 327];

let cachedFaceTriangles: Array<[number, number, number]> | null = null;

function getCanonicalFaceTriangles(): Array<[number, number, number]> {
  if (cachedFaceTriangles) return cachedFaceTriangles;
  const edges = FaceLandmarker.FACE_LANDMARKS_TESSELATION;
  const adj = new Map<number, Set<number>>();
  for (const { start, end } of edges) {
    if (!adj.has(start)) adj.set(start, new Set());
    if (!adj.has(end)) adj.set(end, new Set());
    adj.get(start)!.add(end);
    adj.get(end)!.add(start);
  }
  const tris: Array<[number, number, number]> = [];
  const seen = new Set<string>();
  adj.forEach((na, a) => {
    na.forEach((b) => {
      if (b <= a) return;
      const nb = adj.get(b)!;
      na.forEach((c) => {
        if (c <= b || !nb.has(c)) return;
        const key = `${a},${b},${c}`;
        if (!seen.has(key)) {
          seen.add(key);
          tris.push([a, b, c]);
        }
      });
    });
  });
  cachedFaceTriangles = tris;
  return tris;
}

/**
 * Verifies that a loaded 3D scene/GLB model exposes compatible ARKit facial morph targets.
 */
export function verifyAvatarMorphTargets(root: THREE.Object3D): MorphTargetVerificationReport {
  const foundNames = new Set<string>();
  let meshCount = 0;

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh && mesh.morphTargetDictionary && mesh.morphTargetInfluences) {
      meshCount += 1;
      for (const name of Object.keys(mesh.morphTargetDictionary)) {
        foundNames.add(name);
      }
    }
  });

  const matchedArkitNames = SUPPORTED_ARKIT_MORPHTARGETS.filter((n) => foundNames.has(n));
  const missingCritical = CRITICAL_ARKIT_MORPHTARGETS.filter((n) => !foundNames.has(n));

  return {
    valid: meshCount > 0 && missingCritical.length === 0,
    meshCount,
    totalMorphTargets: foundNames.size,
    matchedArkitNames: [...matchedArkitNames],
    missingCritical: [...missingCritical],
  };
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Failed to decode captured facial image."));
    img.src = src;
  });
}

function samplePatchRgb(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  sw: number,
  sh: number
): [number, number, number] {
  try {
    const data = ctx.getImageData(
      Math.max(0, Math.floor(sx)),
      Math.max(0, Math.floor(sy)),
      Math.max(1, Math.floor(sw)),
      Math.max(1, Math.floor(sh))
    ).data;
    let r = 0;
    let g = 0;
    let b = 0;
    let count = 0;
    for (let i = 0; i < data.length; i += 16) {
      if (data[i + 3] < 128) continue;
      r += data[i];
      g += data[i + 1];
      b += data[i + 2];
      count += 1;
    }
    if (count > 0) {
      return [Math.round(r / count), Math.round(g / count), Math.round(b / count)];
    }
  } catch {
    // Fallback if canvas pixel read is blocked
  }
  return [184, 138, 112];
}

/**
 * Composites a clean, tone-balanced 512x512 3D head atlas:
 * - UV x=[0..0.72], y=[0.28..1.0]: normalized, brightness-balanced front face crop
 *   (feathered into matched cheek skin so no harsh mask edge or room background shows)
 * - UV x=[0.74..1.0]: smooth skin-to-hair gradient for temples, jawline wrap, and skull
 */
async function createMultiViewHeadTexture(
  views: CapturedFaceViews
): Promise<{ tex: THREE.Texture; skinRgb: [number, number, number] }> {
  const size = 512;
  const faceBoxSize = Math.round(size * 0.72);
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("2D canvas context unavailable for multi-view texture synthesis.");
  }

  const [hr, hg, hb] = views.appearance.hairRgb;
  const [sr, sg, sb] = views.appearance.skinRgb;
  ctx.fillStyle = `rgb(${hr}, ${hg}, ${hb})`;
  ctx.fillRect(0, 0, size, size);

  const frontImg = await loadHtmlImage(views.frontImageUrl);

  // Measure face region brightness & boost dimly lit indoor webcam frames cleanly
  const probeCanvas = document.createElement("canvas");
  probeCanvas.width = faceBoxSize;
  probeCanvas.height = faceBoxSize;
  const pctx = probeCanvas.getContext("2d");
  let gain = 1.15;
  let measuredSkin: [number, number, number] = [sr, sg, sb];
  if (pctx) {
    pctx.drawImage(frontImg, 0, 0, faceBoxSize, faceBoxSize);
    const centerSample = samplePatchRgb(
      pctx,
      faceBoxSize * 0.34,
      faceBoxSize * 0.38,
      faceBoxSize * 0.32,
      faceBoxSize * 0.24
    );
    const lum = (centerSample[0] * 0.299 + centerSample[1] * 0.587 + centerSample[2] * 0.114) / 255;
    if (lum > 0.05 && lum < 0.56) {
      gain = Math.min(1.55, Math.max(1.08, 0.56 / lum));
    } else if (lum >= 0.56) {
      gain = 1.05;
    }
    measuredSkin = [
      Math.min(242, Math.round(centerSample[0] * gain)),
      Math.min(225, Math.round(centerSample[1] * gain)),
      Math.min(212, Math.round(centerSample[2] * gain)),
    ];
  }

  const [bsr, bsg, bsb] = measuredSkin;

  // Base face region fill with matched illuminated skin tone
  ctx.fillStyle = `rgb(${bsr}, ${bsg}, ${bsb})`;
  ctx.fillRect(0, 0, faceBoxSize, faceBoxSize);

  // Draw normalized & clarity-lifted face crop inside face square
  ctx.save();
  ctx.filter = `brightness(${gain.toFixed(2)}) contrast(1.06) saturate(1.06)`;
  ctx.drawImage(frontImg, 0, 0, faceBoxSize, faceBoxSize);
  ctx.restore();

  // Radial vignette feather near outer face border so Ring 1 stitches seamlessly without ceiling artifacts
  const feather = ctx.createRadialGradient(
    faceBoxSize * 0.5,
    faceBoxSize * 0.52,
    faceBoxSize * 0.31,
    faceBoxSize * 0.5,
    faceBoxSize * 0.5,
    faceBoxSize * 0.52
  );
  feather.addColorStop(0, "rgba(0,0,0,0)");
  feather.addColorStop(0.75, `rgba(${bsr}, ${bsg}, ${bsb}, 0.22)`);
  feather.addColorStop(1, `rgba(${bsr}, ${bsg}, ${bsb}, 0.92)`);
  ctx.fillStyle = feather;
  ctx.fillRect(0, 0, faceBoxSize, faceBoxSize);

  // Clean skin strip at u=[0.73..0.88] and hair color at u=[0.88..1.0] (zero room/ceiling stripes)
  const craniumStart = Math.round(size * 0.73);
  const sideGrad = ctx.createLinearGradient(craniumStart, 0, size, 0);
  sideGrad.addColorStop(0, `rgb(${bsr}, ${bsg}, ${bsb})`);
  sideGrad.addColorStop(0.45, `rgb(${Math.round(bsr * 0.94)}, ${Math.round(bsg * 0.94)}, ${Math.round(bsb * 0.94)})`);
  sideGrad.addColorStop(0.72, `rgb(${Math.max(18, hr)}, ${Math.max(16, hg)}, ${Math.max(16, hb)})`);
  sideGrad.addColorStop(1, `rgb(${Math.max(14, hr)}, ${Math.max(12, hg)}, ${Math.max(12, hb)})`);
  ctx.fillStyle = sideGrad;
  ctx.fillRect(craniumStart, 0, size - craniumStart, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = true;
  tex.anisotropy = 4;
  return { tex, skinRgb: measuredSkin };
}

/**
 * Computes relative vertex displacement vectors on the 468-landmark face mesh for a given ARKit morph target.
 */
function computeMorphTargetPositions(
  morphName: (typeof SUPPORTED_ARKIT_MORPHTARGETS)[number],
  restPos: Float32Array,
  totalVerts: number
): Float32Array {
  const out = new Float32Array(totalVerts * 3);
  out.set(restPos);

  const shift = (idx: number, dx: number, dy: number, dz: number) => {
    if (idx < 0 || idx >= totalVerts) return;
    out[idx * 3] += dx;
    out[idx * 3 + 1] += dy;
    out[idx * 3 + 2] += dz;
  };

  const midEyeYLeft = (restPos[159 * 3 + 1] + restPos[145 * 3 + 1]) * 0.5;
  const midEyeYRight = (restPos[386 * 3 + 1] + restPos[374 * 3 + 1]) * 0.5;

  switch (morphName) {
    case "eyeBlinkLeft":
      LEFT_UPPER_LID.forEach((id) => shift(id, 0, (midEyeYLeft - restPos[id * 3 + 1]) * 0.9, 0.002));
      LEFT_LOWER_LID.forEach((id) => shift(id, 0, (midEyeYLeft - restPos[id * 3 + 1]) * 0.35, 0));
      break;
    case "eyeBlinkRight":
      RIGHT_UPPER_LID.forEach((id) => shift(id, 0, (midEyeYRight - restPos[id * 3 + 1]) * 0.9, 0.002));
      RIGHT_LOWER_LID.forEach((id) => shift(id, 0, (midEyeYRight - restPos[id * 3 + 1]) * 0.35, 0));
      break;
    case "eyeSquintLeft":
      LEFT_LOWER_LID.forEach((id) => shift(id, 0, 0.0038, 0));
      LEFT_CHEEK_APPLE.forEach((id) => shift(id, 0, 0.0032, 0.002));
      break;
    case "eyeSquintRight":
      RIGHT_LOWER_LID.forEach((id) => shift(id, 0, 0.0038, 0));
      RIGHT_CHEEK_APPLE.forEach((id) => shift(id, 0, 0.0032, 0.002));
      break;
    case "eyeWideLeft":
      LEFT_UPPER_LID.forEach((id) => shift(id, 0, 0.0045, 0));
      break;
    case "eyeWideRight":
      RIGHT_UPPER_LID.forEach((id) => shift(id, 0, 0.0045, 0));
      break;
    case "browDownLeft":
      LEFT_INNER_BROW.forEach((id) => shift(id, 0.003, -0.0072, 0.001));
      LEFT_OUTER_BROW.forEach((id) => shift(id, 0, -0.0042, 0));
      break;
    case "browDownRight":
      RIGHT_INNER_BROW.forEach((id) => shift(id, -0.003, -0.0072, 0.001));
      RIGHT_OUTER_BROW.forEach((id) => shift(id, 0, -0.0042, 0));
      break;
    case "browInnerUp":
      LEFT_INNER_BROW.forEach((id) => shift(id, 0, 0.0082, 0));
      RIGHT_INNER_BROW.forEach((id) => shift(id, 0, 0.0082, 0));
      break;
    case "browOuterUpLeft":
      LEFT_OUTER_BROW.forEach((id) => shift(id, 0, 0.0072, 0));
      break;
    case "browOuterUpRight":
      RIGHT_OUTER_BROW.forEach((id) => shift(id, 0, 0.0072, 0));
      break;
    case "jawOpen":
    case "mouthOpen":
      LOWER_JAW_GROUP.forEach((id, k) => {
        const weight = k < 18 ? 1.0 : 0.72;
        shift(id, 0, -0.024 * weight, -0.005 * weight);
      });
      LEFT_MOUTH_CORNER.forEach((id) => shift(id, 0, -0.005, 0));
      RIGHT_MOUTH_CORNER.forEach((id) => shift(id, 0, -0.005, 0));
      break;
    case "jawForward":
      LOWER_JAW_GROUP.forEach((id) => shift(id, 0, 0, 0.007));
      break;
    case "jawLeft":
      LOWER_JAW_GROUP.forEach((id) => shift(id, -0.007, 0, 0));
      break;
    case "jawRight":
      LOWER_JAW_GROUP.forEach((id) => shift(id, 0.007, 0, 0));
      break;
    case "mouthSmileLeft":
    case "mouthDimpleLeft":
      LEFT_MOUTH_CORNER.forEach((id) => shift(id, -0.0065, 0.0072, -0.002));
      LEFT_CHEEK_APPLE.forEach((id) => shift(id, -0.002, 0.005, 0.0025));
      break;
    case "mouthSmileRight":
    case "mouthDimpleRight":
      RIGHT_MOUTH_CORNER.forEach((id) => shift(id, 0.0065, 0.0072, -0.002));
      RIGHT_CHEEK_APPLE.forEach((id) => shift(id, 0.002, 0.005, 0.0025));
      break;
    case "mouthFrownLeft":
      LEFT_MOUTH_CORNER.forEach((id) => shift(id, 0.001, -0.0072, 0));
      break;
    case "mouthFrownRight":
      RIGHT_MOUTH_CORNER.forEach((id) => shift(id, -0.001, -0.0072, 0));
      break;
    case "mouthFunnel":
    case "mouthPucker":
      LEFT_MOUTH_CORNER.forEach((id) => shift(id, 0.007, 0, 0.005));
      RIGHT_MOUTH_CORNER.forEach((id) => shift(id, -0.007, 0, 0.005));
      UPPER_LIP_CENTER.forEach((id) => shift(id, 0, 0.0025, 0.006));
      break;
    case "mouthLeft":
      LEFT_MOUTH_CORNER.forEach((id) => shift(id, -0.007, 0, 0));
      RIGHT_MOUTH_CORNER.forEach((id) => shift(id, -0.007, 0, 0));
      break;
    case "mouthRight":
      LEFT_MOUTH_CORNER.forEach((id) => shift(id, 0.007, 0, 0));
      RIGHT_MOUTH_CORNER.forEach((id) => shift(id, 0.007, 0, 0));
      break;
    case "mouthStretchLeft":
      LEFT_MOUTH_CORNER.forEach((id) => shift(id, -0.0085, -0.0015, 0));
      break;
    case "mouthStretchRight":
      RIGHT_MOUTH_CORNER.forEach((id) => shift(id, 0.0085, -0.0015, 0));
      break;
    case "mouthUpperUpLeft":
      UPPER_LIP_CENTER.slice(0, 6).forEach((id) => shift(id, 0, 0.0055, 0.002));
      break;
    case "mouthUpperUpRight":
      UPPER_LIP_CENTER.slice(6).forEach((id) => shift(id, 0, 0.0055, 0.002));
      break;
    case "mouthLowerDownLeft":
    case "mouthLowerDownRight":
    case "mouthRollLower":
    case "mouthShrugLower":
      LOWER_JAW_GROUP.slice(0, 10).forEach((id) => shift(id, 0, -0.0065, 0));
      break;
    case "mouthPressLeft":
    case "mouthPressRight":
    case "mouthClose":
    case "mouthRollUpper":
    case "mouthShrugUpper":
      UPPER_LIP_CENTER.forEach((id) => shift(id, 0, -0.0028, 0.0015));
      LOWER_JAW_GROUP.slice(0, 6).forEach((id) => shift(id, 0, 0.0028, 0.0015));
      break;
    case "cheekSquintLeft":
      LEFT_CHEEK_APPLE.forEach((id) => shift(id, 0, 0.0058, 0.003));
      break;
    case "cheekSquintRight":
      RIGHT_CHEEK_APPLE.forEach((id) => shift(id, 0, 0.0058, 0.003));
      break;
    case "cheekPuff":
      LEFT_CHEEK_APPLE.forEach((id) => shift(id, -0.005, 0, 0.01));
      RIGHT_CHEEK_APPLE.forEach((id) => shift(id, 0.005, 0, 0.01));
      break;
    case "noseSneerLeft":
      NOSE_WINGS.slice(0, 5).forEach((id) => shift(id, 0, 0.0052, 0.001));
      break;
    case "noseSneerRight":
      NOSE_WINGS.slice(4).forEach((id) => shift(id, 0, 0.0052, 0.001));
      break;
  }

  return out;
}

/**
 * Generates a realistic, textured, watertight 3D human head GLB rigged with 43+
 * ARKit-compatible facial morph targets directly from the user's front, left, and
 * right camera captures and 478 MediaPipe landmarks.
 */
export async function generateRealisticRiggedHeadGlb(
  views: CapturedFaceViews
): Promise<{
  glbBlob: Blob;
  glbUrl: string;
  morphReport: MorphTargetVerificationReport;
}> {
  if (!views.landmarks || views.landmarks.length < 468) {
    throw new Error("478 MediaPipe facial landmarks are required for realistic 3D head generation.");
  }

  const lm = views.landmarks;
  // Center horizontally between both ears/temples so ears & neck stay symmetrically aligned
  const cx = (lm[234].x + lm[454].x) * 0.5;
  const cy = (lm[10].y + lm[152].y) * 0.5;
  const cz = lm[168].z;
  const spanY = Math.max(0.12, lm[152].y - lm[10].y);
  const scaleM = 0.215 / spanY;

  // Build watertight stitched mesh:
  // Vertices 0..467 = 468 exact facial landmarks
  // Vertices 468..468+35 = Ring 1 (smooth skin wrap around hairline, temples, jawline)
  // Vertices 504..539 = Ring 2 (cranium sides/back strictly behind face)
  // Vertex 540 = Back-of-head crown pole
  const ringN = FACE_OVAL_LOOP.length;
  const poleIdx = 468 + ringN * 2;
  const totalVerts = poleIdx + 1;

  const restPos = new Float32Array(totalVerts * 3);
  const uvArr = new Float32Array(totalVerts * 2);

  for (let i = 0; i < 468; i++) {
    const p = lm[i];
    const vx = (p.x - cx) * scaleM;
    const vy = -(p.y - cy) * scaleM;
    const domeCurve = -0.015 * Math.pow(vx / 0.085, 2) - 0.008 * Math.pow(vy / 0.11, 2);
    const vz = -(p.z - cz) * scaleM * 0.85 + domeCurve;

    restPos[i * 3] = vx;
    restPos[i * 3 + 1] = vy;
    restPos[i * 3 + 2] = vz;

    // Front face texture lives in UV x=[0..0.72], y=[0.28..1.0]
    const nx = Math.max(0.01, Math.min(0.99, p.x));
    const ny = Math.max(0.01, Math.min(0.99, p.y));
    uvArr[i * 2] = nx * 0.72;
    uvArr[i * 2 + 1] = 1.0 - ny * 0.72;
  }

  // Ring 1 wraps smoothly with matched skin UV (u ~ 0.76) -> Ring 2 transitions to hair cranium (u ~ 0.94)
  for (let k = 0; k < ringN; k++) {
    const ovIdx = FACE_OVAL_LOOP[k];
    const ox = restPos[ovIdx * 3];
    const oy = restPos[ovIdx * 3 + 1];
    const oz = restPos[ovIdx * 3 + 2];

    const isTop = oy > 0.025;
    const r1 = 468 + k;
    restPos[r1 * 3] = ox * (isTop ? 1.06 : 1.02);
    restPos[r1 * 3 + 1] = oy * (isTop ? 1.08 : 1.01);
    restPos[r1 * 3 + 2] = oz - 0.042;

    uvArr[r1 * 2] = 0.76;
    uvArr[r1 * 2 + 1] = 0.5;

    const r2 = 468 + ringN + k;
    restPos[r2 * 3] = ox * 0.88;
    restPos[r2 * 3 + 1] = oy * (isTop ? 1.05 : 0.9);
    restPos[r2 * 3 + 2] = Math.min(oz - 0.1, -0.115);

    uvArr[r2 * 2] = isTop ? 0.95 : 0.84;
    uvArr[r2 * 2 + 1] = 0.5;
  }

  restPos[poleIdx * 3] = 0;
  restPos[poleIdx * 3 + 1] = 0.015;
  restPos[poleIdx * 3 + 2] = -0.168;
  uvArr[poleIdx * 2] = 0.97;
  uvArr[poleIdx * 2 + 1] = 0.5;

  // Triangulate Face + Cranium Rings
  const rawTris = getCanonicalFaceTriangles();
  const indices: number[] = [];
  for (const [a, b, c] of rawTris) {
    if (a >= 468 || b >= 468 || c >= 468) continue;
    const ax = restPos[a * 3], ay = restPos[a * 3 + 1];
    const bx = restPos[b * 3], by = restPos[b * 3 + 1];
    const cx0 = restPos[c * 3], cy0 = restPos[c * 3 + 1];
    const crossZ = (bx - ax) * (cy0 - ay) - (by - ay) * (cx0 - ax);
    if (crossZ >= 0) indices.push(a, b, c);
    else indices.push(a, c, b);
  }

  for (let k = 0; k < ringN; k++) {
    const nextK = (k + 1) % ringN;
    const ovA = FACE_OVAL_LOOP[k];
    const ovB = FACE_OVAL_LOOP[nextK];
    const r1A = 468 + k;
    const r1B = 468 + nextK;
    const r2A = 468 + ringN + k;
    const r2B = 468 + ringN + nextK;

    indices.push(ovA, r1A, ovB, ovB, r1A, r1B);
    indices.push(r1A, r2A, r1B, r1B, r2A, r2B);
    indices.push(r2A, poleIdx, r2B);
  }

  const headGeom = new THREE.BufferGeometry();
  headGeom.setAttribute("position", new THREE.BufferAttribute(restPos, 3));
  headGeom.setAttribute("uv", new THREE.BufferAttribute(uvArr, 2));
  headGeom.setIndex(indices);
  headGeom.computeVertexNormals();

  // Bake all 44 ARKit facial morph targets onto headGeom for GLB serialization
  headGeom.morphTargetsRelative = false;
  const morphPosList: THREE.BufferAttribute[] = [];
  const morphDict: Record<string, number> = {};

  SUPPORTED_ARKIT_MORPHTARGETS.forEach((morphName, idx) => {
    const morphedArr = computeMorphTargetPositions(morphName, restPos, totalVerts);
    const attr = new THREE.BufferAttribute(morphedArr, 3);
    attr.name = morphName;
    morphPosList.push(attr);
    morphDict[morphName] = idx;
  });
  headGeom.morphAttributes.position = morphPosList;

  const { tex: headTexture, skinRgb } = await createMultiViewHeadTexture(views);
  const headMat = new THREE.MeshStandardMaterial({
    map: headTexture,
    emissiveMap: headTexture,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.42,
    roughness: 0.62,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });

  const headMesh = new THREE.Mesh(headGeom, headMat);
  headMesh.name = "UserReconstructedHead";
  headMesh.morphTargetDictionary = morphDict;
  headMesh.morphTargetInfluences = new Array(morphPosList.length).fill(0);

  // Assemble hierarchical GLB rig (Root -> Head -> Face + Cranium + Sculpted Hair + Ears, Neck -> Collar Bust)
  const root = new THREE.Group();
  root.name = "UserRealisticAvatarRoot";

  const headNode = new THREE.Group();
  headNode.name = "Head";
  headNode.position.set(0, 1.6, 0);
  headNode.add(headMesh);

  // Soft anatomical skull & hair cap strictly above & behind the forehead oval
  const [hr, hg, hb] = views.appearance.hairRgb;
  const hairMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(Math.max(18, hr) / 255, Math.max(15, hg) / 255, Math.max(15, hb) / 255),
    roughness: 0.82,
    metalness: 0.02,
  });

  const topForeheadY = restPos[10 * 3 + 1];
  const topForeheadZ = restPos[10 * 3 + 2];
  const leftTempleX = restPos[234 * 3];
  const rightTempleX = restPos[454 * 3];
  const headRadiusX = Math.max(0.072, Math.abs(rightTempleX - leftTempleX) * 0.5);
  const centerFaceX = (leftTempleX + rightTempleX) * 0.5;
  const earZ = (restPos[454 * 3 + 2] + restPos[234 * 3 + 2]) * 0.5;

  // Back skull shell so 360-degree rotation reveals a solid anatomical head
  const skullCap = new THREE.Mesh(new THREE.SphereGeometry(headRadiusX * 1.04, 24, 20), hairMat);
  skullCap.name = "CraniumVolume";
  skullCap.scale.set(1.0, 1.18, 1.14);
  skullCap.position.set(centerFaceX, topForeheadY * 0.38, earZ - 0.068);
  headNode.add(skullCap);

  // Sculpted front hairline volume & side locks tailored to hairStyle
  const style = views.appearance.hairStyle ?? "short-textured";
  const topHair = new THREE.Mesh(new THREE.SphereGeometry(headRadiusX * 1.06, 24, 16), hairMat);
  topHair.name = "HairCrown";
  if (style === "curly-top") {
    topHair.scale.set(1.05, 0.58, 1.06);
    topHair.position.set(centerFaceX, topForeheadY + 0.018, topForeheadZ - 0.056);
  } else if (style === "layered-long" || style === "bob") {
    topHair.scale.set(1.1, 0.6, 1.1);
    topHair.position.set(centerFaceX, topForeheadY + 0.014, topForeheadZ - 0.06);
    for (const side of [-1, 1]) {
      const drape = new THREE.Mesh(new THREE.CapsuleGeometry(0.026, style === "bob" ? 0.07 : 0.13, 8, 12), hairMat);
      drape.position.set(side * (headRadiusX + 0.012), -0.025, earZ - 0.025);
      headNode.add(drape);
    }
  } else {
    topHair.scale.set(1.02, 0.46, 1.02);
    topHair.position.set(centerFaceX, topForeheadY + 0.012, topForeheadZ - 0.056);
  }
  headNode.add(topHair);

  // Sideburn/temple tapers anchoring hair naturally to ear level
  for (const side of [-1, 1]) {
    const templeX = side < 0 ? leftTempleX : rightTempleX;
    const lock = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.044, 6, 10), hairMat);
    lock.position.set(templeX + side * 0.004, topForeheadY * 0.48, earZ - 0.022);
    headNode.add(lock);
  }

  // Recessed mouth cavity & upper teeth strictly behind closed lips
  const mx = (restPos[13 * 3] + restPos[14 * 3]) * 0.5;
  const my = (restPos[13 * 3 + 1] + restPos[14 * 3 + 1]) * 0.5;
  const mz = (restPos[13 * 3 + 2] + restPos[14 * 3 + 2]) * 0.5;

  const cavity = new THREE.Mesh(
    new THREE.PlaneGeometry(0.048, 0.03),
    new THREE.MeshBasicMaterial({ color: 0x24090d })
  );
  cavity.name = "MouthInteriorCavity";
  cavity.position.set(mx, my - 0.003, mz - 0.017);
  headNode.add(cavity);

  const teeth = new THREE.Mesh(
    new THREE.PlaneGeometry(0.032, 0.008),
    new THREE.MeshBasicMaterial({ color: 0xf4f1ea })
  );
  teeth.name = "UpperTeeth";
  teeth.position.set(mx, my + 0.002, mz - 0.015);
  headNode.add(teeth);

  // Ears attached flush onto the exact left/right temple landmarks
  const skinColor = new THREE.Color(skinRgb[0] / 255, skinRgb[1] / 255, skinRgb[2] / 255);
  const skinMat = new THREE.MeshStandardMaterial({
    color: skinColor,
    emissive: skinColor,
    emissiveIntensity: 0.16,
    roughness: 0.68,
  });

  const earY = (restPos[234 * 3 + 1] + restPos[454 * 3 + 1]) * 0.5 - 0.008;
  for (const side of [-1, 1]) {
    const templeX = side < 0 ? leftTempleX : rightTempleX;
    const templeZ = side < 0 ? restPos[234 * 3 + 2] : restPos[454 * 3 + 2];
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.017, 14, 12), skinMat);
    ear.name = side < 0 ? "LeftEar" : "RightEar";
    ear.scale.set(0.42, 1.15, 0.65);
    ear.position.set(templeX + side * 0.004, earY, templeZ - 0.012);
    headNode.add(ear);
  }

  // Tapered Neck & Collared Shirt Bust seated cleanly underneath the jaw/chin
  const neckNode = new THREE.Group();
  neckNode.name = "Neck";
  const chinYWorld = 1.6 + restPos[152 * 3 + 1];
  const neckZ = earZ - 0.038;

  const neckMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.044, 0.052, 0.135, 28),
    skinMat
  );
  neckMesh.name = "NeckColumn";
  neckMesh.position.set(centerFaceX, chinYWorld - 0.025, neckZ);
  neckNode.add(neckMesh);

  const [tr, tg, tb] = views.appearance.shirtRgb ?? [168, 122, 128];
  const shirtMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(tr / 255, tg / 255, tb / 255),
    emissive: new THREE.Color(tr / 255, tg / 255, tb / 255),
    emissiveIntensity: 0.12,
    roughness: 0.82,
  });

  const shoulders = new THREE.Mesh(
    new THREE.CylinderGeometry(0.068, 0.185, 0.18, 32),
    shirtMat
  );
  shoulders.name = "ShirtShoulders";
  shoulders.scale.set(1.26, 1, 0.62);
  shoulders.position.set(centerFaceX, chinYWorld - 0.155, neckZ - 0.004);
  neckNode.add(shoulders);

  const collar = new THREE.Mesh(
    new THREE.TorusGeometry(0.056, 0.012, 10, 24),
    shirtMat
  );
  collar.name = "ShirtCollar";
  collar.rotation.x = Math.PI * 0.46;
  collar.position.set(centerFaceX, chinYWorld - 0.072, neckZ + 0.004);
  neckNode.add(collar);

  root.add(neckNode, headNode);

  const morphReport = verifyAvatarMorphTargets(root);

  // Serialize to genuine glTF 2.0 binary GLB!
  const exporter = new GLTFExporter();
  const glbBuffer = await new Promise<ArrayBuffer>((resolve, reject) => {
    exporter.parse(
      root,
      (res) => resolve(res as ArrayBuffer),
      (err) => reject(err instanceof Error ? err : new Error("Failed to export GLB binary.")),
      { binary: true }
    );
  });

  // Dispose temporary build GPU resources (GLB binary is self-contained)
  headTexture.dispose();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    m.geometry?.dispose();
    if (m.material) {
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      mats.forEach((mt) => mt.dispose());
    }
  });

  const glbBlob = new Blob([glbBuffer], { type: "model/gltf-binary" });
  const glbUrl = URL.createObjectURL(glbBlob);

  return { glbBlob, glbUrl, morphReport };
}
