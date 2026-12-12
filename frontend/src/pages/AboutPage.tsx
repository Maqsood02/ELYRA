import React from "react";
import {
  Activity,
  Binary,
  Brain,
  CheckCircle2,
  Cpu,
  Database,
  ExternalLink,
  Layers,
  Network,
  Server,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import { GlassCard } from "../components/LiquidGlass";
import { CNN_EMOTIONS, EMOTION_COLORS } from "../types/elyra";

export const AboutPage: React.FC = () => {
  return (
    <div className="space-y-8">
      {/* Header Banner */}
      <GlassCard className="p-6 sm:p-8 space-y-3">
        <div className="flex items-center gap-2 text-xs uppercase tracking-[0.18em] text-[#4D7326] font-semibold">
          <Brain className="h-4 w-4" />
          <span>System Architecture &amp; Deep Learning Specification</span>
        </div>
        <h1 className="text-3xl sm:text-4xl font-extrabold text-[#12261A]">
          About EmotiSense
        </h1>
        <p className="text-sm sm:text-base text-[#506658] max-w-3xl leading-relaxed">
          EmotiSense is an end-to-end Emotional AI platform combining real-time facial feature landmarking, a deep convolutional neural network trained on FER-2013 for 7-class emotion classification, and an expressive animated 2D avatar reacting dynamically to human emotional states.
        </p>
      </GlassCard>

      {/* Model Overview Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {[
          { label: "Architecture", value: "Custom 4-Block CNN", sub: "Sequential Conv2D + BN" },
          { label: "Total Parameters", value: "1,470,055", sub: "1.47M parameters (5.16 MB)" },
          { label: "Inference Latency", value: "< 10 ms", sub: "Real-time 60+ FPS capable" },
          { label: "Emotion Classes", value: "7 Emotions", sub: "FER-2013 Standard Benchmark" },
        ].map((stat, idx) => (
          <GlassCard key={idx} className="p-4 sm:p-5 space-y-1">
            <p className="text-xs text-[#4D7326] font-medium">{stat.label}</p>
            <p className="text-xl sm:text-2xl font-bold text-[#12261A]">{stat.value}</p>
            <p className="text-[11px] text-[#506658]">{stat.sub}</p>
          </GlassCard>
        ))}
      </div>

      {/* Deep Learning Model Architecture Section */}
      <GlassCard className="p-6 sm:p-8 space-y-6">
        <div className="space-y-1">
          <h2 className="text-xl sm:text-2xl font-bold text-[#12261A] flex items-center gap-2">
            <Cpu className="h-5 w-5 text-[#4D7326]" />
            Deep Learning Model: Custom_CNN_Emotion_Recognition
          </h2>
          <p className="text-xs sm:text-sm text-[#506658]">
            Detailed breakdown of our 4-stage convolutional neural network architecture trained from scratch.
          </p>
        </div>

        {/* Layer Breakdown Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-2xl border border-[#12261A]/10 bg-white/75 p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#4D7326]">BLOCK 1</span>
              <span className="text-[10px] text-[#506658] bg-[#12261A]/[0.05] px-2 py-0.5 rounded">48x48 → 24x24</span>
            </div>
            <h4 className="text-sm font-semibold text-[#12261A]">Low-Level Features</h4>
            <ul className="text-xs text-[#506658] space-y-1">
              <li>- Conv2D (32 filters, 3x3, ReLU)</li>
              <li>- BatchNormalization</li>
              <li>- Conv2D (32 filters, 3x3, ReLU)</li>
              <li>- MaxPooling2D (2x2 pool)</li>
              <li>- Dropout (rate: 0.25)</li>
            </ul>
          </div>

          <div className="rounded-2xl border border-[#12261A]/10 bg-white/75 p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#4D7326]">BLOCK 2</span>
              <span className="text-[10px] text-[#506658] bg-[#12261A]/[0.05] px-2 py-0.5 rounded">24x24 → 12x12</span>
            </div>
            <h4 className="text-sm font-semibold text-[#12261A]">Mid-Level Geometry</h4>
            <ul className="text-xs text-[#506658] space-y-1">
              <li>- Conv2D (64 filters, 3x3, ReLU)</li>
              <li>- BatchNormalization</li>
              <li>- Conv2D (64 filters, 3x3, ReLU)</li>
              <li>- MaxPooling2D (2x2 pool)</li>
              <li>- Dropout (rate: 0.25)</li>
            </ul>
          </div>

          <div className="rounded-2xl border border-[#12261A]/10 bg-white/75 p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#4D7326]">BLOCK 3</span>
              <span className="text-[10px] text-[#506658] bg-[#12261A]/[0.05] px-2 py-0.5 rounded">12x12 → 6x6</span>
            </div>
            <h4 className="text-sm font-semibold text-[#12261A]">High-Level Semantics</h4>
            <ul className="text-xs text-[#506658] space-y-1">
              <li>- Conv2D (128 filters, 3x3, ReLU)</li>
              <li>- BatchNormalization</li>
              <li>- Conv2D (128 filters, 3x3, ReLU)</li>
              <li>- MaxPooling2D (2x2 pool)</li>
              <li>- Dropout (rate: 0.30)</li>
            </ul>
          </div>

          <div className="rounded-2xl border border-[#12261A]/10 bg-white/75 p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#4D7326]">HEAD</span>
              <span className="text-[10px] text-[#506658] bg-[#12261A]/[0.05] px-2 py-0.5 rounded">4608 → 7 Probs</span>
            </div>
            <h4 className="text-sm font-semibold text-[#12261A]">Dense Classification</h4>
            <ul className="text-xs text-[#506658] space-y-1">
              <li>- Flatten (4,608 dimensions)</li>
              <li>- Dense (256 units, ReLU)</li>
              <li>- BatchNormalization</li>
              <li>- Dropout (rate: 0.50)</li>
              <li>- Dense (7 units, Softmax)</li>
            </ul>
          </div>
        </div>
      </GlassCard>

      {/* FER-2013 Dataset & Classes Section */}
      <GlassCard className="p-6 sm:p-8 space-y-6">
        <div className="space-y-1">
          <h2 className="text-xl sm:text-2xl font-bold text-[#12261A] flex items-center gap-2">
            <Database className="h-5 w-5 text-[#4D7326]" />
            FER-2013 Dataset &amp; Emotion Classes
          </h2>
          <p className="text-xs sm:text-sm text-[#506658]">
            The model was trained on the Facial Expression Recognition 2013 benchmark containing 35,887 48x48 grayscale face images.
          </p>
        </div>

        {/* Emotion Distribution Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-[#12261A]/10 text-[#506658]">
                <th className="pb-3 font-semibold">Class Index</th>
                <th className="pb-3 font-semibold">Emotion</th>
                <th className="pb-3 font-semibold">Training Samples</th>
                <th className="pb-3 font-semibold">Validation</th>
                <th className="pb-3 font-semibold">Test Set</th>
                <th className="pb-3 font-semibold">Key Facial Morph Features</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#12261A]/10 text-[#12261A]">
              {[
                { idx: 0, name: "angry", train: 3196, val: 799, test: 958, feat: "Furrowed glabella, lowered angled brows, narrowed eyelids" },
                { idx: 1, name: "disgust", train: 349, val: 87, test: 111, feat: "Wrinkled nose bridge, raised upper lip, narrowed eyes" },
                { idx: 2, name: "fear", train: 3278, val: 819, test: 1024, feat: "Elevated inner eyebrows, widened orbital aperture, parted lips" },
                { idx: 3, name: "happy", train: 5772, val: 1443, test: 1774, feat: "Elevated zygomatic cheeks, upward curved mouth, eye crinkles" },
                { idx: 4, name: "neutral", train: 3972, val: 993, test: 1233, feat: "Relaxed cranial balance, rested facial muscles, natural blinking" },
                { idx: 5, name: "sad", train: 3864, val: 966, test: 1247, feat: "Downturned lip corners, elevated inner brows, soft gaze" },
                { idx: 6, name: "surprise", train: 2537, val: 634, test: 831, feat: "Arched elevated brows, wide sclera exposure, dropped jaw" },
              ].map((row) => (
                <tr key={row.idx} className="hover:bg-white/60">
                  <td className="py-3 text-[#506658] font-mono">{row.idx}</td>
                  <td className="py-3 font-semibold capitalize flex items-center gap-2">
                    <span
                      className="inline-block h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: EMOTION_COLORS[row.name as keyof typeof EMOTION_COLORS] }}
                    />
                    {row.name}
                  </td>
                  <td className="py-3 tabular-nums">{row.train.toLocaleString()}</td>
                  <td className="py-3 tabular-nums text-[#506658]">{row.val.toLocaleString()}</td>
                  <td className="py-3 tabular-nums text-[#506658]">{row.test.toLocaleString()}</td>
                  <td className="py-3 text-xs text-[#506658]">{row.feat}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </GlassCard>

      {/* Model Benchmark & Comparison Section */}
      <GlassCard className="p-6 sm:p-8 space-y-6">
        <div className="space-y-1">
          <h2 className="text-xl sm:text-2xl font-bold text-[#12261A] flex items-center gap-2">
            <Activity className="h-5 w-5 text-[#4D7326]" />
            Model Benchmark &amp; Selection Analysis
          </h2>
          <p className="text-xs sm:text-sm text-[#506658]">
            Comparison from notebook evaluation Cell 67 across architectures.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-5 rounded-2xl border-2 border-[#4D7326] bg-[#4D7326]/10 space-y-2 relative">
            <span className="absolute -top-3 right-4 bg-[#4D7326] text-white text-[10px] font-bold px-2 py-0.5 rounded-full">
              SELECTED MODEL
            </span>
            <h4 className="text-base font-bold text-[#12261A]">Original Custom CNN</h4>
            <div className="space-y-1 text-xs">
              <p className="text-[#506658]">Validation Accuracy: <strong className="text-[#12261A]">61.98%</strong></p>
              <p className="text-[#506658]">Test Accuracy: <strong className="text-[#4D7326]">61.28%</strong></p>
              <p className="text-[#506658]">Test Loss: <strong className="text-[#12261A]">1.0882</strong></p>
              <p className="text-[#506658]">Parameters: <strong className="text-[#12261A]">1,470,055</strong></p>
            </div>
            <p className="text-[11px] text-[#506658] pt-1">
              Optimal balance between high generalization, low latency, and lightweight weight size (5.16 MB).
            </p>
          </div>

          <div className="p-5 rounded-2xl border border-[#12261A]/10 bg-white/75 space-y-2">
            <h4 className="text-base font-bold text-[#12261A]">MobileNetV2 Fine-Tuned</h4>
            <div className="space-y-1 text-xs">
              <p className="text-[#506658]">Validation Accuracy: <strong className="text-[#12261A]">56.12%</strong></p>
              <p className="text-[#506658]">Test Accuracy: <strong className="text-[#506658]">55.71%</strong></p>
              <p className="text-[#506658]">Test Loss: <strong className="text-[#12261A]">1.2045</strong></p>
              <p className="text-[#506658]">Parameters: <strong className="text-[#12261A]">2,422,343</strong></p>
            </div>
            <p className="text-[11px] text-[#506658] pt-1">
              Pretrained ImageNet weights showed slight domain gap on small 48x48 grayscale inputs.
            </p>
          </div>

          <div className="p-5 rounded-2xl border border-[#12261A]/10 bg-white/75 space-y-2">
            <h4 className="text-base font-bold text-[#12261A]">Improved Custom CNN</h4>
            <div className="space-y-1 text-xs">
              <p className="text-[#506658]">Validation Accuracy: <strong className="text-[#12261A]">58.20%</strong></p>
              <p className="text-[#506658]">Test Accuracy: <strong className="text-[#506658]">57.51%</strong></p>
              <p className="text-[#506658]">Test Loss: <strong className="text-[#12261A]">1.1510</strong></p>
              <p className="text-[#506658]">Parameters: <strong className="text-[#12261A]">1,894,215</strong></p>
            </div>
            <p className="text-[11px] text-[#506658] pt-1">
              Strong regularization; slightly lower test accuracy on minority emotion classes.
            </p>
          </div>
        </div>
      </GlassCard>

      {/* System Architecture Section */}
      <GlassCard className="p-6 sm:p-8 space-y-6">
        <div className="space-y-1">
          <h2 className="text-xl sm:text-2xl font-bold text-[#12261A] flex items-center gap-2">
            <Network className="h-5 w-5 text-[#4D7326]" />
            Full-Stack Microservices Architecture
          </h2>
          <p className="text-xs sm:text-sm text-[#506658]">
            EmotiSense utilizes a resilient, enterprise-grade multi-tier architecture designed for low-latency AI inference and high reliability.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="rounded-2xl border border-[#12261A]/10 bg-white/75 p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#12261A]">
              <Sparkles className="h-4 w-4 text-[#4D7326]" />
              React &amp; Animated 2D Avatar Layer
            </div>
            <p className="text-xs text-[#506658] leading-relaxed">
              Built with React 18, TypeScript, Tailwind CSS, and Framer Motion. Uses MediaPipe FaceLandmarker for client-side face localization and streams smooth emotion reactions to vector-animated avatars without requiring heavy 3D game engines or Blender assets.
            </p>
          </div>

          <div className="rounded-2xl border border-[#12261A]/10 bg-white/75 p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#12261A]">
              <Cpu className="h-4 w-4 text-[#4D7326]" />
              Python AI Inference Microservice (Port 8001)
            </div>
            <p className="text-xs text-[#506658] leading-relaxed">
              FastAPI service hosting the Custom CNN model. Performs face cropping, 48x48 bilinear resizing, [0, 1] normalization, and sub-10ms softmax inference using vectorized NumPy and TensorFlow routines with SHA-256 integrity validation.
            </p>
          </div>

          <div className="rounded-2xl border border-[#12261A]/10 bg-white/75 p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#12261A]">
              <Server className="h-4 w-4 text-[#4D7326]" />
              Node.js API Gateway (Port 4000)
            </div>
            <p className="text-xs text-[#506658] leading-relaxed">
              Express.js gateway orchestrating browser requests, rate limiting, double-submit CSRF token guards, session cookies, and proxying AI inference calls with circuit-breaking fallbacks.
            </p>
          </div>

          <div className="rounded-2xl border border-[#12261A]/10 bg-white/75 p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#12261A]">
              <ShieldCheck className="h-4 w-4 text-[#4D7326]" />
              Java Spring Boot Backend (Port 8085)
            </div>
            <p className="text-xs text-[#506658] leading-relaxed">
              Spring Boot 3 on OpenJDK 26 providing Argon2id password hashing, JWT authentication, PostgreSQL Flyway migrations, and audit logging for session histories and downloadable reports.
            </p>
          </div>
        </div>
      </GlassCard>
    </div>
  );
};
export default AboutPage;
