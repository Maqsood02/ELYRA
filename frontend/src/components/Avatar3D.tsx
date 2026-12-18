import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { FaceLandmarker } from "@mediapipe/tasks-vision";
import type { EmotionClass, PredictedExpression } from "../types/elyra";
import type {
  AvatarHairStyle,
  BeardDensity,
  RealFaceLandmark,
  RgbColor,
  UserAppearanceProfile,
} from "../services/faceScanner";
import type { LiveFaceReaction } from "../hooks/useFaceTracking";

export type AvatarGender = "female" | "male";

export interface Avatar3DProps {
  expression: PredictedExpression;
  gender?: AvatarGender;
  probabilities?: Partial<Record<EmotionClass, number>>;
  confidence?: number;
  uncertain?: boolean;
  lightingPreset?: "botanical" | "studio" | "rim";
  customGlbUrl?: string;
  appearance?: UserAppearanceProfile;
  liveReactionGetter?: () => LiveFaceReaction | null;
  showGlasses?: boolean;
  showBeardOverride?: boolean;
  hairStyleOverride?: AvatarHairStyle;
  className?: string;
}

type MaterialRole =
  | "male_head"
  | "male_body"
  | "male_eye"
  | "female_skin"
  | "female_body"
  | "female_hair"
  | "female_eye";

interface CustomizableMaterialEntry {
  role: MaterialRole;
  material: THREE.MeshStandardMaterial;
  originalMap: THREE.Texture | null;
  generatedMap: THREE.CanvasTexture | null;
  originalNormalScale: THREE.Vector2;
  originalRoughness: number;
}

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

interface RealFaceRigController {
  root: THREE.Group;
  headPivot: THREE.Group;
  updateExpressions: (w: Record<string, number>) => void;
  setGlassesVisible: (visible: boolean) => void;
  dispose: () => void;
}

/**
 * Builds an interactive 3D photo-mapped face mesh directly from the user's
 * scanned 468 MediaPipe 3D landmarks and live camera/photo texture, stitched into
 * a complete 3D cranium, hairline, ears, neck, and shoulders bust.
 */
