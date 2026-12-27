import React, { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Loader2,
  RotateCcw,
} from "lucide-react";
import type { LiveFaceReaction } from "../hooks/useFaceTracking";
import type { UserAppearanceProfile } from "../services/faceScanner";
import type { PredictedExpression } from "../types/elyra";
import {
  verifyAvatarMorphTargets,
  type MorphTargetVerificationReport,
} from "../services/realisticHeadGlb";

export interface RealisticGlbAvatarProps {
  glbUrl: string;
  liveReactionGetter?: () => LiveFaceReaction | null;
  expression?: PredictedExpression;
  appearance?: UserAppearanceProfile;
  gender?: "male" | "female";
  showBeard?: boolean;
  showGlasses?: boolean;
  onMorphVerified?: (report: MorphTargetVerificationReport) => void;
  className?: string;
}

/**
 * Generates a personalized skin/facial-hair CanvasTexture for Wolf3D_Head by shifting the
 * baked glTF texture tone toward the user's scanned skinRgb and projecting mustache/jaw beard
 * triangles directly via the mesh's UV coordinates so facial hair deforms with ARKit morphs.
 */
function buildPersonalizedHeadSkinTexture(
  sourceTex: THREE.Texture,
  headGeom: THREE.BufferGeometry,
  ap: UserAppearanceProfile,
  enableBeard: boolean,
  enableMustache: boolean
): THREE.CanvasTexture | null {
  try {
    const img = sourceTex.image as CanvasImageSource & { width?: number; height?: number };
    if (!img || !img.width || !img.height || typeof document === "undefined") return null;

    const W = 768;
    const H = 768;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;

    ctx.drawImage(img, 0, 0, W, H);
    const imgData = ctx.getImageData(0, 0, W, H);
    const d = imgData.data;

    // Sample average luminance of non-dark baked skin pixels in UV space
    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    let count = 0;
    for (let i = 0; i < d.length; i += 16) {
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      if (d[i + 3] > 200 && r > 90 && g > 65 && b > 45 && r >= b) {
        sumR += r;
        sumG += g;
        sumB += b;
        count += 1;
      }
    }

    if (count > 50) {
      const srcR = sumR / count;
      const srcG = sumG / count;
      const srcB = sumB / count;
      // ap.skinRgb is already normalized by faceScanner; avoid double-lifting so medium/brown tones stay authentic
      const tgtR = Math.min(236, Math.max(78, ap.skinRgb[0]));
      const tgtG = Math.min(218, Math.max(60, ap.skinRgb[1]));
      const tgtB = Math.min(202, Math.max(46, ap.skinRgb[2]));

      const scaleR = THREE.MathUtils.lerp(1, tgtR / Math.max(40, srcR), 0.88);
      const scaleG = THREE.MathUtils.lerp(1, tgtG / Math.max(35, srcG), 0.88);
      const scaleB = THREE.MathUtils.lerp(1, tgtB / Math.max(30, srcB), 0.88);

      for (let i = 0; i < d.length; i += 4) {
        const r = d[i];
        const g = d[i + 1];
        const b = d[i + 2];
        if (r > 70 && r >= b - 8) {
          d[i] = Math.min(255, Math.max(0, Math.round(r * scaleR)));
          d[i + 1] = Math.min(255, Math.max(0, Math.round(g * scaleG)));
          d[i + 2] = Math.min(255, Math.max(0, Math.round(b * scaleB)));
        }
      }
      ctx.putImageData(imgData, 0, 0);
    }

    // Project sharp textured full beard, goatee soul patch & mustache onto Wolf3D_Head UV coordinates
    const posAttr = headGeom.attributes.position as THREE.BufferAttribute | undefined;
    const uvAttr = headGeom.attributes.uv as THREE.BufferAttribute | undefined;
    const index = headGeom.getIndex();
    if ((enableBeard || enableMustache) && posAttr && uvAttr) {
      let noseTipY = 1.685;
      let noseTipZ = -99;
      for (let i = 0; i < posAttr.count; i++) {
        const vx = posAttr.getX(i);
        const vy = posAttr.getY(i);
        const vz = posAttr.getZ(i);
        if (Math.abs(vx) < 0.015 && vy > 1.35 && vz > noseTipZ) {
          noseTipZ = vz;
          noseTipY = vy;
        }
      }

      if (noseTipZ > 0.05) {
        const density = ap.beardDensity ?? (enableBeard ? "trimmed" : "stubble");
        const alpha = density === "full" ? 0.82 : density === "trimmed" ? 0.72 : 0.48;
        const [hr, hg, hb] = ap.hairRgb;
        const baseHairRgb = `rgb(${Math.max(14, hr)}, ${Math.max(12, hg)}, ${Math.max(12, hb)})`;
        const darkHairRgb = `rgb(${Math.max(8, Math.round(hr * 0.65))}, ${Math.max(8, Math.round(hg * 0.65))}, ${Math.max(8, Math.round(hb * 0.65))})`;

        const maskCanvas = document.createElement("canvas");
        maskCanvas.width = W;
        maskCanvas.height = H;
        const mctx = maskCanvas.getContext("2d");

        if (mctx) {
          const triCount = index ? Math.floor(index.count / 3) : Math.floor(posAttr.count / 3);
          mctx.fillStyle = baseHairRgb;
          mctx.strokeStyle = baseHairRgb;
          mctx.lineWidth = 2.5;
          mctx.lineJoin = "round";

          for (let t = 0; t < triCount; t++) {
            const i0 = index ? index.getX(t * 3) : t * 3;
            const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
            const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;

            const tx = (posAttr.getX(i0) + posAttr.getX(i1) + posAttr.getX(i2)) / 3;
            const ty = (posAttr.getY(i0) + posAttr.getY(i1) + posAttr.getY(i2)) / 3;
            const tz = (posAttr.getZ(i0) + posAttr.getZ(i1) + posAttr.getZ(i2)) / 3;

            const dy = ty - noseTipY;
            const dz = tz - noseTipZ;
            const absX = Math.abs(tx);

            // Keep outer ears clean skin while filling cheek-to-sideburn zone right in front of ears
            if (absX > 0.071 && dz < -0.102) continue;

            // Clear only the pink lip opening so chin below -0.038 stays 100% covered
            const inLipClearZone = absX < 0.022 && dy <= -0.027 && dy >= -0.038 && dz > -0.042;
            if (inLipClearZone) continue;

            const inMustache =
              enableMustache &&
              absX < 0.033 &&
              dy >= -0.027 &&
              dy <= -0.011 &&
              dz > -0.042;

            // Connect mustache corners smoothly around mouth, fill center soul patch & solid chin,
            // and sweep cleanly up along jaw/cheek into ear-level sideburns (dy up to +0.024)
            const inMouthCornerBridge = enableBeard && absX >= 0.021 && absX <= 0.039 && dy <= -0.02 && dy >= -0.045;
            const inSoulPatch = enableBeard && absX < 0.013 && dy < -0.038 && dy >= -0.054 && dz > -0.048;
            const inSideburnBridge = enableBeard && absX >= 0.052 && absX <= 0.072 && dy <= 0.026 && dy >= -0.05 && dz >= -0.104 && dz <= -0.052;
            const cheekUpperLine =
              (density === "full" ? -0.025 : -0.03) + Math.min(0.046, Math.max(0, absX - 0.02) * 0.78);
            const inChinBody = enableBeard && absX < 0.056 && dy <= -0.038 && dy >= -0.115 && dz > -0.098;
            const inJawBeard =
              enableBeard &&
              ((dz > -0.102 && dy > -0.115 && dy < cheekUpperLine) ||
                inMouthCornerBridge ||
                inSoulPatch ||
                inSideburnBridge ||
                inChinBody);

            if (!inMustache && !inJawBeard) continue;

            const u0 = uvAttr.getX(i0) * W;
            const v0 = (sourceTex.flipY ? 1 - uvAttr.getY(i0) : uvAttr.getY(i0)) * H;
            const u1 = uvAttr.getX(i1) * W;
            const v1 = (sourceTex.flipY ? 1 - uvAttr.getY(i1) : uvAttr.getY(i1)) * H;
            const u2 = uvAttr.getX(i2) * W;
            const v2 = (sourceTex.flipY ? 1 - uvAttr.getY(i2) : uvAttr.getY(i2)) * H;

            mctx.beginPath();
            mctx.moveTo(u0, v0);
            mctx.lineTo(u1, v1);
            mctx.lineTo(u2, v2);
            mctx.closePath();
            mctx.fill();
            mctx.stroke();
          }

          // Subtle fine hair-strand stipple inside mask so beard looks textured and full
          mctx.save();
          mctx.globalCompositeOperation = "source-atop";
          mctx.fillStyle = darkHairRgb;
          for (let s = 0; s < 2200; s++) {
            const sx = ((s * 73) % (W - 4)) + 2;
            const sy = ((s * 137) % (H - 4)) + 2;
            mctx.fillRect(sx, sy, 1.5, 2.5);
          }
          mctx.restore();

          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.filter = "blur(2.4px)";
          ctx.drawImage(maskCanvas, 0, 0);
          ctx.restore();
        }
      }
    }

    const customTex = new THREE.CanvasTexture(canvas);
    customTex.colorSpace = THREE.SRGBColorSpace;
    customTex.flipY = sourceTex.flipY;
    customTex.anisotropy = 4;
    customTex.needsUpdate = true;
    return customTex;
  } catch {
    return null;
  }
}

