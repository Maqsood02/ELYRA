import React from "react";
import { motion } from "framer-motion";
import { EMOTION_COLORS, type PredictedExpression } from "../types/elyra";

export const BotanicalBackdrop: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return (
    <div className="relative min-h-screen bg-[#07140D] text-[#F5F8F2] overflow-x-hidden">
      {/* Subtle botanical forest depth & ambient optical orbs */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0" aria-hidden="true">
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(120% 80% at 12% 10%, rgba(82, 107, 41, 0.34) 0%, rgba(23, 59, 37, 0.28) 38%, rgba(7, 20, 13, 0.96) 78%)",
          }}
        />
        <motion.div
          animate={{ x: [0, 24, 0], y: [0, -18, 0] }}
          transition={{ duration: 18, repeat: Infinity, ease: "easeInOut" }}
          className="absolute -top-28 -left-24 h-[460px] w-[460px] rounded-full blur-[110px] opacity-55"
          style={{ background: "radial-gradient(circle, #829A55 0%, #173B25 65%, transparent 100%)" }}
        />
        <motion.div
          animate={{ x: [0, -28, 0], y: [0, 22, 0] }}
          transition={{ duration: 22, repeat: Infinity, ease: "easeInOut" }}
          className="absolute top-1/3 -right-32 h-[520px] w-[520px] rounded-full blur-[125px] opacity-45"
          style={{ background: "radial-gradient(circle, #526B29 0%, #102719 70%, transparent 100%)" }}
        />
        <div
          className="absolute bottom-[-120px] left-1/3 h-[420px] w-[540px] rounded-full blur-[130px] opacity-40"
          style={{ background: "radial-gradient(circle, #173B25 0%, #07140D 75%)" }}
        />
        {/* Subtle fine botanical silhouette texture overlay */}
        <svg
          className="absolute right-0 top-0 h-full w-full opacity-[0.045]"
          viewBox="0 0 1440 900"
          preserveAspectRatio="xMaxYMid slice"
          fill="none"
        >
          <path
            d="M1120 -40C1060 120 1160 280 1290 360C1140 310 980 390 950 560C1060 470 1240 490 1350 610C1210 600 1070 700 1060 880"
            stroke="#F5F8F2"
            strokeWidth="2.5"
          />
          <path
            d="M1260 60C1200 180 1280 310 1410 380M1190 260C1110 290 1040 370 1020 460M1280 460C1190 500 1120 590 1110 700"
            stroke="#829A55"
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
      className={`liquid-glass rounded-[28px] ${interactive ? "liquid-glass-interactive" : ""} ${padding} ${className}`}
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
      ? "bg-gradient-to-r from-[#526B29]/75 via-[#829A55]/45 to-[#173B25]/80 text-[#F5F8F2] border-white/30"
      : variant === "danger"
      ? "bg-gradient-to-r from-red-950/60 to-red-900/40 text-red-100 border-red-300/30 hover:border-red-200/50"
      : "text-[#F5F8F2]";

  return (
    <button
      className={`liquid-capsule inline-flex items-center justify-center gap-2.5 px-4 py-2 text-sm font-medium disabled:opacity-45 disabled:pointer-events-none ${variantStyles} ${className}`}
      {...rest}
    >
      {icon && (
        <span className="liquid-well inline-flex h-7 w-7 items-center justify-center rounded-full shrink-0 text-[#F5F8F2]">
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
      className={`liquid-circle inline-flex h-11 w-11 items-center justify-center text-[#F5F8F2] disabled:opacity-45 disabled:pointer-events-none ${
        active ? "ring-2 ring-[#829A55]/80 border-white/45" : ""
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
  const color = EMOTION_COLORS[normalized] || "#A8B5A5";

  return (
    <span className="liquid-capsule inline-flex items-center gap-2 px-3 py-1 text-xs font-medium capitalize text-[#F5F8F2]">
      <span
        className="h-2.5 w-2.5 rounded-full"
        style={{ backgroundColor: color, boxShadow: `0 0 10px ${color}` }}
      />
      <span>{emotion || "N/A"}</span>
      {typeof confidence === "number" && (
        <span className="text-[#A8B5A5] font-mono">{(confidence * 100).toFixed(1)}%</span>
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-md p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <GlassCard className="max-w-md w-full space-y-4">
        <h3 id="confirm-modal-title" className="text-lg font-semibold text-[#F5F8F2]">
          {title}
        </h3>
        <p className="text-sm text-[#A8B5A5] leading-relaxed">{description}</p>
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

