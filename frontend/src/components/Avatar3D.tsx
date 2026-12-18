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

interface RealFaceRigController {
  root: THREE.Group;
  headPivot: THREE.Group;
  updateExpressions: (w: Record<string, number>) => void;
  setGlassesVisible: (visible: boolean) => void;
  dispose: () => void;
}

const RF_FACE_OVAL_LOOP = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378,
  400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21,
  54, 103, 67, 109,
];
const RF_LEFT_UPPER_LID = [159, 158, 160, 161, 246];
const RF_LEFT_LOWER_LID = [145, 144, 153, 154, 163];
const RF_RIGHT_UPPER_LID = [386, 385, 387, 388, 466];
const RF_RIGHT_LOWER_LID = [374, 373, 380, 381, 390];
const RF_LEFT_INNER_BROW = [107, 66, 55];
const RF_LEFT_OUTER_BROW = [70, 63, 105, 52, 53, 46];
const RF_RIGHT_INNER_BROW = [336, 296, 285];
const RF_RIGHT_OUTER_BROW = [300, 293, 334, 282, 283, 276];
const RF_LEFT_MOUTH_CORNER = [61, 185, 40, 146, 78, 95, 43, 57, 202, 212];
const RF_RIGHT_MOUTH_CORNER = [291, 409, 270, 375, 308, 324, 273, 287, 422, 432];
const RF_UPPER_LIP_CENTER = [0, 11, 12, 13, 37, 39, 267, 269, 72, 73, 302, 303];
const RF_LOWER_JAW_GROUP = [
  14, 15, 16, 17, 84, 85, 86, 87, 178, 88, 314, 315, 316, 317, 402, 318,
  199, 200, 175, 152, 148, 377, 176, 400, 149, 378, 150, 379,
];
const RF_LEFT_CHEEK_APPLE = [118, 119, 120, 205, 50, 101];
const RF_RIGHT_CHEEK_APPLE = [347, 348, 349, 425, 280, 330];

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
 * Builds an interactive 3D photo-mapped face mesh directly from the user's
 * scanned 468 MediaPipe landmarks & camera frame, keeping the back cranium & hair
 * strictly behind the face plane so the user's real face is crystal clear.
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

  // Emissive-assisted photo material keeps natural real skin & beard fidelity cleanly lit
  const faceMat = new THREE.MeshStandardMaterial({
    map: faceTex,
    roughness: 0.88,
    metalness: 0.0,
    emissiveMap: faceTex,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.38,
  });

  // Stitched boundary extension pulling forehead hair, temples & jawline from the padded photo
  const ringCount = RF_FACE_OVAL_LOOP.length;
  const skirtPos = new Float32Array(ringCount * 2 * 3);
  const skirtUv = new Float32Array(ringCount * 2 * 2);
  const skirtIndices: number[] = [];

  for (let k = 0; k < ringCount; k++) {
    const idx = RF_FACE_OVAL_LOOP[k];
    const rx = restPos[idx * 3];
    const ry = restPos[idx * 3 + 1];
    const rz = restPos[idx * 3 + 2];

    skirtPos[k * 3] = rx;
    skirtPos[k * 3 + 1] = ry;
    skirtPos[k * 3 + 2] = rz;
    skirtUv[k * 2] = uvArr[idx * 2];
    skirtUv[k * 2 + 1] = uvArr[idx * 2 + 1];

    const isTop = ry > 0.02;
    const expandX = isTop ? 1.09 : 1.02;
    const expandY = isTop ? 1.15 : 1.03;
    const ox = rx * expandX;
    const oy = ry * expandY;
    const oz = rz - 0.036;

    const ok = ringCount + k;
    skirtPos[ok * 3] = ox;
    skirtPos[ok * 3 + 1] = oy;
    skirtPos[ok * 3 + 2] = oz;

    const uOut = lm[idx].x + (lm[idx].x - cx) * (isTop ? 0.14 : 0.04);
    const vOut = 1 - (lm[idx].y + (lm[idx].y - cy) * (isTop ? 0.22 : 0.05));
    skirtUv[ok * 2] = Math.max(0.01, Math.min(0.99, uOut));
    skirtUv[ok * 2 + 1] = Math.max(0.01, Math.min(0.99, vOut));

    const nextK = (k + 1) % ringCount;
    skirtIndices.push(k, ok, nextK, nextK, ok, ringCount + nextK);
  }

  const skirtGeom = new THREE.BufferGeometry();
  const skirtLivePos = new Float32Array(skirtPos);
  skirtGeom.setAttribute("position", new THREE.BufferAttribute(skirtLivePos, 3));
  skirtGeom.setAttribute("uv", new THREE.BufferAttribute(skirtUv, 2));
  skirtGeom.setIndex(skirtIndices);
  skirtGeom.computeVertexNormals();

  const warmSkin = resolveWarmPixarSkinRgb(appearance.skinRgb);
  const skinMat = new THREE.MeshStandardMaterial({
    color: rgbCss(warmSkin, 0.94),
    roughness: 0.72,
    metalness: 0.0,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: rgbCss(appearance.hairRgb),
    roughness: 0.74,
    metalness: 0.02,
  });
  const shirtColor = resolveStylizedShirtColor(appearance.shirtRgb, "male");
  const shirtMat = new THREE.MeshStandardMaterial({
    color: shirtColor,
    roughness: 0.82,
    metalness: 0.0,
  });

  // Neck + shirt bust centered behind the scanned jaw
  const bustGroup = new THREE.Group();
  root.add(bustGroup);

  const neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.052, 0.125, 28), skinMat);
  neckMesh.position.set(0, 1.465, -0.055);
  bustGroup.add(neckMesh);

  const shouldersMesh = new THREE.Mesh(new THREE.SphereGeometry(0.145, 34, 22), shirtMat);
  shouldersMesh.scale.set(1.24, 0.62, 0.66);
  shouldersMesh.position.set(0, 1.355, -0.058);
  bustGroup.add(shouldersMesh);

  const collarMesh = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.015, 12, 32), shirtMat);
  collarMesh.rotation.x = Math.PI / 2 - 0.14;
  collarMesh.scale.set(1.16, 0.9, 1);
  collarMesh.position.set(0, 1.425, -0.052);
  bustGroup.add(collarMesh);

  // Head Pivot & Face Mesh
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.6, 0);
  root.add(headPivot);

  const realFaceMesh = new THREE.Mesh(faceGeom, faceMat);
  const skirtMesh = new THREE.Mesh(skirtGeom, faceMat);
  headPivot.add(realFaceMesh, skirtMesh);

  // Back Cranium + Hair Crown positioned strictly behind z <= -0.028 so it NEVER occludes the scanned face
  const headW = Math.max(0.075, Math.abs(restPos[454 * 3] - restPos[234 * 3]) * 0.5);
  const craniumLower = new THREE.Mesh(new THREE.SphereGeometry(0.092, 28, 22), skinMat);
  craniumLower.scale.set(headW / 0.092, 1.06, 0.78);
  craniumLower.position.set(0, -0.004, -0.105);
  headPivot.add(craniumLower);

  const hairCrown = new THREE.Mesh(
    new THREE.SphereGeometry(0.098, 32, 24, 0, Math.PI * 2, 0, Math.PI * 0.52),
    hairMat
  );
  hairCrown.scale.set((headW / 0.092) * 1.04, 1.12, 0.84);
  hairCrown.position.set(0, 0.014, -0.106);
  hairCrown.rotation.x = -0.48;
  headPivot.add(hairCrown);

  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.019, 14, 12), skinMat);
    ear.scale.set(0.45, 1.12, 0.62);
    ear.position.set(side * (headW + 0.003), 0.004, -0.062);
    ear.rotation.y = side * 0.28;
    headPivot.add(ear);
  }

  const mouthCenterX = (restPos[13 * 3] + restPos[14 * 3]) * 0.5;
  const mouthCenterY = (restPos[13 * 3 + 1] + restPos[14 * 3 + 1]) * 0.5;
  const mouthCenterZ = (restPos[13 * 3 + 2] + restPos[14 * 3 + 2]) * 0.5;
  const mouthCavityMat = new THREE.MeshBasicMaterial({ color: 0x2b0b10 });
  const mouthCavity = new THREE.Mesh(new THREE.PlaneGeometry(0.055, 0.036), mouthCavityMat);
  mouthCavity.position.set(mouthCenterX, mouthCenterY - 0.004, mouthCenterZ - 0.01);
  headPivot.add(mouthCavity);

  const teethMat = new THREE.MeshBasicMaterial({ color: 0xf4f1ea });
  const teethStrip = new THREE.Mesh(new THREE.PlaneGeometry(0.036, 0.009), teethMat);
  teethStrip.position.set(mouthCenterX, mouthCenterY + 0.003, mouthCenterZ - 0.008);
  headPivot.add(teethStrip);

  const glassesGroup = buildGlassesGroup(appearance.eyeSpacingScale ?? 1.0);
  glassesGroup.position.set(0, -0.004, -0.072);
  glassesGroup.visible = showGlasses;
  headPivot.add(glassesGroup);

  const ovalIndexLookup = new Map<number, number>();
  RF_FACE_OVAL_LOOP.forEach((lmIdx, ovalIdx) => ovalIndexLookup.set(lmIdx, ovalIdx));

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

    for (let i = 0; i < RF_LEFT_UPPER_LID.length; i++) {
      const ui = RF_LEFT_UPPER_LID[i];
      const li = RF_LEFT_LOWER_LID[i];
      const span = Math.max(0.002, restPos[ui * 3 + 1] - restPos[li * 3 + 1]);
      const closeRatio = Math.min(1.05, blinkL * 0.92 + squintL * 0.25);
      arr[ui * 3 + 1] -= span * closeRatio * 0.72 - span * wideL * 0.22;
      arr[li * 3 + 1] += span * closeRatio * 0.28 - span * wideL * 0.08;
    }
    for (let i = 0; i < RF_RIGHT_UPPER_LID.length; i++) {
      const ui = RF_RIGHT_UPPER_LID[i];
      const li = RF_RIGHT_LOWER_LID[i];
      const span = Math.max(0.002, restPos[ui * 3 + 1] - restPos[li * 3 + 1]);
      const closeRatio = Math.min(1.05, blinkR * 0.92 + squintR * 0.25);
      arr[ui * 3 + 1] -= span * closeRatio * 0.72 - span * wideR * 0.22;
      arr[li * 3 + 1] += span * closeRatio * 0.28 - span * wideR * 0.08;
    }

    for (const idx of RF_LEFT_INNER_BROW) {
      arr[idx * 3 + 1] += browInUp * 0.01 - browDownL * 0.009;
      arr[idx * 3] += browDownL * 0.003;
    }
    for (const idx of RF_LEFT_OUTER_BROW) {
      arr[idx * 3 + 1] += browOutUpL * 0.009 - browDownL * 0.004;
    }
    for (const idx of RF_RIGHT_INNER_BROW) {
      arr[idx * 3 + 1] += browInUp * 0.01 - browDownR * 0.009;
      arr[idx * 3] -= browDownR * 0.003;
    }
    for (const idx of RF_RIGHT_OUTER_BROW) {
      arr[idx * 3 + 1] += browOutUpR * 0.009 - browDownR * 0.004;
    }

    for (const idx of RF_LEFT_MOUTH_CORNER) {
      const dx = restPos[idx * 3] - mouthCenterX;
      const wC = Math.min(1, Math.abs(dx) / 0.025);
      arr[idx * 3] -= smileL * 0.0055 * wC;
      arr[idx * 3 + 1] += (smileL * 0.01 - frownL * 0.009 - jawOpen * 0.006) * wC;
      arr[idx * 3 + 2] -= smileL * 0.003 * wC;
    }
    for (const idx of RF_RIGHT_MOUTH_CORNER) {
      const dx = restPos[idx * 3] - mouthCenterX;
      const wC = Math.min(1, Math.abs(dx) / 0.025);
      arr[idx * 3] += smileR * 0.0055 * wC;
      arr[idx * 3 + 1] += (smileR * 0.01 - frownR * 0.009 - jawOpen * 0.006) * wC;
      arr[idx * 3 + 2] -= smileR * 0.003 * wC;
    }
    for (const idx of RF_LEFT_CHEEK_APPLE) {
      arr[idx * 3 + 1] += cheekL * 0.005;
      arr[idx * 3 + 2] += cheekL * 0.003;
    }
    for (const idx of RF_RIGHT_CHEEK_APPLE) {
      arr[idx * 3 + 1] += cheekR * 0.005;
      arr[idx * 3 + 2] += cheekR * 0.003;
    }

    for (const idx of RF_UPPER_LIP_CENTER) {
      arr[idx * 3 + 1] += upperUp * 0.005 + sneer * 0.006 + jawOpen * 0.003;
    }
    const chinDrop = jawOpen * 0.024;
    for (const idx of RF_LOWER_JAW_GROUP) {
      const rel = Math.max(0.25, Math.min(1, (-restPos[idx * 3 + 1] + 0.02) / 0.11));
      arr[idx * 3 + 1] -= chinDrop * rel;
      arr[idx * 3 + 2] -= chinDrop * 0.25 * rel;
    }

    (faceGeom.attributes.position as THREE.BufferAttribute).needsUpdate = true;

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
      faceGeom.dispose();
      faceMat.dispose();
      skirtGeom.dispose();
      skinMat.dispose();
      hairMat.dispose();
      shirtMat.dispose();
      mouthCavityMat.dispose();
      teethMat.dispose();
      root.traverse((obj) => {
        const m = obj as THREE.Mesh;
        m.geometry?.dispose();
      });
    },
  };
}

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
      mouthSmileLeft: 0.22,
      mouthSmileRight: 0.22,
      eyeSquintLeft: 0.02,
      eyeSquintRight: 0.02,
    },
    headTiltX: -0.01,
    headTiltY: 0,
    headTiltZ: 0,
    auraColor: 0x829a55,
  },
  happy: {
    blendshapes: {
      mouthSmileLeft: 0.96,
      mouthSmileRight: 0.96,
      cheekSquintLeft: 0.65,
      cheekSquintRight: 0.65,
      eyeSquintLeft: 0.36,
      eyeSquintRight: 0.36,
      browInnerUp: 0.22,
      browOuterUpLeft: 0.26,
      browOuterUpRight: 0.26,
      jawOpen: 0.42,
      mouthOpen: 0.4,
    },
    headTiltX: -0.03,
    headTiltY: 0.02,
    headTiltZ: 0.02,
    auraColor: 0x9ec46a,
  },
  sad: {
    blendshapes: {
      mouthFrownLeft: 0.92,
      mouthFrownRight: 0.92,
      browInnerUp: 0.92,
      browDownLeft: 0.1,
      browDownRight: 0.1,
      eyeSquintLeft: 0.18,
      eyeSquintRight: 0.18,
      eyeLookDownLeft: 0.24,
      eyeLookDownRight: 0.24,
    },
    headTiltX: 0.03,
    headTiltY: -0.02,
    headTiltZ: -0.03,
    auraColor: 0x648c82,
  },
  angry: {
    blendshapes: {
      browDownLeft: 0.96,
      browDownRight: 0.96,
      eyeSquintLeft: 0.26,
      eyeSquintRight: 0.26,
      noseSneerLeft: 0.55,
      noseSneerRight: 0.55,
      mouthPressLeft: 0.45,
      mouthPressRight: 0.45,
      mouthFrownLeft: 0.78,
      mouthFrownRight: 0.78,
      jawOpen: 0.24,
      mouthUpperUpLeft: 0.28,
      mouthUpperUpRight: 0.28,
    },
    headTiltX: 0.01,
    headTiltY: 0,
    headTiltZ: -0.015,
    auraColor: 0xd97762,
  },
  surprise: {
    blendshapes: {
      browInnerUp: 0.96,
      browOuterUpLeft: 0.94,
      browOuterUpRight: 0.94,
      eyeWideLeft: 0.96,
      eyeWideRight: 0.96,
      jawOpen: 0.88,
      mouthOpen: 0.82,
      mouthFunnel: 0.78,
    },
    headTiltX: -0.04,
    headTiltY: 0,
    headTiltZ: 0,
    auraColor: 0xb4cf78,
  },
  fear: {
    blendshapes: {
      browInnerUp: 0.95,
      browOuterUpLeft: 0.42,
      browOuterUpRight: 0.42,
      eyeWideLeft: 0.94,
      eyeWideRight: 0.94,
      mouthStretchLeft: 0.78,
      mouthStretchRight: 0.78,
      mouthFrownLeft: 0.36,
      mouthFrownRight: 0.36,
      jawOpen: 0.56,
      mouthOpen: 0.5,
      noseSneerLeft: 0.16,
      noseSneerRight: 0.16,
    },
    headTiltX: -0.03,
    headTiltY: -0.03,
    headTiltZ: -0.02,
    auraColor: 0xc5a869,
  },
  disgust: {
    blendshapes: {
      noseSneerLeft: 0.95,
      noseSneerRight: 0.95,
      mouthUpperUpLeft: 0.78,
      mouthUpperUpRight: 0.38,
      browDownLeft: 0.76,
      browDownRight: 0.76,
      eyeSquintLeft: 0.38,
      eyeSquintRight: 0.38,
      mouthFrownLeft: 0.68,
      mouthFrownRight: 0.68,
      jawOpen: 0.22,
    },
    headTiltX: -0.015,
    headTiltY: 0.04,
    headTiltZ: 0.03,
    auraColor: 0x7c8c4e,
  },
  uncertain: {
    blendshapes: {
      browInnerUp: 0.22,
      eyeSquintLeft: 0.1,
      eyeSquintRight: 0.1,
      mouthPressLeft: 0.14,
      mouthPressRight: 0.14,
    },
    headTiltX: 0,
    headTiltY: 0.03,
    headTiltZ: 0.03,
    auraColor: 0x7a867d,
  },
};

