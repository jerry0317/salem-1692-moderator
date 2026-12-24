import React from 'react';
import { ChamberstickArt, FlameArt } from './art';

export interface CandleProps {
  /** 0 = fresh taper (lobby), 1 = a stub (last night). */
  progress?: number;
  /** Snuffed with a rising wisp of smoke (game over). */
  snuffed?: boolean;
  className?: string;
}

// Taper height in px at full scale; the band draws it at --oc-candle-k (ui/theme.css), wholly inside the band.
const TALL = 52;
const STUB = 8;

/** Compact pewter chamberstick, 56px wide. Purely decorative. */
export const Candle: React.FC<CandleProps> = ({ progress = 0, snuffed = false, className = '' }) => {
  const p = Math.min(1, Math.max(0, Number.isFinite(progress) ? progress : 0));
  const h = Math.round(TALL - p * (TALL - STUB));
  return (
    <div
      className={`oc-candle${snuffed ? ' oc-candle--snuffed' : ''} ${className}`}
      style={{ ['--h' as string]: `${h}px` } as React.CSSProperties}
      aria-hidden="true"
    >
      {!snuffed && <div className="oc-candle__halo" />}
      <div className="oc-candle__taper" />
      <div className="oc-candle__wick" />
      {snuffed ? (
        <>
          <div className="oc-candle__ember" />
          <svg className="oc-candle__smoke" viewBox="0 0 28 40" aria-hidden="true">
            <path d="M14 40 C10 33 18 28 14 21 C10 14 18 9 15 0" strokeWidth="2.2" />
            <path d="M14 40 C18 34 9 28 12 20 C15 13 8 8 11 2" strokeWidth="1.3" />
          </svg>
        </>
      ) : (
        <FlameArt className="oc-candle__flame" />
      )}
      <ChamberstickArt className="oc-candle__stick" />
    </div>
  );
};
