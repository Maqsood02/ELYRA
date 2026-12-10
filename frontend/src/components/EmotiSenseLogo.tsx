import React from "react";

interface EmotiSenseLogoProps {
  size?: number;
  showWordmark?: boolean;
  subtitle?: string;
  className?: string;
}

/**
 * EmotiSense Emblem: Crystalline liquid-glass circular prism enclosing an
 * expressive emotive face constellation and neural emotional pulse.
 */
export const EmotiSenseLogo: React.FC<EmotiSenseLogoProps> = ({
  size = 40,
  showWordmark = true,
  subtitle = "AI Emotion Platform",
  className = "",
}) => {
  return (
    <div className={`inline-flex items-center gap-3 select-none ${className}`}>
      <div
        style={{ width: size, height: size }}
        className="liquid-circle relative flex items-center justify-center p-1.5 shrink-0"
      >
        <svg
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-full h-full"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="emotiPrism" x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#F5F8F2" stopOpacity="0.95" />
              <stop offset="45%" stopColor="#829A55" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#2E4A1E" stopOpacity="0.85" />
            </linearGradient>
            <linearGradient id="emotiGlow" x1="16" y1="20" x2="48" y2="44" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#B4CF78" stopOpacity="0.85" />
              <stop offset="100%" stopColor="#829A55" stopOpacity="0.4" />
            </linearGradient>
          </defs>

          {/* Outer crystalline rounded hexagonal prism */}
          <path
            d="M32 5L54 17.5V46.5L32 59L10 46.5V17.5L32 5Z"
            stroke="url(#emotiPrism)"
            strokeWidth="2.2"
            strokeLinejoin="round"
            fill="rgba(130, 154, 85, 0.16)"
          />

          {/* Emotive smiling aura curve */}
          <path
            d="M18 24C21 16.5 30 13.5 38.5 15.8C47 18 51.5 26.5 49.5 35"
            stroke="#F5F8F2"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeOpacity="0.9"
          />

          {/* Stylized emotive face constellation: expressive eyes and smile curve */}
          {/* Left Eye */}
          <circle cx="24" cy="27" r="2.8" fill="#F5F8F2" />
          <circle cx="24.8" cy="26.2" r="1" fill="#829A55" />

          {/* Right Eye */}
          <circle cx="40" cy="27" r="2.8" fill="#F5F8F2" />
          <circle cx="40.8" cy="26.2" r="1" fill="#829A55" />

          {/* Neural Landmark Bridge */}
          <path
            d="M24 27L32 23L40 27"
            stroke="#829A55"
            strokeWidth="1.2"
            strokeLinecap="round"
            strokeOpacity="0.8"
          />

          {/* Cheerful dynamic smile curve */}
          <path
            d="M23 37C26 43 38 43 41 37"
            stroke="#F5F8F2"
            strokeWidth="2.4"
            strokeLinecap="round"
          />

          {/* Rosy emotional cheek nodes */}
          <circle cx="19" cy="35" r="1.6" fill="#829A55" fillOpacity="0.85" />
          <circle cx="45" cy="35" r="1.6" fill="#829A55" fillOpacity="0.85" />
        </svg>
      </div>

      {showWordmark && (
        <div className="flex flex-col leading-none">
          <div className="flex items-center gap-1.5">
            <span className="text-[17px] font-bold tracking-[0.14em] text-[#F5F8F2]">
              EMOTI<span className="text-[#829A55]">SENSE</span>
            </span>
          </div>
          {subtitle && (
            <span className="text-[10px] tracking-[0.12em] uppercase text-[#A8B5A5] mt-1 font-medium">
              {subtitle}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
