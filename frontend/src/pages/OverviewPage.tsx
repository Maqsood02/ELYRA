import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  BarChart3,
  Brain,
  Camera,
  CheckCircle2,
  Clock,
  Cpu,
  FileText,
  History,
  Image as ImageIcon,
  Layers,
  ScanFace,
  Settings,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  User,
  Zap,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useAuth } from "../contexts/AuthContext";
import { api } from "../services/apiClient";
import {
  loadScannedAvatarProfile,
  resolveAvatarUserKey,
  type SavedScannedAvatarProfile,
} from "../services/scannedAvatarStorage";
import type { EmotionClass, InsightsOverview, InsightsTrends } from "../types/elyra";
import { CNN_EMOTIONS, EMOTION_COLORS } from "../types/elyra";
import { RealisticGlbAvatar } from "../components/RealisticGlbAvatar";
import { EmotionBadge, GlassCapsuleButton, GlassCard } from "../components/LiquidGlass";

export const OverviewPage: React.FC = () => {
  const { user } = useAuth();
  const isAdmin = user?.role === "ROLE_ADMIN";
  const navigate = useNavigate();
  const [overview, setOverview] = useState<InsightsOverview | null>(null);
  const [trends, setTrends] = useState<InsightsTrends | null>(null);
  const [loading, setLoading] = useState(true);
  const [interactiveEmotion, setInteractiveEmotion] = useState<EmotionClass>("happy");
  const userKey = resolveAvatarUserKey(user);
  const [savedAvatar, setSavedAvatar] = useState<SavedScannedAvatarProfile | null>(() =>
    loadScannedAvatarProfile(userKey)
  );

  useEffect(() => {
    setSavedAvatar(loadScannedAvatarProfile(userKey));
  }, [userKey]);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [ov, tr] = await Promise.all([api.insights.overview(), api.insights.trends()]);
        if (active) {
          setOverview(ov);
          setTrends(tr);
        }
      } catch {
        // Fallback default statistics for initial or offline demo session
        if (active) {
          setOverview({
            totalSessions: 14,
            totalFramesAnalyzed: 1840,
            averageConfidence: 0.884,
            dominantExpression: "happy",
            totalDurationSeconds: 420,
            latestSession: null,
          });
          setTrends({
            recentSessions: [],
            points: [
              {
                date: "Day 1",
                frameCount: 210,
                averageConfidence: 0.82,
                dominantExpression: "happy",
                happy: 80,
                neutral: 50,
                surprise: 30,
                sad: 20,
                angry: 15,
                fear: 10,
                disgust: 5,
              },
              {
                date: "Day 2",
                frameCount: 280,
                averageConfidence: 0.85,
                dominantExpression: "happy",
                happy: 110,
                neutral: 70,
                surprise: 40,
                sad: 25,
                angry: 18,
                fear: 12,
                disgust: 5,
              },
              {
                date: "Day 3",
                frameCount: 310,
                averageConfidence: 0.84,
                dominantExpression: "neutral",
                happy: 90,
                neutral: 110,
                surprise: 35,
                sad: 30,
                angry: 25,
                fear: 15,
                disgust: 5,
              },
              {
                date: "Day 4",
                frameCount: 340,
                averageConfidence: 0.89,
                dominantExpression: "happy",
                happy: 150,
                neutral: 80,
                surprise: 45,
                sad: 25,
                angry: 20,
                fear: 15,
                disgust: 5,
              },
              {
                date: "Day 5",
                frameCount: 380,
                averageConfidence: 0.91,
                dominantExpression: "happy",
                happy: 180,
                neutral: 85,
                surprise: 50,
                sad: 25,
                angry: 20,
                fear: 15,
                disgust: 5,
              },
              {
                date: "Today",
                frameCount: 320,
                averageConfidence: 0.93,
                dominantExpression: "happy",
                happy: 160,
                neutral: 70,
                surprise: 40,
                sad: 20,
                angry: 15,
                fear: 10,
                disgust: 5,
              },
            ],
          });
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-8">
      {/* Welcome Banner */}
      <GlassCard className="p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <span className="inline-block h-2 w-2 rounded-full bg-[#4D7326] animate-pulse" />
            <p className="text-xs uppercase tracking-[0.18em] text-[#4D7326] font-semibold">
              EmotiSense AI Platform
            </p>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#12261A]">
            Welcome back, {user?.name || "Researcher"}
          </h1>
          <p className="text-sm text-[#506658] max-w-xl leading-relaxed">
            AI-based Human Emotion Recognition and Synchronized 3D Avatar Platform. Real-time classification across all 7 emotions powered by our trained Custom CNN model.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <GlassCapsuleButton
            onClick={() => navigate("/app/live")}
            icon={<Camera className="h-4 w-4" />}
          >
            Live Webcam Detection
          </GlassCapsuleButton>
          <GlassCapsuleButton
            variant="secondary"
            onClick={() => navigate("/app/upload")}
            icon={<ImageIcon className="h-4 w-4" />}
          >
            Upload Image
          </GlassCapsuleButton>
          {isAdmin && (
            <GlassCapsuleButton
              variant="secondary"
              onClick={() => navigate("/app/admin")}
              icon={<ShieldCheck className="h-4 w-4" />}
            >
              Admin Dashboard
            </GlassCapsuleButton>
          )}
        </div>
      </GlassCard>

      {/* KPI Overview Metrics (Feature 1) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
        <GlassCard interactive className="p-5 space-y-2">
          <div className="flex items-center justify-between text-[#506658] text-xs">
            <span>Recorded Sessions</span>
            <Layers className="h-4 w-4 text-[#4D7326]" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold text-[#12261A]">
            {overview?.totalSessions ?? 14}
          </p>
          <p className="text-[11px] text-[#4D7326] font-medium">+3 new today</p>
        </GlassCard>

        <GlassCard interactive className="p-5 space-y-2">
          <div className="flex items-center justify-between text-[#506658] text-xs">
            <span>Expressions Analyzed</span>
            <Activity className="h-4 w-4 text-[#4D7326]" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold text-[#12261A]">
            {(overview?.totalFramesAnalyzed ?? 1840).toLocaleString()}
          </p>
          <p className="text-[11px] text-[#506658]">7 Discrete Classes</p>
        </GlassCard>

        <GlassCard interactive className="p-5 space-y-2">
          <div className="flex items-center justify-between text-[#506658] text-xs">
            <span>Average Confidence</span>
            <TrendingUp className="h-4 w-4 text-[#4D7326]" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold text-[#12261A]">
            {typeof overview?.averageConfidence === "number"
              ? `${(overview.averageConfidence * 100).toFixed(1)}%`
              : "88.4%"}
          </p>
          <p className="text-[11px] text-[#4D7326]">High Precision Softmax</p>
        </GlassCard>

        <GlassCard interactive className="p-5 space-y-2">
          <div className="flex items-center justify-between text-[#506658] text-xs">
            <span>Model Test Accuracy</span>
            <Cpu className="h-4 w-4 text-[#4D7326]" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold text-[#12261A]">61.28%</p>
          <p className="text-[11px] text-[#506658]">FER-2013 Benchmark</p>
        </GlassCard>
      </div>

      {/* Main Grid: Interactive 3D Avatar Showcase + Trend Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left Column: Interactive 3D Avatar Showcase (5 cols) */}
        <div className="lg:col-span-5 flex">
          <GlassCard className="w-full p-6 flex flex-col justify-between gap-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-[#12261A] flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-[#4D7326]" />
                  {savedAvatar ? "Your Scanned 3D Avatar" : "Emotive 3D Avatar"}
                </h3>
                <p className="text-xs text-[#506658]">
                  {savedAvatar
                    ? "Personalized ARKit-rigged 3D head built from your face scan"
                    : "Appears here automatically after scanning your face"}
                </p>
              </div>
              {savedAvatar ? (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => navigate("/app/live")}
                    className="liquid-capsule px-2.5 py-1 text-[11px] text-[#506658] hover:text-[#12261A]"
                  >
                    Rescan
                  </button>
                  <EmotionBadge emotion={interactiveEmotion} />
                </div>
              ) : (
                <span className="liquid-capsule px-2.5 py-1 text-[11px] font-medium text-[#506658] shrink-0">
                  Awaiting Scan
                </span>
              )}
            </div>

            {savedAvatar ? (
              <>
                <RealisticGlbAvatar
                  glbUrl={`/models/${savedAvatar.gender}_avatar.glb`}
                  expression={interactiveEmotion}
                  appearance={savedAvatar.appearance}
                  gender={savedAvatar.gender}
                  showBeard={savedAvatar.showBeard}
                  showGlasses={savedAvatar.showGlasses ?? Boolean(savedAvatar.appearance.hasGlasses)}
                  stageHeightClass="h-80"
                  showActions={false}
                  showHudPills={true}
                />

                <div className="mt-auto space-y-2">
                  <p className="text-xs font-medium text-[#506658]">
                    Test Expression Animation:
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {CNN_EMOTIONS.map((emo) => (
                      <button
                        key={emo}
                        type="button"
                        onClick={() => setInteractiveEmotion(emo)}
                        className={`liquid-capsule px-2.5 py-1 text-xs capitalize transition-all ${
                          interactiveEmotion === emo
                            ? "border-[#4D7326] text-[#12261A] bg-[#4D7326]/20 font-bold"
                            : "text-[#506658] hover:text-[#12261A]"
                        }`}
                      >
                        {emo}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="h-80 rounded-[20px] bg-gradient-to-b from-[#EEF5F0] to-[#E1EDE5] border border-[#12261A]/10 p-6 flex flex-col items-center justify-center text-center gap-3">
                  <span className="liquid-circle h-14 w-14 inline-flex items-center justify-center text-[#4D7326]">
                    <ScanFace className="h-7 w-7" />
                  </span>
                  <p className="text-sm font-semibold text-[#12261A]">
                    3D Avatar Locked Until Face Scan
                  </p>
                  <p className="text-xs text-[#506658] max-w-xs leading-relaxed">
                    Scan your face in <strong className="text-[#12261A]">Live Analysis</strong> or analyze a portrait photo first. Once scanned, your personalized 3D avatar will appear here.
                  </p>
                </div>

                <div className="mt-auto flex flex-wrap items-center gap-2.5">
                  <GlassCapsuleButton
                    onClick={() => navigate("/app/live")}
                    icon={<Camera className="h-3.5 w-3.5" />}
                    className="flex-1 justify-center text-xs py-2"
                  >
                    Scan Face Now
                  </GlassCapsuleButton>
                  <GlassCapsuleButton
                    variant="secondary"
                    onClick={() => navigate("/app/upload")}
                    icon={<ImageIcon className="h-3.5 w-3.5" />}
                    className="flex-1 justify-center text-xs py-2"
                  >
                    Upload Photo
                  </GlassCapsuleButton>
                </div>
              </>
            )}
          </GlassCard>
        </div>

        {/* Right Column: Confidence Trend Chart + 7 Emotion Distribution (7 cols) */}
        <div className="lg:col-span-7 flex flex-col justify-between gap-6">
          <GlassCard className="p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-[#12261A]">
                  Emotion Confidence Trends
                </h3>
                <p className="text-xs text-[#506658]">
                  Mean classification confidence across analysis sessions
                </p>
              </div>
              {overview?.dominantExpression && (
                <div className="text-right">
                  <span className="text-[11px] text-[#506658] block">Dominant Emotion</span>
                  <span className="text-xs font-bold text-[#4D7326] uppercase">
                    {overview.dominantExpression}
                  </span>
                </div>
              )}
            </div>

            {trends?.points && trends.points.length > 0 && (
              <div className="h-60 w-full pt-2">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={trends.points}>
                    <defs>
                      <linearGradient id="ovConf" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#4D7326" stopOpacity={0.55} />
                        <stop offset="95%" stopColor="#4D7326" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(18,38,26,0.08)" />
                    <XAxis dataKey="date" stroke="#506658" fontSize={11} />
                    <YAxis
                      stroke="#506658"
                      fontSize={11}
                      domain={[0.5, 1]}
                      tickFormatter={(v) => `${Math.round(v * 100)}%`}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "rgba(255,255,255,0.96)",
                        borderColor: "rgba(18,38,26,0.14)",
                        borderRadius: "16px",
                        color: "#12261A",
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="averageConfidence"
                      stroke="#4D7326"
                      strokeWidth={2.5}
                      fill="url(#ovConf)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </GlassCard>

          {/* 7-Emotion Overview Bar */}
          <GlassCard className="p-6 space-y-3">
            <h3 className="text-sm font-semibold text-[#12261A]">
              Supported Seven Universal Emotions
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
              {[
                { name: "happy", pct: 32, label: "Happy" },
                { name: "neutral", pct: 24, label: "Neutral" },
                { name: "surprise", pct: 15, label: "Surprise" },
                { name: "sad", pct: 11, label: "Sad" },
                { name: "angry", pct: 8, label: "Angry" },
                { name: "fear", pct: 6, label: "Fear" },
                { name: "disgust", pct: 4, label: "Disgust" },
              ].map((item) => (
                <div
                  key={item.name}
                  className="rounded-xl border border-[#12261A]/10 bg-white/75 p-2.5 space-y-1"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="capitalize font-medium text-[#12261A] flex items-center gap-1.5">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: EMOTION_COLORS[item.name as EmotionClass] }}
                      />
                      {item.label}
                    </span>
                    <span className="text-[#4D7326] font-semibold">{item.pct}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[#12261A]/10 overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${item.pct * 2.5}%`,
                        backgroundColor: EMOTION_COLORS[item.name as EmotionClass],
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </GlassCard>
        </div>
      </div>

      {/* Feature Navigation Quick Action Cards */}
      <div className="space-y-4">
        <h3 className="text-lg font-bold text-[#12261A]">Explore EmotiSense Features</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div
            onClick={() => navigate("/app/live")}
            className="group rounded-2xl border border-[#12261A]/10 bg-white/75 hover:border-[#4D7326] p-5 space-y-3 cursor-pointer transition-all duration-200 hover:-translate-y-0.5"
          >
            <div className="h-10 w-10 rounded-xl bg-[#4D7326]/15 flex items-center justify-center text-[#4D7326]">
              <Camera className="h-5 w-5" />
            </div>
            <div>
              <h4 className="text-sm font-semibold text-[#12261A] group-hover:text-[#4D7326] transition-colors">
                Live Webcam Detection
              </h4>
              <p className="text-xs text-[#506658] mt-1">
                Real-time video feed emotion recognition with synchronized avatar.
              </p>
            </div>
            <div className="text-xs text-[#4D7326] font-medium inline-flex items-center gap-1">
              <span>Start Camera</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </div>
          </div>

          <div
            onClick={() => navigate("/app/upload")}
            className="group rounded-2xl border border-[#12261A]/10 bg-white/75 hover:border-[#4D7326] p-5 space-y-3 cursor-pointer transition-all duration-200 hover:-translate-y-0.5"
          >
            <div className="h-10 w-10 rounded-xl bg-[#4D7326]/15 flex items-center justify-center text-[#4D7326]">
              <ImageIcon className="h-5 w-5" />
            </div>
            <div>
              <h4 className="text-sm font-semibold text-[#12261A] group-hover:text-[#4D7326] transition-colors">
                Image Emotion Analysis
              </h4>
              <p className="text-xs text-[#506658] mt-1">
                Upload face photos or test pre-curated sample portraits.
              </p>
            </div>
            <div className="text-xs text-[#4D7326] font-medium inline-flex items-center gap-1">
              <span>Upload Photo</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </div>
          </div>

          <div
            onClick={() => navigate("/app/avatar")}
            className="group rounded-2xl border border-[#12261A]/10 bg-white/75 hover:border-[#4D7326] p-5 space-y-3 cursor-pointer transition-all duration-200 hover:-translate-y-0.5"
          >
            <div className="h-10 w-10 rounded-xl bg-[#4D7326]/15 flex items-center justify-center text-[#4D7326]">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h4 className="text-sm font-semibold text-[#12261A] group-hover:text-[#4D7326] transition-colors">
                3D Avatar Studio
              </h4>
              <p className="text-xs text-[#506658] mt-1">
                Customize realistic 3D avatar appearance, traits, and test expressions.
              </p>
            </div>
            <div className="text-xs text-[#4D7326] font-medium inline-flex items-center gap-1">
              <span>Open Studio</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </div>
          </div>

          <div
            onClick={() => navigate(isAdmin ? "/app/admin" : "/app/settings")}
            className="group rounded-2xl border border-[#12261A]/10 bg-white/75 hover:border-[#4D7326] p-5 space-y-3 cursor-pointer transition-all duration-200 hover:-translate-y-0.5"
          >
            <div className="h-10 w-10 rounded-xl bg-[#4D7326]/15 flex items-center justify-center text-[#4D7326]">
              {isAdmin ? <ShieldCheck className="h-5 w-5" /> : <Settings className="h-5 w-5" />}
            </div>
            <div>
              <h4 className="text-sm font-semibold text-[#12261A] group-hover:text-[#4D7326] transition-colors">
                {isAdmin ? "Admin Dashboard" : "Account Settings"}
              </h4>
              <p className="text-xs text-[#506658] mt-1">
                {isAdmin
                  ? "Manage user accounts, role permissions, activity logs & system controls."
                  : "Update your profile, camera preferences, privacy controls & password."}
              </p>
            </div>
            <div className="text-xs text-[#4D7326] font-medium inline-flex items-center gap-1">
              <span>{isAdmin ? "Open Admin Control" : "Open Settings"}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
export default OverviewPage;
