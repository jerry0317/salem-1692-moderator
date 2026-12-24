import React, { useId } from 'react';

/* Hand-drawn inline SVG art for "By One Candle". All original drawings. */

type SvgProps = React.SVGProps<SVGSVGElement>;

const safeId = (id: string) => id.replace(/[^a-zA-Z0-9_-]/g, '');

export const FlameArt: React.FC<SvgProps> = (p) => {
  const id = safeId(useId());
  return (
    <svg viewBox="0 0 20 44" aria-hidden="true" {...p}>
      <defs>
        <linearGradient id={`${id}f`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFB347" stopOpacity=".2" />
          <stop offset=".25" stopColor="#FFB13C" />
          <stop offset=".7" stopColor="#FFD782" />
          <stop offset="1" stopColor="#C8561C" />
        </linearGradient>
        <radialGradient id={`${id}c`} cx=".5" cy=".7" r=".6">
          <stop offset="0" stopColor="#FFFBEA" />
          <stop offset=".6" stopColor="#FFEBB0" />
          <stop offset="1" stopColor="#FFD27A" stopOpacity="0" />
        </radialGradient>
      </defs>
      <path d="M10 1 C13 9 18 17 17.5 28 C17 37 13.5 42 10 42 C6.5 42 3 37 2.5 28 C2 17 7 9 10 1Z" fill={`url(#${id}f)`} />
      <path d="M10 16 C12 22 14 27 13.5 33 C13 38 11.5 40 10 40 C8.5 40 7 38 6.5 33 C6 27 8 22 10 16Z" fill={`url(#${id}c)`} />
    </svg>
  );
};

/** Pewter chamberstick: dish, socket, finger ring. */
export const ChamberstickArt: React.FC<SvgProps> = (p) => {
  const id = safeId(useId());
  return (
    <svg viewBox="0 0 84 34" aria-hidden="true" {...p}>
      <defs>
        <linearGradient id={`${id}p`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8E8576" />
          <stop offset=".45" stopColor="#5D564C" />
          <stop offset="1" stopColor="#2C2823" />
        </linearGradient>
      </defs>
      <ellipse cx="38" cy="25" rx="34" ry="7.5" fill="#1a1612" />
      <ellipse cx="38" cy="22" rx="34" ry="7.5" fill={`url(#${id}p)`} />
      <ellipse cx="38" cy="20.5" rx="27" ry="5" fill="#3A352E" />
      <path d="M72 21 C82 18 84 28 74 28" fill="none" stroke="#6B6357" strokeWidth="3" />
      <rect x="28" y="6" width="20" height="15" rx="2" fill={`url(#${id}p)`} />
      <ellipse cx="38" cy="6.5" rx="11" ry="3" fill="#7C7466" />
      <ellipse cx="38" cy="6.5" rx="8" ry="2" fill="#2A251F" />
    </svg>
  );
};

/** Witch: a rag poppet stuck with pins. */
export const PoppetArt: React.FC<SvgProps> = (p) => (
  <svg viewBox="0 0 64 96" aria-hidden="true" {...p}>
    <g fill="currentColor">
      <circle cx="32" cy="19" r="11" />
      <path d="M21 33 Q32 29 43 33 L47 63 Q32 68 17 63 Z" />
      <path d="M22 35 L7 46 L10 51 L24 43 Z" />
      <path d="M42 35 L57 46 L54 51 L40 43 Z" />
      <path d="M23 62 L19 87 L27 87 L31 65 Z" />
      <path d="M41 62 L45 87 L37 87 L33 65 Z" />
    </g>
    <g stroke="#1A0806" strokeWidth="1.6" strokeLinecap="round" fill="none">
      <path d="M32 36 v26" strokeDasharray="2.5 3" />
      <path d="M26 25 H38" />
      <path d="M28 23 v4 M31 23 v4 M34 23 v4 M37 23 v4" strokeWidth="1" />
    </g>
    <g fill="#1A0806"><circle cx="27.5" cy="17" r="2.3" /><circle cx="36.5" cy="17" r="2.3" /></g>
    <g stroke="#E9DCC2" strokeWidth="1.3" strokeLinecap="round">
      <line x1="5" y1="28" x2="40" y2="50" />
      <line x1="60" y1="40" x2="27" y2="58" />
      <line x1="49" y1="3" x2="34" y2="22" />
    </g>
    <g fill="#E9DCC2"><circle cx="5" cy="28" r="2.6" /><circle cx="60" cy="40" r="2.6" /><circle cx="49" cy="3" r="2.6" /></g>
  </svg>
);

/** Constable: a pierced-tin watch lantern. */
export const LanternArt: React.FC<SvgProps> = (p) => (
  <svg viewBox="0 0 64 96" aria-hidden="true" {...p}>
    <circle cx="32" cy="8" r="5" fill="none" stroke="currentColor" strokeWidth="2.4" />
    <path d="M32 13 L50 34 L14 34 Z" fill="currentColor" />
    <rect x="11" y="33" width="42" height="5" rx="1" fill="currentColor" />
    <path d="M15 38 H49 V80 Q49 84 45 84 H19 Q15 84 15 80 Z" fill="currentColor" />
    <rect x="12" y="84" width="40" height="5" rx="1" fill="currentColor" />
    <g fill="#FFC864">
      <circle cx="22" cy="45" r="1.6" /><circle cx="32" cy="45" r="1.6" /><circle cx="42" cy="45" r="1.6" />
      <circle cx="27" cy="52" r="1.6" /><circle cx="37" cy="52" r="1.6" />
      <circle cx="22" cy="59" r="1.6" /><circle cx="32" cy="59" r="2.2" /><circle cx="42" cy="59" r="1.6" />
      <circle cx="27" cy="66" r="1.6" /><circle cx="37" cy="66" r="1.6" />
      <circle cx="22" cy="73" r="1.6" /><circle cx="32" cy="73" r="1.6" /><circle cx="42" cy="73" r="1.6" />
      <circle cx="32" cy="27" r="1.3" /><circle cx="26" cy="31" r="1.1" /><circle cx="38" cy="31" r="1.1" />
    </g>
  </svg>
);

/** Not a Witch: the village meeting house (bell turret, no cross). */
export const MeetingHouseArt: React.FC<SvgProps & { strokeW?: number }> = ({ strokeW = 2.2, ...p }) => (
  <svg viewBox="0 0 96 76" aria-hidden="true" {...p}>
    <g fill="none" stroke="currentColor" strokeWidth={strokeW} strokeLinejoin="round">
      <path d="M6 34 L48 8 L90 34" />
      <path d="M14 30 V70 H82 V30" />
      <path d="M42 70 V52 Q48 46 54 52 V70" />
      <path d="M43 12 V6 H53 V12 M42 6 L48 1 L54 6" strokeWidth={strokeW * 0.72} />
      <rect x="21" y="40" width="12" height="15" />
      <rect x="63" y="40" width="12" height="15" />
      <path d="M21 47.5 H33 M27 40 V55 M63 47.5 H75 M69 40 V55" strokeWidth={strokeW * 0.45} />
      <path d="M2 70 H94" />
    </g>
  </svg>
);

/** Seated black cat with candle-lit eyes. */
export const CatArt: React.FC<SvgProps> = (p) => (
  <svg viewBox="0 0 64 56" aria-hidden="true" {...p}>
    <path fill="currentColor" d="M20 15 L17 2 L27 10 Q32 8.5 37 10 L47 2 L44 15 Q48 21 44 27 Q53 35 51 54 L13 54 Q11 35 20 27 Q16 21 20 15 Z" />
    <path d="M50 51 Q63 47 59 33 Q57 27 52 29" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" />
    <path fill="#F4B544" d="M24 18 q3 -2.4 6 0 q-3 2.4 -6 0Z M34 18 q3 -2.4 6 0 q-3 2.4 -6 0Z" />
  </svg>
);

/** Wax seal with an impressed flame. */
export const SealArt: React.FC<SvgProps> = (p) => (
  <svg viewBox="0 0 48 48" aria-hidden="true" {...p}>
    <path fill="#7A1E15" d="M24 2.5 C28 2 30 5 33.5 5 C37 5.5 38 9 41 11 C44 13.5 43.5 17 45 20.5 C46.5 24 44.5 27 45 30.5 C45 34.5 41.5 36 40 39.5 C37.5 42.5 34 42 30.5 44.5 C27 46 24 44.5 20.5 45.5 C16.5 46 14.5 42.5 11 41.5 C7.5 39.5 7 36 4.5 33 C2.5 29.5 4.5 26.5 3 23 C2.5 19 5.5 17 6.5 13.5 C8.5 10 12 10 14.5 7 C17.5 4.5 20.5 3 24 2.5Z" />
    <circle cx="24" cy="24" r="15.5" fill="#A9301F" />
    <circle cx="24" cy="24" r="15.5" fill="none" stroke="#6E1910" strokeWidth="1.4" />
    <circle cx="24" cy="24" r="12.5" fill="none" stroke="#C4493A" strokeWidth=".8" strokeDasharray="1.2 1.8" />
    <path d="M24 12.5 C26.5 17 29 20 28.5 25 C28 29.5 26 32 24 32 C22 32 20 29.5 19.5 25 C19 20 21.5 17 24 12.5Z" fill="#6E1910" />
    <path d="M24 20 C25.2 22.5 26 24 25.8 26.6 C25.6 28.6 24.8 29.6 24 29.6 C23.2 29.6 22.4 28.6 22.2 26.6 C22 24 22.8 22.5 24 20Z" fill="#C4493A" />
    <path d="M16 36 H32" stroke="#6E1910" strokeWidth="1.3" />
  </svg>
);

/** Red-headed dressmaker's pin (night selection mark). */
export const PinArt: React.FC<SvgProps> = (p) => (
  <svg viewBox="0 0 26 26" aria-hidden="true" {...p}>
    <path d="M4 22 L19 7" stroke="#E9DCC2" strokeWidth="1.8" strokeLinecap="round" />
    <circle cx="19.5" cy="6.5" r="4.2" fill="#E2573C" />
    <circle cx="18.3" cy="5.3" r="1.2" fill="#F6B3A3" />
  </svg>
);

/** Printer's manicule (pointing hand), used for "accuses". */
export const ManiculeArt: React.FC<SvgProps> = (p) => (
  <svg viewBox="0 0 48 26" aria-hidden="true" {...p}>
    <g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 9 H8 Q12 6 16 7 L22 9 H44 Q47 9 47 11.5 Q47 14 44 14 H27" />
      <path d="M27 14 H31 Q33.5 14 33.5 16.3 Q33.5 18.5 31 18.5 H25" />
      <path d="M25 18.5 H29 Q31 18.5 31 20.6 Q31 22.6 29 22.6 H22" />
      <path d="M22 22.6 Q24.5 22.6 24.5 24 Q24.5 25 22 25 H14 Q9 25 8 21 H2" />
      <path d="M2 7 V23" strokeWidth="2.4" />
      <path d="M16 13 Q19 14 22 13.6" strokeWidth="1.2" />
    </g>
  </svg>
);

export const SunArt: React.FC<SvgProps> = (p) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...p}>
    <circle cx="12" cy="12" r="4.6" fill="currentColor" />
    <g stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <path d="M12 1.8v3M12 19.2v3M1.8 12h3M19.2 12h3M4.8 4.8l2.1 2.1M17.1 17.1l2.1 2.1M4.8 19.2l2.1-2.1M17.1 6.9l2.1-2.1" />
    </g>
  </svg>
);

