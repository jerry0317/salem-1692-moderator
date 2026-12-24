import React, { useEffect, useState } from 'react';
import { Candle } from './Candle';
import type { Phase } from './types';

export interface CandleStageProps {
  phase: Phase;
  /** Game progress 0..1; the candle burns down as it rises. */
  progress?: number;
  /** Force the snuffed candle. Defaults to phase === 'end'. */
  snuffed?: boolean;
  /** Pinned at the top, usually a <RunningHead>. */
  header?: React.ReactNode;
  /** Sticky bottom action band content (buttons). Sits beside the candle at full remaining width. */
  actions?: React.ReactNode;
  /** Hide the candle (e.g. a full-screen sheet). */
  hideCandle?: boolean;
  /** Scrollable content. */
  children?: React.ReactNode;
  className?: string;
}

/**
 * Full-height layout shell. Header / scroll region / sticky action band.
 * The light falloff only touches background layers; text colours never dim.
 */
export const CandleStage: React.FC<CandleStageProps> = ({
  phase, progress = 0, snuffed, header, actions, hideCandle = false, children, className = '',
}) => {
  const [hidden, setHidden] = useState(() => typeof document !== 'undefined' && document.hidden);
  useEffect(() => {
    const on = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);

  const isOut = snuffed ?? phase === 'end';
  return (
    <div className={`oc-stage ${className}`} data-phase={phase} data-hidden={hidden ? 'true' : 'false'}>
      <div className="oc-stage__light" aria-hidden="true" />
      <div className="oc-stage__vignette" aria-hidden="true" />
      {header && <header className="oc-stage__head">{header}</header>}
      <main className="oc-stage__scroll">{children}</main>
      {(actions || !hideCandle) && (
        <div className="oc-stage__band">
          {!hideCandle && <Candle progress={progress} snuffed={isOut} />}
          <div className="oc-stage__actions">{actions}</div>
        </div>
      )}
    </div>
  );
};