const FALLBACK_EXPR_WEIGHTS: Record<PredictedExpression, Record<string, number>> = {
  neutral: {},
  happy: { mouthSmileLeft: 0.72, mouthSmileRight: 0.72, cheekSquintLeft: 0.45, cheekSquintRight: 0.45, jawOpen: 0.12 },
  sad: { mouthFrownLeft: 0.7, mouthFrownRight: 0.7, browInnerUp: 0.68 },
  angry: { browDownLeft: 0.78, browDownRight: 0.78, eyeSquintLeft: 0.42, eyeSquintRight: 0.42, mouthFrownLeft: 0.45 },
  surprise: { browInnerUp: 0.78, browOuterUpLeft: 0.72, browOuterUpRight: 0.72, eyeWideLeft: 0.78, eyeWideRight: 0.78, jawOpen: 0.56 },
  fear: { browInnerUp: 0.78, eyeWideLeft: 0.75, eyeWideRight: 0.75, mouthStretchLeft: 0.55, mouthStretchRight: 0.55, jawOpen: 0.34 },
  disgust: { noseSneerLeft: 0.75, noseSneerRight: 0.75, mouthUpperUpLeft: 0.55, browDownLeft: 0.52, browDownRight: 0.52 },
  uncertain: { browInnerUp: 0.2, mouthPressLeft: 0.12, mouthPressRight: 0.12 },
};

