import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FlameArt } from './art';

export interface PeekProps {
  /** The secret. Rendered only while held, and aria-hidden until then. */
  secret: React.ReactNode;
  /** What shows at rest (e.g. a <TryalBack/>). Strips use `hint` instead. */
  cover?: React.ReactNode;
  /** 'card' = round pool for card faces. 'strip' = wide pool for a one-line message bar. */
  variant?: 'card' | 'strip';
  /** Resting text for the strip variant. Keep it identical for every role. */
  hint?: React.ReactNode;
  /** Accessible name of the control. */
  label?: string;
  /** Cover again after this long without movement. 0 disables. */
  idleMs?: number;
  /** How far above the thumb the pool sits, px. */
  offset?: number;
  disabled?: boolean;
  onPeekChange?: (peeking: boolean) => void;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Hold-to-reveal. A small light pool follows the thumb 64px above it.
 * Covers on pointerup / pointercancel / lostpointercapture, on window blur,
 * when the page is hidden, and after `idleMs` without movement.
 * Keyboard: hold Space or Enter.
 */
export const Peek: React.FC<PeekProps> = ({
  secret, cover, variant = 'card', hint, label = 'Press and hold to read', idleMs = 4000, offset = 64,
  disabled = false, onPeekChange, className = '', style,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const [peeking, setPeeking] = useState(false);
  const idle = useRef<number | undefined>(undefined);
  const raf = useRef<number | undefined>(undefined);
  const pending = useRef<{ x: number; y: number } | null>(null);
  const peekingRef = useRef(false);

  const setState = useCallback((v: boolean) => {
    if (peekingRef.current === v) return;
    peekingRef.current = v;
    setPeeking(v);
    onPeekChange?.(v);
  }, [onPeekChange]);

  const coverNow = useCallback(() => {
    window.clearTimeout(idle.current);
    setState(false);
  }, [setState]);

  const armIdle = useCallback(() => {
    window.clearTimeout(idle.current);
    if (idleMs > 0) idle.current = window.setTimeout(coverNow, idleMs);
  }, [idleMs, coverNow]);

  const place = useCallback((clientX: number, clientY: number, lift: number) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = Math.min(r.width - 12, Math.max(12, clientX - r.left));
    const y = Math.min(r.height - 12, Math.max(12, clientY - r.top - lift));
    pending.current = { x, y };
    if (raf.current === undefined) {
      raf.current = window.requestAnimationFrame(() => {
        raf.current = undefined;
        const p = pending.current;
        if (p && ref.current) {
          ref.current.style.setProperty('--px', `${p.x}px`);
          ref.current.style.setProperty('--py', `${p.y}px`);
        }
      });
    }
  }, []);

  // Global covers: app backgrounded, window loses focus, page hidden.
  useEffect(() => {
    const onVis = () => { if (document.hidden) coverNow(); };
    window.addEventListener('blur', coverNow);
    window.addEventListener('pagehide', coverNow);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('blur', coverNow);
      window.removeEventListener('pagehide', coverNow);
      document.removeEventListener('visibilitychange', onVis);
      window.clearTimeout(idle.current);
      if (raf.current !== undefined) window.cancelAnimationFrame(raf.current);
    };
  }, [coverNow]);

  useEffect(() => { if (disabled) coverNow(); }, [disabled, coverNow]);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    // Mouse users are not covering the card with a thumb; light right under the cursor.
    place(e.clientX, e.clientY, e.pointerType === 'mouse' ? 0 : offset);
    setState(true);
    armIdle();
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!peekingRef.current) return;
    place(e.clientX, e.clientY, e.pointerType === 'mouse' ? 0 : offset);
    armIdle();
  };
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled || (e.key !== ' ' && e.key !== 'Enter')) return;
    e.preventDefault();
    if (e.repeat) return;
    const r = e.currentTarget.getBoundingClientRect();
    place(r.left + r.width / 2, r.top + r.height * (variant === 'strip' ? 0.5 : 0.42), 0);
    setState(true);
    armIdle();
  };
  const onKeyUp = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === ' ' || e.key === 'Enter') coverNow();
  };

  return (
    <div
      ref={ref}
      className={`oc-peek oc-peek--${variant}${peeking ? ' is-peeking' : ''} ${className}`}
      style={style}
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-label={label}
      aria-pressed={peeking}
      aria-disabled={disabled || undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={coverNow}
      onPointerCancel={coverNow}
      onLostPointerCapture={coverNow}
      onContextMenu={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
      onKeyDown={onKeyDown}
      onKeyUp={onKeyUp}
      onBlur={coverNow}
    >
      {cover && <div className="oc-peek__cover">{cover}</div>}
      {variant === 'strip' && (
        <div className="oc-peek__hint" aria-hidden={peeking}>
          {hint ?? (<><FlameArt width={14} height={22} style={{ opacity: 0.55 }} />Hold here to read</>)}
        </div>
      )}
      <div className="oc-peek__secret" aria-hidden={!peeking} aria-live="off">
        {peeking ? secret : null}
      </div>
      {peeking && <div className="oc-peek__pool" aria-hidden="true" />}
      {peeking && variant === 'card' && <div className="oc-peek__thumb" aria-hidden="true" />}
    </div>
  );
};

/** Role-neutral face for a strip Peek: same tallow text for every role. */
export const PeekStripFace: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="oc-peek__strip-face">{children}</div>
);
