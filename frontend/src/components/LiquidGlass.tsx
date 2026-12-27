import React from "react";
import { motion } from "framer-motion";
import { EMOTION_COLORS, type PredictedExpression } from "../types/elyra";

export const BotanicalBackdrop: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return (
    <div className="relative min-h-screen bg-[#E8F2EB] text-[#12261A] overflow-x-hidden">
      {/* Luminous Light Glass mesh gradient & floating pastel botanical orbs */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0" aria-hidden="true">
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(125% 90% at 8% 6%, rgba(186, 224, 174, 0.52) 0%, rgba(226, 243, 234, 0.85) 45%, rgba(238, 246, 242, 0.96) 85%)",
          }}
        />
        <motion.div
          animate={{ x: [0, 26, 0], y: [0, -20, 0] }}
          transition={{ duration: 18, repeat: Infinity, ease: "easeInOut" }}
          className="absolute -top-24 -left-20 h-[480px] w-[480px] rounded-full blur-[95px] opacity-75"
          style={{ background: "radial-gradient(circle, #BCE0AE 0%, #D9F0DF 65%, transparent 100%)" }}
        />
        <motion.div
          animate={{ x: [0, -28, 0], y: [0, 22, 0] }}
          transition={{ duration: 22, repeat: Infinity, ease: "easeInOut" }}
          className="absolute top-1/4 -right-24 h-[520px] w-[520px] rounded-full blur-[110px] opacity-70"
          style={{ background: "radial-gradient(circle, #B9E2D2 0%, #E2F3EC 70%, transparent 100%)" }}
        />
        <div
          className="absolute bottom-[-110px] left-1/3 h-[440px] w-[560px] rounded-full blur-[115px] opacity-65"
          style={{ background: "radial-gradient(circle, #D0EAD7 0%, #EAF4EE 75%)" }}
        />
        {/* Subtle fine botanical silhouette texture overlay */}
        <svg
          className="absolute right-0 top-0 h-full w-full opacity-[0.07]"
          viewBox="0 0 1440 900"
          preserveAspectRatio="xMaxYMid slice"
          fill="none"
        >
          <path
            d="M1120 -40C1060 120 1160 280 1290 360C1140 310 980 390 950 560C1060 470 1240 490 1350 610C1210 600 1070 700 1060 880"
            stroke="#4D7326"
            strokeWidth="2.5"
          />
          <path
            d="M1260 60C1200 180 1280 310 1410 380M1190 260C1110 290 1040 370 1020 460M1280 460C1190 500 1120 590 1110 700"
            stroke="#5C8232"
            strokeWidth="1.8"
          />
        </svg>
      </div>

      <div className="relative z-10">{children}</div>
    </div>
  );
};

interface GlassCardProps extends React.HTMLAttributes<HTMLDivElement> {
  interactive?: boolean;
  padding?: string;
}

export const GlassCard: React.FC<GlassCardProps> = ({
  children,
  className = "",
  interactive = false,
  padding = "p-6",
  ...rest
}) => {
  return (
    <div
      className={`liquid-glass rounded-[28px] min-w-0 ${interactive ? "liquid-glass-interactive" : ""} ${padding} ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
};

interface GlassCapsuleButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  icon?: React.ReactNode;
  variant?: "primary" | "secondary" | "danger";
}

export const GlassCapsuleButton: React.FC<GlassCapsuleButtonProps> = ({
  children,
  icon,
  variant = "primary",
  className = "",
  ...rest
}) => {
  const variantStyles =
    variant === "primary"
      ? "!bg-gradient-to-r from-[#4D7326] to-[#659136] !text-white !border-[#4D7326]/30 shadow-md hover:shadow-lg"
      : variant === "danger"
      ? "!bg-red-50 !text-red-700 !border-red-200 hover:!border-red-300"
      : "text-[#12261A]";

  const wellStyles =
    variant === "primary"
      ? "!bg-white/20 !border-white/30 !text-white"
      : variant === "danger"
      ? "!bg-red-100 !border-red-200 text-red-700"
      : "text-[#4D7326]";

  return (
    <button
      className={`liquid-capsule inline-flex items-center justify-center gap-2.5 px-4 py-2 text-sm font-medium disabled:opacity-45 disabled:pointer-events-none ${variantStyles} ${className}`}
      {...rest}
    >
      {icon && (
        <span className={`liquid-well inline-flex h-7 w-7 items-center justify-center rounded-full shrink-0 ${wellStyles}`}>
          {icon}
        </span>
      )}
      <span>{children}</span>
    </button>
  );
};

export const GlassCircleButton: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }
> = ({ children, active = false, className = "", ...rest }) => {
  return (
    <button
      className={`liquid-circle inline-flex h-11 w-11 items-center justify-center text-[#12261A] disabled:opacity-45 disabled:pointer-events-none ${
        active ? "ring-2 ring-[#4D7326]/70 border-[#4D7326]/45" : ""
      } ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
};

export const EmotionBadge: React.FC<{
  emotion: string | null | undefined;
  confidence?: number;
}> = ({ emotion, confidence }) => {
  const normalized = (emotion || "neutral").toLowerCase() as PredictedExpression;
  const color = EMOTION_COLORS[normalized] || "#506658";

  return (
    <span className="liquid-capsule shrink-0 whitespace-nowrap inline-flex items-center gap-2 px-3 py-1 text-xs font-medium capitalize text-[#12261A]">
      <span
        className="h-2.5 w-2.5 shrink-0 rounded-full"
        style={{ backgroundColor: color, boxShadow: `0 0 8px ${color}` }}
      />
      <span>{emotion || "N/A"}</span>
      {typeof confidence === "number" && (
        <span className="text-[#506658] font-mono tabular-nums">{(confidence * 100).toFixed(1)}%</span>
      )}
    </span>
  );
};

export const ConfirmModal: React.FC<{
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  busy?: boolean;
}> = ({ open, title, description, confirmLabel = "Confirm", onConfirm, onCancel, busy }) => {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#12261A]/35 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <GlassCard className="max-w-md w-full space-y-4">
        <h3 id="confirm-modal-title" className="text-lg font-semibold text-[#12261A]">
          {title}
        </h3>
        <p className="text-sm text-[#506658] leading-relaxed">{description}</p>
        <div className="flex items-center justify-end gap-3 pt-2">
          <GlassCapsuleButton variant="secondary" onClick={onCancel} disabled={busy}>
            Cancel
          </GlassCapsuleButton>
          <GlassCapsuleButton variant="danger" onClick={onConfirm} disabled={busy}>
            {busy ? "Processing..." : confirmLabel}
          </GlassCapsuleButton>
        </div>
      </GlassCard>
    </div>
  );
};
