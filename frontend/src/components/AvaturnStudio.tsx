import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AvaturnSDK,
  type AssetItem,
  type BodyItem,
  type EditableBodyProportions,
  type ExportAvatarResult,
} from "@avaturn/sdk";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Download,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Sparkles,
  UserCheck,
  XCircle,
} from "lucide-react";
import { GlassCard } from "./LiquidGlass";
import { AvaturnViewer3D } from "./AvaturnViewer3D";
import { useFaceTracking } from "../hooks/useFaceTracking";
import { api, ApiError } from "../services/apiClient";
import {
  encodePortraitSelfieDataUrl,
  validateSelfieFrame,
  type SelfieQualityReport,
} from "../services/selfieQuality";
import type { PredictedExpression } from "../types/elyra";

export interface AvaturnStudioProps {
  expression?: PredictedExpression;
  onAvatarExported?: (result: ExportAvatarResult) => void;
  initialExportedAvatar?: ExportAvatarResult | null;
  preCapturedFrontalSelfie?: string | null;
  initialConsentGranted?: boolean;
  defaultBodyType?: "male" | "female";
  compact?: boolean;
}

type StudioStage = "consent-camera" | "review" | "generating" | "editor" | "preview";

const INITIAL_QUALITY: SelfieQualityReport = {
  ready: false,
  score: 0,
  checks: {
    singleFace: false,
    centered: false,
    distance: false,
    frontalPose: false,
    lighting: false,
    exposure: false,
    sharpness: false,
  },
  metrics: {
    brightness: 0,
    overexposedRatio: 0,
    underexposedRatio: 0,
    sideBalanceDelta: 0,
    sharpnessVariance: 0,
  },
  issues: ["Grant consent and start your camera to validate lighting and front-facing alignment."],
  summary: "Camera standby",
};

