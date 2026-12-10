import React from "react";

interface ElyraLogoProps {
  size?: number;
  showWordmark?: boolean;
  subtitle?: string;
}

/**
 * Distinctive ELYRA emblem: Crystalline Liquid-Glass hexagonal prism enclosing an
 * orbital AR iris aperture and symmetrical facial landmark constellation mesh.
 */
export const ElyraLogo: React.FC<ElyraLogoProps> = ({
  size = 38,
  showWordmark = true,
  subtitle,
}) => {
  return (
    <div className="inline-flex items-center gap-3 select-none">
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
            <linearGradient id="elyraPrism" x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#F5F8F2" stopOpacity="0.95" />
              <stop offset="55%" stopColor="#829A55" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#526B29" stopOpacity="0.85" />
            </linearGradient>
          </defs>

          {/* Outer crystalline prism lens */}
          <path
            d="M32 4L55 17.5V46.5L32 60L9 46.5V17.5L32 4Z"
            stroke="url(#elyraPrism)"
            strokeWidth="2.4"
            strokeLinejoin="round"
            fill="rgba(130, 154, 85, 0.14)"
          />

          {/* Orbital AR refraction arc */}
          <path
            d="M17 24C21 16.8 29.8 13.8 38.2 16.2C46.5 18.6 51.2 26.8 49.4 35.4"
            stroke="#F5F8F2"
            strokeWidth="2"
            strokeLinecap="round"
            strokeOpacity="0.85"
          />

          {/* Facial landmark constellation mesh */}
          <path
            d="M23 28L32 23L41 28L38 40L32 45L26 40L23 28Z"
            stroke="#F5F8F2"
            strokeWidth="1.6"
            strokeLinejoin="round"
            strokeOpacity="0.72"
          />
          <path
            d="M23 28H41M32 23V45"
            stroke="#829A55"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeOpacity="0.85"
          />

          {/* Key landmark nodes */}
          <circle cx="23" cy="28" r="2.2" fill="#F5F8F2" />
          <circle cx="41" cy="28" r="2.2" fill="#F5F8F2" />
          <circle cx="32" cy="23" r="2.2" fill="#829A55" />
          <circle cx="32" cy="33" r="2.6" fill="#F5F8F2" />
          <circle cx="32" cy="45" r="2.2" fill="#829A55" />
        </svg>
      </div>

      {showWordmark && (
        <div className="flex flex-col leading-none">
          <span className="text-[17px] font-semibold tracking-[0.18em] text-[#F5F8F2]">
            ELYRA
          </span>
          {subtitle && (
            <span className="text-[10px] tracking-[0.12em] uppercase text-[#A8B5A5] mt-1">
              {subtitle}
            </span>
          )}
        </div>
      )}
    </div>
  );
};

