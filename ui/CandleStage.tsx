import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Candle } from './Candle';
import { useViewportVars } from './viewport';
import type { Phase } from './types';

/** The three band zones, rendered top to bottom in this fixed order. */
export type StageZone = 'status' | 'host' | 'screen';

export interface CandleStageProps {
  phase: Phase;
  /** Game progress 0..1; the candle burns down as it rises. */
  progress?: number;
  /** Force the snuffed candle. Defaults to phase === 'end'. */
  snuffed?: boolean;
  /** Town wins: dawn replaces the candle and cool light comes in from the top edge. */
  dawn?: boolean;
  /** Pinned at the top, usually a <RunningHead>. */
  header?: React.ReactNode;
  /**
   * Line shown in the band's status zone when no screen has claimed the `status` or `screen`
   * zone, so a waiting player's band is never just an empty candle. Must be identical for every
   * role in a secret step (derive it from the public phase only).
   */
  fallbackStatus?: React.ReactNode;
  /** Pre-room screens: no candle; the band collapses entirely when nothing is in it. */
  hideCandle?: boolean;
  /** Engine phase id for tests and the e2e harness (data-game-phase), e.g. "NIGHT_WITCH_VOTE". Changing it resets the scroll position. */
  gamePhase?: string;
  /** Public room code for tests and the e2e harness (data-room). */
  room?: string;
  /** Scrollable content. */
  children?: React.ReactNode;
  className?: string;
}

interface StageCtx {
  el: Record<StageZone, HTMLElement | null>;
  claim: (zone: StageZone) => () => void;
}
const StageContext = createContext<StageCtx | null>(null);

const NO_CLAIMS: Record<StageZone, number> = { status: 0, host: 0, screen: 0 };
const isDev = (() => { try { return !!(import.meta as any).env?.DEV; } catch { return false; } })();

/**
 * Full-height layout shell: head / the only scroll region / the band.
 * The band is a grid row outside the scroller. Screens contribute to it with <StageActions>.
 * The light falloff only touches background layers; text colours never dim.
 */
export const CandleStage: React.FC<CandleStageProps> = ({
  phase, progress = 0, snuffed, dawn = false, header, fallbackStatus, hideCandle = false,
  gamePhase, room, children, className = '',
}) => {
  useViewportVars();

  const [hidden, setHidden] = useState(() => typeof document !== 'undefined' && document.hidden);
  useEffect(() => {
    const on = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);

  // Zone containers, captured by callback refs (state, so portals re-render once they exist).
  const [status, setStatus] = useState<HTMLDivElement | null>(null);
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const [screen, setScreen] = useState<HTMLDivElement | null>(null);
  const [claims, setClaims] = useState<Record<StageZone, number>>(NO_CLAIMS);
  const claim = useCallback((zone: StageZone) => {
    setClaims(c => ({ ...c, [zone]: c[zone] + 1 }));
    return () => setClaims(c => ({ ...c, [zone]: c[zone] - 1 }));
  }, []);
  const ctx = useMemo<StageCtx>(() => ({ el: { status, host, screen }, claim }), [status, host, screen, claim]);

  useEffect(() => {
    if (!isDev) return;
    (Object.keys(claims) as StageZone[]).forEach(z => {
      if (claims[z] > 1) console.error(`[CandleStage] ${claims[z]} <StageActions zone="${z}"> are mounted at once. Mount at most one per zone.`);
    });
  }, [claims]);

  // A new phase opens at the top, never mid-page where the last one was scrolled to.
  const scrollRef = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [gamePhase]);

  const hasHost = claims.host > 0;
  const hasScreen = claims.screen > 0;
  const showFallback = !!fallbackStatus && claims.status === 0 && !hasScreen;
  const empty = !hasHost && !hasScreen && claims.status === 0 && !showFallback;
  const band = hideCandle && empty ? 'none' : empty ? 'candle' : 'actions';
  const isOut = snuffed ?? phase === 'end';

  return (
    <StageContext.Provider value={ctx}>
      <div
        className={`oc-stage ${className}`}
        data-phase={phase}
        data-game-phase={gamePhase}
        data-room={room || undefined}
        data-candle={hideCandle ? 'off' : 'on'}
        data-dawn={dawn ? 'true' : undefined}
        data-band={band}
        data-hidden={hidden ? 'true' : 'false'}
      >
        <div className="oc-stage__light" aria-hidden="true" />
        <div className="oc-stage__vignette" aria-hidden="true" />
        {header && <header className="oc-stage__head">{header}</header>}
        <main className="oc-stage__scroll" ref={scrollRef}>
          <div className="oc-stage__inner">{children}</div>
        </main>
        {/* oc-stage__band / oc-stage__actions: class aliases the layout probes and harnesses select on. */}
        <div className="oc-band oc-stage__band" data-host={hasHost} data-screen={hasScreen}>
          {!hideCandle && (
            <div className="oc-band__candle">
              {dawn ? <DawnGlyph /> : <Candle progress={progress} snuffed={isOut} />}
            </div>
          )}
          <div className="oc-band__stack oc-stage__actions">
            {showFallback && (
              <div className="oc-band__zone oc-band__zone--fallback">
                <p className="oc-band__status" role="status">{fallbackStatus}</p>
              </div>
            )}
            <div className="oc-band__zone oc-band__zone--status" ref={setStatus} />
            <div className="oc-band__zone oc-band__zone--host" ref={setHost} />
            <div className="oc-band__zone oc-band__zone--screen" ref={setScreen} />
          </div>
        </div>
      </div>
    </StageContext.Provider>
  );
};

/** Low sun on a horizon, in the candle's place when the town wins. */
const DawnGlyph: React.FC = () => (
  <svg className="oc-band__dawn" viewBox="0 0 56 44" aria-hidden="true">
    <g stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" opacity=".75">
      <path d="M28 10 V3 M14 17 L9 12 M42 17 L47 12 M19 12 L16 6 M37 12 L40 6" />
    </g>
    <path d="M12 38 A16 16 0 0 1 44 38 Z" fill="currentColor" opacity=".85" />
    <path d="M2 39 H54" stroke="currentColor" strokeWidth="1.6" opacity=".6" />
  </svg>
);

export interface StageActionsProps {
  /**
   * status: one short waiting line (use <StageStatus>). host: the host's phase controls.
   * screen: the player's own action for this step (bottom row, under the thumb).
   */
  zone?: StageZone;
  children: React.ReactNode;
}

/**
 * Put buttons (or one status line) into the stage band. Usable anywhere under a CandleStage.
 * Outside a stage (the gallery, tests) it renders inline.
 * Mount at most one per zone at a time. In a secret step every phone must mount the same
 * `screen` contribution with the same label pattern and size.
 */
export const StageActions: React.FC<StageActionsProps> = ({ zone = 'screen', children }) => {
  const ctx = useContext(StageContext);
  const claim = ctx?.claim;
  useLayoutEffect(() => (claim ? claim(zone) : undefined), [claim, zone]); // mount/unmount only: no render loop
  if (!ctx) return <div className="oc-inline-actions">{children}</div>;
  const el = ctx.el[zone];
  return el ? createPortal(children, el) : null;
};

/** One waiting line in the band ("Waiting for the host to record the night."). */
export const StageStatus: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <StageActions zone="status"><p className="oc-band__status" role="status">{children}</p></StageActions>
);

/** Two (or three) band buttons side by side, e.g. [Keep silent][Confess card]. */
export const BandRow: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="oc-band__row">{children}</div>
);

/** True when rendered under a CandleStage (for components that render differently in the gallery). */
export function useInStage(): boolean {
  return useContext(StageContext) !== null;
}