export const RealisticGlbAvatar: React.FC<RealisticGlbAvatarProps> = ({
  glbUrl,
  liveReactionGetter,
  expression = "neutral",
  appearance,
  gender = "male",
  showBeard,
  showGlasses = false,
  onMorphVerified,
  className = "",
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const loadedRootRef = useRef<THREE.Object3D | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const headFocusRef = useRef<THREE.Vector3>(new THREE.Vector3(0, 1.525, 0));

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [morphReport, setMorphReport] = useState<MorphTargetVerificationReport | null>(null);
  const [animFps, setAnimFps] = useState(0);
  const [exportingFmt, setExportingFmt] = useState<"glb" | "gltf" | null>(null);

  const stateRef = useRef({ liveReactionGetter, expression });
  useEffect(() => {
    stateRef.current = { liveReactionGetter, expression };
  }, [liveReactionGetter, expression]);

  const appearanceRef = useRef(appearance);
  useEffect(() => {
    appearanceRef.current = appearance;
  }, [appearance]);

  const genderRef = useRef(gender);
  useEffect(() => {
    genderRef.current = gender;
  }, [gender]);

  const showBeardRef = useRef(showBeard);
  useEffect(() => {
    showBeardRef.current = showBeard;
  }, [showBeard]);

  const showGlassesRef = useRef(showGlasses);
  const glassesGroupRef = useRef<THREE.Group | null>(null);
  useEffect(() => {
    showGlassesRef.current = showGlasses;
    if (glassesGroupRef.current) {
      glassesGroupRef.current.visible = showGlasses;
    }
  }, [showGlasses]);

  const onMorphVerifiedRef = useRef(onMorphVerified);
  useEffect(() => {
    onMorphVerifiedRef.current = onMorphVerified;
  }, [onMorphVerified]);

  const resetCamera = useCallback(() => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    const f = headFocusRef.current;
    if (!cam || !ctrl) return;
    ctrl.target.set(f.x, f.y, f.z);
    cam.position.set(f.x, f.y + 0.02, f.z + 0.72);
    ctrl.update();
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !glbUrl) return;

    setLoading(true);
    setErrorMsg(null);
    setMorphReport(null);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "default" });
    } catch {
      setErrorMsg("WebGL rendering context is unavailable on this browser.");
      setLoading(false);
      return;
    }

    const scene = new THREE.Scene();
    const width = Math.max(container.clientWidth, 300);
    const height = Math.max(container.clientHeight, 320);

    const camera = new THREE.PerspectiveCamera(29, width / height, 0.05, 50);
    camera.position.set(0, 1.54, 0.71);
    cameraRef.current = camera;

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.enablePan = false;
    controls.minAzimuthAngle = -Infinity;
    controls.maxAzimuthAngle = Infinity;
    controls.minDistance = 0.35;
    controls.maxDistance = 2.4;
    controls.minPolarAngle = Math.PI / 5;
    controls.maxPolarAngle = (4 * Math.PI) / 5;
    controlsRef.current = controls;

    // Balanced studio daylight preserves natural facial clarity without dark shadows
    const hemi = new THREE.HemisphereLight(0xffffff, 0xd4ddd7, 1.35);
    const key = new THREE.DirectionalLight(0xfffaf2, 0.52);
    key.position.set(0.8, 1.9, 2.2);
    const fill = new THREE.DirectionalLight(0xf2f7f4, 0.48);
    fill.position.set(-1.1, 1.3, 1.9);
    scene.add(hemi, key, fill);

    const morphMeshes: THREE.Mesh[] = [];
    let headBone: THREE.Object3D | null = null;
    let neckBone: THREE.Object3D | null = null;
    let leftEyeBone: THREE.Object3D | null = null;
    let rightEyeBone: THREE.Object3D | null = null;
    let baseHeadRot = new THREE.Euler();
    let baseNeckRot = new THREE.Euler();
    let disposed = false;

    const loader = new GLTFLoader();
    loader.load(
      glbUrl,
      (gltf) => {
        if (disposed) return;
        const avatarRoot = gltf.scene;
        loadedRootRef.current = avatarRoot;

        const verification = verifyAvatarMorphTargets(avatarRoot);
        setMorphReport(verification);
        onMorphVerifiedRef.current?.(verification);

        const ap = appearanceRef.current;
        const autoMaleBeard = genderRef.current !== "female" && Boolean(ap?.hasBeard);
        const autoMaleMustache = genderRef.current !== "female" && Boolean(ap?.hasMustache || ap?.hasBeard);
        const wantBeard = showBeardRef.current ?? autoMaleBeard;
        const wantMustache = showBeardRef.current ?? autoMaleMustache;

        avatarRoot.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.isMesh) {
            mesh.frustumCulled = false;
            if (mesh.morphTargetDictionary && mesh.morphTargetInfluences) {
              morphMeshes.push(mesh);
            }
            if (ap && mesh.material) {
              const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
              for (const mt of mats) {
                const std = mt as THREE.MeshStandardMaterial;
                if (!std.color) continue;
                const matName = (std.name || mesh.name || "").toLowerCase();
                if (mesh.name === "Wolf3D_Head" && std.map) {
                  const customSkin = buildPersonalizedHeadSkinTexture(
                    std.map,
                    mesh.geometry,
                    ap,
                    wantBeard,
                    wantMustache
                  );
                  if (customSkin) {
                    std.map = customSkin;
                    std.needsUpdate = true;
                  }
                } else if (matName.includes("wolf3d_glasses")) {
                  mesh.visible = showGlassesRef.current;
                } else if (matName.includes("hair")) {
                  const hairTint = new THREE.Color(
                    Math.max(30, ap.hairRgb[0] * 1.25) / 255,
                    Math.max(26, ap.hairRgb[1] * 1.25) / 255,
                    Math.max(26, ap.hairRgb[2] * 1.25) / 255
                  );
                  std.color.lerp(hairTint, 0.65);
                } else if (matName.includes("outfit_top") && ap.shirtRgb) {
                  const shirtRgb = ap.shirtRgb;
                  const luma = 0.299 * shirtRgb[0] + 0.587 * shirtRgb[1] + 0.114 * shirtRgb[2];
                  if (luma >= 10 && luma < 235) {
                    const shirtTint = new THREE.Color(
                      shirtRgb[0] / 255,
                      shirtRgb[1] / 255,
                      shirtRgb[2] / 255
                    );
                    std.color.lerp(shirtTint, 0.72);
                  }
                } else if (matName.includes("skin") || matName.includes("wolf3d_body") || matName.includes("avatarhead")) {
                  const skinTint = new THREE.Color(
                    Math.min(242, ap.skinRgb[0]) / 255,
                    Math.min(228, ap.skinRgb[1]) / 255,
                    Math.min(216, ap.skinRgb[2]) / 255
                  );
                  std.color.lerp(skinTint, 0.68);
                }
              }
            }
          }
          if (obj.name === "Head") {
            headBone = obj;
            if (ap) {
              const sx = THREE.MathUtils.clamp(0.9 + 0.18 * ap.faceWidthScale, 0.9, 1.18);
              const sy = THREE.MathUtils.clamp(0.95 + 0.07 * (ap.faceHeightScale ?? 1), 0.92, 1.07);
              obj.scale.set(sx, sy, 0.98 + 0.06 * (ap.faceWidthScale - 1));
            }
            baseHeadRot = obj.rotation.clone();
          } else if (obj.name === "Neck") {
            neckBone = obj;
            baseNeckRot = obj.rotation.clone();
          } else if (obj.name === "LeftEye") {
            leftEyeBone = obj;
          } else if (obj.name === "RightEye") {
            rightEyeBone = obj;
          } else if (obj.name === "LeftArm" && Math.abs(obj.rotation.x) < 0.25 && Math.abs(obj.rotation.z) < 0.25) {
            obj.rotation.x += 1.08;
          } else if (obj.name === "RightArm" && Math.abs(obj.rotation.x) < 0.25 && Math.abs(obj.rotation.z) < 0.25) {
            obj.rotation.x += 1.08;
          }
        });

        // Attach sleek toggleable glasses right onto Head in eye local space
        if (headBone && leftEyeBone && rightEyeBone) {
          const gGroup = new THREE.Group();
          gGroup.name = "ElyraGlasses";
          const le = (leftEyeBone as THREE.Object3D).position;
          const re = (rightEyeBone as THREE.Object3D).position;
          const midX = (le.x + re.x) * 0.5;
          const midY = (le.y + re.y) * 0.5;
          const frameZ = Math.max(le.z, re.z) + 0.032;
          const eyeHalfDist = Math.max(0.028, Math.abs(le.x - re.x) * 0.5);

          const frameMat = new THREE.MeshStandardMaterial({ color: 0x1a1e24, roughness: 0.28, metalness: 0.72 });
          const lensMat = new THREE.MeshPhysicalMaterial({
            color: 0xdff2ea,
            transparent: true,
            opacity: 0.14,
            roughness: 0.05,
            clearcoat: 1.0,
          });
          for (const side of [-1, 1]) {
            const rim = new THREE.Mesh(new THREE.TorusGeometry(0.021, 0.002, 10, 28), frameMat);
            rim.scale.set(1.16, 0.9, 1);
            rim.position.set(midX + side * eyeHalfDist, midY, frameZ);
            gGroup.add(rim);
            const lens = new THREE.Mesh(new THREE.CircleGeometry(0.02, 24), lensMat);
            lens.scale.set(1.14, 0.88, 1);
            lens.position.set(midX + side * eyeHalfDist, midY, frameZ - 0.001);
            gGroup.add(lens);
            const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.0015, 0.0014, 0.088, 8), frameMat);
            arm.rotation.x = Math.PI / 2;
            arm.position.set(midX + side * (eyeHalfDist + 0.024), midY + 0.003, frameZ - 0.044);
            gGroup.add(arm);
          }
          const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.0016, 0.0016, eyeHalfDist * 0.58, 8), frameMat);
          bridge.rotation.z = Math.PI / 2;
          bridge.position.set(midX, midY + 0.003, frameZ);
          gGroup.add(bridge);
          gGroup.visible = showGlassesRef.current;
          glassesGroupRef.current = gGroup;
          (headBone as THREE.Object3D).add(gGroup);
        }

        scene.add(avatarRoot);
        avatarRoot.updateMatrixWorld(true);

        if (leftEyeBone && rightEyeBone) {
          const lp = new THREE.Vector3();
          const rp = new THREE.Vector3();
          (leftEyeBone as THREE.Object3D).getWorldPosition(lp);
          (rightEyeBone as THREE.Object3D).getWorldPosition(rp);
          const mid = lp.add(rp).multiplyScalar(0.5);
          headFocusRef.current.set(mid.x, mid.y - 0.055, mid.z - 0.02);
        } else if (headBone) {
          const wp = new THREE.Vector3();
          (headBone as THREE.Object3D).getWorldPosition(wp);
          headFocusRef.current.set(wp.x, wp.y + 0.02, wp.z);
        } else {
          const box = new THREE.Box3().setFromObject(avatarRoot);
          const s = new THREE.Vector3();
          box.getSize(s);
          headFocusRef.current.set(0, box.min.y + s.y * 0.85, 0);
        }
        resetCamera();
        setLoading(false);
      },
      undefined,
      (err) => {
        if (!disposed) {
          setErrorMsg(err instanceof Error ? err.message : "Failed to load rigged GLB avatar.");
          setLoading(false);
        }
      }
    );

    const smoothedWeights: Record<string, number> = {};
    let curPitch = 0;
    let curYaw = 0;
    let curRoll = 0;
    let lastTime = performance.now();
    let fpsFrames = 0;
    let fpsLastUpdate = performance.now();
    let animId = 0;

    const animate = (now: number) => {
      if (disposed) return;
      animId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const { liveReactionGetter: getLive, expression: curExpr } = stateRef.current;
      const live = getLive?.() ?? null;
      const fallbackWeights = FALLBACK_EXPR_WEIGHTS[curExpr] || {};

      // Smoothly map all MediaPipe 52 blendshape coefficients to GLB morphTargetInfluences
      for (const mesh of morphMeshes) {
        const dict = mesh.morphTargetDictionary;
        const inf = mesh.morphTargetInfluences;
        if (!dict || !inf) continue;

        for (const [name, idx] of Object.entries(dict)) {
          const goal = live
            ? (live.blendshapes[name] ?? 0)
            : (fallbackWeights[name] ?? 0);
          const prev = smoothedWeights[name] ?? 0;
          const next = THREE.MathUtils.damp(prev, Math.max(0, Math.min(1, goal)), 16, dt);
          smoothedWeights[name] = next;
          inf[idx] = next;
        }
      }

      // Apply smoothed Facial Transformation Matrix rotation to 3D Head / Neck
      const goalPitch = live ? live.headPitch : 0;
      const goalYaw = live ? live.headYaw : 0;
      const goalRoll = live ? live.headRoll : 0;

      curPitch = THREE.MathUtils.damp(curPitch, goalPitch, 11, dt);
      curYaw = THREE.MathUtils.damp(curYaw, goalYaw, 11, dt);
      curRoll = THREE.MathUtils.damp(curRoll, goalRoll, 11, dt);

      if (headBone) {
        headBone.rotation.set(
          baseHeadRot.x + curPitch,
          baseHeadRot.y + curYaw,
          baseHeadRot.z + curRoll
        );
      }
      if (neckBone) {
        neckBone.rotation.set(
          baseNeckRot.x + curPitch * 0.25,
          baseNeckRot.y + curYaw * 0.25,
          baseNeckRot.z + curRoll * 0.25
        );
      }

      controls.update();
      renderer.render(scene, camera);

      fpsFrames += 1;
      const fpsElapsed = now - fpsLastUpdate;
      if (fpsElapsed >= 500) {
        setAnimFps(Math.round((fpsFrames * 1000) / fpsElapsed));
        fpsFrames = 0;
        fpsLastUpdate = now;
      }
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
      loadedRootRef.current = null;
      controlsRef.current = null;
      cameraRef.current = null;
      cancelAnimationFrame(animId);
      resizeObserver.disconnect();
      controls.dispose();
      scene.traverse((obj) => {
        const m = obj as THREE.Mesh;
        m.geometry?.dispose();
        if (m.material) {
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          mats.forEach((mt) => mt.dispose());
        }
      });
      try {
        renderer.forceContextLoss();
      } catch {
        // Ignore
      }
      renderer.dispose();
    };
  }, [glbUrl, resetCamera, showBeard]);

  const handleExport = async (format: "glb" | "gltf") => {
    setExportingFmt(format);
    setErrorMsg(null);
    try {
      if (!loadedRootRef.current) {
        if (format === "glb") {
          const res = await fetch(glbUrl);
          const blob = await res.blob();
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = "elyra-personalized-avatar.glb";
          document.body.appendChild(a);
          a.click();
          a.remove();
          URL.revokeObjectURL(url);
          return;
        }
        throw new Error("Wait for the 3D avatar to load before exporting glTF.");
      }
      const exporter = new GLTFExporter();
      const serialized = await new Promise<ArrayBuffer | Record<string, unknown>>((resolve, reject) => {
        exporter.parse(
          loadedRootRef.current!,
          (res) => resolve(res as ArrayBuffer | Record<string, unknown>),
          (err) => reject(err instanceof Error ? err : new Error("Avatar serialization failed.")),
          { binary: format === "glb" }
        );
      });
      const blob =
        serialized instanceof ArrayBuffer
          ? new Blob([serialized], { type: "model/gltf-binary" })
          : new Blob([JSON.stringify(serialized, null, 2)], { type: "model/gltf+json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = format === "glb" ? "elyra-personalized-avatar.glb" : "elyra-personalized-avatar.gltf";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Export failed.");
    } finally {
      setExportingFmt(null);
    }
  };

  return (
    <div className={`space-y-2.5 ${className}`}>
      <div className="relative h-80 rounded-[20px] bg-gradient-to-b from-[#EEF5F0] to-[#DCE8DF] border border-[#12261A]/10 overflow-hidden">
        <div
          ref={containerRef}
          className="w-full h-full cursor-grab active:cursor-grabbing"
          aria-label="Realistic 3D ARKit-rigged facial avatar viewport"
        />

        {loading && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#EEF5F0]/80 text-xs text-[#506658]">
            <Loader2 className="h-6 w-6 animate-spin text-[#4D7326]" />
            <span>Loading Rigged 3D Head &amp; Verifying ARKit Morphs...</span>
          </div>
        )}

        {errorMsg && (
          <div className="absolute inset-x-3 bottom-3 rounded-xl bg-red-50/95 border border-red-200 p-2.5 text-[11px] text-red-700 flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Live Telemetry & ARKit Morph Verification Pills */}
        {!loading && !errorMsg && (
          <>
            <div className="pointer-events-none absolute top-2.5 left-2.5 liquid-capsule px-2.5 py-1 text-[10px] font-medium text-[#12261A] flex items-center gap-1.5">
              {morphReport?.valid ? (
                <>
                  <CheckCircle2 className="h-3 w-3 text-[#4D7326]" />
                  <span>{morphReport.totalMorphTargets} ARKit Morphs Verified</span>
                </>
              ) : (
                <>
                  <AlertTriangle className="h-3 w-3 text-amber-600" />
                  <span>Missing ARKit Morphs</span>
                </>
              )}
            </div>
            <div className="pointer-events-none absolute top-2.5 right-2.5 liquid-capsule px-2.5 py-1 text-[10px] font-mono text-[#12261A]">
              {animFps} FPS
            </div>
          </>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <button
          type="button"
          onClick={resetCamera}
          className="liquid-capsule px-2.5 py-1 text-[#12261A] inline-flex items-center gap-1"
        >
          <RotateCcw className="h-3 w-3" />
          <span>Reset 3D View</span>
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={loading || exportingFmt !== null}
            onClick={() => void handleExport("glb")}
            className="rounded-full border border-[#4D7326] bg-[#4D7326] hover:bg-[#3B5C1B] text-white px-3 py-1 font-semibold inline-flex items-center gap-1 disabled:opacity-50"
          >
            {exportingFmt === "glb" ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Download className="h-3 w-3" />
            )}
            <span>Export .GLB</span>
          </button>
          <button
            type="button"
            disabled={loading || exportingFmt !== null}
            onClick={() => void handleExport("gltf")}
            className="liquid-capsule px-3 py-1 font-semibold text-[#12261A] inline-flex items-center gap-1 disabled:opacity-50"
          >
            {exportingFmt === "gltf" ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Download className="h-3 w-3" />
            )}
            <span>Export .glTF</span>
          </button>
        </div>
      </div>
    </div>
  );
};
