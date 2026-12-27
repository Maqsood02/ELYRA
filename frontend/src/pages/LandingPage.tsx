import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import {
  Activity,
  ArrowRight,
  Brain,
  Camera,
  Cpu,
  Database,
  Eye,
  FileBarChart2,
  Lock,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { ElyraLogo } from "../components/ElyraLogo";
import { GlassCapsuleButton, GlassCard, GlassCircleButton } from "../components/LiquidGlass";
import { RealisticGlbAvatar } from "../components/RealisticGlbAvatar";
import { useAuth } from "../contexts/AuthContext";
import type { EmotionClass } from "../types/elyra";

const HERO_EMOTION_CYCLE: EmotionClass[] = ["neutral", "happy", "surprise", "neutral"];

export const LandingPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [showcaseIdx, setShowcaseIdx] = useState(0);
  const [heroGender, setHeroGender] = useState<"male" | "female">("male");

  useEffect(() => {
    const timer = setInterval(() => {
      setShowcaseIdx((prev) => (prev + 1) % HERO_EMOTION_CYCLE.length);
    }, 3400);
    return () => clearInterval(timer);
  }, []);

  const currentDemoExpression = HERO_EMOTION_CYCLE[showcaseIdx];

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Navigation */}
      <header className="sticky top-0 z-40 px-4 sm:px-8 pt-4">
        <nav
          aria-label="Primary Navigation"
          className="mx-auto max-w-7xl liquid-glass rounded-full px-5 py-3 flex items-center justify-between gap-4"
        >
          <Link to="/" className="focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4D7326] rounded-full">
            <ElyraLogo subtitle="AR Emotion AI" />
          </Link>

          <div className="hidden md:flex items-center gap-7 text-sm text-[#506658]">
            <a href="#home" className="hover:text-[#12261A] transition-colors">
              Home
            </a>
            <a href="#features" className="hover:text-[#12261A] transition-colors">
              Features
            </a>
            <a href="#how-it-works" className="hover:text-[#12261A] transition-colors">
              How It Works
            </a>
            <a href="#about" className="hover:text-[#12261A] transition-colors">
              About
            </a>
          </div>

          <div className="flex items-center gap-2.5">
            {user ? (
              <GlassCapsuleButton
                onClick={() => navigate("/app/overview")}
                icon={<ArrowRight className="h-3.5 w-3.5" />}
              >
                Open Dashboard
              </GlassCapsuleButton>
            ) : (
              <>
                <Link
                  to="/login"
                  className="hidden sm:inline-flex liquid-capsule px-4 py-2 text-sm text-[#12261A]"
                >
                  Sign In
                </Link>
                <GlassCapsuleButton
                  onClick={() => navigate("/register")}
                  icon={<Sparkles className="h-3.5 w-3.5" />}
                >
                  Get Started
                </GlassCapsuleButton>
              </>
            )}
          </div>
        </nav>
      </header>

      {/* Hero Section */}
      <section id="home" className="mx-auto max-w-7xl w-full px-4 sm:px-8 pt-12 pb-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55 }}
            className="lg:col-span-6 space-y-6"
          >
            <div className="liquid-capsule inline-flex items-center gap-2.5 px-3.5 py-1.5 text-xs text-[#506658]">
              <span className="h-2 w-2 rounded-full bg-[#4D7326]" />
              <span>Deep Learning CNN + Three.js AR Avatar Platform</span>
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-[54px] font-bold tracking-tight leading-[1.08] text-[#12261A]">
              Understand Expressions. Build Emotional Intelligence.
            </h1>

            <p className="text-base sm:text-lg text-[#506658] leading-relaxed max-w-xl">
              Explore your visible facial expressions through intelligent, real-time facial analysis and
              interactive augmented reality.
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <GlassCapsuleButton
                onClick={() => navigate(user ? "/app/live" : "/login")}
                icon={<Camera className="h-4 w-4" />}
                className="px-6 py-3 text-sm"
              >
                Start Live Analysis
              </GlassCapsuleButton>
              <GlassCapsuleButton
                variant="secondary"
                onClick={() => navigate(user ? "/app/overview" : "/register")}
                icon={<Activity className="h-4 w-4" />}
                className="px-6 py-3 text-sm"
              >
                Explore Dashboard
              </GlassCapsuleButton>
            </div>

            <div className="grid grid-cols-3 gap-4 pt-4 max-w-lg">
              <div className="liquid-glass rounded-2xl p-3.5">
                <p className="text-xs text-[#506658]">CNN Classes</p>
                <p className="text-xl font-semibold text-[#12261A] mt-0.5">7 Emotions</p>
              </div>
              <div className="liquid-glass rounded-2xl p-3.5">
                <p className="text-xs text-[#506658]">Input Tensor</p>
                <p className="text-xl font-semibold text-[#12261A] mt-0.5 font-mono">48×48×1</p>
              </div>
              <div className="liquid-glass rounded-2xl p-3.5">
                <p className="text-xs text-[#506658]">Auth &amp; Hash</p>
                <p className="text-xl font-semibold text-[#12261A] mt-0.5">Argon2id</p>
              </div>
            </div>
          </motion.div>

          {/* Animated Liquid Glass Emotional Awareness + 3D Avatar Preview */}
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.65, delay: 0.1 }}
            className="lg:col-span-6"
          >
            <GlassCard className="p-4 sm:p-6 relative overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="liquid-capsule px-3.5 py-1.5 flex items-center gap-2 text-xs">
                  <Sparkles className="h-3.5 w-3.5 text-[#4D7326]" />
                  <span>Interactive 3D GLB Avatar Preview</span>
                </div>
                <div className="flex items-center gap-1.5">
                  {(["male", "female"] as const).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setHeroGender(g)}
                      className={`liquid-capsule px-2.5 py-1 text-[11px] capitalize ${
                        heroGender === g
                          ? "border-[#4D7326] text-[#12261A] bg-[#E7F2E9] font-semibold"
                          : "text-[#506658]"
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                  <GlassCircleButton
                    type="button"
                    aria-label="Show neutral pose"
                    onClick={() => setShowcaseIdx(0)}
                    className="h-8 w-8 text-xs"
                  >
                    <Eye className="h-4 w-4" />
                  </GlassCircleButton>
                </div>
              </div>

              <div className="relative">
                <RealisticGlbAvatar
                  glbUrl={`/models/${heroGender}_avatar.glb`}
                  expression={currentDemoExpression}
                  gender={heroGender}
                  showBeard={heroGender === "male"}
                  stageHeightClass="h-[360px] sm:h-[400px]"
                  showActions={false}
                  showHudPills={true}
                />
                <div className="pointer-events-none absolute bottom-3 left-3 right-3 flex items-center justify-between gap-3">
                  <div className="liquid-capsule px-3.5 py-1.5 text-xs">
                    <span className="text-[#506658]">3D GLB Demo Pose: </span>
                    <span className="capitalize font-semibold text-[#12261A]">{currentDemoExpression}</span>
                  </div>
                  <div className="liquid-capsule px-3 py-1.5 text-[11px] text-[#506658]">
                    Drag to Orbit · Scroll to Zoom
                  </div>
                </div>
              </div>
            </GlassCard>
          </motion.div>
        </div>
      </section>

      {/* 1. Introduction */}
      <section id="about" className="mx-auto max-w-7xl w-full px-4 sm:px-8 py-14">
        <GlassCard className="p-8 sm:p-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-5 space-y-3">
              <p className="text-xs uppercase tracking-[0.18em] text-[#4D7326]">Human-Computer Interaction</p>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#12261A]">
                Beyond Keyboard, Mouse, and Touch
              </h2>
            </div>
            <div className="lg:col-span-7 text-[#506658] space-y-3 leading-relaxed text-sm sm:text-base">
              <p>
                Conventional human-computer interfaces rely exclusively on manual inputs. ELYRA bridges
                affective computing and augmented reality by recognizing visible facial expressions in
                real time using your trained Convolutional Neural Network (`Custom_CNN_Emotion_Recognition`)
                and projecting the detected state onto an articulated 3D AR avatar.
              </p>
              <p>
                Designed for research, education, accessibility, and interactive digital experiences,
                every layer emphasizes explicit privacy consent, cryptographic integrity, and model fidelity.
              </p>
            </div>
          </div>
        </GlassCard>
      </section>

      {/* 2. Features */}
      <section id="features" className="mx-auto max-w-7xl w-full px-4 sm:px-8 py-14 space-y-8">
        <div className="max-w-2xl space-y-2">
          <p className="text-xs uppercase tracking-[0.18em] text-[#4D7326]">Platform Capabilities</p>
          <h2 className="text-3xl font-bold text-[#12261A]">Engineered End-to-End</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[
            {
              icon: Camera,
              title: "Precision Face Tracking",
              desc: "MediaPipe FaceLandmarker & OpenCV localization with aspect-ratio-safe mirrored overlay and multi-face selection.",
            },
            {
              icon: Brain,
              title: "Trained FER-2013 Custom CNN",
              desc: "Classifies 7 facial emotions (angry, disgust, fear, happy, neutral, sad, surprise) using exact 48×48 grayscale preprocessing.",
            },
            {
              icon: Sparkles,
              title: "Three.js Morphable AR Avatar",
              desc: "Real-time 3D facial morph targets and articulated eyelids/brows/lips smoothly synchronized with CNN probability vectors.",
            },
            {
              icon: FileBarChart2,
              title: "Expression Insights & PDF Reports",
              desc: "Historical trends, expression distribution charts, session archives, and SHA-256 fingerprinted PDF exports.",
            },
            {
              icon: ShieldCheck,
              title: "Defense-in-Depth Security",
              desc: "Argon2id password hashing, HttpOnly JWT cookie BFF, rotating refresh tokens, CSRF protection, and internal AI service tokens.",
            },
            {
              icon: Lock,
              title: "Consent-First Webcam Privacy",
              desc: "Explicit camera permission, zero frame recording by default, and full user ownership isolation in PostgreSQL.",
            },
          ].map((item) => (
            <GlassCard key={item.title} interactive className="space-y-3">
              <div className="liquid-well h-11 w-11 rounded-full inline-flex items-center justify-center">
                <item.icon className="h-5 w-5 text-[#12261A]" />
              </div>
              <h3 className="text-lg font-semibold text-[#12261A]">{item.title}</h3>
              <p className="text-sm text-[#506658] leading-relaxed">{item.desc}</p>
            </GlassCard>
          ))}
        </div>
      </section>

      {/* 3. How It Works */}
      <section id="how-it-works" className="mx-auto max-w-7xl w-full px-4 sm:px-8 py-14 space-y-8">
        <div className="max-w-2xl space-y-2">
          <p className="text-xs uppercase tracking-[0.18em] text-[#4D7326]">Inference Pipeline</p>
          <h2 className="text-3xl font-bold text-[#12261A]">How ELYRA Processes Each Frame</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {[
            {
              step: "01",
              title: "Webcam & Landmarks",
              desc: "Browser captures frames only after explicit consent and localizes facial bounds via MediaPipe landmarks.",
            },
            {
              step: "02",
              title: "Exact 48×48 Preprocessing",
              desc: "Python AI service crops the face ROI, converts to grayscale, resizes bilinearly to 48×48, and scales pixels by 1/255.",
            },
            {
              step: "03",
              title: "Custom CNN Inference",
              desc: "Your SHA-256 verified Custom_CNN_Emotion_Recognition model outputs calibrated probabilities across all 7 classes.",
            },
            {
              step: "04",
              title: "AR Avatar & Analytics",
              desc: "Three.js avatar morphs in real time while optional session telemetry is stored securely in PostgreSQL via Spring Boot.",
            },
          ].map((s) => (
            <GlassCard key={s.step} className="space-y-3">
              <span className="liquid-capsule inline-flex px-3 py-1 text-xs font-mono text-[#4D7326]">
                Step {s.step}
              </span>
              <h3 className="text-base font-semibold text-[#12261A]">{s.title}</h3>
              <p className="text-sm text-[#506658] leading-relaxed">{s.desc}</p>
            </GlassCard>
          ))}
        </div>
      </section>

      {/* 4. AI Technology & 5. AR Avatar & 6. Privacy/Security */}
      <section className="mx-auto max-w-7xl w-full px-4 sm:px-8 py-14 grid grid-cols-1 lg:grid-cols-3 gap-6">
        <GlassCard className="space-y-4">
          <div className="flex items-center gap-3">
            <span className="liquid-well h-10 w-10 rounded-full inline-flex items-center justify-center">
              <Cpu className="h-5 w-5" />
            </span>
            <h3 className="text-lg font-semibold">AI Technology</h3>
          </div>
          <p className="text-sm text-[#506658] leading-relaxed">
            Powered by `Custom_CNN_Emotion_Recognition` (1,470,055 parameters across 3 convolutional
            blocks + BatchNorm + Dropout), selected from FER-2013 benchmarking with{" "}
            <strong className="text-[#12261A]">61.28% test accuracy</strong> and{" "}
            <strong className="text-[#12261A]">61.98% validation accuracy</strong>.
          </p>
        </GlassCard>

        <GlassCard className="space-y-4">
          <div className="flex items-center gap-3">
            <span className="liquid-well h-10 w-10 rounded-full inline-flex items-center justify-center">
              <Sparkles className="h-5 w-5" />
            </span>
            <h3 className="text-lg font-semibold">3D AR Avatar</h3>
          </div>
          <p className="text-sm text-[#506658] leading-relaxed">
            Built in Three.js with vertex morph targets (`smile`, `frown`, `mouthOpen`, `lipPress`,
            `noseScrunch`, `browRaise`, `browFurrow`), articulated eyelids, and support for external
            Blender `.glb` blend-shape models.
          </p>
        </GlassCard>

        <GlassCard className="space-y-4">
          <div className="flex items-center gap-3">
            <span className="liquid-well h-10 w-10 rounded-full inline-flex items-center justify-center">
              <Database className="h-5 w-5" />
            </span>
            <h3 className="text-lg font-semibold">Privacy &amp; Security</h3>
          </div>
          <p className="text-sm text-[#506658] leading-relaxed">
            Protected across every tier: HttpOnly cookie BFF, CSRF validation, Argon2id password
            hashing, rotating refresh tokens with reuse revocation, SHA-256 model integrity checks,
            and strict per-user PostgreSQL isolation.
          </p>
        </GlassCard>
      </section>

      {/* 7. Final Call to Action */}
      <section className="mx-auto max-w-7xl w-full px-4 sm:px-8 py-14">
        <GlassCard className="p-8 sm:p-12 text-center space-y-5">
          <h2 className="text-3xl sm:text-4xl font-bold text-[#12261A]">
            Ready to Experience Real-Time Expression Intelligence?
          </h2>
          <p className="text-[#506658] max-w-2xl mx-auto text-sm sm:text-base">
            Sign in or create an account to launch live webcam expression tracking, control the
            interactive 3D AR avatar, and export verified session reports.
          </p>
          <div className="flex flex-wrap justify-center gap-4 pt-2">
            <GlassCapsuleButton
              onClick={() => navigate(user ? "/app/live" : "/register")}
              icon={<Camera className="h-4 w-4" />}
              className="px-6 py-3"
            >
              Start Live Analysis
            </GlassCapsuleButton>
            <GlassCapsuleButton
              variant="secondary"
              onClick={() => navigate(user ? "/app/overview" : "/login")}
              icon={<ArrowRight className="h-4 w-4" />}
              className="px-6 py-3"
            >
              {user ? "Go to Dashboard" : "Sign In"}
            </GlassCapsuleButton>
          </div>
        </GlassCard>
      </section>

      {/* 8. Professional Footer */}
      <footer className="mx-auto max-w-7xl w-full px-4 sm:px-8 pb-10 pt-6 border-t border-[#12261A]/10">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#506658]">
          <ElyraLogo size={30} showWordmark={true} />
          <p>
            ELYRA — AI-Based Human Emotion Recognition with Augmented Reality Avatar · React · Node.js · Spring Boot · TensorFlow CNN · PostgreSQL
          </p>
        </div>
      </footer>
    </div>
  );
};

