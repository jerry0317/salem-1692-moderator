# ui/ — "By One Candle" design system

Styles: `ui/theme.css` (tokens + component CSS, linked from `index.html`). All classes are prefixed `oc-`.
Import components from `ui` (barrel `ui/index.ts`). Card types accept the `CardType` enum or its string value.

| Component | Props | Notes |
|---|---|---|
| `CandleStage` | `phase: 'lobby'\|'day'\|'night'\|'end'`, `progress?: 0..1`, `snuffed?`, `dawn?`, `header?`, `fallbackStatus?`, `hideCandle?`, `gamePhase?`, `room?`, `children` | The only layout shell: head / the only scroller / the band (see "Layout contract" below). Light falloff is background-only. Ambient motion pauses when the page is hidden. `gamePhase` sets `data-game-phase` (tests, harness) and resets the scroll to the top when it changes. |
| `StageActions` | `zone?: 'status'\|'host'\|'screen'` (default `screen`), `children` | Puts buttons into the stage band from anywhere under a `CandleStage`. Outside a stage (gallery) it renders inline. |
| `StageStatus` | `children` | One waiting line in the band's status zone. Hidden whenever a `screen` action is mounted. |
| `BandRow` | `children` | Two or three band buttons side by side, e.g. `[Keep silent][Confess card]`. |
| `Sheet` | `open`, `title`, `kicker?`, `onDismiss?`, `actions?`, `initialFocus?: 'panel'\|'first-action'`, `children` | The one modal. Portaled to a body-level `#oc-layer`; `#root` is inert while open; focus moves in and back; Tab stays inside; Escape and a backdrop tap call `onDismiss` (omit it for non-dismissable sheets). Footer `actions` never go in the stage band. |
| `SeatChip` | `name`, `dead?`, `host?`, `onClick?` | 44px name chip for the running head. The name may ellipsize; the title never does. App wires it to the Seat sheet (`SeatMenu` in `screens/common.tsx`). |
| `Candle` | `progress?`, `snuffed?` | The chamberstick on its own. |
| `RunningHead` | `phase`, `title`, `seat?`, `dawn?` | Grid: emblem, title (Fell italic, wraps, never ellipsizes), seat chip. Keep titles short and in-world (`headTitle()` in `screens/common.tsx`). Never put role- or secret-derived state in the head. |
| `Peek` | `secret`, `cover?`, `variant?: 'card'\|'strip'`, `hint?`, `label?`, `idleMs?=4000`, `offset?=64`, `disabled?`, `onPeekChange?` | Hold to reveal. Pool 64px above the thumb. Touch is arm-then-hold: a swipe that starts on a card scrolls the page and never reveals; a finger held still for 140ms lights the pool. Held faces are luminance-neutral (same dark ground for every role). Covers on pointerup/cancel/lostpointercapture, blur, pagehide, visibilitychange, idle. Keyboard: hold Space/Enter. Secret is only rendered while held. Give it a size via `style`/`className` (card: `width` + `aspect-ratio: 166/226`). |
| `PeekStripFace` | `children` | Role-neutral face for the strip. Same text colour for every role: never tint the witch message. |
| `TryalCard` | `type`, `revealed`, `size?: 'lg'\|'sm'\|'xs'`, `sealed?`, `noFlip?` | Public card. Flips when `revealed` turns true. |
| `TryalFace` / `TryalBack` | `type` / none | Raw faces, e.g. for `Peek`. `tryalName(type)` gives the display name. |
| `RolePip` | `role: CardType\|'HIDDEN'`, `size?=22 (min 20)`, `label?` | Silhouette + mark: gabled/ring, arched/staff, swallowtail/X, lozenge = hidden. Has aria-label. |
| `RolePips` | `roles[]`, `size?`, `separateAfter?`, `label?` | Row of pips with optional revealed/hidden divider. |
| `PipLegend` | none | One-line legend. |
| `BlackCatToken` | `size?=58`, `label?` | Round turned-wood token. Under 40px it gets a tallow rim and a lighter face so it reads in rolls. |
| `WaxSeal` | `size?=40`, `stamp?`, `delay?` (ms), `label?` | Means "on the record". `stamp` plays the 550ms stamp. |
| `Button` | `variant?: 'primary'\|'quiet'\|'night-outline'\|'danger'`, `icon?`, `small?`, + button attrs | **Rule:** `primary` (filled flame) only for public or host actions. Any player-facing action during a secret/night phase uses `night-outline`. (Exception: Conspiracy's Take card is `primary`. Every phone mounts the same button, so it is no tell.) On `phase='end'` primary loses its fill automatically; at night a primary in the band's host zone is drawn as an outline. Disabled buttons are opaque outlines with dim text (same size as enabled; nothing shows through). |
| `RoomCode` | `code`, `size?: 'lg'\|'sm'` | Wood-type sorts, Alegreya lining figures. |
| `AccusationSlip` | `accuser`, `accused`, `note?`, `sealed?`, `children?` | Torn court paper with a manicule for "accuses". Put card pickers / Withdraw inside `children`. |
| `NameRoll` | `rows: NameRollRow[]`, `columns?: 1\|2\|'auto'`, `onSelect?`, `selectedId?`, `showMark?` | Ruled rows. `NameRollRow = {id, name, status?, tone?: 'accused'\|'accusing'\|'offline'\|'plain', dead?, you?, pips?, trailing?, disabled?}`. Dead rows get a dagger + status word (no strike-through). With `onSelect` rows are `<button aria-pressed>`; selection is an outline + pin, never a fill. Don't put buttons in `trailing` when `onSelect` is set. `'auto'` = 2 columns above 8 rows. |
| `RecordFact` | `children`, `label?='From the record'` | Something to read at night. |
| `Ledger` | `rows: {label, value}[]` | Leader-dot stats for the end screen. |
| `Art.*` | SVG props | Poppet, Lantern, MeetingHouse, Cat, Seal, Pin, Manicule, Sun, Crescent, Snuffed, Flame, Chamberstick, CardBack. |

Text helpers: `oc-h1`, `oc-h2`, `oc-lede`, `oc-label` (Fell italic label), `oc-small`, `oc-fell`, `oc-sans`.

Dev gallery: `ui/Gallery.tsx` (default export). Mount when the URL has `?gallery`.

Motion: transform/opacity only; `prefers-reduced-motion` removes all of it. Sample data must never use real 1692 victims' names.

## Layout contract (mobile, iOS Safari first)

```
.oc-stage            grid: head / scroll / band, height 100dvh (fallback 100%), document never scrolls
├─ .oc-stage__head   RunningHead: [emblem] [title, wraps] [SeatChip]
├─ .oc-stage__scroll the ONLY scroller
│   └─ .oc-stage__inner  max-width 480px, the only width wrapper (screens add no outer side padding)
└─ .oc-band          a real grid row: never scrolls, bounces or overlaps; solid background
    ├─ candle        56px column, stands wholly inside the band (nothing scrolls under the flame)
    └─ zones         status → host → screen (fixed order; the player's own action is the bottom row)
```

Rules for every screen:
1. **Bottom actions go through `<StageActions>`.** `zone="screen"` for the player's own action this step (Seal, Guard, Confess / Keep silent, Take card, Accuse X), `zone="host"` for host phase controls (App mounts `HostControls` there), `<StageStatus>` for a waiting line. Mount at most one per zone (dev builds log an error otherwise). Use `<BandRow>` for a side-by-side pair.
2. **Nothing inside the scroll region is `position: sticky` or `fixed`**, and screens never `createPortal`, `querySelector`, use `100vh`/`dvh`, `window.confirm` or `alert`. `tests/layoutContract.test.ts` enforces this.
3. **Every overlay is a `<Sheet>`.** Never a hand-made fixed div.
4. **Secrecy:** in a secret step every phone mounts the same `screen` contribution with the same label pattern and size (disabled and enabled are the same height), and the same status (or none). Only the host zone may differ, and only by being the host. `fallbackStatus` comes from the public phase only.
5. Inputs are at least 16px (iOS zooms on focus otherwise). While the keyboard is up (`:root[data-kb="open"]`, set by `useViewportVars`), the stage is pinned to the visible area above the keyboard (`--oc-vvh`, `--oc-vvtop`), the head and band hide, and the focused field (with its form's submit button when both fit) is scrolled into view inside the scroller. So a form must own its submit button, and a screen may drop decoration under `:root[data-kb="open"]` to fit.
6. Safe areas: head top, band bottom, sheet top/bottom and left/right gutters (`--oc-gutter-l/-r`) are handled by the shell.

```tsx
// a night step, on every phone
<StageActions zone="screen">
  <Button variant="night-outline" icon={<WaxSeal size={26} />} disabled={!pick} onClick={seal}>
    {pick ? `Seal my choice: ${pick.name}` : 'Pick a name to seal'}
  </Button>
</StageActions>

// a confirm
<Sheet open={open} title="Start the conspiracy?" onDismiss={close}
  actions={<><Button variant="primary" onClick={go}>Start the conspiracy</Button><Button onClick={close}>Cancel</Button></>}>
  <p>Everyone takes a card from the player on their left.</p>
</Sheet>
```

### Tests and harness hooks

Find the phase with `.oc-stage[data-game-phase]` and the room code with `.oc-stage[data-room]`, never by matching head text: head titles are in-world ("The second night"). `tests/layoutContract.test.ts` keeps every screen on the layout contract above.
