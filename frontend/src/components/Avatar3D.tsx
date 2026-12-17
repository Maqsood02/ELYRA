import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { EmotionClass, PredictedExpression } from "../types/elyra";
import type {
  AvatarHairStyle,
  BeardDensity,
  FaceShapeType,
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
      eyeSquintLeft: 0.04,
      eyeSquintRight: 0.04,
    },
    headTiltX: 0.01,
    headTiltY: 0,
    headTiltZ: 0,
    auraColor: 0x829a55,
  },
  happy: {
    blendshapes: {
      mouthSmileLeft: 0.92,
      mouthSmileRight: 0.92,
      cheekSquintLeft: 0.65,
      cheekSquintRight: 0.65,
      eyeSquintLeft: 0.4,
      eyeSquintRight: 0.4,
      browInnerUp: 0.14,
      browOuterUpLeft: 0.22,
      browOuterUpRight: 0.22,
      jawOpen: 0.22,
      mouthOpen: 0.18,
    },
    headTiltX: -0.04,
    headTiltY: 0.04,
    headTiltZ: 0.035,
    auraColor: 0x9ec46a,
  },
  sad: {
    blendshapes: {
      mouthFrownLeft: 0.85,
      mouthFrownRight: 0.85,
      browInnerUp: 0.82,
      browDownLeft: 0.16,
      browDownRight: 0.16,
      eyeSquintLeft: 0.22,
      eyeSquintRight: 0.22,
      eyeLookDownLeft: 0.3,
      eyeLookDownRight: 0.3,
    },
    headTiltX: 0.1,
    headTiltY: -0.03,
    headTiltZ: -0.055,
    auraColor: 0x648c82,
  },
  angry: {
    blendshapes: {
      browDownLeft: 0.95,
      browDownRight: 0.95,
      eyeSquintLeft: 0.58,
      eyeSquintRight: 0.58,
      noseSneerLeft: 0.45,
      noseSneerRight: 0.45,
      mouthPressLeft: 0.82,
      mouthPressRight: 0.82,
      mouthFrownLeft: 0.52,
      mouthFrownRight: 0.52,
    },
    headTiltX: 0.08,
    headTiltY: 0,
    headTiltZ: -0.02,
    auraColor: 0xd97762,
  },
  surprise: {
    blendshapes: {
      browInnerUp: 0.92,
      browOuterUpLeft: 0.9,
      browOuterUpRight: 0.9,
      eyeWideLeft: 0.94,
      eyeWideRight: 0.94,
      jawOpen: 0.72,
      mouthOpen: 0.65,
      mouthFunnel: 0.3,
    },
    headTiltX: -0.08,
    headTiltY: 0,
    headTiltZ: 0,
    auraColor: 0xb4cf78,
  },
  fear: {
    blendshapes: {
      browInnerUp: 0.9,
      browOuterUpLeft: 0.55,
      browOuterUpRight: 0.55,
      eyeWideLeft: 0.9,
      eyeWideRight: 0.9,
      mouthStretchLeft: 0.65,
      mouthStretchRight: 0.65,
      mouthFrownLeft: 0.38,
      mouthFrownRight: 0.38,
      jawOpen: 0.42,
      mouthOpen: 0.36,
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
      mouthUpperUpLeft: 0.7,
      mouthUpperUpRight: 0.7,
      browDownLeft: 0.68,
      browDownRight: 0.68,
      eyeSquintLeft: 0.56,
      eyeSquintRight: 0.56,
      mouthFrownLeft: 0.48,
      mouthFrownRight: 0.48,
    },
    headTiltX: -0.03,
    headTiltY: 0.06,
    headTiltZ: 0.055,
    auraColor: 0x7c8c4e,
  },
  uncertain: {
    blendshapes: {
      browInnerUp: 0.25,
      eyeSquintLeft: 0.14,
      eyeSquintRight: 0.14,
      mouthPressLeft: 0.16,
      mouthPressRight: 0.16,
    },
    headTiltX: 0.02,
    headTiltY: 0.05,
    headTiltZ: 0.055,
    auraColor: 0x7a867d,
  },
};

const ALL_ARKIT_KEYS = Array.from(
  new Set([
    ...Object.values(ARKIT_EXPRESSION_TARGETS).flatMap((t) => Object.keys(t.blendshapes)),
    "eyeBlinkLeft",
    "eyeBlinkRight",
    "eyeLookInLeft",
    "eyeLookOutLeft",
    "eyeLookUpLeft",
    "eyeLookDownLeft",
    "eyeLookInRight",
    "eyeLookOutRight",
    "eyeLookUpRight",
    "eyeLookDownRight",
  ])
);

const DEFAULT_MALE_APPEARANCE: UserAppearanceProfile = {
  skinRgb: [176, 126, 98],
  skinHex: "#b07e62",
  hairRgb: [28, 24, 22],
  hairHex: "#1c1816",
  eyeRgb: [48, 32, 22],
  eyeHex: "#302016",
  lipRgb: [152, 92, 82],
  lipHex: "#985c52",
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
  skinRgb: [192, 142, 114],
  skinHex: "#c08e72",
  lipRgb: [172, 94, 92],
  lipHex: "#ac5e5c",
  jawWidthScale: 0.94,
  chinWidthScale: 0.9,
  hairStyle: "layered-long",
};

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function rgbCss(rgb: RgbColor, mul = 1, alpha = 1): string {
  const r = clampByte(rgb[0] * mul);
  const g = clampByte(rgb[1] * mul);
  const b = clampByte(rgb[2] * mul);
  return alpha >= 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Generates a smooth, Snapchat-style matte-satin skin CanvasTexture with soft
 * cheek blush warmth, gentle orbital/nose-tip subsurface glow, and neck shadow.
 */
function createStylizedSkinTexture(skinRgb: RgbColor, gender: AvatarGender): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = rgbCss(skinRgb);
  ctx.fillRect(0, 0, w, h);

  // Subtle forehead & bridge warmth highlight (+Z is u = 0.5 -> x = 256)
  const foreGrad = ctx.createRadialGradient(256, 178, 8, 256, 178, 92);
  foreGrad.addColorStop(0, rgbCss([Math.min(255, skinRgb[0] + 18), Math.min(255, skinRgb[1] + 14), Math.min(255, skinRgb[2] + 10)], 1, 0.32));
  foreGrad.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = foreGrad;
  ctx.fillRect(140, 80, 232, 180);

  // Warm rosy Snapchat cheek blush on both sides
  const blushR = Math.min(255, skinRgb[0] + 42);
  const blushG = Math.max(0, skinRgb[1] - 10);
  const blushB = Math.max(0, skinRgb[2] - 6);
  const blushAlpha = gender === "female" ? 0.3 : 0.18;
  for (const cx of [205, 307]) {
    const blush = ctx.createRadialGradient(cx, 286, 4, cx, 286, 44);
    blush.addColorStop(0, `rgba(${blushR}, ${blushG}, ${blushB}, ${blushAlpha})`);
    blush.addColorStop(1, `rgba(${blushR}, ${blushG}, ${blushB}, 0)`);
    ctx.fillStyle = blush;
    ctx.fillRect(cx - 50, 236, 100, 100);
  }

  // Subtle nose-tip warmth
  const noseGlow = ctx.createRadialGradient(256, 280, 2, 256, 280, 24);
  noseGlow.addColorStop(0, `rgba(${blushR}, ${blushG + 8}, ${blushB + 8}, 0.2)`);
  noseGlow.addColorStop(1, `rgba(${blushR}, ${blushG}, ${blushB}, 0)`);
  ctx.fillStyle = noseGlow;
  ctx.fillRect(226, 250, 60, 60);

  // Soft under-chin / jawline shadow
  const jawShade = ctx.createLinearGradient(0, 340, 0, 490);
  jawShade.addColorStop(0, "rgba(0,0,0,0)");
  jawShade.addColorStop(1, rgbCss(skinRgb, 0.7, 0.38));
  ctx.fillStyle = jawShade;
  ctx.fillRect(0, 340, w, 150);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a high-contrast, expressive Snapchat/Bitmoji-style eye texture
 * centered on +Z (uv x = 0.5, y = 0.5) matching the scanned iris color.
 */
function createStylizedEyeTexture(eyeRgb: RgbColor): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  // Warm natural sclera
  ctx.fillStyle = "#F8F7F4";
  ctx.fillRect(0, 0, size, size);

  const cx = size * 0.5;
  const cy = size * 0.5;
  const irisR = 46;

  // Soft top-lid shadow band on sclera
  const lidShadow = ctx.createLinearGradient(0, 48, 0, 128);
  lidShadow.addColorStop(0, "rgba(180, 185, 195, 0.28)");
  lidShadow.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = lidShadow;
  ctx.fillRect(0, 48, size, 80);

  // Deep limbal outer ring
  ctx.beginPath();
  ctx.arc(cx, cy, irisR + 2, 0, Math.PI * 2);
  ctx.fillStyle = rgbCss(eyeRgb, 0.32);
  ctx.fill();

  // Radial iris color gradient matching scanned iris RGB
  const irisGrad = ctx.createRadialGradient(cx, cy, 10, cx, cy, irisR);
  irisGrad.addColorStop(0, rgbCss(eyeRgb, 0.68));
  irisGrad.addColorStop(0.55, rgbCss(eyeRgb, 1.05));
  irisGrad.addColorStop(0.88, rgbCss(eyeRgb, 0.72));
  irisGrad.addColorStop(1, rgbCss(eyeRgb, 0.35));
  ctx.beginPath();
  ctx.arc(cx, cy, irisR, 0, Math.PI * 2);
  ctx.fillStyle = irisGrad;
  ctx.fill();

  // Subtle iris fibers
  ctx.strokeStyle = rgbCss(eyeRgb, 1.32, 0.28);
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 18, cy + Math.sin(a) * 18);
    ctx.lineTo(cx + Math.cos(a) * (irisR - 4), cy + Math.sin(a) * (irisR - 4));
    ctx.stroke();
  }

  // Crisp pupil
  ctx.beginPath();
  ctx.arc(cx, cy, 19, 0, Math.PI * 2);
  ctx.fillStyle = "#101013";
  ctx.fill();

  // Signature Snapchat-style twin catchlights (alive eye sparkle)
  ctx.beginPath();
  ctx.arc(cx + 12, cy - 13, 8.5, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255, 255, 255, 0.94)";
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx - 10, cy + 12, 4, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255, 255, 255, 0.78)";
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Sculpts an appealing Snapchat-style 3D head mesh deformed cleanly from
 * the user's actual scanned MediaPipe face structure proportions.
 */
