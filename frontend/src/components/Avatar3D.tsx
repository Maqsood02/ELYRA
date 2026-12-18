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
      mouthSmileLeft: 0.14,
      mouthSmileRight: 0.14,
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
      mouthSmileLeft: 0.96,
      mouthSmileRight: 0.96,
      cheekSquintLeft: 0.72,
      cheekSquintRight: 0.72,
      eyeSquintLeft: 0.48,
      eyeSquintRight: 0.48,
      browInnerUp: 0.18,
      browOuterUpLeft: 0.24,
      browOuterUpRight: 0.24,
      jawOpen: 0.26,
      mouthOpen: 0.24,
    },
    headTiltX: -0.04,
    headTiltY: 0.03,
    headTiltZ: 0.03,
    auraColor: 0x9ec46a,
  },
  sad: {
    blendshapes: {
      mouthFrownLeft: 0.9,
      mouthFrownRight: 0.9,
      browInnerUp: 0.88,
      browDownLeft: 0.14,
      browDownRight: 0.14,
      eyeSquintLeft: 0.26,
      eyeSquintRight: 0.26,
      eyeLookDownLeft: 0.35,
      eyeLookDownRight: 0.35,
    },
    headTiltX: 0.09,
    headTiltY: -0.03,
    headTiltZ: -0.04,
    auraColor: 0x648c82,
  },
  angry: {
    blendshapes: {
      browDownLeft: 0.95,
      browDownRight: 0.95,
      eyeSquintLeft: 0.54,
      eyeSquintRight: 0.54,
      noseSneerLeft: 0.55,
      noseSneerRight: 0.55,
      mouthPressLeft: 0.72,
      mouthPressRight: 0.72,
      mouthFrownLeft: 0.72,
      mouthFrownRight: 0.72,
      jawOpen: 0.12,
      mouthUpperUpLeft: 0.28,
      mouthUpperUpRight: 0.28,
    },
    headTiltX: 0.07,
    headTiltY: 0,
    headTiltZ: -0.02,
    auraColor: 0xd97762,
  },
  surprise: {
    blendshapes: {
      browInnerUp: 0.95,
      browOuterUpLeft: 0.92,
      browOuterUpRight: 0.92,
      eyeWideLeft: 0.96,
      eyeWideRight: 0.96,
      jawOpen: 0.78,
      mouthOpen: 0.72,
      mouthFunnel: 0.65,
    },
    headTiltX: -0.07,
    headTiltY: 0,
    headTiltZ: 0,
    auraColor: 0xb4cf78,
  },
  fear: {
    blendshapes: {
      browInnerUp: 0.94,
      browOuterUpLeft: 0.45,
      browOuterUpRight: 0.45,
      eyeWideLeft: 0.92,
      eyeWideRight: 0.92,
      mouthStretchLeft: 0.72,
      mouthStretchRight: 0.72,
      mouthFrownLeft: 0.36,
      mouthFrownRight: 0.36,
      jawOpen: 0.48,
      mouthOpen: 0.42,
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
      mouthUpperUpLeft: 0.74,
      mouthUpperUpRight: 0.45,
      browDownLeft: 0.72,
      browDownRight: 0.72,
      eyeSquintLeft: 0.58,
      eyeSquintRight: 0.58,
      mouthFrownLeft: 0.62,
      mouthFrownRight: 0.62,
      jawOpen: 0.14,
    },
    headTiltX: -0.02,
    headTiltY: 0.05,
    headTiltZ: 0.04,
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
  skinRgb: [188, 134, 102],
  skinHex: "#bc8666",
  hairRgb: [36, 26, 20],
  hairHex: "#241a14",
  eyeRgb: [58, 38, 24],
  eyeHex: "#3a2618",
  lipRgb: [162, 96, 84],
  lipHex: "#a26054",
  shirtRgb: [52, 98, 146],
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
  skinRgb: [204, 152, 122],
  skinHex: "#cc987a",
  lipRgb: [178, 92, 92],
  lipHex: "#b25c5c",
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
 * Resolves a vibrant studio shirt/hoodie color from the user's scanned shirt,
 * preventing murky blacks or clipped whites from flattening the silhouette.
 */
function resolveStylizedShirtColor(shirtRgb?: RgbColor, gender: AvatarGender = "male"): THREE.Color {
  const fallback: RgbColor = gender === "female" ? [64, 114, 92] : [50, 96, 146];
  if (!shirtRgb) {
    return new THREE.Color(fallback[0] / 255, fallback[1] / 255, fallback[2] / 255);
  }
  const luma = 0.299 * shirtRgb[0] + 0.587 * shirtRgb[1] + 0.114 * shirtRgb[2];
  if (luma < 36 || luma > 228) {
    return new THREE.Color(fallback[0] / 255, fallback[1] / 255, fallback[2] / 255);
  }
  return new THREE.Color(
    Math.max(24, shirtRgb[0]) / 255,
    Math.max(28, shirtRgb[1]) / 255,
    Math.max(32, shirtRgb[2]) / 255
  );
}

/**
 * Generates a glossy, expressive Pixar-style iris canvas texture with radial fibers,
 * dark limbal ring, crisp black pupil, and dual specular catchlights.
 */
function createPixarIrisTexture(eyeRgb: RgbColor): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const c = size * 0.5;
  const rOuter = size * 0.48;

  // Lift ultra-dark eye scan values slightly so the warm brown/hazel iris clearly pops against the pupil
  const baseR = Math.max(66, eyeRgb[0] * 1.35);
  const baseG = Math.max(46, eyeRgb[1] * 1.3);
  const baseB = Math.max(32, eyeRgb[2] * 1.25);

  ctx.fillStyle = `rgb(${clampChannel(baseR)}, ${clampChannel(baseG)}, ${clampChannel(baseB)})`;
  ctx.fillRect(0, 0, size, size);

  const irisGrad = ctx.createRadialGradient(c, c, rOuter * 0.18, c, c, rOuter);
  irisGrad.addColorStop(0, rgbCss([baseR * 1.32, baseG * 1.28, baseB * 1.15]));
  irisGrad.addColorStop(0.62, rgbCss([baseR, baseG, baseB]));
  irisGrad.addColorStop(0.88, rgbCss([baseR * 0.42, baseG * 0.42, baseB * 0.45]));
  irisGrad.addColorStop(1, "rgb(18, 16, 18)");
  ctx.fillStyle = irisGrad;
  ctx.beginPath();
  ctx.arc(c, c, rOuter, 0, Math.PI * 2);
  ctx.fill();

  // Subtle iris fibers
  ctx.save();
  ctx.translate(c, c);
  for (let i = 0; i < 42; i++) {
    const ang = (i / 42) * Math.PI * 2;
    ctx.strokeStyle = i % 2 === 0 ? "rgba(255,235,205,0.16)" : "rgba(18,12,10,0.22)";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(ang) * rOuter * 0.38, Math.sin(ang) * rOuter * 0.38);
    ctx.lineTo(Math.cos(ang) * rOuter * 0.86, Math.sin(ang) * rOuter * 0.86);
    ctx.stroke();
  }
  ctx.restore();

  // Crisp pupil
  ctx.fillStyle = "#0e0f13";
  ctx.beginPath();
  ctx.arc(c, c, rOuter * 0.42, 0, Math.PI * 2);
  ctx.fill();

  // Studio Pixar catchlights
  ctx.fillStyle = "rgba(255, 255, 255, 0.96)";
  ctx.beginPath();
  ctx.arc(c + rOuter * 0.24, c - rOuter * 0.24, rOuter * 0.145, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "rgba(255, 255, 255, 0.72)";
  ctx.beginPath();
  ctx.arc(c - rOuter * 0.2, c + rOuter * 0.22, rOuter * 0.065, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Sculpts a smooth high-resolution 3D Pixar-style stylized head geometry with
 * gentle eye sockets, rounded cheek apples, contoured jaw/chin, and subtle skin warmth vertex colors.
 */
function createPixarHeadGeometry(profile: UserAppearanceProfile, gender: AvatarGender): THREE.BufferGeometry {
  const geom = new THREE.SphereGeometry(0.098, 72, 56);
  const pos = geom.attributes.position;
  const colors = new Float32Array(pos.count * 3);

  const widthMul = 0.84 + 0.16 * profile.faceWidthScale;
  const heightMul = 1.11 * (0.9 + 0.1 * (profile.faceHeightScale ?? 1));
  const jawMul = (0.76 + 0.24 * profile.jawWidthScale) * (gender === "female" ? 0.9 : 1.0);
  const chinMul = (0.74 + 0.26 * (profile.chinWidthScale ?? 1)) * (gender === "female" ? 0.88 : 1.0);

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    // Overall charming Pixar oval scale
    x *= widthMul;
    y *= heightMul;
    z *= 0.96;

    // Gentle cheek & jaw shaping on lower half
    if (y < 0.015) {
      const lowT = Math.min(1, (-y + 0.015) / 0.115);
      const jawShrink = THREE.MathUtils.lerp(1.0, 0.84 * jawMul, Math.pow(lowT, 1.3));
      x *= jawShrink;
      if (y < -0.045) {
        const chinT = Math.min(1, (-y - 0.045) / 0.068);
        x *= THREE.MathUtils.lerp(1.0, 0.72 * chinMul, chinT);
        if (z > 0.02) {
          z += 0.006 * (1 - Math.abs(x) / 0.05) * chinT;
        }
      }
    } else {
      // Friendly rounded cranium dome
      const topT = Math.min(1, y / 0.11);
      x *= 1 + 0.04 * Math.sin(topT * Math.PI);
    }

    // Concave eye sockets on front face (+Z) so big glossy 3D eyes nest cleanly
    let shadeR = 1.0;
    let shadeG = 1.0;
    let shadeB = 1.0;

    if (z > 0.03) {
      const eyeSocketDistL = Math.hypot((x + 0.035) / 0.026, (y - 0.015) / 0.021);
      const eyeSocketDistR = Math.hypot((x - 0.035) / 0.026, (y - 0.015) / 0.021);
      const socketMask =
        Math.exp(-eyeSocketDistL * eyeSocketDistL * 1.45) +
        Math.exp(-eyeSocketDistR * eyeSocketDistR * 1.45);
      z -= 0.013 * Math.min(1.1, socketMask);
      shadeR -= 0.06 * Math.min(1, socketMask);
      shadeG -= 0.07 * Math.min(1, socketMask);
      shadeB -= 0.06 * Math.min(1, socketMask);

      // Soft brow ridge above sockets
      const browDist = Math.exp(-Math.pow((y - 0.044) / 0.015, 2) - Math.pow(x / 0.058, 2));
      z += 0.0045 * browDist;

      // Pixar rosy cheek apples
      const cheekL = Math.exp(-Math.pow((x + 0.052) / 0.026, 2) - Math.pow((y + 0.016) / 0.022, 2));
      const cheekR = Math.exp(-Math.pow((x - 0.052) / 0.026, 2) - Math.pow((y + 0.016) / 0.022, 2));
      const cheekMask = cheekL + cheekR;
      z += 0.0075 * cheekMask;
      shadeR = Math.min(1.06, shadeR + 0.055 * cheekMask);
      shadeG -= 0.032 * cheekMask;
      shadeB -= 0.035 * cheekMask;

      // Subtle flat mouth bed recess so lips sit seamlessly against face
      const mouthBed = Math.exp(-Math.pow(x / 0.038, 2) - Math.pow((y + 0.045) / 0.022, 2));
      z -= 0.005 * mouthBed;
    }

    // Soft under-chin ambient warmth
    if (y < -0.075) {
      const chinDark = Math.min(1, (-y - 0.075) / 0.035);
      shadeR -= 0.08 * chinDark;
      shadeG -= 0.09 * chinDark;
      shadeB -= 0.09 * chinDark;
    }

    pos.setXYZ(i, x, y, z);
    colors[i * 3] = Math.max(0.75, Math.min(1.08, shadeR));
    colors[i * 3 + 1] = Math.max(0.72, Math.min(1.04, shadeG));
    colors[i * 3 + 2] = Math.max(0.72, Math.min(1.04, shadeB));
  }

  geom.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds sculpted multi-lock stylized Pixar 3D hair anchored tightly outside the cranium.
 */
function buildPixarHairGroup(
  style: AvatarHairStyle,
  hairMat: THREE.MeshPhysicalMaterial,
  hairDarkMat: THREE.MeshPhysicalMaterial,
  widthMul: number,
  gender: AvatarGender
): THREE.Group {
  const hairGroup = new THREE.Group();

  // Base full cranial hair cap covering back, crown, and upper temples cleanly
  const capGeom = new THREE.SphereGeometry(0.1015, 44, 30, 0, Math.PI * 2, 0, Math.PI * 0.6);
  const capPos = capGeom.attributes.position;
  for (let i = 0; i < capPos.count; i++) {
    let x = capPos.getX(i) * widthMul * 1.035;
    let y = capPos.getY(i) * 1.13;
    let z = capPos.getZ(i) * 1.02;
    // Dip back-of-head hair down cleanly to nape while leaving forehead open
    if (z < -0.01) {
      y -= Math.min(0.032, (-z / 0.1) * 0.028);
    }
    capPos.setXYZ(i, x, y, z);
  }
  capGeom.computeVertexNormals();
  const capMesh = new THREE.Mesh(capGeom, hairMat);
  capMesh.position.set(0, 0.008, -0.008);
  capMesh.rotation.x = -0.34;
  hairGroup.add(capMesh);

  // Side temple sweeps covering ears cleanly above ear tops
  for (const side of [-1, 1]) {
    const sideBurn = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.042, 8, 14), hairDarkMat);
    sideBurn.position.set(side * 0.091 * widthMul, 0.024, 0.01);
    sideBurn.rotation.z = side * 0.14;
    sideBurn.rotation.x = -0.15;
    hairGroup.add(sideBurn);
  }

  const addWaveLock = (
    pts: THREE.Vector3[],
    radius: number,
    mat: THREE.Material
  ) => {
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.TubeGeometry(curve, 18, radius, 12, false);
    const tp = tube.attributes.position;
    // Softly taper tube tips so locks blend seamlessly like Pixar hair strands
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
      const k = 0.25 + 0.78 * Math.pow(env, 0.55);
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
      [0, 0.118, 0.032, 0.028],
      [-0.042, 0.11, 0.036, 0.025],
      [0.042, 0.11, 0.036, 0.025],
      [-0.024, 0.095, 0.068, 0.024],
      [0.024, 0.095, 0.068, 0.024],
      [-0.068, 0.088, 0.022, 0.023],
      [0.068, 0.088, 0.022, 0.023],
      [0, 0.09, 0.072, 0.023],
      [-0.052, 0.098, -0.025, 0.027],
      [0.052, 0.098, -0.025, 0.027],
      [0, 0.116, -0.025, 0.029],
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
        new THREE.Vector3(-0.07 * widthMul, 0.06, 0.05),
        new THREE.Vector3(-0.02 * widthMul, 0.108, 0.066),
        new THREE.Vector3(0.052 * widthMul, 0.102, 0.052),
        new THREE.Vector3(0.092 * widthMul, 0.055, 0.015),
      ],
      0.027,
      hairMat
    );
    addWaveLock(
      [
        new THREE.Vector3(-0.055 * widthMul, 0.085, 0.048),
        new THREE.Vector3(0.005 * widthMul, 0.118, 0.042),
        new THREE.Vector3(0.075 * widthMul, 0.085, 0.015),
      ],
      0.026,
      hairDarkMat
    );
    addWaveLock(
      [
        new THREE.Vector3(-0.086 * widthMul, 0.04, 0.036),
        new THREE.Vector3(-0.088 * widthMul, 0.082, 0.015),
        new THREE.Vector3(-0.045 * widthMul, 0.106, -0.015),
      ],
      0.022,
      hairMat
    );
  } else if (style === "layered-long" || style === "bob" || gender === "female") {
    const lengthDrop = style === "bob" ? -0.105 : -0.205;
    // Soft parted front curtain bangs
    for (const side of [-1, 1]) {
      addWaveLock(
        [
          new THREE.Vector3(side * 0.006, 0.11, 0.056),
          new THREE.Vector3(side * 0.068 * widthMul, 0.082, 0.062),
          new THREE.Vector3(side * 0.102 * widthMul, 0.018, 0.034),
          new THREE.Vector3(side * 0.108 * widthMul, lengthDrop * 0.65, 0.018),
        ],
        0.027,
        hairMat
      );
      addWaveLock(
        [
          new THREE.Vector3(side * 0.04 * widthMul, 0.112, 0.01),
          new THREE.Vector3(side * 0.104 * widthMul, 0.048, -0.015),
          new THREE.Vector3(side * 0.112 * widthMul, lengthDrop, -0.02),
        ],
        0.031,
        hairDarkMat
      );
    }
    // Full flowing back hair curtain behind neck/shoulders
    const backHair = new THREE.Mesh(
      new THREE.CylinderGeometry(0.108 * widthMul, style === "bob" ? 0.114 * widthMul : 0.132 * widthMul, style === "bob" ? 0.18 : 0.27, 28, 1, false, Math.PI * 0.55, Math.PI * 0.9),
      hairDarkMat
    );
    backHair.position.set(0, style === "bob" ? -0.03 : -0.075, -0.028);
    hairGroup.add(backHair);
  } else {
    // Default signature Pixar/Bitmoji "short-textured" swept quiff matching Proposed System & Methodology slides
    const locks: Array<[THREE.Vector3[], number, THREE.Material]> = [
      [
        [
          new THREE.Vector3(-0.078 * widthMul, 0.054, 0.05),
          new THREE.Vector3(-0.038 * widthMul, 0.106, 0.072),
          new THREE.Vector3(0.026 * widthMul, 0.114, 0.064),
          new THREE.Vector3(0.08 * widthMul, 0.078, 0.03),
        ],
        0.026,
        hairMat,
      ],
      [
        [
          new THREE.Vector3(-0.062 * widthMul, 0.078, 0.054),
          new THREE.Vector3(-0.008 * widthMul, 0.118, 0.058),
          new THREE.Vector3(0.058 * widthMul, 0.102, 0.032),
        ],
        0.027,
        hairMat,
      ],
      [
        [
          new THREE.Vector3(-0.02 * widthMul, 0.086, 0.074),
          new THREE.Vector3(0.032 * widthMul, 0.104, 0.072),
          new THREE.Vector3(0.082 * widthMul, 0.058, 0.044),
        ],
        0.022,
        hairDarkMat,
      ],
      [
        [
          new THREE.Vector3(-0.088 * widthMul, 0.046, 0.036),
          new THREE.Vector3(-0.072 * widthMul, 0.098, 0.015),
          new THREE.Vector3(-0.01 * widthMul, 0.122, 0.005),
          new THREE.Vector3(0.068 * widthMul, 0.095, -0.012),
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

/**
 * Builds sleek modern glasses fitted cleanly over the Pixar eye sockets & nose bridge.
 */
function buildGlassesGroup(eyeSpacingScale: number): THREE.Group {
  const group = new THREE.Group();
  const eyeX = 0.036 * Math.max(0.92, Math.min(1.08, eyeSpacingScale));
  const eyeY = 0.017;
  const eyeZ = 0.106;

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x1b2420,
    roughness: 0.3,
    metalness: 0.65,
  });
  const lensMat = new THREE.MeshPhysicalMaterial({
    color: 0xdff2ea,
    transparent: true,
    opacity: 0.18,
    roughness: 0.05,
    clearcoat: 1.0,
  });

  for (const side of [-1, 1]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.0024, 12, 32), frameMat);
    rim.scale.set(1.12, 0.94, 1);
    rim.position.set(side * eyeX, eyeY, eyeZ);
    group.add(rim);

    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.023, 28), lensMat);
    lens.scale.set(1.1, 0.92, 1);
    lens.position.set(side * eyeX, eyeY, eyeZ - 0.001);
    group.add(lens);

    const templeArm = new THREE.Mesh(new THREE.CylinderGeometry(0.0018, 0.0016, 0.095, 8), frameMat);
    templeArm.rotation.x = Math.PI / 2;
    templeArm.position.set(side * (eyeX + 0.028), eyeY + 0.003, eyeZ - 0.048);
    group.add(templeArm);
  }

  const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.0018, 0.0018, eyeX * 0.62, 8), frameMat);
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
 * Constructs a high-appeal, responsive Pixar / Snapchat-style 3D character avatar
 * tailored to the user's scanned appearance (skin, hair, eye color, facial proportions,
 * optional facial hair, shirt color, glasses) and driven at 60fps across all 7 emotions.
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

  // Materials
  const skinMat = new THREE.MeshPhysicalMaterial({
    color: rgbCss(initProfile.skinRgb),
    vertexColors: true,
    roughness: 0.48,
    metalness: 0.0,
    sheen: 0.3,
    sheenRoughness: 0.68,
    sheenColor: new THREE.Color(0xffdfd2),
  });
  const limbSkinMat = new THREE.MeshPhysicalMaterial({
    color: rgbCss(initProfile.skinRgb, 0.96),
    roughness: 0.5,
    metalness: 0.0,
    sheen: 0.25,
    sheenRoughness: 0.7,
    sheenColor: new THREE.Color(0xffdfd2),
  });
  const noseMat = new THREE.MeshPhysicalMaterial({
    color: rgbCss([
      Math.min(255, initProfile.skinRgb[0] * 1.03 + 8),
      initProfile.skinRgb[1] * 0.95,
      initProfile.skinRgb[2] * 0.92,
    ]),
    roughness: 0.44,
    metalness: 0.0,
    sheen: 0.28,
    sheenColor: new THREE.Color(0xffd0c4),
  });
  const lipMat = new THREE.MeshStandardMaterial({
    color: rgbCss(initProfile.lipRgb),
    roughness: 0.38,
    metalness: 0.02,
  });
  const hairMat = new THREE.MeshPhysicalMaterial({
    color: rgbCss(initProfile.hairRgb),
    roughness: 0.42,
    metalness: 0.04,
    clearcoat: 0.14,
    clearcoatRoughness: 0.55,
  });
  const hairDarkMat = new THREE.MeshPhysicalMaterial({
    color: rgbCss(initProfile.hairRgb, 0.8),
    roughness: 0.46,
    metalness: 0.04,
  });
  const beardMat = new THREE.MeshStandardMaterial({
    color: rgbCss(initProfile.hairRgb, 0.88),
    roughness: 0.78,
    metalness: 0.0,
    transparent: initBeardDensity === "stubble",
    opacity: initBeardDensity === "stubble" ? 0.55 : 0.95,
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

  // Bust (Neck + Hoodie/Crewneck Shoulders matching Proposed System/Methodology slides)
  const bustGroup = new THREE.Group();
  root.add(bustGroup);

  const neckGeom = new THREE.CylinderGeometry(0.036, 0.042, 0.11, 28);
  const neckMesh = new THREE.Mesh(neckGeom, limbSkinMat);
  neckMesh.position.set(0, 1.47, -0.008);
  bustGroup.add(neckMesh);

  const torsoMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.072, 0.185, 0.22, 40),
    shirtMat
  );
  torsoMesh.scale.set(1.22, 1, 0.64);
  torsoMesh.position.set(0, 1.32, -0.01);
  bustGroup.add(torsoMesh);

  const collarMesh = new THREE.Mesh(
    new THREE.TorusGeometry(0.056, 0.016, 14, 36),
    collarMat
  );
  collarMesh.rotation.x = Math.PI / 2 - 0.16;
  collarMesh.scale.set(1.18, 0.88, 1);
  collarMesh.position.set(0, 1.425, -0.004);
  bustGroup.add(collarMesh);

  // Subtle hoodie drawstrings for that crisp Snapchat / Bitmoji appeal
  const stringMat = new THREE.MeshStandardMaterial({ color: 0xeef3f7, roughness: 0.6 });
  for (const side of [-1, 1]) {
    const stringMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0032, 0.0032, 0.08, 8),
      stringMat
    );
    stringMesh.position.set(side * 0.026, 1.365, 0.062);
    stringMesh.rotation.z = side * -0.08;
    stringMesh.rotation.x = -0.18;
    bustGroup.add(stringMesh);
  }

  // Head Pivot
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.6, 0);
  root.add(headPivot);

  let widthMul = 0.84 + 0.16 * initProfile.faceWidthScale;
  let headMesh = new THREE.Mesh(createPixarHeadGeometry(initProfile, initGender), skinMat);
  headPivot.add(headMesh);

  // Sculpted Ears
  const earMeshes: THREE.Group[] = [];
  const earInnerMat = new THREE.MeshStandardMaterial({
    color: rgbCss(initProfile.skinRgb, 0.72),
    roughness: 0.68,
  });
  for (const side of [-1, 1]) {
    const earHolder = new THREE.Group();
    const earOuter = new THREE.Mesh(new THREE.SphereGeometry(0.021, 18, 14), limbSkinMat);
    earOuter.scale.set(0.48, 1.18, 0.72);
    const earInner = new THREE.Mesh(new THREE.SphereGeometry(0.012, 14, 10), earInnerMat);
    earInner.scale.set(0.35, 1.0, 0.55);
    earInner.position.set(side * 0.002, 0, 0.003);
    earHolder.add(earOuter, earInner);
    earHolder.position.set(side * 0.095 * widthMul, 0.005, -0.006);
    earHolder.rotation.y = side * 0.25;
    headPivot.add(earHolder);
    earMeshes.push(earHolder);
  }

  // Glossy Expressive Pixar Eyes + Cornea Glaze + 3D Upper & Lower Eyelids
  const scleraMat = new THREE.MeshStandardMaterial({
    color: 0xfbf9f5,
    roughness: 0.16,
    metalness: 0.0,
  });
  let irisTex = createPixarIrisTexture(initProfile.eyeRgb);
  const irisMat = new THREE.MeshBasicMaterial({ map: irisTex });
  const corneaMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.14,
    roughness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
  });
  const lashMat = new THREE.MeshStandardMaterial({
    color: 0x171416,
    roughness: 0.45,
  });

  interface EyeRig {
    holder: THREE.Group;
    eyeballPivot: THREE.Group;
    upperLid: THREE.Group;
    lowerLid: THREE.Group;
    side: -1 | 1;
  }

  const eyeRigs: EyeRig[] = [];
  for (const side of [-1, 1] as const) {
    const holder = new THREE.Group();
    const eyeX = side * 0.0355 * Math.max(0.92, Math.min(1.08, initProfile.eyeSpacingScale ?? 1));
    const eyeY = 0.0155;
    const eyeZ = 0.074;
    holder.position.set(eyeX, eyeY, eyeZ);

    const eyeballPivot = new THREE.Group();
    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.022, 28, 22), scleraMat);
    const cornea = new THREE.Mesh(new THREE.SphereGeometry(0.0228, 24, 18), corneaMat);
    // Flat-curved iris disk facing +Z with clean UVs
    const irisDisk = new THREE.Mesh(new THREE.CircleGeometry(0.0138, 32), irisMat);
    irisDisk.position.set(0, 0, 0.0218);
    // Subtle slight dome curve over sclera
    const irisPos = irisDisk.geometry.attributes.position;
    for (let k = 0; k < irisPos.count; k++) {
      const ix = irisPos.getX(k);
      const iy = irisPos.getY(k);
      const d2 = ix * ix + iy * iy;
      irisPos.setZ(k, -d2 * 18);
    }
    irisDisk.geometry.computeVertexNormals();
    eyeballPivot.add(sclera, irisDisk, cornea);
    holder.add(eyeballPivot);

    // Upper eyelid half-dome + thick dark lash line hugging the exact lid rim
    const upperLid = new THREE.Group();
    const lidTheta = Math.PI * 0.44;
    const upperShell = new THREE.Mesh(
      new THREE.SphereGeometry(0.0242, 28, 16, 0, Math.PI * 2, 0, lidTheta),
      limbSkinMat
    );
    const upperLash = new THREE.Mesh(
      new THREE.TorusGeometry(0.0241 * Math.sin(lidTheta), 0.0019, 8, 28, Math.PI * 1.02),
      lashMat
    );
    upperLash.rotation.x = Math.PI / 2;
    upperLash.position.y = 0.0242 * Math.cos(lidTheta);
    upperLid.add(upperShell, upperLash);
    upperLid.rotation.x = -0.44;
    holder.add(upperLid);

    // Lower eyelid half-dome
    const lowerLid = new THREE.Group();
    const lowerShell = new THREE.Mesh(
      new THREE.SphereGeometry(0.0239, 28, 14, 0, Math.PI * 2, Math.PI * 0.54, Math.PI * 0.46),
      limbSkinMat
    );
    lowerLid.add(lowerShell);
    lowerLid.rotation.x = 0.42;
    holder.add(lowerLid);

    headPivot.add(holder);
    eyeRigs.push({ holder, eyeballPivot, upperLid, lowerLid, side });
  }

  // Articulated 3D Eyebrows built on dynamic in-place updated curve points
  interface BrowRig {
    mesh: THREE.Mesh;
    side: -1 | 1;
    update: (innerLift: number, midLift: number, outerLift: number, furrow: number) => void;
  }

  const browRigs: BrowRig[] = [];
  for (const side of [-1, 1] as const) {
    const browGeom = new THREE.BoxGeometry(0.036, 0.0068, 0.0072, 12, 2, 2);
    const baseBrowPos = new Float32Array(browGeom.attributes.position.array as Float32Array);
    // Round ends subtly for friendly Pixar brow silhouette
    for (let i = 0; i < browGeom.attributes.position.count; i++) {
      const bx = baseBrowPos[i * 3];
      const by = baseBrowPos[i * 3 + 1];
      const t = Math.abs(bx) / 0.018;
      const taper = Math.sqrt(Math.max(0.18, 1 - t * t * 0.85));
      baseBrowPos[i * 3 + 1] = by * taper;
      baseBrowPos[i * 3 + 2] *= taper;
    }
    browGeom.attributes.position.array.set(baseBrowPos);
    browGeom.computeVertexNormals();

    const browMesh = new THREE.Mesh(browGeom, hairDarkMat);
    const baseX = side * 0.036;
    const baseY = 0.045;
    const baseZ = 0.099;
    browMesh.position.set(baseX, baseY, baseZ);
    headPivot.add(browMesh);

    const update = (innerLift: number, midLift: number, outerLift: number, furrow: number) => {
      const posAttr = browGeom.attributes.position;
      const arr = posAttr.array as Float32Array;
      for (let i = 0; i < posAttr.count; i++) {
        const bx = baseBrowPos[i * 3];
        const by = baseBrowPos[i * 3 + 1];
        const bz = baseBrowPos[i * 3 + 2];

        // u = 0 at inner eye bridge edge, u = 1 at outer temple edge
        const signedU = side < 0 ? 0.5 - bx / 0.036 : 0.5 + bx / 0.036;
        const u = Math.max(0, Math.min(1, signedU));

        const arch = Math.sin(u * Math.PI) * (0.0038 + midLift * 0.0075);
        const tiltY = THREE.MathUtils.lerp(innerLift * 0.012, outerLift * 0.011, u);
        const curveZ = -Math.pow(u, 1.5) * 0.007;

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

  // Sculpted Pixar 3D Nose
  const noseGroup = new THREE.Group();
  const noseTip = new THREE.Mesh(new THREE.SphereGeometry(0.0125, 22, 16), noseMat);
  noseTip.scale.set(1.12 * initProfile.noseWidthScale, 0.9, 1.05);
  noseTip.position.set(0, -0.009, 0.104);
  const noseBridge = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.0092, 0.028, 16), noseMat);
  noseBridge.position.set(0, 0.005, 0.095);
  noseBridge.rotation.x = 0.28;
  noseGroup.add(noseTip, noseBridge);
  headPivot.add(noseGroup);

  // Expressive Mouth Assembly (Interior Cavity + White Teeth + Pink Tongue + Animated Upper & Lower 3D Lips)
  const mouthGroup = new THREE.Group();
  mouthGroup.position.set(0, -0.044, 0.088);
  headPivot.add(mouthGroup);

  const cavityMat = new THREE.MeshBasicMaterial({ color: 0x3b0d14 });
  const mouthCavity = new THREE.Mesh(new THREE.CircleGeometry(0.023, 28), cavityMat);
  mouthCavity.position.set(0, -0.003, -0.004);
  mouthCavity.visible = false;
  mouthGroup.add(mouthCavity);

  const teethMat = new THREE.MeshStandardMaterial({ color: 0xf9f6ef, roughness: 0.22 });
  const upperTeeth = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.0075, 0.006), teethMat);
  upperTeeth.position.set(0, 0.0025, -0.002);
  upperTeeth.visible = false;
  mouthGroup.add(upperTeeth);

  const lowerTeeth = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.006, 0.005), teethMat);
  lowerTeeth.position.set(0, -0.008, -0.0025);
  lowerTeeth.visible = false;
  mouthGroup.add(lowerTeeth);

  const tongueMat = new THREE.MeshStandardMaterial({ color: 0xd96672, roughness: 0.48 });
  const tongueMesh = new THREE.Mesh(new THREE.SphereGeometry(0.0115, 16, 12), tongueMat);
  tongueMesh.scale.set(1.05, 0.48, 0.85);
  tongueMesh.position.set(0, -0.01, -0.0015);
  tongueMesh.visible = false;
  mouthGroup.add(tongueMesh);

  // Deformable 3D Upper & Lower Lips
  const upperLipGeom = new THREE.CylinderGeometry(0.0038, 0.0038, 0.044, 24, 18);
  upperLipGeom.rotateZ(Math.PI / 2);
  const upperLipBase = new Float32Array(upperLipGeom.attributes.position.array as Float32Array);
  const upperLipMesh = new THREE.Mesh(upperLipGeom, lipMat);
  mouthGroup.add(upperLipMesh);

  const lowerLipGeom = new THREE.CylinderGeometry(0.0044, 0.0044, 0.042, 24, 18);
  lowerLipGeom.rotateZ(Math.PI / 2);
  const lowerLipBase = new Float32Array(lowerLipGeom.attributes.position.array as Float32Array);
  const lowerLipMesh = new THREE.Mesh(lowerLipGeom, lipMat);
  mouthGroup.add(lowerLipMesh);

  // Hair Container + Beard Container + Glasses Container
  let hairGroup = buildPixarHairGroup(initHairStyle, hairMat, hairDarkMat, widthMul, initGender);
  headPivot.add(hairGroup);

  const facialHairGroup = new THREE.Group();
  headPivot.add(facialHairGroup);

  const rebuildFacialHair = (
    showBeard: boolean,
    density: BeardDensity,
    hasMustache: boolean,
    profile: UserAppearanceProfile
  ) => {
    while (facialHairGroup.children.length > 0) {
      const child = facialHairGroup.children[0] as THREE.Mesh;
      facialHairGroup.remove(child);
      child.geometry?.dispose();
    }
    if (!showBeard && !hasMustache) return;

    const curWidthMul = 0.84 + 0.16 * profile.faceWidthScale;
    const curJawMul = 0.76 + 0.24 * profile.jawWidthScale;

    beardMat.transparent = density === "stubble";
    beardMat.opacity = density === "stubble" ? 0.54 : 0.94;
    beardMat.needsUpdate = true;

    if (showBeard || hasMustache) {
      // Sculpted sleek mustache above upper lip
      const stacheCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.024, -0.032, 0.088),
        new THREE.Vector3(-0.009, -0.026, 0.097),
        new THREE.Vector3(0.009, -0.026, 0.097),
        new THREE.Vector3(0.024, -0.032, 0.088),
      ]);
      const stacheMesh = new THREE.Mesh(
        new THREE.TubeGeometry(stacheCurve, 16, density === "stubble" ? 0.0036 : 0.005, 10, false),
        beardMat
      );
      facialHairGroup.add(stacheMesh);
    }

    if (showBeard) {
      // Contoured jawline & chin beard hugging below the lower lip even during wide Surprise/Fear jaw drop
      const chinGuard = new THREE.Mesh(
        new THREE.SphereGeometry(0.088, 36, 24, 0, Math.PI * 2, Math.PI * 0.67, Math.PI * 0.28),
        beardMat
      );
      chinGuard.scale.set(curWidthMul * 0.96 * curJawMul, 1.08, 0.98);
      chinGuard.position.set(0, -0.006, 0.004);
      facialHairGroup.add(chinGuard);
    }
  };
  rebuildFacialHair(initHasBeard, initBeardDensity, Boolean(initProfile.hasMustache), initProfile);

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
    skinMat.color.set(rgbCss(profile.skinRgb));
    limbSkinMat.color.set(rgbCss(profile.skinRgb, 0.96));
    earInnerMat.color.set(rgbCss(profile.skinRgb, 0.72));
    noseMat.color.set(
      rgbCss([
        Math.min(255, profile.skinRgb[0] * 1.03 + 8),
        profile.skinRgb[1] * 0.95,
        profile.skinRgb[2] * 0.92,
      ])
    );
    lipMat.color.set(rgbCss(profile.lipRgb));
    hairMat.color.set(rgbCss(profile.hairRgb));
    hairDarkMat.color.set(rgbCss(profile.hairRgb, 0.8));
    beardMat.color.set(rgbCss(profile.hairRgb, 0.88));

    const nextShirt = resolveStylizedShirtColor(profile.shirtRgb, gender);
    shirtMat.color.copy(nextShirt);
    collarMat.color.copy(nextShirt).multiplyScalar(1.22);

    const newIris = createPixarIrisTexture(profile.eyeRgb);
    irisMat.map = newIris;
    irisMat.needsUpdate = true;
    irisTex.dispose();
    irisTex = newIris;

    // Resculpt head proportions cleanly
    const nextWidthMul = 0.84 + 0.16 * profile.faceWidthScale;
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
    noseTip.scale.set(1.12 * profile.noseWidthScale, 0.9, 1.05);

    // Rebuild hair cleanly
    headPivot.remove(hairGroup);
    hairGroup.traverse((o) => {
      (o as THREE.Mesh).geometry?.dispose();
    });
    hairGroup = buildPixarHairGroup(hairStyle, hairMat, hairDarkMat, nextWidthMul, gender);
    headPivot.add(hairGroup);

    rebuildFacialHair(hasBeard, beardDensity, Boolean(profile.hasMustache), profile);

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

    const sneer = ((w.noseSneerLeft || 0) + (w.noseSneerRight || 0)) * 0.5;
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

    // 1. Eyelids + Gaze
    for (const er of eyeRigs) {
      const isL = er.side < 0;
      const blink = isL ? blinkL : blinkR;
      const squint = isL ? squintL : squintR;
      const wide = isL ? wideL : wideR;
      const browDn = isL ? browDownL : browDownR;
      const lookDn = isL ? lookDownL : lookDownR;

      // Upper lid resting bright open (-0.44), closes smoothly down toward +0.58
      const upperPitch = -0.44 - wide * 0.26 + squint * 0.16 + browDn * 0.18 + blink * 1.0;
      er.upperLid.rotation.x = upperPitch;
      er.upperLid.rotation.z = er.side * (browDn * 0.26 - browInnerUp * 0.16);

      // Lower lid lifts warmly on smile squint & blink, drops open wide on surprise/fear
      er.lowerLid.rotation.x = 0.42 - squint * 0.44 + wide * 0.14 - blink * 0.42;
      er.eyeballPivot.rotation.x = lookDn * 0.18;
    }

    // 2. Expressive 3D Brows
    browRigs[0].update(
      browInnerUp - browDownL * 0.92,
      browOuterUpL * 0.45 + browInnerUp * 0.28 - browDownL * 0.45,
      browOuterUpL - browDownL * 0.18 - browInnerUp * 0.25,
      browDownL
    );
    browRigs[1].update(
      browInnerUp - browDownR * 0.92,
      browOuterUpR * 0.45 + browInnerUp * 0.28 - browDownR * 0.45,
      browOuterUpR - browDownR * 0.18 - browInnerUp * 0.25,
      browDownR
    );

    // 3. Nose scrunch (Disgust / Angry)
    noseGroup.position.y = sneer * 0.0042;
    noseTip.scale.y = 0.9 - sneer * 0.12;

    // 4. Sculpted 3D Mouth + Teeth + Tongue
    const mWScale = (1 + smile * 0.26 + stretch * 0.24 - funnel * 0.32) * initProfile.mouthWidthScale;
    const openAmount = Math.max(0, jawOpen * 0.019 + smile * 0.003);

    const upAttr = upperLipGeom.attributes.position;
    const loAttr = lowerLipGeom.attributes.position;
    const upArr = upAttr.array as Float32Array;
    const loArr = loAttr.array as Float32Array;

    for (let i = 0; i < upAttr.count; i++) {
      const bx = upperLipBase[i * 3];
      const by = upperLipBase[i * 3 + 1];
      const bz = upperLipBase[i * 3 + 2];

      const uNorm = Math.max(-1, Math.min(1, bx / 0.022));
      const absU = Math.abs(uNorm);
      const centerBell = 1 - absU * absU;
      const taper = Math.max(0.25, 1 - Math.pow(absU, 2.2) * 0.72);
      const cornerFactor = Math.pow(absU, 1.5);

      const xCurved = bx * mWScale;
      const wrapZ = -absU * absU * 0.0085;
      const cornerY = smile * 0.0085 * cornerFactor - frown * 0.008 * cornerFactor;

      // Cupid bow + sneer lift
      const cupidY = Math.cos(uNorm * Math.PI * 1.4) * 0.0014 * centerBell;
      const sneerSideLift = uNorm < 0 ? upperUpL * 0.005 : upperUpR * 0.005;
      const upperOffset =
        cupidY +
        cornerY +
        openAmount * 0.24 * centerBell +
        sneerSideLift * (1 - absU * 0.4) -
        press * 0.0015;

      upArr[i * 3] = xCurved;
      upArr[i * 3 + 1] = by * taper + upperOffset + 0.0022;
      upArr[i * 3 + 2] = bz * taper + wrapZ + funnel * 0.003 * centerBell;

      // Lower lip
      const lx = lowerLipBase[i * 3] * (mWScale * 0.96);
      const ly = lowerLipBase[i * 3 + 1];
      const lz = lowerLipBase[i * 3 + 2];
      const lowerDrop = -openAmount * (0.92 * centerBell + 0.25) - frown * 0.003 * centerBell + smile * 0.002 * cornerFactor;

      loArr[i * 3] = lx;
      loArr[i * 3 + 1] = ly * taper + cornerY * 0.72 + lowerDrop - 0.0022;
      loArr[i * 3 + 2] = lz * taper + wrapZ + funnel * 0.003 * centerBell;
    }

    upAttr.needsUpdate = true;
    loAttr.needsUpdate = true;
    upperLipGeom.computeVertexNormals();
    lowerLipGeom.computeVertexNormals();

    const showInterior = jawOpen > 0.09 || smile > 0.32 || stretch > 0.25 || upperUp > 0.25;
    mouthCavity.visible = showInterior;
    if (showInterior) {
      mouthCavity.scale.set(
        Math.max(0.45, mWScale * 0.86),
        Math.max(0.18, 0.22 + jawOpen * 0.65 + smile * 0.14),
        1
      );
      mouthCavity.position.y = -openAmount * 0.36;
    }
    upperTeeth.visible = jawOpen > 0.1 || smile > 0.28 || upperUp > 0.25;
    upperTeeth.scale.x = Math.max(0.65, mWScale * 0.95);
    upperTeeth.position.y = 0.0028 - openAmount * 0.08;

    lowerTeeth.visible = jawOpen > 0.34 || stretch > 0.45;
    lowerTeeth.position.y = -openAmount * 0.76 + 0.003;

    tongueMesh.visible = jawOpen > 0.28 || funnel > 0.32;
    tongueMesh.position.y = -openAmount * 0.56 - 0.002;
  };

  const dispose = () => {
    irisTex.dispose();
    skinMat.dispose();
    limbSkinMat.dispose();
    noseMat.dispose();
    lipMat.dispose();
    hairMat.dispose();
    hairDarkMat.dispose();
    beardMat.dispose();
    shirtMat.dispose();
    collarMat.dispose();
    stringMat.dispose();
    scleraMat.dispose();
    irisMat.dispose();
    corneaMat.dispose();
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
    renderer.toneMappingExposure = 1.08;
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

    const hemiLight = new THREE.HemisphereLight(0xfafdf9, 0x354d3d, 1.15);
    const keyLight = new THREE.DirectionalLight(0xfff5ec, 1.55);
    keyLight.position.set(1.2, 2.2, 2.0);
    const rimLight = new THREE.DirectionalLight(0xa3c07a, 0.95);
    rimLight.position.set(-1.6, 1.9, -1.4);
    const fillLight = new THREE.DirectionalLight(0xe4efe7, 0.95);
    fillLight.position.set(-1.2, 1.3, 1.6);
    scene.add(hemiLight, keyLight, rimLight, fillLight);

    const arRingMat = new THREE.MeshBasicMaterial({
      color: 0x829a55,
      transparent: true,
      opacity: 0.36,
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
        hemiLight.intensity = 1.25;
        keyLight.intensity = 1.7;
        rimLight.intensity = 0.85;
        fillLight.intensity = 1.05;
      } else if (preset === "rim") {
        hemiLight.intensity = 1.1;
        keyLight.intensity = 1.25;
        rimLight.intensity = 1.85;
        fillLight.intensity = 0.65;
      } else {
        hemiLight.intensity = 1.18;
        keyLight.intensity = 1.5;
        rimLight.intensity = 0.95;
        fillLight.intensity = 0.95;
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

      const parent = canvas.parentElement;
      const w = Math.max(260, parent?.clientWidth || 320);
      const h = Math.max(260, parent?.clientHeight || 320);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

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

      const neckW = headRx * (gd === "female" ? 0.34 : 0.38);
      ctx2d.fillStyle = rgbCss(ap.skinRgb, 0.88);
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
        ctx2d.fillStyle = rgbCss(ap.skinRgb, 0.9);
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
      headGrad.addColorStop(1, rgbCss(ap.skinRgb, 0.75));
      ctx2d.fillStyle = headGrad;
      ctx2d.fill();

      if (beardFlag && bd !== "none") {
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
