import { useEffect } from 'react';

/**
 * iOS Safari keyboard handling. The keyboard does not resize the layout viewport or dvh; it
 * shrinks and pans the visual viewport, so a full-height stage would leave the focused field and
 * its submit button under the keyboard, and Safari would pan the whole page to reach them (the
 * slide and bounce players saw on the join screen). This sets on <html>:
 *  - `data-kb="open" | "closed"`: open while a field has a keyboard over it
 *  - `--oc-vvh` / `--oc-vvtop`: the visual viewport's height and top offset in px
 * While open, the stage is pinned to exactly the visible area above the keyboard (theme.css), and
 * the focused field (with its form's submit button when both fit) is scrolled into view inside
 * the stage's own scroller, so Safari has nothing left to pan. After a field loses focus the
 * locked page is put back at scroll 0 (iOS can leave it panned).
 * Safe to call from several components: the listeners are installed once.
 */
let users = 0;
let teardown: (() => void) | null = null;

/** Space kept between the revealed field (or submit) and the scroller's edges. */
const REVEAL_PAD = 12;

function install(): () => void {
  const vv = window.visualViewport;
  const root = document.documentElement;
  const editing = () => {
    const a = document.activeElement as HTMLElement | null;
    if (!a) return false;
    const tag = a.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || a.isContentEditable;
  };

  /**
   * Scroll the focused field into view inside its stage scroller. When the field (from its label)
   * down to the form's submit button fits, show all of it; otherwise show the field at the top.
   */
  const reveal = () => {
    if (root.dataset.kb !== 'open' || !editing()) return;
    const field = document.activeElement as HTMLElement;
    const scroller = field.closest('.oc-stage__scroll') as HTMLElement | null;
    if (!scroller) return;
    const box = scroller.getBoundingClientRect();
    const fr = (field.closest('label') ?? field).getBoundingClientRect();
    const submit = field.closest('form')?.querySelector<HTMLElement>('[type="submit"]');
    const sr = submit?.getBoundingClientRect();
    const top = fr.top;
    const bottom = sr && sr.bottom > fr.bottom && sr.bottom - top + 2 * REVEAL_PAD <= box.height ? sr.bottom : fr.bottom;
    let delta = 0;
    if (bottom + REVEAL_PAD > box.bottom) delta = bottom + REVEAL_PAD - box.bottom;
    if (top - delta - REVEAL_PAD < box.top) delta = top - REVEAL_PAD - box.top;
    if (Math.abs(delta) >= 1) scroller.scrollTop += delta;
  };

  let lastH = 0;
  let revealRaf = 0;
  const scheduleReveal = () => {
    cancelAnimationFrame(revealRaf);
    revealRaf = requestAnimationFrame(reveal);
  };
  const apply = (e?: Event) => {
    if (!vv) return;
    // Not minus offsetTop: that is Safari's own pan toward the field, and subtracting it undercounts the keyboard.
    // Pinch-zoom also shrinks the visual viewport: only count it as a keyboard at scale 1 with a field focused.
    const kb = Math.abs(vv.scale - 1) < 0.01 && editing() ? Math.max(0, window.innerHeight - vv.height) : 0;
    const wasOpen = root.dataset.kb === 'open';
    const open = kb > 120;
    root.style.setProperty('--oc-vvh', `${Math.round(vv.height)}px`);
    root.style.setProperty('--oc-vvtop', `${Math.round(vv.offsetTop)}px`);
    root.dataset.kb = open ? 'open' : 'closed';
    // Reveal when the keyboard opens, when another field takes focus, or when the keyboard's height
    // changes (e.g. the suggestion bar appears); never on a plain pan, which is the player's own.
    const resized = Math.abs(vv.height - lastH) > 24;
    lastH = vv.height;
    if (open && (!wasOpen || e?.type === 'focusin' || (e?.type === 'resize' && resized))) scheduleReveal();
  };
  let raf = 0;
  const settle = () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      apply();
      if (window.scrollY !== 0 || window.scrollX !== 0) window.scrollTo(0, 0);
    });
  };
  apply();
  vv?.addEventListener('resize', apply);
  vv?.addEventListener('scroll', apply);
  window.addEventListener('focusin', apply);
  window.addEventListener('focusout', settle);
  return () => {
    cancelAnimationFrame(raf);
    cancelAnimationFrame(revealRaf);
    vv?.removeEventListener('resize', apply);
    vv?.removeEventListener('scroll', apply);
    window.removeEventListener('focusin', apply);
    window.removeEventListener('focusout', settle);
    delete root.dataset.kb;
    root.style.removeProperty('--oc-vvh');
    root.style.removeProperty('--oc-vvtop');
  };
}

export function useViewportVars(): void {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (users++ === 0) teardown = install();
    return () => {
      if (--users === 0 && teardown) { teardown(); teardown = null; }
    };
  }, []);
}
