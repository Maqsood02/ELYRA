import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { EmotionClass, PredictedExpression } from "../types/elyra";
import type { UserAppearanceProfile, RgbColor } from "../services/faceScanner";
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
  className?: string;
}

type MaterialRole = "male_head" | "male_body" | "male_eye" | "female_skin" | "female_body" | "female_hair" | "female_eye";

interface CustomizableMaterialEntry {
  role: MaterialRole;
  material: THREE.MeshStandardMaterial;
  originalMap: THREE.Texture | null;
  generatedMap: THREE.CanvasTexture | null;
}

function clampChannel(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

/**
 * Separable horizontal + vertical box blur on RGBA buffer for skin freckle smoothing.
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
 * Sculpts male head mesh vertices cleanly from saved rest coordinates using
 * scanned facial ratios (cheek fullness, rounded jawline, nose/mouth width, crown hair fullness).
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

  const cheekDelta = (profile.faceWidthScale - 1.0) * 0.72;
  const jawDelta = (profile.jawWidthScale - 1.0) * 0.95;
  const noseDelta = (profile.noseWidthScale - 1.0) * 0.65;
  const mouthDelta = (profile.mouthWidthScale - 1.0) * 0.65;

  for (let i = 0; i < arr.length; i += 3) {
    const x0 = basePositions[i];
    const y0 = basePositions[i + 1];
    const z0 = basePositions[i + 2];

    let x = x0;
    let y = y0;
    let z = z0;

    // 1. Broaden/round cheeks & lower jawline around mid/lower face
    const cheekW = Math.exp(-Math.pow((y0 - 1.6) / 0.065, 2)) * (z0 > -0.02 ? 1 : 0);
    const jawW = Math.exp(-Math.pow((y0 - 1.545) / 0.048, 2)) * (z0 > -0.015 ? 1 : 0);
    x += x0 * (cheekDelta * cheekW + jawDelta * jawW);
    if (jawDelta > 0 && jawW > 0.2 && z0 > 0.03) {
      z += 0.0045 * jawDelta * jawW;
    }

    // 2. Nose alar width sculpting
    if (Math.abs(x0) < 0.03 && y0 > 1.605 && y0 < 1.665 && z0 > 0.095) {
      const nw = Math.exp(-Math.pow((y0 - 1.635) / 0.022, 2));
      x += x0 * noseDelta * nw;
    }

    // 3. Mouth corner width sculpting
    if (Math.abs(x0) < 0.045 && y0 > 1.555 && y0 < 1.608 && z0 > 0.065) {
      const mw = Math.exp(-Math.pow((y0 - 1.582) / 0.018, 2));
      x += x0 * mouthDelta * mw;
    }

    // 4. Subtle scalp crown lift so dark hair crown looks fuller
    if (y0 > 1.715 && z0 > -0.05) {
      const topWeight = Math.min(1, (y0 - 1.715) / 0.06);
      y += 0.0045 * topWeight;
    }

    arr[i] = x;
    arr[i + 1] = y;
    arr[i + 2] = z;
  }

  posAttr.needsUpdate = true;
  headMesh.geometry.computeVertexNormals();
}

function recolorTextureFromSource(
  sourceImg: CanvasImageSource,
  role: MaterialRole,
  appearance: UserAppearanceProfile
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

  const smoothBuf = role === "male_head" ? boxBlurRgba(px, w, h, 5) : null;

  const [skinR, skinG, skinB] = appearance.skinRgb;
  const hairR = Math.max(18, appearance.hairRgb[0]);
  const hairG = Math.max(16, appearance.hairRgb[1]);
  const hairB = Math.max(16, appearance.hairRgb[2]);
  const eyeR = Math.max(24, appearance.eyeRgb[0]);
  const eyeG = Math.max(16, appearance.eyeRgb[1]);
  const eyeB = Math.max(12, appearance.eyeRgb[2]);
  const [lipR, lipG, lipB] = appearance.lipRgb;

  const refSkin: RgbColor =
    role === "female_skin" || role === "female_body" ? [216, 149, 121] : [220, 170, 148];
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
      if (luma >= 52) {
        px[i] = clampChannel(r * rScale);
        px[i + 1] = clampChannel(g * gScale);
        px[i + 2] = clampChannel(b * bScale);
      }
      continue;
    }

    if (role === "female_hair") {
      const strandRel = Math.max(0.5, Math.min(1.65, luma / 34));
      px[i] = clampChannel(hairR * strandRel);
      px[i + 1] = clampChannel(hairG * strandRel);
      px[i + 2] = clampChannel(hairB * strandRel);
      continue;
    }

    if (role === "male_eye" || role === "female_eye") {
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);
      let isIris = false;
      if (role === "male_eye") {
        const pixIdx = i >> 2;
        const xNorm = (pixIdx % w) / w;
        const yNorm = Math.floor(pixIdx / w) / h;
        const distCenter = Math.hypot(xNorm - 0.5, yNorm - 0.58);
        isIris =
          distCenter <= 0.175 &&
          luma >= 22 &&
          luma <= 172 &&
          !(luma > 158 && chroma < 18);
      } else {
        isIris = luma >= 36 && luma <= 165 && (chroma > 12 || luma < 145);
      }
      if (isIris) {
        const irisRel = Math.min(1.06, 0.42 + 0.58 * (luma / 130));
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

      // Elliptical region masks so there are zero hard rectangle seams
      const dLeye = Math.pow((xNorm - 0.415) / 0.048, 2) + Math.pow((yNorm - 0.352) / 0.032, 2);
      const dReye = Math.pow((xNorm - 0.585) / 0.048, 2) + Math.pow((yNorm - 0.352) / 0.032, 2);
      const dLip = Math.pow((xNorm - 0.5) / 0.068, 2) + Math.pow((yNorm - 0.525) / 0.03, 2);
      const dNose = Math.pow((xNorm - 0.5) / 0.045, 2) + Math.pow((yNorm - 0.458) / 0.025, 2);

      const inFaceSkin =
        yNorm > 0.14 &&
        yNorm < 0.68 &&
        xNorm > 0.24 &&
        xNorm < 0.76 &&
        dLeye > 1.0 &&
        dReye > 1.0 &&
        dLip > 1.0 &&
        dNose > 1.0;

      const gb = g - b;
      const isMouthRoofPatch = r - g > 22 && yNorm < 0.14 && (xNorm < 0.14 || xNorm > 0.86);
      const isEyeOrCavity = dLeye < 0.9 || dReye < 0.9 || isMouthRoofPatch;

      let hairWeight = 0;
      if (!isEyeOrCavity && dLip > 0.85) {
        const rosy = r - g > 32 && gb < 14;
        if (!rosy) {
          const lumaScore = Math.max(0, Math.min(1, (150 - luma) / 36));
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

      // Smooth out nose/cheek freckles while keeping hair, eyebrows, eyes & lips sharp
      if (inFaceSkin && hairWeight < 0.15) {
        const sr0 = smoothBuf[i];
        const sg0 = smoothBuf[i + 1];
        const sb0 = smoothBuf[i + 2];
        const sluma = 0.299 * sr0 + 0.587 * sg0 + 0.114 * sb0;
        if (Math.abs(luma - sluma) < 55) {
          r = r * 0.16 + sr0 * 0.84;
          g = g * 0.16 + sg0 * 0.84;
          b = b * 0.16 + sb0 * 0.84;
          luma = 0.299 * r + 0.587 * g + 0.114 * b;
        }
      }

      let tr = clampChannel(r * rScale);
      let tg = clampChannel(g * gScale);
      let tb = clampChannel(b * bScale);

      // Soft elliptical lip harmonization matched to scanned melanin tone
      if (dLip < 1.2 && r - g > 20) {
        const lw = Math.max(0, Math.min(1, (1.2 - dLip) / 0.5)) * 0.78;
        const lRel = Math.max(0.55, Math.min(1.25, luma / 135));
        const lr = clampChannel(lipR * lRel);
        const lg = clampChannel(lipG * lRel);
        const lb = clampChannel(lipB * lRel);
        tr = Math.round(tr * (1 - lw) + lr * lw);
        tg = Math.round(tg * (1 - lw) + lg * lw);
        tb = Math.round(tb * (1 - lw) + lb * lw);
      }

      if (hairWeight <= 0.01) {
        px[i] = tr;
        px[i + 1] = tg;
        px[i + 2] = tb;
      } else if (yNorm > 0.48 && yNorm < 0.7 && xNorm > 0.22 && xNorm < 0.78 && !appearance.hasBeard) {
        const wSkin = hairWeight * 0.76;
        px[i] = clampChannel(tr * (0.88 * wSkin + (1 - wSkin)));
        px[i + 1] = clampChannel(tg * (0.86 * wSkin + (1 - wSkin)));
        px[i + 2] = clampChannel(tb * (0.85 * wSkin + (1 - wSkin)));
      } else {
        const strandRel = Math.max(0.45, Math.min(1.42, luma / 82));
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

interface ArkitExpressionTarget {
  blendshapes: Record<string, number>;
  headTiltX: number;
  headTiltY: number;
  headTiltZ: number;
  auraColor: number;
}

const AVATAR_URLS: Record<AvatarGender, string> = {
  female: "/models/elyra-avatar-female.glb",
  male: "/models/elyra-avatar-male.glb",
};

const ARKIT_EXPRESSION_TARGETS: Record<PredictedExpression, ArkitExpressionTarget> = {
  neutral: {
    blendshapes: {
      mouthSmileLeft: 0.06,
      mouthSmileRight: 0.06,
      mouthSmile: 0.04,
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
      mouthSmileLeft: 0.88,
      mouthSmileRight: 0.88,
      mouthSmile: 0.72,
      cheekSquintLeft: 0.65,
      cheekSquintRight: 0.65,
      eyeSquintLeft: 0.42,
      eyeSquintRight: 0.42,
      browInnerUp: 0.14,
      browOuterUpLeft: 0.16,
      browOuterUpRight: 0.16,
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
      mouthFrownLeft: 0.82,
      mouthFrownRight: 0.82,
      browInnerUp: 0.76,
      browDownLeft: 0.18,
      browDownRight: 0.18,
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
    headTiltZ: -0.06,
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
    headTiltZ: 0.06,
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
    headTiltZ: 0.06,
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

function buildFallbackBust(scene: THREE.Scene, gender: AvatarGender) {
  const group = new THREE.Group();
  const skinMat = new THREE.MeshPhysicalMaterial({
    color: gender === "male" ? 0xc6967a : 0xd6a98e,
    roughness: 0.48,
    metalness: 0.02,
    clearcoat: 0.08,
    sheen: 0.45,
    sheenColor: new THREE.Color(0xf4c8b4),
  });
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 48, 48), skinMat);
  head.scale.set(gender === "male" ? 0.9 : 0.85, 1.12, 0.94);
  head.position.set(0, 1.62, 0);
  group.add(head);

  const hairMat = new THREE.MeshStandardMaterial({ color: 0x261d17, roughness: 0.68 });
  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.158, 36, 36, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hairMat
  );
  hair.scale.set(0.92, 1.12, 0.98);
  hair.position.set(0, 1.64, -0.015);
  hair.rotation.x = -0.25;
  group.add(hair);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 0.16, 32), skinMat);
  neck.position.set(0, 1.44, -0.01);
  group.add(neck);

  const torso = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.24, 0.3, 40),
    new THREE.MeshStandardMaterial({ color: 0x173b25, roughness: 0.75 })
  );
  torso.scale.set(1.25, 1, 0.65);
  torso.position.set(0, 1.24, -0.01);
  group.add(torso);

  scene.add(group);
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
  className = "",
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [modelLoading, setModelLoading] = useState(true);
  const applyAppearanceRef = useRef<((profile?: UserAppearanceProfile) => void) | null>(null);
  const stateRef = useRef({
    expression,
    probabilities,
    confidence,
    uncertain,
    lightingPreset,
    appearance,
    liveReactionGetter,
  });

  useEffect(() => {
    stateRef.current = {
      expression,
      probabilities,
      confidence,
      uncertain,
      lightingPreset,
      appearance,
      liveReactionGetter,
    };
  }, [expression, probabilities, confidence, uncertain, lightingPreset, appearance, liveReactionGetter]);

  useEffect(() => {
    applyAppearanceRef.current?.(appearance);
  }, [appearance]);

  const resolvedUrl = customGlbUrl || AVATAR_URLS[gender];

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    setModelLoading(true);
    const scene = new THREE.Scene();

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);

    const camera = new THREE.PerspectiveCamera(28, width / height, 0.05, 50);
    camera.position.set(0, 1.6, 0.74);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTexture;
    scene.environmentIntensity = 0.74;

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

    const hemiLight = new THREE.HemisphereLight(0xf5f8f2, 0x102719, 0.58);
    const keyLight = new THREE.DirectionalLight(0xfff4ea, 1.6);
    keyLight.position.set(1.4, 2.2, 2.0);
    const rimLight = new THREE.DirectionalLight(0x829a55, 1.25);
    rimLight.position.set(-1.8, 1.8, -1.6);
    const fillLight = new THREE.DirectionalLight(0xd9e8dc, 0.68);
    fillLight.position.set(-1.2, 1.2, 1.5);
    scene.add(hemiLight, keyLight, rimLight, fillLight);

    const arRingMat = new THREE.MeshBasicMaterial({
      color: 0x829a55,
      transparent: true,
      opacity: 0.42,
    });
    const arRing = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.0035, 16, 96), arRingMat);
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
    let baseHeadRot = new THREE.Euler();
    let baseHeadScale = new THREE.Vector3(1, 1, 1);
    let baseNeckRot = new THREE.Euler();
    let fallbackBust: THREE.Group | null = null;
    let disposed = false;

    const applyAppearanceToLoadedModel = (profile?: UserAppearanceProfile) => {
      if (disposed) return;

      for (const entry of customizableEntries) {
        if (!profile) {
          if (entry.generatedMap) {
            entry.material.map = entry.originalMap;
            entry.generatedMap.dispose();
            entry.generatedMap = null;
            entry.material.needsUpdate = true;
          }
          continue;
        }
        const sourceImg = entry.originalMap?.image as CanvasImageSource | undefined;
        if (!sourceImg) continue;
        const tinted = recolorTextureFromSource(sourceImg, entry.role, profile);
        if (!tinted) continue;
        if (entry.generatedMap) {
          entry.generatedMap.dispose();
        }
        entry.generatedMap = tinted;
        entry.material.map = tinted;
        entry.material.needsUpdate = true;
      }

      if (sculptHeadMesh && baseHeadPositions) {
        morphAvatarHeadGeometry(sculptHeadMesh, baseHeadPositions, profile);
      }

      if (headBone) {
        if (!profile) {
          headBone.scale.copy(baseHeadScale);
        } else {
          const widthFactor = Math.max(
            0.94,
            Math.min(1.12, 0.72 + 0.28 * profile.faceWidthScale)
          );
          const depthFactor = 0.5 * (widthFactor + 1);
          headBone.scale.set(
            baseHeadScale.x * widthFactor,
            baseHeadScale.y,
            baseHeadScale.z * depthFactor
          );
        }
      }
    };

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
            if (obj.name === "AvatarHead" && mesh.geometry.attributes.position) {
              sculptHeadMesh = mesh;
              baseHeadPositions = new Float32Array(mesh.geometry.attributes.position.array as Float32Array);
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
        applyAppearanceToLoadedModel(stateRef.current.appearance);

        scene.add(avatar);
        avatar.updateMatrixWorld(true);

        // Frame camera cleanly around the head/face center using Head + HeadTop_End bones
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
        if (!disposed && !fallbackBust) {
          fallbackBust = buildFallbackBust(scene, gender);
          setModelLoading(false);
        }
      }
    );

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
      if (fallbackBust) {
        fallbackBust.rotation.y = idleYaw;
      }

      arRing.rotation.z = elapsed * 0.3;
      arRingMat.color.lerp(new THREE.Color(target.auraColor), 0.08);

      const preset = stateRef.current.lightingPreset;
      if (preset === "studio") {
        keyLight.intensity = 1.95;
        rimLight.intensity = 0.85;
        fillLight.intensity = 0.95;
        scene.environmentIntensity = 0.85;
      } else if (preset === "rim") {
        keyLight.intensity = 1.05;
        rimLight.intensity = 2.1;
        fillLight.intensity = 0.35;
        scene.environmentIntensity = 0.45;
      } else {
        keyLight.intensity = 1.6;
        rimLight.intensity = 1.25;
        fillLight.intensity = 0.68;
        scene.environmentIntensity = 0.74;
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
      for (const entry of customizableEntries) {
        if (entry.generatedMap) {
          entry.generatedMap.dispose();
          entry.generatedMap = null;
        }
      }
      cancelAnimationFrame(animId);
      resizeObserver.disconnect();
      controls.dispose();
      envTexture.dispose();
      pmrem.dispose();
      renderer.dispose();
    };
  }, [resolvedUrl, gender]);

  return (
    <div className={`relative w-full h-full min-h-[320px] ${className}`}>
      <div
        ref={containerRef}
        className="w-full h-full cursor-grab active:cursor-grabbing"
        aria-label={`Interactive ${gender} 3D AR Avatar expressing ${expression}`}
      />
      {modelLoading && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#EAF3EC]/75 text-xs text-[#506658]">
          Loading {gender} 3D AR Avatar...
        </div>
      )}
    </div>
  );
};
