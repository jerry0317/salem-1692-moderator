import React from 'react';
import { ChamberstickArt, FlameArt } from './art';

export interface CandleProps {
  /** 0 = fresh taper (lobby), 1 = a stub (last night). */
  progress?: number;
  /** Snuffed with a rising wisp of smoke (game over). */
  snuffed?: boolean;
  className?: string;
}

const TALL = 72;
const STUB = 12;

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
          <svg className="oc-candle__smoke" viewBox="0 0 40 90">
            <path d="M20 88 C16 72 26 64 20 50 C14 36 26 26 22 12 C20 6 24 3 26 0" strokeWidth="2.4" />
            <path d="M20 88 C24 74 14 66 18 52 C22 40 12 30 16 16" strokeWidth="1.4" />
          </svg>
        </>
      ) : (
        <FlameArt className="oc-candle__flame" />
      )}
      <ChamberstickArt className="oc-candle__stick" />
    </div>
  );
};