function buildParametricHeadGeometry(
  profile: UserAppearanceProfile,
  gender: AvatarGender
): THREE.BufferGeometry {
  const geom = new THREE.SphereGeometry(0.142, 72, 64, -Math.PI / 2, Math.PI * 2, 0, Math.PI);
  const pos = geom.attributes.position;
  const arr = pos.array as Float32Array;

  const faceW = profile.faceWidthScale ?? 1.0;
  const faceH = profile.faceHeightScale ?? 1.0;
  const cheekW = profile.cheekboneWidthScale ?? 1.0;
  const jawW = (profile.jawWidthScale ?? 1.0) * (gender === "female" ? 0.94 : 1.0);
  const chinW = (profile.chinWidthScale ?? 1.0) * (gender === "female" ? 0.92 : 1.0);
  const foreheadH = profile.foreheadHeightScale ?? 1.0;
  const eyeSpacing = profile.eyeSpacingScale ?? 1.0;
  const shape: FaceShapeType = profile.faceShape ?? "oval";

  const shapeJawBoost = shape === "square" ? 0.08 : shape === "heart" ? -0.08 : shape === "round" ? 0.03 : 0;
  const shapeCheekBoost = shape === "round" ? 0.07 : shape === "long" ? -0.04 : 0;

  for (let i = 0; i < arr.length; i += 3) {
    const x0 = arr[i];
    const y0 = arr[i + 1];
    const z0 = arr[i + 2];

    // Normalized height [-1..1]
    const ny = y0 / 0.142;
    const isFront = z0 > -0.015;

    // Base oval cranium silhouette
    let x = x0 * 0.87 * (0.65 + 0.35 * faceW);
    let y = y0 * 1.15 * (0.72 + 0.28 * faceH);
    let z = z0 * 0.96;

    // Upper forehead rounding & height scaling
    if (ny > 0.2) {
      const topMask = Math.min(1, (ny - 0.2) / 0.75);
      y *= 1 + (foreheadH - 1) * 0.16 * topMask;
      x *= 1 - topMask * 0.04;
    }

    // Cheekbone / mid-face prominence
    const cheekBand = Math.exp(-Math.pow((ny + 0.05) / 0.34, 2));
    x *= 1 + ((cheekW - 1) * 0.26 + shapeCheekBoost) * cheekBand;

    // Lower jaw & mandible contour (visible in front + 3/4 + side views)
    if (ny < -0.1) {
      const jawFactor = Math.min(1, (-ny - 0.1) / 0.72);
      // Natural taper toward chin + user jaw/chin structure control
      const baseTaper = gender === "female" ? 0.3 : 0.23;
      const jawAdjust = (jawW - 1) * 0.34 + shapeJawBoost;
      const chinAdjust = (chinW - 1) * 0.24 * Math.max(0, jawFactor - 0.45);
      x *= 1 - jawFactor * baseTaper + jawFactor * (jawAdjust + chinAdjust);

      // Gentle forward chin & mouth cylinder projection on front face
      if (isFront) {
        const frontMask = Math.max(0, z0 / 0.142);
        const chinCurve = Math.exp(-Math.pow((ny + 0.76) / 0.22, 2)) * Math.exp(-Math.pow(x0 / 0.06, 2));
        z += 0.011 * chinCurve * frontMask;
        // Soften spherical bulge below cheeks for cleaner jawline
        z -= 0.012 * jawFactor * (1 - frontMask * 0.45);
      }
    }

    // Gentle orbital sockets around eyes so 3D eyes nest cleanly inside skull
    if (z0 > 0.05) {
      const eyeCenterX = 0.043 * eyeSpacing;
      const eyeCenterY = 0.022;
      const dl = Math.hypot((x - (-eyeCenterX)) / 0.029, (y - eyeCenterY) / 0.022);
      const dr = Math.hypot((x - eyeCenterX) / 0.029, (y - eyeCenterY) / 0.022);
      const socket = Math.max(Math.exp(-dl * dl * 2.1), Math.exp(-dr * dr * 2.1));
      z -= 0.013 * socket;

      // Subtle brow ridge projection just above eyes
      const browDist = Math.exp(-Math.pow((y - 0.05) / 0.018, 2)) * Math.exp(-Math.pow((Math.abs(x) - eyeCenterX) / 0.042, 2));
      z += 0.0045 * browDist;
    }

    arr[i] = x;
    arr[i + 1] = y;
    arr[i + 2] = z;
  }

  pos.needsUpdate = true;
  geom.computeVertexNormals();
  return geom;
}

/**
 * Helper to create a smooth closed tube buffer geometry whose centerline
 * and radii can be deformed in-place every animation frame with zero GC.
 */
function createDeformableTubeGeometry(uSegs: number, rSegs: number): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  const vertCount = (uSegs + 1) * (rSegs + 1);
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const indices: number[] = [];

  for (let u = 0; u < uSegs; u++) {
    for (let r = 0; r < rSegs; r++) {
      const a = u * (rSegs + 1) + r;
      const b = (u + 1) * (rSegs + 1) + r;
      const c = (u + 1) * (rSegs + 1) + (r + 1);
      const d = u * (rSegs + 1) + (r + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  geom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geom.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  geom.setIndex(indices);
  return geom;
}

function updateTubeAlongPoints(
  geom: THREE.BufferGeometry,
  pts: THREE.Vector3[],
  radii: number[],
  rSegs: number,
  yStretch = 1.0
) {
  const posAttr = geom.attributes.position as THREE.BufferAttribute;
  const normAttr = geom.attributes.normal as THREE.BufferAttribute;
  const pos = posAttr.array as Float32Array;
  const norm = normAttr.array as Float32Array;
  const uSegs = pts.length - 1;
  const tangent = new THREE.Vector3();
  const up = new THREE.Vector3(0, 0, 1);
  const binormal = new THREE.Vector3();
  const normal = new THREE.Vector3();

  for (let u = 0; u <= uSegs; u++) {
    const p = pts[u];
    const pPrev = pts[Math.max(0, u - 1)];
    const pNext = pts[Math.min(uSegs, u + 1)];
    tangent.subVectors(pNext, pPrev).normalize();
    binormal.crossVectors(tangent, up);
    if (binormal.lengthSq() < 1e-5) binormal.set(0, 1, 0);
    binormal.normalize();
    normal.crossVectors(binormal, tangent).normalize();

    const rad = radii[u];
    for (let r = 0; r <= rSegs; r++) {
      const theta = (r / rSegs) * Math.PI * 2;
      const ct = Math.cos(theta);
      const st = Math.sin(theta);

      const nx = binormal.x * ct * yStretch + normal.x * st;
      const ny = binormal.y * ct * yStretch + normal.y * st;
      const nz = binormal.z * ct * yStretch + normal.z * st;

      const idx = (u * (rSegs + 1) + r) * 3;
      pos[idx] = p.x + nx * rad;
      pos[idx + 1] = p.y + ny * rad;
      pos[idx + 2] = p.z + nz * rad;

      const len = Math.hypot(nx, ny, nz) || 1;
      norm[idx] = nx / len;
      norm[idx + 1] = ny / len;
      norm[idx + 2] = nz / len;
    }
  }

  posAttr.needsUpdate = true;
  normAttr.needsUpdate = true;
}

/**
 * Builds stylized 3D hairstyles (Snapchat Bitmoji aesthetic) scaled to the head contour.
 */
function buildHairGroup(
  style: AvatarHairStyle,
  hairMat: THREE.MeshStandardMaterial,
  faceW: number,
  faceH: number
): THREE.Group {
  const group = new THREE.Group();
  const wScale = 0.89 * (0.65 + 0.35 * faceW);
  const hScale = 1.15 * (0.72 + 0.28 * faceH);

  // Crown base cap hugs back/sides/top of skull cleanly
  const cap = new THREE.Mesh(
    new THREE.SphereGeometry(0.149, 44, 36, 0, Math.PI * 2, 0, Math.PI * 0.59),
    hairMat
  );
  cap.scale.set(wScale * 1.03, hScale * 1.02, 1.01);
  cap.position.set(0, 0.008, -0.012);
  cap.rotation.x = -0.34;
  group.add(cap);

  // Sideburn / temple anchors
  if (style !== "buzz") {
    for (const side of [-1, 1]) {
      const sideLock = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.06, 6, 14), hairMat);
      sideLock.position.set(side * 0.123 * faceW, 0.055, -0.015);
      sideLock.rotation.z = side * 0.1;
      group.add(sideLock);
    }
  }

  if (style === "buzz") {
    cap.scale.set(wScale * 1.008, hScale * 1.005, 0.99);
    return group;
  }

  if (style === "short-textured" || style === "side-part") {
    // Sculpted layered top quiff / textured waves (Snapchat classic male hair look)
    const tufts: Array<[number, number, number, number, number, number, number]> =
      style === "side-part"
        ? [
            [-0.032, 0.145, 0.05, 0.065, 0.034, 0.068, 0.18],
            [0.036, 0.15, 0.042, 0.064, 0.038, 0.072, -0.22],
            [0.0, 0.156, -0.01, 0.088, 0.036, 0.086, -0.08],
            [-0.062, 0.126, 0.025, 0.046, 0.032, 0.055, 0.25],
            [0.062, 0.128, 0.025, 0.048, 0.032, 0.055, -0.25],
          ]
        : [
            [0.0, 0.154, 0.054, 0.074, 0.042, 0.064, 0.08],
            [-0.046, 0.144, 0.046, 0.052, 0.036, 0.058, 0.24],
            [0.046, 0.144, 0.046, 0.052, 0.036, 0.058, -0.24],
            [0.0, 0.16, -0.015, 0.088, 0.04, 0.085, 0.0],
            [-0.075, 0.118, 0.01, 0.042, 0.036, 0.058, 0.3],
            [0.075, 0.118, 0.01, 0.042, 0.036, 0.058, -0.3],
          ];

    for (const [tx, ty, tz, sx, sy, sz, rz] of tufts) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 16), hairMat);
      m.position.set(tx * faceW, ty * faceH, tz);
      m.scale.set(sx, sy, sz);
      m.rotation.z = rz;
      group.add(m);
    }
    return group;
  }

  if (style === "curly-top") {
    const curlCoords = [
      [0, 0.164, 0.05],
      [-0.042, 0.158, 0.048],
      [0.042, 0.158, 0.048],
      [-0.076, 0.136, 0.032],
      [0.076, 0.136, 0.032],
      [-0.03, 0.17, 0.005],
      [0.03, 0.17, 0.005],
      [0, 0.164, -0.045],
      [-0.058, 0.146, -0.032],
      [0.058, 0.146, -0.032],
    ];
    for (const [cx, cy, cz] of curlCoords) {
      const curl = new THREE.Mesh(new THREE.SphereGeometry(0.033, 18, 16), hairMat);
      curl.position.set(cx * faceW, cy * faceH, cz);
      group.add(curl);
    }
    return group;
  }

  // Female hairstyles: layered-long or chin-length bob
  const isLong = style === "layered-long";
  const dropLen = isLong ? 0.24 : 0.135;

  // Parted soft front sweep bangs
  for (const side of [-1, 1]) {
    const bang = new THREE.Mesh(new THREE.SphereGeometry(1, 22, 18), hairMat);
    bang.position.set(side * 0.055 * faceW, 0.138 * faceH, 0.068);
    bang.scale.set(0.072 * faceW, 0.036, 0.058);
    bang.rotation.z = -side * 0.36;
    bang.rotation.y = side * 0.22;
    group.add(bang);

    // Sleek temple & cheek framing curtain strands
    const curtain = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, dropLen, 8, 18), hairMat);
    curtain.position.set(side * 0.128 * faceW, 0.045 - dropLen * 0.38, -0.02);
    curtain.scale.set(0.85, 1, 1.35);
    curtain.rotation.z = side * 0.08;
    group.add(curtain);
  }

  // Back flowing hair veil behind neck/shoulders
  const backDrape = new THREE.Mesh(
    new THREE.CylinderGeometry(0.135 * faceW, isLong ? 0.165 : 0.145, dropLen + 0.09, 28, 1, false, Math.PI * 0.55, Math.PI * 0.9),
    hairMat
  );
  backDrape.position.set(0, -0.02 - dropLen * 0.3, -0.036);
  group.add(backDrape);

  return group;
}

