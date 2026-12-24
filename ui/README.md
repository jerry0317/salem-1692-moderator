# ui/ — "By One Candle" design system

Styles: `ui/theme.css` (tokens + component CSS, linked from `index.html`). All classes are prefixed `oc-`.
Import components from `ui` (barrel `ui/index.ts`). Card types accept the `CardType` enum or its string value.

| Component | Props | Notes |
|---|---|---|
| `CandleStage` | `phase: 'lobby'\|'day'\|'night'\|'end'`, `progress?: 0..1`, `snuffed?`, `header?`, `actions?`, `hideCandle?`, `children` | Full-height shell: header, scroll region, sticky bottom action band (safe-area aware). Compact 56px candle sits left of the band; actions take the rest. Light falloff is background-only. Ambient motion pauses when the page is hidden. |
| `Candle` | `progress?`, `snuffed?` | The chamberstick on its own. |
| `RunningHead` | `phase`, `title`, `roomCode?`, `codePrefix?='Room'`, `right?` | Phase name in Fell italic + sun/crescent/snuffed emblem; code in sans lining figures. |
| `Peek` | `secret`, `cover?`, `variant?: 'card'\|'strip'`, `hint?`, `label?`, `idleMs?=4000`, `offset?=64`, `disabled?`, `onPeekChange?` | Hold to reveal. Pool 64px above the thumb. Covers on pointerup/cancel/lostpointercapture, blur, pagehide, visibilitychange, idle. Keyboard: hold Space/Enter. Secret is only rendered while held. Give it a size via `style`/`className` (card: `width` + `aspect-ratio: 166/226`). |
| `PeekStripFace` | `children` | Role-neutral face for the strip. Same text colour for every role: never tint the witch message. |
| `TryalCard` | `type`, `revealed`, `size?: 'lg'\|'sm'\|'xs'`, `sealed?`, `noFlip?` | Public card. Flips when `revealed` turns true. |
| `TryalFace` / `TryalBack` | `type` / none | Raw faces, e.g. for `Peek`. `tryalName(type)` gives the display name. |
| `RolePip` | `role: CardType\|'HIDDEN'`, `size?=22 (min 20)`, `label?` | Silhouette + mark: gabled/ring, arched/staff, swallowtail/X, lozenge = hidden. Has aria-label. |
| `RolePips` | `roles[]`, `size?`, `separateAfter?`, `label?` | Row of pips with optional revealed/hidden divider. |
| `PipLegend` | none | One-line legend. |
| `BlackCatToken` | `size?=58`, `label?` | Round turned-wood token. |
| `WaxSeal` | `size?=40`, `stamp?`, `delay?` (ms), `label?` | Means "on the record". `stamp` plays the 550ms stamp. |
| `Button` | `variant?: 'primary'\|'quiet'\|'night-outline'\|'danger'`, `icon?`, `small?`, + button attrs | **Rule:** `primary` (filled flame) only for public or host actions. Any player-facing action during a secret/night phase uses `night-outline`. On `phase='end'` primary loses its fill automatically. |
| `RoomCode` | `code`, `size?: 'lg'\|'sm'` | Wood-type sorts, Alegreya lining figures. |
| `AccusationSlip` | `accuser`, `accused`, `note?`, `sealed?`, `children?` | Torn court paper with a manicule for "accuses". Put card pickers / Withdraw inside `children`. |
| `NameRoll` | `rows: NameRollRow[]`, `columns?: 1\|2\|'auto'`, `onSelect?`, `selectedId?`, `showMark?` | Ruled rows. `NameRollRow = {id, name, status?, tone?: 'accused'\|'accusing'\|'offline'\|'plain', dead?, you?, pips?, trailing?, disabled?}`. Dead rows get a dagger + status word (no strike-through). With `onSelect` rows are `<button aria-pressed>`; selection is an outline + pin, never a fill. Don't put buttons in `trailing` when `onSelect` is set. `'auto'` = 2 columns above 8 rows. |
| `RecordFact` | `children`, `label?='From the record'` | Something to read at night. |
| `Ledger` | `rows: {label, value}[]` | Leader-dot stats for the end screen. |
| `Art.*` | SVG props | Poppet, Lantern, MeetingHouse, Cat, Seal, Pin, Manicule, Sun, Crescent, Snuffed, Flame, Chamberstick, CardBack. |

Text helpers: `oc-h1`, `oc-h2`, `oc-lede`, `oc-label` (Fell italic label), `oc-small`, `oc-fell`, `oc-sans`.

Dev gallery: `ui/Gallery.tsx` (default export). Mount when the URL has `?gallery`.

Motion: transform/opacity only; `prefers-reduced-motion` removes all of it. Sample data must never use real 1692 victims' names.
