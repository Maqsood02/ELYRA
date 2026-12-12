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
              <stop offset="0%" stopColor="#4D7326" stopOpacity="0.95" />
              <stop offset="50%" stopColor="#659136" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#264219" stopOpacity="0.9" />
            </linearGradient>
          </defs>

          {/* Outer crystalline rounded hexagonal prism */}
          <path
            d="M32 5L54 17.5V46.5L32 59L10 46.5V17.5L32 5Z"
            stroke="url(#emotiPrism)"
            strokeWidth="2.2"
            strokeLinejoin="round"
            fill="rgba(77, 115, 38, 0.1)"
          />

          {/* Emotive smiling aura curve */}
          <path
            d="M18 24C21 16.5 30 13.5 38.5 15.8C47 18 51.5 26.5 49.5 35"
            stroke="#4D7326"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeOpacity="0.85"
          />

          {/* Left Eye */}
          <circle cx="24" cy="27" r="2.8" fill="#12261A" />
          <circle cx="24.8" cy="26.2" r="1" fill="#829A55" />

          {/* Right Eye */}
          <circle cx="40" cy="27" r="2.8" fill="#12261A" />
          <circle cx="40.8" cy="26.2" r="1" fill="#829A55" />

          {/* Neural Landmark Bridge */}
          <path
            d="M24 27L32 23L40 27"
            stroke="#4D7326"
            strokeWidth="1.2"
            strokeLinecap="round"
            strokeOpacity="0.8"
          />

          {/* Cheerful dynamic smile curve */}
          <path
            d="M23 37C26 43 38 43 41 37"
            stroke="#12261A"
            strokeWidth="2.4"
            strokeLinecap="round"
          />

          {/* Rosy emotional cheek nodes */}
          <circle cx="19" cy="35" r="1.6" fill="#4D7326" fillOpacity="0.75" />
          <circle cx="45" cy="35" r="1.6" fill="#4D7326" fillOpacity="0.75" />
        </svg>
      </div>

      {showWordmark && (
        <div className="flex flex-col leading-none">
          <div className="flex items-center gap-1.5">
            <span className="text-[17px] font-bold tracking-[0.14em] text-[#12261A]">
              EMOTI<span className="text-[#4D7326]">SENSE</span>
            </span>
          </div>
          {subtitle && (
            <span className="text-[10px] tracking-[0.12em] uppercase text-[#506658] mt-1 font-medium">
              {subtitle}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
export default EmotiSenseLogo;
