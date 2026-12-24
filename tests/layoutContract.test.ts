/**
 * Layout contract (see ui/README.md, "Layout contract"). Reads source files as text.
 *
 * Inside the stage's scroll region nothing may be sticky or fixed, nothing may portal or look up
 * DOM nodes, and nothing may block the host with native dialogs. Only ui/CandleStage.tsx and
 * ui/Sheet.tsx may portal.
 *
 * MIGRATION: screens that still use the old mechanisms are listed in LEGACY below. Screen owners:
 * when you move a screen to <StageActions> / <Sheet>, delete its entry (the test fails while a
 * listed pattern is gone, so the list can only shrink).
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const read = (f: string) => fs.readFileSync(path.join(ROOT, f), 'utf8');
/** Source without comments, so prose that names a banned thing ("never sticky") does not count. */
const code = (f: string) => read(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

const BANNED: Record<string, RegExp> = {
  sticky: /\bsticky\b/,
  fixed: /position:\s*['"]?fixed|\bfixed inset-0\b|\bfixed\b(?=[^`'"]*\binset)/,
  createPortal: /\bcreatePortal\s*\(/,
  querySelector: /\bquerySelector(All)?\s*\(/,
  viewportUnits: /\b100vh\b|\bdvh\b/,
  confirm: /\bwindow\.confirm\s*\(/,
  alert: /(^|[^.\w])alert\s*\(/m,
  ':has()': /:has\(/,
  'webkit-overflow-scrolling': /-webkit-overflow-scrolling/,
};

/** Known violations still waiting for their screen owner's migration. Shrink-only. */
const LEGACY: Record<string, string[]> = {};

const CONTRACT_FILES = [
  'App.tsx',
  'screens/common.tsx', 'screens/Lobby.tsx', 'screens/Conspiracy.tsx', 'screens/Day.tsx',
  'screens/Night.tsx', 'screens/GameOver.tsx', 'screens/Hand.tsx',
];

describe('layout contract', () => {
  for (const file of CONTRACT_FILES) {
    if (!fs.existsSync(path.join(ROOT, file))) continue;
    it(`${file} keeps the scroll-region contract`, () => {
      const src = code(file);
      const allowed = new Set(LEGACY[file] ?? []);
      const found = Object.entries(BANNED).filter(([, re]) => re.test(src)).map(([k]) => k);
      const violations = found.filter(k => !allowed.has(k));
      expect(violations, `${file} uses ${violations.join(', ')}: use <StageActions> for the band and <Sheet> for overlays (ui/README.md)`).toEqual([]);
      const stale = [...allowed].filter(k => !found.includes(k));
      expect(stale, `${file} no longer uses ${stale.join(', ')}: delete it from LEGACY in tests/layoutContract.test.ts`).toEqual([]);
    });
  }

  it('only CandleStage and Sheet portal inside ui/', () => {
    const dir = path.join(ROOT, 'ui');
    const portaling = fs.readdirSync(dir).filter(f => /\.tsx?$/.test(f) && BANNED.createPortal.test(code(`ui/${f}`)));
    expect(portaling.sort()).toEqual(['CandleStage.tsx', 'Sheet.tsx']);
  });

  it('the stage CSS has no -webkit-overflow-scrolling and no 100vh', () => {
    const css = code('ui/theme.css');
    expect(css).not.toMatch(/-webkit-overflow-scrolling\s*:/);
    expect(css).not.toMatch(/height:\s*100vh/);
  });

  it('no input, select or textarea is styled under 16px (iOS zooms the page on focus)', () => {
    const sources = [read('ui/theme.css'), ...CONTRACT_FILES.filter(f => fs.existsSync(path.join(ROOT, f))).map(read)].join('\n');
    // Every CSS rule whose selector mentions an input-ish element or class.
    const rules = sources.matchAll(/([^{}]*(?:\binput\b|\bselect\b|\btextarea\b|input\]|-input|codeinput|oc-lb-line)[^{}]*)\{([^{}]*)\}/g);
    const small: string[] = [];
    for (const [, sel, body] of rules) {
      for (const m of body.matchAll(/font-size:\s*([\d.]+)px/g)) if (parseFloat(m[1]) < 16) small.push(`${sel.trim()} -> ${m[1]}px`);
      const font = body.match(/(?:^|;)\s*font:\s*[^;]*?([\d.]+)px/);
      if (font && parseFloat(font[1]) < 16) small.push(`${sel.trim()} -> font ${font[1]}px`);
    }
    expect(small).toEqual([]);
  });
});
