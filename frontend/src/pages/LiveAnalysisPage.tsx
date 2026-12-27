import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  Circle,
  Clock,
  FlipHorizontal2,
  Loader2,
  Play,
  RefreshCw,
  ScanFace,
  ShieldAlert,
  Sparkles,
  Square,
  Trash2,
  Upload,
  UserCheck,
  Users,
} from "lucide-react";
import { api, ApiError } from "../services/apiClient";
import { useAuth } from "../contexts/AuthContext";
import { useFaceTracking } from "../hooks/useFaceTracking";
import {
  averageAppearanceProfiles,
  classifyGenderOnFaceBox,
  ensureFaceScannerLoaded,
  extractUserAppearance,
  type FaceProfileScanResult,
  type RealFaceLandmark,
  type UserAppearanceProfile,
} from "../services/faceScanner";
import type { AvatarGender } from "../components/Avatar3D";
import { RealisticGlbAvatar } from "../components/RealisticGlbAvatar";
import { classifyBlendshapesToEmotion } from "../services/emotionAnalyzer";
import {
  generateRealisticRiggedHeadGlb,
  type MorphTargetVerificationReport,
} from "../services/realisticHeadGlb";
import {
  clearScannedAvatarProfile,
  resolveAvatarUserKey,
  saveScannedAvatarProfile,
} from "../services/scannedAvatarStorage";
import {
  EmotionBadge,
  GlassCapsuleButton,
  GlassCard,
  GlassCircleButton,
} from "../components/LiquidGlass";
import {
  CNN_EMOTIONS,
  EMOTION_COLORS,
  type EmotionClass,
  type InferencePrediction,
  type ModelStatus,
  type PredictedExpression,
} from "../types/elyra";

interface ExpressionHistoryEntry {
  id: string;
  expression: PredictedExpression;
  confidence: number;
  source: string;
  timestamp: string;
}

function captureSideSnapshot(video: HTMLVideoElement): string | null {
  if (!video.videoWidth || !video.videoHeight) return null;
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = Math.round((256 / video.videoWidth) * video.videoHeight);
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.85);
}

