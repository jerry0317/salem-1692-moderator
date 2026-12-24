import React, { useId, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

export interface SheetProps {
  open: boolean;
  /** Rendered as the sheet's <h2> and used for aria-labelledby. */
  title: React.ReactNode;
  /** Fell italic label above the title. */
  kicker?: React.ReactNode;
  /** Omit to make the sheet non-dismissable (night damage, ghost peek). Escape and a backdrop tap call it. */
  onDismiss?: () => void;
  /** Buttons for the sheet's own footer (never the stage band). */
  actions?: React.ReactNode;
  children?: React.ReactNode;
  /** What gets focus on open. Default 'panel'. */
  initialFocus?: 'panel' | 'first-action';
  /** Accessible name when the title is not plain text. */
  'aria-label'?: string;
  className?: string;
}

/* ---- body-level layer, created lazily: never inside .oc-stage (isolation, transforms) ---- */
function layerRoot(): HTMLElement {
  let el = document.getElementById('oc-layer');
  if (!el) {
    el = document.createElement('div');
    el.id = 'oc-layer';
    document.body.appendChild(el);
  }
  return el;
}

/* ---- the app behind an open sheet is inert (ref-counted so stacked sheets work) ---- */
let inertCount = 0;
function setAppInert(on: boolean) {
  const app = document.getElementById('root');
  inertCount = Math.max(0, inertCount + (on ? 1 : -1));
  if (!app) return;
  const inert = inertCount > 0;
  (app as HTMLElement & { inert: boolean }).inert = inert;
  if (inert) app.setAttribute('aria-hidden', 'true'); else app.removeAttribute('aria-hidden');
}

/* ---- only the topmost sheet answers Escape / Tab ---- */
const stack: symbol[] = [];

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * The one modal mechanism. Portaled into a body-level #oc-layer, the stage behind it is inert,
 * focus moves in on open and back on close, Tab stays inside, Escape and a backdrop tap dismiss
 * when `onDismiss` is given. The page itself never scrolls; the sheet body scrolls if it must.
 */
export const Sheet: React.FC<SheetProps> = ({
  open, title, kicker, onDismiss, actions, children, initialFocus = 'panel', className = '', ...aria
}) => {
  if (!open || typeof document === 'undefined') return null;
  return <SheetPanel title={title} kicker={kicker} onDismiss={onDismiss} actions={actions} initialFocus={initialFocus} className={className} aria-label={aria['aria-label']}>{children}</SheetPanel>;
};

const SheetPanel: React.FC<Omit<SheetProps, 'open'>> = ({ title, kicker, onDismiss, actions, children, initialFocus, className = '', ...aria }) => {
  const id = useId();
  const titleId = `${id}-title`;
  const panel = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  const downOnBackdrop = useRef(false);
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;

  useLayoutEffect(() => {
    const me = Symbol('sheet');
    stack.push(me);
    const before = document.activeElement as HTMLElement | null;
    setAppInert(true);
    const first = initialFocus === 'first-action' ? foot.current?.querySelector<HTMLElement>(FOCUSABLE) : null;
    (first ?? panel.current)?.focus({ preventScroll: true });

    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== me) return;
      if (e.key === 'Escape' && dismissRef.current) { e.preventDefault(); dismissRef.current(); return; }
      if (e.key === 'Tab' && panel.current) {
        const items = (Array.from(panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)) as HTMLElement[]).filter(el => el.offsetParent !== null || el === document.activeElement);
        if (!items.length) { e.preventDefault(); panel.current.focus(); return; }
        const firstEl = items[0], lastEl = items[items.length - 1];
        const active = document.activeElement;
        if (e.shiftKey && (active === firstEl || active === panel.current)) { e.preventDefault(); lastEl.focus(); }
        else if (!e.shiftKey && active === lastEl) { e.preventDefault(); firstEl.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      const i = stack.indexOf(me);
      if (i >= 0) stack.splice(i, 1);
      setAppInert(false);
      if (before && before.isConnected && typeof before.focus === 'function') before.focus({ preventScroll: true });
    };
    // mount/unmount only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return createPortal(
    <div
      className="oc-layer"
      onPointerDown={(e) => { downOnBackdrop.current = e.target === e.currentTarget; }}
      onPointerUp={(e) => {
        const both = downOnBackdrop.current && e.target === e.currentTarget;
        downOnBackdrop.current = false;
        if (both && dismissRef.current) dismissRef.current();
      }}
    >
      <div
        ref={panel}
        className={`oc-sheet ${className}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={aria['aria-label'] ? undefined : titleId}
        aria-label={aria['aria-label']}
        tabIndex={-1}
      >
        <div className="oc-sheet__head">
          {kicker && <p className="oc-sheet__kicker">{kicker}</p>}
          <h2 className="oc-sheet__title" id={titleId}>{title}</h2>
        </div>
        {children != null && children !== false && <div className="oc-sheet__body">{children}</div>}
        {actions && <div className="oc-sheet__foot" ref={foot}>{actions}</div>}
      </div>
    </div>,
    layerRoot(),
  );
};