function buildRealScannedHeadRig(
  realFaceImageUrl: string,
  lm: RealFaceLandmark[],
  appearance: UserAppearanceProfile,
  showGlasses: boolean
): RealFaceRigController {
  const root = new THREE.Group();
  const faceTex = new THREE.TextureLoader().load(realFaceImageUrl);
  faceTex.colorSpace = THREE.SRGBColorSpace;
  faceTex.anisotropy = 4;

  const cx = lm[1].x;
  const cy = (lm[10].y + lm[152].y) * 0.5;
  const cz = lm[168].z;
  const spanY = Math.max(0.12, lm[152].y - lm[10].y);
  const scaleM = 0.215 / spanY;

  const restPos = new Float32Array(468 * 3);
  const uvArr = new Float32Array(468 * 2);

  for (let i = 0; i < 468; i++) {
    const p = lm[i];
    const vx = (p.x - cx) * scaleM;
    const vy = -(p.y - cy) * scaleM;
    const domeCurve = -0.014 * Math.pow(vx / 0.085, 2);
    const vz = -(p.z - cz) * scaleM * 0.85 + domeCurve;

    restPos[i * 3] = vx;
    restPos[i * 3 + 1] = vy;
    restPos[i * 3 + 2] = vz;

    uvArr[i * 2] = Math.max(0, Math.min(1, p.x));
    uvArr[i * 2 + 1] = Math.max(0, Math.min(1, 1 - p.y));
  }

  // Build oriented 854-triangle mesh from MediaPipe canonical topology
  const rawTris = getCanonicalFaceTriangles();
  const triIndices: number[] = [];
  for (const [a, b, c] of rawTris) {
    if (a >= 468 || b >= 468 || c >= 468) continue;
    const ax = restPos[a * 3], ay = restPos[a * 3 + 1];
    const bx = restPos[b * 3], by = restPos[b * 3 + 1];
    const cx0 = restPos[c * 3], cy0 = restPos[c * 3 + 1];
    const crossZ = (bx - ax) * (cy0 - ay) - (by - ay) * (cx0 - ax);
    if (crossZ >= 0) {
      triIndices.push(a, b, c);
    } else {
      triIndices.push(a, c, b);
    }
  }

  const faceGeom = new THREE.BufferGeometry();
  const livePos = new Float32Array(restPos);
  faceGeom.setAttribute("position", new THREE.BufferAttribute(livePos, 3));
  faceGeom.setAttribute("uv", new THREE.BufferAttribute(uvArr, 2));
  faceGeom.setIndex(triIndices);
  faceGeom.computeVertexNormals();

  const faceMat = new THREE.MeshStandardMaterial({
    map: faceTex,
    roughness: 0.82,
    metalness: 0.0,
  });

  // Stitched boundary extension strip (Ring 0 = face oval, Ring 1 = forehead hair/temples/jaw skirt from padded photo)
  const ringCount = FACE_OVAL_LOOP.length;
  const skirtPos = new Float32Array(ringCount * 2 * 3);
  const skirtUv = new Float32Array(ringCount * 2 * 2);
  const skirtIndices: number[] = [];

  for (let k = 0; k < ringCount; k++) {
    const idx = FACE_OVAL_LOOP[k];
    const rx = restPos[idx * 3];
    const ry = restPos[idx * 3 + 1];
    const rz = restPos[idx * 3 + 2];

    // Inner edge (matches face oval vertex k)
    skirtPos[k * 3] = rx;
    skirtPos[k * 3 + 1] = ry;
    skirtPos[k * 3 + 2] = rz;
    skirtUv[k * 2] = uvArr[idx * 2];
    skirtUv[k * 2 + 1] = uvArr[idx * 2 + 1];

    // Outer edge sweeps backward behind cheeks/forehead/chin & pulls hairline/temples cleanly from padded photo
    const isTop = ry > 0.02;
    const expandX = isTop ? 1.07 : 1.02;
    const expandY = isTop ? 1.13 : 1.03;
    const ox = rx * expandX;
    const oy = ry * expandY;
    const oz = rz - 0.032;

    const ok = ringCount + k;
    skirtPos[ok * 3] = ox;
    skirtPos[ok * 3 + 1] = oy;
    skirtPos[ok * 3 + 2] = oz;

    const uOut = lm[idx].x + (lm[idx].x - cx) * (isTop ? 0.14 : 0.04);
    const vOut = 1 - (lm[idx].y + (lm[idx].y - cy) * (isTop ? 0.22 : 0.05));
    skirtUv[ok * 2] = Math.max(0.01, Math.min(0.99, uOut));
    skirtUv[ok * 2 + 1] = Math.max(0.01, Math.min(0.99, vOut));

    const nextK = (k + 1) % ringCount;
    const a = k;
    const b = nextK;
    const c = ringCount + k;
    const d = ringCount + nextK;
    skirtIndices.push(a, c, b, b, c, d);
  }

  const skirtGeom = new THREE.BufferGeometry();
  const skirtLivePos = new Float32Array(skirtPos);
  skirtGeom.setAttribute("position", new THREE.BufferAttribute(skirtLivePos, 3));
  skirtGeom.setAttribute("uv", new THREE.BufferAttribute(skirtUv, 2));
  skirtGeom.setIndex(skirtIndices);
  skirtGeom.computeVertexNormals();

  // Bust (Neck + Shirt Collar matched to user's shirt & skin)
  const bustGroup = new THREE.Group();
  root.add(bustGroup);

  const skinMat = new THREE.MeshStandardMaterial({
    color: rgbCss(appearance.skinRgb, 0.92),
    roughness: 0.72,
    metalness: 0.0,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: rgbCss(appearance.hairRgb),
    roughness: 0.78,
    metalness: 0.02,
  });
  const shirtRgb = appearance.shirtRgb ?? [34, 62, 46];
  const shirtMat = new THREE.MeshStandardMaterial({
    color: rgbCss(shirtRgb),
    roughness: 0.85,
    metalness: 0.0,
  });

  const neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.054, 0.13, 28), skinMat);
  neckMesh.position.set(0, 1.46, -0.045);
  bustGroup.add(neckMesh);

  const torsoMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.19, 0.2, 36), shirtMat);
  torsoMesh.scale.set(1.25, 1, 0.65);
  torsoMesh.position.set(0, 1.31, -0.045);
  bustGroup.add(torsoMesh);

  const collarMesh = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.016, 12, 32), shirtMat);
  collarMesh.rotation.x = Math.PI / 2 - 0.15;
  collarMesh.scale.set(1.16, 0.94, 1);
  collarMesh.position.set(0, 1.41, -0.042);
  bustGroup.add(collarMesh);

  // Head Pivot & Mesh Stack
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.6, 0);
  root.add(headPivot);

  const realFaceMesh = new THREE.Mesh(faceGeom, faceMat);
  const skirtMesh = new THREE.Mesh(skirtGeom, faceMat);
  headPivot.add(realFaceMesh, skirtMesh);

  // Seamless 3D Cranium + Hair Crown behind the face oval
  const headW = Math.max(0.075, Math.abs(restPos[454 * 3] - restPos[234 * 3]) * 0.5);
  const craniumLower = new THREE.Mesh(new THREE.SphereGeometry(0.095, 28, 22), skinMat);
  craniumLower.scale.set(headW / 0.092, 1.08, 1.05);
  craniumLower.position.set(0, -0.005, -0.065);
  headPivot.add(craniumLower);

  const hairCrown = new THREE.Mesh(
    new THREE.SphereGeometry(0.102, 32, 24, 0, Math.PI * 2, 0, Math.PI * 0.62),
    hairMat
  );
  hairCrown.scale.set((headW / 0.092) * 1.05, 1.16, 1.1);
  hairCrown.position.set(0, 0.018, -0.064);
  hairCrown.rotation.x = -0.35;
  headPivot.add(hairCrown);

  // Ears positioned neatly at cheek outer rims
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.02, 14, 12), skinMat);
    ear.scale.set(0.45, 1.15, 0.65);
    ear.position.set(side * (headW + 0.004), 0.005, -0.048);
    ear.rotation.y = side * 0.3;
    headPivot.add(ear);
  }

  // Interior Mouth Cavity + Teeth right behind the real mouth slit (lm[13]/lm[14])
  const mouthCenterX = (restPos[13 * 3] + restPos[14 * 3]) * 0.5;
  const mouthCenterY = (restPos[13 * 3 + 1] + restPos[14 * 3 + 1]) * 0.5;
  const mouthCenterZ = (restPos[13 * 3 + 2] + restPos[14 * 3 + 2]) * 0.5;
  const mouthCavityMat = new THREE.MeshBasicMaterial({ color: 0x2a0b10 });
  const mouthCavity = new THREE.Mesh(new THREE.PlaneGeometry(0.055, 0.036), mouthCavityMat);
  mouthCavity.position.set(mouthCenterX, mouthCenterY - 0.004, mouthCenterZ - 0.01);
  headPivot.add(mouthCavity);

  const teethMat = new THREE.MeshBasicMaterial({ color: 0xf4f1ea });
  const teethStrip = new THREE.Mesh(new THREE.PlaneGeometry(0.038, 0.009), teethMat);
  teethStrip.position.set(mouthCenterX, mouthCenterY + 0.003, mouthCenterZ - 0.008);
  headPivot.add(teethStrip);

  const glassesGroup = buildMaleGlassesAttachment(appearance.eyeSpacingScale ?? 1.0);
  glassesGroup.position.set(0, -0.005, -0.095);
  glassesGroup.visible = showGlasses;
  headPivot.add(glassesGroup);

  const ovalIndexLookup = new Map<number, number>();
  FACE_OVAL_LOOP.forEach((lmIdx, ovalIdx) => ovalIndexLookup.set(lmIdx, ovalIdx));

  const updateExpressions = (w: Record<string, number>) => {
    const arr = (faceGeom.attributes.position as THREE.BufferAttribute).array as Float32Array;
    arr.set(restPos);

    const smileL = w.mouthSmileLeft || 0;
    const smileR = w.mouthSmileRight || 0;
    const frownL = w.mouthFrownLeft || 0;
    const frownR = w.mouthFrownRight || 0;
    const jawOpen = Math.max(w.jawOpen || 0, w.mouthOpen || 0);
    const upperUp = ((w.mouthUpperUpLeft || 0) + (w.mouthUpperUpRight || 0)) * 0.5;
    const sneer = ((w.noseSneerLeft || 0) + (w.noseSneerRight || 0)) * 0.5;
    const blinkL = w.eyeBlinkLeft || 0;
    const blinkR = w.eyeBlinkRight || 0;
    const squintL = w.eyeSquintLeft || 0;
    const squintR = w.eyeSquintRight || 0;
    const wideL = w.eyeWideLeft || 0;
    const wideR = w.eyeWideRight || 0;
    const browInUp = w.browInnerUp || 0;
    const browOutUpL = w.browOuterUpLeft || 0;
    const browOutUpR = w.browOuterUpRight || 0;
    const browDownL = w.browDownLeft || 0;
    const browDownR = w.browDownRight || 0;
    const cheekL = w.cheekSquintLeft || 0;
    const cheekR = w.cheekSquintRight || 0;

    // 1. Eyelid pinch & widen
    for (let i = 0; i < LEFT_UPPER_LID.length; i++) {
      const ui = LEFT_UPPER_LID[i];
      const li = LEFT_LOWER_LID[i];
      const span = Math.max(0.002, restPos[ui * 3 + 1] - restPos[li * 3 + 1]);
      const closeRatio = Math.min(1.05, blinkL * 0.92 + squintL * 0.25);
      arr[ui * 3 + 1] -= span * closeRatio * 0.72 - span * wideL * 0.22;
      arr[li * 3 + 1] += span * closeRatio * 0.28 - span * wideL * 0.08;
    }
    for (let i = 0; i < RIGHT_UPPER_LID.length; i++) {
      const ui = RIGHT_UPPER_LID[i];
      const li = RIGHT_LOWER_LID[i];
      const span = Math.max(0.002, restPos[ui * 3 + 1] - restPos[li * 3 + 1]);
      const closeRatio = Math.min(1.05, blinkR * 0.92 + squintR * 0.25);
      arr[ui * 3 + 1] -= span * closeRatio * 0.72 - span * wideR * 0.22;
      arr[li * 3 + 1] += span * closeRatio * 0.28 - span * wideR * 0.08;
    }

    // 2. Eyebrows
    for (const idx of LEFT_INNER_BROW) {
      arr[idx * 3 + 1] += browInUp * 0.009 - browDownL * 0.008;
      arr[idx * 3] += browDownL * 0.003;
    }
    for (const idx of LEFT_OUTER_BROW) {
      arr[idx * 3 + 1] += browOutUpL * 0.008 - browDownL * 0.004;
    }
    for (const idx of RIGHT_INNER_BROW) {
      arr[idx * 3 + 1] += browInUp * 0.009 - browDownR * 0.008;
      arr[idx * 3] -= browDownR * 0.003;
    }
    for (const idx of RIGHT_OUTER_BROW) {
      arr[idx * 3 + 1] += browOutUpR * 0.008 - browDownR * 0.004;
    }

    // 3. Mouth corners & cheeks
    for (const idx of LEFT_MOUTH_CORNER) {
      const dx = restPos[idx * 3] - mouthCenterX;
      const cornerWeight = Math.min(1, Math.abs(dx) / 0.025);
      arr[idx * 3] -= (smileL * 0.005) * cornerWeight;
      arr[idx * 3 + 1] += (smileL * 0.009 - frownL * 0.008 - jawOpen * 0.006) * cornerWeight;
      arr[idx * 3 + 2] -= smileL * 0.003 * cornerWeight;
    }
    for (const idx of RIGHT_MOUTH_CORNER) {
      const dx = restPos[idx * 3] - mouthCenterX;
      const cornerWeight = Math.min(1, Math.abs(dx) / 0.025);
      arr[idx * 3] += (smileR * 0.005) * cornerWeight;
      arr[idx * 3 + 1] += (smileR * 0.009 - frownR * 0.008 - jawOpen * 0.006) * cornerWeight;
      arr[idx * 3 + 2] -= smileR * 0.003 * cornerWeight;
    }
    for (const idx of LEFT_CHEEK_APPLE) {
      arr[idx * 3 + 1] += cheekL * 0.005;
      arr[idx * 3 + 2] += cheekL * 0.003;
    }
    for (const idx of RIGHT_CHEEK_APPLE) {
      arr[idx * 3 + 1] += cheekR * 0.005;
      arr[idx * 3 + 2] += cheekR * 0.003;
    }

    // 4. Upper lip & jaw drop
    for (const idx of UPPER_LIP_CENTER) {
      arr[idx * 3 + 1] += upperUp * 0.005 + sneer * 0.006 + jawOpen * 0.003;
    }
    const chinDrop = jawOpen * 0.024;
    for (const idx of LOWER_JAW_GROUP) {
      const rel = Math.max(0.25, Math.min(1, (-restPos[idx * 3 + 1] + 0.02) / 0.11));
      arr[idx * 3 + 1] -= chinDrop * rel;
      arr[idx * 3 + 2] -= chinDrop * 0.25 * rel;
    }

    (faceGeom.attributes.position as THREE.BufferAttribute).needsUpdate = true;

    // Keep stitched outer oval skirt locked to moved jaw/face oval vertices
    const sArr = (skirtGeom.attributes.position as THREE.BufferAttribute).array as Float32Array;
    ovalIndexLookup.forEach((ovalIdx, lmIdx) => {
      sArr[ovalIdx * 3] = arr[lmIdx * 3];
      sArr[ovalIdx * 3 + 1] = arr[lmIdx * 3 + 1];
      sArr[ovalIdx * 3 + 2] = arr[lmIdx * 3 + 2];
    });
    (skirtGeom.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  };

  return {
    root,
    headPivot,
    updateExpressions,
    setGlassesVisible: (v: boolean) => {
      glassesGroup.visible = v;
    },
    dispose: () => {
      faceTex.dispose();
    },
  };
}

const AVATAR_URLS: Record<AvatarGender, string> = {
  female: "/models/elyra-avatar-female.glb",
  male: "/models/elyra-avatar-male.glb",
};

interface ArkitExpressionTarget {
  blendshapes: Record<string, number>;
  headTiltX: number;
  headTiltY: number;
  headTiltZ: number;
  auraColor: number;
}

