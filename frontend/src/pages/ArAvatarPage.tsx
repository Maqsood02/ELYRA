import React, { useState } from "react";
import { Box, Eye, Info, RotateCcw, Sparkles, Sun, User } from "lucide-react";
import { Avatar3D, type AvatarGender } from "../components/Avatar3D";
import { Avatar2D } from "../components/Avatar2D";
import { GlassCapsuleButton, GlassCard } from "../components/LiquidGlass";
import { CNN_EMOTIONS, type EmotionClass } from "../types/elyra";

const EXPRESSION_MORPH_NOTES: Record<EmotionClass, string> = {
  angry: "Furrowed glabella, lowered angled brow arcs, narrowed upper eyelids, pressed lips.",
  disgust: "Raised upper lip and nasal scrunch, squinted eyes, slight head aversion.",
  fear: "Elevated inner brows, widened orbital aperture, parted jaw tension.",
  happy: "Elevated zygomatic cheeks, lifted mouth corners, subtle smiling eye squint.",
  neutral: "Balanced relaxed cranial posture with subtle involuntary blinking.",
  sad: "Upward inner brow tilt, downward mouth corners, soft downward head pitch.",
  surprise: "Fully elevated brows, widened eyes, open lower jaw morph target.",
};

export const ArAvatarPage: React.FC = () => {
  const [avatarMode, setAvatarMode] = useState<"2d" | "3d">("3d");
  const [selectedPose, setSelectedPose] = useState<EmotionClass>("happy");
  const [gender, setGender] = useState<AvatarGender>("male");
  const [skinTone, setSkinTone] = useState<"warm-brown" | "fair" | "olive" | "deep-bronze">("warm-brown");
  const [hairColor, setHairColor] = useState<"black" | "dark-brown" | "auburn" | "blonde">("black");
  const [showGlasses, setShowGlasses] = useState(false);
  const [showBeard, setShowBeard] = useState(false);
  const [lightingPreset, setLightingPreset] = useState<"botanical" | "studio" | "rim">("botanical");
  const [resetKey, setResetKey] = useState(0);

  return (
    <div className="space-y-6">
      <GlassCard className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs uppercase tracking-[0.16em] text-[#829A55]">EmotiSense Avatar Studio</p>
          <h2 className="text-2xl font-bold text-[#F5F8F2]">Interactive 3D AR Avatar &amp; 2D Studio</h2>
          <p className="text-xs sm:text-sm text-[#A8B5A5]">
            Inspect animated 2D vector avatars and 3D rigs reacting to all seven Custom CNN facial emotion targets.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Avatar Engine Toggle */}
          <div className="inline-flex rounded-full bg-black/40 p-0.5 border border-white/10">
            <button
              type="button"
              onClick={() => setAvatarMode("2d")}
              className={`px-3 py-1 text-xs rounded-full transition-all ${
                avatarMode === "2d" ? "bg-[#829A55] text-black font-bold shadow" : "text-[#A8B5A5] hover:text-[#F5F8F2]"
              }`}
            >
              2D Vector Avatar
            </button>
            <button
              type="button"
              onClick={() => setAvatarMode("3d")}
              className={`px-3 py-1 text-xs rounded-full transition-all ${
                avatarMode === "3d" ? "bg-[#829A55] text-black font-bold shadow" : "text-[#A8B5A5] hover:text-[#F5F8F2]"
              }`}
            >
              3D Rig
            </button>
          </div>

          {(["male", "female"] as const).map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setGender(g)}
              className={`liquid-capsule px-3.5 py-1.5 text-xs capitalize inline-flex items-center gap-1.5 ${
                gender === g ? "border-[#829A55] text-[#F5F8F2]" : "text-[#A8B5A5]"
              }`}
            >
              <User className="h-3.5 w-3.5" />
              {g}
            </button>
          ))}

          <GlassCapsuleButton
            variant="secondary"
            onClick={() => {
              setSelectedPose("neutral");
              setResetKey((k) => k + 1);
            }}
            icon={<RotateCcw className="h-3.5 w-3.5" />}
          >
            Reset
          </GlassCapsuleButton>
        </div>
      </GlassCard>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Main Avatar Stage */}
        <GlassCard className="lg:col-span-8 p-4">
          <div className="h-[460px] sm:h-[520px] rounded-[22px] bg-gradient-to-b from-[#102719]/80 to-[#07140D]/95 border border-white/10 relative overflow-hidden flex flex-col items-center justify-center p-6">
            {avatarMode === "2d" ? (
              <div className="flex flex-col items-center justify-center gap-3">
                <Avatar2D
                  expression={selectedPose}
                  confidence={0.94}
                  persona={gender === "female" ? "feminine" : "masculine"}
                  skinTone={skinTone}
                  hairColor={hairColor}
                  showGlasses={showGlasses}
                  showBeard={showBeard && gender === "male"}
                  size="xl"
                  interactive={false}
                />
                <div className="liquid-capsule px-4 py-1.5 text-xs flex items-center gap-2">
                  <span className="text-[#A8B5A5] capitalize">{gender} Avatar:</span>
                  <strong className="capitalize text-[#F5F8F2]">{selectedPose}</strong>
                  <span className="text-[#829A55] font-semibold">(94%)</span>
                </div>
              </div>
            ) : (
              <>
                <Avatar3D
                  key={`${gender}-${resetKey}`}
                  gender={gender}
                  expression={selectedPose}
                  lightingPreset={lightingPreset}
                />
                <div className="pointer-events-none absolute top-4 left-4 liquid-capsule px-3.5 py-1.5 text-xs flex items-center gap-2">
                  <Eye className="h-3.5 w-3.5 text-[#829A55]" />
                  <span className="capitalize">{gender} Rig:</span>
                  <strong className="capitalize text-[#F5F8F2]">{selectedPose}</strong>
                </div>
                <div className="pointer-events-none absolute bottom-4 right-4 liquid-capsule px-3 py-1 text-[11px] text-[#A8B5A5]">
                  Drag to Rotate · Scroll to Zoom
                </div>
              </>
            )}
          </div>
        </GlassCard>

        {/* Right Configuration Controls */}
        <div className="lg:col-span-4 space-y-6">
          <GlassCard className="space-y-4">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#829A55]" />
              <h3 className="text-sm font-semibold text-[#F5F8F2]">
                7 Supported CNN Emotion Targets
              </h3>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {CNN_EMOTIONS.map((emotion) => (
                <button
                  key={emotion}
                  type="button"
                  onClick={() => setSelectedPose(emotion)}
                  className={`liquid-capsule px-3.5 py-2.5 text-xs font-medium capitalize text-left flex items-center justify-between ${
                    selectedPose === emotion
                      ? "border-[#829A55] bg-[#526B29]/35 text-[#F5F8F2]"
                      : "text-[#A8B5A5]"
                  }`}
                >
                  <span>{emotion}</span>
                  <span
                    className={`h-2 w-2 rounded-full ${
                      selectedPose === emotion ? "bg-[#829A55]" : "bg-white/20"
                    }`}
                  />
                </button>
              ))}
            </div>

            <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5 text-xs space-y-1">
              <p className="font-semibold capitalize text-[#F5F8F2]">{selectedPose} Geometry</p>
              <p className="text-[#A8B5A5] leading-relaxed">{EXPRESSION_MORPH_NOTES[selectedPose]}</p>
            </div>
          </GlassCard>

          {/* 2D Avatar Customization (Skin, Hair, Accessories) */}
          {avatarMode === "2d" && (
            <GlassCard className="space-y-3.5 text-xs text-[#A8B5A5]">
              <div className="flex items-center gap-2 text-[#F5F8F2] font-semibold text-sm">
                <Sparkles className="h-4 w-4 text-[#829A55]" />
                <span>Avatar Customization</span>
              </div>

              {/* Skin Tone */}
              <div className="space-y-1.5">
                <span className="text-[11px] font-medium text-[#A8B5A5]">Skin Tone</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {(["warm-brown", "fair", "olive", "deep-bronze"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setSkinTone(t)}
                      className={`liquid-capsule px-2.5 py-1 text-[11px] capitalize ${
                        skinTone === t ? "border-[#829A55] text-[#F5F8F2]" : "text-[#A8B5A5]"
                      }`}
                    >
                      {t.replace("-", " ")}
                    </button>
                  ))}
                </div>
              </div>

              {/* Hair Color */}
              <div className="space-y-1.5">
                <span className="text-[11px] font-medium text-[#A8B5A5]">Hair Color</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {(["black", "dark-brown", "auburn", "blonde"] as const).map((hc) => (
                    <button
                      key={hc}
                      type="button"
                      onClick={() => setHairColor(hc)}
                      className={`liquid-capsule px-2.5 py-1 text-[11px] capitalize ${
                        hairColor === hc ? "border-[#829A55] text-[#F5F8F2]" : "text-[#A8B5A5]"
                      }`}
                    >
                      {hc.replace("-", " ")}
                    </button>
                  ))}
                </div>
              </div>

              {/* Accessories */}
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowGlasses(!showGlasses)}
                  className={`liquid-capsule px-3 py-1 text-[11px] flex-1 ${
                    showGlasses ? "border-[#829A55] text-[#F5F8F2]" : "text-[#A8B5A5]"
                  }`}
                >
                  Glasses: {showGlasses ? "On" : "Off"}
                </button>
                {gender === "male" && (
                  <button
                    type="button"
                    onClick={() => setShowBeard(!showBeard)}
                    className={`liquid-capsule px-3 py-1 text-[11px] flex-1 ${
                      showBeard ? "border-[#829A55] text-[#F5F8F2]" : "text-[#A8B5A5]"
                    }`}
                  >
                    Beard: {showBeard ? "On" : "Off"}
                  </button>
                )}
              </div>
            </GlassCard>
          )}

          {/* 3D Rig Details */}
          {avatarMode === "3d" && (
            <GlassCard className="space-y-3 text-xs text-[#A8B5A5]">
              <div className="flex items-center gap-2 text-[#F5F8F2] font-semibold text-sm">
                <Box className="h-4 w-4 text-[#829A55]" />
                <span>ARKit 3D Rig Details</span>
              </div>
              <p className="leading-relaxed">
                Rendered with Three.js WebGL. Uses 52 ARKit blendshapes rigged to morph targets.
              </p>
            </GlassCard>
          )}
        </div>
      </div>
    </div>
  );
};
export default ArAvatarPage;
