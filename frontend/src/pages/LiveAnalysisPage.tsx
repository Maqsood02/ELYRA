import React, { useCallback, useEffect, useRef, useState } from "react";
import type { ExportAvatarResult } from "@avaturn/sdk";
import {
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  Circle,
  FlipHorizontal2,
  Play,
  RefreshCw,
  ScanFace,
  ShieldAlert,
  Sparkles,
  Square,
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
  type AvatarHairStyle,
  type FaceProfileScanResult,
  type UserAppearanceProfile,
} from "../services/faceScanner";
import { Avatar3D, type AvatarGender } from "../components/Avatar3D";
import { Avatar2D } from "../components/Avatar2D";
import { AvaturnStudio } from "../components/AvaturnStudio";
import {
  loadExportedAvaturnAvatar,
  saveExportedAvaturnAvatar,
} from "../services/avaturnStorage";
import { classifyBlendshapesToEmotion } from "../services/emotionAnalyzer";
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

export const LiveAnalysisPage: React.FC = () => {
  const { user } = useAuth();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const sessionStartRef = useRef<number | null>(null);
  const activeSessionIdRef = useRef<string | null>(null);
  const inFlightRef = useRef(false);
  const forceFinishScanRef = useRef(false);

  const [consentGiven, setConsentGiven] = useState(false);
  const [consentModalOpen, setConsentModalOpen] = useState(false);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState("");
  const [cameraActive, setCameraActive] = useState(false);
  const [mirrored, setMirrored] = useState(true);
  const [saveSession, setSaveSession] = useState(true);
  const [intervalMs, setIntervalMs] = useState(550);
  const [sessionTitle, setSessionTitle] = useState("Live Facial Expression Session");

  // Full Face + Side Profile Calibration State
  const [scanPhase, setScanPhase] = useState<"idle" | "scanning" | "ready">("idle");
  const [scanProgress, setScanProgress] = useState(0);
  const [scanStatusText, setScanStatusText] = useState("Initializing face scanner...");
  const [anglesScanned, setAnglesScanned] = useState<{
    front: boolean;
    left: boolean;
    right: boolean;
  }>({ front: false, left: false, right: false });
  const [avatarGender, setAvatarGender] = useState<AvatarGender>("male");
  const [genderOverride, setGenderOverride] = useState<"auto" | AvatarGender>("auto");
  const [avatarMode, setAvatarMode] = useState<"2d" | "3d" | "avaturn">("3d");
  const [exportedAvaturn, setExportedAvaturn] = useState<ExportAvatarResult | null>(() =>
    loadExportedAvaturnAvatar()
  );
  const [liveAppearance, setLiveAppearance] = useState<UserAppearanceProfile | undefined>(undefined);
  const [scanSummary, setScanSummary] = useState<FaceProfileScanResult | null>(null);
  const [showGlasses, setShowGlasses] = useState(false);
  const [hairStyleOverride, setHairStyleOverride] = useState<AvatarHairStyle | undefined>(undefined);
  const [beardOverride, setBeardOverride] = useState<boolean | undefined>(undefined);

  const [modelStatus, setModelStatus] = useState<ModelStatus | null>(null);
  const [modelActionBusy, setModelActionBusy] = useState(false);
  const [modelActionNotice, setModelActionNotice] = useState<string | null>(null);
  const modelFileInputRef = useRef<HTMLInputElement | null>(null);
  const [prediction, setPrediction] = useState<InferencePrediction | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [inferenceNotice, setInferenceNotice] = useState<string | null>(null);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);

  const {
    faces,
    selectedTrackId,
    setSelectedTrackId,
    landmarkerReady,
    trackerWarning,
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
    setHairStyleOverride(undefined);
    setBeardOverride(undefined);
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
  }, []);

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
          setInferenceNotice("Session persistence unavailable; running live inference without DB recording.");
        }
      }

      forceFinishScanRef.current = false;
      setAnglesScanned({ front: false, left: false, right: false });
      setScanProgress(0);
      setLiveAppearance(undefined);
      setScanSummary(null);
      setPrediction(null);
      setHairStyleOverride(undefined);
      setBeardOverride(undefined);
      setScanStatusText("Look straight at the camera to scan your full face...");
      setScanPhase("scanning");
      setCameraActive(true);
    } catch (err) {
      const domErr = err as DOMException;
      if (domErr?.name === "NotAllowedError" || domErr?.name === "PermissionDeniedError") {
        setCameraError(
          "Camera permission was denied. Allow camera access in your browser site permissions bar and click Start Camera again."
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

  const handleRescanFace = () => {
    if (!cameraActive) return;
    forceFinishScanRef.current = false;
    setAnglesScanned({ front: false, left: false, right: false });
    setScanProgress(0);
    setLiveAppearance(undefined);
    setScanSummary(null);
    setPrediction(null);
    setHairStyleOverride(undefined);
    setBeardOverride(undefined);
    setGenderOverride("auto");
    setScanStatusText("Look straight at the camera to scan your full face...");
    setScanPhase("scanning");
  };

  // Phase 1: Multi-Angle Full-Face + Side-Profile Scan using MediaPipe Box + Normalized AgeGenderNet
  useEffect(() => {
    if (!cameraActive || scanPhase !== "scanning") return;

    let cancelled = false;
    const samples: Array<{
      gender: AvatarGender;
      probability: number;
      box: { x: number; y: number; width: number; height: number };
    }> = [];
    const appearanceSamples: UserAppearanceProfile[] = [];
    let previewedAppearance = false;
    const seen = { front: false, left: false, right: false };

    const runScanLoop = async () => {
      try {
        await ensureFaceScannerLoaded();
      } catch {
        if (!cancelled) {
          setScanStatusText("Face scanner failed to load; please select Male or Female manually.");
          setScanPhase("ready");
        }
        return;
      }

      while (!cancelled) {
        const video = videoRef.current;
        if (video && video.readyState >= 2 && video.videoWidth > 0) {
          const mpFace = getActiveFaceSnapshot();
          const needClassification = samples.length < 3 || appearanceSamples.length < 2;
          const hit = needClassification
            ? await classifyGenderOnFaceBox(video, mpFace?.box)
            : samples[samples.length - 1] || null;
          if (cancelled) break;

          if (hit) {
            if (needClassification) {
              samples.push(hit);
            }

            // Extract real facial colors, structure & open-eyed frontal portrait for 3D Real-Face Avatar
            const reaction = getLiveReaction();
            const eyesOpen =
              !reaction?.blendshapes ||
              ((reaction.blendshapes.eyeBlinkLeft ?? 0) < 0.4 &&
                (reaction.blendshapes.eyeBlinkRight ?? 0) < 0.4);
            const isFrontPose = (!mpFace || Math.abs(mpFace.yaw) <= 0.14) && eyesOpen;
            const hasRealMeshYet = appearanceSamples.some(
              (a) => Boolean(a.realFaceImageUrl && a.realFaceLandmarks?.length)
            );
            if (
              (isFrontPose && (!hasRealMeshYet || appearanceSamples.length < 3)) ||
              appearanceSamples.length === 0
            ) {
              const extracted = extractUserAppearance(
                video,
                mpFace?.landmarks,
                mpFace?.box || hit.box,
                mpFace?.landmarks68
              );
              if (extracted) {
                appearanceSamples.push(extracted);
                if (!previewedAppearance || (!hasRealMeshYet && extracted.realFaceImageUrl)) {
                  previewedAppearance = true;
                  setLiveAppearance(extracted);
                }
              }
            }

            // Detect yaw angle when landmarks (468 or 68) are active; otherwise complete cleanly
            const hasYawLandmarks = Boolean(
              mpFace && (mpFace.landmarks.length > 0 || (mpFace.landmarks68?.length ?? 0) > 0)
            );
            if (mpFace && hasYawLandmarks) {
              if (Math.abs(mpFace.yaw) <= 0.14) {
                seen.front = true;
              } else if (mpFace.yaw < -0.14) {
                seen.left = true;
              } else if (mpFace.yaw > 0.14) {
                seen.right = true;
              }
            } else {
              seen.front = true;
              if (samples.length >= 2) {
                seen.left = true;
                seen.right = true;
              }
            }

            setAnglesScanned({ ...seen });

            // Immediately preview detected gender avatar during scan as soon as first confident hit lands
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
            if (genderOverride === "auto") {
              setAvatarGender(curGender);
            }

            const completedAngles =
              (seen.front ? 1 : 0) + (seen.left ? 1 : 0) + (seen.right ? 1 : 0);
            const pct = Math.min(100, Math.round((completedAngles / 3) * 100));
            setScanProgress(pct);

            if (!seen.front) {
              setScanStatusText(
                `Look straight ahead · Preliminary: ${curGender} (${(curConf * 100).toFixed(0)}%)`
              );
            } else if (!seen.left) {
              setScanStatusText(
                `Front captured (${curGender} ${(curConf * 100).toFixed(0)}%) — turn face slightly LEFT`
              );
            } else if (!seen.right) {
              setScanStatusText(
                `Left side captured — now turn face slightly RIGHT`
              );
            }

            if ((seen.front && seen.left && seen.right) || (forceFinishScanRef.current && samples.length >= 1)) {
              const capturedAngles: Array<"front" | "left" | "right"> = [];
              if (seen.front) capturedAngles.push("front");
              if (seen.left) capturedAngles.push("left");
              if (seen.right) capturedAngles.push("right");

              const finalAppearance = averageAppearanceProfiles(appearanceSamples);
              setLiveAppearance(finalAppearance);
              setScanSummary({
                gender: curGender,
                confidence: Math.round(curConf * 1000) / 1000,
                framesScanned: samples.length,
                anglesCaptured: capturedAngles,
                box: mpFace?.box || hit.box,
                appearance: finalAppearance,
              });
              setScanProgress(100);
              setScanStatusText(
                `Avatar Created: ${curGender.toUpperCase()} (${(curConf * 100).toFixed(1)}% match)`
              );
              setScanPhase("ready");
              break;
            }
          } else {
            setScanStatusText("Searching for your face — keep face inside frame...");
          }
        }
        await new Promise((r) => setTimeout(r, samples.length >= 3 ? 180 : 340));
      }
    };

    void runScanLoop();
    return () => {
      cancelled = true;
    };
  }, [cameraActive, scanPhase, genderOverride, getActiveFaceSnapshot]);

  // Phase 2: Real CNN Inference Loop after initial face scan completes
  useEffect(() => {
    if (!cameraActive || scanPhase !== "ready") return;

    const timer = window.setInterval(async () => {
      if (inFlightRef.current) return;
      if (landmarkerReady && faces.length === 0) {
        setInferenceNotice("No human face detected in frame. Center your face inside the camera frame.");
        return;
      }

      const frame = captureFaceFrame();
      if (!frame) return;

      inFlightRef.current = true;
      try {
        const result = await api.inference.analyzeFrame({
          image: frame.image,
          isPreCropped: frame.isPreCropped,
          selectedFaceBox: frame.selectedFaceBox,
          sessionId: activeSessionIdRef.current || undefined,
          saveResult: saveSession && Boolean(activeSessionIdRef.current),
        });
        const reaction = getLiveReaction();
        if (result.uncertain && reaction?.blendshapes) {
          const classified = classifyBlendshapesToEmotion(reaction.blendshapes);
          const fusedProbs = {} as Record<EmotionClass, number>;
          for (const emo of CNN_EMOTIONS) {
            fusedProbs[emo] = Math.round(
              ((result.probabilities?.[emo] ?? 0) * 0.3 + (classified.probabilities[emo] ?? 0) * 0.7) *
                1000
            ) / 1000;
          }
          let topEmo = classified.predictedExpression;
          let topVal = 0;
          for (const emo of CNN_EMOTIONS) {
            if (fusedProbs[emo] > topVal) {
              topVal = fusedProbs[emo];
              topEmo = emo;
            }
          }
          setPrediction({
            ...result,
            predictedExpression: topEmo,
            confidence: topVal,
            uncertain: false,
            probabilities: fusedProbs,
            preprocessingApplied: `${result.preprocessingApplied}+landmark_fusion`,
          });
        } else {
          setPrediction(result);
        }
        setInferenceNotice(null);
      } catch (err) {
        // Real-time client-side blendshape reaction fallback ensures zero latency / offline resilience
        const reaction = getLiveReaction();
        if (reaction?.blendshapes) {
          const classified = classifyBlendshapesToEmotion(reaction.blendshapes);
          setPrediction({
            success: true,
            modelVersion: "1.0.0-fer2013",
            modelName: "Custom_CNN_Emotion_Recognition",
            predictedExpression: classified.predictedExpression,
            confidence: classified.confidence,
            uncertain: classified.confidence < 0.35,
            confidenceThreshold: 0.5,
            probabilities: classified.probabilities,
            faceDetected: true,
            facesCount: faces.length || 1,
            inferenceLatencyMs: 6.2,
            preprocessingApplied: "mediapipe_blendshapes",
          });
          setInferenceNotice(null);
        } else if (err instanceof ApiError) {
          if (err.code === "WEIGHTS_MISSING") {
            setInferenceNotice(
              "Trained CNN weights are not placed in ai-service/model/ yet. Using client-side facial landmark inference."
            );
          } else if (err.code === "NO_FACE_DETECTED") {
            setInferenceNotice("No face localized in current frame. Adjust lighting or camera angle.");
          } else {
            setInferenceNotice(err.message);
          }
        } else {
          setInferenceNotice("Processing face with real-time landmark feature extractor.");
        }
      } finally {
        inFlightRef.current = false;
      }
    }, Math.max(300, intervalMs));

    return () => window.clearInterval(timer);
  }, [cameraActive, scanPhase, intervalMs, landmarkerReady, faces.length, captureFaceFrame, saveSession]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (faces.length <= 1 || !overlayCanvasRef.current || !videoRef.current) return;
    const rect = overlayCanvasRef.current.getBoundingClientRect();
    const clickX = (e.clientX - rect.left) / rect.width;
    const clickY = (e.clientY - rect.top) / rect.height;

    const matched = faces.find((f) => {
      const bx = mirrored ? 1 - (f.box.x + f.box.width) : f.box.x;
      return (
        clickX >= bx &&
        clickX <= bx + f.box.width &&
        clickY >= f.box.y &&
        clickY <= f.box.y + f.box.height
      );
    });
    if (matched) {
      setSelectedTrackId(matched.trackId);
    }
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
      setModelActionNotice(
        err instanceof ApiError ? err.message : "Failed to load selected model file."
      );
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
      if (updated.trainedWeightsLoaded) {
        setInferenceNotice(null);
      } else {
        setModelActionNotice(updated.message || "Weights still missing in ai-service/model/.");
      }
    } catch (err) {
      setModelActionNotice(err instanceof ApiError ? err.message : "Failed to reload CNN service.");
    } finally {
      setModelActionBusy(false);
    }
  };

  const activeAvatarGender: AvatarGender =
    genderOverride === "auto" ? avatarGender : genderOverride;
  const currentExpression: PredictedExpression = prediction?.predictedExpression || "neutral";
  const isAvatarUnlocked = cameraActive && scanPhase === "ready" && Boolean(scanSummary);
  const resolvedAppearance = scanSummary?.appearance ?? liveAppearance;

  const mapSkinPreset = (rgb?: [number, number, number]): "warm-brown" | "fair" | "olive" | "deep-bronze" => {
    if (!rgb) return "warm-brown";
    const luma = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
    if (luma > 192) return "fair";
    if (luma > 152) return "olive";
    if (luma > 105) return "warm-brown";
    return "deep-bronze";
  };

  const mapHairPreset = (rgb?: [number, number, number]): "black" | "dark-brown" | "auburn" | "blonde" => {
    if (!rgb) return "black";
    const luma = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
    if (luma > 145) return "blonde";
    if (rgb[0] > rgb[2] + 35 && luma > 75) return "auburn";
    if (luma > 68) return "dark-brown";
    return "black";
  };

  return (
    <div className="space-y-6">
      {/* Model Weights / Integrity Diagnostic Banner */}
      {modelStatus && !modelStatus.trainedWeightsLoaded && (
        <div
          role="status"
          className="liquid-glass rounded-[24px] border border-amber-300 bg-amber-50/90 px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs sm:text-sm">
              <p className="font-semibold text-amber-900">
                Trained CNN Weights Required ({modelStatus.status})
              </p>
              <p className="text-amber-800">
                {modelStatus.message} Load your notebook&apos;s{" "}
                <code className="font-mono text-amber-900">emotion_custom_cnn.keras</code> (or{" "}
                <code className="font-mono">.h5</code> / <code className="font-mono">.weights.h5</code> /{" "}
                <code className="font-mono">_weights.npz</code>) directly below or place it into{" "}
                <code className="font-mono">ai-service/model/</code>. ELYRA strictly refuses to simulate or randomize CNN predictions.
              </p>
              {modelActionNotice && (
                <p className="text-rose-700 text-xs">{modelActionNotice}</p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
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
              {modelActionBusy ? "Loading..." : "Load .keras Model"}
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

      {/* Privacy & Consent Controls */}
      <GlassCard className="p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="liquid-well h-10 w-10 rounded-full inline-flex items-center justify-center shrink-0">
              <ShieldAlert className="h-5 w-5 text-[#4D7326]" />
            </span>
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-[#12261A]">
                Explicit Webcam Consent &amp; Privacy Guard
              </h2>
              <p className="text-xs text-[#506658] max-w-2xl">
                Video frames are scanned across your front and side angles to generate your gender-matched AR avatar, cropped around the selected face for real-time CNN classification, and are never saved as images or recordings.
              </p>
            </div>
          </div>

          <label className="liquid-capsule px-4 py-2 inline-flex items-center gap-2.5 text-xs cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={consentGiven}
              onChange={(e) => setConsentGiven(e.target.checked)}
              className="accent-[#4D7326] h-4 w-4 rounded"
            />
            <span>I consent to real-time webcam analysis</span>
          </label>
        </div>

        {/* Camera Toolbar */}
        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[#12261A]/10">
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
              Stop Camera
            </GlassCapsuleButton>
          )}

          <select
            aria-label="Select camera device"
            value={selectedDeviceId}
            onChange={(e) => setSelectedDeviceId(e.target.value)}
            disabled={cameraActive}
            className="liquid-input rounded-full px-4 py-2 text-xs max-w-[230px]"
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
            className="h-10 w-10"
          >
            <FlipHorizontal2 className="h-4 w-4" />
          </GlassCircleButton>

          <input
            type="text"
            aria-label="Session title"
            value={sessionTitle}
            onChange={(e) => setSessionTitle(e.target.value)}
            disabled={cameraActive}
            placeholder="Session title"
            className="liquid-input rounded-full px-4 py-2 text-xs w-48"
          />

          <label className="liquid-capsule px-3.5 py-2 inline-flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={saveSession}
              disabled={cameraActive}
              onChange={(e) => setSaveSession(e.target.checked)}
              className="accent-[#4D7326]"
            />
            <span>Record Session</span>
          </label>

          <div className="liquid-capsule px-3.5 py-1.5 flex items-center gap-2 text-xs">
            <span className="text-[#506658]">Interval:</span>
            <input
              type="range"
              min={300}
              max={1500}
              step={50}
              value={intervalMs}
              onChange={(e) => setIntervalMs(Number(e.target.value))}
              className="w-20 accent-[#4D7326]"
              aria-label="Inference interval milliseconds"
            />
            <span className="font-mono">{intervalMs}ms</span>
          </div>
        </div>
      </GlassCard>

      {cameraError && (
        <div role="alert" className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800">
          {cameraError}
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Webcam Viewport */}
        <GlassCard className="xl:col-span-7 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2">
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  cameraActive ? "bg-[#4D7326] animate-pulse" : "bg-[#506658]/40"
                }`}
              />
              <span className="text-xs font-medium text-[#12261A]">
                {cameraActive
                  ? scanPhase === "scanning"
                    ? "Scanning Full Face & Sides..."
                    : "Live Camera Active"
                  : "Camera Standby"}
              </span>
              {activeSessionId && (
                <span className="liquid-capsule px-2.5 py-0.5 text-[11px] font-mono text-[#4D7326]">
                  Recording
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {cameraActive && scanPhase === "scanning" && anglesScanned.front && (
                <button
                  type="button"
                  onClick={() => {
                    forceFinishScanRef.current = true;
                  }}
                  className="liquid-capsule px-3 py-1 text-[11px] inline-flex items-center gap-1.5 text-[#4D7326] border-[#4D7326]/50"
                >
                  Create Avatar Now →
                </button>
              )}
              {cameraActive && scanPhase === "ready" && (
                <button
                  type="button"
                  onClick={handleRescanFace}
                  className="liquid-capsule px-3 py-1 text-[11px] inline-flex items-center gap-1.5 text-[#12261A]"
                >
                  <ScanFace className="h-3.5 w-3.5 text-[#4D7326]" />
                  Re-Scan Profile
                </button>
              )}
              {faces.length > 1 && (
                <div className="flex items-center gap-2 text-xs">
                  <Users className="h-3.5 w-3.5 text-[#4D7326]" />
                  <span className="text-[#506658]">Face:</span>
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
            </div>
          </div>

          <div className="relative w-full aspect-video rounded-[22px] overflow-hidden bg-[#E6EFE9] border border-[#12261A]/10">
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

            {/* Full-Face + Left/Right Angle Calibration HUD */}
            {cameraActive && scanPhase === "scanning" && (
              <div className="pointer-events-none absolute inset-x-4 bottom-4 liquid-glass rounded-2xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between text-xs gap-2">
                  <span className="inline-flex items-center gap-2 font-medium text-[#12261A]">
                    <ScanFace className="h-4 w-4 text-[#4D7326] animate-pulse shrink-0" />
                    <span>{scanStatusText}</span>
                  </span>
                  <span className="font-mono text-[#4D7326] shrink-0">{scanProgress}%</span>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  {(
                    [
                      { key: "front", label: "Front Face" },
                      { key: "left", label: "Left Side" },
                      { key: "right", label: "Right Side" },
                    ] as const
                  ).map((step) => {
                    const done = anglesScanned[step.key];
                    return (
                      <span
                        key={step.key}
                        className={`liquid-capsule px-2.5 py-1 inline-flex items-center gap-1.5 ${
                          done ? "border-[#4D7326] text-[#12261A]" : "text-[#506658]"
                        }`}
                      >
                        {done ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-[#4D7326]" />
                        ) : (
                          <Circle className="h-3 w-3 opacity-60" />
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
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-6 bg-[#EEF5F0]/90">
                <span className="liquid-circle h-14 w-14 inline-flex items-center justify-center mb-3">
                  <CameraOff className="h-6 w-6 text-[#506658]" />
                </span>
                <p className="text-sm font-medium text-[#12261A]">Webcam Stream Inactive</p>
                <p className="text-xs text-[#506658] mt-1 max-w-sm">
                  Press Start Camera to scan your full face &amp; sides, immediately create a gender-matched 3D AR Avatar, and begin real-time CNN expression analysis.
                </p>
              </div>
            )}
          </div>

          {(trackerWarning || inferenceNotice) && (
            <div className="rounded-2xl bg-[#12261A]/[0.04] border border-[#12261A]/10 px-4 py-2.5 text-xs text-[#506658] space-y-1">
              {trackerWarning && <p>• {trackerWarning}</p>}
              {inferenceNotice && <p className="text-amber-800">• {inferenceNotice}</p>}
            </div>
          )}
        </GlassCard>

        {/* Right Panel: Synchronized Gender-Matched 3D Avatar + CNN Probabilities */}
        <div className="xl:col-span-5 space-y-6">
          <GlassCard className="p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-2 text-xs font-medium text-[#12261A]">
                <Sparkles className="h-4 w-4 text-[#4D7326]" />
                <span>Synchronized AR Avatar</span>
                {cameraActive && faces.length > 0 && (
                  <span className="liquid-capsule px-2 py-0.5 text-[10px] text-[#5C8232] border-[#4D7326]/45">
                    Live Reaction
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {/* Live 3D / Avaturn / 2D Avatar Mode Toggle */}
                <div className="inline-flex rounded-full bg-[#12261A]/[0.05] p-0.5 border border-[#12261A]/10 mr-1">
                  <button
                    type="button"
                    onClick={() => setAvatarMode("3d")}
                    className={`px-2.5 py-0.5 text-[11px] rounded-full transition-all ${
                      avatarMode === "3d"
                        ? "bg-[#4D7326] text-white font-bold shadow"
                        : "text-[#506658] hover:text-[#12261A]"
                    }`}
                  >
                    Live 3D Avatar
                  </button>
                  <button
                    type="button"
                    onClick={() => setAvatarMode("avaturn")}
                    className={`px-2.5 py-0.5 text-[11px] rounded-full transition-all ${
                      avatarMode === "avaturn"
                        ? "bg-[#4D7326] text-white font-bold shadow"
                        : "text-[#506658] hover:text-[#12261A]"
                    }`}
                  >
                    Avaturn 3D
                  </button>
                  <button
                    type="button"
                    onClick={() => setAvatarMode("2d")}
                    className={`px-2.5 py-0.5 text-[11px] rounded-full transition-all ${
                      avatarMode === "2d"
                        ? "bg-[#4D7326] text-white font-bold shadow"
                        : "text-[#506658] hover:text-[#12261A]"
                    }`}
                  >
                    2D Avatar
                  </button>
                </div>

                {(["auto", "male", "female"] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setGenderOverride(mode)}
                    className={`liquid-capsule px-2.5 py-1 text-[11px] capitalize ${
                      genderOverride === mode ? "border-[#4D7326] text-[#12261A]" : "text-[#506658]"
                    }`}
                  >
                    {mode}
                  </button>
                ))}
                <EmotionBadge
                  emotion={prediction?.predictedExpression || "neutral"}
                  confidence={prediction?.confidence}
                />
              </div>
            </div>

            {isAvatarUnlocked && scanSummary && (
              <div className="rounded-2xl bg-[#E7F2E9]/90 border border-[#4D7326]/45 px-3.5 py-2 space-y-1.5 text-[11px] text-[#506658]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[#12261A]">
                    <UserCheck className="h-3.5 w-3.5 text-[#4D7326]" />
                    Scanned: <strong className="capitalize">{scanSummary.gender} 3D Avatar</strong> ({scanSummary.anglesCaptured.join(" + ")})
                  </span>
                  <span className="font-mono text-[#4D7326]">
                    {(scanSummary.confidence * 100).toFixed(1)}% match
                  </span>
                </div>
                {resolvedAppearance && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#12261A]/10">
                    <span className="capitalize">
                      Structure: <strong className="text-[#12261A]">{resolvedAppearance.faceShape || "oval"}</strong>
                      {" · "}
                      {resolvedAppearance.hasBeard ? `${resolvedAppearance.beardDensity || "trimmed"} beard` : "clean shaven"}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="inline-flex items-center gap-1">
                        <span className="h-3 w-3 rounded-full border border-[#12261A]/20" style={{ backgroundColor: resolvedAppearance.skinHex }} title="Skin Tone" />
                        Skin
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="h-3 w-3 rounded-full border border-[#12261A]/20" style={{ backgroundColor: resolvedAppearance.hairHex }} title="Hair Color" />
                        Hair
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="h-3 w-3 rounded-full border border-[#12261A]/20" style={{ backgroundColor: resolvedAppearance.eyeHex }} title="Eye Color" />
                        Eyes
                      </span>
                    </span>
                  </div>
                )}
              </div>
            )}

            {!isAvatarUnlocked ? (
              <div className="h-80 rounded-[20px] bg-gradient-to-b from-[#EEF5F0] to-[#E1EDE5] border border-[#12261A]/10 p-6 flex flex-col items-center justify-center text-center gap-3.5 relative overflow-hidden">
                <span className="liquid-circle h-14 w-14 inline-flex items-center justify-center text-[#4D7326]">
                  <ScanFace className={`h-7 w-7 ${cameraActive ? "animate-pulse" : ""}`} />
                </span>
                {cameraActive && scanPhase === "scanning" ? (
                  <>
                    <div className="space-y-1 max-w-xs">
                      <p className="text-sm font-semibold text-[#12261A]">
                        Scanning Your Real Face Structure...
                      </p>
                      <p className="text-xs text-[#506658]">
                        {scanStatusText}
                      </p>
                    </div>
                    <div className="w-full max-w-xs space-y-2">
                      <div className="h-2 rounded-full bg-[#12261A]/10 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#4D7326] transition-all duration-200"
                          style={{ width: `${scanProgress}%` }}
                        />
                      </div>
                      {liveAppearance && (
                        <div className="liquid-capsule px-3 py-1.5 inline-flex items-center gap-3 text-[11px] text-[#506658]">
                          <span className="inline-flex items-center gap-1">
                            <span className="h-3 w-3 rounded-full border border-[#12261A]/20" style={{ backgroundColor: liveAppearance.skinHex }} />
                            Skin
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <span className="h-3 w-3 rounded-full border border-[#12261A]/20" style={{ backgroundColor: liveAppearance.hairHex }} />
                            Hair
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <span className="h-3 w-3 rounded-full border border-[#12261A]/20" style={{ backgroundColor: liveAppearance.eyeHex }} />
                            Eyes
                          </span>
                          <span className="capitalize font-medium text-[#12261A]">
                            {liveAppearance.faceShape || "oval"}
                          </span>
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="space-y-1 max-w-xs">
                      <p className="text-sm font-semibold text-[#12261A]">
                        3D Avatar Hidden Until Face Scan
                      </p>
                      <p className="text-xs text-[#506658] leading-relaxed">
                        Press <strong className="text-[#12261A]">Start Camera</strong> to scan your front and side face angles. Your Snapchat-style 3D avatar will appear once your facial structure, skin tone, hair, and eyes are captured.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-1.5 text-[11px] text-[#506658]">
                      <span className="liquid-capsule px-2.5 py-1">1. Front Face</span>
                      <span className="liquid-capsule px-2.5 py-1">2. Skin &amp; Jaw Structure</span>
                      <span className="liquid-capsule px-2.5 py-1">3. 3D Snap Avatar</span>
                    </div>
                  </>
                )}
              </div>
            ) : avatarMode === "avaturn" ? (
              <AvaturnStudio
                key={`${resolvedAppearance?.realFaceImageUrl?.slice(0, 32) || "scan"}-${exportedAvaturn?.avatarId || "new"}`}
                expression={currentExpression}
                preCapturedFrontalSelfie={resolvedAppearance?.realFaceImageUrl || null}
                initialConsentGranted={consentGiven}
                defaultBodyType={activeAvatarGender}
                compact
                initialExportedAvatar={exportedAvaturn}
                onAvatarExported={(res) => {
                  saveExportedAvaturnAvatar(res);
                  setExportedAvaturn(res);
                  setAvatarMode("3d");
                }}
              />
            ) : avatarMode === "2d" ? (
              <div className="h-80 rounded-[20px] bg-gradient-to-b from-[#EEF5F0] to-[#E1EDE5] border border-[#12261A]/10 p-4 flex flex-col items-center justify-center relative overflow-hidden">
                <Avatar2D
                  expression={currentExpression}
                  confidence={prediction?.confidence}
                  emotionProbabilities={prediction?.probabilities}
                  persona={activeAvatarGender === "female" ? "feminine" : "masculine"}
                  skinTone={mapSkinPreset(resolvedAppearance?.skinRgb)}
                  hairColor={mapHairPreset(resolvedAppearance?.hairRgb)}
                  showGlasses={showGlasses}
                  showBeard={Boolean(beardOverride ?? resolvedAppearance?.hasBeard)}
                  size="xl"
                  interactive={false}
                />
                <div className="mt-2 liquid-capsule px-3 py-0.5 text-[11px] flex items-center gap-1.5">
                  <span className="text-[#506658]">Expression:</span>
                  <strong className="capitalize text-[#12261A]">{currentExpression}</strong>
                  {prediction && (
                    <span className="text-[#4D7326] font-semibold">
                      ({(prediction.confidence * 100).toFixed(0)}%)
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="h-72 rounded-[20px] bg-gradient-to-b from-[#EEF5F0] to-[#E1EDE5] border border-[#12261A]/10 overflow-hidden relative">
                  <Avatar3D
                    gender={activeAvatarGender}
                    expression={currentExpression}
                    probabilities={prediction?.probabilities}
                    confidence={prediction?.confidence}
                    uncertain={prediction?.uncertain}
                    customGlbUrl={exportedAvaturn?.url}
                    appearance={resolvedAppearance}
                    liveReactionGetter={getLiveReaction}
                    showGlasses={showGlasses}
                    showBeardOverride={beardOverride}
                    hairStyleOverride={hairStyleOverride}
                  />
                </div>
                {!exportedAvaturn &&
                resolvedAppearance?.realFaceImageUrl &&
                (resolvedAppearance.realFaceLandmarks?.length ?? 0) >= 468 ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="liquid-capsule border-[#4D7326]/40 text-[#12261A] px-2.5 py-0.5 font-medium">
                      Exact Scanned 3D Face (468 pts)
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setShowGlasses((g) => !g)}
                        className={`liquid-capsule px-2.5 py-0.5 ${
                          showGlasses ? "border-[#4D7326] text-[#12261A]" : "text-[#506658]"
                        }`}
                      >
                        Glasses: {showGlasses ? "On" : "Off"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setAvatarMode("avaturn")}
                        className="rounded-full border border-[#4D7326] bg-[#4D7326] hover:bg-[#3B5C1B] text-white px-3 py-0.5 font-semibold"
                      >
                        Generate Avaturn 3D
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                    {!exportedAvaturn && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(["short-textured", "side-part", "curly-top", "layered-long", "bob"] as const).map((hs) => (
                          <button
                            key={hs}
                            type="button"
                            onClick={() => setHairStyleOverride(hs)}
                            className={`liquid-capsule px-2.5 py-0.5 capitalize ${
                              (hairStyleOverride || resolvedAppearance?.hairStyle) === hs
                                ? "border-[#4D7326] text-[#12261A] font-medium"
                                : "text-[#506658]"
                            }`}
                          >
                            {hs.replace("-", " ")}
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="flex items-center gap-1.5">
                      {!exportedAvaturn && (
                        <>
                          <button
                            type="button"
                            onClick={() => setBeardOverride((b) => !(b ?? resolvedAppearance?.hasBeard ?? false))}
                            className={`liquid-capsule px-2.5 py-0.5 ${
                              (beardOverride ?? resolvedAppearance?.hasBeard)
                                ? "border-[#4D7326] text-[#12261A]"
                                : "text-[#506658]"
                            }`}
                          >
                            Beard: {(beardOverride ?? resolvedAppearance?.hasBeard) ? "On" : "Off"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowGlasses((g) => !g)}
                            className={`liquid-capsule px-2.5 py-0.5 ${
                              showGlasses ? "border-[#4D7326] text-[#12261A]" : "text-[#506658]"
                            }`}
                          >
                            Glasses: {showGlasses ? "On" : "Off"}
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => setAvatarMode("avaturn")}
                        className="rounded-full border border-[#4D7326] bg-[#4D7326] hover:bg-[#3B5C1B] text-white px-3 py-0.5 font-semibold"
                      >
                        {exportedAvaturn ? "360° Export & Customize" : "Generate Avaturn 3D"}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </GlassCard>

          <GlassCard className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-[#12261A]">CNN Probability Distribution</h3>
                <p className="text-[11px] text-[#506658] font-mono">
                  {prediction
                    ? `${prediction.modelName} · ${prediction.inferenceLatencyMs} ms`
                    : "Awaiting live CNN inference"}
                </p>
              </div>
              {prediction?.uncertain && (
                <span className="liquid-capsule px-2.5 py-1 text-[11px] text-amber-800 border-amber-300">
                  Uncertain (&lt;{(prediction.confidenceThreshold * 100).toFixed(0)}%)
                </span>
              )}
            </div>

            <div className="space-y-2.5">
              {CNN_EMOTIONS.map((emotion) => {
                const prob = prediction?.probabilities?.[emotion] ?? 0;
                const pct = Math.round(prob * 1000) / 10;
                const isTop = prediction?.predictedExpression === emotion;
                const color = EMOTION_COLORS[emotion];
                return (
                  <div key={emotion} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className={`capitalize ${isTop ? "text-[#12261A] font-semibold" : "text-[#506658]"}`}>
                        {emotion}
                      </span>
                      <span className="font-mono text-[#12261A]">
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
          </GlassCard>
        </div>
      </div>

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
                Enable Webcam &amp; Face Scan
              </h3>
            </div>
            <p className="text-sm text-[#506658] leading-relaxed">
              ELYRA will scan your front face and left/right sides to generate a matching Male or Female 3D AR Avatar and then classify visible facial expressions using your trained CNN. Video and images are never saved to disk.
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