const ARKIT_EXPRESSION_TARGETS: Record<PredictedExpression, ArkitExpressionTarget> = {
  neutral: {
    blendshapes: {
      mouthSmileLeft: 0.08,
      mouthSmileRight: 0.08,
      mouthSmile: 0.06,
      eyeSquintLeft: 0.05,
      eyeSquintRight: 0.05,
    },
    headTiltX: 0.01,
    headTiltY: 0,
    headTiltZ: 0,
    auraColor: 0x829a55,
  },
  happy: {
    blendshapes: {
      mouthSmileLeft: 0.9,
      mouthSmileRight: 0.9,
      mouthSmile: 0.78,
      cheekSquintLeft: 0.65,
      cheekSquintRight: 0.65,
      eyeSquintLeft: 0.42,
      eyeSquintRight: 0.42,
      browInnerUp: 0.14,
      browOuterUpLeft: 0.18,
      browOuterUpRight: 0.18,
      jawOpen: 0.16,
      mouthOpen: 0.14,
      mouthDimpleLeft: 0.25,
      mouthDimpleRight: 0.25,
    },
    headTiltX: -0.04,
    headTiltY: 0.04,
    headTiltZ: 0.04,
    auraColor: 0x9ec46a,
  },
  sad: {
    blendshapes: {
      mouthFrownLeft: 0.84,
      mouthFrownRight: 0.84,
      browInnerUp: 0.78,
      browDownLeft: 0.16,
      browDownRight: 0.16,
      eyeSquintLeft: 0.24,
      eyeSquintRight: 0.24,
      mouthShrugLower: 0.35,
      mouthLowerDownLeft: 0.2,
      mouthLowerDownRight: 0.2,
      eyeLookDownLeft: 0.25,
      eyeLookDownRight: 0.25,
    },
    headTiltX: 0.1,
    headTiltY: -0.03,
    headTiltZ: -0.05,
    auraColor: 0x648c82,
  },
  angry: {
    blendshapes: {
      browDownLeft: 0.92,
      browDownRight: 0.92,
      eyeSquintLeft: 0.56,
      eyeSquintRight: 0.56,
      noseSneerLeft: 0.42,
      noseSneerRight: 0.42,
      mouthPressLeft: 0.78,
      mouthPressRight: 0.78,
      mouthFrownLeft: 0.48,
      mouthFrownRight: 0.48,
      jawForward: 0.22,
      mouthShrugUpper: 0.24,
    },
    headTiltX: 0.08,
    headTiltY: 0,
    headTiltZ: -0.02,
    auraColor: 0xd97762,
  },
  surprise: {
    blendshapes: {
      browInnerUp: 0.9,
      browOuterUpLeft: 0.88,
      browOuterUpRight: 0.88,
      eyeWideLeft: 0.92,
      eyeWideRight: 0.92,
      jawOpen: 0.68,
      mouthOpen: 0.6,
      mouthFunnel: 0.22,
    },
    headTiltX: -0.08,
    headTiltY: 0,
    headTiltZ: 0,
    auraColor: 0xb4cf78,
  },
  fear: {
    blendshapes: {
      browInnerUp: 0.88,
      browOuterUpLeft: 0.52,
      browOuterUpRight: 0.52,
      eyeWideLeft: 0.88,
      eyeWideRight: 0.88,
      mouthStretchLeft: 0.62,
      mouthStretchRight: 0.62,
      mouthFrownLeft: 0.35,
      mouthFrownRight: 0.35,
      jawOpen: 0.38,
      mouthOpen: 0.32,
      noseSneerLeft: 0.14,
      noseSneerRight: 0.14,
    },
    headTiltX: -0.05,
    headTiltY: -0.05,
    headTiltZ: -0.04,
    auraColor: 0xc5a869,
  },
  disgust: {
    blendshapes: {
      noseSneerLeft: 0.92,
      noseSneerRight: 0.92,
      mouthUpperUpLeft: 0.66,
      mouthUpperUpRight: 0.66,
      mouthShrugUpper: 0.62,
      browDownLeft: 0.65,
      browDownRight: 0.65,
      eyeSquintLeft: 0.58,
      eyeSquintRight: 0.58,
      mouthFrownLeft: 0.45,
      mouthFrownRight: 0.45,
    },
    headTiltX: -0.03,
    headTiltY: 0.06,
    headTiltZ: 0.05,
    auraColor: 0x7c8c4e,
  },
  uncertain: {
    blendshapes: {
      browInnerUp: 0.24,
      eyeSquintLeft: 0.14,
      eyeSquintRight: 0.14,
      mouthPressLeft: 0.16,
      mouthPressRight: 0.16,
    },
    headTiltX: 0.02,
    headTiltY: 0.05,
    headTiltZ: 0.05,
    auraColor: 0x7a867d,
  },
};

const ALL_ARKIT_KEYS = Array.from(
  new Set([
    ...Object.values(ARKIT_EXPRESSION_TARGETS).flatMap((t) => Object.keys(t.blendshapes)),
    "eyeBlinkLeft",
    "eyeBlinkRight",
  ])
);

const DEFAULT_MALE_APPEARANCE: UserAppearanceProfile = {
  skinRgb: [164, 114, 88],
  skinHex: "#a47258",
  hairRgb: [26, 22, 20],
  hairHex: "#1a1614",
  eyeRgb: [46, 30, 22],
  eyeHex: "#2e1e16",
  lipRgb: [148, 88, 78],
  lipHex: "#94584e",
  faceWidthScale: 1.0,
  faceHeightScale: 1.0,
  cheekboneWidthScale: 1.0,
  jawWidthScale: 1.0,
  chinWidthScale: 1.0,
  foreheadHeightScale: 1.0,
  noseWidthScale: 1.0,
  noseLengthScale: 1.0,
  mouthWidthScale: 1.0,
  lipFullnessScale: 1.0,
  eyeSizeScale: 1.0,
  eyeSpacingScale: 1.0,
  browThicknessScale: 1.0,
  faceShape: "oval",
  hairStyle: "short-textured",
  hasMustache: false,
  beardDensity: "none",
  hasBeard: false,
};

const DEFAULT_FEMALE_APPEARANCE: UserAppearanceProfile = {
  ...DEFAULT_MALE_APPEARANCE,
  skinRgb: [188, 138, 110],
  skinHex: "#bc8a6e",
  lipRgb: [168, 92, 88],
  lipHex: "#a85c58",
  jawWidthScale: 0.94,
  chinWidthScale: 0.9,
  hairStyle: "layered-long",
};