/**
 * Builds sculpted 3D beard + mustache meshes matching facial hair density.
 */
function buildFacialHairGroup(
  density: BeardDensity,
  hasMustache: boolean,
  hairRgb: RgbColor,
  skinRgb: RgbColor,
  jawW: number,
  mouthW: number
): THREE.Group {
  const group = new THREE.Group();
  const isStubble = density === "stubble";
  const beardColor: RgbColor = isStubble
    ? [
        clampByte(skinRgb[0] * 0.52 + hairRgb[0] * 0.48),
        clampByte(skinRgb[1] * 0.52 + hairRgb[1] * 0.48),
        clampByte(skinRgb[2] * 0.52 + hairRgb[2] * 0.48),
      ]
    : hairRgb;

  const beardMat = new THREE.MeshStandardMaterial({
    color: rgbCss(beardColor),
    roughness: 0.88,
    metalness: 0.02,
    transparent: isStubble,
    opacity: isStubble ? 0.72 : 1.0,
  });

  if (density !== "none") {
    // Chin & jawline horseshoe beard hugging lower mandible cleanly (flush with sculpted head surface)
    const jawCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.104 * jawW, -0.02, 0.008),
      new THREE.Vector3(-0.076 * jawW, -0.082, 0.056),
      new THREE.Vector3(-0.036 * jawW, -0.126, 0.082),
      new THREE.Vector3(0, -0.142, 0.086),
      new THREE.Vector3(0.036 * jawW, -0.126, 0.082),
      new THREE.Vector3(0.076 * jawW, -0.082, 0.056),
      new THREE.Vector3(0.104 * jawW, -0.02, 0.008),
    ]);
    const tubeRadius = density === "full" ? 0.021 : density === "trimmed" ? 0.015 : 0.009;
    const jawBeard = new THREE.Mesh(new THREE.TubeGeometry(jawCurve, 28, tubeRadius, 12, false), beardMat);
    jawBeard.scale.set(1, 1.02, 0.88);
    group.add(jawBeard);

    if (density === "full" || density === "trimmed") {
      const chinCap = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 16), beardMat);
      chinCap.position.set(0, -0.124, 0.085);
      chinCap.scale.set(0.048 * jawW, density === "full" ? 0.038 : 0.028, 0.026);
      group.add(chinCap);
    }
  }

  if (hasMustache || density === "trimmed" || density === "full") {
    const stacheCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.042 * mouthW, -0.056, 0.111),
      new THREE.Vector3(-0.02 * mouthW, -0.047, 0.122),
      new THREE.Vector3(0, -0.05, 0.124),
      new THREE.Vector3(0.02 * mouthW, -0.047, 0.122),
      new THREE.Vector3(0.042 * mouthW, -0.056, 0.111),
    ]);
    const stacheRad = isStubble ? 0.005 : 0.0085;
    const stache = new THREE.Mesh(new THREE.TubeGeometry(stacheCurve, 18, stacheRad, 10, false), beardMat);
    group.add(stache);
  }

  return group;
}

/**
 * Optional modern 3D eyeglasses accessory.
 */
function buildGlassesGroup(eyeSpacing: number): THREE.Group {
  const group = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x1b2420,
    roughness: 0.25,
    metalness: 0.55,
  });
  const lensMat = new THREE.MeshPhysicalMaterial({
    color: 0xeef6f0,
    transparent: true,
    opacity: 0.18,
    roughness: 0.08,
    clearcoat: 1.0,
  });

  const eyeX = 0.043 * eyeSpacing;
  const eyeY = 0.022;
  const frameZ = 0.138;

  for (const side of [-1, 1]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.027, 0.0032, 12, 32), frameMat);
    rim.position.set(side * eyeX, eyeY, frameZ);
    group.add(rim);

    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.0255, 28), lensMat);
    lens.position.set(side * eyeX, eyeY, frameZ - 0.001);
    group.add(lens);

    const temple = new THREE.Mesh(new THREE.BoxGeometry(0.0035, 0.004, 0.11), frameMat);
    temple.position.set(side * (eyeX + 0.032), eyeY + 0.004, frameZ - 0.055);
    temple.rotation.y = side * -0.14;
    group.add(temple);
  }

  const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0022, eyeX * 0.65, 10), frameMat);
  bridge.rotation.z = Math.PI / 2;
  bridge.position.set(0, eyeY + 0.005, frameZ);
  group.add(bridge);

  return group;
}