export const CrescentArt: React.FC<SvgProps> = (p) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...p}>
    <path d="M15.5 2.5 A9.5 9.5 0 1 0 21.5 17 A8 8 0 0 1 15.5 2.5Z" fill="currentColor" />
  </svg>
);

/** Snuffed wick emblem for the end screen running head. */
export const SnuffedArt: React.FC<SvgProps> = (p) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...p}>
    <rect x="9" y="12" width="6" height="10" rx="1" fill="currentColor" />
    <path d="M12 12 V9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    <path d="M12 8 C10 6 14 5 12 2.5" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" opacity=".7" />
  </svg>
);

/** Carved lozenge (diaper) card back with flame medallion and the year. */
export const CardBackArt: React.FC<SvgProps> = (p) => {
  const id = safeId(useId());
  return (
    <svg viewBox="0 0 166 226" preserveAspectRatio="none" aria-hidden="true" {...p}>
      <defs>
        <pattern id={`${id}d`} width="14" height="20" patternUnits="userSpaceOnUse">
          <path d="M7 0 L14 10 L7 20 L0 10 Z" fill="none" stroke="#2C2219" strokeWidth="1" />
          <circle cx="7" cy="10" r="1" fill="#33281D" />
        </pattern>
      </defs>
      <rect x="0" y="0" width="166" height="226" fill={`url(#${id}d)`} />
      <rect x="7" y="7" width="152" height="212" fill="none" stroke="#3F3224" strokeWidth="1" />
      <rect x="11" y="11" width="144" height="204" fill="none" stroke="#2E241A" strokeWidth=".8" />
      <ellipse cx="83" cy="113" rx="30" ry="40" fill="#15100B" stroke="#4A3B2A" strokeWidth="1.2" />
      <ellipse cx="83" cy="113" rx="25" ry="35" fill="none" stroke="#2E241A" strokeWidth=".8" />
      <path d="M83 85 C88 94 93 101 92 111 C91 120 87 125 83 125 C79 125 75 120 74 111 C73 101 78 94 83 85Z" fill="none" stroke="#5A4833" strokeWidth="1.3" />
      <text x="83" y="141" textAnchor="middle" fontFamily="IM Fell English, Georgia, serif" fontSize="11" fill="#5A4833">1692</text>
    </svg>
  );
};