function clampChannel(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function rgbCss(rgb: RgbColor, mul = 1, alpha = 1): string {
  const r = clampChannel(rgb[0] * mul);
  const g = clampChannel(rgb[1] * mul);
  const b = clampChannel(rgb[2] * mul);
  return alpha >= 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Separable horizontal + vertical box blur for stylized smooth Snapchat-3D skin finish.
 */
function boxBlurRgba(src: Uint8ClampedArray, w: number, h: number, radius: number): Uint8ClampedArray {
  const tmp = new Uint8ClampedArray(src.length);
  const dst = new Uint8ClampedArray(src.length);
  const span = radius * 2 + 1;

  for (let y = 0; y < h; y++) {
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    for (let dx = -radius; dx <= radius; dx++) {
      const sx = Math.max(0, Math.min(w - 1, dx));
      const idx = (y * w + sx) * 4;
      rSum += src[idx];
      gSum += src[idx + 1];
      bSum += src[idx + 2];
    }
    for (let x = 0; x < w; x++) {
      const outIdx = (y * w + x) * 4;
      tmp[outIdx] = rSum / span;
      tmp[outIdx + 1] = gSum / span;
      tmp[outIdx + 2] = bSum / span;
      tmp[outIdx + 3] = 255;

      const xOut = Math.max(0, x - radius);
      const xIn = Math.min(w - 1, x + radius + 1);
      const outP = (y * w + xOut) * 4;
      const inP = (y * w + xIn) * 4;
      rSum += src[inP] - src[outP];
      gSum += src[inP + 1] - src[outP + 1];
      bSum += src[inP + 2] - src[outP + 2];
    }
  }

  for (let x = 0; x < w; x++) {
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    for (let dy = -radius; dy <= radius; dy++) {
      const sy = Math.max(0, Math.min(h - 1, dy));
      const idx = (sy * w + x) * 4;
      rSum += tmp[idx];
      gSum += tmp[idx + 1];
      bSum += tmp[idx + 2];
    }
    for (let y = 0; y < h; y++) {
      const outIdx = (y * w + x) * 4;
      dst[outIdx] = rSum / span;
      dst[outIdx + 1] = gSum / span;
      dst[outIdx + 2] = bSum / span;
      dst[outIdx + 3] = 255;

      const yOut = Math.max(0, y - radius);
      const yIn = Math.min(h - 1, y + radius + 1);
      const outP = (yOut * w + x) * 4;
      const inP = (yIn * w + x) * 4;
      rSum += tmp[inP] - tmp[outP];
      gSum += tmp[inP + 1] - tmp[outP + 1];
      bSum += tmp[inP + 2] - tmp[outP + 2];
    }
  }
  return dst;
}

/**
 * Sculpts GLB head mesh vertices from saved rest positions using scanned
 * facial proportions (cheek fullness, jaw shape, chin taper, nose & mouth width).
 */
function morphAvatarHeadGeometry(
  headMesh: THREE.Mesh,
  basePositions: Float32Array,
  profile?: UserAppearanceProfile
) {
  const posAttr = headMesh.geometry.attributes.position;
  if (!posAttr) return;
  const arr = posAttr.array as Float32Array;

  if (!profile) {
    arr.set(basePositions);
    posAttr.needsUpdate = true;
    headMesh.geometry.computeVertexNormals();
    return;
  }

  const cheekDelta = (profile.faceWidthScale - 1.0) * 1.15;
  const cheekboneDelta = ((profile.cheekboneWidthScale ?? 1.0) - 1.0) * 1.05;
  const jawDelta = (profile.jawWidthScale - 1.0) * 1.35;
  const chinDelta = ((profile.chinWidthScale ?? 1.0) - 1.0) * 1.1;
  const noseDelta = (profile.noseWidthScale - 1.0) * 0.9;
  const mouthDelta = (profile.mouthWidthScale - 1.0) * 0.85;
  const heightDelta = ((profile.faceHeightScale ?? 1.0) - 1.0) * 0.65;

  for (let i = 0; i < arr.length; i += 3) {
    const x0 = basePositions[i];
    const y0 = basePositions[i + 1];
    const z0 = basePositions[i + 2];

    let x = x0;
    let y = y0;
    let z = z0;

    // 1. Mid-face cheekbones & cheek fullness
    const cheekW = Math.exp(-Math.pow((y0 - 1.61) / 0.068, 2)) * (z0 > -0.03 ? 1 : 0.35);
    const jawW = Math.exp(-Math.pow((y0 - 1.54) / 0.05, 2)) * (z0 > -0.025 ? 1 : 0.35);
    const chinW = Math.exp(-Math.pow((y0 - 1.49) / 0.038, 2)) * (z0 > 0.01 ? 1 : 0);

    x += x0 * ((cheekDelta + cheekboneDelta * 0.5) * cheekW + jawDelta * jawW + chinDelta * chinW);
    if (jawDelta > 0 && jawW > 0.2 && z0 > 0.02) {
      z += 0.0065 * jawDelta * jawW;
    }

    // 2. Nose alar width sculpting
    if (Math.abs(x0) < 0.032 && y0 > 1.6 && y0 < 1.67 && z0 > 0.09) {
      const nw = Math.exp(-Math.pow((y0 - 1.635) / 0.024, 2));
      x += x0 * noseDelta * nw;
    }

    // 3. Mouth corner width sculpting
    if (Math.abs(x0) < 0.048 && y0 > 1.55 && y0 < 1.61 && z0 > 0.06) {
      const mw = Math.exp(-Math.pow((y0 - 1.582) / 0.02, 2));
      x += x0 * mouthDelta * mw;
    }

    // 4. Overall cranial height elongation / rounding
    y = 1.6 + (y0 - 1.6) * (1 + heightDelta * 0.45);

    arr[i] = x;
    arr[i + 1] = y;
    arr[i + 2] = z;
  }

  posAttr.needsUpdate = true;
  headMesh.geometry.computeVertexNormals();
}

/**
 * Recolors GLB diffuse maps cleanly into smooth Snapchat-3D stylized skin,
 * true iris colors (removing pale blue bias), harmonized lips, and clean hair/beard.
 */
function recolorTextureFromSource(
  sourceImg: CanvasImageSource,
  role: MaterialRole,
  appearance: UserAppearanceProfile,
  beardActive: boolean
): THREE.CanvasTexture | null {
  const rawW = (sourceImg as { width?: number }).width || 512;
  const rawH = (sourceImg as { height?: number }).height || 512;
  if (!rawW || !rawH) return null;

  const maxDim = 512;
  const scale = Math.min(1, maxDim / Math.max(rawW, rawH));
  const w = Math.max(8, Math.round(rawW * scale));
  const h = Math.max(8, Math.round(rawH * scale));

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;

  ctx.drawImage(sourceImg, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h);
  const px = imgData.data;

  // Higher blur radius (7px) creates silky stylized Snapchat-3D skin finish on head textures
  const smoothBuf = role === "male_head" || role === "female_skin" ? boxBlurRgba(px, w, h, 7) : null;

  const [skinR, skinG, skinB] = appearance.skinRgb;
  const hairR = Math.max(18, appearance.hairRgb[0]);
  const hairG = Math.max(16, appearance.hairRgb[1]);
  const hairB = Math.max(16, appearance.hairRgb[2]);
  const eyeR = Math.max(24, appearance.eyeRgb[0]);
  const eyeG = Math.max(16, appearance.eyeRgb[1]);
  const eyeB = Math.max(12, appearance.eyeRgb[2]);
  const [lipR, lipG, lipB] = appearance.lipRgb;

  const refSkin: RgbColor =
    role === "female_skin" || role === "female_body" ? [214, 148, 120] : [218, 168, 144];
  const rScale = skinR / refSkin[0];
  const gScale = skinG / refSkin[1];
  const bScale = skinB / refSkin[2];

  for (let i = 0; i < px.length; i += 4) {
    let r = px[i];
    let g = px[i + 1];
    let b = px[i + 2];
    let luma = 0.299 * r + 0.587 * g + 0.114 * b;

    if (role === "male_body" || role === "female_body") {
      px[i] = clampChannel(r * rScale);
      px[i + 1] = clampChannel(g * gScale);
      px[i + 2] = clampChannel(b * bScale);
      continue;
    }

    if (role === "female_skin") {
      if (smoothBuf && luma >= 54) {
        r = r * 0.18 + smoothBuf[i] * 0.82;
        g = g * 0.18 + smoothBuf[i + 1] * 0.82;
        b = b * 0.18 + smoothBuf[i + 2] * 0.82;
      }
      if (luma >= 48) {
        px[i] = clampChannel(r * rScale);
        px[i + 1] = clampChannel(g * gScale);
        px[i + 2] = clampChannel(b * bScale);
      }
      continue;
    }

    if (role === "female_hair") {
      const strandRel = Math.max(0.55, Math.min(1.6, luma / 38));
      px[i] = clampChannel(hairR * strandRel);
      px[i + 1] = clampChannel(hairG * strandRel);
      px[i + 2] = clampChannel(hairB * strandRel);
      continue;
    }

    if (role === "male_eye" || role === "female_eye") {
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);
      const pixIdx = i >> 2;
      const xNorm = (pixIdx % w) / w;
      const yNorm = Math.floor(pixIdx / w) / h;
      const distCenter = Math.hypot(xNorm - 0.5, yNorm - 0.58);

      // Protect only bright white sclera; convert ALL pale-blue / green / hazel iris pixels cleanly
      const isScleraWhite = chroma <= 11 && luma > 188 && (role === "female_eye" || distCenter > 0.18);
      if (!isScleraWhite && (chroma > 10 || (luma >= 18 && luma <= 198 && distCenter <= 0.24))) {
        const irisRel = Math.min(1.12, 0.38 + 0.62 * (luma / 145));
        px[i] = clampChannel(eyeR * irisRel);
        px[i + 1] = clampChannel(eyeG * irisRel);
        px[i + 2] = clampChannel(eyeB * irisRel);
      }
      continue;
    }

    if (role === "male_head" && smoothBuf) {
      const pixIdx = i >> 2;
      const xNorm = (pixIdx % w) / w;
      const yNorm = Math.floor(pixIdx / w) / h;

      // Elliptical anatomical feature masks
      const dLeye = Math.pow((xNorm - 0.415) / 0.048, 2) + Math.pow((yNorm - 0.352) / 0.032, 2);
      const dReye = Math.pow((xNorm - 0.585) / 0.048, 2) + Math.pow((yNorm - 0.352) / 0.032, 2);
      const dLip = Math.pow((xNorm - 0.5) / 0.068, 2) + Math.pow((yNorm - 0.525) / 0.03, 2);
      const dNose = Math.pow((xNorm - 0.5) / 0.05, 2) + Math.pow((yNorm - 0.452) / 0.032, 2);
      const dLcheek = Math.pow((xNorm - 0.36) / 0.07, 2) + Math.pow((yNorm - 0.45) / 0.055, 2);
      const dRcheek = Math.pow((xNorm - 0.64) / 0.07, 2) + Math.pow((yNorm - 0.45) / 0.055, 2);

      const inFaceSkin =
        yNorm > 0.14 &&
        yNorm < 0.7 &&
        xNorm > 0.22 &&
        xNorm < 0.78 &&
        dLeye > 1.0 &&
        dReye > 1.0 &&
        dLip > 1.0;

      const gb = g - b;
      const isMouthRoofPatch = r - g > 22 && yNorm < 0.14 && (xNorm < 0.14 || xNorm > 0.86);
      const isEyeOrCavity = dLeye < 0.9 || dReye < 0.9 || isMouthRoofPatch;

      let hairWeight = 0;
      if (!isEyeOrCavity && dLip > 0.9 && dNose > 0.95) {
        const rosy = r - g > 30 && gb < 14;
        if (!rosy) {
          const lumaScore = Math.max(0, Math.min(1, (148 - luma) / 36));
          const warmScore = Math.max(0, Math.min(1, (gb - 7) / 12));
          let scalpMask =
            Math.max(0, Math.min(1, (0.165 - yNorm) / 0.04)) +
            Math.max(0, Math.min(1, (0.25 - xNorm) / 0.06)) +
            Math.max(0, Math.min(1, (xNorm - 0.75) / 0.06));
          if (yNorm > 0.63) scalpMask = 0;
          const scalpBoost =
            Math.min(1, scalpMask) * Math.max(0, Math.min(1, (162 - luma) / 30));
          hairWeight = Math.max(scalpBoost, lumaScore * (0.38 + 0.62 * warmScore));
          if (luma > 152 && scalpBoost < 0.2) {
            hairWeight = 0;
          }
        }
      }

      // Stylized smooth Snapchat-3D skin finish removing blotchy pores/freckles
      if (inFaceSkin && hairWeight < 0.18) {
        const sr0 = smoothBuf[i];
        const sg0 = smoothBuf[i + 1];
        const sb0 = smoothBuf[i + 2];
        const sluma = 0.299 * sr0 + 0.587 * sg0 + 0.114 * sb0;
        if (Math.abs(luma - sluma) < 62) {
          r = r * 0.12 + sr0 * 0.88;
          g = g * 0.12 + sg0 * 0.88;
          b = b * 0.12 + sb0 * 0.88;
          luma = 0.299 * r + 0.587 * g + 0.114 * b;
        }
      }

      let tr = clampChannel(r * rScale);
      let tg = clampChannel(g * gScale);
      let tb = clampChannel(b * bScale);

      // Subtle warm Snapchat-style cheek glow
      const blushDist = Math.min(dLcheek, dRcheek);
      if (blushDist < 1.0 && inFaceSkin && hairWeight < 0.2) {
        const bw = (1.0 - blushDist) * 0.12;
        tr = clampChannel(tr * (1 - bw) + Math.min(255, tr + 36) * bw);
        tg = clampChannel(tg * (1 - bw) + Math.max(0, tg - 6) * bw);
        tb = clampChannel(tb * (1 - bw) + Math.max(0, tb - 6) * bw);
      }

      // Smooth elliptical lip harmonization matched to skin melanin tone
      if (dLip < 1.2 && r - g > 18) {
        const lw = Math.max(0, Math.min(1, (1.2 - dLip) / 0.5)) * 0.82;
        const lRel = Math.max(0.58, Math.min(1.22, luma / 135));
        const lr = clampChannel(lipR * lRel);
        const lg = clampChannel(lipG * lRel);
        const lb = clampChannel(lipB * lRel);
        tr = Math.round(tr * (1 - lw) + lr * lw);
        tg = Math.round(tg * (1 - lw) + lg * lw);
        tb = Math.round(tb * (1 - lw) + lb * lw);
      }

      const inJawBeardZone = yNorm > 0.48 && yNorm < 0.7 && xNorm > 0.22 && xNorm < 0.78;
      if (hairWeight <= 0.01) {
        px[i] = tr;
        px[i + 1] = tg;
        px[i + 2] = tb;
      } else if (inJawBeardZone && !beardActive) {
        // Keep clean-shaven jaws totally free of dark smudge shadows
        px[i] = tr;
        px[i + 1] = tg;
        px[i + 2] = tb;
      } else {
        const strandRel = Math.max(0.45, Math.min(1.38, luma / 82));
        const hr = clampChannel(hairR * strandRel);
        const hg = clampChannel(hairG * strandRel);
        const hb = clampChannel(hairB * strandRel);
        px[i] = clampChannel(tr * (1 - hairWeight) + hr * hairWeight);
        px[i + 1] = clampChannel(tg * (1 - hairWeight) + hg * hairWeight);
        px[i + 2] = clampChannel(tb * (1 - hairWeight) + hb * hairWeight);
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Optional sleek 3D glasses attached to Head bone for male model.
 */
function buildMaleGlassesAttachment(eyeSpacing: number): THREE.Group {
  const group = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x1a241e,
    roughness: 0.25,
    metalness: 0.55,
  });
  const lensMat = new THREE.MeshPhysicalMaterial({
    color: 0xeef6f0,
    transparent: true,
    opacity: 0.16,
    roughness: 0.08,
    clearcoat: 1.0,
  });
  const eyeX = 0.034 * eyeSpacing;
  const eyeY = 0.032;
  const eyeZ = 0.115;

  for (const side of [-1, 1]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.0024, 10, 28), frameMat);
    rim.position.set(side * eyeX, eyeY, eyeZ);
    group.add(rim);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.021, 24), lensMat);
    lens.position.set(side * eyeX, eyeY, eyeZ - 0.001);
    group.add(lens);
  }
  const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.0018, 0.0018, eyeX * 0.55, 8), frameMat);
  bridge.rotation.z = Math.PI / 2;
  bridge.position.set(0, eyeY + 0.003, eyeZ);
  group.add(bridge);
  return group;
}