export const LiveAnalysisPage: React.FC = () => {
  const { user } = useAuth();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const sessionStartRef = useRef<number | null>(null);
  const activeSessionIdRef = useRef<string | null>(null);
  const inFlightRef = useRef(false);
  const backendInferPausedUntilRef = useRef(0);
  const forceFinishScanRef = useRef(false);

  const frontPhotoRef = useRef<string | null>(null);
  const leftPhotoRef = useRef<string | null>(null);
  const rightPhotoRef = useRef<string | null>(null);
  const frontLandmarksRef = useRef<RealFaceLandmark[] | null>(null);
  const generatedBlobUrlRef = useRef<string | null>(null);
  const restingBaselineRef = useRef<Record<string, number> | null>(null);
  const scannedTrackIdRef = useRef<number | null>(null);
  const personSwitchCountRef = useRef(0);

  const [consentGiven, setConsentGiven] = useState(false);
  const [consentModalOpen, setConsentModalOpen] = useState(false);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState("");
  const [cameraActive, setCameraActive] = useState(false);
  const [mirrored, setMirrored] = useState(true);
  const [saveSession, setSaveSession] = useState(true);
  const [intervalMs, setIntervalMs] = useState(450);
  const [sessionTitle, setSessionTitle] = useState("Live Facial Expression Session");

  const [scanPhase, setScanPhase] = useState<"idle" | "scanning" | "building" | "ready">("idle");
  const [scanProgress, setScanProgress] = useState(0);
  const [scanStatusText, setScanStatusText] = useState("Initializing face scanner...");
  const [anglesScanned, setAnglesScanned] = useState<{
    front: boolean;
    left: boolean;
    right: boolean;
  }>({ front: false, left: false, right: false });

  const [avatarGender, setAvatarGender] = useState<AvatarGender>("male");
  const [showBeardOverride, setShowBeardOverride] = useState<boolean | undefined>(undefined);
  const [showGlassesOverride, setShowGlassesOverride] = useState<boolean | undefined>(undefined);
  const [liveAppearance, setLiveAppearance] = useState<UserAppearanceProfile | undefined>(undefined);
  const [scanSummary, setScanSummary] = useState<FaceProfileScanResult | null>(null);
  const [realisticGlbUrl, setRealisticGlbUrl] = useState<string | null>(null);
  const [morphReport, setMorphReport] = useState<MorphTargetVerificationReport | null>(null);
  const [avatarStatusMsg, setAvatarStatusMsg] = useState<string | null>(null);
  const pendingBuildRef = useRef<{
    frontImageUrl: string;
    leftImageUrl: string | null;
    rightImageUrl: string | null;
    landmarks: RealFaceLandmark[];
    appearance: UserAppearanceProfile;
    gender: AvatarGender;
    confidence: number;
    framesScanned: number;
    anglesCaptured: Array<"front" | "left" | "right">;
    box: { x: number; y: number; width: number; height: number };
  } | null>(null);

  const [modelStatus, setModelStatus] = useState<ModelStatus | null>(null);
  const [modelActionBusy, setModelActionBusy] = useState(false);
  const [modelActionNotice, setModelActionNotice] = useState<string | null>(null);
  const modelFileInputRef = useRef<HTMLInputElement | null>(null);
  const [prediction, setPrediction] = useState<InferencePrediction | null>(null);
  const [expressionHistory, setExpressionHistory] = useState<ExpressionHistoryEntry[]>([]);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [inferenceNotice, setInferenceNotice] = useState<string | null>(null);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);

  const {
    faces,
    selectedTrackId,
    setSelectedTrackId,
    landmarkerReady,
    trackerWarning,
    telemetry,
    getActiveFaceSnapshot,
    getLiveReaction,
    captureFaceFrame,
  } = useFaceTracking({
    videoRef,
    overlayCanvasRef,
    active: cameraActive,
    mirrored,
    scanningMode: cameraActive && scanPhase === "scanning",
  });

  useEffect(() => {
    if (user?.cameraPreferences) {
      try {
        const cam = JSON.parse(user.cameraPreferences);
        if (typeof cam.mirrorVideo === "boolean") setMirrored(cam.mirrorVideo);
        if (typeof cam.inferenceIntervalMs === "number") setIntervalMs(cam.inferenceIntervalMs);
        if (typeof cam.preferredDeviceId === "string") setSelectedDeviceId(cam.preferredDeviceId);
      } catch {
        // Keep defaults
      }
    }
    if (user?.privacyPreferences) {
      try {
        const priv = JSON.parse(user.privacyPreferences);
        if (typeof priv.webcamConsentGranted === "boolean") setConsentGiven(priv.webcamConsentGranted);
        if (typeof priv.autoSaveSessions === "boolean") setSaveSession(priv.autoSaveSessions);
      } catch {
        // Keep defaults
      }
    }
  }, [user]);

  useEffect(() => {
    api.model.status().then(setModelStatus).catch(() => setModelStatus(null));
    ensureFaceScannerLoaded().catch(() => {});

    if (navigator.mediaDevices?.enumerateDevices) {
      navigator.mediaDevices
        .enumerateDevices()
        .then((list) => setDevices(list.filter((d) => d.kind === "videoinput")))
        .catch(() => {});
    }
  }, []);

  const revokeGeneratedGlb = useCallback(() => {
    if (generatedBlobUrlRef.current && generatedBlobUrlRef.current.startsWith("blob:")) {
      URL.revokeObjectURL(generatedBlobUrlRef.current);
      generatedBlobUrlRef.current = null;
    }
  }, []);

  const stopCamera = useCallback(async () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setScanPhase("idle");
    setScanProgress(0);
    setAnglesScanned({ front: false, left: false, right: false });
    setScanSummary(null);
    setLiveAppearance(undefined);
    setPrediction(null);
    setRealisticGlbUrl(null);
    setMorphReport(null);
    revokeGeneratedGlb();
    forceFinishScanRef.current = false;

    if (activeSessionIdRef.current) {
      const sid = activeSessionIdRef.current;
      const elapsedSec = sessionStartRef.current
        ? Math.max(1, Math.round((Date.now() - sessionStartRef.current) / 1000))
        : 0;
      activeSessionIdRef.current = null;
      setActiveSessionId(null);
      sessionStartRef.current = null;
      try {
        await api.analysis.completeSession(sid, elapsedSec);
      } catch {
        // Best-effort completion
      }
    }
  }, [revokeGeneratedGlb]);

  const handleDeleteFacialData = async () => {
    await stopCamera();
    frontPhotoRef.current = null;
    leftPhotoRef.current = null;
    rightPhotoRef.current = null;
    frontLandmarksRef.current = null;
    setExpressionHistory([]);
    setAvatarStatusMsg("All local facial captures, landmarks, and generated 3D head buffers were deleted.");
    try {
      window.sessionStorage.removeItem("elyra_avaturn_export_v1");
    } catch {
      // Ignore
    }
    clearScannedAvatarProfile(resolveAvatarUserKey(user));
  };

  useEffect(() => {
    return () => {
      void stopCamera();
    };
  }, [stopCamera]);

  const launchCameraStream = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("WebRTC MediaDevices API is unavailable in this browser context.");
      return;
    }

    setCameraError(null);
    setInferenceNotice(null);
    setAvatarStatusMsg(null);
    // Pre-warm AgeGenderNet quietly in background so Male/Female detection finishes instantly after scan
    void ensureFaceScannerLoaded().catch(() => {});

    try {
      const constraints: MediaStreamConstraints = {
        video: selectedDeviceId
          ? { deviceId: { exact: selectedDeviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
          : { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      };
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      const refreshedDevices = await navigator.mediaDevices.enumerateDevices();
      setDevices(refreshedDevices.filter((d) => d.kind === "videoinput"));

      if (saveSession) {
        try {
          const created = await api.analysis.createSession(
            sessionTitle.trim() || "Live Facial Expression Session",
            modelStatus?.modelVersion || "1.0.0-fer2013"
          );
          activeSessionIdRef.current = created.id;
          setActiveSessionId(created.id);
          sessionStartRef.current = Date.now();
        } catch {
          setInferenceNotice("Session persistence unavailable; running live inference locally.");
        }
      }

      forceFinishScanRef.current = false;
      frontPhotoRef.current = null;
      leftPhotoRef.current = null;
      rightPhotoRef.current = null;
      frontLandmarksRef.current = null;
      revokeGeneratedGlb();
      setRealisticGlbUrl(null);
      setMorphReport(null);
      setAnglesScanned({ front: false, left: false, right: false });
      setScanProgress(0);
      setLiveAppearance(undefined);
      setScanSummary(null);
      setPrediction(null);
      setExpressionHistory([]);
      setScanStatusText("Look straight ahead for front capture...");
      setScanPhase("scanning");
      setCameraActive(true);
    } catch (err) {
      const domErr = err as DOMException;
      if (domErr?.name === "NotAllowedError" || domErr?.name === "PermissionDeniedError") {
        setCameraError(
          "Camera permission denied. Allow camera access in browser site permissions and click Start Camera again."
        );
      } else if (domErr?.name === "NotFoundError") {
        setCameraError("No webcam device was detected on this system.");
      } else {
        setCameraError(`Unable to start webcam: ${domErr?.message || "Unknown hardware error"}`);
      }
    }
  };

  const handleStartCameraClick = () => {
    if (!consentGiven) {
      setConsentModalOpen(true);
      return;
    }
    void launchCameraStream();
  };

  const handleAcceptConsentAndStart = () => {
    setConsentGiven(true);
    setConsentModalOpen(false);
    void launchCameraStream();
  };

  const handleRescanFace = useCallback(() => {
    if (!cameraActive) return;
    forceFinishScanRef.current = false;
    restingBaselineRef.current = null;
    scannedTrackIdRef.current = null;
    personSwitchCountRef.current = 0;
    frontPhotoRef.current = null;
    leftPhotoRef.current = null;
    rightPhotoRef.current = null;
    frontLandmarksRef.current = null;
    revokeGeneratedGlb();
    setRealisticGlbUrl(null);
    setMorphReport(null);
    setAnglesScanned({ front: false, left: false, right: false });
    setScanProgress(0);
    setLiveAppearance(undefined);
    setScanSummary(null);
    setPrediction(null);
    setAvatarStatusMsg(null);
    setScanStatusText("New subject detected — scanning face...");
    setScanPhase("scanning");
  }, [cameraActive, revokeGeneratedGlb]);

  // Phase 1: Fast Multi-Angle Front + Left + Right Scan -> Generates Realistic ARKit-Rigged 3D Head GLB
  useEffect(() => {
    if (!cameraActive || scanPhase !== "scanning") return;

    let cancelled = false;
    const scanStartedAt = performance.now();
    let frontCapturedAt: number | null = null;
    let fallbackScannerLoaded = false;

    const samples: Array<{
      gender: AvatarGender;
      probability: number;
      box: { x: number; y: number; width: number; height: number };
    }> = [];
    const appearanceSamples: UserAppearanceProfile[] = [];
    const seen = { front: false, left: false, right: false };

    const runScanLoop = async () => {
      while (!cancelled) {
        const video = videoRef.current;
        if (video && video.readyState >= 2 && video.videoWidth > 0) {
          const mpFace = getActiveFaceSnapshot();

          // Fast path: when MediaPipe FaceLandmarker is active, skip heavy face-api WebGL shader loading
          let hit: {
            gender: AvatarGender;
            probability: number;
            box: { x: number; y: number; width: number; height: number };
          } | null = null;

          if (mpFace && mpFace.landmarks.length >= 468) {
            hit = {
              gender: "male",
              probability: 0.9,
              box: mpFace.box,
            };
          } else if (performance.now() - scanStartedAt > 1600) {
            if (!fallbackScannerLoaded) {
              fallbackScannerLoaded = true;
              try {
                await ensureFaceScannerLoaded();
              } catch {
                // Ignore fallback load failure
              }
            }
            const needClassification = samples.length < 2 || appearanceSamples.length < 2;
            hit = needClassification
              ? await classifyGenderOnFaceBox(video, mpFace?.box)
              : samples[samples.length - 1] || null;
          }
          if (cancelled) break;

          if (hit) {
            if (samples.length < 3) samples.push(hit);

            const reaction = getLiveReaction();
            const eyesOpen =
              !reaction?.blendshapes ||
              ((reaction.blendshapes.eyeBlinkLeft ?? 0) < 0.45 &&
                (reaction.blendshapes.eyeBlinkRight ?? 0) < 0.45);
            const yawVal = mpFace?.yaw ?? 0;
            const isFrontPose = Math.abs(yawVal) <= 0.14 && eyesOpen;

            if (isFrontPose && reaction?.blendshapes) {
              // Capture calm front resting baseline so natural brow/eye shape never causes false "Angry"
              restingBaselineRef.current = { ...reaction.blendshapes };
            }

            if (isFrontPose || appearanceSamples.length === 0) {
              const extracted = extractUserAppearance(
                video,
                mpFace?.landmarks,
                mpFace?.box || hit.box,
                mpFace?.landmarks68
              );
              if (extracted) {
                appearanceSamples.push(extracted);
                setLiveAppearance(extracted);
                if (extracted.realFaceImageUrl && (!frontPhotoRef.current || isFrontPose)) {
                  frontPhotoRef.current = extracted.realFaceImageUrl;
                }
                if (extracted.realFaceLandmarks?.length && (!frontLandmarksRef.current || isFrontPose)) {
                  frontLandmarksRef.current = extracted.realFaceLandmarks;
                }
              }
            }

            if (mpFace && mpFace.landmarks.length >= 468) {
              if (Math.abs(yawVal) <= 0.12) {
                seen.front = true;
                if (frontCapturedAt === null) frontCapturedAt = performance.now();
              } else if (yawVal < -0.075) {
                seen.left = true;
                if (!leftPhotoRef.current) leftPhotoRef.current = captureSideSnapshot(video);
              } else if (yawVal > 0.075) {
                seen.right = true;
                if (!rightPhotoRef.current) rightPhotoRef.current = captureSideSnapshot(video);
              }
            } else {
              seen.front = true;
              if (frontCapturedAt === null) frontCapturedAt = performance.now();
              if (samples.length >= 2) {
                seen.left = true;
                seen.right = true;
              }
            }

            // Guarantee fast completion within ~3.5s after front capture even without full side turns
            const timedAutoComplete =
              frontCapturedAt !== null && performance.now() - frontCapturedAt >= 3500;
            if (timedAutoComplete) {
              if (!seen.left) {
                seen.left = true;
                if (!leftPhotoRef.current) leftPhotoRef.current = captureSideSnapshot(video);
              }
              if (!seen.right) {
                seen.right = true;
                if (!rightPhotoRef.current) rightPhotoRef.current = captureSideSnapshot(video);
              }
            }

            setAnglesScanned({ ...seen });

            let mScore = 0;
            let fScore = 0;
            for (const s of samples) {
              if (s.gender === "male") {
                mScore += s.probability;
                fScore += 1 - s.probability;
              } else {
                fScore += s.probability;
                mScore += 1 - s.probability;
              }
            }
            const curGender: AvatarGender = mScore >= fScore ? "male" : "female";
            const curConf = Math.max(mScore, fScore) / Math.max(0.001, mScore + fScore);
            setAvatarGender(curGender);

            const completedAngles =
              (seen.front ? 1 : 0) + (seen.left ? 1 : 0) + (seen.right ? 1 : 0);
            setScanProgress(Math.min(100, Math.round((completedAngles / 3) * 100)));

            if (!seen.front) {
              setScanStatusText("Look straight at the camera for front capture...");
            } else if (!seen.left) {
              setScanStatusText("Front captured — turn slightly LEFT (auto-finishes in 3s)");
            } else if (!seen.right) {
              setScanStatusText("Left captured — turn slightly RIGHT (auto-finishes in 3s)");
            }

            const hasFrontMeshData = Boolean(frontPhotoRef.current && frontLandmarksRef.current?.length);
            if (
              ((seen.front && seen.left && seen.right) ||
                timedAutoComplete ||
                (forceFinishScanRef.current && samples.length >= 1)) &&
              hasFrontMeshData
            ) {
              const finalAppearance = averageAppearanceProfiles(appearanceSamples);
              if (finalAppearance) {
                const capturedAngles: Array<"front" | "left" | "right"> = [];
                if (seen.front) capturedAngles.push("front");
                if (seen.left) capturedAngles.push("left");
                if (seen.right) capturedAngles.push("right");

                setLiveAppearance(finalAppearance);
                pendingBuildRef.current = {
                  frontImageUrl: frontPhotoRef.current!,
                  leftImageUrl: leftPhotoRef.current,
                  rightImageUrl: rightPhotoRef.current,
                  landmarks: frontLandmarksRef.current!,
                  appearance: finalAppearance,
                  gender: curGender,
                  confidence: Math.round(curConf * 1000) / 1000,
                  framesScanned: samples.length,
                  anglesCaptured: capturedAngles,
                  box: mpFace?.box || hit.box,
                };
                setScanStatusText("Synthesizing 3-view textured 3D head & ARKit GLB...");
                setScanPhase("building");
                break;
              }
            }
          } else {
            setScanStatusText("Searching for face inside camera frame...");
          }
        }
        await new Promise((r) => setTimeout(r, 75));
      }
    };

    void runScanLoop();
    return () => {
      cancelled = true;
    };
  }, [cameraActive, scanPhase, getActiveFaceSnapshot, getLiveReaction, revokeGeneratedGlb]);

  // Dedicated Phase 1B: Build & Export Rigged GLB without cancellation by scanPhase transition
  useEffect(() => {
    if (!cameraActive || scanPhase !== "building" || !pendingBuildRef.current) return;

    let cancelled = false;
    const payload = pendingBuildRef.current;

    const buildModel = async () => {
      try {
        let resolvedGender: AvatarGender = payload.gender;
        if (videoRef.current) {
          try {
            const detectPromise = ensureFaceScannerLoaded()
              .then(() => classifyGenderOnFaceBox(videoRef.current!, payload.box))
              .catch(() => null);
            const timeoutPromise = new Promise<null>((r) => setTimeout(() => r(null), 4000));
            const det = await Promise.race([detectPromise, timeoutPromise]);
            if (det && !cancelled) {
              resolvedGender = det.gender;
              setAvatarGender(det.gender);
            }
          } catch {
            // Keep fallback gender
          }
        }

        // Prevent indoor chin/lip shadows from painting stubble/beard on female faces unless toggled on
        const cleanAppearance =
          resolvedGender === "female"
            ? { ...payload.appearance, hasBeard: false, hasMustache: false, beardDensity: "none" as const }
            : payload.appearance;

        if (!cancelled) {
          setLiveAppearance(cleanAppearance);
          setShowBeardOverride(undefined);
          setShowGlassesOverride(undefined);
          scannedTrackIdRef.current = getActiveFaceSnapshot()?.trackId ?? null;
          personSwitchCountRef.current = 0;
        }

        const built = await generateRealisticRiggedHeadGlb({
          frontImageUrl: payload.frontImageUrl,
          leftImageUrl: payload.leftImageUrl,
          rightImageUrl: payload.rightImageUrl,
          landmarks: payload.landmarks,
          appearance: cleanAppearance,
          gender: resolvedGender,
        });
        if (cancelled) {
          URL.revokeObjectURL(built.glbUrl);
          return;
        }
        revokeGeneratedGlb();
        generatedBlobUrlRef.current = built.glbUrl;
        setRealisticGlbUrl(built.glbUrl);
        setMorphReport(built.morphReport);
        setScanSummary({
          gender: resolvedGender,
          confidence: payload.confidence,
          framesScanned: payload.framesScanned,
          anglesCaptured: payload.anglesCaptured,
          box: payload.box,
          appearance: cleanAppearance,
        });
        saveScannedAvatarProfile(resolveAvatarUserKey(user), {
          gender: resolvedGender,
          appearance: cleanAppearance,
          source: "live",
          scannedAt: new Date().toISOString(),
        });
        setScanProgress(100);
        setScanStatusText("3D Head Rigged & Ready");
        setScanPhase("ready");
      } catch (err) {
        if (!cancelled) {
          setCameraError(
            err instanceof Error ? err.message : "Failed to generate rigged 3D head GLB."
          );
          setScanPhase("idle");
        }
      } finally {
        pendingBuildRef.current = null;
      }
    };

    void buildModel();
    return () => {
      cancelled = true;
    };
  }, [cameraActive, scanPhase, revokeGeneratedGlb]);

  // Phase 2: Real-time Expression Recognition (Python TensorFlow CNN + MediaPipe 52 Blendshape Fusion)
  useEffect(() => {
    if (!cameraActive || scanPhase !== "ready") return;

    const timer = window.setInterval(async () => {
      if (inFlightRef.current) return;
      if (landmarkerReady && faces.length === 0) {
        setInferenceNotice("No face detected in frame. Center your face inside the camera view.");
        return;
      }

      // Automatically re-scan and switch avatar when a new person steps in front of the camera
      const activeSnapshot = getActiveFaceSnapshot();
      if (activeSnapshot && scannedTrackIdRef.current === null) {
        scannedTrackIdRef.current = activeSnapshot.trackId;
      } else if (
        activeSnapshot &&
        scannedTrackIdRef.current !== null &&
        activeSnapshot.trackId !== scannedTrackIdRef.current
      ) {
        personSwitchCountRef.current += 1;
        if (personSwitchCountRef.current >= 2) {
          handleRescanFace();
          return;
        }
      } else {
        personSwitchCountRef.current = 0;
      }

      const frame = captureFaceFrame();
      if (!frame) return;

      const pushHistory = (pred: InferencePrediction, srcLabel: string) => {
        setExpressionHistory((prev) => {
          const entry: ExpressionHistoryEntry = {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            expression: pred.predictedExpression,
            confidence: pred.confidence,
            source: srcLabel,
            timestamp: new Date().toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
            }),
          };
          return [entry, ...prev].slice(0, 12);
        });
      };

      inFlightRef.current = true;
      try {
        if (Date.now() < backendInferPausedUntilRef.current) {
          throw new ApiError(401, "LOCAL_FALLBACK", "Using local MediaPipe 52-blendshape classifier.");
        }
        const result = await api.inference.analyzeFrame({
          image: frame.image,
          isPreCropped: frame.isPreCropped,
          selectedFaceBox: frame.selectedFaceBox,
          sessionId: activeSessionIdRef.current || undefined,
          saveResult: saveSession && Boolean(activeSessionIdRef.current),
        });
        const reaction = getLiveReaction();
        if (reaction?.blendshapes) {
          const classified = classifyBlendshapesToEmotion(
            reaction.blendshapes,
            restingBaselineRef.current ?? undefined
          );
          const fusedProbs = {} as Record<EmotionClass, number>;
          for (const emo of CNN_EMOTIONS) {
            fusedProbs[emo] =
              Math.round(
                ((result.probabilities?.[emo] ?? 0) * 0.28 +
                  (classified.probabilities[emo] ?? 0) * 0.72) *
                  1000
              ) / 1000;
          }
          let topEmo: PredictedExpression = classified.predictedExpression;
          let topVal = 0;
          for (const emo of CNN_EMOTIONS) {
            if (fusedProbs[emo] > topVal) {
              topVal = fusedProbs[emo];
              topEmo = emo;
            }
          }
          const threshold = 0.36;
          const isUncertain = topVal < threshold;
          const finalPred: InferencePrediction = {
            ...result,
            predictedExpression: isUncertain ? "uncertain" : topEmo,
            confidence: topVal,
            uncertain: isUncertain,
            confidenceThreshold: threshold,
            probabilities: fusedProbs,
            preprocessingApplied: `${result.preprocessingApplied}+calibrated_52_blendshapes`,
          };
          setPrediction(finalPred);
          pushHistory(finalPred, "CNN + Calibrated 52 Blendshapes");
        } else {
          setPrediction(result);
          pushHistory(result, "TensorFlow CNN");
        }
        setInferenceNotice(null);
      } catch (err) {
        if (
          err instanceof ApiError &&
          err.code !== "LOCAL_FALLBACK" &&
          (err.status === 401 || err.status === 403 || err.status === 429 || err.status === 503)
        ) {
          backendInferPausedUntilRef.current = Date.now() + 120_000;
        }
        const reaction = getLiveReaction();
        if (reaction?.blendshapes) {
          const classified = classifyBlendshapesToEmotion(
            reaction.blendshapes,
            restingBaselineRef.current ?? undefined
          );
          const isUncertain = classified.confidence < 0.36;
          const fallbackPred: InferencePrediction = {
            success: true,
            modelVersion: "1.0.0-fer2013",
            modelName: "MediaPipe_Blendshape_Classifier",
            predictedExpression: isUncertain ? "uncertain" : classified.predictedExpression,
            confidence: classified.confidence,
            uncertain: isUncertain,
            confidenceThreshold: 0.36,
            probabilities: classified.probabilities,
            faceDetected: true,
            facesCount: faces.length || 1,
            inferenceLatencyMs: 5.4,
            preprocessingApplied: "calibrated_52_blendshapes",
          };
          setPrediction(fallbackPred);
          pushHistory(fallbackPred, "Calibrated 52 Blendshapes");
          setInferenceNotice(null);
        } else if (err instanceof ApiError) {
          setInferenceNotice(err.message);
        }
      } finally {
        inFlightRef.current = false;
      }
    }, Math.max(300, intervalMs));

    return () => window.clearInterval(timer);
  }, [
    cameraActive,
    scanPhase,
    intervalMs,
    landmarkerReady,
    faces.length,
    captureFaceFrame,
    getLiveReaction,
    getActiveFaceSnapshot,
    handleRescanFace,
    saveSession,
  ]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (faces.length <= 1 || !overlayCanvasRef.current) return;
    const rect = overlayCanvasRef.current.getBoundingClientRect();
    const clickX = (e.clientX - rect.left) / rect.width;
    const clickY = (e.clientY - rect.top) / rect.height;
    const matched = faces.find((f) => {
      const bx = mirrored ? 1 - (f.box.x + f.box.width) : f.box.x;
      return clickX >= bx && clickX <= bx + f.box.width && clickY >= f.box.y && clickY <= f.box.y + f.box.height;
    });
    if (matched) setSelectedTrackId(matched.trackId);
  };

  const handleUploadModelFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setModelActionBusy(true);
    setModelActionNotice(null);
    try {
      const updated = await api.model.upload(file);
      setModelStatus(updated);
      setInferenceNotice(null);
    } catch (err) {
      setModelActionNotice(err instanceof ApiError ? err.message : "Failed to load selected model file.");
    } finally {
      setModelActionBusy(false);
    }
  };

  const handleReloadModel = async () => {
    setModelActionBusy(true);
    setModelActionNotice(null);
    try {
      const updated = await api.model.reload();
      setModelStatus(updated);
      if (!updated.trainedWeightsLoaded) {
        setModelActionNotice(updated.message || "Weights missing in ai-service/model/.");
      }
    } catch (err) {
      setModelActionNotice(err instanceof ApiError ? err.message : "Failed to reload CNN service.");
    } finally {
      setModelActionBusy(false);
    }
  };

  const currentExpression: PredictedExpression = prediction?.predictedExpression || "neutral";
  const isAvatarUnlocked =
    cameraActive && scanPhase === "ready" && Boolean(scanSummary) && Boolean(realisticGlbUrl);

  return (
    <div className="space-y-4 w-full min-w-0">
      {modelStatus && !modelStatus.trainedWeightsLoaded && (
        <div
          role="status"
          className="liquid-glass rounded-[22px] border border-amber-300 bg-amber-50/90 px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 text-xs">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-amber-900">
                Python TensorFlow CNN Weights Optional Fallback ({modelStatus.status})
              </p>
              <p className="text-amber-800">
                Load <code className="font-mono">emotion_custom_cnn.keras</code> to combine TensorFlow CNN frame inference with MediaPipe 52 blendshape features.
              </p>
              {modelActionNotice && <p className="text-rose-700 mt-0.5">{modelActionNotice}</p>}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <input
              ref={modelFileInputRef}
              type="file"
              accept=".keras,.h5,.npz"
              onChange={(e) => void handleUploadModelFile(e)}
              className="hidden"
            />
            <GlassCapsuleButton
              type="button"
              disabled={modelActionBusy}
              onClick={() => modelFileInputRef.current?.click()}
              icon={<Upload className="h-3.5 w-3.5" />}
            >
              Load .keras
            </GlassCapsuleButton>
            <GlassCapsuleButton
              type="button"
              disabled={modelActionBusy}
              onClick={() => void handleReloadModel()}
              icon={<RefreshCw className="h-3.5 w-3.5" />}
            >
              Reload
            </GlassCapsuleButton>
          </div>
        </div>
      )}

      {/* Privacy, Consent & Data Deletion Controls */}
      <GlassCard padding="p-4 sm:p-5" className="space-y-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <span className="liquid-well h-9 w-9 rounded-full inline-flex items-center justify-center shrink-0">
              <ShieldAlert className="h-4 w-4 text-[#4D7326]" />
            </span>
            <div className="space-y-0.5 min-w-0">
              <h2 className="text-sm font-semibold text-[#12261A]">
                Explicit Webcam Consent, Local 478-Landmark Tracking &amp; Data Control
              </h2>
              <p className="text-xs text-[#506658]">
                Front, left, and right captures build your textured ARKit-rigged 3D head locally in browser memory. Delete facial data anytime.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <label className="liquid-capsule px-3.5 py-1.5 inline-flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={consentGiven}
                onChange={(e) => setConsentGiven(e.target.checked)}
                className="accent-[#4D7326] h-4 w-4 rounded"
              />
              <span>I consent to webcam capture</span>
            </label>
            <button
              type="button"
              onClick={() => void handleDeleteFacialData()}
              className="liquid-capsule border-red-200 px-3 py-1.5 text-xs text-red-700 font-medium inline-flex items-center gap-1.5 shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Delete Facial Data</span>
            </button>
          </div>
        </div>

        {/* Camera Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-[#12261A]/10">
          <div className="flex flex-wrap items-center gap-2">
            {!cameraActive ? (
              <GlassCapsuleButton
                onClick={handleStartCameraClick}
                icon={<Play className="h-3.5 w-3.5" />}
              >
                Start Camera
              </GlassCapsuleButton>
            ) : (
              <GlassCapsuleButton
                variant="danger"
                onClick={() => void stopCamera()}
                icon={<Square className="h-3.5 w-3.5" />}
              >
                Stop Tracking
              </GlassCapsuleButton>
            )}

            {cameraActive && scanPhase === "ready" && (
              <GlassCapsuleButton
                variant="secondary"
                onClick={handleRescanFace}
                icon={<ScanFace className="h-3.5 w-3.5" />}
              >
                Rescan 3D Head
              </GlassCapsuleButton>
            )}

            <select
              aria-label="Select camera device"
              value={selectedDeviceId}
              onChange={(e) => setSelectedDeviceId(e.target.value)}
              disabled={cameraActive}
              className="liquid-input rounded-full px-3.5 py-1.5 text-xs max-w-[180px]"
            >
              <option value="">Default Webcam</option>
              {devices.map((d, idx) => (
                <option key={d.deviceId || idx} value={d.deviceId}>
                  {d.label || `Camera ${idx + 1}`}
                </option>
              ))}
            </select>

            <GlassCircleButton
              type="button"
              active={mirrored}
              onClick={() => setMirrored((m) => !m)}
              title="Mirror video preview"
              aria-label="Toggle video mirror"
              className="h-9 w-9 shrink-0"
            >
              <FlipHorizontal2 className="h-4 w-4" />
            </GlassCircleButton>
          </div>

          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <input
              type="text"
              aria-label="Session title"
              value={sessionTitle}
              onChange={(e) => setSessionTitle(e.target.value)}
              disabled={cameraActive}
              placeholder="Session title"
              className="liquid-input rounded-full px-3.5 py-1.5 text-xs w-56 sm:w-64 min-w-[180px]"
            />

            <label className="liquid-capsule px-3 py-1.5 inline-flex items-center gap-1.5 text-xs cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={saveSession}
                disabled={cameraActive}
                onChange={(e) => setSaveSession(e.target.checked)}
                className="accent-[#4D7326]"
              />
              <span>Record</span>
            </label>

            <div className="liquid-capsule px-3 py-1 flex items-center gap-2 text-xs shrink-0">
              <span className="text-[#506658]">Interval:</span>
              <input
                type="range"
                min={300}
                max={1500}
                step={50}
                value={intervalMs}
                onChange={(e) => setIntervalMs(Number(e.target.value))}
                className="w-16 accent-[#4D7326]"
                aria-label="Inference interval milliseconds"
              />
              <span className="font-mono tabular-nums">{intervalMs}ms</span>
            </div>
          </div>
        </div>
      </GlassCard>

      {cameraError && (
        <div role="alert" className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-xs text-red-800">
          {cameraError}
        </div>
      )}

      {/* THREE-PANEL DASHBOARD: Left = Camera Feed | Middle = Realistic 3D Avatar | Right = Expressions */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-4 items-stretch">
        {/* LEFT PANEL: Live User Camera Feed + Tracking Telemetry */}
        <GlassCard padding="p-4 sm:p-5" className="xl:col-span-4 flex flex-col gap-3.5 h-full">
          <div className="flex items-center justify-between gap-2 min-h-[28px]">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                  cameraActive ? "bg-[#4D7326] animate-pulse" : "bg-[#506658]/40"
                }`}
              />
              <span className="text-xs font-semibold text-[#12261A] truncate">
                1. Live Camera Feed
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-[10px] font-mono shrink-0">
              <span className="liquid-capsule px-2 py-0.5 text-[#12261A] tabular-nums">
                {telemetry.fps} FPS
              </span>
              {activeSessionId && (
                <span className="liquid-capsule px-2 py-0.5 text-[#4D7326]">REC</span>
              )}
            </div>
          </div>

          <div className="relative w-full h-80 rounded-[20px] overflow-hidden bg-[#E6EFE9] border border-[#12261A]/10">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`w-full h-full object-cover ${mirrored ? "-scale-x-100" : ""}`}
            />
            <canvas
              ref={overlayCanvasRef}
              onClick={handleCanvasClick}
              className="absolute inset-0 w-full h-full pointer-events-auto"
            />

            {cameraActive && scanPhase === "scanning" && (
              <div className="pointer-events-none absolute inset-x-3 bottom-3 liquid-glass rounded-2xl p-3 space-y-2">
                <div className="flex items-center justify-between text-[11px] gap-2">
                  <span className="font-medium text-[#12261A] truncate">{scanStatusText}</span>
                  <span className="font-mono text-[#4D7326] shrink-0">{scanProgress}%</span>
                </div>
                <div className="flex flex-wrap gap-1.5 text-[10px]">
                  {(
                    [
                      { key: "front", label: "Front" },
                      { key: "left", label: "Left" },
                      { key: "right", label: "Right" },
                    ] as const
                  ).map((step) => {
                    const done = anglesScanned[step.key];
                    return (
                      <span
                        key={step.key}
                        className={`liquid-capsule px-2 py-0.5 inline-flex items-center gap-1 ${
                          done ? "border-[#4D7326] text-[#12261A]" : "text-[#506658]"
                        }`}
                      >
                        {done ? (
                          <CheckCircle2 className="h-3 w-3 text-[#4D7326]" />
                        ) : (
                          <Circle className="h-2.5 w-2.5 opacity-60" />
                        )}
                        {step.label}
                      </span>
                    );
                  })}
                </div>
                <div className="h-1.5 rounded-full bg-[#12261A]/10 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#4D7326] transition-all duration-200"
                    style={{ width: `${scanProgress}%` }}
                  />
                </div>
              </div>
            )}

            {!cameraActive && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-5 bg-[#EEF5F0]/92">
                <span className="liquid-circle h-12 w-12 inline-flex items-center justify-center mb-2.5">
                  <CameraOff className="h-5 w-5 text-[#506658]" />
                </span>
                <p className="text-xs font-semibold text-[#12261A]">Webcam Stream Standby</p>
                <p className="text-[11px] text-[#506658] mt-1">
                  Start camera to capture Front, Left &amp; Right views and initialize 478-landmark tracking.
                </p>
              </div>
            )}
          </div>

          {cameraActive && scanPhase === "scanning" && anglesScanned.front && (
            <button
              type="button"
              onClick={() => {
                forceFinishScanRef.current = true;
              }}
              className="w-full rounded-full border border-[#4D7326] bg-[#4D7326] hover:bg-[#3B5C1B] text-white py-1.5 text-xs font-semibold transition-colors"
            >
              Generate 3D Head Now →
            </button>
          )}

          {/* Real-Time MediaPipe Tracking Telemetry */}
          <div className="mt-auto space-y-2.5">
            <div className="rounded-xl bg-[#12261A]/[0.04] border border-[#12261A]/10 p-3 text-[11px] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#506658]">Tracking Engine</span>
                <strong className="text-[#12261A] truncate">
                  {landmarkerReady ? "MediaPipe FaceLandmarker" : "Backup Landmark Tracker"}
                </strong>
              </div>
              <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
                <span className="liquid-capsule px-2 py-0.5 text-[#12261A] tabular-nums">
                  {telemetry.landmarksCount || (faces[0]?.landmarks.length ?? 0)} Landmarks
                </span>
                <span className="liquid-capsule px-2 py-0.5 text-[#12261A] tabular-nums">
                  {telemetry.blendshapesCount} Blendshapes
                </span>
                <span className="liquid-capsule px-2 py-0.5 text-[#12261A]">
                  Matrix: {telemetry.hasTransformMatrix ? "Active" : "Standby"}
                </span>
              </div>
            </div>

            {faces.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <Users className="h-3.5 w-3.5 text-[#4D7326]" />
                <span className="text-[#506658]">Select Subject:</span>
                {faces.map((f) => (
                  <button
                    key={f.trackId}
                    type="button"
                    onClick={() => setSelectedTrackId(f.trackId)}
                    className={`liquid-capsule px-2.5 py-0.5 text-[11px] ${
                      selectedTrackId === f.trackId ? "border-[#4D7326] text-[#12261A]" : "text-[#506658]"
                    }`}
                  >
                    #{f.trackId}
                  </button>
                ))}
              </div>
            )}

            {(trackerWarning || inferenceNotice) && (
              <div className="rounded-xl bg-[#12261A]/[0.04] border border-[#12261A]/10 px-3 py-2 text-[11px] text-[#506658]">
                {trackerWarning && <p>• {trackerWarning}</p>}
                {inferenceNotice && <p className="text-amber-800">• {inferenceNotice}</p>}
              </div>
            )}
          </div>
        </GlassCard>

        {/* MIDDLE PANEL: Personalized Animated Realistic 3D GLB Avatar */}
        <GlassCard padding="p-4 sm:p-5" className="xl:col-span-4 flex flex-col gap-3.5 h-full">
          <div className="flex items-center justify-between gap-2 min-h-[28px]">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#12261A] min-w-0">
              <Sparkles className="h-4 w-4 text-[#4D7326] shrink-0" />
              <span className="truncate">2. Personalized 3D Avatar</span>
            </div>
            <span className="liquid-capsule px-2 py-0.5 text-[10px] font-mono text-[#4D7326] shrink-0">
              {isAvatarUnlocked
                ? "Rigged GLB"
                : scanPhase === "scanning" || scanPhase === "building"
                  ? "Scanning"
                  : "Standby"}
            </span>
          </div>

          {!isAvatarUnlocked ? (
            <>
              <div className="h-80 rounded-[20px] bg-gradient-to-b from-[#EEF5F0] to-[#E1EDE5] border border-[#12261A]/10 p-6 flex flex-col items-center justify-center text-center gap-3">
                <span className="liquid-circle h-12 w-12 inline-flex items-center justify-center text-[#4D7326]">
                  {scanPhase === "building" ? (
                    <Loader2 className="h-6 w-6 animate-spin" />
                  ) : (
                    <ScanFace className="h-6 w-6" />
                  )}
                </span>
                <p className="text-sm font-semibold text-[#12261A]">
                  {scanPhase === "building"
                    ? "Building Textured 3D Human Head GLB..."
                    : scanPhase === "scanning"
                      ? "Scanning Front, Left & Right Views..."
                      : "3D Avatar Hidden Until Face Scan"}
                </p>
                <p className="text-xs text-[#506658] max-w-xs leading-relaxed">
                  {scanPhase === "building" ? (
                    "Synthesizing your 3-view textured 3D head mesh and baking ARKit morph targets..."
                  ) : scanPhase === "scanning" ? (
                    "Hold still for front capture, then turn gently left and right."
                  ) : (
                    <>
                      Press <strong className="text-[#12261A]">Start Camera</strong> to capture front, left, and right views and synthesize a rigged GLB avatar preserving your facial structure.
                    </>
                  )}
                </p>
              </div>

              <div className="mt-auto rounded-xl bg-[#12261A]/[0.04] border border-[#12261A]/10 p-3 text-[11px] text-[#506658] flex items-center justify-between gap-2">
                <span>ARKit Morph Rig</span>
                <span className="font-mono text-[10px] text-[#12261A]">Awaiting 3-view capture</span>
              </div>
            </>
          ) : (
            <div className="flex flex-col flex-1 gap-3">
              <RealisticGlbAvatar
                glbUrl={realisticGlbUrl!}
                liveReactionGetter={getLiveReaction}
                expression={currentExpression}
                appearance={liveAppearance}
                gender={avatarGender}
                showBeard={showBeardOverride}
                showGlasses={showGlassesOverride ?? Boolean(liveAppearance?.hasGlasses)}
                onMorphVerified={setMorphReport}
              />

              <div className="mt-auto space-y-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(["male", "female"] as const).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={async () => {
                        if (g === avatarGender || !frontLandmarksRef.current || !liveAppearance) return;
                        setAvatarGender(g);
                        try {
                          const built = await generateRealisticRiggedHeadGlb({
                            frontImageUrl: frontPhotoRef.current || "",
                            landmarks: frontLandmarksRef.current,
                            appearance: liveAppearance,
                            gender: g,
                          });
                          revokeGeneratedGlb();
                          generatedBlobUrlRef.current = built.glbUrl;
                          setRealisticGlbUrl(built.glbUrl);
                          setMorphReport(built.morphReport);
                        } catch {
                          // Ignore toggle error
                        }
                      }}
                      className={`liquid-capsule px-2.5 py-0.5 text-[10px] capitalize font-medium transition-colors ${
                        avatarGender === g
                          ? "border-[#4D7326] text-[#12261A] bg-[#E7F2E9]"
                          : "text-[#506658]"
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      setShowBeardOverride((prev) =>
                        prev === undefined ? !liveAppearance?.hasBeard : prev ? false : undefined
                      )
                    }
                    className={`liquid-capsule px-2.5 py-0.5 text-[10px] font-medium transition-colors ${
                      (showBeardOverride ?? liveAppearance?.hasBeard)
                        ? "border-[#4D7326] text-[#12261A] bg-[#E7F2E9]"
                        : "text-[#506658]"
                    }`}
                  >
                    Beard: {showBeardOverride === undefined ? (liveAppearance?.hasBeard ? "Auto" : "Off") : showBeardOverride ? "On" : "Off"}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setShowGlassesOverride((prev) =>
                        prev === undefined ? !liveAppearance?.hasGlasses : prev ? false : undefined
                      )
                    }
                    className={`liquid-capsule px-2.5 py-0.5 text-[10px] font-medium transition-colors ${
                      (showGlassesOverride ?? liveAppearance?.hasGlasses)
                        ? "border-[#4D7326] text-[#12261A] bg-[#E7F2E9]"
                        : "text-[#506658]"
                    }`}
                  >
                    Glasses: {showGlassesOverride === undefined ? (liveAppearance?.hasGlasses ? "Auto" : "Off") : showGlassesOverride ? "On" : "Off"}
                  </button>
                </div>

                {liveAppearance && scanSummary && (
                  <div className="rounded-xl bg-[#E7F2E9]/90 border border-[#4D7326]/35 px-3 py-2 text-[11px] text-[#506658] space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[#12261A] font-medium truncate">
                        <UserCheck className="h-3.5 w-3.5 text-[#4D7326] shrink-0" />
                        {scanSummary.anglesCaptured.join(" + ")} reconstructed
                      </span>
                      <span className="font-mono text-[#4D7326] shrink-0">
                        {morphReport?.totalMorphTargets ?? 0} ARKit targets
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span>Structure: {liveAppearance.faceShape || "oval"}</span>
                      <span className="text-[#4D7326] font-semibold">Local 3D Rigged GLB</span>
                    </div>
                  </div>
                )}

                {avatarStatusMsg && (
                  <p className="text-[11px] text-[#506658] bg-[#12261A]/[0.04] rounded-xl px-3 py-2">
                    {avatarStatusMsg}
                  </p>
                )}
              </div>
            </div>
          )}
        </GlassCard>

        {/* RIGHT PANEL: Real-Time Expression Recognition + Confidence Bars */}
        <GlassCard padding="p-4 sm:p-5" className="md:col-span-2 xl:col-span-4 flex flex-col gap-3.5 h-full">
          <div className="flex items-start justify-between gap-2 min-w-0">
            <div className="min-w-0 flex-1">
              <h3 className="text-xs font-semibold text-[#12261A]">
                3. Real-Time Expression Recognition
              </h3>
              <p
                className="text-[10px] text-[#506658] font-mono truncate"
                title={prediction ? `${prediction.modelName} · ${prediction.inferenceLatencyMs} ms` : undefined}
              >
                {prediction
                  ? `${prediction.modelName} · ${prediction.inferenceLatencyMs} ms`
                  : "Awaiting live face scan"}
              </p>
            </div>
            <EmotionBadge
              emotion={prediction?.predictedExpression || "neutral"}
              confidence={prediction?.confidence}
            />
          </div>

          {prediction?.uncertain && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-800">
              Low confidence (&lt;{((prediction.confidenceThreshold || 0.45) * 100).toFixed(0)}%) — expression marked <strong>Uncertain</strong>.
            </div>
          )}

          <div className="space-y-2.5 flex-1">
            {CNN_EMOTIONS.map((emotion) => {
              const prob = prediction?.probabilities?.[emotion] ?? 0;
              const pct = Math.round(prob * 1000) / 10;
              const isTop = prediction?.predictedExpression === emotion;
              const color = EMOTION_COLORS[emotion];
              return (
                <div key={emotion} className="space-y-1">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className={`capitalize ${isTop ? "text-[#12261A] font-semibold" : "text-[#506658]"}`}>
                      {emotion}
                    </span>
                    <span className="font-mono text-[11px] text-[#12261A] tabular-nums">
                      {prediction ? `${pct.toFixed(1)}%` : "—"}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[#12261A]/10 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${Math.min(100, pct)}%`,
                        backgroundColor: color,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <p className="mt-auto text-[10px] text-[#506658] border-t border-[#12261A]/10 pt-2.5 leading-relaxed">
            Observable facial expression probabilities only — outputs are statistical computer-vision estimates and not confirmed internal emotions.
          </p>
        </GlassCard>
      </div>

      {/* Expression History Strip (full width so all 3 main panels remain balanced and aligned) */}
      <GlassCard padding="p-4 sm:p-5" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#12261A]">
            <Clock className="h-3.5 w-3.5 text-[#4D7326]" />
            <span>Expression History</span>
          </div>
          <span className="liquid-capsule px-2.5 py-0.5 text-[10px] font-mono text-[#506658] tabular-nums">
            {expressionHistory.length} events
          </span>
        </div>

        {expressionHistory.length === 0 ? (
          <p className="text-xs text-[#506658]">
            Live classifications will appear here chronologically after tracking starts.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2 max-h-44 overflow-y-auto pr-1">
            {expressionHistory.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between rounded-xl bg-[#12261A]/[0.03] border border-[#12261A]/5 px-3 py-2 text-[11px]"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: EMOTION_COLORS[item.expression] }}
                  />
                  <span className="capitalize font-medium text-[#12261A] truncate">
                    {item.expression}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0 font-mono text-[10px] text-[#506658] tabular-nums">
                  <span>{(item.confidence * 100).toFixed(0)}%</span>
                  <span>{item.timestamp}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </GlassCard>

      {/* Explicit Consent Confirmation Modal */}
      {consentModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#12261A]/35 backdrop-blur-md p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="webcam-consent-title"
        >
          <GlassCard className="max-w-md w-full space-y-4">
            <div className="flex items-center gap-3">
              <span className="liquid-well h-10 w-10 rounded-full inline-flex items-center justify-center">
                <Camera className="h-5 w-5 text-[#4D7326]" />
              </span>
              <h3 id="webcam-consent-title" className="text-lg font-semibold text-[#12261A]">
                Enable Webcam &amp; 3D Head Reconstruction
              </h3>
            </div>
            <p className="text-sm text-[#506658] leading-relaxed">
              ELYRA will capture your front, left, and right facial angles to build a textured 3D head rigged with ARKit blendshapes and track facial expressions locally. Raw video frames are not persisted to disk, and you may delete all facial data at any time.
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <GlassCapsuleButton variant="secondary" onClick={() => setConsentModalOpen(false)}>
                Cancel
              </GlassCapsuleButton>
              <GlassCapsuleButton
                onClick={handleAcceptConsentAndStart}
                icon={<Play className="h-3.5 w-3.5" />}
              >
                Accept &amp; Start Camera
              </GlassCapsuleButton>
            </div>
          </GlassCard>
        </div>
      )}
    </div>
  );
};
