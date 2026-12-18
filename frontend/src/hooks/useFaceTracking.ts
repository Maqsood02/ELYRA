import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { FaceLandmarker, FilesetResolver } from "@mediapipe/tasks-vision";
import { canUseWebGL, getConfiguredFaceApi, isFaceApiCpuMode } from "../services/faceScanner";

export interface TrackedFace {
  trackId: number;
  // Normalized [0..1] coordinates in original video frame space
  box: { x: number; y: number; width: number; height: number };
  landmarks: Array<{ x: number; y: number; z?: number }>;
  landmarks68?: Array<{ x: number; y: number }>;
  // Display-space horizontal yaw ratio: < -0.14 = turning left, > 0.14 = turning right
  yaw: number;
}

export interface LiveFaceReaction {
  blendshapes: Record<string, number>;
  headPitch: number;
  headYaw: number;
  headRoll: number;
  landmarksCount?: number;
  blendshapesCount?: number;
  hasTransformMatrix?: boolean;
}

export interface TrackingTelemetry {
  fps: number;
  landmarksCount: number;
  blendshapesCount: number;
  hasTransformMatrix: boolean;
}

const FACE_OVAL_PATH = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378,
  400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21,
  54, 103, 67, 109, 10,
];
const LEFT_BROW_PATH = [70, 63, 105, 66, 107];
const RIGHT_BROW_PATH = [336, 296, 334, 293, 300];
const NOSE_BRIDGE_PATH = [168, 6, 197, 195, 5, 4, 1];
const LIPS_OUTER_PATH = [
  61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37,
  39, 40, 185, 61,
];
const LEFT_EYE_PATH = [33, 160, 158, 133, 153, 144, 33];
const RIGHT_EYE_PATH = [362, 385, 387, 263, 373, 380, 362];

function computeDisplayYaw(
  lms: Array<{ x: number; y: number }>,
  mirrored: boolean
): number {
  if (lms.length <= 454) return 0;
  const leftEdge = lms[234];
  const rightEdge = lms[454];
  const nose = lms[1];
  const faceW = Math.max(0.02, Math.abs(rightEdge.x - leftEdge.x));
  const midX = (leftEdge.x + rightEdge.x) / 2;
  const rawYaw = (nose.x - midX) / (faceW * 0.5);
  return mirrored ? -rawYaw : rawYaw;
}

interface UseFaceTrackingOptions {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  overlayCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  active: boolean;
  mirrored: boolean;
  scanningMode?: boolean;
}

