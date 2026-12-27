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
  onMorphVerified?: (report: MorphTargetVerificationReport) => void;
  className?: string;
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
                if (matName.includes("hair")) {
                  const hairTint = new THREE.Color(
                    Math.max(40, ap.hairRgb[0] * 1.45) / 255,
                    Math.max(35, ap.hairRgb[1] * 1.45) / 255,
                    Math.max(35, ap.hairRgb[2] * 1.45) / 255
                  );
                  std.color.lerp(hairTint, 0.45);
                } else if (matName.includes("outfit_top") && ap.shirtRgb) {
                  const shirtRgb = ap.shirtRgb;
                  const luma = 0.299 * shirtRgb[0] + 0.587 * shirtRgb[1] + 0.114 * shirtRgb[2];
                  if (luma > 35 && luma < 220) {
                    const shirtTint = new THREE.Color(
                      shirtRgb[0] / 255,
                      shirtRgb[1] / 255,
                      shirtRgb[2] / 255
                    );
                    std.color.lerp(shirtTint, 0.55);
                  }
                } else if (matName.includes("skin") || matName.includes("avatarhead")) {
                  const skinTint = new THREE.Color(
                    Math.min(255, ap.skinRgb[0] + 35) / 255,
                    Math.min(245, ap.skinRgb[1] + 28) / 255,
                    Math.min(235, ap.skinRgb[2] + 22) / 255
                  );
                  std.color.lerp(skinTint, 0.28);
                }
              }
            }
          }
          if (obj.name === "Head") {
            headBone = obj;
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
  }, [glbUrl, resetCamera]);

  const handleExport = async (format: "glb" | "gltf") => {
    setExportingFmt(format);
    setErrorMsg(null);
    try {
      if (format === "glb") {
        const res = await fetch(glbUrl);
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "elyra-realistic-avatar.glb";
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      } else {
        if (!loadedRootRef.current) {
          throw new Error("Wait for the 3D avatar to load before exporting glTF.");
        }
        const exporter = new GLTFExporter();
        const json = await new Promise<Record<string, unknown>>((resolve, reject) => {
          exporter.parse(
            loadedRootRef.current!,
            (res) => resolve(res as Record<string, unknown>),
            (err) => reject(err instanceof Error ? err : new Error("glTF serialization failed.")),
            { binary: false }
          );
        });
        const blob = new Blob([JSON.stringify(json, null, 2)], { type: "model/gltf+json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "elyra-realistic-avatar.gltf";
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      }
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