const ALL_ARKIT_KEYS = Array.from(
  new Set([
    ...Object.values(ARKIT_EXPRESSION_TARGETS).flatMap((t) => Object.keys(t.blendshapes)),
    "eyeBlinkLeft",
    "eyeBlinkRight",
    "browOuterUpLeft",
    "browOuterUpRight",
    "mouthFunnel",
    "mouthStretchLeft",
    "mouthStretchRight",
    "mouthUpperUpLeft",
    "mouthUpperUpRight",
    "eyeLookDownLeft",
    "eyeLookDownRight",
  ])
);

const DEFAULT_MALE_APPEARANCE: UserAppearanceProfile = {
  skinRgb: [204, 148, 114],
  skinHex: "#cc9472",
  hairRgb: [46, 32, 24],
  hairHex: "#2e2018",
  eyeRgb: [72, 46, 30],
  eyeHex: "#482e1e",
  lipRgb: [176, 108, 94],
  lipHex: "#b06c5e",
  shirtRgb: [46, 98, 162],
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
  skinRgb: [218, 166, 134],
  skinHex: "#daa686",
  lipRgb: [188, 98, 96],
  lipHex: "#bc6260",
  shirtRgb: [64, 118, 94],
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

function resolveWarmPixarSkinRgb(skinRgb: RgbColor): RgbColor {
  const luma = 0.299 * skinRgb[0] + 0.587 * skinRgb[1] + 0.114 * skinRgb[2];
  const lift = luma < 155 ? Math.min(1.44, 164 / Math.max(55, luma)) : 1.05;
  return [
    clampChannel(skinRgb[0] * lift + 10),
    clampChannel(skinRgb[1] * lift + 5),
    clampChannel(skinRgb[2] * lift),
  ];
}

function resolveStylizedShirtColor(shirtRgb?: RgbColor, gender: AvatarGender = "male"): THREE.Color {
  const fallback: RgbColor = gender === "female" ? [58, 114, 92] : [44, 98, 162];
  if (!shirtRgb) {
    return new THREE.Color(fallback[0] / 255, fallback[1] / 255, fallback[2] / 255);
  }
  const luma = 0.299 * shirtRgb[0] + 0.587 * shirtRgb[1] + 0.114 * shirtRgb[2];
  if (luma < 45 || luma > 215) {
    return new THREE.Color(fallback[0] / 255, fallback[1] / 255, fallback[2] / 255);
  }
  return new THREE.Color(
    Math.max(32, shirtRgb[0]) / 255,
    Math.max(36, shirtRgb[1]) / 255,
    Math.max(44, shirtRgb[2]) / 255
  );
}

/**
 * Generates warm Pixar face skin texture aligned cleanly with SphereGeometry(..., -Math.PI/2)
 * where (u=0.5, v=0.5) faces straight forward (+Z). Includes cheek blush, nose warmth,
 * and subtly feathered beard/stubble tint when detected.
 */
function createPixarHeadTexture(
  skinRgb: RgbColor,
  hairRgb: RgbColor,
  showBeard: boolean,
  beardDensity: BeardDensity,
  hasMustache: boolean
): THREE.CanvasTexture {
  const W = 1024;
  const H = 512;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;

  const warmSkin = resolveWarmPixarSkinRgb(skinRgb);
  ctx.fillStyle = rgbCss(warmSkin);
  ctx.fillRect(0, 0, W, H);

  const faceGrad = ctx.createLinearGradient(0, H * 0.18, 0, H * 0.92);
  faceGrad.addColorStop(0, rgbCss(warmSkin, 1.05));
  faceGrad.addColorStop(0.55, rgbCss(warmSkin));
  faceGrad.addColorStop(1, rgbCss(warmSkin, 0.93));
  ctx.fillStyle = faceGrad;
  ctx.fillRect(0, 0, W, H);

  // Soft warm rosy cheek apples
  for (const side of [-1, 1]) {
    const cx = W * (0.5 + side * 0.088);
    const cy = H * 0.56;
    const blush = ctx.createRadialGradient(cx, cy, 4, cx, cy, W * 0.068);
    blush.addColorStop(0, "rgba(232, 108, 96, 0.25)");
    blush.addColorStop(0.6, "rgba(232, 108, 96, 0.1)");
    blush.addColorStop(1, "rgba(232, 108, 96, 0)");
    ctx.fillStyle = blush;
    ctx.beginPath();
    ctx.arc(cx, cy, W * 0.068, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle nose warmth
  const noseBlush = ctx.createRadialGradient(W * 0.5, H * 0.53, 3, W * 0.5, H * 0.53, W * 0.042);
  noseBlush.addColorStop(0, "rgba(230, 114, 98, 0.2)");
  noseBlush.addColorStop(1, "rgba(230, 114, 98, 0)");
  ctx.fillStyle = noseBlush;
  ctx.beginPath();
  ctx.arc(W * 0.5, H * 0.53, W * 0.042, 0, Math.PI * 2);
  ctx.fill();

  if (showBeard || hasMustache) {
    const strength = beardDensity === "full" ? 0.52 : beardDensity === "trimmed" ? 0.38 : 0.24;
    ctx.save();
    if (showBeard) {
      ctx.filter = "blur(10px)";
      ctx.fillStyle = rgbCss(hairRgb, 0.88, strength);
      ctx.beginPath();
      ctx.moveTo(W * 0.33, H * 0.57);
      ctx.quadraticCurveTo(W * 0.4, H * 0.69, W * 0.5, H * 0.7);
      ctx.quadraticCurveTo(W * 0.6, H * 0.69, W * 0.67, H * 0.57);
      ctx.lineTo(W * 0.69, H * 0.8);
      ctx.quadraticCurveTo(W * 0.5, H * 0.92, W * 0.31, H * 0.8);
      ctx.closePath();
      ctx.fill();

      ctx.filter = "blur(7px)";
      ctx.fillStyle = rgbCss(warmSkin, 1.0, 0.96);
      ctx.beginPath();
      ctx.ellipse(W * 0.5, H * 0.64, W * 0.064, H * 0.052, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    if (showBeard || hasMustache) {
      ctx.filter = "blur(4px)";
      ctx.fillStyle = rgbCss(hairRgb, 0.84, Math.min(0.55, strength + 0.1));
      ctx.beginPath();
      ctx.moveTo(W * 0.448, H * 0.596);
      ctx.quadraticCurveTo(W * 0.478, H * 0.578, W * 0.5, H * 0.584);
      ctx.quadraticCurveTo(W * 0.522, H * 0.578, W * 0.552, H * 0.596);
      ctx.quadraticCurveTo(W * 0.52, H * 0.594, W * 0.5, H * 0.599);
      ctx.quadraticCurveTo(W * 0.48, H * 0.594, W * 0.448, H * 0.596);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Generates an entire bright Pixar eyeball texture facing +Z at (u=0.5, v=0.5).
 */
function createPixarEyeTexture(eyeRgb: RgbColor): THREE.CanvasTexture {
  const W = 1024;
  const H = 512;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#fbfaf6";
  ctx.fillRect(0, 0, W, H);

  const cx = W * 0.5;
  const cy = H * 0.5;
  const irisRy = H * 0.2;

  const baseR = Math.max(84, eyeRgb[0] * 1.45);
  const baseG = Math.max(58, eyeRgb[1] * 1.35);
  const baseB = Math.max(38, eyeRgb[2] * 1.25);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(2.0, 1.0);

  ctx.fillStyle = "#171314";
  ctx.beginPath();
  ctx.arc(0, 0, irisRy, 0, Math.PI * 2);
  ctx.fill();

  const irisGrad = ctx.createRadialGradient(0, 0, irisRy * 0.14, 0, 0, irisRy * 0.92);
  irisGrad.addColorStop(0, rgbCss([baseR * 1.45, baseG * 1.38, baseB * 1.2]));
  irisGrad.addColorStop(0.58, rgbCss([baseR, baseG, baseB]));
  irisGrad.addColorStop(1, rgbCss([baseR * 0.45, baseG * 0.45, baseB * 0.48]));
  ctx.fillStyle = irisGrad;
  ctx.beginPath();
  ctx.arc(0, 0, irisRy * 0.92, 0, Math.PI * 2);
  ctx.fill();

  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    ctx.strokeStyle = i % 2 === 0 ? "rgba(255,240,210,0.2)" : "rgba(20,12,8,0.2)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * irisRy * 0.4, Math.sin(a) * irisRy * 0.4);
    ctx.lineTo(Math.cos(a) * irisRy * 0.88, Math.sin(a) * irisRy * 0.88);
    ctx.stroke();
  }

  ctx.fillStyle = "#0b0c10";
  ctx.beginPath();
  ctx.arc(0, 0, irisRy * 0.44, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "rgba(255, 255, 255, 0.98)";
  ctx.beginPath();
  ctx.arc(irisRy * 0.25, -irisRy * 0.24, irisRy * 0.165, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "rgba(255, 255, 255, 0.78)";
  ctx.beginPath();
  ctx.arc(-irisRy * 0.2, irisRy * 0.22, irisRy * 0.08, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Sculpts a warm, friendly, rounded Pixar/Bitmoji head (NO pinched alien cone chin),
 * unified sculpted nose, soft eye sockets, and soft rounded cheeks.
 */
function createPixarHeadGeometry(profile: UserAppearanceProfile, gender: AvatarGender): THREE.BufferGeometry {
  const geom = new THREE.SphereGeometry(0.102, 84, 64, -Math.PI / 2, Math.PI * 2, 0, Math.PI);
  const pos = geom.attributes.position;

  const widthMul = 0.88 + 0.14 * profile.faceWidthScale;
  const heightMul = 1.07 * (0.93 + 0.07 * (profile.faceHeightScale ?? 1));
  const jawMul = Math.max(0.92, (0.86 + 0.16 * profile.jawWidthScale) * (gender === "female" ? 0.95 : 1.02));
  const chinMul = Math.max(0.86, (0.82 + 0.18 * (profile.chinWidthScale ?? 1)) * (gender === "female" ? 0.94 : 1.0));
  const noseW = 0.88 + 0.12 * profile.noseWidthScale;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    x *= widthMul;
    y *= heightMul;
    z *= 0.95;

    if (y < 0.01) {
      // Friendly full Pixar jaw curving gracefully into a warm rounded chin (never pointy)
      const lowT = Math.min(1, (-y + 0.01) / 0.11);
      x *= THREE.MathUtils.lerp(1.0, 0.94 * jawMul, Math.pow(lowT, 1.45));
      if (y < -0.062) {
        const chinT = Math.min(1, (-y - 0.062) / 0.05);
        x *= THREE.MathUtils.lerp(1.0, 0.86 * chinMul, chinT * chinT);
        if (z > 0.015) {
          z += 0.004 * (1 - Math.abs(x) / 0.06) * chinT;
        }
      }
    } else {
      const topT = Math.min(1, y / 0.108);
      x *= 1 + 0.025 * Math.sin(topT * Math.PI);
    }

    if (z > 0.028) {
      // Gentle eye sockets
      const sL = Math.hypot((x + 0.0365) / 0.025, (y - 0.015) / 0.019);
      const sR = Math.hypot((x - 0.0365) / 0.025, (y - 0.015) / 0.019);
      const socketMask = Math.exp(-sL * sL * 1.6) + Math.exp(-sR * sR * 1.6);
      z -= 0.0115 * Math.min(1.05, socketMask);

      // Soft brow ridge
      const brow = Math.exp(-Math.pow((y - 0.044) / 0.014, 2) - Math.pow(x / 0.06, 2));
      z += 0.0038 * brow;

      // Smooth unified Pixar nose sculpted seamlessly from head surface
      const bridge = Math.exp(-Math.pow(x / (0.009 * noseW), 2) - Math.pow((y - 0.004) / 0.018, 2));
      const tip = Math.exp(-Math.pow(x / (0.013 * noseW), 2) - Math.pow((y + 0.011) / 0.0105, 2));
      const alaL = Math.exp(-Math.pow((x + 0.011 * noseW) / 0.006, 2) - Math.pow((y + 0.013) / 0.006, 2));
      const alaR = Math.exp(-Math.pow((x - 0.011 * noseW) / 0.006, 2) - Math.pow((y + 0.013) / 0.006, 2));
      z += 0.0075 * bridge + 0.0165 * tip + 0.006 * (alaL + alaR);
      y -= 0.002 * tip;

      // Full friendly cheeks
      const cheekL = Math.exp(-Math.pow((x + 0.056) / 0.027, 2) - Math.pow((y + 0.016) / 0.022, 2));
      const cheekR = Math.exp(-Math.pow((x - 0.056) / 0.027, 2) - Math.pow((y + 0.016) / 0.022, 2));
      z += 0.006 * (cheekL + cheekR);
    }

    pos.setXYZ(i, x, y, z);
  }

  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds crisp Pixar hair without any horizontal headband ridge: smooth backward-tilted
 * cranial dome + sculpted sweeping 3D waves sitting cleanly across the upper crown.
 */
function buildPixarHairGroup(
  style: AvatarHairStyle,
  hairMat: THREE.MeshPhysicalMaterial,
  hairDarkMat: THREE.MeshPhysicalMaterial,
  widthMul: number,
  gender: AvatarGender
): THREE.Group {
  const hairGroup = new THREE.Group();

  // Clean spherical dome rotated back (-0.42 rad) so its smooth rim sits high on forehead
  // and curves organically behind ears with ZERO flat clamped band!
  const capGeom = new THREE.SphereGeometry(0.1045, 44, 30, -Math.PI / 2, Math.PI * 2, 0, Math.PI * 0.45);
  const capMesh = new THREE.Mesh(capGeom, hairMat);
  capMesh.scale.set(widthMul * 1.03, 1.08, 1.01);
  capMesh.position.set(0, 0.012, -0.016);
  capMesh.rotation.x = -0.44;
  hairGroup.add(capMesh);

  // Tapered soft sideburns sitting behind cheek corner, neatly above ears
  for (const side of [-1, 1]) {
    const sideBurn = new THREE.Mesh(new THREE.CapsuleGeometry(0.008, 0.032, 8, 14), hairDarkMat);
    sideBurn.position.set(side * 0.097 * widthMul, 0.03, 0.002);
    sideBurn.rotation.z = side * 0.08;
    sideBurn.rotation.x = -0.15;
    hairGroup.add(sideBurn);
  }

  const addWaveLock = (pts: THREE.Vector3[], radius: number, mat: THREE.Material) => {
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.TubeGeometry(curve, 22, radius, 14, false);
    const tp = tube.attributes.position;
    const tUv = tube.attributes.uv;
    const center = new THREE.Vector3();
    for (let i = 0; i < tp.count; i++) {
      const u = tUv.getX(i);
      const env = Math.sin(Math.pow(u, 0.85) * Math.PI);
      const t = Math.max(0.001, Math.min(0.999, u));
      curve.getPointAt(t, center);
      const vx = tp.getX(i);
      const vy = tp.getY(i);
      const vz = tp.getZ(i);
      const k = 0.25 + 0.82 * Math.pow(env, 0.52);
      tp.setXYZ(
        i,
        center.x + (vx - center.x) * k,
        center.y + (vy - center.y) * k,
        center.z + (vz - center.z) * k
      );
    }
    tube.computeVertexNormals();
    hairGroup.add(new THREE.Mesh(tube, mat));
  };

  if (style === "curly-top") {
    const curlCoords: Array<[number, number, number, number]> = [
      [0, 0.114, 0.032, 0.028],
      [-0.044, 0.106, 0.036, 0.025],
      [0.044, 0.106, 0.036, 0.025],
      [-0.026, 0.092, 0.066, 0.024],
      [0.026, 0.092, 0.066, 0.024],
      [-0.068, 0.086, 0.024, 0.023],
      [0.068, 0.086, 0.024, 0.023],
      [0, 0.09, 0.072, 0.024],
      [-0.054, 0.095, -0.025, 0.027],
      [0.054, 0.095, -0.025, 0.027],
      [0, 0.114, -0.025, 0.029],
    ];
    curlCoords.forEach(([x, y, z, r], idx) => {
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(r, 18, 14),
        idx % 2 === 0 ? hairMat : hairDarkMat
      );
      m.position.set(x * widthMul, y, z);
      m.scale.set(1.14, 0.92, 1.05);
      hairGroup.add(m);
    });
  } else if (style === "side-part") {
    addWaveLock(
      [
        new THREE.Vector3(-0.075 * widthMul, 0.064, 0.048),
        new THREE.Vector3(-0.02 * widthMul, 0.106, 0.068),
        new THREE.Vector3(0.05 * widthMul, 0.102, 0.054),
        new THREE.Vector3(0.092 * widthMul, 0.058, 0.015),
      ],
      0.027,
      hairMat
    );
    addWaveLock(
      [
        new THREE.Vector3(-0.058 * widthMul, 0.086, 0.046),
        new THREE.Vector3(0.005 * widthMul, 0.116, 0.044),
        new THREE.Vector3(0.076 * widthMul, 0.084, 0.016),
      ],
      0.026,
      hairDarkMat
    );
  } else if (style === "layered-long" || style === "bob" || gender === "female") {
    const lengthDrop = style === "bob" ? -0.1 : -0.195;
    for (const side of [-1, 1]) {
      addWaveLock(
        [
          new THREE.Vector3(side * 0.006, 0.105, 0.056),
          new THREE.Vector3(side * 0.07 * widthMul, 0.08, 0.058),
          new THREE.Vector3(side * 0.106 * widthMul, 0.016, 0.03),
          new THREE.Vector3(side * 0.112 * widthMul, lengthDrop * 0.65, 0.014),
        ],
        0.027,
        hairMat
      );
      addWaveLock(
        [
          new THREE.Vector3(side * 0.042 * widthMul, 0.11, 0.01),
          new THREE.Vector3(side * 0.108 * widthMul, 0.048, -0.015),
          new THREE.Vector3(side * 0.116 * widthMul, lengthDrop, -0.02),
        ],
        0.031,
        hairDarkMat
      );
    }
    const backHair = new THREE.Mesh(
      new THREE.CylinderGeometry(
        0.108 * widthMul,
        style === "bob" ? 0.114 * widthMul : 0.132 * widthMul,
        style === "bob" ? 0.18 : 0.27,
        28,
        1,
        false,
        Math.PI * 0.55,
        Math.PI * 0.9
      ),
      hairDarkMat
    );
    backHair.position.set(0, style === "bob" ? -0.03 : -0.075, -0.03);
    hairGroup.add(backHair);
  } else {
    // Signature fluffy Pixar hair waves sweeping softly above the forehead hairline
    const locks: Array<[THREE.Vector3[], number, THREE.Material]> = [
      [
        [
          new THREE.Vector3(-0.082 * widthMul, 0.058, 0.042),
          new THREE.Vector3(-0.04 * widthMul, 0.102, 0.072),
          new THREE.Vector3(0.025 * widthMul, 0.112, 0.064),
          new THREE.Vector3(0.084 * widthMul, 0.076, 0.025),
        ],
        0.027,
        hairMat,
      ],
      [
        [
          new THREE.Vector3(-0.064 * widthMul, 0.078, 0.05),
          new THREE.Vector3(-0.008 * widthMul, 0.116, 0.056),
          new THREE.Vector3(0.058 * widthMul, 0.102, 0.03),
        ],
        0.028,
        hairMat,
      ],
      [
        [
          new THREE.Vector3(-0.022 * widthMul, 0.084, 0.074),
          new THREE.Vector3(0.03 * widthMul, 0.102, 0.068),
          new THREE.Vector3(0.082 * widthMul, 0.062, 0.038),
        ],
        0.023,
        hairDarkMat,
      ],
      [
        [
          new THREE.Vector3(-0.092 * widthMul, 0.048, 0.028),
          new THREE.Vector3(-0.074 * widthMul, 0.096, 0.012),
          new THREE.Vector3(-0.01 * widthMul, 0.118, 0.002),
          new THREE.Vector3(0.07 * widthMul, 0.092, -0.014),
        ],
        0.026,
        hairDarkMat,
      ],
    ];
    for (const [pts, rad, mat] of locks) {
      addWaveLock(pts, rad, mat);
    }
  }

  return hairGroup;
}

function buildGlassesGroup(eyeSpacingScale: number): THREE.Group {
  const group = new THREE.Group();
  const eyeX = 0.0365 * Math.max(0.92, Math.min(1.08, eyeSpacingScale));
  const eyeY = 0.0155;
  const eyeZ = 0.108;

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x1b2420,
    roughness: 0.3,
    metalness: 0.65,
  });
  const lensMat = new THREE.MeshPhysicalMaterial({
    color: 0xdff2ea,
    transparent: true,
    opacity: 0.16,
    roughness: 0.05,
    clearcoat: 1.0,
  });

  for (const side of [-1, 1]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.0022, 12, 32), frameMat);
    rim.scale.set(1.12, 0.94, 1);
    rim.position.set(side * eyeX, eyeY, eyeZ);
    group.add(rim);

    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.023, 28), lensMat);
    lens.scale.set(1.1, 0.92, 1);
    lens.position.set(side * eyeX, eyeY, eyeZ - 0.001);
    group.add(lens);

    const templeArm = new THREE.Mesh(new THREE.CylinderGeometry(0.0016, 0.0015, 0.095, 8), frameMat);
    templeArm.rotation.x = Math.PI / 2;
    templeArm.position.set(side * (eyeX + 0.027), eyeY + 0.003, eyeZ - 0.048);
    group.add(templeArm);
  }

  const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.0018, 0.0018, eyeX * 0.6, 8), frameMat);
  bridge.rotation.z = Math.PI / 2;
  bridge.position.set(0, eyeY + 0.004, eyeZ);
  group.add(bridge);

  return group;
}

/**
 * Draws crisp, anti-aliased Pixar mouth expressions (teeth, cavity, tongue, smile/frown/O/fear/sneer)
 * onto a curved flush lower-face patch so teeth never clip through lip geometry.
 */
function createDynamicMouthController(
  skinRgb: RgbColor,
  lipRgb: RgbColor,
  faceWidthScale: number
) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext("2d")!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  // Curved quad hugging the lower face sphere contour cleanly
  const geom = new THREE.PlaneGeometry(0.074, 0.046, 20, 14);
  const pos = geom.attributes.position;
  const wMul = 0.88 + 0.14 * faceWidthScale;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const nx = px / (0.094 * wMul);
    const ny = (py - 0.045) / 0.106;
    const zCurve = Math.sqrt(Math.max(0.25, 1 - nx * nx * 0.88 - ny * ny * 0.55)) * 0.094;
    pos.setZ(i, zCurve - 0.086);
  }
  geom.computeVertexNormals();

  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });

  const mesh = new THREE.Mesh(geom, mat);
  mesh.position.set(0, -0.045, 0.088);

  let curWarmSkin = resolveWarmPixarSkinRgb(skinRgb);
  let curLip = lipRgb;
  let lastDrawSig = "";

  const draw = (w: Record<string, number>, force = false) => {
    const smile = ((w.mouthSmileLeft || 0) + (w.mouthSmileRight || 0)) * 0.5;
    const frown = ((w.mouthFrownLeft || 0) + (w.mouthFrownRight || 0)) * 0.5;
    const jawOpen = Math.max(w.jawOpen || 0, w.mouthOpen || 0);
    const funnel = w.mouthFunnel || 0;
    const stretch = ((w.mouthStretchLeft || 0) + (w.mouthStretchRight || 0)) * 0.5;
    const upperUpL = w.mouthUpperUpLeft || 0;
    const upperUpR = w.mouthUpperUpRight || 0;
    const upperUp = (upperUpL + upperUpR) * 0.5;
    const browDown = ((w.browDownLeft || 0) + (w.browDownRight || 0)) * 0.5;

    const sig = `${smile.toFixed(2)}_${frown.toFixed(2)}_${jawOpen.toFixed(2)}_${funnel.toFixed(2)}_${stretch.toFixed(2)}_${upperUpL.toFixed(2)}_${upperUpR.toFixed(2)}_${browDown.toFixed(2)}`;
    if (!force && sig === lastDrawSig) return;
    lastDrawSig = sig;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    const cx = W * 0.5;
    const cy = H * 0.5;

    const lipShade = rgbCss([
      Math.round(curWarmSkin[0] * 0.45 + curLip[0] * 0.55),
      Math.round(curWarmSkin[1] * 0.45 + curLip[1] * 0.55),
      Math.round(curWarmSkin[2] * 0.45 + curLip[2] * 0.55),
    ]);
    const outlineColor = rgbCss(curWarmSkin, 0.45);

    const isSurpriseO = funnel > 0.35 || (jawOpen > 0.62 && smile < 0.35 && stretch < 0.4);
    const isOpen = jawOpen > 0.14 || smile > 0.45 || stretch > 0.32 || upperUp > 0.32;

    const halfW = W * (isSurpriseO ? 0.15 : 0.23 + smile * 0.08 + stretch * 0.07 - funnel * 0.08);
    const openH = H * Math.max(0, jawOpen * 0.3 + smile * 0.06 + (isSurpriseO ? 0.08 : 0));
    const cornerDrop = (frown * 28 - smile * 32) * (isSurpriseO ? 0.2 : 1);
    const sneerAsym = (upperUpL - upperUpR) * 18;

    if (!isOpen) {
      // Closed expressive mouth curve (Neutral friendly curve OR Sad frown OR Angry press)
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      // Soft lower lip shadow pillow
      ctx.strokeStyle = rgbCss(curWarmSkin, 0.8, 0.38);
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.moveTo(cx - halfW * 0.52, cy + 16 + cornerDrop * 0.2);
      ctx.quadraticCurveTo(cx, cy + 24, cx + halfW * 0.52, cy + 16 + cornerDrop * 0.2);
      ctx.stroke();

      // Main crisp mouth crease
      ctx.strokeStyle = outlineColor;
      ctx.lineWidth = 9.5;
      ctx.beginPath();
      ctx.moveTo(cx - halfW, cy + cornerDrop * 0.85);
      ctx.quadraticCurveTo(cx, cy - cornerDrop * 0.35, cx + halfW, cy + cornerDrop * 0.85);
      ctx.stroke();
      ctx.restore();
    } else {
      // Expressive Open Mouth (Happy D-smile, Surprise 'O', Fear gasp, Angry/Disgust grit!)
      ctx.save();
      ctx.beginPath();
      if (isSurpriseO) {
        const rx = halfW * 0.72;
        const ry = Math.max(26, openH * 0.92);
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      } else {
        const topMidY = cy - openH * 0.32 - smile * 6 - upperUp * 14;
        const botMidY = cy + openH * 0.88 - cornerDrop * 0.15;
        const leftY = cy + cornerDrop * 0.78 - sneerAsym * 0.4;
        const rightY = cy + cornerDrop * 0.78 + sneerAsym * 0.4;
        ctx.moveTo(cx - halfW, leftY);
        ctx.quadraticCurveTo(cx, topMidY, cx + halfW, rightY);
        ctx.quadraticCurveTo(cx + halfW * 0.88, botMidY, cx, botMidY);
        ctx.quadraticCurveTo(cx - halfW * 0.88, botMidY, cx - halfW, leftY);
      }
      ctx.closePath();

      // Dark maroon inner cavity
      ctx.fillStyle = "#3f0c14";
      ctx.fill();

      // Clip interior features (teeth & tongue) neatly inside mouth contour!
      ctx.save();
      ctx.clip();

      // Soft warm pink tongue inside bottom of open mouth
      if (jawOpen > 0.22 || smile > 0.5) {
        ctx.fillStyle = "#e06d78";
        ctx.beginPath();
        ctx.ellipse(cx, cy + openH * 0.78 + (isSurpriseO ? 10 : 0), halfW * 0.52, openH * 0.42 + 12, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Clean bright curved upper teeth row
      if (!isSurpriseO || jawOpen > 0.45) {
        ctx.fillStyle = "#fcfaf5";
        ctx.beginPath();
        const tTop = cy - openH * 0.36 - upperUp * 10;
        const tBot = cy + Math.max(8, openH * 0.14);
        ctx.moveTo(cx - halfW * 0.84, cy + cornerDrop * 0.35);
        ctx.quadraticCurveTo(cx, tTop, cx + halfW * 0.84, cy + cornerDrop * 0.35);
        ctx.lineTo(cx + halfW * 0.8, tBot);
        ctx.quadraticCurveTo(cx, tBot + (smile > 0.4 ? 6 : 2), cx - halfW * 0.8, tBot);
        ctx.closePath();
        ctx.fill();
      }

      // Lower teeth row on Fear / Angry grit
      if (stretch > 0.35 || (browDown > 0.55 && frown > 0.35)) {
        ctx.fillStyle = "#f5f2eb";
        ctx.beginPath();
        const lTop = cy + openH * 0.48;
        ctx.rect(cx - halfW * 0.72, lTop, halfW * 1.44, openH * 0.45 + 10);
        ctx.fill();
      }

      ctx.restore();

      // Soft lip rim border
      ctx.lineWidth = 7.5;
      ctx.strokeStyle = lipShade;
      ctx.stroke();

      ctx.lineWidth = 3.5;
      ctx.strokeStyle = outlineColor;
      ctx.stroke();
      ctx.restore();
    }

    tex.needsUpdate = true;
  };

  const setPalette = (nextSkin: RgbColor, nextLip: RgbColor) => {
    curWarmSkin = resolveWarmPixarSkinRgb(nextSkin);
    curLip = nextLip;
    lastDrawSig = "";
  };

  const dispose = () => {
    geom.dispose();
    mat.dispose();
    tex.dispose();
  };

  draw({}, true);

  return { mesh, draw, setPalette, dispose };
}

interface PixarRigController {
  root: THREE.Group;
  headPivot: THREE.Group;
  updateAppearance: (
    profile: UserAppearanceProfile,
    gender: AvatarGender,
    hairStyle: AvatarHairStyle,
    hasBeard: boolean,
    beardDensity: BeardDensity,
    showGlasses: boolean
  ) => void;
  updateExpressions: (w: Record<string, number>) => void;
  dispose: () => void;
}

function buildPixarAvatarRig(
  initProfile: UserAppearanceProfile,
  initGender: AvatarGender,
  initHairStyle: AvatarHairStyle,
  initHasBeard: boolean,
  initBeardDensity: BeardDensity,
  initShowGlasses: boolean
): PixarRigController {
  const root = new THREE.Group();

  const warmSkin = resolveWarmPixarSkinRgb(initProfile.skinRgb);
  let headTex = createPixarHeadTexture(
    initProfile.skinRgb,
    initProfile.hairRgb,
    initHasBeard,
    initBeardDensity,
    Boolean(initProfile.hasMustache)
  );
  const skinMat = new THREE.MeshPhysicalMaterial({
    map: headTex,
    roughness: 0.54,
    metalness: 0.0,
    emissive: new THREE.Color(rgbCss(warmSkin, 0.22)),
    emissiveIntensity: 0.24,
    sheen: 0.24,
    sheenRoughness: 0.72,
    sheenColor: new THREE.Color(0xffdfd0),
  });
  const limbSkinMat = new THREE.MeshPhysicalMaterial({
    color: rgbCss(warmSkin, 0.96),
    roughness: 0.54,
    metalness: 0.0,
    emissive: new THREE.Color(rgbCss(warmSkin, 0.2)),
    emissiveIntensity: 0.22,
  });
  const hairMat = new THREE.MeshPhysicalMaterial({
    color: rgbCss(initProfile.hairRgb),
    roughness: 0.42,
    metalness: 0.04,
    clearcoat: 0.16,
    clearcoatRoughness: 0.52,
    sheen: 0.3,
    sheenColor: new THREE.Color(0x887766),
  });
  const hairDarkMat = new THREE.MeshPhysicalMaterial({
    color: rgbCss(initProfile.hairRgb, 0.8),
    roughness: 0.46,
    metalness: 0.04,
  });

  const shirtColor = resolveStylizedShirtColor(initProfile.shirtRgb, initGender);
  const shirtMat = new THREE.MeshStandardMaterial({
    color: shirtColor,
    roughness: 0.72,
    metalness: 0.02,
  });
  const collarMat = new THREE.MeshStandardMaterial({
    color: shirtColor.clone().multiplyScalar(1.22),
    roughness: 0.76,
    metalness: 0.02,
  });

  // Soft Rounded Pixar Hoodie Shoulders + Sturdy Neck (NO giant tent cone!)
  const bustGroup = new THREE.Group();
  root.add(bustGroup);

  const neckMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.044, 0.049, 0.095, 28),
    limbSkinMat
  );
  neckMesh.position.set(0, 1.472, -0.008);
  bustGroup.add(neckMesh);

  const shouldersMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.145, 36, 24),
    shirtMat
  );
  shouldersMesh.scale.set(1.28, 0.62, 0.68);
  shouldersMesh.position.set(0, 1.365, -0.012);
  bustGroup.add(shouldersMesh);

  const collarMesh = new THREE.Mesh(
    new THREE.TorusGeometry(0.058, 0.017, 14, 36),
    collarMat
  );
  collarMesh.rotation.x = Math.PI / 2 - 0.16;
  collarMesh.scale.set(1.16, 0.88, 1);
  collarMesh.position.set(0, 1.44, -0.004);
  bustGroup.add(collarMesh);

  // Subtle hoodie hood fold behind collar for Pixar hoodie polish
  const hoodBack = new THREE.Mesh(
    new THREE.TorusGeometry(0.072, 0.018, 12, 32, Math.PI * 1.15),
    shirtMat
  );
  hoodBack.rotation.x = Math.PI / 2 + 0.25;
  hoodBack.rotation.z = Math.PI - (Math.PI * 1.15) / 2;
  hoodBack.position.set(0, 1.445, -0.016);
  bustGroup.add(hoodBack);

  const stringMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.55 });
  for (const side of [-1, 1]) {
    const stringMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0032, 0.0032, 0.055, 8),
      stringMat
    );
    stringMesh.position.set(side * 0.025, 1.4, 0.074);
    stringMesh.rotation.z = side * -0.06;
    stringMesh.rotation.x = -0.35;
    bustGroup.add(stringMesh);
  }

  // Head Pivot
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.6, 0);
  root.add(headPivot);

  let widthMul = 0.88 + 0.14 * initProfile.faceWidthScale;
  const headMesh = new THREE.Mesh(createPixarHeadGeometry(initProfile, initGender), skinMat);
  headPivot.add(headMesh);

  // Sculpted Ears
  const earMeshes: THREE.Group[] = [];
  const earInnerMat = new THREE.MeshStandardMaterial({
    color: rgbCss(warmSkin, 0.78),
    roughness: 0.68,
  });
  for (const side of [-1, 1]) {
    const earHolder = new THREE.Group();
    const earOuter = new THREE.Mesh(new THREE.SphereGeometry(0.021, 18, 14), limbSkinMat);
    earOuter.scale.set(0.46, 1.15, 0.68);
    const earInner = new THREE.Mesh(new THREE.SphereGeometry(0.012, 14, 10), earInnerMat);
    earInner.scale.set(0.35, 1.0, 0.55);
    earInner.position.set(side * 0.002, 0, 0.003);
    earHolder.add(earOuter, earInner);
    earHolder.position.set(side * 0.101 * widthMul, 0.005, -0.006);
    earHolder.rotation.y = side * 0.24;
    headPivot.add(earHolder);
    earMeshes.push(earHolder);
  }

  // Large Expressive Pixar Eyes + Smooth Lid
  let eyeTex = createPixarEyeTexture(initProfile.eyeRgb);
  const eyeballMat = new THREE.MeshPhysicalMaterial({
    map: eyeTex,
    roughness: 0.08,
    metalness: 0.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    emissive: new THREE.Color(0x282623),
    emissiveIntensity: 0.2,
  });
  const lashMat = new THREE.MeshStandardMaterial({ color: 0x181416, roughness: 0.45 });

  interface EyeRig {
    holder: THREE.Group;
    eyeball: THREE.Mesh;
    upperLid: THREE.Group;
    side: -1 | 1;
  }

  const eyeRigs: EyeRig[] = [];
  for (const side of [-1, 1] as const) {
    const holder = new THREE.Group();
    const eyeX = side * 0.0365 * Math.max(0.92, Math.min(1.08, initProfile.eyeSpacingScale ?? 1));
    const eyeY = 0.0155;
    const eyeZ = 0.078;
    holder.position.set(eyeX, eyeY, eyeZ);

    const eyeball = new THREE.Mesh(
      new THREE.SphereGeometry(0.023, 36, 28, -Math.PI / 2, Math.PI * 2, 0, Math.PI),
      eyeballMat
    );
    holder.add(eyeball);

    const upperLid = new THREE.Group();
    const lidTheta = Math.PI * 0.41;
    const upperShell = new THREE.Mesh(
      new THREE.SphereGeometry(0.0241, 28, 16, 0, Math.PI * 2, 0, lidTheta),
      limbSkinMat
    );
    const upperLash = new THREE.Mesh(
      new THREE.TorusGeometry(0.024 * Math.sin(lidTheta), 0.0017, 8, 28, Math.PI * 0.96),
      lashMat
    );
    upperLash.rotation.x = Math.PI / 2;
    upperLash.position.y = 0.0241 * Math.cos(lidTheta);
    upperLid.add(upperShell, upperLash);
    upperLid.rotation.x = -0.54;
    holder.add(upperLid);

    headPivot.add(holder);
    eyeRigs.push({ holder, eyeball, upperLid, side });
  }

  // Smooth Rounded Pixar Capsule Eyebrows
  interface BrowRig {
    holder: THREE.Group;
    side: -1 | 1;
  }
  const browRigs: BrowRig[] = [];
  for (const side of [-1, 1] as const) {
    const holder = new THREE.Group();
    const browCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.018, -0.002, -0.002),
      new THREE.Vector3(0, 0.0035, 0.002),
      new THREE.Vector3(0.018, -0.002, -0.002),
    ]);
    const browTube = new THREE.Mesh(
      new THREE.TubeGeometry(browCurve, 14, 0.0038, 10, false),
      hairDarkMat
    );
    const capA = new THREE.Mesh(new THREE.SphereGeometry(0.0038, 10, 8), hairDarkMat);
    capA.position.set(-0.018, -0.002, -0.002);
    const capB = new THREE.Mesh(new THREE.SphereGeometry(0.0038, 10, 8), hairDarkMat);
    capB.position.set(0.018, -0.002, -0.002);
    holder.add(browTube, capA, capB);
    holder.position.set(side * 0.0365, 0.045, 0.098);
    headPivot.add(holder);
    browRigs.push({ holder, side });
  }

  // High-DPI Curved Vector-Canvas Pixar Mouth Controller
  const mouthCtrl = createDynamicMouthController(
    initProfile.skinRgb,
    initProfile.lipRgb,
    initProfile.faceWidthScale
  );
  headPivot.add(mouthCtrl.mesh);

  // Hair & Glasses
  let hairGroup = buildPixarHairGroup(initHairStyle, hairMat, hairDarkMat, widthMul, initGender);
  headPivot.add(hairGroup);

  let glassesGroup = buildGlassesGroup(initProfile.eyeSpacingScale ?? 1);
  glassesGroup.visible = initShowGlasses;
  headPivot.add(glassesGroup);

  const updateAppearance = (
    profile: UserAppearanceProfile,
    gender: AvatarGender,
    hairStyle: AvatarHairStyle,
    hasBeard: boolean,
    beardDensity: BeardDensity,
    showGlasses: boolean
  ) => {
    const nextWarm = resolveWarmPixarSkinRgb(profile.skinRgb);
    const newHeadTex = createPixarHeadTexture(
      profile.skinRgb,
      profile.hairRgb,
      hasBeard,
      beardDensity,
      Boolean(profile.hasMustache)
    );
    skinMat.map = newHeadTex;
    skinMat.emissive.set(rgbCss(nextWarm, 0.22));
    skinMat.needsUpdate = true;
    headTex.dispose();
    headTex = newHeadTex;

    limbSkinMat.color.set(rgbCss(nextWarm, 0.96));
    limbSkinMat.emissive.set(rgbCss(nextWarm, 0.2));
    earInnerMat.color.set(rgbCss(nextWarm, 0.78));

    mouthCtrl.setPalette(profile.skinRgb, profile.lipRgb);

    hairMat.color.set(rgbCss(profile.hairRgb));
    hairDarkMat.color.set(rgbCss(profile.hairRgb, 0.8));

    const nextShirt = resolveStylizedShirtColor(profile.shirtRgb, gender);
    shirtMat.color.copy(nextShirt);
    collarMat.color.copy(nextShirt).multiplyScalar(1.22);

    const newEye = createPixarEyeTexture(profile.eyeRgb);
    eyeballMat.map = newEye;
    eyeballMat.needsUpdate = true;
    eyeTex.dispose();
    eyeTex = newEye;

    const nextWidthMul = 0.88 + 0.14 * profile.faceWidthScale;
    widthMul = nextWidthMul;
    const oldHeadGeom = headMesh.geometry;
    headMesh.geometry = createPixarHeadGeometry(profile, gender);
    oldHeadGeom.dispose();

    earMeshes.forEach((e, idx) => {
      const s = idx === 0 ? -1 : 1;
      e.position.x = s * 0.101 * nextWidthMul;
    });

    eyeRigs.forEach((er) => {
      er.holder.position.x =
        er.side * 0.0365 * Math.max(0.92, Math.min(1.08, profile.eyeSpacingScale ?? 1));
    });

    headPivot.remove(hairGroup);
    hairGroup.traverse((o) => {
      (o as THREE.Mesh).geometry?.dispose();
    });
    hairGroup = buildPixarHairGroup(hairStyle, hairMat, hairDarkMat, nextWidthMul, gender);
    headPivot.add(hairGroup);

    headPivot.remove(glassesGroup);
    glassesGroup.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      if (m.material) (m.material as THREE.Material).dispose();
    });
    glassesGroup = buildGlassesGroup(profile.eyeSpacingScale ?? 1);
    glassesGroup.visible = showGlasses;
    headPivot.add(glassesGroup);
  };

  const updateExpressions = (w: Record<string, number>) => {
    const blinkL = w.eyeBlinkLeft || 0;
    const blinkR = w.eyeBlinkRight || 0;
    const squintL = w.eyeSquintLeft || 0;
    const squintR = w.eyeSquintRight || 0;
    const wideL = w.eyeWideLeft || 0;
    const wideR = w.eyeWideRight || 0;
    const lookDownL = w.eyeLookDownLeft || 0;
    const lookDownR = w.eyeLookDownRight || 0;

    const browDownL = w.browDownLeft || 0;
    const browDownR = w.browDownRight || 0;
    const browInnerUp = w.browInnerUp || 0;
    const browOuterUpL = w.browOuterUpLeft || 0;
    const browOuterUpR = w.browOuterUpRight || 0;

    for (const er of eyeRigs) {
      const isL = er.side < 0;
      const blink = isL ? blinkL : blinkR;
      const squint = isL ? squintL : squintR;
      const wide = isL ? wideL : wideR;
      const browDn = isL ? browDownL : browDownR;
      const lookDn = isL ? lookDownL : lookDownR;

      // Bright wide-open Pixar eyes by default, sharp angry brow glare WITHOUT staring downward
      er.upperLid.rotation.x = -0.54 - wide * 0.25 + squint * 0.22 + browDn * 0.12 + blink * 1.1;
      er.upperLid.rotation.z = er.side * (browDn * 0.24 - browInnerUp * 0.14);
      er.eyeball.rotation.x = lookDn * 0.12;
    }

    for (const br of browRigs) {
      const isL = br.side < 0;
      const dn = isL ? browDownL : browDownR;
      const outUp = isL ? browOuterUpL : browOuterUpR;

      const liftY = browInnerUp * 0.0085 + outUp * 0.006 - dn * 0.007;
      // Angry slopes inward down (\ /); Sad/Fear slopes inner UP (/ \)
      const tiltZ = br.side * (dn * 0.36 - browInnerUp * 0.24);
      br.holder.position.y = 0.045 + liftY;
      br.holder.position.x = br.side * (0.0365 - dn * 0.0035);
      br.holder.rotation.z = tiltZ;
    }

    mouthCtrl.draw(w);
  };

  const dispose = () => {
    headTex.dispose();
    eyeTex.dispose();
    mouthCtrl.dispose();
    skinMat.dispose();
    limbSkinMat.dispose();
    hairMat.dispose();
    hairDarkMat.dispose();
    shirtMat.dispose();
    collarMat.dispose();
    stringMat.dispose();
    eyeballMat.dispose();
    lashMat.dispose();
    earInnerMat.dispose();
    root.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
    });
  };

  return { root, headPivot, updateAppearance, updateExpressions, dispose };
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

  const stateRef = useRef({
    expression,
    probabilities,
    confidence,
    uncertain,
    lightingPreset,
    liveReactionGetter,
    appearance: effectiveAppearance,
    gender,
    hairStyle: effectiveHairStyle,
    hasBeard: effectiveHasBeard,
    beardDensity: effectiveBeardDensity,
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
      gender,
      hairStyle: effectiveHairStyle,
      hasBeard: effectiveHasBeard,
      beardDensity: effectiveBeardDensity,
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
    gender,
    effectiveHairStyle,
    effectiveHasBeard,
    effectiveBeardDensity,
    showGlasses,
  ]);

  const appearanceSignature = JSON.stringify({
    skin: effectiveAppearance.skinHex,
    hair: effectiveAppearance.hairHex,
    eye: effectiveAppearance.eyeHex,
    lip: effectiveAppearance.lipHex,
    shirt: effectiveAppearance.shirtRgb ?? null,
    fw: effectiveAppearance.faceWidthScale,
    fh: effectiveAppearance.faceHeightScale ?? 1,
    jw: effectiveAppearance.jawWidthScale,
    chw: effectiveAppearance.chinWidthScale ?? 1,
    nw: effectiveAppearance.noseWidthScale,
    mw: effectiveAppearance.mouthWidthScale,
    es: effectiveAppearance.eyeSpacingScale ?? 1,
    bd: effectiveBeardDensity,
    hb: effectiveHasBeard,
    gl: showGlasses,
    hs: effectiveHairStyle,
    gd: gender,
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
    : "stylized";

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

    // Close-up portrait framing so head & hair fill the frame like Pixar thumbnails
    const camera = new THREE.PerspectiveCamera(28, width / height, 0.05, 50);
    camera.position.set(0, 1.59, 0.56);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.target.set(0, 1.57, 0.01);
    controls.minDistance = 0.4;
    controls.maxDistance = 1.1;
    controls.minPolarAngle = Math.PI / 3.1;
    controls.maxPolarAngle = (2 * Math.PI) / 3.1;
    controls.minAzimuthAngle = -Math.PI / 3;
    controls.maxAzimuthAngle = Math.PI / 3;
    controls.update();

    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x736258, 1.4);
    const keyLight = new THREE.DirectionalLight(0xfff5ec, 1.3);
    keyLight.position.set(1.2, 2.2, 2.1);
    const rimLight = new THREE.DirectionalLight(0xa3c07a, 0.8);
    rimLight.position.set(-1.6, 1.9, -1.4);
    const fillLight = new THREE.DirectionalLight(0xf6efe9, 1.15);
    fillLight.position.set(-1.2, 1.3, 1.8);
    scene.add(hemiLight, keyLight, rimLight, fillLight);

    const morphMeshes: THREE.Mesh[] = [];
    let headBone: THREE.Object3D | null = null;
    let neckBone: THREE.Object3D | null = null;
    let baseHeadRot = new THREE.Euler();
    let baseNeckRot = new THREE.Euler();
    let pixarRig: PixarRigController | null = null;
    let realRig: RealFaceRigController | null = null;
    let disposed = false;

    if (customGlbUrl) {
      controls.minAzimuthAngle = -Infinity;
      controls.maxAzimuthAngle = Infinity;
      controls.maxDistance = 3.2;
      const glbSource =
        customGlbUrl.startsWith("data:") ||
        customGlbUrl.startsWith("blob:") ||
        customGlbUrl.startsWith("/")
          ? customGlbUrl
          : `/api/avaturn/proxy-glb?url=${encodeURIComponent(customGlbUrl)}`;
      const loader = new GLTFLoader();
      loader.load(
        glbSource,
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
            }
            if (obj.name === "Head") {
              headBone = obj;
              baseHeadRot = obj.rotation.clone();
            } else if (obj.name === "Neck") {
              neckBone = obj;
              baseNeckRot = obj.rotation.clone();
            }
          });
          scene.add(avatar);
          avatar.updateMatrixWorld(true);
          if (headBone) {
            const wp = new THREE.Vector3();
            (headBone as THREE.Object3D).getWorldPosition(wp);
            controls.target.set(wp.x, wp.y + 0.03, wp.z);
            camera.position.set(wp.x, wp.y + 0.04, wp.z + 0.65);
          } else {
            const b = new THREE.Box3().setFromObject(avatar);
            const s = new THREE.Vector3();
            b.getSize(s);
            const hy = b.min.y + s.y * 0.86;
            controls.target.set(0, hy, 0);
            camera.position.set(0, hy + 0.02, 0.68);
          }
          controls.update();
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
    } else if (
      stateRef.current.appearance.realFaceImageUrl &&
      stateRef.current.appearance.realFaceLandmarks &&
      stateRef.current.appearance.realFaceLandmarks.length >= 468
    ) {
      const s = stateRef.current;
      realRig = buildRealScannedHeadRig(
        s.appearance.realFaceImageUrl!,
        s.appearance.realFaceLandmarks!,
        s.appearance,
        s.showGlasses
      );
      scene.add(realRig.root);
      controls.target.set(0, 1.585, -0.02);
      camera.position.set(0, 1.595, 0.56);
      controls.update();
      applyAppearanceRef.current = () => {
        if (disposed || !realRig) return;
        realRig.setGlassesVisible(stateRef.current.showGlasses);
      };
      setModelLoading(false);
    } else {
      const s = stateRef.current;
      pixarRig = buildPixarAvatarRig(
        s.appearance,
        s.gender,
        s.hairStyle,
        s.hasBeard,
        s.beardDensity,
        s.showGlasses
      );
      scene.add(pixarRig.root);
      applyAppearanceRef.current = () => {
        if (disposed || !pixarRig) return;
        const cur = stateRef.current;
        pixarRig.updateAppearance(
          cur.appearance,
          cur.gender,
          cur.hairStyle,
          cur.hasBeard,
          cur.beardDensity,
          cur.showGlasses
        );
      };
      setModelLoading(false);
    }

    const curWeights: Record<string, number> = {};
    ALL_ARKIT_KEYS.forEach((k) => {
      curWeights[k] = 0;
    });
    let curHeadTiltX = 0;
    let curHeadTiltY = 0;
    let curHeadTiltZ = 0;
    let blinkTimer = 0;
    let nextBlinkAt = 2.6 + Math.random() * 2.4;
    let lastTime = performance.now();
    let animId = 0;

    const animate = (now: number) => {
      if (disposed) return;
      animId = requestAnimationFrame(animate);

      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const elapsed = now * 0.001;

      const { expression: curExpr, confidence: curConf, uncertain: isUncertain, liveReactionGetter: getLive } =
        stateRef.current;
      const effectiveExpr: PredictedExpression = isUncertain ? "uncertain" : curExpr;
      const target = ARKIT_EXPRESSION_TARGETS[effectiveExpr] || ARKIT_EXPRESSION_TARGETS.neutral;
      const liveReaction = getLive?.() ?? null;
      const intensityScale = isUncertain ? 0.8 : 0.72 + 0.28 * Math.min(1, curConf);

      blinkTimer += dt;
      let autoBlink = 0;
      if (blinkTimer > nextBlinkAt) {
        const bp = (blinkTimer - nextBlinkAt) / 0.14;
        if (bp < 1) {
          autoBlink = Math.sin(bp * Math.PI);
        } else {
          blinkTimer = 0;
          nextBlinkAt = 2.4 + Math.random() * 2.8;
        }
      }

      const hasLiveFace = Boolean(liveReaction);
      const dampLambda = hasLiveFace ? 15 : 8.5;

      for (const key of ALL_ARKIT_KEYS) {
        const cnnGoal = (target.blendshapes[key] || 0) * intensityScale;
        const liveGoal = liveReaction?.blendshapes[key] || 0;
        let goal = hasLiveFace
          ? Math.min(1, Math.max(cnnGoal * 0.62 + liveGoal * 0.72, 0))
          : cnnGoal;

        if (key === "eyeBlinkLeft" || key === "eyeBlinkRight") {
          goal = Math.max(goal, hasLiveFace ? liveGoal : autoBlink);
        }

        curWeights[key] = THREE.MathUtils.damp(curWeights[key], goal, dampLambda, dt);
      }

      const goalPitch = liveReaction ? liveReaction.headPitch : target.headTiltX;
      const goalYaw = liveReaction ? liveReaction.headYaw : target.headTiltY;
      const goalRoll = liveReaction ? liveReaction.headRoll : target.headTiltZ;

      curHeadTiltX = THREE.MathUtils.damp(curHeadTiltX, goalPitch, hasLiveFace ? 9.5 : 5.5, dt);
      curHeadTiltY = THREE.MathUtils.damp(curHeadTiltY, goalYaw, hasLiveFace ? 9.5 : 5.5, dt);
      curHeadTiltZ = THREE.MathUtils.damp(curHeadTiltZ, goalRoll, hasLiveFace ? 9.5 : 5.5, dt);

      const idlePitch = hasLiveFace ? 0 : Math.sin(elapsed * 1.1) * 0.012;
      const idleYaw = hasLiveFace ? 0 : Math.sin(elapsed * 0.65) * 0.022;

      if (realRig) {
        realRig.updateExpressions(curWeights);
        realRig.headPivot.rotation.set(
          curHeadTiltX + idlePitch,
          curHeadTiltY + idleYaw,
          curHeadTiltZ
        );
      }

      if (pixarRig) {
        pixarRig.updateExpressions(curWeights);
        pixarRig.headPivot.rotation.set(
          curHeadTiltX + idlePitch,
          curHeadTiltY + idleYaw,
          curHeadTiltZ
        );
      }

      for (const mesh of morphMeshes) {
        const dict = mesh.morphTargetDictionary;
        const influences = mesh.morphTargetInfluences;
        if (!dict || !influences) continue;
        for (const key of ALL_ARKIT_KEYS) {
          const idx = dict[key];
          if (idx !== undefined) {
            influences[idx] = curWeights[key];
          }
        }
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

      const preset = stateRef.current.lightingPreset;
      if (preset === "studio") {
        hemiLight.intensity = 1.45;
        keyLight.intensity = 1.45;
        rimLight.intensity = 0.75;
        fillLight.intensity = 1.2;
      } else if (preset === "rim") {
        hemiLight.intensity = 1.3;
        keyLight.intensity = 1.15;
        rimLight.intensity = 1.6;
        fillLight.intensity = 0.8;
      } else {
        hemiLight.intensity = 1.4;
        keyLight.intensity = 1.3;
        rimLight.intensity = 0.8;
        fillLight.intensity = 1.15;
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
      pixarRig?.dispose();
      pixarRig = null;
      cancelAnimationFrame(animId);
      resizeObserver.disconnect();
      controls.dispose();
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        if (mesh.material) {
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          mats.forEach((m) => m.dispose());
        }
      });
      try {
        renderer.forceContextLoss();
      } catch {
        // Ignore if context already lost
      }
      renderer.dispose();
    };
  }, [customGlbUrl, realFaceSignature]);

  // Safety-net stylized Pixar 2D Canvas renderer ONLY if browser lacks WebGL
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

      const { appearance: ap, hasBeard: beardFlag, showGlasses: gl, gender: gd } = stateRef.current;
      const { expression: expr, liveReactionGetter: getLive, hairStyle: hs, beardDensity: bd } = stateRef.current;
      const target = ARKIT_EXPRESSION_TARGETS[expr] || ARKIT_EXPRESSION_TARGETS.neutral;
      const live = getLive?.() ?? null;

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

      const parent = canvas.parentElement;
      const w = Math.max(260, parent?.clientWidth || 320);
      const h = Math.max(260, parent?.clientHeight || 320);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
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

      const shoulderW = headRx * 1.92;
      const shoulderTop = headRy * 0.92;
      const shirt = resolveStylizedShirtColor(ap.shirtRgb, gd);
      const hoodieGrad = ctx2d.createLinearGradient(0, shoulderTop, 0, shoulderTop + headRy * 1.15);
      hoodieGrad.addColorStop(0, shirt.getStyle());
      hoodieGrad.addColorStop(1, shirt.clone().multiplyScalar(0.45).getStyle());
      ctx2d.fillStyle = hoodieGrad;
      ctx2d.beginPath();
      ctx2d.moveTo(-shoulderW, headRy * 2.08);
      ctx2d.quadraticCurveTo(-shoulderW * 0.95, shoulderTop + 14, -headRx * 0.62, shoulderTop);
      ctx2d.quadraticCurveTo(0, shoulderTop + 26, headRx * 0.62, shoulderTop);
      ctx2d.quadraticCurveTo(shoulderW * 0.95, shoulderTop + 14, shoulderW, headRy * 2.08);
      ctx2d.closePath();
      ctx2d.fill();

      const neckW = headRx * (gd === "female" ? 0.36 : 0.42);
      ctx2d.fillStyle = rgbCss(ap.skinRgb, 0.92);
      ctx2d.fillRect(-neckW, headRy * 0.65, neckW * 2, headRy * 0.42);

      ctx2d.translate(yawOffset * 0.55, pitchOffset * 0.55);
      ctx2d.rotate(rollAngle);

      const hairDark = rgbCss(ap.hairRgb, 0.72);
      const hairBase = rgbCss(ap.hairRgb);
      if (hs === "layered-long" || hs === "bob") {
        ctx2d.fillStyle = hairDark;
        ctx2d.beginPath();
        ctx2d.roundRect(-headRx * 1.18, -headRy * 0.35, headRx * 2.36, hs === "layered-long" ? headRy * 1.85 : headRy * 1.35, 36);
        ctx2d.fill();
      }

      for (const side of [-1, 1]) {
        ctx2d.fillStyle = rgbCss(ap.skinRgb, 0.92);
        ctx2d.beginPath();
        ctx2d.ellipse(side * cheekX, headRy * 0.04, 9, 16, side * -0.14, 0, Math.PI * 2);
        ctx2d.fill();
      }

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
      headGrad.addColorStop(1, rgbCss(ap.skinRgb, 0.8));
      ctx2d.fillStyle = headGrad;
      ctx2d.fill();

      if (beardFlag && bd !== "none") {
        ctx2d.fillStyle = rgbCss(ap.hairRgb, 0.92, bd === "stubble" ? 0.3 : 0.6);
        ctx2d.beginPath();
        ctx2d.moveTo(-cheekX * 0.96, 0);
        ctx2d.bezierCurveTo(-cheekX * 0.96, headRy * 0.42, -jawX * 0.95, headRy * 0.68, -jawX * 0.54, headRy * 0.88);
        ctx2d.quadraticCurveTo(0, headRy * 1.06, jawX * 0.54, headRy * 0.88);
        ctx2d.bezierCurveTo(jawX * 0.95, headRy * 0.68, cheekX * 0.96, headRy * 0.42, cheekX * 0.96, 0);
        ctx2d.bezierCurveTo(cheekX * 0.82, headRy * 0.42, jawX * 0.7, headRy * 0.7, 0, headRy * 0.66);
        ctx2d.bezierCurveTo(-jawX * 0.7, headRy * 0.7, -cheekX * 0.82, headRy * 0.42, -cheekX * 0.96, 0);
        ctx2d.fill();
      }

      const eyeX = headRx * 0.37 * (ap.eyeSpacingScale ?? 1);
      const eyeY = -headRy * 0.04;
      const eyeHalfW = headRx * 0.2;
      const blink = (weights.eyeBlinkLeft + weights.eyeBlinkRight) * 0.5;
      const eyeOpenH = Math.max(2, headRy * 0.11 * (ap.eyeSizeScale ?? 1) * (1 - blink * 0.88));
      for (const side of [-1, 1]) {
        const ex = side * eyeX;
        ctx2d.save();
        ctx2d.beginPath();
        ctx2d.ellipse(ex, eyeY, eyeHalfW, eyeOpenH, 0, 0, Math.PI * 2);
        ctx2d.fillStyle = "#FAF8F4";
        ctx2d.fill();
        ctx2d.clip();
        if (eyeOpenH > 3) {
          const ir = Math.min(eyeHalfW * 0.54, headRy * 0.095);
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
  }, [webglUnavailable]);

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