export const AvaturnStudio: React.FC<AvaturnStudioProps> = ({
  expression = "neutral",
  onAvatarExported,
  initialExportedAvatar = null,
  preCapturedFrontalSelfie = null,
  initialConsentGranted = false,
  defaultBodyType = "male",
  compact = false,
}) => {
  const [stage, setStage] = useState<StudioStage>(
    initialExportedAvatar
      ? "preview"
      : preCapturedFrontalSelfie
        ? "review"
        : "consent-camera"
  );
  const [consentGranted, setConsentGranted] = useState(
    initialConsentGranted || Boolean(preCapturedFrontalSelfie)
  );
  const [bodyType, setBodyType] = useState<"male" | "female">(defaultBodyType);
  const [mirrored, setMirrored] = useState(true);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [quality, setQuality] = useState<SelfieQualityReport>(
    preCapturedFrontalSelfie
      ? {
          ...INITIAL_QUALITY,
          ready: true,
          score: 96,
          checks: {
            singleFace: true,
            centered: true,
            distance: true,
            frontalPose: true,
            lighting: true,
            exposure: true,
            sharpness: true,
          },
          issues: [],
          summary: "Validated frontal camera scan ready",
        }
      : INITIAL_QUALITY
  );

  const [frontalSelfie, setFrontalSelfie] = useState<string | null>(preCapturedFrontalSelfie);
  const [sideLeftSelfie, setSideLeftSelfie] = useState<string | null>(null);
  const [sideRightSelfie, setSideRightSelfie] = useState<string | null>(null);

  const [avaturnStatus, setAvaturnStatus] = useState<{
    apiConfigured: boolean;
    subdomainConfigured: boolean;
    fallbackSdkUrl: string;
  } | null>(null);
  const [sessionUrl, setSessionUrl] = useState<string | null>(null);
  const [sessionMode, setSessionMode] = useState<"api" | "subdomain" | "demo">("demo");
  const [avaturnUserId, setAvaturnUserId] = useState<string | null>(null);
  const [generationMessage, setGenerationMessage] = useState("Preparing Avaturn session...");
  const [sdkError, setSdkError] = useState<string | null>(null);
  const [needsKeyFallbackPrompt, setNeedsKeyFallbackPrompt] = useState(false);
  const [sdkLoaded, setSdkLoaded] = useState(false);
  const [sdkControlsSupported, setSdkControlsSupported] = useState(false);

  // Avaturn Customizer state populated via @avaturn/sdk methods
  const [assets, setAssets] = useState<AssetItem[]>([]);
  const [bodies, setBodies] = useState<BodyItem[]>([]);
  const [activeAssets, setActiveAssets] = useState<Record<string, string>>({});
  const [activeBodyId, setActiveBodyId] = useState<string>("");
  const [hairColor, setHairColor] = useState<`#${string}`>("#241914");
  const [skinToneCorrection, setSkinToneCorrection] = useState(0);
  const [proportions, setProportions] = useState<Record<EditableBodyProportions, number>>({
    head: 0,
    arms: 0,
    chest: 0,
  });
  const [exportingGlb, setExportingGlb] = useState(false);
  const [exportedResult, setExportedResult] = useState<ExportAvatarResult | null>(
    initialExportedAvatar
  );

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sampleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const sdkContainerRef = useRef<HTMLDivElement | null>(null);
  const sdkRef = useRef<AvaturnSDK | null>(null);
  const onExportedRef = useRef(onAvatarExported);
  useEffect(() => {
    onExportedRef.current = onAvatarExported;
  }, [onAvatarExported]);

  const { faces, getActiveFaceSnapshot, getLiveReaction, trackerWarning } = useFaceTracking({
    videoRef,
    overlayCanvasRef,
    active: cameraActive && stage === "consent-camera",
    mirrored,
    scanningMode: true,
  });

  const facesCountRef = useRef(0);
  useEffect(() => {
    facesCountRef.current = faces.length;
  }, [faces.length]);

  // Fetch backend Avaturn configuration status cleanly on mount
  useEffect(() => {
    let mounted = true;
    api.avaturn
      .status()
      .then((res) => {
        if (mounted) setAvaturnStatus(res);
      })
      .catch(() => {
        if (mounted) {
          setAvaturnStatus({
            apiConfigured: false,
            subdomainConfigured: Boolean(import.meta.env.VITE_AVATURN_SUBDOMAIN),
            fallbackSdkUrl: import.meta.env.VITE_AVATURN_SUBDOMAIN
              ? `https://${import.meta.env.VITE_AVATURN_SUBDOMAIN}.avaturn.dev`
              : "https://demo.avaturn.dev",
          });
        }
      });
    return () => {
      mounted = false;
    };
  }, []);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  const destroySdk = useCallback(() => {
    if (sdkRef.current) {
      try {
        sdkRef.current.destroy();
      } catch {
        // Ignore cleanup errors
      }
      sdkRef.current = null;
    }
    if (sdkContainerRef.current) {
      sdkContainerRef.current.innerHTML = "";
    }
    setSdkLoaded(false);
    setSdkControlsSupported(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
      destroySdk();
    };
  }, [stopCamera, destroySdk]);

  // Attach MediaStream once video element renders cleanly
  useEffect(() => {
    if (!cameraActive || !streamRef.current || !videoRef.current) return;
    const video = videoRef.current;
    if (video.srcObject !== streamRef.current) {
      video.srcObject = streamRef.current;
      void video.play().catch(() => {});
    }
  }, [cameraActive, stage]);

  // Real-time Selfie Quality, Lighting & Front-Facing Alignment monitor
  useEffect(() => {
    if (!cameraActive || stage !== "consent-camera") return;

    const timer = window.setInterval(() => {
      const video = videoRef.current;
      if (!video || video.readyState < 2 || !video.videoWidth) return;

      if (!sampleCanvasRef.current) {
        sampleCanvasRef.current = document.createElement("canvas");
      }
      const sc = sampleCanvasRef.current;
      if (sc.width !== video.videoWidth || sc.height !== video.videoHeight) {
        sc.width = video.videoWidth;
        sc.height = video.videoHeight;
      }
      const sCtx = sc.getContext("2d", { willReadFrequently: true });
      if (!sCtx) return;
      sCtx.drawImage(video, 0, 0, sc.width, sc.height);

      const primary = getActiveFaceSnapshot();
      const detectedCount = facesCountRef.current || (primary ? 1 : 0);
      const reaction = getLiveReaction();

      const report = validateSelfieFrame(
        sc,
        detectedCount,
        primary?.box ?? null,
        reaction
          ? { yaw: reaction.headYaw, pitch: reaction.headPitch, roll: reaction.headRoll }
          : primary
            ? { yaw: primary.yaw, pitch: 0, roll: 0 }
            : null
      );
      setQuality(report);
    }, 280);

    return () => window.clearInterval(timer);
  }, [cameraActive, stage, getActiveFaceSnapshot, getLiveReaction]);

  const handleStartCamera = async () => {
    if (!consentGranted) {
      setCameraError("Please grant facial capture consent before activating your camera.");
      return;
    }
    setCameraError(null);
    setSdkError(null);
    setCameraStarting(true);

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("Camera access requires a modern browser over HTTPS or localhost.");
      setCameraStarting(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "user",
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
    } catch (err) {
      const msg =
        err instanceof Error && err.name === "NotAllowedError"
          ? "Camera permission denied. Allow camera access in browser site settings and retry."
          : err instanceof Error
            ? `Unable to access camera: ${err.message}`
            : "Camera hardware unavailable.";
      setCameraError(msg);
    } finally {
      setCameraStarting(false);
    }
  };

  const handleCaptureSelfie = () => {
    const video = videoRef.current;
    if (!video || !quality.ready) return;
    const encoded = encodePortraitSelfieDataUrl(video, mirrored, 1024);
    if (!encoded) {
      setCameraError("Failed to encode portrait image from camera frame. Try again.");
      return;
    }
    setFrontalSelfie(encoded);
    stopCamera();
    setStage("review");
  };

  const handleCaptureOptionalAngle = (side: "left" | "right") => {
    const video = videoRef.current;
    if (!video) return;
    const encoded = encodePortraitSelfieDataUrl(video, mirrored, 900);
    if (!encoded) return;
    if (side === "left") setSideLeftSelfie(encoded);
    else setSideRightSelfie(encoded);
  };

  const openWebSdkCreatorSession = useCallback(async () => {
    // Release webcam hardware first so Avaturn's embedded iframe can use camera freely if needed
    stopCamera();
    setSdkError(null);
    setNeedsKeyFallbackPrompt(false);
    setGenerationMessage("Initializing Avaturn SDK Creator session...");
    setStage("generating");

    try {
      const res = await api.avaturn.createSession({
        userId: avaturnUserId ?? undefined,
        sessionType: "create",
      });
      if (res.userId) setAvaturnUserId(res.userId);
      setSessionMode(res.mode);
      setSessionUrl(res.sessionUrl);
      setStage("editor");
    } catch (err) {
      const fallbackUrl =
        avaturnStatus?.fallbackSdkUrl ||
        (import.meta.env.VITE_AVATURN_SUBDOMAIN
          ? `https://${import.meta.env.VITE_AVATURN_SUBDOMAIN}.avaturn.dev`
          : "https://demo.avaturn.dev");
      if (err instanceof ApiError && err.status === 503) {
        setSessionMode("demo");
        setSessionUrl(fallbackUrl);
        setStage("editor");
        return;
      }
      setSdkError(err instanceof Error ? err.message : "Failed to launch Avaturn SDK session.");
      setStage("review");
    }
  }, [avaturnUserId, avaturnStatus, stopCamera]);

  const handleGenerateAvatarFromSelfie = async () => {
    if (!consentGranted || !frontalSelfie) {
      setSdkError("Consented front-facing selfie capture is required.");
      return;
    }

    setSdkError(null);
    setNeedsKeyFallbackPrompt(false);
    setGenerationMessage("Securely uploading validated facial selfie to Avaturn AI...");
    setStage("generating");

    try {
      const res = await api.avaturn.uploadSelfie({
        consentGranted: true,
        bodyType,
        telephoto: false,
        userId: avaturnUserId ?? undefined,
        imageFrontal: frontalSelfie,
        imageSide1: sideLeftSelfie ?? undefined,
        imageSide2: sideRightSelfie ?? undefined,
      });
      setAvaturnUserId(res.userId);
      setSessionMode("api");
      setSessionUrl(res.sessionUrl);
      setGenerationMessage("Loading reconstructed 3D avatar into Avaturn Customizer...");
      setStage("editor");
    } catch (err) {
      if (err instanceof ApiError && err.code === "AVATURN_API_KEY_NOT_CONFIGURED") {
        // Seamlessly continue directly in Avaturn Web SDK Creator instead of blocking with an error wall
        setNeedsKeyFallbackPrompt(true);
        await openWebSdkCreatorSession();
      } else {
        setSdkError(err instanceof Error ? err.message : "Avaturn reconstruction failed.");
        setStage("review");
      }
    }
  };

  // Mount & wire @avaturn/sdk inside editor stage
  useEffect(() => {
    if (stage !== "editor" || !sessionUrl || !sdkContainerRef.current) return;

    destroySdk();
    let cancelled = false;
    const sdk = new AvaturnSDK();
    sdkRef.current = sdk;

    const hydrateEditorLists = async () => {
      try {
        const [assetList, bodyList, curActive, curBody, curProp] = await Promise.all([
          sdk.getAssetList(),
          sdk.getBodyList(),
          sdk.getActiveAssets(),
          sdk.getActiveBody(),
          sdk.getBodyProportions().catch(() => ({ head: 0, arms: 0, chest: 0 })),
        ]);
        if (cancelled) return;
        setAssets(assetList);
        setBodies(bodyList);
        setActiveAssets(curActive as unknown as Record<string, string>);
        setActiveBodyId(curBody.id);
        setProportions(curProp);
        setSdkControlsSupported(true);
      } catch {
        // Free subdomain sessions expose full controls inside the Avaturn iframe itself
        if (!cancelled) setSdkControlsSupported(false);
      }
    };

    sdk.on("load", () => {
      if (cancelled) return;
      setSdkLoaded(true);
      void hydrateEditorLists();
    });

    sdk.on("assetSet", (assetId) => {
      if (cancelled) return;
      void sdk.getActiveAssets().then((active) => {
        if (!cancelled) setActiveAssets(active as unknown as Record<string, string>);
      });
      void assetId;
    });

    sdk.on("bodySet", (bodyId) => {
      if (!cancelled) setActiveBodyId(bodyId);
    });

    sdk.on("export", (result) => {
      if (cancelled) return;
      setExportingGlb(false);
      setExportedResult(result);
      onExportedRef.current?.(result);
      setStage("preview");
    });

    sdk.on("error", (err) => {
      if (!cancelled) {
        setSdkError(err.message || `Avaturn SDK error (${err.type}).`);
        setExportingGlb(false);
      }
    });

    sdk
      .init(sdkContainerRef.current, {
        url: sessionUrl,
        iframeClassName: compact
          ? "w-full h-full min-h-[660px] rounded-2xl border-0"
          : "w-full h-full min-h-[680px] rounded-2xl border-0",
      })
      .then(() => {
        if (!cancelled) {
          setSdkLoaded(true);
          void hydrateEditorLists();
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setSdkError(
            err instanceof Error ? err.message : "Failed to initialize Avaturn Web SDK iframe."
          );
        }
      });

    return () => {
      cancelled = true;
      destroySdk();
    };
  }, [stage, sessionUrl, destroySdk, compact]);

  const handleSelectAsset = async (id: string) => {
    if (!sdkRef.current) return;
    try {
      await sdkRef.current.setActiveAsset(id);
      const next = await sdkRef.current.getActiveAssets();
      setActiveAssets(next as unknown as Record<string, string>);
    } catch (err) {
      setSdkError(err instanceof Error ? err.message : "Could not apply customization asset.");
    }
  };

  const handleSelectBody = async (id: string) => {
    if (!sdkRef.current) return;
    try {
      await sdkRef.current.setActiveBody(id);
      setActiveBodyId(id);
    } catch (err) {
      setSdkError(err instanceof Error ? err.message : "Could not switch body preset.");
    }
  };

  const handleProportionChange = async (key: EditableBodyProportions, value: number) => {
    setProportions((prev) => ({ ...prev, [key]: value }));
    if (!sdkRef.current) return;
    try {
      await sdkRef.current.setBodyProportions(key, value);
    } catch {
      // Non-fatal if session lacks API custom-proportion capability
    }
  };

  const handleHairColorChange = async (hex: `#${string}`) => {
    setHairColor(hex);
    if (!sdkRef.current) return;
    try {
      await sdkRef.current.setHairColor(hex);
    } catch {
      // Ignore if session controls are handled inside iframe
    }
  };

  const handleSkinToneCorrection = async (val: number) => {
    setSkinToneCorrection(val);
    if (!sdkRef.current) return;
    try {
      await sdkRef.current.setSkinToneCorrection(val);
    } catch {
      // Ignore if handled inside iframe
    }
  };

  const handleTriggerExportToPreview = async () => {
    if (!sdkRef.current) return;
    setExportingGlb(true);
    setSdkError(null);
    try {
      const result = await sdkRef.current.exportAvatar();
      if (result?.url) {
        setExportedResult(result);
        onExportedRef.current?.(result);
        setStage("preview");
      }
    } catch (err) {
      setSdkError(
        err instanceof Error
          ? err.message
          : "Complete your avatar inside the Avaturn editor below and click Next inside Avaturn to export your 3D GLB."
      );
    } finally {
      setExportingGlb(false);
    }
  };

  const handleRescan = () => {
    destroySdk();
    stopCamera();
    setFrontalSelfie(null);
    setSideLeftSelfie(null);
    setSideRightSelfie(null);
    setExportedResult(null);
    setSessionUrl(null);
    setSdkError(null);
    setNeedsKeyFallbackPrompt(false);
    setQuality(INITIAL_QUALITY);
    setStage("consent-camera");
  };

  const hairAssets = useMemo(
    () => assets.filter((a) => a.category === "hairAndHeadwear").slice(0, 12),
    [assets]
  );
  const clothingAssets = useMemo(
    () => assets.filter((a) => a.category === "clothing").slice(0, 12),
    [assets]
  );

  return (
    <div className="space-y-6">
      {/* Step Header & Rescan Controls */}
      <GlassCard className={compact ? "p-3.5 space-y-3" : "p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"}>
        {!compact && (
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#4D7326]">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Avaturn Realistic 3D Avatar Reconstruction</span>
            </div>
            <h3 className="text-xl font-bold text-[#12261A]">
              Selfie-to-3D GLB Avatar Generator (@avaturn/sdk)
            </h3>
            <p className="text-xs text-[#506658]">
              Capture a validated front-facing selfie, generate your realistic 3D head &amp; body mesh,
              customize hairstyles, outfits, and proportions, preview in 360° Three.js, and export GLB / glTF.
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {(["consent-camera", "review", "editor", "preview"] as const).map((stepKey, idx) => {
            const labels: Record<string, string> = {
              "consent-camera": "1. Consent & Scan",
              review: "2. Validate Selfie",
              editor: "3. Avaturn Customizer",
              preview: "4. 360° Preview & Export",
            };
            const isCurrent = stage === stepKey || (stage === "generating" && stepKey === "review");
            const canJump =
              (stepKey === "preview" && Boolean(exportedResult)) ||
              (stepKey === "editor" && Boolean(sessionUrl));
            return (
              <button
                key={stepKey}
                type="button"
                disabled={!canJump && !isCurrent}
                onClick={() => canJump && setStage(stepKey)}
                className={`rounded-full border px-3 py-1 text-[11px] font-medium transition-all ${
                  isCurrent
                    ? "border-[#4D7326] bg-[#4D7326] text-white font-semibold shadow-sm"
                    : canJump
                      ? "liquid-capsule border-[#4D7326]/30 text-[#12261A] hover:border-[#4D7326]"
                      : "liquid-capsule text-[#506658]/70 opacity-60 cursor-default"
                }`}
              >
                {labels[stepKey] || idx + 1}
              </button>
            );
          })}

          <button
            type="button"
            onClick={handleRescan}
            className="liquid-capsule border-[#12261A]/20 px-3 py-1 text-xs font-semibold text-[#12261A] flex items-center gap-1.5"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Rescan Face</span>
          </button>
        </div>
      </GlassCard>

      {sdkError && (
        <div
          role="alert"
          className="rounded-2xl bg-red-50/95 border border-red-200 p-4 text-xs text-red-800 space-y-2.5"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />
            <div className="space-y-1">
              <p className="font-semibold">Avaturn Reconstruction Notice</p>
              <p>{sdkError}</p>
            </div>
          </div>
          {needsKeyFallbackPrompt && (
            <div className="flex flex-wrap items-center gap-2 pt-1 pl-6">
              <button
                type="button"
                onClick={() => void openWebSdkCreatorSession()}
                className="rounded-full border border-[#4D7326] bg-[#4D7326] hover:bg-[#3B5C1B] text-white px-4 py-1.5 text-xs font-semibold shadow-sm transition-colors"
              >
                Launch Interactive Avaturn Web SDK Creator
              </button>
              <span className="text-[11px] text-[#506658]">
                ({avaturnStatus?.fallbackSdkUrl || "https://demo.avaturn.dev"})
              </span>
            </div>
          )}
        </div>
      )}

      {/* STAGE 1: Consent + Camera Capture + Quality Gate */}
      {stage === "consent-camera" && (
        <div className={compact ? "space-y-4" : "grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"}>
          <GlassCard className={compact ? "p-4 space-y-4" : "lg:col-span-7 p-5 space-y-4"}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#12261A]">
                <Camera className="h-4 w-4 text-[#4D7326]" />
                <span>Front-Facing Camera Alignment</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMirrored((m) => !m)}
                  className="liquid-capsule px-3 py-1 text-[11px] text-[#506658]"
                >
                  Mirror: {mirrored ? "On" : "Off"}
                </button>
                {cameraActive ? (
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="liquid-capsule border-red-300 px-3 py-1 text-[11px] text-red-700 font-medium"
                  >
                    Stop Camera
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!consentGranted || cameraStarting}
                    onClick={() => void handleStartCamera()}
                    className="rounded-full border border-[#4D7326] bg-[#4D7326] hover:bg-[#3B5C1B] text-white px-4 py-1.5 text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-colors disabled:opacity-50"
                  >
                    {cameraStarting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Camera className="h-3.5 w-3.5" />
                    )}
                    <span>Allow Camera &amp; Scan</span>
                  </button>
                )}
              </div>
            </div>

            <div className="relative aspect-video rounded-[20px] bg-[#EEF5F0] border border-[#12261A]/10 overflow-hidden flex items-center justify-center">
              {cameraActive ? (
                <>
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className={`w-full h-full object-cover ${mirrored ? "-scale-x-100" : ""}`}
                  />
                  <canvas
                    ref={overlayCanvasRef}
                    className={`pointer-events-none absolute inset-0 w-full h-full ${mirrored ? "-scale-x-100" : ""}`}
                  />
                  {/* Center Oval Alignment Guide */}
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div
                      className={`w-48 h-64 sm:w-56 sm:h-72 rounded-full border-2 border-dashed transition-colors ${
                        quality.ready ? "border-[#65A30D] bg-[#65A30D]/5" : "border-amber-500/80"
                      }`}
                    />
                  </div>
                  <div className="pointer-events-none absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
                    <span
                      className={`liquid-capsule px-3 py-1 text-xs font-semibold ${
                        quality.ready
                          ? "border-[#4D7326] bg-white/90 text-[#12261A]"
                          : "border-amber-400 bg-white/90 text-amber-800"
                      }`}
                    >
                      {quality.summary} ({quality.score}%)
                    </span>
                  </div>
                </>
              ) : (
                <div className="text-center space-y-3 p-6 max-w-sm">
                  <div className="mx-auto h-14 w-14 rounded-2xl bg-[#4D7326]/10 text-[#4D7326] flex items-center justify-center">
                    <UserCheck className="h-7 w-7" />
                  </div>
                  <p className="text-sm font-semibold text-[#12261A]">
                    Explicit Consent &amp; Front Camera Required
                  </p>
                  <p className="text-xs text-[#506658]">
                    Review the consent notice on the right, grant permission, and align your face inside the guide to capture a sharp front-facing photo.
                  </p>
                </div>
              )}
            </div>

            {cameraError && (
              <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-xl p-2.5">
                {cameraError}
              </p>
            )}
            {trackerWarning && (
              <p className="text-[11px] text-[#506658]">{trackerWarning}</p>
            )}

            {cameraActive && (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => handleCaptureOptionalAngle("left")}
                    className="liquid-capsule px-3 py-1 text-[#506658]"
                  >
                    {sideLeftSelfie ? "Left Profile Captured" : "+ Left Side (Optional)"}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCaptureOptionalAngle("right")}
                    className="liquid-capsule px-3 py-1 text-[#506658]"
                  >
                    {sideRightSelfie ? "Right Profile Captured" : "+ Right Side (Optional)"}
                  </button>
                </div>
                <button
                  type="button"
                  disabled={!quality.ready}
                  onClick={handleCaptureSelfie}
                  className="rounded-full border border-[#4D7326] bg-[#4D7326] hover:bg-[#3B5C1B] text-white px-5 py-2 text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-colors disabled:opacity-45"
                >
                  <Camera className="h-3.5 w-3.5" />
                  <span>Capture Front-Facing Selfie</span>
                </button>
              </div>
            )}
          </GlassCard>

          {/* Right Panel: Biometric Consent + Real-time Validation Checklist */}
          <div className={compact ? "space-y-4" : "lg:col-span-5 space-y-4"}>
            <GlassCard className="p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#12261A]">
                <ShieldCheck className="h-4 w-4 text-[#4D7326]" />
                <span>Facial Data Security &amp; Consent</span>
              </div>
              <p className="text-xs text-[#506658] leading-relaxed">
                Your captured facial photo is transmitted over HTTPS solely to reconstruct your personalized 3D avatar via Avaturn. ELYRA does not write raw selfie files to disk or sell biometric data.
              </p>
              <label className="flex items-start gap-2.5 cursor-pointer rounded-xl bg-[#EEF5F0]/80 p-3 border border-[#12261A]/10">
                <input
                  type="checkbox"
                  checked={consentGranted}
                  onChange={(e) => setConsentGranted(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#4D7326]"
                />
                <span className="text-xs text-[#12261A] font-medium">
                  I consent to capturing and processing my facial image to generate my 3D avatar with Avaturn SDK.
                </span>
              </label>

              <div className="pt-1 flex items-center justify-between gap-2 text-xs">
                <span className="text-[#506658] font-medium">Base Body Rig:</span>
                <div className="inline-flex rounded-full bg-[#12261A]/[0.05] p-0.5 border border-[#12261A]/10">
                  {(["male", "female"] as const).map((bt) => (
                    <button
                      key={bt}
                      type="button"
                      onClick={() => setBodyType(bt)}
                      className={`px-3 py-1 rounded-full capitalize text-xs transition-all ${
                        bodyType === bt
                          ? "bg-[#4D7326] text-white font-semibold"
                          : "text-[#506658]"
                      }`}
                    >
                      {bt}
                    </button>
                  ))}
                </div>
              </div>
            </GlassCard>

            <GlassCard className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-[#12261A]">Live Capture Quality Checks</span>
                <span className="text-xs font-mono text-[#4D7326] font-bold">{quality.score}%</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {(
                  [
                    ["singleFace", "Single Face Detected"],
                    ["centered", "Centered Framing"],
                    ["distance", "Optimal Distance"],
                    ["frontalPose", "Front-Facing Pose"],
                    ["lighting", "Balanced Lighting"],
                    ["exposure", "No Glare / Clipping"],
                    ["sharpness", "Sharp Focus"],
                  ] as const
                ).map(([key, label]) => {
                  const ok = quality.checks[key];
                  return (
                    <div
                      key={key}
                      className={`flex items-center gap-2 rounded-xl px-2.5 py-1.5 border ${
                        ok
                          ? "bg-[#4D7326]/10 border-[#4D7326]/30 text-[#12261A]"
                          : "bg-white/50 border-[#12261A]/10 text-[#506658]"
                      }`}
                    >
                      {ok ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#4D7326] shrink-0" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                      )}
                      <span>{label}</span>
                    </div>
                  );
                })}
              </div>
            </GlassCard>
          </div>
        </div>
      )}

      {/* STAGE 2: Review Captured Selfie & Submit */}
      {stage === "review" && frontalSelfie && (
        <GlassCard className={compact ? "p-4 space-y-4 overflow-hidden" : "p-6 space-y-5 overflow-hidden"}>
          <div className={compact ? "flex flex-col gap-4 items-center text-center" : "flex flex-col md:flex-row gap-6 items-center"}>
            <div
              className={
                compact
                  ? "w-44 h-44 rounded-2xl overflow-hidden border border-[#12261A]/15 bg-[#EEF5F0] shrink-0"
                  : "w-56 h-56 rounded-2xl overflow-hidden border border-[#12261A]/15 bg-[#EEF5F0] shrink-0"
              }
            >
              <img
                src={frontalSelfie}
                alt="Validated front-facing facial capture"
                className="w-full h-full object-cover"
              />
            </div>
            <div className={compact ? "space-y-2.5 w-full min-w-0" : "space-y-3 flex-1 min-w-0"}>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4D7326]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>Front-Facing Capture Validated ({quality.score}% quality)</span>
              </div>
              <h4 className="text-base sm:text-lg font-bold text-[#12261A]">
                Ready for Avaturn 3D Facial Reconstruction
              </h4>
              <p className="text-xs text-[#506658] leading-relaxed">
                Preserves your eye geometry, nose bridge, lip shape, skin tone, and jawline using Avaturn&apos;s 3D reconstruction pipeline.
                {(sideLeftSelfie || sideRightSelfie) &&
                  " Multi-angle profile captures attached for enhanced ear and jaw depth."}
              </p>

              <div className={compact ? "flex flex-wrap justify-center items-center gap-2.5 pt-1" : "flex flex-wrap items-center gap-3 pt-2"}>
                <button
                  type="button"
                  onClick={() => void handleGenerateAvatarFromSelfie()}
                  className="rounded-full border border-[#4D7326] bg-[#4D7326] hover:bg-[#3B5C1B] text-white px-4 py-2 text-xs font-semibold inline-flex items-center gap-2 shadow-sm transition-colors"
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0" />
                  <span>Generate Realistic 3D Avatar</span>
                </button>
                <button
                  type="button"
                  onClick={handleRescan}
                  className="liquid-capsule px-4 py-2 text-xs font-medium text-[#12261A] inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                  <span>Retake / Rescan Selfie</span>
                </button>
              </div>
            </div>
          </div>
        </GlassCard>
      )}

      {/* STAGE 2.5: Loading */}
      {stage === "generating" && (
        <GlassCard className="p-12 flex flex-col items-center justify-center text-center space-y-3">
          <Loader2 className="h-9 w-9 animate-spin text-[#4D7326]" />
          <p className="text-sm font-semibold text-[#12261A]">{generationMessage}</p>
          <p className="text-xs text-[#506658] max-w-md">
            Preserving facial geometry, skin tone, eye shape, nose, lips, and jawline without synthetic placeholders...
          </p>
        </GlassCard>
      )}

      {/* STAGE 3: Embedded Avaturn SDK Editor + Hair/Clothing/Body Proportion Customizer */}
      {stage === "editor" && (
        <div className={compact ? "space-y-4" : "grid grid-cols-1 xl:grid-cols-12 gap-6 items-start"}>
          <GlassCard className={compact ? "p-3 space-y-3" : "xl:col-span-8 p-4 space-y-3"}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#12261A]">
                <Sliders className="h-3.5 w-3.5 text-[#4D7326]" />
                <span>
                  Avaturn Interactive 3D Editor ({sessionMode === "api" ? "API Session" : "Web SDK Session"})
                </span>
              </div>
              <div className="flex items-center gap-2">
                {sdkLoaded && sdkControlsSupported && (
                  <button
                    type="button"
                    disabled={exportingGlb}
                    onClick={() => void handleTriggerExportToPreview()}
                    className="rounded-full border border-[#4D7326] bg-[#4D7326] hover:bg-[#3B5C1B] text-white px-4 py-1.5 text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-colors"
                  >
                    {exportingGlb ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    )}
                    <span>Finish &amp; Open 360° Preview</span>
                  </button>
                )}
              </div>
            </div>

            {needsKeyFallbackPrompt && frontalSelfie && (
              <div className="rounded-xl bg-[#4D7326]/10 border border-[#4D7326]/25 p-3 text-xs flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src={frontalSelfie}
                    alt="Validated selfie"
                    className="h-11 w-11 rounded-lg object-cover border border-[#12261A]/15 shrink-0"
                  />
                  <div className="text-[11px] text-[#12261A] min-w-0">
                    <p className="font-semibold">
                      Scan QR on phone OR upload selfie inside Avaturn below
                    </p>
                    <p className="text-[#506658]">
                      Customize hair &amp; outfit in Avaturn, then click <strong>Next</strong> inside the frame to import into 3D preview.
                    </p>
                  </div>
                </div>
                <a
                  href={frontalSelfie}
                  download="avaturn-validated-selfie.jpg"
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#4D7326] bg-[#4D7326] hover:bg-[#3B5C1B] text-white px-3.5 py-1.5 text-[11px] font-semibold shrink-0"
                >
                  <Download className="h-3 w-3" />
                  <span>Download Selfie (.jpg)</span>
                </a>
              </div>
            )}

            <div
              className={
                compact
                  ? "relative h-[660px] w-full rounded-2xl overflow-hidden bg-[#EEF5F0] border border-[#12261A]/10"
                  : "relative h-[680px] w-full rounded-2xl overflow-hidden bg-[#EEF5F0] border border-[#12261A]/10"
              }
            >
              <div ref={sdkContainerRef} className="w-full h-full" />
              {!sdkLoaded && (
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#EEF5F0]/80 text-xs text-[#506658]">
                  <Loader2 className="h-6 w-6 animate-spin text-[#4D7326]" />
                  <span>Loading Avaturn 3D Editor...</span>
                </div>
              )}
            </div>
          </GlassCard>

          <GlassCard className={compact ? "p-4 space-y-4" : "xl:col-span-4 p-5 space-y-4"}>
            <h4 className="text-sm font-bold text-[#12261A]">
              Customize Hairstyles, Clothing &amp; Proportions
            </h4>
            {needsKeyFallbackPrompt && frontalSelfie && (
              <div className="rounded-xl bg-[#4D7326]/10 border border-[#4D7326]/25 p-3 text-xs space-y-2">
                <div className="flex items-center gap-2.5">
                  <img
                    src={frontalSelfie}
                    alt="Validated selfie"
                    className="h-12 w-12 rounded-lg object-cover border border-[#12261A]/15 shrink-0"
                  />
                  <div className="text-[11px] text-[#12261A]">
                    <p className="font-semibold">Validated Selfie Ready ({quality.score}%)</p>
                    <p className="text-[#506658]">Use webcam inside Avaturn or upload this saved selfie:</p>
                  </div>
                </div>
                <a
                  href={frontalSelfie}
                  download="avaturn-validated-selfie.jpg"
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#4D7326] bg-[#4D7326] hover:bg-[#3B5C1B] text-white px-3.5 py-1 text-[11px] font-semibold"
                >
                  <Download className="h-3 w-3" />
                  <span>Download Validated Selfie (.jpg)</span>
                </a>
              </div>
            )}

            {sdkControlsSupported ? (
              <div className="space-y-4 text-xs">
                {bodies.length > 0 && (
                  <div className="space-y-1.5">
                    <span className="font-semibold text-[#12261A]">Body Type</span>
                    <div className="flex flex-wrap gap-1.5">
                      {bodies.slice(0, 6).map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => void handleSelectBody(b.id)}
                          className={`liquid-capsule px-2.5 py-1 capitalize ${
                            activeBodyId === b.id
                              ? "border-[#4D7326] text-[#12261A] font-semibold"
                              : "text-[#506658]"
                          }`}
                        >
                          {b.gender} #{b.id.slice(0, 4)}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {hairAssets.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#12261A]">Hairstyles</span>
                      <input
                        type="color"
                        aria-label="Hair color"
                        value={hairColor}
                        onChange={(e) => void handleHairColorChange(e.target.value as `#${string}`)}
                        className="h-6 w-8 rounded cursor-pointer border-0 bg-transparent"
                      />
                    </div>
                    <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                      {hairAssets.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => void handleSelectAsset(item.id)}
                          className={`liquid-capsule px-2.5 py-1 ${
                            activeAssets.hairAndHeadwear === item.id
                              ? "border-[#4D7326] text-[#12261A] font-semibold"
                              : "text-[#506658]"
                          }`}
                        >
                          {item.alias || item.id.slice(0, 10)}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {clothingAssets.length > 0 && (
                  <div className="space-y-1.5">
                    <span className="font-semibold text-[#12261A]">Clothing</span>
                    <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                      {clothingAssets.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => void handleSelectAsset(item.id)}
                          className={`liquid-capsule px-2.5 py-1 ${
                            activeAssets.clothing === item.id
                              ? "border-[#4D7326] text-[#12261A] font-semibold"
                              : "text-[#506658]"
                          }`}
                        >
                          {item.alias || item.id.slice(0, 10)}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-2.5 pt-1">
                  <span className="font-semibold text-[#12261A] block">Body Proportions</span>
                  {(["head", "arms", "chest"] as const).map((propKey) => (
                    <label key={propKey} className="block space-y-1">
                      <div className="flex justify-between text-[11px] text-[#506658] capitalize">
                        <span>{propKey} Scale</span>
                        <span className="font-mono text-[#12261A]">{proportions[propKey]}</span>
                      </div>
                      <input
                        type="range"
                        min={-100}
                        max={100}
                        value={proportions[propKey]}
                        onChange={(e) => void handleProportionChange(propKey, Number(e.target.value))}
                        className="w-full accent-[#4D7326]"
                      />
                    </label>
                  ))}

                  <label className="block space-y-1">
                    <div className="flex justify-between text-[11px] text-[#506658]">
                      <span>Skin Tone Fine-Tuning</span>
                      <span className="font-mono text-[#12261A]">{skinToneCorrection}</span>
                    </div>
                    <input
                      type="range"
                      min={-50}
                      max={50}
                      value={skinToneCorrection}
                      onChange={(e) => void handleSkinToneCorrection(Number(e.target.value))}
                      className="w-full accent-[#4D7326]"
                    />
                  </label>
                </div>
              </div>
            ) : (
              <div className="rounded-xl bg-[#EEF5F0] border border-[#12261A]/10 p-3.5 text-xs text-[#506658] space-y-2">
                <p className="font-semibold text-[#12261A]">Use Built-In Avaturn Editor Controls</p>
                <p>
                  Select hairstyles, clothing, footwear, glasses, and body proportions directly inside the Avaturn 3D window on the left, then click <strong>Next</strong> inside Avaturn to export your `.glb` model into the 360° Three.js viewer.
                </p>
              </div>
            )}
          </GlassCard>
        </div>
      )}

      {/* STAGE 4: 360° Three.js Preview & GLB / glTF Export */}
      {stage === "preview" && exportedResult && (
        <GlassCard className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-base font-bold text-[#12261A]">
                Your Realistic 3D Avaturn Model (360° Preview)
              </h4>
              <p className="text-xs text-[#506658]">
                Drag to inspect all 360° angles. Export directly in binary `.glb` or JSON `.gltf` format.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {sessionUrl && (
                <button
                  type="button"
                  onClick={() => setStage("editor")}
                  className="liquid-capsule px-3.5 py-1.5 text-xs font-medium text-[#12261A]"
                >
                  Customize Hair / Outfit
                </button>
              )}
              <button
                type="button"
                onClick={handleRescan}
                className="liquid-capsule border-[#4D7326]/40 px-3.5 py-1.5 text-xs font-semibold text-[#12261A] flex items-center gap-1.5"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Rescan Selfie</span>
              </button>
            </div>
          </div>

          <AvaturnViewer3D
            modelUrl={exportedResult.url}
            urlType={exportedResult.urlType}
            avatarId={exportedResult.avatarId}
            supportsFaceAnimations={exportedResult.avatarSupportsFaceAnimations}
            expression={expression}
          />
        </GlassCard>
      )}
    </div>
  );
};
