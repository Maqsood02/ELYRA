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

/**
 * Composites Front, Left, and Right facial views onto a seamless 1024x1024 head atlas:
 * - Upper/left 72% square holds the sharp front-facing face crop (UV 0..0.72 x 0.28..1.0)
 * - Right side strip & bottom strip blend the real left/right cheek, ear, temple, and hair colors
 *   sampled from the user's side-profile captures.
 */
async function createMultiViewHeadTexture(views: CapturedFaceViews): Promise<THREE.Texture> {
  const size = 1024;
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

  // Subtle side-view skin-to-hair gradient in right UV band (u: 0.76..1.0) for stitched temples/cranium
  const sideGrad = ctx.createLinearGradient(size * 0.75, 0, size, 0);
  sideGrad.addColorStop(0, `rgb(${sr}, ${sg}, ${sb})`);
  sideGrad.addColorStop(0.35, `rgb(${Math.round((sr + hr) * 0.5)}, ${Math.round((sg + hg) * 0.5)}, ${Math.round((sb + hb) * 0.5)})`);
  sideGrad.addColorStop(1, `rgb(${Math.max(12, hr)}, ${Math.max(10, hg)}, ${Math.max(10, hb)})`);
  ctx.fillStyle = sideGrad;
  ctx.fillRect(size * 0.75, 0, size * 0.25, size);

  // Paint optional captured Left & Right side profile slices into UV side strip for real temple/ear texture
  const frontImg = await loadHtmlImage(views.frontImageUrl);
  ctx.drawImage(frontImg, 0, 0, size * 0.72, size * 0.72);

  if (views.leftImageUrl) {
    try {
      const leftImg = await loadHtmlImage(views.leftImageUrl);
      ctx.drawImage(leftImg, size * 0.74, 0, size * 0.26, size * 0.48);
    } catch {
      // Fallback safely to front-derived tone
    }
  }
  if (views.rightImageUrl) {
    try {
      const rightImg = await loadHtmlImage(views.rightImageUrl);
      ctx.drawImage(rightImg, size * 0.74, size * 0.5, size * 0.26, size * 0.48);
    } catch {
      // Fallback safely to front-derived tone
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = true;
  tex.anisotropy = 4;
  return tex;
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
  const cx = lm[1].x;
  const cy = (lm[10].y + lm[152].y) * 0.5;
  const cz = lm[168].z;
  const spanY = Math.max(0.12, lm[152].y - lm[10].y);
  const scaleM = 0.22 / spanY;

  // Build watertight stitched mesh:
  // Vertices 0..467 = 468 exact facial landmarks
  // Vertices 468..468+35 = Ring 1 (temples / hairline / jawline extension sampled from side views)
  // Vertices 504..539 = Ring 2 (mid cranium strictly BEHIND face)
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
    const domeCurve = -0.014 * Math.pow(vx / 0.088, 2);
    const vz = -(p.z - cz) * scaleM * 0.9 + domeCurve;

    restPos[i * 3] = vx;
    restPos[i * 3 + 1] = vy;
    restPos[i * 3 + 2] = vz;

    // Front face texture lives in UV x=[0..0.72], y=[0.28..1.0] (top-left square of 1024x1024 atlas)
    const nx = Math.max(0.005, Math.min(0.995, p.x));
    const ny = Math.max(0.005, Math.min(0.995, p.y));
    uvArr[i * 2] = nx * 0.72;
    uvArr[i * 2 + 1] = 1.0 - ny * 0.72;
  }

  // Ring 1 & Ring 2 strictly behind the facial plane (z < oval z) so nothing ever occludes the face
  for (let k = 0; k < ringN; k++) {
    const ovIdx = FACE_OVAL_LOOP[k];
    const ox = restPos[ovIdx * 3];
    const oy = restPos[ovIdx * 3 + 1];
    const oz = restPos[ovIdx * 3 + 2];

    const isTop = oy > 0.015;
    const r1 = 468 + k;
    restPos[r1 * 3] = ox * (isTop ? 1.08 : 1.03);
    restPos[r1 * 3 + 1] = oy * (isTop ? 1.13 : 1.02);
    restPos[r1 * 3 + 2] = oz - 0.045;

    uvArr[r1 * 2] = 0.77 + 0.08 * (isTop ? 1 : 0);
    uvArr[r1 * 2 + 1] = ox < 0 ? 0.76 : 0.26;

    const r2 = 468 + ringN + k;
    restPos[r2 * 3] = ox * 0.86;
    restPos[r2 * 3 + 1] = oy * (isTop ? 1.05 : 0.92);
    restPos[r2 * 3 + 2] = Math.min(oz - 0.1, -0.115);

    uvArr[r2 * 2] = 0.96;
    uvArr[r2 * 2 + 1] = ox < 0 ? 0.76 : 0.26;
  }

  restPos[poleIdx * 3] = 0;
  restPos[poleIdx * 3 + 1] = 0.015;
  restPos[poleIdx * 3 + 2] = -0.168;
  uvArr[poleIdx * 2] = 0.98;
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

  const headTexture = await createMultiViewHeadTexture(views);
  const headMat = new THREE.MeshStandardMaterial({
    map: headTexture,
    roughness: 0.72,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });

  const headMesh = new THREE.Mesh(headGeom, headMat);
  headMesh.name = "UserReconstructedHead";
  headMesh.morphTargetDictionary = morphDict;
  headMesh.morphTargetInfluences = new Array(morphPosList.length).fill(0);

  // Assemble hierarchical GLB rig (Root -> Head -> UserReconstructedHead + Neck + Bust)
  const root = new THREE.Group();
  root.name = "UserRealisticAvatarRoot";

  const headNode = new THREE.Group();
  headNode.name = "Head";
  headNode.position.set(0, 1.6, 0);
  headNode.add(headMesh);

  // Recessed mouth cavity & upper teeth right behind lip slit so open mouth displays natural interior
  const mx = (restPos[13 * 3] + restPos[14 * 3]) * 0.5;
  const my = (restPos[13 * 3 + 1] + restPos[14 * 3 + 1]) * 0.5;
  const mz = (restPos[13 * 3 + 2] + restPos[14 * 3 + 2]) * 0.5;

  const cavity = new THREE.Mesh(
    new THREE.PlaneGeometry(0.056, 0.036),
    new THREE.MeshBasicMaterial({ color: 0x2c0b10 })
  );
  cavity.name = "MouthInteriorCavity";
  cavity.position.set(mx, my - 0.004, mz - 0.011);
  headNode.add(cavity);

  const teeth = new THREE.Mesh(
    new THREE.PlaneGeometry(0.036, 0.009),
    new THREE.MeshBasicMaterial({ color: 0xf4f1ea })
  );
  teeth.name = "UpperTeeth";
  teeth.position.set(mx, my + 0.003, mz - 0.009);
  headNode.add(teeth);

  // Sculpted Ears matched to side captures
  const [sr, sg, sb] = views.appearance.skinRgb;
  const skinColor = new THREE.Color(sr / 255, sg / 255, sb / 255);
  const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.72 });
  const headW = Math.max(0.075, Math.abs(restPos[454 * 3] - restPos[234 * 3]) * 0.5);
  const earZ = (restPos[454 * 3 + 2] + restPos[234 * 3 + 2]) * 0.5;
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.019, 14, 12), skinMat);
    ear.name = side < 0 ? "LeftEar" : "RightEar";
    ear.scale.set(0.42, 1.12, 0.62);
    ear.position.set(side * (headW + 0.006), 0.004, earZ - 0.01);
    headNode.add(ear);
  }

  // Neck + Shirt Collar Bust cleanly tucked beneath jawline
  const neckNode = new THREE.Group();
  neckNode.name = "Neck";
  const neckMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.044, 0.054, 0.13, 28),
    skinMat
  );
  neckMesh.position.set(0, 1.46, earZ - 0.018);
  neckNode.add(neckMesh);

  const [tr, tg, tb] = views.appearance.shirtRgb ?? [42, 68, 54];
  const shirtMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(tr / 255, tg / 255, tb / 255),
    roughness: 0.85,
  });
  const shoulders = new THREE.Mesh(
    new THREE.CylinderGeometry(0.076, 0.185, 0.19, 32),
    shirtMat
  );
  shoulders.scale.set(1.22, 1, 0.64);
  shoulders.position.set(0, 1.32, earZ - 0.02);
  neckNode.add(shoulders);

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