export function useFaceTracking({
  videoRef,
  overlayCanvasRef,
  active,
  mirrored,
  scanningMode = false,
}: UseFaceTrackingOptions) {
  const [faces, setFaces] = useState<TrackedFace[]>([]);
  const [selectedTrackId, setSelectedTrackId] = useState<number | null>(null);
  const [landmarkerReady, setLandmarkerReady] = useState(false);
  const [trackerWarning, setTrackerWarning] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<TrackingTelemetry>({
    fps: 0,
    landmarksCount: 0,
    blendshapesCount: 0,
    hasTransformMatrix: false,
  });

  const landmarkerRef = useRef<FaceLandmarker | null>(null);
  const fpsCounterRef = useRef({ frames: 0, lastUpdate: performance.now() });
  const tempMat4Ref = useRef(new THREE.Matrix4());
  const tempEulerRef = useRef(new THREE.Euler(0, 0, 0, "YXZ"));
  const mpCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const mpContextLostRef = useRef(false);
  const reinitAttemptsRef = useRef(0);
  const lastDetectTsRef = useRef(0);
  const fallbackBusyRef = useRef(false);
  const lastFallbackRunRef = useRef(0);
  const faceApiRef = useRef<typeof import("@vladmandic/face-api") | null>(null);
  const faceApiReadyRef = useRef(false);
  const fallbackCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cropCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const prevCentroidsRef = useRef<Array<{ id: number; cx: number; cy: number; lastSeenMs: number }>>([]);
  const nextIdRef = useRef(1);
  const selectedIdRef = useRef<number | null>(null);
  const latestFacesRef = useRef<TrackedFace[]>([]);
  const latestReactionRef = useRef<LiveFaceReaction | null>(null);
  const scanningModeRef = useRef(scanningMode);

  useEffect(() => {
    selectedIdRef.current = selectedTrackId;
  }, [selectedTrackId]);

  useEffect(() => {
    scanningModeRef.current = scanningMode;
  }, [scanningMode]);

  useEffect(() => {
    let cancelled = false;
    let retryTimer = 0;

    async function initMediaPipe(isRetry = false) {
      try {
        if (!canUseWebGL()) {
          setLandmarkerReady(false);
          setTrackerWarning(null);
          return;
        }
        const vision = await FilesetResolver.forVisionTasks("/mediapipe/wasm");
        const mpCanvas = document.createElement("canvas");
        mpCanvas.width = 640;
        mpCanvas.height = 480;
        mpContextLostRef.current = false;

        const onLost = (e: Event) => {
          e.preventDefault();
          mpContextLostRef.current = true;
          try {
            landmarkerRef.current?.close();
          } catch {
            // Ignore close errors after context loss
          }
          landmarkerRef.current = null;
          setLandmarkerReady(false);
          if (!cancelled && reinitAttemptsRef.current < 1) {
            reinitAttemptsRef.current += 1;
            retryTimer = window.setTimeout(() => void initMediaPipe(true), 450);
          }
        };
        mpCanvas.addEventListener("webglcontextlost", onLost);
        mpCanvasRef.current = mpCanvas;

        const landmarker = await FaceLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: "/mediapipe/face_landmarker.task",
            delegate: "CPU",
          },
          canvas: mpCanvas,
          runningMode: "VIDEO",
          numFaces: 4,
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: true,
          minFaceDetectionConfidence: 0.45,
          minFacePresenceConfidence: 0.45,
          minTrackingConfidence: 0.45,
        });
        if (!cancelled && !mpContextLostRef.current) {
          landmarkerRef.current = landmarker;
          setLandmarkerReady(true);
          setTrackerWarning(null);
        } else {
          try {
            landmarker.close();
          } catch {
            // Ignore
          }
        }
      } catch {
        if (!cancelled) {
          setLandmarkerReady(false);
          setTrackerWarning(
            isRetry
              ? "Switched to CPU/WebGL backup face landmark tracker."
              : "Using backup face landmark tracker."
          );
        }
      }
    }

    const handleGlobalReinit = () => {
      if (!cancelled && !landmarkerRef.current && reinitAttemptsRef.current < 1) {
        reinitAttemptsRef.current += 1;
        retryTimer = window.setTimeout(() => void initMediaPipe(true), 450);
      }
    };
    window.addEventListener("elyra:mp-recover", handleGlobalReinit);

    void initMediaPipe(false);
    return () => {
      cancelled = true;
      window.clearTimeout(retryTimer);
      window.removeEventListener("elyra:mp-recover", handleGlobalReinit);
      try {
        landmarkerRef.current?.close();
      } catch {
        // Ignore WASM teardown error
      }
      landmarkerRef.current = null;
      mpCanvasRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!active) {
      setFaces([]);
      latestFacesRef.current = [];
      latestReactionRef.current = null;
      const canvas = overlayCanvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext("2d");
        ctx?.clearRect(0, 0, canvas.width, canvas.height);
      }
      return;
    }

    let rafId = 0;
    let lastVideoTime = -1;

    const assignTrackingIds = (
      rawFaces: Array<{
        box: TrackedFace["box"];
        landmarks: TrackedFace["landmarks"];
        landmarks68?: TrackedFace["landmarks68"];
        yaw: number;
      }>
    ): TrackedFace[] => {
      const nowMs = performance.now();
      const prev = prevCentroidsRef.current.filter((p) => nowMs - p.lastSeenMs < 2000);
      const usedPrev = new Set<number>();
      const tracked: TrackedFace[] = [];

      for (const raw of rawFaces) {
        const cx = raw.box.x + raw.box.width / 2;
        const cy = raw.box.y + raw.box.height / 2;
        let matchedId: number | null = null;
        let bestDist = 0.22 * 0.22;

        for (const p of prev) {
          if (usedPrev.has(p.id)) continue;
          const distSq = (p.cx - cx) ** 2 + (p.cy - cy) ** 2;
          if (distSq < bestDist) {
            bestDist = distSq;
            matchedId = p.id;
          }
        }
        if (matchedId === null) {
          matchedId = nextIdRef.current++;
        } else {
          usedPrev.add(matchedId);
        }
        tracked.push({
          trackId: matchedId,
          box: raw.box,
          landmarks: raw.landmarks,
          landmarks68: raw.landmarks68,
          yaw: raw.yaw,
        });
      }

      if (tracked.length > 0) {
        const updated = tracked.map((f) => ({
          id: f.trackId,
          cx: f.box.x + f.box.width / 2,
          cy: f.box.y + f.box.height / 2,
          lastSeenMs: nowMs,
        }));
        for (const p of prev) {
          if (!updated.some((u) => u.id === p.id)) updated.push(p);
        }
        prevCentroidsRef.current = updated;
      } else {
        prevCentroidsRef.current = prev;
      }
      return tracked;
    };

    const drawOverlay = (tracked: TrackedFace[]) => {
      const video = videoRef.current;
      const canvas = overlayCanvasRef.current;
      if (!video || !canvas) return;

      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.max(1, Math.round(rect.width * dpr));
      const targetH = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const vw = video.videoWidth;
      const vh = video.videoHeight;
      if (!vw || !vh) return;

      const containerAspect = canvas.width / canvas.height;
      const videoAspect = vw / vh;
      let renderW = canvas.width;
      let renderH = canvas.height;
      let offsetX = 0;
      let offsetY = 0;

      if (containerAspect > videoAspect) {
        renderW = canvas.width;
        renderH = canvas.width / videoAspect;
        offsetY = (canvas.height - renderH) / 2;
      } else {
        renderH = canvas.height;
        renderW = canvas.height * videoAspect;
        offsetX = (canvas.width - renderW) / 2;
      }

      const activeId =
        selectedIdRef.current && tracked.some((f) => f.trackId === selectedIdRef.current)
          ? selectedIdRef.current
          : tracked[0]?.trackId ?? null;

      const toScreen = (lm: { x: number; y: number }) => ({
        x: offsetX + (mirrored ? 1 - lm.x : lm.x) * renderW,
        y: offsetY + lm.y * renderH,
      });

      const drawPath = (lms: TrackedFace["landmarks"], indices: number[]) => {
        if (lms.length < 400) return;
        ctx.beginPath();
        indices.forEach((idx, i) => {
          const pt = toScreen(lms[idx]);
          if (i === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        });
        ctx.stroke();
      };

      for (const face of tracked) {
        const isSelected = face.trackId === activeId;
        const normX = mirrored ? 1 - (face.box.x + face.box.width) : face.box.x;
        const bx = offsetX + normX * renderW;
        const by = offsetY + face.box.y * renderH;
        const bw = face.box.width * renderW;
        const bh = face.box.height * renderH;

        const corner = Math.max(12, Math.min(bw, bh) * 0.22);
        ctx.strokeStyle = isSelected ? "rgba(180, 207, 120, 0.92)" : "rgba(245, 248, 242, 0.45)";
        ctx.lineWidth = (isSelected ? 2.4 : 1.5) * dpr;
        ctx.lineCap = "round";

        const drawCorner = (x1: number, y1: number, dx: number, dy: number) => {
          ctx.beginPath();
          ctx.moveTo(x1 + dx * corner, y1);
          ctx.lineTo(x1, y1);
          ctx.lineTo(x1, y1 + dy * corner);
          ctx.stroke();
        };

        drawCorner(bx, by, 1, 1);
        drawCorner(bx + bw, by, -1, 1);
        drawCorner(bx, by + bh, 1, -1);
        drawCorner(bx + bw, by + bh, -1, -1);

        ctx.fillStyle = isSelected ? "rgba(23, 59, 37, 0.82)" : "rgba(7, 20, 13, 0.65)";
        ctx.beginPath();
        ctx.roundRect(bx, Math.max(4, by - 26 * dpr), 74 * dpr, 20 * dpr, 10 * dpr);
        ctx.fill();
        ctx.fillStyle = "#F5F8F2";
        ctx.font = `${11 * dpr}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(`Face #${face.trackId}`, bx + 10 * dpr, Math.max(18 * dpr, by - 12 * dpr));

        // Draw full facial contour wireframe during scan, subtle landmark dots during live tracking
        if (isSelected && face.landmarks.length > 0) {
          if (scanningModeRef.current) {
            ctx.strokeStyle = "rgba(180, 207, 120, 0.65)";
            ctx.lineWidth = 1.4 * dpr;
            drawPath(face.landmarks, FACE_OVAL_PATH);
            drawPath(face.landmarks, LEFT_BROW_PATH);
            drawPath(face.landmarks, RIGHT_BROW_PATH);
            drawPath(face.landmarks, NOSE_BRIDGE_PATH);
            drawPath(face.landmarks, LIPS_OUTER_PATH);
            drawPath(face.landmarks, LEFT_EYE_PATH);
            drawPath(face.landmarks, RIGHT_EYE_PATH);
          }
          ctx.fillStyle = "rgba(245, 248, 242, 0.6)";
          for (let i = 0; i < face.landmarks.length; i += 8) {
            const pt = toScreen(face.landmarks[i]);
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, 1.35 * dpr, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    };

    const runFallbackFaceApi = async (video: HTMLVideoElement) => {
      const now = performance.now();
      const throttleMs = isFaceApiCpuMode() ? 450 : 180;
      if (fallbackBusyRef.current || now - lastFallbackRunRef.current < throttleMs) return;
      fallbackBusyRef.current = true;
      lastFallbackRunRef.current = now;
      try {
        if (!faceApiRef.current) {
          faceApiRef.current = await getConfiguredFaceApi();
        }
        const fa = faceApiRef.current;
        if (!faceApiReadyRef.current) {
          await Promise.all([
            fa.nets.tinyFaceDetector.loadFromUri("/models/face-api"),
            fa.nets.faceLandmark68TinyNet.loadFromUri("/models/face-api"),
          ]);
          faceApiReadyRef.current = true;
        }

        // Downscale camera frame to tiny 192px canvas so CPU backend runs in ~20ms without lagging UI
        if (!fallbackCanvasRef.current) {
          fallbackCanvasRef.current = document.createElement("canvas");
        }
        const vw = Math.max(1, video.videoWidth);
        const vh = Math.max(1, video.videoHeight);
        const sw = 192;
        const sh = Math.max(108, Math.round((sw / vw) * vh));
        const sc = fallbackCanvasRef.current;
        if (sc.width !== sw || sc.height !== sh) {
          sc.width = sw;
          sc.height = sh;
        }
        const sctx = sc.getContext("2d");
        if (!sctx) return;
        sctx.drawImage(video, 0, 0, sw, sh);

        const dets = await fa
          .detectAllFaces(
            sc,
            new fa.TinyFaceDetectorOptions({ inputSize: 160, scoreThreshold: 0.3 })
          )
          .withFaceLandmarks(true);

        const rawFaces = dets
          .map((d) => {
            const b = d.detection.box;
            const pts = d.landmarks.positions;
            const leftCheek = pts[0];
            const rightCheek = pts[16];
            const noseTip = pts[30];
            const faceW = Math.max(10, Math.abs(rightCheek.x - leftCheek.x));
            const midX = (leftCheek.x + rightCheek.x) * 0.5;
            const rawYaw = (noseTip.x - midX) / (faceW * 0.5);
            const yaw = mirrored ? -rawYaw : rawYaw;

            const padX = (b.width / sw) * 0.12;
            const padY = (b.height / sh) * 0.16;
            const x = Math.max(0, Math.min(0.95, b.x / sw - padX));
            const y = Math.max(0, Math.min(0.95, b.y / sh - padY));
            const width = Math.max(0.02, Math.min(1 - x, b.width / sw + padX * 2));
            const height = Math.max(0.02, Math.min(1 - y, b.height / sh + padY * 2));
            const norm68 = pts.map((p) => ({ x: p.x / sw, y: p.y / sh }));
            return {
              box: { x, y, width, height },
              landmarks: [] as TrackedFace["landmarks"],
              landmarks68: norm68,
              yaw,
              pts68: pts,
            };
          })
          .filter((f) => Number.isFinite(f.box.width) && Number.isFinite(f.box.height));

        const tracked = assignTrackingIds(
          rawFaces.map(({ box, landmarks, landmarks68, yaw }) => ({ box, landmarks, landmarks68, yaw }))
        );
        latestFacesRef.current = tracked;

        if (tracked.length > 0 && rawFaces[0]?.pts68?.length >= 68) {
          const pts = rawFaces[0].pts68;
          const faceW = Math.max(10, Math.abs(pts[16].x - pts[0].x));
          const mouthW = Math.hypot(pts[54].x - pts[48].x, pts[54].y - pts[48].y);
          const mouthH = Math.abs(pts[66].y - pts[62].y);
          const cornerAvgY = (pts[48].y + pts[54].y) * 0.5;
          const mouthMidY = (pts[62].y + pts[66].y) * 0.5;
          const cornerDelta = (mouthMidY - cornerAvgY) / faceW;
          const smileCue = Math.max(0, Math.min(1, (cornerDelta + 0.008) * 10));
          const frownCue = Math.max(0, Math.min(1, (-cornerDelta - 0.014) * 12));
          const jawCue = Math.max(0, Math.min(1, (mouthH / faceW - 0.03) * 5.2));
          const lEyeW = Math.max(4, Math.abs(pts[39].x - pts[36].x));
          const rEyeW = Math.max(4, Math.abs(pts[45].x - pts[42].x));
          const avgEyeRatio =
            (Math.abs(pts[41].y - pts[37].y) / lEyeW +
              Math.abs(pts[46].y - pts[44].y) / rEyeW) *
            0.5;
          const eyeWide = Math.max(0, Math.min(1, (avgEyeRatio - 0.34) * 6));
          const eyeSquint = Math.max(0, Math.min(1, (0.24 - avgEyeRatio) * 6));
          const browGap =
            (Math.abs(pts[37].y - pts[19].y) + Math.abs(pts[44].y - pts[24].y)) * 0.5 / faceW;
          const browUp = Math.max(0, Math.min(1, (browGap - 0.13) * 8));
          const browDown = Math.max(0, Math.min(1, (0.095 - browGap) * 10));

          const headRoll =
            Math.atan2(pts[45].y - pts[36].y, pts[45].x - pts[36].x) *
            (mirrored ? -0.6 : 0.6);

          latestReactionRef.current = {
            blendshapes: {
              mouthSmileLeft: smileCue,
              mouthSmileRight: smileCue,
              mouthFrownLeft: frownCue,
              mouthFrownRight: frownCue,
              jawOpen: jawCue,
              mouthOpen: jawCue,
              eyeWideLeft: eyeWide,
              eyeWideRight: eyeWide,
              eyeSquintLeft: eyeSquint,
              eyeSquintRight: eyeSquint,
              browInnerUp: browUp,
              browOuterUpLeft: browUp,
              browOuterUpRight: browUp,
              browDownLeft: browDown,
              browDownRight: browDown,
            },
            headPitch: 0,
            headYaw: Math.max(-0.38, Math.min(0.38, tracked[0].yaw * 0.42)),
            headRoll,
          };
          void mouthW;
        } else {
          latestReactionRef.current = null;
        }

        setFaces(tracked);
        if (
          tracked.length > 0 &&
          (!selectedIdRef.current || !tracked.some((f) => f.trackId === selectedIdRef.current))
        ) {
          setSelectedTrackId(tracked[0].trackId);
        }
        drawOverlay(tracked);
      } catch {
        // Non-fatal fallback skip
      } finally {
        fallbackBusyRef.current = false;
      }
    };

    const tick = () => {
      rafId = requestAnimationFrame(tick);
      const video = videoRef.current;
      if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return;

      const landmarker = landmarkerRef.current;
      if (!landmarker || mpContextLostRef.current) {
        void runFallbackFaceApi(video);
        return;
      }

      if (video.currentTime !== lastVideoTime) {
        lastVideoTime = video.currentTime;
        let result;
        try {
          const ts = Math.max(lastDetectTsRef.current + 1, Math.round(performance.now()));
          lastDetectTsRef.current = ts;
          result = landmarker.detectForVideo(video, ts);
        } catch {
          // Recover cleanly from WASM/WebGL context loss without crashing RAF loop
          try {
            landmarker.close();
          } catch {
            // Ignore close failure
          }
          landmarkerRef.current = null;
          setLandmarkerReady(false);
          setTrackerWarning("Switched to CPU/WebGL backup face landmark tracker.");
          window.dispatchEvent(new Event("elyra:mp-recover"));
          void runFallbackFaceApi(video);
          return;
        }

        const rawFaces = (result.faceLandmarks || []).map((lms) => {
          let minX = 1,
            minY = 1,
            maxX = 0,
            maxY = 0;
          for (const pt of lms) {
            if (pt.x < minX) minX = pt.x;
            if (pt.y < minY) minY = pt.y;
            if (pt.x > maxX) maxX = pt.x;
            if (pt.y > maxY) maxY = pt.y;
          }
          const padX = (maxX - minX) * 0.14;
          const padY = (maxY - minY) * 0.18;
          const x = Math.max(0, minX - padX);
          const y = Math.max(0, minY - padY);
          const width = Math.min(1 - x, maxX - minX + padX * 2);
          const height = Math.min(1 - y, maxY - minY + padY * 2);
          return {
            box: { x, y, width, height },
            landmarks: lms.map((p) => ({ x: p.x, y: p.y, z: p.z })),
            yaw: computeDisplayYaw(lms, mirrored),
          };
        });

        const tracked = assignTrackingIds(rawFaces);
        latestFacesRef.current = tracked;

        // Extract live 52 ARKit blendshapes + Facial Transformation Matrix rotation without jitter
        if (tracked.length > 0) {
          const activeIdx = Math.max(
            0,
            tracked.findIndex((f) => f.trackId === selectedIdRef.current)
          );
          const chosenFace = tracked[activeIdx] || tracked[0];
          const lms = chosenFace.landmarks;
          const bsMap: Record<string, number> = {};
          const cats = result.faceBlendshapes?.[activeIdx]?.categories;
          if (cats) {
            for (const c of cats) {
              bsMap[c.categoryName] = c.score;
            }
          }

          let headPitch = 0;
          let headYaw = Math.max(-0.48, Math.min(0.48, chosenFace.yaw * 0.45));
          let headRoll = 0;
          let hasTransformMatrix = false;

          const matrixData = result.facialTransformationMatrixes?.[activeIdx]?.data;
          if (matrixData && matrixData.length >= 16) {
            hasTransformMatrix = true;
            const mat4 = tempMat4Ref.current.fromArray(matrixData);
            const euler = tempEulerRef.current.setFromRotationMatrix(mat4, "YXZ");
            headPitch = Math.max(-0.42, Math.min(0.42, -euler.x));
            headYaw = Math.max(-0.52, Math.min(0.52, mirrored ? -euler.y : euler.y));
            headRoll = Math.max(-0.38, Math.min(0.38, mirrored ? -euler.z : euler.z));
          } else if (lms.length >= 264) {
            headRoll =
              Math.atan2(lms[263].y - lms[33].y, lms[263].x - lms[33].x) *
              (mirrored ? -0.6 : 0.6);
            const midFaceY = (lms[10].y + lms[152].y) * 0.5;
            const faceSpan = Math.max(0.05, lms[152].y - lms[10].y);
            headPitch = Math.max(-0.28, Math.min(0.28, ((lms[1].y - midFaceY) / faceSpan - 0.04) * 0.75));
          }

          latestReactionRef.current = {
            blendshapes: bsMap,
            headPitch,
            headYaw,
            headRoll,
            landmarksCount: lms.length,
            blendshapesCount: cats?.length ?? 0,
            hasTransformMatrix,
          };

          fpsCounterRef.current.frames += 1;
          const nowTs = performance.now();
          const elapsedFpsMs = nowTs - fpsCounterRef.current.lastUpdate;
          if (elapsedFpsMs >= 500) {
            const fps = Math.round((fpsCounterRef.current.frames * 1000) / elapsedFpsMs);
            fpsCounterRef.current.frames = 0;
            fpsCounterRef.current.lastUpdate = nowTs;
            setTelemetry({
              fps,
              landmarksCount: lms.length,
              blendshapesCount: cats?.length ?? 0,
              hasTransformMatrix,
            });
          }
        } else {
          latestReactionRef.current = null;
        }

        setFaces(tracked);
        if (
          tracked.length > 0 &&
          (!selectedIdRef.current || !tracked.some((f) => f.trackId === selectedIdRef.current))
        ) {
          setSelectedTrackId(tracked[0].trackId);
        }
        drawOverlay(tracked);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [active, mirrored, videoRef, overlayCanvasRef]);

  const getActiveFaceSnapshot = useCallback((): TrackedFace | null => {
    const list = latestFacesRef.current;
    return list.find((f) => f.trackId === selectedIdRef.current) || list[0] || null;
  }, []);

  const getLiveReaction = useCallback((): LiveFaceReaction | null => {
    return latestReactionRef.current;
  }, []);

  const captureFaceFrame = useCallback((): {
    image: string;
    isPreCropped: boolean;
    selectedFaceBox?: TrackedFace["box"];
  } | null => {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
      return null;
    }

    if (!cropCanvasRef.current) {
      cropCanvasRef.current = document.createElement("canvas");
    }
    const canvas = cropCanvasRef.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    const chosen = getActiveFaceSnapshot();

    if (chosen) {
      const sx = Math.max(0, Math.floor(chosen.box.x * video.videoWidth));
      const sy = Math.max(0, Math.floor(chosen.box.y * video.videoHeight));
      const sw = Math.max(
        48,
        Math.min(video.videoWidth - sx, Math.floor(chosen.box.width * video.videoWidth))
      );
      const sh = Math.max(
        48,
        Math.min(video.videoHeight - sy, Math.floor(chosen.box.height * video.videoHeight))
      );
      canvas.width = 192;
      canvas.height = 192;
      ctx.drawImage(video, sx, sy, sw, sh, 0, 0, 192, 192);
      return {
        image: canvas.toDataURL("image/jpeg", 0.9),
        isPreCropped: true,
        selectedFaceBox: chosen.box,
      };
    }

    const targetW = Math.min(640, video.videoWidth);
    const targetH = Math.round((targetW / video.videoWidth) * video.videoHeight);
    canvas.width = targetW;
    canvas.height = targetH;
    ctx.drawImage(video, 0, 0, targetW, targetH);
    return {
      image: canvas.toDataURL("image/jpeg", 0.86),
      isPreCropped: false,
    };
  }, [getActiveFaceSnapshot, videoRef]);

  return {
    faces,
    selectedTrackId,
    setSelectedTrackId,
    landmarkerReady,
    trackerWarning,
    telemetry,
    getActiveFaceSnapshot,
    getLiveReaction,
    captureFaceFrame,
  };
}
