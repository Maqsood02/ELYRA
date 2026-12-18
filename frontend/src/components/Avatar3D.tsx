import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { EmotionClass, PredictedExpression } from "../types/elyra";
import type {
  AvatarHairStyle,
  BeardDensity,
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
      mouthSmileLeft: 0.16,
      mouthSmileRight: 0.16,
      eyeSquintLeft: 0.02,
      eyeSquintRight: 0.02,
    },
    headTiltX: 0.01,
    headTiltY: 0,
    headTiltZ: 0,
    auraColor: 0x829a55,
  },
  happy: {
    blendshapes: {
      mouthSmileLeft: 0.96,
      mouthSmileRight: 0.96,
      cheekSquintLeft: 0.68,
      cheekSquintRight: 0.68,
      eyeSquintLeft: 0.42,
      eyeSquintRight: 0.42,
      browInnerUp: 0.18,
      browOuterUpLeft: 0.24,
      browOuterUpRight: 0.24,
      jawOpen: 0.36,
      mouthOpen: 0.34,
    },
    headTiltX: -0.04,
    headTiltY: 0.03,
    headTiltZ: 0.03,
    auraColor: 0x9ec46a,
  },
  sad: {
    blendshapes: {
      mouthFrownLeft: 0.92,
      mouthFrownRight: 0.92,
      browInnerUp: 0.92,
      browDownLeft: 0.12,
      browDownRight: 0.12,
      eyeSquintLeft: 0.22,
      eyeSquintRight: 0.22,
      eyeLookDownLeft: 0.35,
      eyeLookDownRight: 0.35,
    },
    headTiltX: 0.08,
    headTiltY: -0.03,
    headTiltZ: -0.04,
    auraColor: 0x648c82,
  },
  angry: {
    blendshapes: {
      browDownLeft: 0.96,
      browDownRight: 0.96,
      eyeSquintLeft: 0.44,
      eyeSquintRight: 0.44,
      noseSneerLeft: 0.55,
      noseSneerRight: 0.55,
      mouthPressLeft: 0.55,
      mouthPressRight: 0.55,
      mouthFrownLeft: 0.72,
      mouthFrownRight: 0.72,
      jawOpen: 0.22,
      mouthUpperUpLeft: 0.32,
      mouthUpperUpRight: 0.32,
    },
    headTiltX: 0.06,
    headTiltY: 0,
    headTiltZ: -0.02,
    auraColor: 0xd97762,
  },
  surprise: {
    blendshapes: {
      browInnerUp: 0.96,
      browOuterUpLeft: 0.94,
      browOuterUpRight: 0.94,
      eyeWideLeft: 0.96,
      eyeWideRight: 0.96,
      jawOpen: 0.84,
      mouthOpen: 0.78,
      mouthFunnel: 0.74,
    },
    headTiltX: -0.07,
    headTiltY: 0,
    headTiltZ: 0,
    auraColor: 0xb4cf78,
  },
  fear: {
    blendshapes: {
      browInnerUp: 0.95,
      browOuterUpLeft: 0.45,
      browOuterUpRight: 0.45,
      eyeWideLeft: 0.94,
      eyeWideRight: 0.94,
      mouthStretchLeft: 0.74,
      mouthStretchRight: 0.74,
      mouthFrownLeft: 0.36,
      mouthFrownRight: 0.36,
      jawOpen: 0.54,
      mouthOpen: 0.48,
      noseSneerLeft: 0.16,
      noseSneerRight: 0.16,
    },
    headTiltX: -0.05,
    headTiltY: -0.04,
    headTiltZ: -0.03,
    auraColor: 0xc5a869,
  },
  disgust: {
    blendshapes: {
      noseSneerLeft: 0.95,
      noseSneerRight: 0.95,
      mouthUpperUpLeft: 0.76,
      mouthUpperUpRight: 0.42,
      browDownLeft: 0.74,
      browDownRight: 0.74,
      eyeSquintLeft: 0.48,
      eyeSquintRight: 0.48,
      mouthFrownLeft: 0.65,
      mouthFrownRight: 0.65,
      jawOpen: 0.2,
    },
    headTiltX: -0.02,
    headTiltY: 0.05,
    headTiltZ: 0.04,
    auraColor: 0x7c8c4e,
  },
  uncertain: {
    blendshapes: {
      browInnerUp: 0.22,
      eyeSquintLeft: 0.12,
      eyeSquintRight: 0.12,
      mouthPressLeft: 0.14,
      mouthPressRight: 0.14,
    },
    headTiltX: 0.02,
    headTiltY: 0.04,
    headTiltZ: 0.04,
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
  shirtRgb: [52, 98, 148],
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
  shirtRgb: [72, 118, 96],
  jawWidthScale: 0.92,
  chinWidthScale: 0.88,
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
 * Lifts backlit indoor webcam skin reads gently so Three.js PBR shading retains
 * warm Pixar luminosity instead of turning dim/grey while keeping true skin tone.
 */
function resolveWarmPixarSkinRgb(skinRgb: RgbColor): RgbColor {
  const luma = 0.299 * skinRgb[0] + 0.587 * skinRgb[1] + 0.114 * skinRgb[2];
  const lift = luma < 150 ? Math.min(1.42, 158 / Math.max(55, luma)) : 1.04;
  return [
    clampChannel(skinRgb[0] * lift + 8),
    clampChannel(skinRgb[1] * lift + 4),
    clampChannel(skinRgb[2] * lift),
  ];
}

function resolveStylizedShirtColor(shirtRgb?: RgbColor, gender: AvatarGender = "male"): THREE.Color {
  const fallback: RgbColor = gender === "female" ? [64, 114, 92] : [50, 102, 158];
  if (!shirtRgb) {
    return new THREE.Color(fallback[0] / 255, fallback[1] / 255, fallback[2] / 255);
  }
  const luma = 0.299 * shirtRgb[0] + 0.587 * shirtRgb[1] + 0.114 * shirtRgb[2];
  if (luma < 40 || luma > 228) {
    return new THREE.Color(fallback[0] / 255, fallback[1] / 255, fallback[2] / 255);
  }
  return new THREE.Color(
    Math.max(28, shirtRgb[0]) / 255,
    Math.max(32, shirtRgb[1]) / 255,
    Math.max(38, shirtRgb[2]) / 255
  );
}

/**
 * Paints a 1024x512 stylized Pixar skin map aligned with SphereGeometry(..., -Math.PI/2)
 * where u=0.5, v=0.5 is dead-front center. Includes warm cheek & nose blush plus clean
 * feathered stubble/trimmed beard (eliminating chunky facial hair primitives).
 */
function createPixarHeadTexture(
  skinRgb: RgbColor,
  hairRgb: RgbColor,
  lipRgb: RgbColor,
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

  // Subtle forehead -> chin warm subsurface gradient
  const faceGrad = ctx.createLinearGradient(0, H * 0.18, 0, H * 0.92);
  faceGrad.addColorStop(0, rgbCss(warmSkin, 1.05));
  faceGrad.addColorStop(0.5, rgbCss(warmSkin));
  faceGrad.addColorStop(1, rgbCss(warmSkin, 0.91));
  ctx.fillStyle = faceGrad;
  ctx.fillRect(0, 0, W, H);

  // Soft rosy Pixar cheek apples at (x ~ ±0.052 -> u = 0.5 ± 0.088, cy = 0.56 * H)
  for (const side of [-1, 1]) {
    const cx = W * (0.5 + side * 0.09);
    const cy = H * 0.565;
    const blush = ctx.createRadialGradient(cx, cy, 4, cx, cy, W * 0.068);
    blush.addColorStop(0, "rgba(232, 108, 96, 0.28)");
    blush.addColorStop(0.55, "rgba(232, 108, 96, 0.12)");
    blush.addColorStop(1, "rgba(232, 108, 96, 0)");
    ctx.fillStyle = blush;
    ctx.beginPath();
    ctx.arc(cx, cy, W * 0.068, 0, Math.PI * 2);
    ctx.fill();
  }

  // Warm nose tip & bridge glow (center u = 0.5, cy = 0.54 * H)
  const noseBlush = ctx.createRadialGradient(W * 0.5, H * 0.535, 3, W * 0.5, H * 0.535, W * 0.045);
  noseBlush.addColorStop(0, "rgba(230, 114, 98, 0.22)");
  noseBlush.addColorStop(1, "rgba(230, 114, 98, 0)");
  ctx.fillStyle = noseBlush;
  ctx.beginPath();
  ctx.arc(W * 0.5, H * 0.535, W * 0.045, 0, Math.PI * 2);
  ctx.fill();

  // Soft eyebrow & socket ambient warmth (no harsh dark circles)
  for (const side of [-1, 1]) {
    const ex = W * (0.5 + side * 0.062);
    const ey = H * 0.455;
    const sock = ctx.createRadialGradient(ex, ey, 6, ex, ey, W * 0.046);
    sock.addColorStop(0, rgbCss(warmSkin, 0.89, 0.36));
    sock.addColorStop(1, rgbCss(warmSkin, 0.89, 0));
    ctx.fillStyle = sock;
    ctx.beginPath();
    ctx.arc(ex, ey, W * 0.046, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle lip halo so animated 3D lips blend seamlessly
  const lipHalo = ctx.createRadialGradient(W * 0.5, H * 0.635, 4, W * 0.5, H * 0.635, W * 0.042);
  lipHalo.addColorStop(0, rgbCss(lipRgb, 0.95, 0.22));
  lipHalo.addColorStop(1, rgbCss(lipRgb, 0.95, 0));
  ctx.fillStyle = lipHalo;
  ctx.beginPath();
  ctx.arc(W * 0.5, H * 0.635, W * 0.042, 0, Math.PI * 2);
  ctx.fill();

  // Feathered Snapchat/Pixar Facial Hair painted directly into skin texture (clean fade, zero blobs!)
  if (showBeard || hasMustache) {
    const strength = beardDensity === "full" ? 0.58 : beardDensity === "trimmed" ? 0.44 : 0.26;
    ctx.save();
    if (showBeard) {
      ctx.filter = "blur(10px)";
      ctx.fillStyle = rgbCss(hairRgb, 0.85, strength);
      ctx.beginPath();
      ctx.moveTo(W * 0.33, H * 0.55);
      ctx.quadraticCurveTo(W * 0.4, H * 0.67, W * 0.5, H * 0.685);
      ctx.quadraticCurveTo(W * 0.6, H * 0.67, W * 0.67, H * 0.55);
      ctx.lineTo(W * 0.69, H * 0.78);
      ctx.quadraticCurveTo(W * 0.5, H * 0.9, W * 0.31, H * 0.78);
      ctx.closePath();
      ctx.fill();

      // Punch clean skin around mouth & upper cheeks inside beard
      ctx.filter = "blur(7px)";
      ctx.fillStyle = rgbCss(warmSkin, 1.0, 0.95);
      ctx.beginPath();
      ctx.ellipse(W * 0.5, H * 0.64, W * 0.055, H * 0.045, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    if (showBeard || hasMustache) {
      ctx.filter = "blur(4px)";
      ctx.fillStyle = rgbCss(hairRgb, 0.82, Math.min(0.65, strength + 0.14));
      ctx.beginPath();
      ctx.moveTo(W * 0.445, H * 0.598);
      ctx.quadraticCurveTo(W * 0.478, H * 0.578, W * 0.5, H * 0.585);
      ctx.quadraticCurveTo(W * 0.522, H * 0.578, W * 0.555, H * 0.598);
      ctx.quadraticCurveTo(W * 0.52, H * 0.596, W * 0.5, H * 0.602);
      ctx.quadraticCurveTo(W * 0.48, H * 0.596, W * 0.445, H * 0.598);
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
 * Generates an entire bright Pixar eyeball texture mapped cleanly onto SphereGeometry(..., -Math.PI/2)
 * so u=0.5, v=0.5 faces dead-front (+Z) with ZERO buried iris planes or z-fighting.
 */
function createPixarEyeTexture(eyeRgb: RgbColor): THREE.CanvasTexture {
  const W = 1024;
  const H = 512;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;

  // Clean off-white sclera
  ctx.fillStyle = "#faf8f4";
  ctx.fillRect(0, 0, W, H);

  const cx = W * 0.5;
  const cy = H * 0.5;
  // Horizontal equirectangular stretch factor (~2x) keeps iris circular on the sphere!
  const irisRy = H * 0.185;
  const irisRx = irisRy * 2.0;

  const baseR = Math.max(78, eyeRgb[0] * 1.4);
  const baseG = Math.max(54, eyeRgb[1] * 1.32);
  const baseB = Math.max(36, eyeRgb[2] * 1.25);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(2.0, 1.0); // compensate for 2:1 equirectangular aspect

  // Outer limbal dark ring
  ctx.fillStyle = "#161314";
  ctx.beginPath();
  ctx.arc(0, 0, irisRy, 0, Math.PI * 2);
  ctx.fill();

  // Warm radial iris
  const irisGrad = ctx.createRadialGradient(0, 0, irisRy * 0.15, 0, 0, irisRy * 0.92);
  irisGrad.addColorStop(0, rgbCss([baseR * 1.42, baseG * 1.35, baseB * 1.2]));
  irisGrad.addColorStop(0.58, rgbCss([baseR, baseG, baseB]));
  irisGrad.addColorStop(1, rgbCss([baseR * 0.45, baseG * 0.45, baseB * 0.48]));
  ctx.fillStyle = irisGrad;
  ctx.beginPath();
  ctx.arc(0, 0, irisRy * 0.92, 0, Math.PI * 2);
  ctx.fill();

  // Subtle iris radial sheen spokes
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    ctx.strokeStyle = i % 2 === 0 ? "rgba(255,240,210,0.18)" : "rgba(20,12,8,0.2)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * irisRy * 0.42, Math.sin(a) * irisRy * 0.42);
    ctx.lineTo(Math.cos(a) * irisRy * 0.88, Math.sin(a) * irisRy * 0.88);
    ctx.stroke();
  }

  // Deep jet-black pupil
  ctx.fillStyle = "#0b0c10";
  ctx.beginPath();
  ctx.arc(0, 0, irisRy * 0.44, 0, Math.PI * 2);
  ctx.fill();

  // Signature Pixar specular catchlights
  ctx.fillStyle = "rgba(255, 255, 255, 0.98)";
  ctx.beginPath();
  ctx.arc(irisRy * 0.25, -irisRy * 0.24, irisRy * 0.16, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "rgba(255, 255, 255, 0.78)";
  ctx.beginPath();
  ctx.arc(-irisRy * 0.19, irisRy * 0.22, irisRy * 0.075, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
  void irisRx;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Sculpts one seamless high-resolution Pixar head + unified rounded nose + recessed
 * eye sockets + cheek apples + natural jaw/chin (no glued-on separate nose ball).
 */
function createPixarHeadGeometry(profile: UserAppearanceProfile, gender: AvatarGender): THREE.BufferGeometry {
  const geom = new THREE.SphereGeometry(0.098, 84, 64, -Math.PI / 2, Math.PI * 2, 0, Math.PI);
  const pos = geom.attributes.position;

  const widthMul = 0.86 + 0.14 * profile.faceWidthScale;
  const heightMul = 1.12 * (0.91 + 0.09 * (profile.faceHeightScale ?? 1));
  const jawMul = (0.78 + 0.22 * profile.jawWidthScale) * (gender === "female" ? 0.9 : 1.0);
  const chinMul = (0.76 + 0.24 * (profile.chinWidthScale ?? 1)) * (gender === "female" ? 0.88 : 1.0);
  const noseW = 0.88 + 0.12 * profile.noseWidthScale;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    x *= widthMul;
    y *= heightMul;
    z *= 0.96;

    if (y < 0.015) {
      const lowT = Math.min(1, (-y + 0.015) / 0.115);
      x *= THREE.MathUtils.lerp(1.0, 0.85 * jawMul, Math.pow(lowT, 1.28));
      if (y < -0.045) {
        const chinT = Math.min(1, (-y - 0.045) / 0.068);
        x *= THREE.MathUtils.lerp(1.0, 0.74 * chinMul, chinT);
        if (z > 0.02) {
          z += 0.006 * (1 - Math.abs(x) / 0.05) * chinT;
        }
      }
    } else {
      const topT = Math.min(1, y / 0.11);
      x *= 1 + 0.035 * Math.sin(topT * Math.PI);
    }

    if (z > 0.03) {
      // Soft eye socket depressions
      const sL = Math.hypot((x + 0.0355) / 0.024, (y - 0.016) / 0.018);
      const sR = Math.hypot((x - 0.0355) / 0.024, (y - 0.016) / 0.018);
      const socketMask = Math.exp(-sL * sL * 1.65) + Math.exp(-sR * sR * 1.65);
      z -= 0.0125 * Math.min(1.05, socketMask);

      // Gentle brow ridge above eyes
      const brow = Math.exp(-Math.pow((y - 0.043) / 0.013, 2) - Math.pow(x / 0.058, 2));
      z += 0.004 * brow;

      // Sculpted seamless Pixar nose bridge & rounded tip directly on head mesh
      const bridge = Math.exp(-Math.pow(x / (0.0095 * noseW), 2) - Math.pow((y - 0.004) / 0.018, 2));
      const tip = Math.exp(-Math.pow(x / (0.013 * noseW), 2) - Math.pow((y + 0.011) / 0.0105, 2));
      const alaL = Math.exp(-Math.pow((x + 0.011 * noseW) / 0.006, 2) - Math.pow((y + 0.013) / 0.006, 2));
      const alaR = Math.exp(-Math.pow((x - 0.011 * noseW) / 0.006, 2) - Math.pow((y + 0.013) / 0.006, 2));
      z += 0.009 * bridge + 0.0185 * tip + 0.007 * (alaL + alaR);
      y -= 0.002 * tip;

      // Friendly Pixar cheek apples
      const cheekL = Math.exp(-Math.pow((x + 0.053) / 0.025, 2) - Math.pow((y + 0.015) / 0.02, 2));
      const cheekR = Math.exp(-Math.pow((x - 0.053) / 0.025, 2) - Math.pow((y + 0.015) / 0.02, 2));
      z += 0.0065 * (cheekL + cheekR);

      // Soft flat mouth bed so animated lips & teeth nest cleanly flush
      const mouthBed = Math.exp(-Math.pow(x / 0.036, 2) - Math.pow((y + 0.044) / 0.02, 2));
      z -= 0.005 * mouthBed;
    }

    pos.setXYZ(i, x, y, z);
  }

  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds voluminous stylized Pixar 3D hair anchored STRICTLY above the forehead
 * hairline (`y >= 0.058`) so it never drops onto temples or eyes like a mask.
 */
function buildPixarHairGroup(
  style: AvatarHairStyle,
  hairMat: THREE.MeshPhysicalMaterial,
  hairDarkMat: THREE.MeshPhysicalMaterial,
  widthMul: number,
  gender: AvatarGender
): THREE.Group {
  const hairGroup = new THREE.Group();

  // Upper/back cranial cap clamped strictly clear of the forehead & eye area
  const capGeom = new THREE.SphereGeometry(0.101, 48, 34, -Math.PI / 2, Math.PI * 2, 0, Math.PI * 0.56);
  const capPos = capGeom.attributes.position;
  for (let i = 0; i < capPos.count; i++) {
    let x = capPos.getX(i) * widthMul * 1.035;
    let y = capPos.getY(i) * 1.12;
    let z = capPos.getZ(i) * 1.01;

    if (z >= 0) {
      // Front half: lift edge smoothly upward across forehead hairline (center at +0.064, temples at +0.046)
      const templeT = Math.min(1, Math.abs(x) / 0.09);
      const minFrontY = THREE.MathUtils.lerp(0.064, 0.042, templeT * templeT);
      if (y < minFrontY) {
        y = minFrontY;
      }
      z += 0.003;
    } else {
      // Back of head: pull gracefully down to nape of neck
      const backDepth = Math.min(1, -z / 0.095);
      y -= backDepth * 0.055;
    }
    capPos.setXYZ(i, x, y, z);
  }
  capGeom.computeVertexNormals();
  hairGroup.add(new THREE.Mesh(capGeom, hairMat));

  // Tapered thin sideburns strictly in front of ear tops (never covering cheeks/eyes)
  for (const side of [-1, 1]) {
    const sideBurn = new THREE.Mesh(new THREE.CapsuleGeometry(0.0075, 0.036, 8, 14), hairDarkMat);
    sideBurn.position.set(side * 0.093 * widthMul, 0.028, 0.008);
    sideBurn.rotation.z = side * 0.08;
    sideBurn.rotation.x = -0.1;
    hairGroup.add(sideBurn);
  }

  const addWaveLock = (pts: THREE.Vector3[], radius: number, mat: THREE.Material) => {
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.TubeGeometry(curve, 20, radius, 12, false);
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
      const k = 0.28 + 0.78 * Math.pow(env, 0.55);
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
      [0, 0.118, 0.032, 0.027],
      [-0.042, 0.11, 0.036, 0.024],
      [0.042, 0.11, 0.036, 0.024],
      [-0.024, 0.095, 0.066, 0.023],
      [0.024, 0.095, 0.066, 0.023],
      [-0.066, 0.088, 0.024, 0.022],
      [0.066, 0.088, 0.024, 0.022],
      [0, 0.092, 0.072, 0.023],
      [-0.052, 0.098, -0.025, 0.026],
      [0.052, 0.098, -0.025, 0.026],
      [0, 0.116, -0.025, 0.028],
    ];
    curlCoords.forEach(([x, y, z, r], idx) => {
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(r, 18, 14),
        idx % 2 === 0 ? hairMat : hairDarkMat
      );
      m.position.set(x * widthMul, y, z);
      m.scale.set(1.12, 0.92, 1.05);
      hairGroup.add(m);
    });
  } else if (style === "side-part") {
    addWaveLock(
      [
        new THREE.Vector3(-0.07 * widthMul, 0.064, 0.048),
        new THREE.Vector3(-0.02 * widthMul, 0.108, 0.068),
        new THREE.Vector3(0.05 * widthMul, 0.104, 0.054),
        new THREE.Vector3(0.09 * widthMul, 0.06, 0.015),
      ],
      0.026,
      hairMat
    );
    addWaveLock(
      [
        new THREE.Vector3(-0.055 * widthMul, 0.088, 0.046),
        new THREE.Vector3(0.005 * widthMul, 0.118, 0.044),
        new THREE.Vector3(0.074 * widthMul, 0.086, 0.016),
      ],
      0.025,
      hairDarkMat
    );
  } else if (style === "layered-long" || style === "bob" || gender === "female") {
    const lengthDrop = style === "bob" ? -0.105 : -0.205;
    for (const side of [-1, 1]) {
      addWaveLock(
        [
          new THREE.Vector3(side * 0.006, 0.108, 0.056),
          new THREE.Vector3(side * 0.068 * widthMul, 0.082, 0.06),
          new THREE.Vector3(side * 0.102 * widthMul, 0.018, 0.032),
          new THREE.Vector3(side * 0.108 * widthMul, lengthDrop * 0.65, 0.016),
        ],
        0.026,
        hairMat
      );
      addWaveLock(
        [
          new THREE.Vector3(side * 0.04 * widthMul, 0.112, 0.01),
          new THREE.Vector3(side * 0.104 * widthMul, 0.048, -0.015),
          new THREE.Vector3(side * 0.112 * widthMul, lengthDrop, -0.02),
        ],
        0.03,
        hairDarkMat
      );
    }
    const backHair = new THREE.Mesh(
      new THREE.CylinderGeometry(
        0.106 * widthMul,
        style === "bob" ? 0.112 * widthMul : 0.13 * widthMul,
        style === "bob" ? 0.18 : 0.27,
        28,
        1,
        false,
        Math.PI * 0.55,
        Math.PI * 0.9
      ),
      hairDarkMat
    );
    backHair.position.set(0, style === "bob" ? -0.03 : -0.075, -0.028);
    hairGroup.add(backHair);
  } else {
    // Classic swept-up Pixar boy hair matching the Proposed System & Methodology slides
    const locks: Array<[THREE.Vector3[], number, THREE.Material]> = [
      [
        [
          new THREE.Vector3(-0.076 * widthMul, 0.062, 0.046),
          new THREE.Vector3(-0.036 * widthMul, 0.108, 0.072),
          new THREE.Vector3(0.026 * widthMul, 0.114, 0.064),
          new THREE.Vector3(0.078 * widthMul, 0.08, 0.028),
        ],
        0.025,
        hairMat,
      ],
      [
        [
          new THREE.Vector3(-0.058 * widthMul, 0.082, 0.052),
          new THREE.Vector3(-0.006 * widthMul, 0.12, 0.056),
          new THREE.Vector3(0.056 * widthMul, 0.104, 0.032),
        ],
        0.026,
        hairMat,
      ],
      [
        [
          new THREE.Vector3(-0.018 * widthMul, 0.086, 0.074),
          new THREE.Vector3(0.032 * widthMul, 0.104, 0.07),
          new THREE.Vector3(0.078 * widthMul, 0.064, 0.042),
        ],
        0.021,
        hairDarkMat,
      ],
      [
        [
          new THREE.Vector3(-0.086 * widthMul, 0.054, 0.032),
          new THREE.Vector3(-0.07 * widthMul, 0.1, 0.015),
          new THREE.Vector3(-0.01 * widthMul, 0.122, 0.005),
          new THREE.Vector3(0.066 * widthMul, 0.095, -0.012),
        ],
        0.025,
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
  const eyeX = 0.0355 * Math.max(0.92, Math.min(1.08, eyeSpacingScale));
  const eyeY = 0.016;
  const eyeZ = 0.106;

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
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.023, 0.0022, 12, 32), frameMat);
    rim.scale.set(1.12, 0.94, 1);
    rim.position.set(side * eyeX, eyeY, eyeZ);
    group.add(rim);

    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.022, 28), lensMat);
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

/**
 * Constructs a luminous, expressive Pixar / Snapchat-style 3D character rig matching
 * the Proposed System and Proposed Methodology slides while adapting skin, hair, eye
 * color, proportions, optional feathered beard, glasses, and hoodie to the user's scan.
 */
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
    initProfile.lipRgb,
    initHasBeard,
    initBeardDensity,
    Boolean(initProfile.hasMustache)
  );
  const skinMat = new THREE.MeshPhysicalMaterial({
    map: headTex,
    roughness: 0.52,
    metalness: 0.0,
    emissive: new THREE.Color(rgbCss(warmSkin, 0.2)),
    emissiveIntensity: 0.22,
    sheen: 0.24,
    sheenRoughness: 0.72,
    sheenColor: new THREE.Color(0xffdfd0),
  });
  const limbSkinMat = new THREE.MeshPhysicalMaterial({
    color: rgbCss(warmSkin, 0.96),
    roughness: 0.54,
    metalness: 0.0,
    emissive: new THREE.Color(rgbCss(warmSkin, 0.18)),
    emissiveIntensity: 0.2,
  });
  const lidSkinMat = new THREE.MeshPhysicalMaterial({
    color: rgbCss(warmSkin, 0.94),
    roughness: 0.54,
    metalness: 0.0,
    emissive: new THREE.Color(rgbCss(warmSkin, 0.22)),
    emissiveIntensity: 0.24,
  });
  const blendedLipColor: RgbColor = [
    Math.round(warmSkin[0] * 0.42 + initProfile.lipRgb[0] * 0.58),
    Math.round(warmSkin[1] * 0.42 + initProfile.lipRgb[1] * 0.58),
    Math.round(warmSkin[2] * 0.42 + initProfile.lipRgb[2] * 0.58),
  ];
  const lipMat = new THREE.MeshStandardMaterial({
    color: rgbCss(blendedLipColor),
    roughness: 0.42,
    metalness: 0.0,
    emissive: new THREE.Color(rgbCss(blendedLipColor, 0.18)),
    emissiveIntensity: 0.18,
  });
  const hairMat = new THREE.MeshPhysicalMaterial({
    color: rgbCss(initProfile.hairRgb),
    roughness: 0.44,
    metalness: 0.04,
    clearcoat: 0.15,
    clearcoatRoughness: 0.55,
  });
  const hairDarkMat = new THREE.MeshPhysicalMaterial({
    color: rgbCss(initProfile.hairRgb, 0.8),
    roughness: 0.48,
    metalness: 0.04,
  });

  const shirtColor = resolveStylizedShirtColor(initProfile.shirtRgb, initGender);
  const shirtMat = new THREE.MeshStandardMaterial({
    color: shirtColor,
    roughness: 0.72,
    metalness: 0.02,
  });
  const collarMat = new THREE.MeshStandardMaterial({
    color: shirtColor.clone().multiplyScalar(1.24),
    roughness: 0.76,
    metalness: 0.02,
  });

  // Strong Natural Neck + Hoodie Collar Bust matching Proposed System & Methodology
  const bustGroup = new THREE.Group();
  root.add(bustGroup);

  const neckMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.052, 0.115, 28),
    limbSkinMat
  );
  neckMesh.position.set(0, 1.468, -0.008);
  bustGroup.add(neckMesh);

  const torsoMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.195, 0.22, 40),
    shirtMat
  );
  torsoMesh.scale.set(1.24, 1, 0.65);
  torsoMesh.position.set(0, 1.32, -0.01);
  bustGroup.add(torsoMesh);

  const collarMesh = new THREE.Mesh(
    new THREE.TorusGeometry(0.062, 0.017, 14, 36),
    collarMat
  );
  collarMesh.rotation.x = Math.PI / 2 - 0.16;
  collarMesh.scale.set(1.18, 0.88, 1);
  collarMesh.position.set(0, 1.425, -0.004);
  bustGroup.add(collarMesh);

  const stringMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.55 });
  for (const side of [-1, 1]) {
    const stringMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0034, 0.0034, 0.082, 8),
      stringMat
    );
    stringMesh.position.set(side * 0.028, 1.365, 0.066);
    stringMesh.rotation.z = side * -0.08;
    stringMesh.rotation.x = -0.18;
    bustGroup.add(stringMesh);
  }

  // Head Pivot
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.6, 0);
  root.add(headPivot);

  let widthMul = 0.86 + 0.14 * initProfile.faceWidthScale;
  const headMesh = new THREE.Mesh(createPixarHeadGeometry(initProfile, initGender), skinMat);
  headPivot.add(headMesh);

  // Sculpted Ears
  const earMeshes: THREE.Group[] = [];
  const earInnerMat = new THREE.MeshStandardMaterial({
    color: rgbCss(warmSkin, 0.76),
    roughness: 0.68,
  });
  for (const side of [-1, 1]) {
    const earHolder = new THREE.Group();
    const earOuter = new THREE.Mesh(new THREE.SphereGeometry(0.021, 18, 14), limbSkinMat);
    earOuter.scale.set(0.46, 1.16, 0.7);
    const earInner = new THREE.Mesh(new THREE.SphereGeometry(0.012, 14, 10), earInnerMat);
    earInner.scale.set(0.35, 1.0, 0.55);
    earInner.position.set(side * 0.002, 0, 0.003);
    earHolder.add(earOuter, earInner);
    earHolder.position.set(side * 0.095 * widthMul, 0.005, -0.006);
    earHolder.rotation.y = side * 0.25;
    headPivot.add(earHolder);
    earMeshes.push(earHolder);
  }

  // Bright Pixar Eyes (single unified textured sphere -> ZERO buried iris!)
  let eyeTex = createPixarEyeTexture(initProfile.eyeRgb);
  const eyeballMat = new THREE.MeshPhysicalMaterial({
    map: eyeTex,
    roughness: 0.1,
    metalness: 0.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    emissive: new THREE.Color(0x22201d),
    emissiveIntensity: 0.16,
  });
  const lashMat = new THREE.MeshStandardMaterial({
    color: 0x181416,
    roughness: 0.45,
  });

  interface EyeRig {
    holder: THREE.Group;
    eyeball: THREE.Mesh;
    upperLid: THREE.Group;
    side: -1 | 1;
  }

  const eyeRigs: EyeRig[] = [];
  for (const side of [-1, 1] as const) {
    const holder = new THREE.Group();
    const eyeX = side * 0.0355 * Math.max(0.92, Math.min(1.08, initProfile.eyeSpacingScale ?? 1));
    const eyeY = 0.016;
    const eyeZ = 0.075;
    holder.position.set(eyeX, eyeY, eyeZ);

    const eyeball = new THREE.Mesh(
      new THREE.SphereGeometry(0.0215, 36, 28, -Math.PI / 2, Math.PI * 2, 0, Math.PI),
      eyeballMat
    );
    holder.add(eyeball);

    // Clean smooth upper eyelid only (no protruding bottom-eyelid eye-bags!)
    const upperLid = new THREE.Group();
    const lidTheta = Math.PI * 0.42;
    const upperShell = new THREE.Mesh(
      new THREE.SphereGeometry(0.0226, 28, 16, 0, Math.PI * 2, 0, lidTheta),
      lidSkinMat
    );
    const upperLash = new THREE.Mesh(
      new THREE.TorusGeometry(0.0225 * Math.sin(lidTheta), 0.0017, 8, 28, Math.PI * 0.96),
      lashMat
    );
    upperLash.rotation.x = Math.PI / 2;
    upperLash.position.y = 0.0226 * Math.cos(lidTheta);
    upperLid.add(upperShell, upperLash);
    upperLid.rotation.x = -0.5;
    holder.add(upperLid);

    headPivot.add(holder);
    eyeRigs.push({ holder, eyeball, upperLid, side });
  }

  // Expressive Articulated 3D Eyebrows
  interface BrowRig {
    mesh: THREE.Mesh;
    side: -1 | 1;
    update: (innerLift: number, midLift: number, outerLift: number, furrow: number) => void;
  }

  const browRigs: BrowRig[] = [];
  for (const side of [-1, 1] as const) {
    const browGeom = new THREE.BoxGeometry(0.036, 0.0066, 0.0068, 12, 2, 2);
    const baseBrowPos = new Float32Array(browGeom.attributes.position.array as Float32Array);
    for (let i = 0; i < browGeom.attributes.position.count; i++) {
      const bx = baseBrowPos[i * 3];
      const by = baseBrowPos[i * 3 + 1];
      const t = Math.abs(bx) / 0.018;
      const taper = Math.sqrt(Math.max(0.22, 1 - t * t * 0.82));
      baseBrowPos[i * 3 + 1] = by * taper;
      baseBrowPos[i * 3 + 2] *= taper;
    }
    browGeom.attributes.position.array.set(baseBrowPos);
    browGeom.computeVertexNormals();

    const browMesh = new THREE.Mesh(browGeom, hairDarkMat);
    browMesh.position.set(side * 0.0355, 0.044, 0.097);
    headPivot.add(browMesh);

    const update = (innerLift: number, midLift: number, outerLift: number, furrow: number) => {
      const posAttr = browGeom.attributes.position;
      const arr = posAttr.array as Float32Array;
      for (let i = 0; i < posAttr.count; i++) {
        const bx = baseBrowPos[i * 3];
        const by = baseBrowPos[i * 3 + 1];
        const bz = baseBrowPos[i * 3 + 2];

        const signedU = side < 0 ? 0.5 - bx / 0.036 : 0.5 + bx / 0.036;
        const u = Math.max(0, Math.min(1, signedU));

        const arch = Math.sin(u * Math.PI) * (0.0036 + midLift * 0.0075);
        const tiltY = THREE.MathUtils.lerp(innerLift * 0.011, outerLift * 0.0105, u);
        const curveZ = -Math.pow(u, 1.5) * 0.0075;

        arr[i * 3] = bx - side * furrow * (1 - u) * 0.0045;
        arr[i * 3 + 1] = by + arch + tiltY;
        arr[i * 3 + 2] = bz + curveZ;
      }
      posAttr.needsUpdate = true;
      browGeom.computeVertexNormals();
    };

    update(0, 0.1, 0, 0);
    browRigs.push({ mesh: browMesh, side, update });
  }

  // Expressive Mouth Assembly (flush against mouth bed with bright teeth & smooth lips)
  const mouthGroup = new THREE.Group();
  mouthGroup.position.set(0, -0.045, 0.086);
  headPivot.add(mouthGroup);

  const cavityMat = new THREE.MeshBasicMaterial({ color: 0x3b0d14 });
  const mouthCavity = new THREE.Mesh(new THREE.CircleGeometry(0.022, 28), cavityMat);
  mouthCavity.position.set(0, -0.002, -0.0035);
  mouthCavity.visible = false;
  mouthGroup.add(mouthCavity);

  const teethMat = new THREE.MeshBasicMaterial({ color: 0xfbf9f4 });
  const upperTeeth = new THREE.Mesh(new THREE.BoxGeometry(0.027, 0.0072, 0.004), teethMat);
  upperTeeth.position.set(0, 0.0024, -0.0018);
  upperTeeth.visible = false;
  mouthGroup.add(upperTeeth);

  const lowerTeeth = new THREE.Mesh(new THREE.BoxGeometry(0.023, 0.0056, 0.004), teethMat);
  lowerTeeth.position.set(0, -0.0075, -0.0022);
  lowerTeeth.visible = false;
  mouthGroup.add(lowerTeeth);

  const tongueMat = new THREE.MeshBasicMaterial({ color: 0xd96672 });
  const tongueMesh = new THREE.Mesh(new THREE.SphereGeometry(0.011, 16, 12), tongueMat);
  tongueMesh.scale.set(1.05, 0.45, 0.7);
  tongueMesh.position.set(0, -0.0095, -0.0016);
  tongueMesh.visible = false;
  mouthGroup.add(tongueMesh);

  const upperLipGeom = new THREE.CylinderGeometry(0.0028, 0.0028, 0.042, 24, 18);
  upperLipGeom.rotateZ(Math.PI / 2);
  const upperLipBase = new Float32Array(upperLipGeom.attributes.position.array as Float32Array);
  mouthGroup.add(new THREE.Mesh(upperLipGeom, lipMat));

  const lowerLipGeom = new THREE.CylinderGeometry(0.0032, 0.0032, 0.04, 24, 18);
  lowerLipGeom.rotateZ(Math.PI / 2);
  const lowerLipBase = new Float32Array(lowerLipGeom.attributes.position.array as Float32Array);
  mouthGroup.add(new THREE.Mesh(lowerLipGeom, lipMat));

  // Hair + Glasses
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
      profile.lipRgb,
      hasBeard,
      beardDensity,
      Boolean(profile.hasMustache)
    );
    skinMat.map = newHeadTex;
    skinMat.emissive.set(rgbCss(nextWarm, 0.2));
    skinMat.needsUpdate = true;
    headTex.dispose();
    headTex = newHeadTex;

    limbSkinMat.color.set(rgbCss(nextWarm, 0.96));
    limbSkinMat.emissive.set(rgbCss(nextWarm, 0.18));
    lidSkinMat.color.set(rgbCss(nextWarm, 0.94));
    lidSkinMat.emissive.set(rgbCss(nextWarm, 0.22));
    earInnerMat.color.set(rgbCss(nextWarm, 0.76));

    const nextLip: RgbColor = [
      Math.round(nextWarm[0] * 0.42 + profile.lipRgb[0] * 0.58),
      Math.round(nextWarm[1] * 0.42 + profile.lipRgb[1] * 0.58),
      Math.round(nextWarm[2] * 0.42 + profile.lipRgb[2] * 0.58),
    ];
    lipMat.color.set(rgbCss(nextLip));
    lipMat.emissive.set(rgbCss(nextLip, 0.18));

    hairMat.color.set(rgbCss(profile.hairRgb));
    hairDarkMat.color.set(rgbCss(profile.hairRgb, 0.8));

    const nextShirt = resolveStylizedShirtColor(profile.shirtRgb, gender);
    shirtMat.color.copy(nextShirt);
    collarMat.color.copy(nextShirt).multiplyScalar(1.24);

    const newEye = createPixarEyeTexture(profile.eyeRgb);
    eyeballMat.map = newEye;
    eyeballMat.needsUpdate = true;
    eyeTex.dispose();
    eyeTex = newEye;

    const nextWidthMul = 0.86 + 0.14 * profile.faceWidthScale;
    widthMul = nextWidthMul;
    const oldHeadGeom = headMesh.geometry;
    headMesh.geometry = createPixarHeadGeometry(profile, gender);
    oldHeadGeom.dispose();

    earMeshes.forEach((e, idx) => {
      const s = idx === 0 ? -1 : 1;
      e.position.x = s * 0.095 * nextWidthMul;
    });

    eyeRigs.forEach((er) => {
      er.holder.position.x =
        er.side * 0.0355 * Math.max(0.92, Math.min(1.08, profile.eyeSpacingScale ?? 1));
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

    const smileL = w.mouthSmileLeft || 0;
    const smileR = w.mouthSmileRight || 0;
    const smile = (smileL + smileR) * 0.5;
    const frown = ((w.mouthFrownLeft || 0) + (w.mouthFrownRight || 0)) * 0.5;
    const jawOpen = Math.max(w.jawOpen || 0, w.mouthOpen || 0);
    const funnel = w.mouthFunnel || 0;
    const stretch = ((w.mouthStretchLeft || 0) + (w.mouthStretchRight || 0)) * 0.5;
    const press = ((w.mouthPressLeft || 0) + (w.mouthPressRight || 0)) * 0.5;
    const upperUpL = w.mouthUpperUpLeft || 0;
    const upperUpR = w.mouthUpperUpRight || 0;
    const upperUp = (upperUpL + upperUpR) * 0.5;

    for (const er of eyeRigs) {
      const isL = er.side < 0;
      const blink = isL ? blinkL : blinkR;
      const squint = isL ? squintL : squintR;
      const wide = isL ? wideL : wideR;
      const browDn = isL ? browDownL : browDownR;
      const lookDn = isL ? lookDownL : lookDownR;

      // Bright wide open at rest (-0.50), cleanly closes on blink (+1.05), glares sharply on Angry
      er.upperLid.rotation.x = -0.5 - wide * 0.28 + squint * 0.24 + browDn * 0.22 + blink * 1.08;
      er.upperLid.rotation.z = er.side * (browDn * 0.28 - browInnerUp * 0.16);
      er.eyeball.rotation.x = lookDn * 0.18;
    }

    browRigs[0].update(
      browInnerUp - browDownL * 0.94,
      browOuterUpL * 0.45 + browInnerUp * 0.28 - browDownL * 0.48,
      browOuterUpL - browDownL * 0.18 - browInnerUp * 0.26,
      browDownL
    );
    browRigs[1].update(
      browInnerUp - browDownR * 0.94,
      browOuterUpR * 0.45 + browInnerUp * 0.28 - browDownR * 0.48,
      browOuterUpR - browDownR * 0.18 - browInnerUp * 0.26,
      browDownR
    );

    const mWScale = (1 + smile * 0.28 + stretch * 0.25 - funnel * 0.34) * initProfile.mouthWidthScale;
    const openAmount = Math.max(0, jawOpen * 0.019 + smile * 0.004);

    const upAttr = upperLipGeom.attributes.position;
    const loAttr = lowerLipGeom.attributes.position;
    const upArr = upAttr.array as Float32Array;
    const loArr = loAttr.array as Float32Array;

    for (let i = 0; i < upAttr.count; i++) {
      const bx = upperLipBase[i * 3];
      const by = upperLipBase[i * 3 + 1];
      const bz = upperLipBase[i * 3 + 2];

      const uNorm = Math.max(-1, Math.min(1, bx / 0.021));
      const absU = Math.abs(uNorm);
      const centerBell = 1 - absU * absU;
      const taper = Math.max(0.25, 1 - Math.pow(absU, 2.2) * 0.72);
      const cornerFactor = Math.pow(absU, 1.45);

      const xCurved = bx * mWScale;
      const wrapZ = -absU * absU * 0.0075;
      const cornerY = smile * 0.009 * cornerFactor - frown * 0.0075 * cornerFactor;

      const cupidY = Math.cos(uNorm * Math.PI * 1.4) * 0.0012 * centerBell;
      const sneerSideLift = uNorm < 0 ? upperUpL * 0.0048 : upperUpR * 0.0048;
      const upperOffset =
        cupidY +
        cornerY +
        openAmount * 0.26 * centerBell +
        sneerSideLift * (1 - absU * 0.4) -
        press * 0.0014;

      upArr[i * 3] = xCurved;
      upArr[i * 3 + 1] = by * taper + upperOffset + 0.0018;
      upArr[i * 3 + 2] = bz * taper + wrapZ + funnel * 0.003 * centerBell;

      const lx = lowerLipBase[i * 3] * (mWScale * 0.96);
      const ly = lowerLipBase[i * 3 + 1];
      const lz = lowerLipBase[i * 3 + 2];
      const lowerDrop =
        -openAmount * (0.94 * centerBell + 0.26) - frown * 0.0028 * centerBell + smile * 0.002 * cornerFactor;

      loArr[i * 3] = lx;
      loArr[i * 3 + 1] = ly * taper + cornerY * 0.72 + lowerDrop - 0.0018;
      loArr[i * 3 + 2] = lz * taper + wrapZ + funnel * 0.003 * centerBell;
    }

    upAttr.needsUpdate = true;
    loAttr.needsUpdate = true;
    upperLipGeom.computeVertexNormals();
    lowerLipGeom.computeVertexNormals();

    const showInterior = jawOpen > 0.08 || smile > 0.28 || stretch > 0.22 || upperUp > 0.22;
    mouthCavity.visible = showInterior;
    if (showInterior) {
      mouthCavity.scale.set(
        Math.max(0.45, mWScale * 0.88),
        Math.max(0.18, 0.22 + jawOpen * 0.68 + smile * 0.16),
        1
      );
      mouthCavity.position.y = -openAmount * 0.36;
    }
    upperTeeth.visible = jawOpen > 0.09 || smile > 0.25 || upperUp > 0.22;
    upperTeeth.scale.x = Math.max(0.68, mWScale * 0.96);
    upperTeeth.position.y = 0.0026 - openAmount * 0.08;

    lowerTeeth.visible = jawOpen > 0.32 || stretch > 0.42;
    lowerTeeth.position.y = -openAmount * 0.76 + 0.003;

    tongueMesh.visible = jawOpen > 0.28 || funnel > 0.3;
    tongueMesh.position.y = -openAmount * 0.56 - 0.002;
  };

  const dispose = () => {
    headTex.dispose();
    eyeTex.dispose();
    skinMat.dispose();
    limbSkinMat.dispose();
    lidSkinMat.dispose();
    lipMat.dispose();
    hairMat.dispose();
    hairDarkMat.dispose();
    shirtMat.dispose();
    collarMat.dispose();
    stringMat.dispose();
    eyeballMat.dispose();
    lashMat.dispose();
    earInnerMat.dispose();
    cavityMat.dispose();
    teethMat.dispose();
    tongueMat.dispose();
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
    camera.position.set(0, 1.605, 0.72);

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
    controls.target.set(0, 1.56, 0.02);
    controls.minDistance = 0.48;
    controls.maxDistance = 1.45;
    controls.minPolarAngle = Math.PI / 3.1;
    controls.maxPolarAngle = (2 * Math.PI) / 3.1;
    controls.minAzimuthAngle = -Math.PI / 3;
    controls.maxAzimuthAngle = Math.PI / 3;
    controls.update();

    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x736258, 1.35);
    const keyLight = new THREE.DirectionalLight(0xfff5ec, 1.35);
    keyLight.position.set(1.2, 2.2, 2.1);
    const rimLight = new THREE.DirectionalLight(0xa3c07a, 0.85);
    rimLight.position.set(-1.6, 1.9, -1.4);
    const fillLight = new THREE.DirectionalLight(0xf6efe9, 1.1);
    fillLight.position.set(-1.2, 1.3, 1.8);
    scene.add(hemiLight, keyLight, rimLight, fillLight);

    const arRingMat = new THREE.MeshBasicMaterial({
      color: 0x829a55,
      transparent: true,
      opacity: 0.34,
    });
    const arRingGeom = new THREE.TorusGeometry(0.24, 0.0032, 16, 96);
    const arRing = new THREE.Mesh(arRingGeom, arRingMat);
    arRing.rotation.x = Math.PI / 2;
    arRing.position.set(0, 1.24, 0);
    scene.add(arRing);

    const morphMeshes: THREE.Mesh[] = [];
    let headBone: THREE.Object3D | null = null;
    let neckBone: THREE.Object3D | null = null;
    let baseHeadRot = new THREE.Euler();
    let baseNeckRot = new THREE.Euler();
    let pixarRig: PixarRigController | null = null;
    let disposed = false;

    if (customGlbUrl) {
      const loader = new GLTFLoader();
      loader.load(
        customGlbUrl,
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

      const idlePitch = hasLiveFace ? 0 : Math.sin(elapsed * 1.1) * 0.014;
      const idleYaw = hasLiveFace ? 0 : Math.sin(elapsed * 0.65) * 0.025;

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

      arRing.rotation.z = elapsed * 0.3;
      arRingMat.color.lerp(new THREE.Color(target.auraColor), 0.08);

      const preset = stateRef.current.lightingPreset;
      if (preset === "studio") {
        hemiLight.intensity = 1.4;
        keyLight.intensity = 1.5;
        rimLight.intensity = 0.8;
        fillLight.intensity = 1.15;
      } else if (preset === "rim") {
        hemiLight.intensity = 1.25;
        keyLight.intensity = 1.15;
        rimLight.intensity = 1.7;
        fillLight.intensity = 0.75;
      } else {
        hemiLight.intensity = 1.35;
        keyLight.intensity = 1.35;
        rimLight.intensity = 0.85;
        fillLight.intensity = 1.1;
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
      pixarRig?.dispose();
      pixarRig = null;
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
      try {
        renderer.forceContextLoss();
      } catch {
        // Ignore if context already lost
      }
      renderer.dispose();
    };
  }, [customGlbUrl]);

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

      ctx2d.save();
      ctx2d.scale(dprCompat(canvas), dprCompat(canvas));
      const dpr = dprCompat(canvas);
      const w = canvas.width / dpr;
      const h = canvas.height / dpr;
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

    const dprCompat = (c: HTMLCanvasElement) => {
      const parent = c.parentElement;
      const w = Math.max(260, parent?.clientWidth || 320);
      const h = Math.max(260, parent?.clientHeight || 320);
      const d = Math.min(window.devicePixelRatio || 1, 2);
      if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) {
        c.width = Math.round(w * d);
        c.height = Math.round(h * d);
      }
      return d;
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