export const Avatar3D: React.FC<Avatar3DProps> = ({
  expression,
  gender = "female",
  probabilities,
  confidence = 1,
  uncertain = false,
  lightingPreset = "botanical",
  customGlbUrl,
  appearance,
  liveReactionGetter,
  showGlasses = false,
  showBeardOverride,
  hairStyleOverride,
  className = "",
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const fallbackCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [modelLoading, setModelLoading] = useState(true);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  const effectiveAppearance: UserAppearanceProfile = appearance
    ? appearance
    : gender === "female"
      ? DEFAULT_FEMALE_APPEARANCE
      : DEFAULT_MALE_APPEARANCE;

  const effectiveHasBeard =
    typeof showBeardOverride === "boolean"
      ? showBeardOverride
      : Boolean(effectiveAppearance.hasBeard || effectiveAppearance.hasMustache);
  const effectiveBeardDensity: BeardDensity = effectiveHasBeard
    ? effectiveAppearance.beardDensity && effectiveAppearance.beardDensity !== "none"
      ? effectiveAppearance.beardDensity
      : "trimmed"
    : "none";
  const effectiveHairStyle: AvatarHairStyle =
    hairStyleOverride ||
    effectiveAppearance.hairStyle ||
    (gender === "female" ? "layered-long" : "short-textured");

  const resolvedUrl = customGlbUrl || AVATAR_URLS[gender];

  const stateRef = useRef({
    expression,
    probabilities,
    confidence,
    uncertain,
    lightingPreset,
    liveReactionGetter,
    appearance: effectiveAppearance,
    hasBeard: effectiveHasBeard,
    showGlasses,
  });

  useEffect(() => {
    stateRef.current = {
      expression,
      probabilities,
      confidence,
      uncertain,
      lightingPreset,
      liveReactionGetter,
      appearance: effectiveAppearance,
      hasBeard: effectiveHasBeard,
      showGlasses,
    };
  }, [
    expression,
    probabilities,
    confidence,
    uncertain,
    lightingPreset,
    liveReactionGetter,
    effectiveAppearance,
    effectiveHasBeard,
    showGlasses,
  ]);

  const appearanceSignature = JSON.stringify({
    skin: effectiveAppearance.skinHex,
    hair: effectiveAppearance.hairHex,
    eye: effectiveAppearance.eyeHex,
    lip: effectiveAppearance.lipHex,
    fw: effectiveAppearance.faceWidthScale,
    fh: effectiveAppearance.faceHeightScale ?? 1,
    cw: effectiveAppearance.cheekboneWidthScale ?? 1,
    jw: effectiveAppearance.jawWidthScale,
    chw: effectiveAppearance.chinWidthScale ?? 1,
    nw: effectiveAppearance.noseWidthScale,
    mw: effectiveAppearance.mouthWidthScale,
    bd: effectiveBeardDensity,
    hb: effectiveHasBeard,
    gl: showGlasses,
    hs: effectiveHairStyle,
  });

  const hasRealFaceMesh = Boolean(
    !customGlbUrl &&
      effectiveAppearance.realFaceImageUrl &&
      effectiveAppearance.realFaceLandmarks &&
      effectiveAppearance.realFaceLandmarks.length >= 468
  );

  const realFaceSignature = hasRealFaceMesh
    ? effectiveAppearance.realFaceImageUrl!.slice(0, 64) +
      String(effectiveAppearance.realFaceImageUrl!.length)
    : "glb";

  const applyAppearanceRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    applyAppearanceRef.current?.();
  }, [appearanceSignature]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    setModelLoading(true);
    setWebglUnavailable(false);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "default",
      });
    } catch {
      setWebglUnavailable(true);
      setModelLoading(false);
      return;
    }

    const scene = new THREE.Scene();
    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);

    const camera = new THREE.PerspectiveCamera(27, width / height, 0.05, 50);
    camera.position.set(0, 1.6, 0.74);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.target.set(0, 1.58, 0.02);
    controls.minDistance = 0.45;
    controls.maxDistance = 1.8;
    controls.minPolarAngle = Math.PI / 3.2;
    controls.maxPolarAngle = (2 * Math.PI) / 3.1;
    controls.minAzimuthAngle = -Math.PI / 2.6;
    controls.maxAzimuthAngle = Math.PI / 2.6;
    controls.update();

    const hemiLight = new THREE.HemisphereLight(0xf6faf4, 0x26412f, 1.05);
    const keyLight = new THREE.DirectionalLight(0xfff5ec, 1.65);
    keyLight.position.set(1.3, 2.2, 2.0);
    const rimLight = new THREE.DirectionalLight(0x829a55, 1.25);
    rimLight.position.set(-1.8, 1.8, -1.6);
    const fillLight = new THREE.DirectionalLight(0xd9e8dc, 0.9);
    fillLight.position.set(-1.2, 1.2, 1.5);
    scene.add(hemiLight, keyLight, rimLight, fillLight);

    const arRingMat = new THREE.MeshBasicMaterial({
      color: 0x829a55,
      transparent: true,
      opacity: 0.42,
    });
    const arRingGeom = new THREE.TorusGeometry(0.28, 0.0035, 16, 96);
    const arRing = new THREE.Mesh(arRingGeom, arRingMat);
    arRing.rotation.x = Math.PI / 2;
    arRing.position.set(0, 1.18, 0);
    scene.add(arRing);

    const morphMeshes: THREE.Mesh[] = [];
    const customizableEntries: CustomizableMaterialEntry[] = [];
    const seenMatUuids = new Set<string>();
    const ROLE_BY_MAT_NAME: Record<string, MaterialRole> = {
      AvatarHead: "male_head",
      AvatarBody: "male_body",
      AvatarLeftEyeball: "male_eye",
      AvatarRightEyeball: "male_eye",
      Wolf3D_Skin: "female_skin",
      Wolf3D_Body: "female_body",
      Wolf3D_Hair: "female_hair",
      Wolf3D_Eye: "female_eye",
    };

    let headBone: THREE.Object3D | null = null;
    let headTopBone: THREE.Object3D | null = null;
    let neckBone: THREE.Object3D | null = null;
    let sculptHeadMesh: THREE.Mesh | null = null;
    let baseHeadPositions: Float32Array | null = null;
    let femaleGlassesMesh: THREE.Object3D | null = null;
    let maleGlassesGroup: THREE.Group | null = null;
    let realRig: RealFaceRigController | null = null;
    let baseHeadRot = new THREE.Euler();
    let baseHeadScale = new THREE.Vector3(1, 1, 1);
    let baseNeckRot = new THREE.Euler();
    let disposed = false;

    const applyAppearanceToLoadedModel = () => {
      if (disposed) return;
      if (realRig) {
        realRig.setGlassesVisible(stateRef.current.showGlasses);
        return;
      }
      const { appearance: profile, hasBeard: beardFlag, showGlasses: glassesFlag } = stateRef.current;

      for (const entry of customizableEntries) {
        const sourceImg = entry.originalMap?.image as CanvasImageSource | undefined;
        if (!sourceImg) continue;
        const tinted = recolorTextureFromSource(sourceImg, entry.role, profile, beardFlag);
        if (!tinted) continue;
        if (entry.generatedMap) {
          entry.generatedMap.dispose();
        }
        entry.generatedMap = tinted;
        entry.material.map = tinted;
        // Soften coarse pore normal maps for smooth Snapchat-3D skin appearance
        if (entry.role === "male_head" || entry.role === "female_skin") {
          if (entry.material.normalScale) {
            entry.material.normalScale.set(0.14, 0.14);
          }
          entry.material.roughness = 0.56;
        }
        entry.material.needsUpdate = true;
      }

      if (sculptHeadMesh && baseHeadPositions) {
        morphAvatarHeadGeometry(sculptHeadMesh, baseHeadPositions, profile);
      }

      if (headBone) {
        const widthFactor = Math.max(
          0.92,
          Math.min(1.16, 0.65 + 0.35 * profile.faceWidthScale)
        );
        const depthFactor = 0.5 * (widthFactor + 1);
        headBone.scale.set(
          baseHeadScale.x * widthFactor,
          baseHeadScale.y,
          baseHeadScale.z * depthFactor
        );

        if (femaleGlassesMesh) {
          femaleGlassesMesh.visible = glassesFlag;
        }
        if (gender === "male") {
          if (maleGlassesGroup) {
            headBone.remove(maleGlassesGroup);
            maleGlassesGroup.traverse((o) => {
              const m = o as THREE.Mesh;
              m.geometry?.dispose();
              if (m.material) (m.material as THREE.Material).dispose();
            });
            maleGlassesGroup = null;
          }
          if (glassesFlag) {
            maleGlassesGroup = buildMaleGlassesAttachment(profile.eyeSpacingScale ?? 1.0);
            headBone.add(maleGlassesGroup);
          }
        }
      }
    };

    const { appearance: initProfile, showGlasses: initGlasses } = stateRef.current;
    if (
      !customGlbUrl &&
      initProfile.realFaceImageUrl &&
      initProfile.realFaceLandmarks &&
      initProfile.realFaceLandmarks.length >= 468
    ) {
      realRig = buildRealScannedHeadRig(
        initProfile.realFaceImageUrl,
        initProfile.realFaceLandmarks,
        initProfile,
        initGlasses
      );
      scene.add(realRig.root);
      controls.target.set(0, 1.58, 0);
      camera.position.set(0, 1.6, 0.72);
      arRing.position.set(0, 1.24, 0);
      controls.update();
      applyAppearanceRef.current = applyAppearanceToLoadedModel;
      setModelLoading(false);
    } else {
      const loader = new GLTFLoader();
      loader.load(
        resolvedUrl,
        (gltf) => {
          if (disposed) return;
          const avatar = gltf.scene;

          avatar.traverse((obj) => {
            const mesh = obj as THREE.Mesh;
            if (mesh.isMesh) {
              mesh.frustumCulled = false;
              if (mesh.morphTargetDictionary && mesh.morphTargetInfluences) {
                morphMeshes.push(mesh);
              }
              if ((obj.name === "AvatarHead" || obj.name === "Wolf3D_Head") && mesh.geometry.attributes.position) {
                sculptHeadMesh = mesh;
                baseHeadPositions = new Float32Array(
                  mesh.geometry.attributes.position.array as Float32Array
                );
              }
              if (obj.name === "Wolf3D_Glasses") {
                femaleGlassesMesh = obj;
                obj.visible = stateRef.current.showGlasses;
              }
              const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
              for (const m of mats) {
                const stdMat = m as THREE.MeshStandardMaterial;
                if (!stdMat || seenMatUuids.has(stdMat.uuid)) continue;
                const role = ROLE_BY_MAT_NAME[stdMat.name];
                if (role && stdMat.map) {
                  seenMatUuids.add(stdMat.uuid);
                  customizableEntries.push({
                    role,
                    material: stdMat,
                    originalMap: stdMat.map,
                    generatedMap: null,
                    originalNormalScale: stdMat.normalScale
                      ? stdMat.normalScale.clone()
                      : new THREE.Vector2(1, 1),
                    originalRoughness: stdMat.roughness ?? 0.5,
                  });
                }
              }
            }
            if (obj.name === "Head") {
              headBone = obj;
              baseHeadRot = obj.rotation.clone();
              baseHeadScale = obj.scale.clone();
            } else if (obj.name === "HeadTop_End") {
              headTopBone = obj;
            } else if (obj.name === "Neck") {
              neckBone = obj;
              baseNeckRot = obj.rotation.clone();
            } else if (obj.name === "LeftArm" && gender === "female") {
              obj.rotation.z += 1.12;
            } else if (obj.name === "RightArm" && gender === "female") {
              obj.rotation.z -= 1.12;
            }
          });

          applyAppearanceRef.current = applyAppearanceToLoadedModel;
          applyAppearanceToLoadedModel();

          scene.add(avatar);
          avatar.updateMatrixWorld(true);

          if (headBone) {
            const headPos = new THREE.Vector3();
            (headBone as THREE.Object3D).getWorldPosition(headPos);
            let focusY = headPos.y + 0.02;
            if (headTopBone) {
              const topPos = new THREE.Vector3();
              (headTopBone as THREE.Object3D).getWorldPosition(topPos);
              focusY = (headPos.y + topPos.y) * 0.5 - 0.02;
            }
            controls.target.set(headPos.x, focusY, headPos.z + 0.02);
            camera.position.set(headPos.x, focusY + 0.015, headPos.z + 0.72);
            arRing.position.set(headPos.x, focusY - 0.36, headPos.z);
            controls.update();
          }
          setModelLoading(false);
        },
        undefined,
        () => {
          if (!disposed) {
            setWebglUnavailable(true);
            setModelLoading(false);
          }
        }
      );
    }

    const curWeights: Record<string, number> = {};
    ALL_ARKIT_KEYS.forEach((k) => {
      curWeights[k] = 0;
    });
    let curHeadTiltX = 0;
    let curHeadTiltY = 0;
    let curHeadTiltZ = 0;
    let blinkTimer = 0;
    let nextBlink = 2.8;
    let animId = 0;
    let lastTime = performance.now();

    const computeBlendedTarget = (): ArkitExpressionTarget => {
      const { expression: expr, probabilities: probs, uncertain: isUncertain } = stateRef.current;
      if (isUncertain || expr === "uncertain") {
        return ARKIT_EXPRESSION_TARGETS.uncertain;
      }
      if (!probs || Object.keys(probs).length === 0) {
        return ARKIT_EXPRESSION_TARGETS[expr] || ARKIT_EXPRESSION_TARGETS.neutral;
      }

      const blended: Record<string, number> = {};
      ALL_ARKIT_KEYS.forEach((k) => (blended[k] = 0));
      let headTiltX = 0;
      let headTiltY = 0;
      let headTiltZ = 0;
      let totalWeight = 0;

      (Object.keys(probs) as EmotionClass[]).forEach((cls) => {
        const w = Math.max(0, probs[cls] ?? 0);
        const t = ARKIT_EXPRESSION_TARGETS[cls];
        if (!t) return;
        const weighted = cls === expr ? w * 1.55 : w * 0.75;
        totalWeight += weighted;
        for (const [k, val] of Object.entries(t.blendshapes)) {
          blended[k] = (blended[k] || 0) + val * weighted;
        }
        headTiltX += t.headTiltX * weighted;
        headTiltY += t.headTiltY * weighted;
        headTiltZ += t.headTiltZ * weighted;
      });

      if (totalWeight <= 0.001) {
        return ARKIT_EXPRESSION_TARGETS[expr] || ARKIT_EXPRESSION_TARGETS.neutral;
      }
      for (const k of ALL_ARKIT_KEYS) {
        blended[k] /= totalWeight;
      }
      return {
        blendshapes: blended,
        headTiltX: headTiltX / totalWeight,
        headTiltY: headTiltY / totalWeight,
        headTiltZ: headTiltZ / totalWeight,
        auraColor: ARKIT_EXPRESSION_TARGETS[expr]?.auraColor ?? 0x829a55,
      };
    };

    const animate = (now: number) => {
      animId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const elapsed = now * 0.001;

      const target = computeBlendedTarget();
      const liveReaction = stateRef.current.liveReactionGetter?.() ?? null;
      const hasLiveFace = Boolean(liveReaction);
      const lambda = hasLiveFace ? 13 : 8.5;

      blinkTimer += dt;
      let blinkWeight = 0;
      if (blinkTimer > nextBlink) {
        const phase = (blinkTimer - nextBlink) / 0.15;
        if (phase < 1) {
          blinkWeight = Math.sin(phase * Math.PI);
        } else {
          blinkTimer = 0;
          nextBlink = 2.4 + Math.random() * 3.0;
        }
      }

      for (const key of ALL_ARKIT_KEYS) {
        const cnnGoal = target.blendshapes[key] || 0;
        let goal = cnnGoal;
        if (liveReaction) {
          const liveVal = Math.max(0, Math.min(1, liveReaction.blendshapes[key] || 0));
          if (key === "eyeBlinkLeft" || key === "eyeBlinkRight") {
            goal = Math.max(cnnGoal, liveVal * 1.15);
          } else {
            const hasActiveCnn = Boolean(stateRef.current.probabilities);
            goal = hasActiveCnn
              ? Math.min(1, cnnGoal * 0.58 + liveVal * 0.72)
              : Math.min(1, Math.max(cnnGoal, liveVal * 1.12));
          }
        } else if (key === "eyeBlinkLeft" || key === "eyeBlinkRight") {
          goal = Math.max(goal, blinkWeight);
        }
        curWeights[key] = THREE.MathUtils.damp(curWeights[key] || 0, goal, lambda, dt);
      }

      for (const mesh of morphMeshes) {
        const dict = mesh.morphTargetDictionary!;
        const inf = mesh.morphTargetInfluences!;
        for (const [key, val] of Object.entries(curWeights)) {
          const idx = dict[key];
          if (idx !== undefined) {
            inf[idx] = val;
          }
        }
      }

      const goalPitch = liveReaction ? liveReaction.headPitch : target.headTiltX;
      const goalYaw = liveReaction ? liveReaction.headYaw : target.headTiltY;
      const goalRoll = liveReaction ? liveReaction.headRoll : target.headTiltZ;

      curHeadTiltX = THREE.MathUtils.damp(curHeadTiltX, goalPitch, hasLiveFace ? 9.5 : 5.5, dt);
      curHeadTiltY = THREE.MathUtils.damp(curHeadTiltY, goalYaw, hasLiveFace ? 9.5 : 5.5, dt);
      curHeadTiltZ = THREE.MathUtils.damp(curHeadTiltZ, goalRoll, hasLiveFace ? 9.5 : 5.5, dt);

      const idlePitch = hasLiveFace ? 0 : Math.sin(elapsed * 1.1) * 0.014;
      const idleYaw = hasLiveFace ? 0 : Math.sin(elapsed * 0.65) * 0.025;

      if (realRig) {
        realRig.updateExpressions(curWeights);
        realRig.headPivot.rotation.set(
          curHeadTiltX + idlePitch,
          curHeadTiltY + idleYaw,
          curHeadTiltZ
        );
      }

      if (headBone) {
        headBone.rotation.set(
          baseHeadRot.x + curHeadTiltX + idlePitch,
          baseHeadRot.y + curHeadTiltY + idleYaw,
          baseHeadRot.z + curHeadTiltZ
        );
      }
      if (neckBone) {
        neckBone.rotation.set(
          baseNeckRot.x + curHeadTiltX * 0.35,
          baseNeckRot.y + curHeadTiltY * 0.35,
          baseNeckRot.z + curHeadTiltZ * 0.35
        );
      }

      arRing.rotation.z = elapsed * 0.3;
      arRingMat.color.lerp(new THREE.Color(target.auraColor), 0.08);

      const preset = stateRef.current.lightingPreset;
      if (realRig) {
        // Balanced lighting preserves the scanned photo's natural skin tone without glare or harsh shadow
        hemiLight.intensity = 1.05;
        keyLight.intensity = 0.72;
        rimLight.intensity = 0.5;
        fillLight.intensity = 0.65;
      } else if (preset === "studio") {
        hemiLight.intensity = 1.05;
        keyLight.intensity = 1.95;
        rimLight.intensity = 0.9;
        fillLight.intensity = 1.05;
      } else if (preset === "rim") {
        hemiLight.intensity = 1.05;
        keyLight.intensity = 1.15;
        rimLight.intensity = 2.15;
        fillLight.intensity = 0.48;
      } else {
        hemiLight.intensity = 1.05;
        keyLight.intensity = 1.65;
        rimLight.intensity = 1.25;
        fillLight.intensity = 0.9;
      }

      controls.update();
      renderer.render(scene, camera);
    };

    animId = requestAnimationFrame(animate);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(entry.contentRect.width, 100);
        const h = Math.max(entry.contentRect.height, 100);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(container);

    return () => {
      disposed = true;
      applyAppearanceRef.current = null;
      realRig?.dispose();
      realRig = null;
      for (const entry of customizableEntries) {
        if (entry.generatedMap) {
          entry.generatedMap.dispose();
          entry.generatedMap = null;
        }
      }
      cancelAnimationFrame(animId);
      resizeObserver.disconnect();
      controls.dispose();
      arRingGeom.dispose();
      arRingMat.dispose();
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        if (mesh.material) {
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          mats.forEach((m) => m.dispose());
        }
      });
      // Actively free Chrome's GPU WebGL context slot on unmount so navigating pages never exhausts WebGL
      try {
        renderer.forceContextLoss();
      } catch {
        // Ignore if context was already lost
      }
      renderer.dispose();
    };
  }, [resolvedUrl, gender, realFaceSignature]);

  // Safety-net stylized Bitmoji Canvas renderer ONLY if browser genuinely lacks WebGL
  useEffect(() => {
    if (!webglUnavailable) return;
    const canvas = fallbackCanvasRef.current;
    if (!canvas) return;
    const ctx2d = canvas.getContext("2d");
    if (!ctx2d) return;

    const weights: Record<string, number> = {};
    ALL_ARKIT_KEYS.forEach((k) => (weights[k] = 0));
    let blinkTimer = 0;
    let nextBlink = 2.6;
    let lastTime = performance.now();
    let rafId = 0;

    const drawLoop = (now: number) => {
      rafId = requestAnimationFrame(drawLoop);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const elapsed = now * 0.001;

      const parent = canvas.parentElement;
      const w = Math.max(260, parent?.clientWidth || 320);
      const h = Math.max(260, parent?.clientHeight || 320);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

      const { appearance: ap, hasBeard: beardFlag, showGlasses: gl } = stateRef.current;
      const { expression: expr, liveReactionGetter: getLive } = stateRef.current;
      const target = ARKIT_EXPRESSION_TARGETS[expr] || ARKIT_EXPRESSION_TARGETS.neutral;
      const live = getLive?.() ?? null;
      const gd = gender;
      const hs = effectiveHairStyle;
      const bd: BeardDensity = beardFlag ? effectiveBeardDensity : "none";

      blinkTimer += dt;
      let blinkW = 0;
      if (blinkTimer > nextBlink) {
        const p = (blinkTimer - nextBlink) / 0.14;
        if (p < 1) blinkW = Math.sin(p * Math.PI);
        else {
          blinkTimer = 0;
          nextBlink = 2.5 + Math.random() * 2.5;
        }
      }

      for (const k of ALL_ARKIT_KEYS) {
        const base = target.blendshapes[k] || 0;
        let goal = live
          ? Math.min(1, Math.max(base * 0.54 + (live.blendshapes[k] || 0) * 0.76, 0))
          : base;
        if (k === "eyeBlinkLeft" || k === "eyeBlinkRight") {
          goal = Math.max(goal, live ? (live.blendshapes[k] || 0) : blinkW);
        }
        weights[k] += (goal - weights[k]) * Math.min(1, dt * 11);
      }

      ctx2d.save();
      ctx2d.scale(dpr, dpr);
      ctx2d.clearRect(0, 0, w, h);

      const cx = w * 0.5;
      const cy = h * 0.44;
      const unit = Math.min(w, h);
      const headRx = unit * 0.205 * (0.7 + 0.3 * ap.faceWidthScale);
      const headRy = unit * 0.258 * (0.74 + 0.26 * (ap.faceHeightScale ?? 1));
      const jawScale = ap.jawWidthScale * (gd === "female" ? 0.91 : 1.0);
      const jawX = headRx * (0.72 + 0.26 * jawScale);
      const cheekX = headRx * (0.98 + 0.08 * (ap.cheekboneWidthScale ?? 1));

      const yawOffset = (live?.headYaw ?? target.headTiltY) * 22;
      const pitchOffset = (live?.headPitch ?? target.headTiltX) * 16;
      const rollAngle = (live?.headRoll ?? target.headTiltZ) * 0.85;
      const idleBob = live ? 0 : Math.sin(elapsed * 1.8) * 1.8;

      ctx2d.translate(cx + yawOffset * 0.45, cy + pitchOffset * 0.45 + idleBob);

      // Hoodie Shoulders
      const shoulderW = headRx * 1.92;
      const shoulderTop = headRy * 0.92;
      const hoodieGrad = ctx2d.createLinearGradient(0, shoulderTop, 0, shoulderTop + headRy * 1.15);
      hoodieGrad.addColorStop(0, gd === "female" ? "#3A6B4C" : "#254C33");
      hoodieGrad.addColorStop(1, "#102317");
      ctx2d.fillStyle = hoodieGrad;
      ctx2d.beginPath();
      ctx2d.moveTo(-shoulderW, headRy * 2.08);
      ctx2d.quadraticCurveTo(-shoulderW * 0.95, shoulderTop + 14, -headRx * 0.62, shoulderTop);
      ctx2d.quadraticCurveTo(0, shoulderTop + 26, headRx * 0.62, shoulderTop);
      ctx2d.quadraticCurveTo(shoulderW * 0.95, shoulderTop + 14, shoulderW, headRy * 2.08);
      ctx2d.closePath();
      ctx2d.fill();

      // Neck
      const neckW = headRx * (gd === "female" ? 0.34 : 0.38);
      ctx2d.fillStyle = rgbCss(ap.skinRgb, 0.88);
      ctx2d.fillRect(-neckW, headRy * 0.65, neckW * 2, headRy * 0.42);

      ctx2d.translate(yawOffset * 0.55, pitchOffset * 0.55);
      ctx2d.rotate(rollAngle);

      // Back hair for long styles
      const hairDark = rgbCss(ap.hairRgb, 0.72);
      const hairBase = rgbCss(ap.hairRgb);
      if (hs === "layered-long" || hs === "bob") {
        ctx2d.fillStyle = hairDark;
        ctx2d.beginPath();
        ctx2d.roundRect(-headRx * 1.18, -headRy * 0.35, headRx * 2.36, hs === "layered-long" ? headRy * 1.85 : headRy * 1.35, 36);
        ctx2d.fill();
      }

      // Ears
      for (const side of [-1, 1]) {
        ctx2d.fillStyle = rgbCss(ap.skinRgb, 0.9);
        ctx2d.beginPath();
        ctx2d.ellipse(side * cheekX, headRy * 0.04, 9, 16, side * -0.14, 0, Math.PI * 2);
        ctx2d.fill();
      }

      // Sculpted Head
      ctx2d.beginPath();
      ctx2d.moveTo(0, -headRy);
      ctx2d.bezierCurveTo(headRx * 0.72, -headRy, cheekX * 1.04, -headRy * 0.45, cheekX, headRy * 0.06);
      ctx2d.bezierCurveTo(cheekX * 0.98, headRy * 0.4, jawX * 0.98, headRy * 0.64, jawX * 0.56, headRy * 0.84);
      ctx2d.quadraticCurveTo(0, headRy * 1.06, -jawX * 0.56, headRy * 0.84);
      ctx2d.bezierCurveTo(-jawX * 0.98, headRy * 0.64, -cheekX * 0.98, headRy * 0.4, -cheekX, headRy * 0.06);
      ctx2d.bezierCurveTo(-cheekX * 1.04, -headRy * 0.45, -headRx * 0.72, -headRy, 0, -headRy);
      ctx2d.closePath();
      const headGrad = ctx2d.createRadialGradient(-headRx * 0.24, -headRy * 0.28, headRx * 0.12, 0, headRy * 0.05, headRy * 1.15);
      headGrad.addColorStop(0, rgbCss(ap.skinRgb, 1.12));
      headGrad.addColorStop(0.6, rgbCss(ap.skinRgb));
      headGrad.addColorStop(1, rgbCss(ap.skinRgb, 0.75));
      ctx2d.fillStyle = headGrad;
      ctx2d.fill();

      // Jaw beard
      if (bd !== "none") {
        ctx2d.fillStyle = rgbCss(ap.hairRgb, 0.92, bd === "stubble" ? 0.35 : 0.85);
        ctx2d.beginPath();
        ctx2d.moveTo(-cheekX * 0.96, 0);
        ctx2d.bezierCurveTo(-cheekX * 0.96, headRy * 0.42, -jawX * 0.95, headRy * 0.68, -jawX * 0.54, headRy * 0.88);
        ctx2d.quadraticCurveTo(0, headRy * 1.06, jawX * 0.54, headRy * 0.88);
        ctx2d.bezierCurveTo(jawX * 0.95, headRy * 0.68, cheekX * 0.96, headRy * 0.42, cheekX * 0.96, 0);
        ctx2d.bezierCurveTo(cheekX * 0.82, headRy * 0.42, jawX * 0.7, headRy * 0.7, 0, headRy * 0.66);
        ctx2d.bezierCurveTo(-jawX * 0.7, headRy * 0.7, -cheekX * 0.82, headRy * 0.42, -cheekX * 0.96, 0);
        ctx2d.fill();
      }

      // Almond Eyes
      const eyeX = headRx * 0.37 * (ap.eyeSpacingScale ?? 1);
      const eyeY = -headRy * 0.04;
      const eyeHalfW = headRx * 0.2;
      const blink = (weights.eyeBlinkLeft + weights.eyeBlinkRight) * 0.5;
      const eyeOpenH = Math.max(2, headRy * 0.1 * (ap.eyeSizeScale ?? 1) * (1 - blink * 0.88));
      for (const side of [-1, 1]) {
        const ex = side * eyeX;
        ctx2d.save();
        ctx2d.beginPath();
        ctx2d.ellipse(ex, eyeY, eyeHalfW, eyeOpenH, 0, 0, Math.PI * 2);
        ctx2d.fillStyle = "#FAF8F4";
        ctx2d.fill();
        ctx2d.clip();
        if (eyeOpenH > 3) {
          const ir = Math.min(eyeHalfW * 0.54, headRy * 0.09);
          ctx2d.fillStyle = rgbCss(ap.eyeRgb);
          ctx2d.beginPath();
          ctx2d.arc(ex, eyeY, ir, 0, Math.PI * 2);
          ctx2d.fill();
          ctx2d.fillStyle = "#111216";
          ctx2d.beginPath();
          ctx2d.arc(ex, eyeY, ir * 0.44, 0, Math.PI * 2);
          ctx2d.fill();
          ctx2d.fillStyle = "rgba(255,255,255,0.95)";
          ctx2d.beginPath();
          ctx2d.arc(ex + ir * 0.28, eyeY - ir * 0.28, ir * 0.22, 0, Math.PI * 2);
          ctx2d.fill();
        }
        ctx2d.restore();
      }

      // Brows
      const browLift = weights.browInnerUp * 7 - ((weights.browDownLeft + weights.browDownRight) * 0.5) * 6;
      ctx2d.strokeStyle = hairBase;
      ctx2d.lineWidth = 4.2;
      ctx2d.lineCap = "round";
      for (const side of [-1, 1]) {
        ctx2d.beginPath();
        ctx2d.moveTo(side * (eyeX - 13), eyeY - 16 - browLift * 0.6);
        ctx2d.quadraticCurveTo(side * eyeX, eyeY - 22 - browLift, side * (eyeX + 14), eyeY - 16);
        ctx2d.stroke();
      }

      // Lips & Smile
      const smile = (weights.mouthSmileLeft + weights.mouthSmileRight) * 0.5;
      const frown = (weights.mouthFrownLeft + weights.mouthFrownRight) * 0.5;
      const jawOpen = Math.max(weights.jawOpen, weights.mouthOpen);
      const mHalf = headRx * 0.27 * ap.mouthWidthScale;
      const mY = headRy * 0.47;
      const cY = mY - smile * 8 + frown * 8;
      if (jawOpen > 0.14 || smile > 0.35) {
        ctx2d.fillStyle = "#361116";
        ctx2d.beginPath();
        ctx2d.ellipse(0, mY + jawOpen * 6, mHalf * 0.8, 3 + jawOpen * 10, 0, 0, Math.PI * 2);
        ctx2d.fill();
      }
      ctx2d.strokeStyle = rgbCss(ap.lipRgb);
      ctx2d.lineWidth = 5;
      ctx2d.beginPath();
      ctx2d.moveTo(-mHalf, cY);
      ctx2d.quadraticCurveTo(0, mY + jawOpen * 8 + smile * 5, mHalf, cY);
      ctx2d.stroke();

      // Integrated Hair Crown
      ctx2d.fillStyle = hairBase;
      ctx2d.beginPath();
      ctx2d.moveTo(-cheekX * 1.0, -headRy * 0.28);
      ctx2d.bezierCurveTo(-cheekX * 1.12, -headRy * 0.85, -headRx * 0.65, -headRy * 1.18, 0, -headRy * 1.16);
      ctx2d.bezierCurveTo(headRx * 0.65, -headRy * 1.18, cheekX * 1.12, -headRy * 0.85, cheekX * 1.0, -headRy * 0.28);
      ctx2d.quadraticCurveTo(cheekX * 0.6, -headRy * 0.52, 0, -headRy * 0.58);
      ctx2d.quadraticCurveTo(-cheekX * 0.6, -headRy * 0.52, -cheekX * 1.0, -headRy * 0.28);
      ctx2d.fill();

      if (gl) {
        ctx2d.strokeStyle = "#18221D";
        ctx2d.lineWidth = 2.6;
        for (const side of [-1, 1]) {
          ctx2d.strokeRect(side * eyeX - eyeHalfW * 1.1, eyeY - eyeHalfW * 0.75, eyeHalfW * 2.2, eyeHalfW * 1.5);
        }
      }

      ctx2d.restore();
    };

    rafId = requestAnimationFrame(drawLoop);
    return () => cancelAnimationFrame(rafId);
  }, [webglUnavailable, gender, effectiveHairStyle, effectiveBeardDensity]);

  return (
    <div className={`relative w-full h-full min-h-[320px] ${className}`}>
      {webglUnavailable ? (
        <canvas
          ref={fallbackCanvasRef}
          className="w-full h-full"
          aria-label={`Interactive ${gender} 3D AR Avatar expressing ${expression}`}
        />
      ) : (
        <div
          ref={containerRef}
          className="w-full h-full cursor-grab active:cursor-grabbing"
          aria-label={`Interactive ${gender} 3D AR Avatar expressing ${expression}`}
        />
      )}
      {modelLoading && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#EAF3EC]/75 text-xs text-[#506658]">
          Loading {gender} 3D AR Avatar...
        </div>
      )}
    </div>
  );
};
