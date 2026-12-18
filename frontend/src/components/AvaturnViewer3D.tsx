import React, { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import {
  AlertTriangle,
  Download,
  Loader2,
  Maximize2,
  RotateCw,
  User,
} from "lucide-react";
import type { PredictedExpression } from "../types/elyra";
import type { LiveFaceReaction } from "../hooks/useFaceTracking";
import { api } from "../services/apiClient";

export interface AvaturnViewer3DProps {
  modelUrl: string;
  urlType?: "dataURL" | "httpURL";
  avatarId?: string;
  supportsFaceAnimations?: boolean;
  expression?: PredictedExpression;
  liveReactionGetter?: () => LiveFaceReaction | null;
  className?: string;
}

const EXPRESSION_MORPHS: Record<PredictedExpression, Record<string, number>> = {
  neutral: { mouthSmileLeft: 0.08, mouthSmileRight: 0.08 },
  happy: { mouthSmileLeft: 0.85, mouthSmileRight: 0.85, cheekSquintLeft: 0.55, cheekSquintRight: 0.55, jawOpen: 0.14 },
  sad: { mouthFrownLeft: 0.78, mouthFrownRight: 0.78, browInnerUp: 0.72 },
  angry: { browDownLeft: 0.86, browDownRight: 0.86, eyeSquintLeft: 0.45, eyeSquintRight: 0.45, mouthFrownLeft: 0.5 },
  surprise: { browInnerUp: 0.85, browOuterUpLeft: 0.8, browOuterUpRight: 0.8, eyeWideLeft: 0.85, eyeWideRight: 0.85, jawOpen: 0.62 },
  fear: { browInnerUp: 0.84, eyeWideLeft: 0.84, eyeWideRight: 0.84, mouthStretchLeft: 0.58, mouthStretchRight: 0.58, jawOpen: 0.36 },
  disgust: { noseSneerLeft: 0.85, noseSneerRight: 0.85, mouthUpperUpLeft: 0.6, browDownLeft: 0.55, browDownRight: 0.55 },
  uncertain: { browInnerUp: 0.22, mouthPressLeft: 0.15, mouthPressRight: 0.15 },
};

function resolveLoadableGlbUrl(url: string, urlType?: "dataURL" | "httpURL"): string {
  if (!url) return "";
  if (urlType === "dataURL" || url.startsWith("data:") || url.startsWith("blob:") || url.startsWith("/")) {
    return url;
  }
  return api.avaturn.proxyGlbUrl(url);
}

export const AvaturnViewer3D: React.FC<AvaturnViewer3DProps> = ({
  modelUrl,
  urlType,
  avatarId,
  supportsFaceAnimations = true,
  expression = "neutral",
  liveReactionGetter,
  className = "",
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneGroupRef = useRef<THREE.Object3D | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const boundsRef = useRef<{ centerY: number; headY: number; height: number } | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [autoRotate, setAutoRotate] = useState(true);
  const [viewMode, setViewMode] = useState<"full" | "portrait">("portrait");
  const [exportingFormat, setExportingFormat] = useState<"glb" | "gltf" | null>(null);

  const stateRef = useRef({ expression, liveReactionGetter, autoRotate, supportsFaceAnimations });
  useEffect(() => {
    stateRef.current = { expression, liveReactionGetter, autoRotate, supportsFaceAnimations };
  }, [expression, liveReactionGetter, autoRotate, supportsFaceAnimations]);

  const applyCameraFraming = useCallback((mode: "full" | "portrait") => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    const b = boundsRef.current;
    if (!cam || !ctrl || !b) return;
    if (mode === "portrait") {
      ctrl.target.set(0, b.headY, 0);
      cam.position.set(0, b.headY + 0.04, 0.72);
    } else {
      ctrl.target.set(0, b.centerY, 0);
      cam.position.set(0, b.centerY + 0.12, Math.max(1.8, b.height * 1.45));
    }
    ctrl.update();
  }, []);

  useEffect(() => {
    applyCameraFraming(viewMode);
  }, [viewMode, applyCameraFraming]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !modelUrl) return;

    setLoading(true);
    setLoadError(null);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "default" });
    } catch {
      setLoadError("WebGL 3D rendering context could not be initialized on this device.");
      setLoading(false);
      return;
    }

    const scene = new THREE.Scene();
    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 360);

    const camera = new THREE.PerspectiveCamera(32, width / height, 0.05, 50);
    camera.position.set(0, 1.55, 0.85);
    cameraRef.current = camera;

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    // Full 360-degree interactive orbit controls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.enablePan = false;
    controls.minDistance = 0.38;
    controls.maxDistance = 4.2;
    controls.minAzimuthAngle = -Infinity;
    controls.maxAzimuthAngle = Infinity;
    controls.minPolarAngle = Math.PI / 6;
    controls.maxPolarAngle = (5 * Math.PI) / 6;
    controls.autoRotateSpeed = 1.4;
    controlsRef.current = controls;

    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x3b4940, 1.25);
    const keyLight = new THREE.DirectionalLight(0xfff7ee, 1.55);
    keyLight.position.set(1.6, 2.8, 2.4);
    const fillLight = new THREE.DirectionalLight(0xe0eee5, 0.95);
    fillLight.position.set(-1.8, 1.6, 1.8);
    const backRim = new THREE.DirectionalLight(0xa3c07a, 0.85);
    backRim.position.set(0, 2.2, -2.4);
    scene.add(hemiLight, keyLight, fillLight, backRim);

    const morphMeshes: THREE.Mesh[] = [];
    let disposed = false;

    const loader = new GLTFLoader();
    const resolvedSrc = resolveLoadableGlbUrl(modelUrl, urlType);

    loader.load(
      resolvedSrc,
      (gltf) => {
        if (disposed) return;
        const avatarRoot = gltf.scene;
        sceneGroupRef.current = avatarRoot;

        avatarRoot.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.isMesh) {
            mesh.frustumCulled = false;
            if (mesh.morphTargetDictionary && mesh.morphTargetInfluences) {
              morphMeshes.push(mesh);
            }
          }
        });

        scene.add(avatarRoot);
        avatarRoot.updateMatrixWorld(true);

        const box = new THREE.Box3().setFromObject(avatarRoot);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        const headY = box.min.y + size.y * 0.87;
        boundsRef.current = {
          centerY: center.y,
          headY,
          height: Math.max(size.y, 1.2),
        };
        applyCameraFraming(viewMode);
        setLoading(false);
      },
      undefined,
      (err) => {
        if (!disposed) {
          const msg = err instanceof Error ? err.message : "Unable to load exported Avaturn 3D GLB model.";
          setLoadError(msg);
          setLoading(false);
        }
      }
    );

    const curWeights: Record<string, number> = {};
    let lastTime = performance.now();
    let animId = 0;

    const animate = (now: number) => {
      if (disposed) return;
      animId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const {
        expression: expr,
        liveReactionGetter: getLive,
        autoRotate: rotateFlag,
        supportsFaceAnimations: canAnimate,
      } = stateRef.current;

      controls.autoRotate = rotateFlag;

      if (canAnimate && morphMeshes.length > 0) {
        const target = EXPRESSION_MORPHS[expr] || EXPRESSION_MORPHS.neutral;
        const live = getLive?.() ?? null;
        for (const mesh of morphMeshes) {
          const dict = mesh.morphTargetDictionary;
          const influences = mesh.morphTargetInfluences;
          if (!dict || !influences) continue;
          for (const key of Object.keys(dict)) {
            const idx = dict[key];
            const goal = live?.blendshapes[key] ?? target[key] ?? 0;
            curWeights[key] = THREE.MathUtils.damp(curWeights[key] || 0, goal, 9, dt);
            influences[idx] = curWeights[key];
          }
        }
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
      sceneGroupRef.current = null;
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
          mats.forEach((mat) => mat.dispose());
        }
      });
      try {
        renderer.forceContextLoss();
      } catch {
        // Ignore context loss errors on unmount
      }
      renderer.dispose();
    };
  }, [modelUrl, urlType, applyCameraFraming]);

  const handleDownloadExport = async (format: "glb" | "gltf") => {
    const fileStem = avatarId ? `avaturn-avatar-${avatarId.slice(0, 8)}` : "avaturn-avatar";
    setExportingFormat(format);
    setLoadError(null);

    try {
      if (format === "glb") {
        const src = resolveLoadableGlbUrl(modelUrl, urlType);
        const res = await fetch(src);
        if (!res.ok) throw new Error(`Download failed (HTTP ${res.status})`);
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${fileStem}.glb`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      } else {
        if (!sceneGroupRef.current) {
          throw new Error("Wait for the 3D model to finish loading before exporting glTF.");
        }
        const exporter = new GLTFExporter();
        const gltfJson = await new Promise<Record<string, unknown>>((resolve, reject) => {
          exporter.parse(
            sceneGroupRef.current!,
            (res) => resolve(res as Record<string, unknown>),
            (err) => reject(err instanceof Error ? err : new Error("glTF serialization failed")),
            { binary: false }
          );
        });
        const blob = new Blob([JSON.stringify(gltfJson, null, 2)], {
          type: "model/gltf+json",
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${fileStem}.gltf`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to export 3D avatar file.");
    } finally {
      setExportingFormat(null);
    }
  };

  return (
    <div className={`space-y-3 ${className}`}>
      <div className="relative h-[400px] rounded-[22px] bg-gradient-to-b from-[#EEF5F0] to-[#DCE8DF] border border-[#12261A]/10 overflow-hidden">
        <div
          ref={containerRef}
          className="w-full h-full cursor-grab active:cursor-grabbing"
          aria-label="Interactive 360-degree Avaturn 3D avatar preview"
        />

        {loading && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#EEF5F0]/80 text-xs text-[#506658]">
            <Loader2 className="h-6 w-6 animate-spin text-[#4D7326]" />
            <span>Loading exported Avaturn 3D model in Three.js...</span>
          </div>
        )}

        {loadError && (
          <div className="absolute inset-x-4 bottom-4 rounded-2xl bg-red-50/95 border border-red-200 p-3 text-xs text-red-700 flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{loadError}</span>
          </div>
        )}

        {/* Top-left 360 badge */}
        <div className="pointer-events-none absolute top-3 left-3 liquid-capsule px-3 py-1 text-[11px] font-medium text-[#12261A] flex items-center gap-1.5">
          <RotateCw className="h-3 w-3 text-[#4D7326]" />
          <span>360° Interactive Drag Preview</span>
        </div>

        {/* Top-right view controls */}
        <div className="absolute top-3 right-3 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setViewMode((v) => (v === "portrait" ? "full" : "portrait"))}
            className="liquid-capsule px-2.5 py-1 text-[11px] font-medium text-[#12261A] flex items-center gap-1"
            title="Switch between face close-up and full body view"
          >
            {viewMode === "portrait" ? (
              <>
                <Maximize2 className="h-3 w-3" />
                <span>Full Body</span>
              </>
            ) : (
              <>
                <User className="h-3 w-3" />
                <span>Face Close-Up</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => setAutoRotate((r) => !r)}
            className={`liquid-capsule px-2.5 py-1 text-[11px] font-medium ${
              autoRotate ? "border-[#4D7326] text-[#12261A]" : "text-[#506658]"
            }`}
          >
            Auto-Rotate: {autoRotate ? "On" : "Off"}
          </button>
        </div>
      </div>

      {/* GLB / glTF Export Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="text-xs text-[#506658]">
          {avatarId ? (
            <span>
              Avaturn Model ID: <code className="text-[#12261A] font-mono">{avatarId.slice(0, 12)}</code>
            </span>
          ) : (
            <span>Ready for 3D export</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={loading || exportingFormat !== null}
            onClick={() => void handleDownloadExport("glb")}
            className="rounded-full border border-[#4D7326] bg-[#4D7326] hover:bg-[#3B5C1B] text-white px-4 py-1.5 text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-colors disabled:opacity-50"
          >
            {exportingFormat === "glb" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            <span>Export .GLB</span>
          </button>
          <button
            type="button"
            disabled={loading || exportingFormat !== null}
            onClick={() => void handleDownloadExport("gltf")}
            className="liquid-capsule border-[#12261A]/20 text-[#12261A] px-4 py-1.5 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
          >
            {exportingFormat === "gltf" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            <span>Export .glTF</span>
          </button>
        </div>
      </div>
    </div>
  );
};