export const Avatar3D: React.FC<Avatar3DProps> = ({
  expression,
  gender = "male",
  probabilities,
  confidence = 1,
  uncertain = false,
  lightingPreset = "botanical",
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
  const stateRef = useRef({
    expression,
    probabilities,
    confidence,
    uncertain,
    lightingPreset,
    liveReactionGetter,
  });

  useEffect(() => {
    stateRef.current = {
      expression,
      probabilities,
      confidence,
      uncertain,
      lightingPreset,
      liveReactionGetter,
    };
  }, [expression, probabilities, confidence, uncertain, lightingPreset, liveReactionGetter]);

  const effectiveAppearance: UserAppearanceProfile = appearance
    ? appearance
    : gender === "female"
      ? DEFAULT_FEMALE_APPEARANCE
      : DEFAULT_MALE_APPEARANCE;

  const effectiveHasBeard =
    typeof showBeardOverride === "boolean"
      ? showBeardOverride
      : effectiveAppearance.hasBeard;
  const effectiveBeardDensity: BeardDensity = effectiveHasBeard
    ? effectiveAppearance.beardDensity && effectiveAppearance.beardDensity !== "none"
      ? effectiveAppearance.beardDensity
      : "trimmed"
    : "none";
  const effectiveHairStyle: AvatarHairStyle =
    hairStyleOverride ||
    effectiveAppearance.hairStyle ||
    (gender === "female" ? "layered-long" : "short-textured");

  // Signature dependency key so Three.js avatar geometry & colors rebuild cleanly whenever scanned features update
  const rigKey = JSON.stringify({
    gender,
    skin: effectiveAppearance.skinHex,
    hair: effectiveAppearance.hairHex,
    eye: effectiveAppearance.eyeHex,
    lip: effectiveAppearance.lipHex,
    fw: effectiveAppearance.faceWidthScale,
    fh: effectiveAppearance.faceHeightScale ?? 1,
    cw: effectiveAppearance.cheekboneWidthScale ?? 1,
    jw: effectiveAppearance.jawWidthScale,
    chw: effectiveAppearance.chinWidthScale ?? 1,
    fhh: effectiveAppearance.foreheadHeightScale ?? 1,
    nw: effectiveAppearance.noseWidthScale,
    nl: effectiveAppearance.noseLengthScale ?? 1,
    mw: effectiveAppearance.mouthWidthScale,
    lf: effectiveAppearance.lipFullnessScale ?? 1,
    es: effectiveAppearance.eyeSizeScale ?? 1,
    esp: effectiveAppearance.eyeSpacingScale ?? 1,
    bt: effectiveAppearance.browThicknessScale ?? 1,
    fs: effectiveAppearance.faceShape ?? "oval",
    hs: effectiveHairStyle,
    bd: effectiveBeardDensity,
    mus: Boolean(effectiveAppearance.hasMustache),
    gl: showGlasses,
  });

  const rigConfigRef = useRef({
    gender,
    appearance: effectiveAppearance,
    hairStyle: effectiveHairStyle,
    beardDensity: effectiveBeardDensity,
    showGlasses,
  });

  useEffect(() => {
    rigConfigRef.current = {
      gender,
      appearance: effectiveAppearance,
      hairStyle: effectiveHairStyle,
      beardDensity: effectiveBeardDensity,
      showGlasses,
    };
  }, [rigKey]);

  const sceneCtxRef = useRef<{
    scene: THREE.Scene;
    avatarMount: THREE.Group;
    updateFrameHook: ((w: Record<string, number>, elapsed: number, headTiltX: number, headTiltY: number, headTiltZ: number, hasLiveFace: boolean) => void) | null;
  } | null>(null);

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
    camera.position.set(0, 1.56, 0.88);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.target.set(0, 1.54, 0.02);
    controls.minDistance = 0.52;
    controls.maxDistance = 1.75;
    controls.minPolarAngle = Math.PI / 3.1;
    controls.maxPolarAngle = (2 * Math.PI) / 3.1;
    controls.minAzimuthAngle = -Math.PI / 2.4;
    controls.maxAzimuthAngle = Math.PI / 2.4;
    controls.update();

    const hemiLight = new THREE.HemisphereLight(0xf6faf4, 0x26412f, 1.05);
    const keyLight = new THREE.DirectionalLight(0xfff5ec, 1.65);
    keyLight.position.set(1.2, 2.2, 2.1);
    const rimLight = new THREE.DirectionalLight(0x98b568, 1.25);
    rimLight.position.set(-1.8, 1.9, -1.5);
    const fillLight = new THREE.DirectionalLight(0xe4efe6, 0.92);
    fillLight.position.set(-1.3, 1.3, 1.6);
    scene.add(hemiLight, keyLight, rimLight, fillLight);

    const arRingMat = new THREE.MeshBasicMaterial({
      color: 0x829a55,
      transparent: true,
      opacity: 0.44,
    });
    const arRingGeom = new THREE.TorusGeometry(0.28, 0.0038, 16, 96);
    const arRing = new THREE.Mesh(arRingGeom, arRingMat);
    arRing.rotation.x = Math.PI / 2;
    arRing.position.set(0, 1.24, 0);
    scene.add(arRing);

    const avatarMount = new THREE.Group();
    scene.add(avatarMount);

    sceneCtxRef.current = {
      scene,
      avatarMount,
      updateFrameHook: null,
    };

    const curWeights: Record<string, number> = {};
    ALL_ARKIT_KEYS.forEach((k) => {
      curWeights[k] = 0;
    });
    let curHeadTiltX = 0;
    let curHeadTiltY = 0;
    let curHeadTiltZ = 0;
    let blinkTimer = 0;
    let nextBlink = 2.6;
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
      const lambda = hasLiveFace ? 14 : 9;

      blinkTimer += dt;
      let blinkWeight = 0;
      if (blinkTimer > nextBlink) {
        const phase = (blinkTimer - nextBlink) / 0.14;
        if (phase < 1) {
          blinkWeight = Math.sin(phase * Math.PI);
        } else {
          blinkTimer = 0;
          nextBlink = 2.4 + Math.random() * 2.8;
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
              ? Math.min(1, cnnGoal * 0.56 + liveVal * 0.74)
              : Math.min(1, Math.max(cnnGoal, liveVal * 1.12));
          }
        } else if (key === "eyeBlinkLeft" || key === "eyeBlinkRight") {
          goal = Math.max(goal, blinkWeight);
        }
        curWeights[key] = THREE.MathUtils.damp(curWeights[key] || 0, goal, lambda, dt);
      }

      const goalPitch = liveReaction ? liveReaction.headPitch : target.headTiltX;
      const goalYaw = liveReaction ? liveReaction.headYaw : target.headTiltY;
      const goalRoll = liveReaction ? liveReaction.headRoll : target.headTiltZ;

      curHeadTiltX = THREE.MathUtils.damp(curHeadTiltX, goalPitch, hasLiveFace ? 10 : 5.5, dt);
      curHeadTiltY = THREE.MathUtils.damp(curHeadTiltY, goalYaw, hasLiveFace ? 10 : 5.5, dt);
      curHeadTiltZ = THREE.MathUtils.damp(curHeadTiltZ, goalRoll, hasLiveFace ? 10 : 5.5, dt);

      sceneCtxRef.current?.updateFrameHook?.(
        curWeights,
        elapsed,
        curHeadTiltX,
        curHeadTiltY,
        curHeadTiltZ,
        hasLiveFace
      );

      arRing.rotation.z = elapsed * 0.3;
      arRingMat.color.lerp(new THREE.Color(target.auraColor), 0.08);

      const preset = stateRef.current.lightingPreset;
      if (preset === "studio") {
        keyLight.intensity = 1.95;
        rimLight.intensity = 0.9;
        fillLight.intensity = 1.08;
      } else if (preset === "rim") {
        keyLight.intensity = 1.15;
        rimLight.intensity = 2.15;
        fillLight.intensity = 0.48;
      } else {
        keyLight.intensity = 1.65;
        rimLight.intensity = 1.25;
        fillLight.intensity = 0.92;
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
      cancelAnimationFrame(animId);
      resizeObserver.disconnect();
      controls.dispose();
      arRingGeom.dispose();
      arRingMat.dispose();
      sceneCtxRef.current = null;
      renderer.dispose();
    };
  }, []);

  useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx) return;

    // Clear previous avatar rig inside persistent WebGL scene without creating a new WebGLRenderer
    const disposeMountChildren = () => {
      ctx.updateFrameHook = null;
      ctx.avatarMount.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        if (mesh.material) {
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          mats.forEach((m) => m.dispose());
        }
      });
      ctx.avatarMount.clear();
    };
    disposeMountChildren();

    // --- Materials & Procedural Textures ---
    const skinTex = createStylizedSkinTexture(effectiveAppearance.skinRgb, gender);
    const eyeTex = createStylizedEyeTexture(effectiveAppearance.eyeRgb);

    const headSkinMat = new THREE.MeshPhysicalMaterial({
      map: skinTex,
      roughness: 0.52,
      metalness: 0.01,
      clearcoat: 0.05,
      sheen: 0.45,
      sheenColor: new THREE.Color(rgbCss(effectiveAppearance.skinRgb, 1.15)),
    });
    const featureSkinMat = new THREE.MeshPhysicalMaterial({
      color: rgbCss(effectiveAppearance.skinRgb),
      roughness: 0.52,
      metalness: 0.01,
      clearcoat: 0.05,
      sheen: 0.45,
      sheenColor: new THREE.Color(rgbCss(effectiveAppearance.skinRgb, 1.15)),
    });
    const neckShadowMat = new THREE.MeshPhysicalMaterial({
      color: rgbCss(effectiveAppearance.skinRgb, 0.9),
      roughness: 0.56,
      metalness: 0.01,
      sheen: 0.35,
      sheenColor: new THREE.Color(rgbCss(effectiveAppearance.skinRgb)),
    });
    const hairMat = new THREE.MeshStandardMaterial({
      color: rgbCss(effectiveAppearance.hairRgb),
      roughness: 0.62,
      metalness: 0.04,
    });
    const lipMat = new THREE.MeshPhysicalMaterial({
      color: rgbCss(effectiveAppearance.lipRgb),
      roughness: 0.36,
      metalness: 0.02,
      clearcoat: 0.14,
      sheen: 0.35,
    });
    const eyeMat = new THREE.MeshPhysicalMaterial({
      map: eyeTex,
      roughness: 0.08,
      metalness: 0.0,
      clearcoat: 0.95,
      clearcoatRoughness: 0.04,
    });

    const avatarRoot = new THREE.Group();
    ctx.avatarMount.add(avatarRoot);

    // --- Stylized Snapchat-style Hoodie Bust & Neck ---
    const bustGroup = new THREE.Group();
    avatarRoot.add(bustGroup);

    const neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.062, 0.15, 32), neckShadowMat);
    neckMesh.position.set(0, 1.43, -0.008);
    bustGroup.add(neckMesh);

    const hoodieMat = new THREE.MeshStandardMaterial({
      color: gender === "female" ? 0x2a5138 : 0x1b3b27,
      roughness: 0.82,
      metalness: 0.02,
    });
    const hoodieTrimMat = new THREE.MeshStandardMaterial({
      color: 0xe6efe8,
      roughness: 0.6,
    });

    // Smooth rounded shoulder bust
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.21, 0.24, 44), hoodieMat);
    torso.scale.set(1.24, 1, 0.66);
    torso.position.set(0, 1.24, -0.01);
    bustGroup.add(torso);

    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.086, 0.024, 16, 40), hoodieMat);
    collar.rotation.x = Math.PI / 2 - 0.12;
    collar.scale.set(1.16, 0.94, 1);
    collar.position.set(0, 1.362, 0.002);
    bustGroup.add(collar);

    // Clean hoodie drawstrings
    for (const side of [-1, 1]) {
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.095, 10), hoodieTrimMat);
      cord.position.set(side * 0.036, 1.295, 0.095);
      cord.rotation.z = side * 0.08;
      cord.rotation.x = -0.24;
      bustGroup.add(cord);
    }

    // --- Neck & Head Rig Pivot ---
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 1.545, 0);
    avatarRoot.add(headPivot);

    const faceW = effectiveAppearance.faceWidthScale ?? 1.0;
    const jawW = (effectiveAppearance.jawWidthScale ?? 1.0) * (gender === "female" ? 0.94 : 1.0);
    const noseW = effectiveAppearance.noseWidthScale ?? 1.0;
    const noseL = effectiveAppearance.noseLengthScale ?? 1.0;
    const mouthW = effectiveAppearance.mouthWidthScale ?? 1.0;
    const lipFull = effectiveAppearance.lipFullnessScale ?? 1.0;
    const eyeSize = effectiveAppearance.eyeSizeScale ?? 1.0;
    const eyeSpacing = effectiveAppearance.eyeSpacingScale ?? 1.0;
    const browThick = effectiveAppearance.browThicknessScale ?? 1.0;

    // Head Mesh (centered at local y = 0.038 inside headPivot)
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.038, 0);
    headPivot.add(headGroup);

    const headGeom = buildParametricHeadGeometry(effectiveAppearance, gender);
    const headMesh = new THREE.Mesh(headGeom, headSkinMat);
    headGroup.add(headMesh);

    // Ears
    const earScale = gender === "female" ? 0.88 : 1.0;
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.025, 18, 16), neckShadowMat);
      ear.scale.set(0.42 * earScale, 1.15 * earScale, 0.65 * earScale);
      ear.position.set(side * 0.123 * (0.68 + 0.32 * faceW), 0.012, -0.008);
      ear.rotation.z = side * -0.14;
      ear.rotation.y = side * 0.25;
      headGroup.add(ear);
    }

    // Sculpted 3D Nose
    const noseGroup = new THREE.Group();
    noseGroup.position.set(0, -0.006, 0.125);
    headGroup.add(noseGroup);

    const bridge = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.0095 * (0.75 + 0.25 * noseW), 0.034 * noseL, 8, 14),
      featureSkinMat
    );
    bridge.position.set(0, 0.014, 0.005);
    bridge.rotation.x = -0.34;
    noseGroup.add(bridge);

    const noseTip = new THREE.Mesh(new THREE.SphereGeometry(0.014 * (0.72 + 0.28 * noseW), 18, 16), featureSkinMat);
    noseTip.scale.set(1.05, 0.86, 0.96);
    noseTip.position.set(0, -0.008 * noseL, 0.016);
    noseGroup.add(noseTip);

    for (const side of [-1, 1]) {
      const alar = new THREE.Mesh(new THREE.SphereGeometry(0.0088 * noseW, 14, 12), featureSkinMat);
      alar.position.set(side * 0.0125 * noseW, -0.011 * noseL, 0.009);
      noseGroup.add(alar);
    }

    // --- Expressive 3D Eyes + Animated Eyelids ---
    const eyeRadius = 0.0235 * (0.78 + 0.22 * eyeSize);
    const eyeXOffset = 0.043 * eyeSpacing;
    const eyeYPos = 0.022;
    const eyeZPos = 0.114;

    interface EyeRig {
      root: THREE.Group;
      ball: THREE.Mesh;
      upperLid: THREE.Mesh;
      lowerLid: THREE.Mesh;
    }

    const createEyeRig = (side: -1 | 1): EyeRig => {
      const root = new THREE.Group();
      root.position.set(side * eyeXOffset, eyeYPos, eyeZPos);
      headGroup.add(root);

      const ball = new THREE.Mesh(new THREE.SphereGeometry(eyeRadius, 30, 26), eyeMat);
      ball.rotation.y = -Math.PI / 2;
      root.add(ball);

      const lidGeomUpper = new THREE.SphereGeometry(eyeRadius * 1.08, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.48);
      const upperLid = new THREE.Mesh(lidGeomUpper, featureSkinMat);
      const lashMat = new THREE.MeshStandardMaterial({ color: rgbCss(effectiveAppearance.hairRgb, 0.65), roughness: 0.7 });
      const lashRim = new THREE.Mesh(
        new THREE.TorusGeometry(eyeRadius * 1.07, gender === "female" ? 0.0026 : 0.0018, 8, 24),
        lashMat
      );
      lashRim.rotation.x = Math.PI / 2;
      upperLid.add(lashRim);
      root.add(upperLid);

      const lidGeomLower = new THREE.SphereGeometry(eyeRadius * 1.06, 24, 14, 0, Math.PI * 2, Math.PI * 0.54, Math.PI * 0.46);
      const lowerLid = new THREE.Mesh(lidGeomLower, featureSkinMat);
      root.add(lowerLid);

      return { root, ball, upperLid, lowerLid };
    };

    const leftEyeRig = createEyeRig(-1);
    const rightEyeRig = createEyeRig(1);

    // --- Articulated 3D Eyebrows ---
    const browRSegs = 8;
    const leftBrowGeom = createDeformableTubeGeometry(8, browRSegs);
    const rightBrowGeom = createDeformableTubeGeometry(8, browRSegs);
    const leftBrowMesh = new THREE.Mesh(leftBrowGeom, hairMat);
    const rightBrowMesh = new THREE.Mesh(rightBrowGeom, hairMat);
    headGroup.add(leftBrowMesh, rightBrowMesh);

    const browBasePts = Array.from({ length: 9 }, () => new THREE.Vector3());
    const browRadii = Array.from({ length: 9 }, (_, i) => {
      const t = i / 8;
      const base = (0.0046 - t * 0.0016) * browThick * (gender === "female" ? 0.84 : 1.05);
      return Math.max(0.0016, base);
    });

    const updateEyebrow = (
      geom: THREE.BufferGeometry,
      side: -1 | 1,
      innerUp: number,
      outerUp: number,
      browDown: number
    ) => {
      const innerX = side * 0.017 * eyeSpacing;
      const outerX = side * 0.068 * eyeSpacing;
      const archBaseY = 0.056;
      for (let i = 0; i <= 8; i++) {
        const t = i / 8;
        const x = THREE.MathUtils.lerp(innerX, outerX, t);
        const arch = Math.sin(t * Math.PI) * 0.008;
        const animY =
          (1 - t) * (innerUp * 0.014 - browDown * 0.016) +
          t * (outerUp * 0.013 - browDown * 0.006);
        const y = archBaseY + arch + animY;
        const z = 0.132 - t * t * 0.014;
        browBasePts[i].set(x, y, z);
      }
      updateTubeAlongPoints(geom, browBasePts, browRadii, browRSegs, 0.72);
    };

    // --- Articulated 3D Mouth (Cavity, Teeth, Tongue, Upper & Lower Lips) ---
    const mouthY = -0.068;
    const mouthZ = 0.118;
    const mouthInnerMat = new THREE.MeshBasicMaterial({ color: 0x300e13 });
    const mouthCavity = new THREE.Mesh(new THREE.SphereGeometry(0.029 * mouthW, 18, 14), mouthInnerMat);
    mouthCavity.position.set(0, mouthY, mouthZ - 0.012);
    mouthCavity.scale.set(1.12, 0.65, 0.6);
    headGroup.add(mouthCavity);

    const teethMat = new THREE.MeshPhysicalMaterial({ color: 0xf9f7f2, roughness: 0.22, clearcoat: 0.4 });
    const upperTeeth = new THREE.Mesh(
      new THREE.CylinderGeometry(0.024 * mouthW, 0.024 * mouthW, 0.0085, 20, 1, false, -Math.PI * 0.38, Math.PI * 0.76),
      teethMat
    );
    upperTeeth.position.set(0, mouthY + 0.0045, mouthZ - 0.012);
    headGroup.add(upperTeeth);

    const lowerTeeth = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022 * mouthW, 0.022 * mouthW, 0.0075, 20, 1, false, -Math.PI * 0.35, Math.PI * 0.7),
      teethMat
    );
    lowerTeeth.position.set(0, mouthY - 0.008, mouthZ - 0.014);
    headGroup.add(lowerTeeth);

    const tongueMat = new THREE.MeshStandardMaterial({ color: 0xd66a75, roughness: 0.45 });
    const tongue = new THREE.Mesh(new THREE.SphereGeometry(0.016, 16, 12), tongueMat);
    tongue.scale.set(1.15, 0.45, 1.1);
    tongue.position.set(0, mouthY - 0.011, mouthZ - 0.011);
    headGroup.add(tongue);

    const lipUSegs = 16;
    const lipRSegs = 10;
    const upperLipGeom = createDeformableTubeGeometry(lipUSegs, lipRSegs);
    const lowerLipGeom = createDeformableTubeGeometry(lipUSegs, lipRSegs);
    const upperLipMesh = new THREE.Mesh(upperLipGeom, lipMat);
    const lowerLipMesh = new THREE.Mesh(lowerLipGeom, lipMat);
    headGroup.add(upperLipMesh, lowerLipMesh);

    const lipPts = Array.from({ length: lipUSegs + 1 }, () => new THREE.Vector3());
    const upperLipRadii = new Array<number>(lipUSegs + 1);
    const lowerLipRadii = new Array<number>(lipUSegs + 1);

    const updateMouthFromBlendshapes = (w: Record<string, number>) => {
      const smile = ((w.mouthSmileLeft || 0) + (w.mouthSmileRight || 0)) * 0.5;
      const frown = ((w.mouthFrownLeft || 0) + (w.mouthFrownRight || 0)) * 0.5;
      const jawOpen = Math.max(w.jawOpen || 0, w.mouthOpen || 0);
      const stretch = ((w.mouthStretchLeft || 0) + (w.mouthStretchRight || 0)) * 0.5;
      const funnel = w.mouthFunnel || 0;
      const upperUp = ((w.mouthUpperUpLeft || 0) + (w.mouthUpperUpRight || 0)) * 0.5;
      const press = ((w.mouthPressLeft || 0) + (w.mouthPressRight || 0)) * 0.5;

      const halfW = (0.036 * mouthW) * (1 + smile * 0.22 + stretch * 0.2 - funnel * 0.28);
      const cornerDeltaY = smile * 0.0115 - frown * 0.0105 - press * 0.002;
      const openGap = jawOpen * 0.024 + (smile > 0.4 ? smile * 0.006 : 0);

      for (let i = 0; i <= lipUSegs; i++) {
        const s = (i / lipUSegs) * 2 - 1;
        const absS = Math.abs(s);
        const edgeFade = Math.max(0.18, Math.sqrt(Math.max(0, 1 - s * s * 0.92)));
        const cupidsBow = Math.exp(-Math.pow((absS - 0.22) / 0.14, 2)) * 0.0028 - Math.exp(-Math.pow(s / 0.11, 2)) * 0.0014;

        const x = s * halfW;
        const zCurve = mouthZ - absS * absS * (0.014 + smile * 0.006) + funnel * 0.007;
        const yUpper =
          mouthY +
          0.0032 +
          cupidsBow +
          absS * absS * cornerDeltaY +
          (1 - absS) * (upperUp * 0.0075 + jawOpen * 0.003) -
          press * 0.0015;

        lipPts[i].set(x, yUpper, zCurve);
        upperLipRadii[i] = 0.0046 * lipFull * edgeFade * (1 - press * 0.22);
      }
      updateTubeAlongPoints(upperLipGeom, lipPts, upperLipRadii, lipRSegs, 1.15);

      for (let i = 0; i <= lipUSegs; i++) {
        const s = (i / lipUSegs) * 2 - 1;
        const absS = Math.abs(s);
        const edgeFade = Math.max(0.18, Math.sqrt(Math.max(0, 1 - s * s * 0.92)));

        const x = s * halfW;
        const zCurve = mouthZ - absS * absS * (0.014 + smile * 0.006) + funnel * 0.007 - jawOpen * 0.004;
        const yLower =
          mouthY -
          0.0034 +
          absS * absS * cornerDeltaY -
          (1 - absS * absS * 0.72) * openGap +
          press * 0.0015;

        lipPts[i].set(x, yLower, zCurve);
        lowerLipRadii[i] = 0.0056 * lipFull * edgeFade * (1 - press * 0.22);
      }
      updateTubeAlongPoints(lowerLipGeom, lipPts, lowerLipRadii, lipRSegs, 1.15);

      const showTeeth = openGap > 0.002 || smile > 0.32;
      upperTeeth.visible = showTeeth;
      lowerTeeth.visible = jawOpen > 0.24;
      lowerTeeth.position.y = mouthY - 0.0055 - openGap * 0.65;
      tongue.visible = jawOpen > 0.2;
      tongue.position.y = mouthY - 0.009 - openGap * 0.55;
      mouthCavity.visible = openGap > 0.002 || smile > 0.28;
      mouthCavity.scale.set(1.12 * (halfW / (0.036 * mouthW)), Math.max(0.3, 0.35 + jawOpen * 1.1), 0.6);
      mouthCavity.position.y = mouthY - openGap * 0.32;
    };

    // --- Hair, Beard & Optional Glasses ---
    const hairGroup = buildHairGroup(
      effectiveHairStyle,
      hairMat,
      faceW,
      effectiveAppearance.faceHeightScale ?? 1.0
    );
    headGroup.add(hairGroup);

    const facialHairGroup =
      effectiveBeardDensity !== "none" || effectiveAppearance.hasMustache
        ? buildFacialHairGroup(
            effectiveBeardDensity,
            Boolean(effectiveAppearance.hasMustache),
            effectiveAppearance.hairRgb,
            effectiveAppearance.skinRgb,
            jawW,
            mouthW
          )
        : null;
    if (facialHairGroup) {
      headGroup.add(facialHairGroup);
    }

    if (showGlasses) {
      headGroup.add(buildGlassesGroup(eyeSpacing));
    }

    ctx.updateFrameHook = (curWeights, elapsed, curHeadTiltX, curHeadTiltY, curHeadTiltZ, hasLiveFace) => {
      const applyEyeAnim = (
        rig: EyeRig,
        blink: number,
        squint: number,
        wide: number,
        lookUp: number,
        lookDown: number,
        lookIn: number,
        lookOut: number,
        side: -1 | 1
      ) => {
        rig.upperLid.rotation.x = -1.16 - wide * 0.24 + squint * 0.28 + blink * 1.12;
        rig.lowerLid.rotation.x = 1.16 + wide * 0.16 - squint * 0.26 - blink * 0.95;
        rig.ball.rotation.x = (lookDown - lookUp) * 0.26;
        rig.ball.rotation.y = -Math.PI / 2 + side * (lookOut - lookIn) * 0.24;
      };

      applyEyeAnim(
        leftEyeRig,
        curWeights.eyeBlinkLeft,
        curWeights.eyeSquintLeft,
        curWeights.eyeWideLeft,
        curWeights.eyeLookUpLeft,
        curWeights.eyeLookDownLeft,
        curWeights.eyeLookInLeft,
        curWeights.eyeLookOutLeft,
        -1
      );
      applyEyeAnim(
        rightEyeRig,
        curWeights.eyeBlinkRight,
        curWeights.eyeSquintRight,
        curWeights.eyeWideRight,
        curWeights.eyeLookUpRight,
        curWeights.eyeLookDownRight,
        curWeights.eyeLookInRight,
        curWeights.eyeLookOutRight,
        1
      );

      updateEyebrow(leftBrowGeom, -1, curWeights.browInnerUp, curWeights.browOuterUpLeft, curWeights.browDownLeft);
      updateEyebrow(rightBrowGeom, 1, curWeights.browInnerUp, curWeights.browOuterUpRight, curWeights.browDownRight);
      updateMouthFromBlendshapes(curWeights);

      if (facialHairGroup) {
        facialHairGroup.position.y = -(Math.max(curWeights.jawOpen, curWeights.mouthOpen) * 0.012);
      }

      const idlePitch = hasLiveFace ? 0 : Math.sin(elapsed * 1.15) * 0.015;
      const idleYaw = hasLiveFace ? 0 : Math.sin(elapsed * 0.65) * 0.028;

      headPivot.rotation.set(curHeadTiltX + idlePitch, curHeadTiltY + idleYaw, curHeadTiltZ);
      bustGroup.position.y = Math.sin(elapsed * 1.8) * 0.0025;
    };

    setModelLoading(false);

    return () => {
      skinTex.dispose();
      eyeTex.dispose();
      disposeMountChildren();
    };
  }, [rigKey]);

  // Interactive 3D-shaded Canvas fallback when browser disables or runs out of WebGL contexts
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

      const { appearance: ap, gender: gd, hairStyle: hs, beardDensity: bd, showGlasses: gl } =
        rigConfigRef.current;
      const { expression: expr, liveReactionGetter: getLive } = stateRef.current;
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

      ctx2d.save();
      ctx2d.scale(dpr, dpr);
      ctx2d.clearRect(0, 0, w, h);

      const cx = w * 0.5;
      const cy = h * 0.44;
      const unit = Math.min(w, h);

      // Soft warm Bitmoji studio backdrop spotlight
      const haloColor = `#${target.auraColor.toString(16).padStart(6, "0")}`;
      const bgGlow = ctx2d.createRadialGradient(cx, cy, unit * 0.05, cx, cy, unit * 0.54);
      bgGlow.addColorStop(0, "rgba(255,255,255,0.65)");
      bgGlow.addColorStop(0.6, `${haloColor}22`);
      bgGlow.addColorStop(1, "rgba(255,255,255,0)");
      ctx2d.fillStyle = bgGlow;
      ctx2d.fillRect(0, 0, w, h);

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

      // --- 1. Modern Sculpted Hoodie / Pullover Shoulders ---
      const shoulderW = headRx * 1.92;
      const shoulderTop = headRy * 0.92;
      const hoodieGrad = ctx2d.createLinearGradient(0, shoulderTop, 0, shoulderTop + headRy * 1.15);
      hoodieGrad.addColorStop(0, gd === "female" ? "#3A6B4C" : "#254C33");
      hoodieGrad.addColorStop(0.45, gd === "female" ? "#284B35" : "#1B3926");
      hoodieGrad.addColorStop(1, "#102317");
      ctx2d.fillStyle = hoodieGrad;
      ctx2d.beginPath();
      ctx2d.moveTo(-shoulderW, headRy * 2.08);
      ctx2d.quadraticCurveTo(-shoulderW * 0.95, shoulderTop + 14, -headRx * 0.62, shoulderTop);
      ctx2d.quadraticCurveTo(0, shoulderTop + 26, headRx * 0.62, shoulderTop);
      ctx2d.quadraticCurveTo(shoulderW * 0.95, shoulderTop + 14, shoulderW, headRy * 2.08);
      ctx2d.closePath();
      ctx2d.fill();

      // Subtle rim highlight along shoulders
      ctx2d.strokeStyle = "rgba(255,255,255,0.22)";
      ctx2d.lineWidth = 2;
      ctx2d.beginPath();
      ctx2d.moveTo(-shoulderW * 0.88, headRy * 1.55);
      ctx2d.quadraticCurveTo(-shoulderW * 0.72, shoulderTop + 12, -headRx * 0.56, shoulderTop + 2);
      ctx2d.stroke();

      // Hoodie collar rib & drawstrings
      ctx2d.strokeStyle = gd === "female" ? "#4B805E" : "#346345";
      ctx2d.lineWidth = 9;
      ctx2d.lineCap = "round";
      ctx2d.beginPath();
      ctx2d.arc(0, shoulderTop + 2, headRx * 0.56, 0.14 * Math.PI, 0.86 * Math.PI);
      ctx2d.stroke();

      for (const side of [-1, 1]) {
        ctx2d.strokeStyle = "#E6EFE8";
        ctx2d.lineWidth = 3.2;
        ctx2d.beginPath();
        ctx2d.moveTo(side * headRx * 0.24, shoulderTop + 24);
        ctx2d.quadraticCurveTo(side * headRx * 0.27, shoulderTop + 56, side * headRx * 0.22, shoulderTop + 78);
        ctx2d.stroke();
        ctx2d.fillStyle = "#B7C7BC";
        ctx2d.beginPath();
        ctx2d.roundRect(side * headRx * 0.22 - 2.2, shoulderTop + 76, 4.4, 8, 2);
        ctx2d.fill();
      }

      // --- 2. Anatomical Neck + Soft Chin Drop Shadow ---
      const neckW = headRx * (gd === "female" ? 0.34 : 0.38);
      const neckGrad = ctx2d.createLinearGradient(-neckW, 0, neckW, 0);
      neckGrad.addColorStop(0, rgbCss(ap.skinRgb, 0.78));
      neckGrad.addColorStop(0.5, rgbCss(ap.skinRgb, 0.96));
      neckGrad.addColorStop(1, rgbCss(ap.skinRgb, 0.76));
      ctx2d.fillStyle = neckGrad;
      ctx2d.beginPath();
      ctx2d.moveTo(-neckW, headRy * 0.65);
      ctx2d.lineTo(neckW, headRy * 0.65);
      ctx2d.quadraticCurveTo(neckW * 1.15, shoulderTop + 14, neckW * 1.28, shoulderTop + 22);
      ctx2d.quadraticCurveTo(0, shoulderTop + 34, -neckW * 1.28, shoulderTop + 22);
      ctx2d.quadraticCurveTo(-neckW * 1.15, shoulderTop + 14, -neckW, headRy * 0.65);
      ctx2d.fill();

      // Cast shadow from chin onto upper neck
      const chinShadow = ctx2d.createRadialGradient(0, headRy * 0.72, 2, 0, headRy * 0.88, neckW * 1.6);
      chinShadow.addColorStop(0, rgbCss(ap.skinRgb, 0.48, 0.55));
      chinShadow.addColorStop(1, "rgba(0,0,0,0)");
      ctx2d.fillStyle = chinShadow;
      ctx2d.fillRect(-neckW * 1.5, headRy * 0.65, neckW * 3, headRy * 0.5);

      // Apply live head rotation from neck pivot
      ctx2d.translate(yawOffset * 0.55, pitchOffset * 0.55);
      ctx2d.rotate(rollAngle);

      // --- 3. Back Hair Drape (for female / long styles) ---
      const hairDark = rgbCss(ap.hairRgb, 0.72);
      const hairBase = rgbCss(ap.hairRgb);
      const hairLight = rgbCss([Math.min(255, ap.hairRgb[0] + 42), Math.min(255, ap.hairRgb[1] + 38), Math.min(255, ap.hairRgb[2] + 36)]);
      if (hs === "layered-long" || hs === "bob") {
        const dropBottom = hs === "layered-long" ? headRy * 1.55 : headRy * 1.05;
        const backGrad = ctx2d.createLinearGradient(0, -headRy * 0.4, 0, dropBottom);
        backGrad.addColorStop(0, hairDark);
        backGrad.addColorStop(1, hairBase);
        ctx2d.fillStyle = backGrad;
        ctx2d.beginPath();
        ctx2d.moveTo(-headRx * 1.14, -headRy * 0.35);
        ctx2d.bezierCurveTo(-headRx * 1.32, headRy * 0.35, -headRx * 1.28, dropBottom * 0.85, -headRx * 0.86, dropBottom);
        ctx2d.quadraticCurveTo(0, dropBottom + 16, headRx * 0.86, dropBottom);
        ctx2d.bezierCurveTo(headRx * 1.28, dropBottom * 0.85, headRx * 1.32, headRy * 0.35, headRx * 1.14, -headRy * 0.35);
        ctx2d.closePath();
        ctx2d.fill();
      }

      // --- 4. Contoured Ears with Concha Depth ---
      const earScale = gd === "female" ? 0.86 : 1.0;
      for (const side of [-1, 1]) {
        const ex = side * (cheekX * 0.99);
        const ey = headRy * 0.04;
        ctx2d.save();
        ctx2d.translate(ex, ey);
        ctx2d.rotate(side * -0.14);
        ctx2d.fillStyle = rgbCss(ap.skinRgb, 0.92);
        ctx2d.beginPath();
        ctx2d.ellipse(0, 0, 9.5 * earScale, 17 * earScale, 0, 0, Math.PI * 2);
        ctx2d.fill();
        ctx2d.fillStyle = rgbCss(ap.skinRgb, 0.68, 0.65);
        ctx2d.beginPath();
        ctx2d.ellipse(side * -1.2, 1, 4.8 * earScale, 9.5 * earScale, 0, 0, Math.PI * 2);
        ctx2d.fill();
        ctx2d.restore();
      }

      // --- 5. Volumetric 3D-Lit Sculpted Head Path ---
      const traceHeadPath = () => {
        ctx2d.beginPath();
        ctx2d.moveTo(0, -headRy);
        ctx2d.bezierCurveTo(headRx * 0.72, -headRy, cheekX * 1.04, -headRy * 0.45, cheekX, headRy * 0.06);
        ctx2d.bezierCurveTo(cheekX * 0.98, headRy * 0.4, jawX * 0.98, headRy * 0.64, jawX * 0.56, headRy * 0.84);
        ctx2d.quadraticCurveTo(0, headRy * 1.06, -jawX * 0.56, headRy * 0.84);
        ctx2d.bezierCurveTo(-jawX * 0.98, headRy * 0.64, -cheekX * 0.98, headRy * 0.4, -cheekX, headRy * 0.06);
        ctx2d.bezierCurveTo(-cheekX * 1.04, -headRy * 0.45, -headRx * 0.72, -headRy, 0, -headRy);
        ctx2d.closePath();
      };

      traceHeadPath();
      const headGrad = ctx2d.createRadialGradient(-headRx * 0.24, -headRy * 0.28, headRx * 0.12, 0, headRy * 0.05, headRy * 1.15);
      headGrad.addColorStop(0, rgbCss([Math.min(255, ap.skinRgb[0] + 24), Math.min(255, ap.skinRgb[1] + 20), Math.min(255, ap.skinRgb[2] + 16)]));
      headGrad.addColorStop(0.55, rgbCss(ap.skinRgb));
      headGrad.addColorStop(0.88, rgbCss(ap.skinRgb, 0.86));
      headGrad.addColorStop(1, rgbCss(ap.skinRgb, 0.72));
      ctx2d.fillStyle = headGrad;
      ctx2d.fill();

      // Clip interior facial features inside smooth face silhouette
      ctx2d.save();
      traceHeadPath();
      ctx2d.clip();

      // Temple & Cheekbone Soft Shading + Rosy Blush
      for (const side of [-1, 1]) {
        const blush = ctx2d.createRadialGradient(
          side * cheekX * 0.56,
          headRy * 0.22,
          2,
          side * cheekX * 0.56,
          headRy * 0.22,
          headRx * 0.34
        );
        blush.addColorStop(
          0,
          rgbCss([Math.min(255, ap.skinRgb[0] + 46), Math.max(0, ap.skinRgb[1] - 6), Math.max(0, ap.skinRgb[2] - 4)], 1, gd === "female" ? 0.28 : 0.18)
        );
        blush.addColorStop(1, "rgba(255,255,255,0)");
        ctx2d.fillStyle = blush;
        ctx2d.beginPath();
        ctx2d.arc(side * cheekX * 0.56, headRy * 0.22, headRx * 0.34, 0, Math.PI * 2);
        ctx2d.fill();
      }

      // --- 6. Contoured Jawline Beard / Goatee / Mustache ---
      if (bd !== "none" || ap.hasMustache) {
        ctx2d.save();
        const beardAlpha = bd === "stubble" ? 0.34 : bd === "trimmed" ? 0.84 : 0.94;
        ctx2d.fillStyle = rgbCss(ap.hairRgb, 0.92, beardAlpha);
        if (bd !== "none") {
          const strapInner = bd === "full" ? 0.58 : 0.74;
          ctx2d.beginPath();
          // Hugs sideburns down along sculpted cheek/jawline into chin cup
          ctx2d.moveTo(-cheekX * 1.02, -headRy * 0.04);
          ctx2d.bezierCurveTo(-cheekX * 0.98, headRy * 0.42, -jawX * 0.96, headRy * 0.68, -jawX * 0.54, headRy * 0.88);
          ctx2d.quadraticCurveTo(0, headRy * 1.06, jawX * 0.54, headRy * 0.88);
          ctx2d.bezierCurveTo(jawX * 0.96, headRy * 0.68, cheekX * 0.98, headRy * 0.42, cheekX * 1.02, -headRy * 0.04);
          // Inner curved jawline fade
          ctx2d.lineTo(cheekX * 0.91, -headRy * 0.02);
          ctx2d.bezierCurveTo(cheekX * 0.84, headRy * 0.42, jawX * strapInner, headRy * 0.72, headRx * 0.22, headRy * 0.68);
          ctx2d.quadraticCurveTo(0, headRy * 0.63, -headRx * 0.22, headRy * 0.68);
          ctx2d.bezierCurveTo(-jawX * strapInner, headRy * 0.72, -cheekX * 0.84, headRy * 0.42, -cheekX * 0.91, -headRy * 0.02);
          ctx2d.closePath();
          ctx2d.fill();

          // Soft soul-patch / chin anchor
          ctx2d.beginPath();
          ctx2d.ellipse(0, headRy * 0.82, headRx * 0.22, headRy * 0.14, 0, 0, Math.PI * 2);
          ctx2d.fill();
        }
        ctx2d.restore();
      }

      // --- 7. Expressive Almond Eyes (Clipped + Upper Lid Crease + Catchlights) ---
      const eyeX = headRx * 0.37 * (ap.eyeSpacingScale ?? 1);
      const eyeY = -headRy * 0.04;
      const eyeHalfW = headRx * 0.21;
      const blink = (weights.eyeBlinkLeft + weights.eyeBlinkRight) * 0.5;
      const wide = (weights.eyeWideLeft + weights.eyeWideRight) * 0.5;
      const squint = (weights.eyeSquintLeft + weights.eyeSquintRight) * 0.5;
      const eyeOpenH = Math.max(1.8, (headRy * 0.105 * (ap.eyeSizeScale ?? 1)) * (1 - blink * 0.88 - squint * 0.36 + wide * 0.22));
      const gazeX = ((weights.eyeLookOutRight || 0) - (weights.eyeLookInRight || 0)) * 3.5;

      for (const side of [-1, 1]) {
        const ex = side * eyeX;
        const traceEyeAlmond = () => {
          ctx2d.beginPath();
          ctx2d.moveTo(ex - eyeHalfW, eyeY + 1);
          ctx2d.bezierCurveTo(
            ex - eyeHalfW * 0.4,
            eyeY - eyeOpenH * 1.18,
            ex + eyeHalfW * 0.45,
            eyeY - eyeOpenH * 1.18,
            ex + eyeHalfW,
            eyeY - (side === 1 ? 1.5 : -0.5)
          );
          ctx2d.bezierCurveTo(
            ex + eyeHalfW * 0.45,
            eyeY + eyeOpenH * 1.05,
            ex - eyeHalfW * 0.4,
            eyeY + eyeOpenH * 1.05,
            ex - eyeHalfW,
            eyeY + 1
          );
          ctx2d.closePath();
        };

        // Soft upper eyelid crease arc
        ctx2d.strokeStyle = rgbCss(ap.skinRgb, 0.72, 0.5);
        ctx2d.lineWidth = 1.6;
        ctx2d.beginPath();
        ctx2d.moveTo(ex - eyeHalfW * 0.88, eyeY - eyeOpenH * 0.75 - 4);
        ctx2d.quadraticCurveTo(ex, eyeY - eyeOpenH * 1.45 - 5, ex + eyeHalfW * 0.9, eyeY - eyeOpenH * 0.75 - 4);
        ctx2d.stroke();

        // Warm off-white sclera clipped to almond eye opening
        ctx2d.save();
        traceEyeAlmond();
        ctx2d.fillStyle = "#FAF8F4";
        ctx2d.fill();
        ctx2d.clip();

        if (eyeOpenH > 3) {
          const irisR = Math.min(eyeHalfW * 0.54, headRy * 0.095);
          const ix = ex + gazeX;
          const iy = eyeY;

          // Limbal dark ring + Iris gradient
          const iGrad = ctx2d.createRadialGradient(ix, iy, irisR * 0.2, ix, iy, irisR);
          iGrad.addColorStop(0, rgbCss(ap.eyeRgb, 0.75));
          iGrad.addColorStop(0.65, rgbCss(ap.eyeRgb, 1.08));
          iGrad.addColorStop(0.92, rgbCss(ap.eyeRgb, 0.55));
          iGrad.addColorStop(1, rgbCss(ap.eyeRgb, 0.3));
          ctx2d.fillStyle = iGrad;
          ctx2d.beginPath();
          ctx2d.arc(ix, iy, irisR, 0, Math.PI * 2);
          ctx2d.fill();

          // Pupil
          ctx2d.fillStyle = "#111216";
          ctx2d.beginPath();
          ctx2d.arc(ix, iy, irisR * 0.44, 0, Math.PI * 2);
          ctx2d.fill();

          // Natural upper-eyelid shadow gradient over sclera & iris top
          const topLidShadow = ctx2d.createLinearGradient(0, eyeY - eyeOpenH, 0, eyeY - eyeOpenH * 0.15);
          topLidShadow.addColorStop(0, "rgba(25, 20, 20, 0.26)");
          topLidShadow.addColorStop(1, "rgba(25, 20, 20, 0)");
          ctx2d.fillStyle = topLidShadow;
          ctx2d.fillRect(ex - eyeHalfW - 2, eyeY - eyeOpenH - 2, eyeHalfW * 2 + 4, eyeOpenH + 4);

          // Crisp twin catchlights
          ctx2d.fillStyle = "rgba(255,255,255,0.95)";
          ctx2d.beginPath();
          ctx2d.arc(ix + irisR * 0.28, iy - irisR * 0.28, irisR * 0.24, 0, Math.PI * 2);
          ctx2d.fill();
          ctx2d.fillStyle = "rgba(255,255,255,0.75)";
          ctx2d.beginPath();
          ctx2d.arc(ix - irisR * 0.26, iy + irisR * 0.28, irisR * 0.12, 0, Math.PI * 2);
          ctx2d.fill();
        }
        ctx2d.restore();

        // Sleek upper lash rim
        ctx2d.strokeStyle = rgbCss(ap.hairRgb, 0.65);
        ctx2d.lineWidth = gd === "female" ? 3.2 : 2.3;
        ctx2d.lineCap = "round";
        ctx2d.beginPath();
        ctx2d.moveTo(ex - eyeHalfW, eyeY + 1);
        ctx2d.bezierCurveTo(
          ex - eyeHalfW * 0.4,
          eyeY - eyeOpenH * 1.18,
          ex + eyeHalfW * 0.45,
          eyeY - eyeOpenH * 1.18,
          ex + eyeHalfW * (gd === "female" ? 1.1 : 1.0),
          eyeY - (gd === "female" ? 2.5 : 0.5)
        );
        ctx2d.stroke();
      }

      // --- 8. Tapered Natural Polygon Eyebrows ---
      const innerUp = weights.browInnerUp * 8;
      const outerUp = ((weights.browOuterUpLeft + weights.browOuterUpRight) * 0.5) * 7;
      const browDown = ((weights.browDownLeft + weights.browDownRight) * 0.5) * 7;
      const browH = (gd === "female" ? 4.2 : 5.6) * (ap.browThicknessScale ?? 1);
      ctx2d.fillStyle = rgbCss(ap.hairRgb, 0.94);

      for (const side of [-1, 1]) {
        const innerX = side * (eyeX - eyeHalfW * 0.78);
        const midX = side * (eyeX + eyeHalfW * 0.18);
        const outerX = side * (eyeX + eyeHalfW * 1.12);
        const baseY = eyeY - headRy * 0.175;
        const yIn = baseY - innerUp + browDown;
        const yMid = baseY - 5 - outerUp * 0.7 + browDown * 0.35;
        const yOut = baseY + 1 - outerUp * 0.4;

        ctx2d.beginPath();
        ctx2d.moveTo(innerX, yIn - browH * 0.55);
        ctx2d.quadraticCurveTo(midX, yMid - browH * 0.5, outerX, yOut);
        ctx2d.quadraticCurveTo(midX, yMid + browH * 0.42, innerX, yIn + browH * 0.55);
        ctx2d.closePath();
        ctx2d.fill();
      }

      // --- 9. Sculpted 3D-Light Nose (Soft Bridge + Tip Highlight + Nostril Crescent) ---
      const noseY = headRy * 0.21;
      const noseHalf = headRx * 0.13 * ap.noseWidthScale;
      const noseL = headRy * 0.24 * (ap.noseLengthScale ?? 1);

      const bridgeHighlight = ctx2d.createLinearGradient(0, noseY - noseL, 0, noseY);
      bridgeHighlight.addColorStop(0, "rgba(255,255,255,0)");
      bridgeHighlight.addColorStop(0.75, "rgba(255,255,255,0.16)");
      bridgeHighlight.addColorStop(1, "rgba(255,255,255,0.22)");
      ctx2d.fillStyle = bridgeHighlight;
      ctx2d.beginPath();
      ctx2d.ellipse(0, noseY - noseL * 0.42, noseHalf * 0.42, noseL * 0.55, 0, 0, Math.PI * 2);
      ctx2d.fill();

      // Subtle under-nose cast shadow
      const underNoseShadow = ctx2d.createRadialGradient(0, noseY + 4, 2, 0, noseY + 4, noseHalf * 1.45);
      underNoseShadow.addColorStop(0, rgbCss(ap.skinRgb, 0.64, 0.55));
      underNoseShadow.addColorStop(1, "rgba(0,0,0,0)");
      ctx2d.fillStyle = underNoseShadow;
      ctx2d.beginPath();
      ctx2d.ellipse(0, noseY + 4, noseHalf * 1.35, 7, 0, 0, Math.PI * 2);
      ctx2d.fill();

      // Delicate nostril dimples
      ctx2d.fillStyle = rgbCss(ap.skinRgb, 0.48, 0.55);
      for (const side of [-1, 1]) {
        ctx2d.beginPath();
        ctx2d.ellipse(side * noseHalf * 0.68, noseY + 2, 3.2, 2, side * -0.25, 0, Math.PI * 2);
        ctx2d.fill();
      }

      // --- 10. Sculpted Cupid's Bow Mouth, Teeth & Natural Mustache ---
      const smile = (weights.mouthSmileLeft + weights.mouthSmileRight) * 0.5;
      const frown = (weights.mouthFrownLeft + weights.mouthFrownRight) * 0.5;
      const jawOpen = Math.max(weights.jawOpen, weights.mouthOpen);
      const mHalf = headRx * 0.28 * ap.mouthWidthScale * (1 + smile * 0.16);
      const mY = headRy * 0.47;
      const cY = mY - smile * 8.5 + frown * 8.5;
      const lipThick = (ap.lipFullnessScale ?? 1) * 5.2;

      // Upper shadow / natural curved mustache
      if (ap.hasMustache || bd === "trimmed" || bd === "full") {
        ctx2d.fillStyle = rgbCss(ap.hairRgb, 0.9, bd === "stubble" ? 0.5 : 0.88);
        ctx2d.beginPath();
        ctx2d.moveTo(-mHalf * 1.12, mY - 1);
        ctx2d.bezierCurveTo(-mHalf * 0.6, mY - 14, -mHalf * 0.14, mY - 12, 0, mY - 9.5);
        ctx2d.bezierCurveTo(mHalf * 0.14, mY - 12, mHalf * 0.6, mY - 14, mHalf * 1.12, mY - 1);
        ctx2d.quadraticCurveTo(mHalf * 0.5, mY - 6, 0, mY - 4.5);
        ctx2d.quadraticCurveTo(-mHalf * 0.5, mY - 6, -mHalf * 1.12, mY - 1);
        ctx2d.closePath();
        ctx2d.fill();
      }

      const openDepth = jawOpen * 18 + (smile > 0.35 ? smile * 4 : 0);

      // Mouth Cavity + Teeth + Tongue
      if (openDepth > 2) {
        ctx2d.save();
        ctx2d.beginPath();
        ctx2d.moveTo(-mHalf * 0.88, cY);
        ctx2d.quadraticCurveTo(0, mY - 2, mHalf * 0.88, cY);
        ctx2d.quadraticCurveTo(0, mY + openDepth + 3, -mHalf * 0.88, cY);
        ctx2d.closePath();
        ctx2d.fillStyle = "#361116";
        ctx2d.fill();
        ctx2d.clip();

        ctx2d.fillStyle = "#FAF8F4";
        ctx2d.beginPath();
        ctx2d.roundRect(-mHalf * 0.72, mY - 2, mHalf * 1.44, 7.5, 3);
        ctx2d.fill();

        if (jawOpen > 0.25) {
          ctx2d.fillStyle = "#D66872";
          ctx2d.beginPath();
          ctx2d.ellipse(0, mY + openDepth + 1, mHalf * 0.5, 7, 0, 0, Math.PI * 2);
          ctx2d.fill();
        }
        ctx2d.restore();
      }

      // Upper Lip (Cupid's bow)
      ctx2d.fillStyle = rgbCss(ap.lipRgb, 0.86);
      ctx2d.beginPath();
      ctx2d.moveTo(-mHalf, cY);
      ctx2d.bezierCurveTo(-mHalf * 0.45, mY - lipThick * 0.9, -mHalf * 0.16, mY - lipThick * 1.05, 0, mY - lipThick * 0.65);
      ctx2d.bezierCurveTo(mHalf * 0.16, mY - lipThick * 1.05, mHalf * 0.45, mY - lipThick * 0.9, mHalf, cY);
      ctx2d.quadraticCurveTo(0, mY + 1.5, -mHalf, cY);
      ctx2d.closePath();
      ctx2d.fill();

      // Lower Lip + Subtle Center Gloss Highlight
      ctx2d.fillStyle = rgbCss(ap.lipRgb, 1.04);
      ctx2d.beginPath();
      ctx2d.moveTo(-mHalf * 0.96, cY);
      ctx2d.quadraticCurveTo(0, mY + openDepth * 0.88 + 1.5, mHalf * 0.96, cY);
      ctx2d.quadraticCurveTo(0, mY + openDepth + lipThick * 1.5, -mHalf * 0.96, cY);
      ctx2d.closePath();
      ctx2d.fill();

      ctx2d.fillStyle = "rgba(255,255,255,0.22)";
      ctx2d.beginPath();
      ctx2d.ellipse(0, mY + openDepth + lipThick * 0.55, mHalf * 0.34, lipThick * 0.25, 0, 0, Math.PI * 2);
      ctx2d.fill();

      // Soft chin cleft shadow under lower lip
      ctx2d.fillStyle = rgbCss(ap.skinRgb, 0.65, 0.35);
      ctx2d.beginPath();
      ctx2d.ellipse(0, mY + openDepth + lipThick * 1.65, mHalf * 0.32, 2.6, 0, 0, Math.PI * 2);
      ctx2d.fill();

      // --- 11. Temple Fade / Sideburns inside head clip ---
      if (hs !== "buzz") {
        ctx2d.fillStyle = hairBase;
        for (const side of [-1, 1]) {
          ctx2d.beginPath();
          ctx2d.moveTo(side * cheekX * 1.02, -headRy * 0.58);
          ctx2d.quadraticCurveTo(side * cheekX * 0.9, -headRy * 0.2, side * cheekX * 0.96, headRy * 0.04);
          ctx2d.lineTo(side * cheekX * 1.06, headRy * 0.02);
          ctx2d.lineTo(side * cheekX * 1.06, -headRy * 0.58);
          ctx2d.closePath();
          ctx2d.fill();
        }
      }

      ctx2d.restore(); // End head clip

      // --- 12. Natural Volumetric Hair Crown (Seamless Hairline + Waves + Specular Shine) ---
      ctx2d.save();
      const hairGrad = ctx2d.createRadialGradient(-headRx * 0.2, -headRy * 0.95, 6, 0, -headRy * 0.72, headRx * 1.35);
      hairGrad.addColorStop(0, hairLight);
      hairGrad.addColorStop(0.55, hairBase);
      hairGrad.addColorStop(1, hairDark);
      ctx2d.fillStyle = hairGrad;

      if (hs === "buzz") {
        ctx2d.beginPath();
        ctx2d.moveTo(-cheekX * 0.96, -headRy * 0.36);
        ctx2d.bezierCurveTo(-cheekX * 0.96, -headRy * 1.02, headRx * 0.96, -headRy * 1.02, cheekX * 0.96, -headRy * 0.36);
        ctx2d.quadraticCurveTo(0, -headRy * 0.56, -cheekX * 0.96, -headRy * 0.36);
        ctx2d.fill();
      } else if (hs === "layered-long" || hs === "bob") {
        for (const side of [-1, 1]) {
          ctx2d.beginPath();
          ctx2d.moveTo(side * 4, -headRy * 0.74);
          ctx2d.bezierCurveTo(side * headRx * 0.55, -headRy * 1.1, side * headRx * 1.25, -headRy * 0.72, side * cheekX * 1.1, -headRy * 0.08);
          ctx2d.quadraticCurveTo(side * cheekX * 0.88, -headRy * 0.45, side * 4, -headRy * 0.74);
          ctx2d.fill();
        }
      } else {
        // Integrated natural hairline + layered wavy/curly crown
        ctx2d.beginPath();
        ctx2d.moveTo(-cheekX * 1.0, -headRy * 0.28);
        ctx2d.bezierCurveTo(-cheekX * 1.14, -headRy * 0.85, -headRx * 0.65, -headRy * 1.2, 0, -headRy * 1.18);
        ctx2d.bezierCurveTo(headRx * 0.65, -headRy * 1.2, cheekX * 1.14, -headRy * 0.85, cheekX * 1.0, -headRy * 0.28);
        // Natural tapered forehead hairline (no flat cut)
        ctx2d.quadraticCurveTo(cheekX * 0.65, -headRy * 0.52, hs === "side-part" ? headRx * 0.18 : 0, -headRy * 0.58);
        ctx2d.quadraticCurveTo(-cheekX * 0.65, -headRy * 0.52, -cheekX * 1.0, -headRy * 0.28);
        ctx2d.closePath();
        ctx2d.fill();

        // Sculpted curly/wavy crown tufts seamlessly layered onto top
        const curls: Array<[number, number, number, number]> =
          hs === "curly-top"
            ? [
                [-0.58, -0.94, 0.28, 0.24],
                [-0.22, -1.06, 0.34, 0.28],
                [0.2, -1.08, 0.36, 0.29],
                [0.58, -0.94, 0.28, 0.24],
                [-0.78, -0.72, 0.22, 0.24],
                [0.78, -0.72, 0.22, 0.24],
                [0, -0.82, 0.32, 0.22],
              ]
            : hs === "side-part"
              ? [
                  [-0.36, -0.94, 0.42, 0.22],
                  [0.28, -1.0, 0.48, 0.26],
                  [0.64, -0.84, 0.26, 0.22],
                ]
              : [
                  [-0.48, -0.92, 0.32, 0.22],
                  [0.02, -1.02, 0.42, 0.26],
                  [0.48, -0.92, 0.32, 0.22],
                  [-0.72, -0.74, 0.22, 0.22],
                  [0.72, -0.74, 0.22, 0.22],
                ];

        for (const [cxMul, cyMul, rxMul, ryMul] of curls) {
          ctx2d.beginPath();
          ctx2d.ellipse(cxMul * headRx, cyMul * headRy, rxMul * headRx, ryMul * headRy, 0, 0, Math.PI * 2);
          ctx2d.fill();
        }

        // Glossy top hair sheen highlight
        ctx2d.strokeStyle = "rgba(255,255,255,0.16)";
        ctx2d.lineWidth = 4.5;
        ctx2d.lineCap = "round";
        ctx2d.beginPath();
        ctx2d.arc(0, -headRy * 0.72, headRx * 0.62, Math.PI * 1.18, Math.PI * 1.72);
        ctx2d.stroke();
      }
      ctx2d.restore();

      // --- 13. Stylish Glasses ---
      if (gl) {
        ctx2d.strokeStyle = "#18221D";
        ctx2d.lineWidth = 2.8;
        for (const side of [-1, 1]) {
          ctx2d.fillStyle = "rgba(255,255,255,0.14)";
          ctx2d.beginPath();
          ctx2d.roundRect(side * eyeX - eyeHalfW * 1.25, eyeY - eyeHalfW * 0.9, eyeHalfW * 2.5, eyeHalfW * 1.85, 8);
          ctx2d.fill();
          ctx2d.stroke();
        }
        ctx2d.beginPath();
        ctx2d.moveTo(-eyeX + eyeHalfW * 1.25, eyeY - 2);
        ctx2d.lineTo(eyeX - eyeHalfW * 1.25, eyeY - 2);
        ctx2d.stroke();
      }

      ctx2d.restore();
    };

    rafId = requestAnimationFrame(drawLoop);
    return () => cancelAnimationFrame(rafId);
  }, [webglUnavailable, rigKey]);

  return (
    <div className={`relative w-full h-full min-h-[320px] ${className}`}>
      {webglUnavailable ? (
        <canvas
          ref={fallbackCanvasRef}
          className="w-full h-full"
          aria-label={`Interactive ${gender} Snapchat-style 3D-shaded AR Avatar expressing ${expression}`}
        />
      ) : (
        <div
          ref={containerRef}
          className="w-full h-full cursor-grab active:cursor-grabbing"
          aria-label={`Interactive ${gender} Snapchat-style 3D AR Avatar expressing ${expression}`}
        />
      )}
      {modelLoading && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#EAF3EC]/75 text-xs text-[#506658]">
          Building 3D AR Avatar...
        </div>
      )}
    </div>
  );
};
