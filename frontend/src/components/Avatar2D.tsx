import React, { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import type { EmotionClass, PredictedExpression } from "../types/elyra";

export interface Avatar2DProps {
  expression: PredictedExpression;
  confidence?: number;
  emotionProbabilities?: Partial<Record<EmotionClass, number>>;
  persona?: "masculine" | "feminine" | "bot";
  skinTone?: "warm-brown" | "fair" | "olive" | "deep-bronze";
  hairColor?: "black" | "dark-brown" | "auburn" | "blonde";
  showGlasses?: boolean;
  showBeard?: boolean;
  interactive?: boolean;
  onSelectEmotion?: (emotion: EmotionClass) => void;
  className?: string;
  size?: "sm" | "md" | "lg" | "xl";
}

const SKIN_TONES = {
  "warm-brown": {
    base: "#8A5A3C",
    shadow: "#704428",
    highlight: "#A67250",
    ear: "#7A4E32",
    blush: "rgba(180, 70, 70, 0.35)",
  },
  "fair": {
    base: "#F2CBB3",
    shadow: "#DDAF97",
    highlight: "#FFE0CC",
    ear: "#E5BEA6",
    blush: "rgba(235, 100, 100, 0.4)",
  },
  "olive": {
    base: "#C49E78",
    shadow: "#A67F5B",
    highlight: "#DCB894",
    ear: "#B58F6B",
    blush: "rgba(200, 90, 80, 0.35)",
  },
  "deep-bronze": {
    base: "#563622",
    shadow: "#402616",
    highlight: "#6E462E",
    ear: "#4A2D1B",
    blush: "rgba(160, 50, 50, 0.3)",
  },
};

const HAIR_COLORS = {
  "black": { base: "#1C1C1E", highlight: "#3A3A3C" },
  "dark-brown": { base: "#3E2723", highlight: "#5D4037" },
  "auburn": { base: "#6D2B1A", highlight: "#8E3D27" },
  "blonde": { base: "#D4A359", highlight: "#E6C280" },
};

const EMOTION_AURA = {
  happy: "rgba(130, 194, 85, 0.35)",
  sad: "rgba(75, 140, 220, 0.35)",
  angry: "rgba(225, 75, 75, 0.35)",
  fear: "rgba(155, 95, 225, 0.35)",
  surprise: "rgba(240, 180, 60, 0.35)",
  disgust: "rgba(110, 180, 90, 0.35)",
  neutral: "rgba(130, 154, 85, 0.25)",
  uncertain: "rgba(160, 175, 160, 0.2)",
};

const EMOTION_LABELS: Record<EmotionClass, string> = {
  happy: "Happy",
  sad: "Sad",
  angry: "Angry",
  fear: "Fear",
  surprise: "Surprise",
  disgust: "Disgust",
  neutral: "Neutral",
};

export const Avatar2D: React.FC<Avatar2DProps> = ({
  expression,
  confidence,
  emotionProbabilities,
  persona = "masculine",
  skinTone = "warm-brown",
  hairColor = "black",
  showGlasses = false,
  showBeard = false,
  interactive = false,
  onSelectEmotion,
  className = "",
  size = "lg",
}) => {
  const [blinking, setBlinking] = useState(false);
  const currentEmotion: EmotionClass =
    expression === "uncertain" ? "neutral" : (expression as EmotionClass);

  // Natural spontaneous blinking cycle for neutral and relaxed states
  useEffect(() => {
    if (currentEmotion === "surprise" || currentEmotion === "fear") {
      setBlinking(false);
      return;
    }
    const interval = setInterval(() => {
      setBlinking(true);
      setTimeout(() => setBlinking(false), 160);
    }, 3800 + Math.random() * 2000);
    return () => clearInterval(interval);
  }, [currentEmotion]);

  const skin = SKIN_TONES[skinTone] || SKIN_TONES["warm-brown"];
  const hair = HAIR_COLORS[hairColor] || HAIR_COLORS["black"];
  const auraColor = EMOTION_AURA[expression] || EMOTION_AURA.neutral;

  const sizeClasses = {
    sm: "w-28 h-28",
    md: "w-44 h-44",
    lg: "w-64 h-64",
    xl: "w-80 h-80",
  }[size];

  // Head motion variants based on emotion
  const headMotion = {
    happy: { y: [0, -6, 0], transition: { repeat: Infinity, duration: 1.6, ease: "easeInOut" } },
    sad: { y: [0, 4, 0], rotate: [0, -1.5, 0], transition: { repeat: Infinity, duration: 2.8, ease: "easeInOut" } },
    angry: { x: [-1.5, 1.5, -1.5], transition: { repeat: Infinity, duration: 0.18, ease: "linear" } },
    fear: { y: [0, 2, -2, 0], x: [0, -1, 1, 0], transition: { repeat: Infinity, duration: 0.22, ease: "linear" } },
    surprise: { y: -8, scale: 1.03, transition: { type: "spring", stiffness: 350, damping: 20 } },
    disgust: { rotate: -2.5, y: 2, transition: { type: "spring", stiffness: 200, damping: 25 } },
    neutral: { y: [0, -2, 0], transition: { repeat: Infinity, duration: 3.5, ease: "easeInOut" } },
  }[currentEmotion] || { y: 0 };

  return (
    <div className={`flex flex-col items-center justify-center select-none ${className}`}>
      {/* 2D Vector Avatar Container with Dynamic Atmospheric Glow */}
      <div className={`relative ${sizeClasses} flex items-center justify-center`}>
        {/* Dynamic Emotion Backlight Aura */}
        <motion.div
          className="absolute inset-2 rounded-full blur-2xl pointer-events-none"
          animate={{
            backgroundColor: auraColor,
            scale: currentEmotion === "surprise" ? [1, 1.15, 1] : [1, 1.06, 1],
          }}
          transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
        />

        {/* Emotive SVG Face Canvas */}
        <motion.svg
          viewBox="0 0 240 240"
          className="w-full h-full relative z-10 drop-shadow-xl"
          animate={headMotion}
        >
          <defs>
            <radialGradient id={`faceGrad-${skinTone}`} cx="45%" cy="40%" r="55%">
              <stop offset="0%" stopColor={skin.highlight} />
              <stop offset="60%" stopColor={skin.base} />
              <stop offset="100%" stopColor={skin.shadow} />
            </radialGradient>
            <linearGradient id={`hairGrad-${hairColor}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={hair.highlight} />
              <stop offset="100%" stopColor={hair.base} />
            </linearGradient>
            <filter id="softGlow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="3" result="blur" />
              <feComposite in="SourceGraphic" in2="blur" operator="over" />
            </filter>
          </defs>

          {/* Torso / Shoulders Collar */}
          <path
            d="M50 230C50 195 85 185 120 185C155 185 190 195 190 230Z"
            fill="#173B25"
            stroke="rgba(255,255,255,0.15)"
            strokeWidth="1.5"
          />
          <path
            d="M95 185L120 205L145 185"
            stroke="#829A55"
            strokeWidth="2"
            fill="none"
          />

          {/* Neck */}
          <rect
            x="104"
            y="155"
            width="32"
            height="35"
            rx="6"
            fill={skin.shadow}
          />

          {/* Left & Right Ears */}
          <circle cx="58" cy="120" r="14" fill={skin.ear} />
          <circle cx="58" cy="120" r="8" fill={skin.shadow} />
          <circle cx="182" cy="120" r="14" fill={skin.ear} />
          <circle cx="182" cy="120" r="8" fill={skin.shadow} />

          {/* Head Base Contour */}
          <rect
            x="64"
            y="55"
            width="112"
            height="120"
            rx="46"
            fill={`url(#faceGrad-${skinTone})`}
            stroke="rgba(255,255,255,0.12)"
            strokeWidth="1.2"
          />

          {/* Hair - Back Layer for feminine persona */}
          {persona === "feminine" && (
            <path
              d="M54 90C50 140 60 185 70 200C60 170 56 120 62 85M186 90C190 140 180 185 170 200C180 170 184 120 178 85"
              fill={hair.base}
            />
          )}

          {/* Beard / Stubble (if enabled) */}
          {showBeard && persona === "masculine" && (
            <path
              d="M72 130C72 170 90 182 120 182C150 182 168 170 168 130C168 152 152 174 120 174C88 174 72 152 72 130Z"
              fill={hair.base}
              opacity={0.88}
            />
          )}

          {/* Rosy Cheeks Blush */}
          <motion.g
            animate={{
              opacity: currentEmotion === "happy" ? 0.95 : currentEmotion === "angry" ? 0.8 : 0.25,
              scale: currentEmotion === "happy" ? 1.15 : 1,
            }}
          >
            <circle cx="84" cy="132" r="10" fill={currentEmotion === "angry" ? "rgba(235, 60, 60, 0.55)" : skin.blush} filter="url(#softGlow)" />
            <circle cx="156" cy="132" r="10" fill={currentEmotion === "angry" ? "rgba(235, 60, 60, 0.55)" : skin.blush} filter="url(#softGlow)" />
          </motion.g>

          {/* Nose */}
          <path
            d="M117 115C117 125 120 128 123 128C126 128 126 125 126 115"
            stroke={skin.shadow}
            strokeWidth="2.4"
            strokeLinecap="round"
            fill="none"
          />

          {/* ======================================================== */}
          {/* ANIMATED EYEBROWS (Expression-driven) */}
          {/* ======================================================== */}
          {/* Left Eyebrow */}
          <motion.path
            stroke={hair.base}
            strokeWidth="3.6"
            strokeLinecap="round"
            fill="none"
            animate={{
              d:
                currentEmotion === "happy"
                  ? "M78 92C84 86 98 87 106 91"
                  : currentEmotion === "sad"
                  ? "M78 95C86 92 98 84 106 87"
                  : currentEmotion === "angry"
                  ? "M78 86C86 90 98 96 106 100"
                  : currentEmotion === "fear"
                  ? "M78 86C86 82 98 80 106 85"
                  : currentEmotion === "surprise"
                  ? "M78 82C86 76 98 76 106 82"
                  : currentEmotion === "disgust"
                  ? "M78 88C86 91 96 95 106 97"
                  : "M78 90C86 87 98 87 106 90",
            }}
            transition={{ type: "spring", stiffness: 280, damping: 22 }}
          />

          {/* Right Eyebrow */}
          <motion.path
            stroke={hair.base}
            strokeWidth="3.6"
            strokeLinecap="round"
            fill="none"
            animate={{
              d:
                currentEmotion === "happy"
                  ? "M134 91C142 87 156 86 162 92"
                  : currentEmotion === "sad"
                  ? "M134 87C142 84 154 92 162 95"
                  : currentEmotion === "angry"
                  ? "M134 100C142 96 154 90 162 86"
                  : currentEmotion === "fear"
                  ? "M134 85C142 80 154 82 162 86"
                  : currentEmotion === "surprise"
                  ? "M134 82C142 76 154 76 162 82"
                  : currentEmotion === "disgust"
                  ? "M134 84C142 81 154 82 162 86" // raised skeptically
                  : "M134 90C142 87 154 87 162 90",
            }}
            transition={{ type: "spring", stiffness: 280, damping: 22 }}
          />

          {/* ======================================================== */}
          {/* ANIMATED EYES & PUPILS (Expression-driven + Blinking) */}
          {/* ======================================================== */}
          {/* Left Eye */}
          {blinking || currentEmotion === "happy" ? (
            // Smiling or blinking curved eyes
            <motion.path
              d="M80 106C86 98 100 98 106 106"
              stroke="#F5F8F2"
              strokeWidth="3.2"
              strokeLinecap="round"
              fill="none"
            />
          ) : currentEmotion === "surprise" ? (
            // Big open surprise eyes
            <g>
              <ellipse cx="92" cy="106" rx="13" ry="14" fill="#FFFFFF" />
              <ellipse cx="92" cy="106" rx="7" ry="7" fill="#1C1C1E" />
              <circle cx="94" cy="103" r="2.5" fill="#FFFFFF" />
            </g>
          ) : currentEmotion === "fear" ? (
            // Fearful wide shaking pupils
            <g>
              <ellipse cx="92" cy="106" rx="12" ry="13" fill="#FFFFFF" />
              <ellipse cx="92" cy="106" rx="4.5" ry="4.5" fill="#1C1C1E" />
              <circle cx="94" cy="103" r="1.8" fill="#FFFFFF" />
            </g>
          ) : currentEmotion === "angry" ? (
            // Narrow sharp angry eye
            <g>
              <path d="M80 104C88 108 98 108 106 102C102 112 84 112 80 104Z" fill="#FFFFFF" />
              <circle cx="93" cy="107" r="4" fill="#1C1C1E" />
            </g>
          ) : currentEmotion === "sad" ? (
            // Sad droopy eyes with teardrop reflection
            <g>
              <ellipse cx="92" cy="107" rx="10" ry="8" fill="#FFFFFF" />
              <ellipse cx="92" cy="108" rx="5" ry="5" fill="#2E4A62" />
              <circle cx="94" cy="105" r="2" fill="#FFFFFF" />
              <circle cx="90" cy="110" r="1.2" fill="#FFFFFF" />
            </g>
          ) : currentEmotion === "disgust" ? (
            // Disgusted squinting eye
            <path
              d="M80 108C86 104 98 104 104 107"
              stroke="#F5F8F2"
              strokeWidth="2.8"
              strokeLinecap="round"
              fill="none"
            />
          ) : (
            // Neutral calm eye
            <g>
              <ellipse cx="92" cy="106" rx="10" ry="9" fill="#FFFFFF" />
              <circle cx="92" cy="106" r="5" fill="#1C1C1E" />
              <circle cx="94" cy="104" r="2" fill="#FFFFFF" />
            </g>
          )}

          {/* Right Eye */}
          {blinking || currentEmotion === "happy" ? (
            <motion.path
              d="M134 106C140 98 154 98 160 106"
              stroke="#F5F8F2"
              strokeWidth="3.2"
              strokeLinecap="round"
              fill="none"
            />
          ) : currentEmotion === "surprise" ? (
            <g>
              <ellipse cx="148" cy="106" rx="13" ry="14" fill="#FFFFFF" />
              <ellipse cx="148" cy="106" rx="7" ry="7" fill="#1C1C1E" />
              <circle cx="150" cy="103" r="2.5" fill="#FFFFFF" />
            </g>
          ) : currentEmotion === "fear" ? (
            <g>
              <ellipse cx="148" cy="106" rx="12" ry="13" fill="#FFFFFF" />
              <ellipse cx="148" cy="106" rx="4.5" ry="4.5" fill="#1C1C1E" />
              <circle cx="150" cy="103" r="1.8" fill="#FFFFFF" />
            </g>
          ) : currentEmotion === "angry" ? (
            <g>
              <path d="M134 102C142 108 152 108 160 104C156 112 138 112 134 102Z" fill="#FFFFFF" />
              <circle cx="147" cy="107" r="4" fill="#1C1C1E" />
            </g>
          ) : currentEmotion === "sad" ? (
            <g>
              <ellipse cx="148" cy="107" rx="10" ry="8" fill="#FFFFFF" />
              <ellipse cx="148" cy="108" rx="5" ry="5" fill="#2E4A62" />
              <circle cx="150" cy="105" r="2" fill="#FFFFFF" />
              <circle cx="146" cy="110" r="1.2" fill="#FFFFFF" />
            </g>
          ) : currentEmotion === "disgust" ? (
            <g>
              <ellipse cx="148" cy="106" rx="8" ry="6" fill="#FFFFFF" />
              <circle cx="148" cy="106" r="3.5" fill="#1C1C1E" />
            </g>
          ) : (
            <g>
              <ellipse cx="148" cy="106" rx="10" ry="9" fill="#FFFFFF" />
              <circle cx="148" cy="106" r="5" fill="#1C1C1E" />
              <circle cx="150" cy="104" r="2" fill="#FFFFFF" />
            </g>
          )}

          {/* Sad Animated Falling Teardrop */}
          {currentEmotion === "sad" && (
            <motion.path
              d="M84 116C84 116 80 126 80 130C80 133 82.5 135 85 135C87.5 135 90 133 90 130C90 126 86 116 84 116Z"
              fill="#5CA9E6"
              initial={{ y: 0, opacity: 0 }}
              animate={{ y: [0, 16], opacity: [0, 0.9, 0] }}
              transition={{ repeat: Infinity, duration: 1.8, ease: "easeIn" }}
            />
          )}

          {/* Fear Nervous Sweat Droplet */}
          {currentEmotion === "fear" && (
            <motion.path
              d="M168 96C168 96 164 103 164 107C164 109 166 111 168 111C170 111 172 109 172 107C172 103 168 96 168 96Z"
              fill="#74C0FC"
              animate={{ y: [0, 8], opacity: [0.3, 0.9, 0.3] }}
              transition={{ repeat: Infinity, duration: 1.2, ease: "easeInOut" }}
            />
          )}

          {/* Angry Steam Puff Accent */}
          {currentEmotion === "angry" && (
            <motion.g
              animate={{ opacity: [0.3, 0.85, 0.3], y: [-2, -6, -2] }}
              transition={{ repeat: Infinity, duration: 0.9 }}
            >
              <path d="M60 80Q66 75 72 82" stroke="#FF6B6B" strokeWidth="2" strokeLinecap="round" fill="none" />
              <path d="M168 82Q174 75 180 80" stroke="#FF6B6B" strokeWidth="2" strokeLinecap="round" fill="none" />
            </motion.g>
          )}

          {/* ======================================================== */}
          {/* ANIMATED MOUTH (Expression-driven) */}
          {/* ======================================================== */}
          <motion.g transition={{ type: "spring", stiffness: 260, damping: 20 }}>
            {currentEmotion === "happy" ? (
              // Big joyful open smile showing white teeth
              <g>
                <path
                  d="M96 142C96 164 144 164 144 142Z"
                  fill="#7A1D28"
                  stroke="#3A0D12"
                  strokeWidth="1.5"
                />
                {/* Teeth */}
                <path d="M100 142C106 148 134 148 140 142Z" fill="#FFFFFF" />
                {/* Tongue */}
                <path d="M110 156C116 150 124 150 130 156C125 160 115 160 110 156Z" fill="#E86A7C" />
              </g>
            ) : currentEmotion === "sad" ? (
              // Trembling downturned mouth
              <path
                d="M100 154C110 146 130 146 140 154"
                stroke="#5A2E24"
                strokeWidth="3.2"
                strokeLinecap="round"
                fill="none"
              />
            ) : currentEmotion === "angry" ? (
              // Clenched teeth grimace
              <g>
                <rect x="98" y="142" width="44" height="12" rx="4" fill="#FFFFFF" stroke="#4A1E14" strokeWidth="2" />
                <line x1="98" y1="148" x2="142" y2="148" stroke="#4A1E14" strokeWidth="1.2" />
                <line x1="112" y1="142" x2="112" y2="154" stroke="#4A1E14" strokeWidth="1" />
                <line x1="128" y1="142" x2="128" y2="154" stroke="#4A1E14" strokeWidth="1" />
              </g>
            ) : currentEmotion === "fear" ? (
              // Trembling open gasp mouth
              <ellipse
                cx="120"
                cy="150"
                rx="11"
                ry="9"
                fill="#3A1D1A"
                stroke="#5A2E24"
                strokeWidth="1.8"
              />
            ) : currentEmotion === "surprise" ? (
              // Tall round "O" surprise mouth
              <ellipse
                cx="120"
                cy="150"
                rx="10"
                ry="14"
                fill="#2E1410"
                stroke="#5A2E24"
                strokeWidth="2"
              />
            ) : currentEmotion === "disgust" ? (
              // Asymmetrical disgust mouth with tongue curled
              <g>
                <path
                  d="M102 152C112 146 128 147 138 150"
                  stroke="#5A2E24"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  fill="none"
                />
                <path d="M112 150C112 157 122 157 122 150" fill="#E86A7C" />
              </g>
            ) : (
              // Neutral calm mouth
              <path
                d="M104 148C112 150 128 150 136 148"
                stroke="#5A2E24"
                strokeWidth="2.8"
                strokeLinecap="round"
                fill="none"
              />
            )}
          </motion.g>

          {/* ======================================================== */}
          {/* GLASSES ACCESSORY (Optional toggle) */}
          {/* ======================================================== */}
          {showGlasses && (
            <g stroke="#1C1C1E" strokeWidth="2.8" fill="rgba(255,255,255,0.12)">
              <rect x="74" y="93" width="36" height="26" rx="6" />
              <rect x="130" y="93" width="36" height="26" rx="6" />
              <line x1="110" y1="104" x2="130" y2="104" strokeWidth="2.4" />
              <line x1="58" y1="103" x2="74" y2="103" strokeWidth="2" />
              <line x1="166" y1="103" x2="182" y2="103" strokeWidth="2" />
            </g>
          )}

          {/* ======================================================== */}
          {/* HAIR - FRONT LAYER */}
          {/* ======================================================== */}
          {persona === "feminine" ? (
            <path
              d="M62 82C62 48 90 32 120 32C150 32 178 48 178 82C165 60 142 54 120 54C98 54 75 60 62 82Z"
              fill={`url(#hairGrad-${hairColor})`}
            />
          ) : (
            <path
              d="M62 78C62 46 90 34 120 34C150 34 178 46 178 78C168 62 148 56 120 56C92 56 72 62 62 78Z"
              fill={`url(#hairGrad-${hairColor})`}
            />
          )}
        </motion.svg>
      </div>

      {/* Emotion & Confidence Indicator Badge */}
      <div className="mt-3 text-center space-y-1">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full liquid-capsule text-xs font-semibold text-[#12261A]">
          <span
            className="w-2 h-2 rounded-full"
            style={{ backgroundColor: auraColor.replace("0.35", "1").replace("0.25", "1") }}
          />
          <span className="capitalize">{EMOTION_LABELS[currentEmotion] || currentEmotion}</span>
          {confidence !== undefined && (
            <span className="font-mono text-[#4D7326] text-[11px]">
              {(confidence * 100).toFixed(1)}%
            </span>
          )}
        </div>
      </div>

      {/* Interactive Emotion Buttons (When in standalone/studio mode) */}
      {interactive && (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5 max-w-sm">
          {(
            [
              "happy",
              "neutral",
              "surprise",
              "sad",
              "angry",
              "fear",
              "disgust",
            ] as EmotionClass[]
          ).map((emo) => {
            const isSelected = currentEmotion === emo;
            return (
              <button
                key={emo}
                type="button"
                onClick={() => onSelectEmotion?.(emo)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-all ${
                  isSelected
                    ? "liquid-capsule text-[#12261A] border-[#4D7326]"
                    : "text-[#506658] hover:text-[#12261A] hover:bg-[#12261A]/[0.05]"
                }`}
              >
                {EMOTION_LABELS[emo]}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
