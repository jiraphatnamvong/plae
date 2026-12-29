---
name: Plae
description: Daylight matte Bilingual Spotting Console for natural Thai ↔ English translation with explicit register control.
colors:
  accent: "#0f766e"
  accent-hover: "#0d5f59"
  accent-tint: "#e6f4f2"
  accent-tint-border: "#99d5cf"
  accent-disabled-bg: "#cfd9dc"
  accent-disabled-ink: "#47585e"
  warning: "#b45309"
  warning-bg: "#fffbeb"
  warning-border: "#f3d28f"
  danger: "#b91c1c"
  danger-bg: "#fef2f2"
  danger-border: "#f5c2c2"
  bg-frame: "#f4f6f8"
  bg-surface: "#ffffff"
  bg-rail: "#edf1f4"
  ink-primary: "#111827"
  ink-secondary: "#52606d"
  ink-muted: "#5c6b7a"
  hairline: "#d7dfe6"
typography:
  prose:
    fontFamily: "Anuphan, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1.78
    letterSpacing: "normal"
  title:
    fontFamily: "Anuphan, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 600
    lineHeight: 1.5
    letterSpacing: "-0.025em"
  body:
    fontFamily: "Anuphan, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.625
    letterSpacing: "normal"
  label:
    fontFamily: "Anuphan, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.33
    letterSpacing: "normal"
  track-header:
    fontFamily: "Anuphan, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: 1.33
    letterSpacing: "0.06em"
  micro:
    fontFamily: "Anuphan, system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 400
    lineHeight: 1.25
    letterSpacing: "normal"
  mono:
    fontFamily: "JetBrains Mono, ui-monospace, monospace"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.33
    letterSpacing: "normal"
    fontFeature: "tnum"
rounded:
  none: "0px"
  sm: "3px"
  md: "4px"
spacing:
  2xs: "2px"
  xs: "4px"
  sm: "6px"
  md: "8px"
  lg: "12px"
  xl: "16px"
  2xl: "20px"
  3xl: "24px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.bg-surface}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
  button-primary-hover:
    backgroundColor: "{colors.accent-hover}"
    textColor: "{colors.bg-surface}"
  button-primary-disabled:
    backgroundColor: "{colors.accent-disabled-bg}"
    textColor: "{colors.accent-disabled-ink}"
  button-secondary:
    backgroundColor: "{colors.bg-surface}"
    textColor: "{colors.ink-primary}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "8px 14px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.ink-secondary}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "4px 8px"
  button-swap:
    backgroundColor: "{colors.bg-surface}"
    textColor: "{colors.ink-secondary}"
    rounded: "{rounded.md}"
    width: "28px"
    height: "28px"
  segmented-track:
    backgroundColor: "{colors.bg-surface}"
    rounded: "{rounded.md}"
    padding: "2px"
  segmented-item-active:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.bg-surface}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "4px 10px"
  rail-toggle:
    backgroundColor: "transparent"
    textColor: "{colors.ink-secondary}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "0 14px"
    height: "48px"
  rail-toggle-active:
    backgroundColor: "{colors.accent-tint}"
    textColor: "{colors.accent}"
  textarea-source:
    backgroundColor: "transparent"
    textColor: "{colors.ink-primary}"
    typography: "{typography.prose}"
    padding: "16px 20px"
  badge-auto:
    backgroundColor: "{colors.accent-tint}"
    textColor: "{colors.accent}"
    typography: "{typography.micro}"
    rounded: "{rounded.sm}"
    padding: "2px 6px"
  banner-warning:
    backgroundColor: "{colors.warning-bg}"
    textColor: "{colors.warning}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "8px 24px"
  alert-danger:
    backgroundColor: "{colors.danger-bg}"
    textColor: "{colors.danger}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "10px 14px"
  note-alt-card:
    backgroundColor: "{colors.bg-surface}"
    textColor: "{colors.ink-primary}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "6px 10px"
---

# Design System: Plae

## Overview

**Creative North Star: "The Bilingual Spotting Console"**

Plae is a daylight matte, keyboard-first translation instrument built for rapid, frequent Thai ↔ English work between coding, writing, and conversation. Rather than floating shadowed cards inside a generic utility page, the entire application sits inside one hairline-ruled architectural frame where Written versus Spoken register controls, dual-track bilingual text, and live streaming telemetry share a single structural grid. Every visual decision favors immediate legibility across Thai diacritics and Latin prose, fast scanning of state, and zero decorative chrome.

Depth comes strictly from tonal surface stepping and crisp 1px hairlines—never drop shadows, gradients, or rounded pills. Color is rationed like an instrument panel: cool ash and recessed rail tones carry the chrome, pure white carries the reading tracks, carbon ink anchors the text, and one deep signal teal marks active register selection, primary execution, focus, and live stream motion. Secondary capabilities—phrasing notes, browser history, and Gemini-versus-Qwen side-by-side comparison—dock seamlessly along the same hairlines only when requested.

**Key Characteristics:**
- Daylight matte cool-ash frame (`#f4f6f8`) stepping cleanly into a recessed control rail (`#edf1f4`) and a pure white reading plane (`#ffffff`).
- Single-spine 1px hairline armature (`#d7dfe6`) with zero drop shadows anywhere on the surface.
- One committed Signal Teal (`#0f766e`) for active register, primary action, keyboard focus, text caret, and live streaming state.
- Unified Thai + Latin typography (`Anuphan`) at a generous `17px / 1.78` reading measure, paired with tabular `JetBrains Mono` strictly for numeric counters, shortcuts, and provider telemetry.
- Line-form state indicators (solid, animated dashed, muted, and crimson rules) that communicate idle, streaming, completed, stale, stopped, and error states without badges or spinners.

## Colors

A daylight matte cool-ash neutral system anchored by carbon ink, disciplined by a single Signal Teal accent, and backed by reserved semantic amber and crimson washes strictly for live system conditions.

### Primary
- **Signal Teal (`accent`)** (`#0f766e`): Active register, tone, and ending segments; primary `Translate` action fill; active `Compare` and `History` toggle text; live streaming and completed line indicators; `2px` keyboard focus ring; textarea caret; and active source pane header rule.
- **Deep Signal Teal (`accent-hover`)** (`#0d5f59`): Hover state for the primary `Translate` button.
- **Signal Wash (`accent-tint`)** (`#e6f4f2`): Active fill for `Compare` and `History` rail toggles, `Auto` detection badge, `Copied` confirmation state, phrasing note trigger hover, and active History rail row highlight (at 60% opacity).
- **Signal Hairline (`accent-tint-border`)** (`#99d5cf`): 1px border framing the `Auto` badge, `Copied` state, desktop Swap button hover, and `Apply` phrasing alternative hover.
- **Muted Teal-Ash (`accent-disabled-bg`)** (`#cfd9dc`): Solid disabled background for the primary `Translate` button, preserving visual weight without using opacity reduction.
- **Muted Teal-Slate (`accent-disabled-ink`)** (`#47585e`): Disabled text and icon color inside the `Translate` button, calibrated for legible contrast on Muted Teal-Ash.

### Semantic
- **Signal Amber (`warning`)** (`#b45309`): Text and icons for offline banners, HTTP 429 rate-limit countdowns, and near-limit character counts (`≥ 2,700` of `3,000`).
- **Amber Wash (`warning-bg`)** (`#fffbeb`): Background for inline offline/rate-limit notices and the near-limit character counter highlight.
- **Amber Hairline (`warning-border`)** (`#f3d28f`): 1px divider and border framing warning banners and the near-limit counter.
- **Signal Crimson (`danger`)** (`#b91c1c`): Text, icons, and 2px error header/status rules for failed translations, phrasing-note errors, and destructive hover states (`Clear all`, `Remove entry`).
- **Crimson Wash (`danger-bg`)** (`#fef2f2`): Fill for inline translation error alerts and phrasing-note error bars (at 60% opacity).
- **Crimson Hairline (`danger-border`)** (`#f5c2c2`): 1px border around error alert boxes, phrasing-note error drawers, and `Retry` buttons.

### Neutral
- **Cool Ash Frame (`bg-frame`)** (`#f4f6f8`): Outer viewport canvas outside the `1360px` architectural shell; recessed background for the History rail, inline `<kbd>`/`<code>` chips, phrasing-note drawers (at 60% opacity), Compare track sub-headers (at 50% opacity), and quiet button hover fills.
- **Pure Reading Plane (`bg-surface`)** (`#ffffff`): Dominant background for source and target translation tracks, segmented control outer shells, secondary `Stop` button, and inline phrasing alternative cards.
- **Recessed Control Rail (`bg-rail`)** (`#edf1f4`): Background for the top console header, bottom action/telemetry footer, History rail header, `Auto off` chip, and skeleton loading bars.
- **Carbon Ink (`ink-primary`)** (`#111827`): Primary source and target translation text, `Plae` wordmark, uppercase pane headers, phrasing headings, and `Stop` button text.
- **Slate Metadata (`ink-secondary`)** (`#52606d`): Inactive control labels, Thai wordmark companion (`แปล`), footer telemetry, character counter, phrasing explanations, and History entry translation previews.
- **Muted Steel (`ink-muted`)** (`#5c6b7a`): Textarea and target placeholders, inactive Thai register sub-labels (`ภาษาเขียน` / `ภาษาพูด`), keyboard shortcut prose, idle status indicator, relative timestamps, and disabled ghost controls.
- **Structural Hairline (`hairline`)** (`#d7dfe6`): 1px structural borders and vertical/horizontal dividers across the entire console frame, control groups, and lists.

### Named Rules
**The Single Signal Rule.** Signal Teal (`#0f766e`) is reserved exclusively for active control state, primary execution, focus, and live stream telemetry. Never introduce a secondary brand accent; Amber (`#b45309`) and Crimson (`#b91c1c`) appear only for real runtime warnings, rate limits, errors, and destructive hover confirmation.

**The Solid Disabled Rule.** Primary actions communicate disabled state through dedicated solid tokens (`#cfd9dc` fill with `#47585e` ink) rather than `opacity` fading, preventing washed-out contrast against the recessed rail.

## Typography

**Primary Bilingual Sans:** Anuphan (fallback: `system-ui, sans-serif`; loaded in weights `400`, `500`, `600`, `700` across `thai` and `latin` subsets)
**Technical Mono:** JetBrains Mono (fallback: `ui-monospace, monospace`; loaded in weights `400`, `500`, `600` across `latin` subset)

**Character:** `Anuphan` gives Thai vowels, tone marks, and Latin letterforms matched optical weight and rhythm so side-by-side translation reads as one cohesive document rather than mismatched fallback fonts. `JetBrains Mono` stays strictly out of prose, marking only quantitative readouts, keyboard shortcuts, and model telemetry.

### Hierarchy
- **Translation Prose (`prose`)** (`400`, `17px`, `1.78` line-height): Source `<textarea>` and streamed target output. Generous vertical leading prevents Thai above- and below-baseline diacritics from colliding across wrapped lines.
- **Wordmark (`title`)** (`600`, `16px`, `1.5` line-height, `-0.025em` tracking): Top-bar `Plae` brand mark, paired on baseline with `14px` regular (`400`) Thai `แปล` in Slate Metadata.
- **Body UI (`body`)** (`400` / `500`, `14px`, `1.625` line-height for alerts/placeholders): Primary footer action buttons (`Translate`, `Stop` at `500`), target register guidance placeholder, and inline error alert messages.
- **Track Header (`track-header`)** (`600`, `12px`, `1.33` line-height, `0.06em` tracking, uppercase): Structural section markers for `THAI`, `ENGLISH`, and `HISTORY` pane headers.
- **Control & Metadata (`label`)** (`500` / `600`, `12px`, `1.33`–`1.625` line-height): Register segments, rail toggles, ghost actions, inline banners, phrasing note headings (`600`) and explanations (`400`), and History list previews.
- **Micro-Badge & Status (`micro`)** (`400` / `500`, `11px`, `1.0`–`1.35` line-height): Line-form status labels (`Ready`, `Streaming`, `Translated`, `Settings changed`, `Stopped`, `Error`), Thai register sub-labels (`ภาษาเขียน`, `ภาษาพูด`), `Auto` / `Auto off` badges, `Try:` sample prompts, `Alt:` / `Apply` controls, and History timestamps.
- **Telemetry & Code (`mono`)** (`400`, `11px`–`12px`, `tabular-nums`): Character counters (`0 / 3,000`, output `chars`), provider and model IDs, latency readouts (`904 ms`), phrasing-note counts, `<kbd>` shortcut chips (`Ctrl`, `Enter`), and inline configuration code (`QWEN_API_KEY`, `.env.local`).

### Named Rules
**The Bilingual Leading Rule.** Translation source and target prose must hold at least `17px` size and `1.78` line-height with explicit `lang="th"` or `lang="en"` attributes on the reading surface so Thai tone marks never clip or crowd adjacent lines.

**The Mono Quarantine Rule.** `JetBrains Mono` is restricted to numbers, keycaps, model/provider identifiers, and code snippets—always paired with `tabular-nums` on dynamic counters and latency readouts. Never set Thai text or conversational copy in monospace.

## Layout

Plae fills the viewport (`min-h-dvh`) as a single centered architectural frame capped at `1360px` (`max-w-[1360px]`) over the Cool Ash Frame background, bounded left and right by `1px` structural hairlines at desktop (`≥ 1024px`). There is no marketing hero, sidebar navigation, or modal dialog; the user lands immediately inside the working console.

The vertical anatomy stacks three fixed-rhythm rows:
1. **Top Console Bar (`48px` min-height on `≥ 1024px`)**: Recessed rail hosting the `Plae แปล` wordmark left, segmented `Written | Spoken` register switch (and conditionally revealed inline `Polite | Casual` tone and `Neutral | ครับ | ค่ะ` ending groups) center, and full-height hairline-bounded `Compare` and `History` rail toggles right. Below `640px`, the register cluster wraps onto a second hairline-divided row while the wordmark and rail toggles stay pinned on row one.
2. **Workspace + Optional History Rail (`flex-1`, `min-h-[420px]`)**: A two-column equal grid (`grid-cols-1 lg:grid-cols-2`) divided by a `1px` vertical hairline spine on `≥ 1024px` (stacked with a horizontal hairline below `1024px`). Each track carries a `44px` header, a generous reading area (`min-h-[220px]` mobile, `min-h-[340px]` desktop), and a `40px` bottom status strip. When `Compare` is active, the right track splits vertically into stacked `Gemini` and `Qwen` sub-tracks with `36px` headers. When `History` is open, a `300px` inline rail docks to the right (`≥ 1024px`) or stacks beneath the workspace (`< 1024px`) without overlaying content.
3. **Action & Telemetry Footer**: Recessed rail carrying `provider · model` and `ms` latency left, with `Stop` (only while streaming) and primary `Translate` right.

Internal spacing follows a tight 4px-anchored rhythm: `2px` inside segmented control wells, `6px`–`12px` between adjacent controls and metadata, `16px` (`px-4`) mobile / `20px` (`px-5`) desktop inside reading tracks, and `16px` / `24px` (`px-6`) on outer console bars.

## Elevation & Depth

Plae uses **zero drop shadows**—no `box-shadow` appears anywhere in the system. Hierarchy and spatial separation rely strictly on three matte tonal planes (`#f4f6f8` frame → `#edf1f4` rail → `#ffffff` reading plane) divided by `1px` `#d7dfe6` hairlines.

Only one control crosses a structural boundary: on desktop (`≥ 1024px`), the `28×28px` `Swap` button straddles the center vertical hairline between the source and target headers (`translate-x-1/2 -translate-y-1/2`, `z-10`), separated from the spine by its solid white fill and `1px` border rather than elevation shadow.

### Named Rules
**The Zero-Shadow Plane Rule.** Never apply drop shadows to panes, drawers, control groups, or floating buttons. Establish separation through `1px` `#d7dfe6` hairlines and tonal shifts between `#f4f6f8`, `#edf1f4`, and `#ffffff`.

## Shapes

Plae uses a restrained technical-instrument geometry with only three corner radii—no rounded pills (`9999px`) and no soft card corners (`≥ 8px`):
- **Architectural Sharp (`0px`)**: Outer console frame, header and footer bars, source and target tracks, History rail, full-height `Compare` and `History` rail toggles, and full-width inline warning banners.
- **Instrument Outer (`4px`)**: Primary `Translate` and secondary `Stop` buttons, outer segmented control tracks, desktop spine `Swap` button, and inline error alert boxes.
- **Instrument Inner (`3px`)**: Active segmented options, compact action buttons (`Copy`, `Clear`, `Apply`, `Retry`, `Phrasing notes`, `Close`), status and detection badges (`Auto`, `Auto off`), `<kbd>` and `<code>` chips, near-limit counter highlight, skeleton shimmer bars, and scrollbar thumbs.

Icons follow the same precision: 11 custom inline stroke SVGs on a `16×16` grid (`1.75px` stroke, round caps and joins), sized to `14×14px` inside controls and `16×16px` inside alert banners.

## Components

Every component feels crisp, flat, and immediately legible—signaling hover, active, focus, and streaming states through crisp color shifts and 1px/2px rule changes rather than bounce or glow.

### Buttons
- **Shape:** Subtle instrument corners (`4px` radius on footer primary/secondary actions; `3px` radius on compact pane controls).
- **Primary (`Translate`):** Signal Teal fill (`#0f766e`), pure white `14px` medium text + `14px` arrow icon, `8px 16px` padding. Hover shifts cleanly to Deep Signal Teal (`#0d5f59`). Disabled switches to solid Muted Teal-Ash (`#cfd9dc`) with Muted Teal-Slate ink (`#47585e`) and `cursor: not-allowed`.
- **Secondary (`Stop`):** Pure white surface (`#ffffff`), `1px` `#d7dfe6` border, Carbon Ink `14px` medium text + `14px` stop square icon, `8px 14px` padding; appears only while streaming. Hover tints to `#f4f6f8`.
- **Ghost (`Clear`, `Copy`, `Phrasing notes`, `Clear all`):** Transparent rest fill with Slate Metadata text (`#52606d`), `4px 8px` padding (`3px` radius). Hover shifts to `#f4f6f8` fill and `#111827` ink (or `#e6f4f2` wash + `#0f766e` ink for `Phrasing notes`; `#b91c1c` ink for destructive actions). `Copy` transitions into an active `Copied` confirmation state (`#e6f4f2` fill, `#99d5cf` border, `#0f766e` ink + checkmark) for `1.8s`.
- **Spine Swap (`Swap`):** `1px` `#d7dfe6` bordered pure white button. On `< 1024px`, sits inline in the source header (`28px` height, `3px` radius, `0 8px` padding); on `≥ 1024px`, docks centered on the vertical pane spine as a `28×28px` square (`4px` radius). Hover shifts to Signal Wash (`#e6f4f2`), Signal Hairline (`#99d5cf`), and Signal Teal ink.
- **Focus:** Global `2px solid #0f766e` outline with `2px` offset (`-2px` inset on flush edge-to-edge rail toggles and history rows).

### Segmented Register Controls
- **Style:** Pure white outer well (`#ffffff`, `1px` `#d7dfe6` border, `4px` radius, `2px` inset padding) sitting directly on the Recessed Control Rail.
- **States:** Inactive options use `12px` medium Slate Metadata text (`#52606d`) with `4px 10px` padding and `3px` radius (hover `#f4f6f8` / `#111827`). Selected option fills solid Signal Teal (`#0f766e`) with white text (`white/95` for paired Thai `ภาษาเขียน` / `ภาษาพูด` sub-labels). Adjacent `Spoken tone` (`Polite | Casual`) and `Polite ending` (`Neutral | ครับ | ค่ะ`) groups mount inline behind `1px` vertical dividers only when relevant.

### Rail Toggles (`Compare`, `History`)
- **Style:** Flush `0px`-radius cells aligned to the top bar's right edge behind `1px` vertical hairlines (`48px` full bar height on desktop, `0 14px` horizontal padding).
- **States:** Rest is transparent with `#52606d` ink; hover fills `#f4f6f8` with `#111827` ink; active (`aria-pressed="true"`) fills Signal Wash (`#e6f4f2`) with Signal Teal text (`#0f766e`).

### Inputs & Reading Tracks
- **Style:** Borderless transparent `<textarea>` filling the pure white source pane (`16px` / `20px` padding, `17px / 1.78` Anuphan, `resize: none`, `spellCheck={false}`), paired with a custom Signal Teal caret (`caret-color: #0f766e`) and pale teal text selection (`#ccfbf1` fill / `#0f172a` ink).
- **Focus:** Suppresses an inner textarea box outline and instead shifts the source pane's `1px` header bottom rule from `#d7dfe6` to `#0f766e` via `focus-within`.
- **Empty & Near-Limit Guidance:** Empty source displays underline-ruled inline `Try:` sample prompts (`Thai email`, `English passive`, `Thai chat`) with no box borders; exceeding `2,700` characters highlights the monospace counter in Amber Wash (`#fffbeb`), Amber Hairline (`#f3d28f`), and Signal Amber (`#b45309`).

### Line-Form State Indicators (Signature Component)
- **Style:** Each target track pairs an inline `11px` line-and-label indicator in the header with a full-width bottom header rule that reflects live stream state without spinners or pill tags:
  - `Ready` (idle): `1px` `#d7dfe6` header rule + `16×1px` muted rule (`#5c6b7a` at 60%).
  - `Streaming`: `2px` animated dashed teal header rule (`5px` dash / `3px` gap, `0.7s linear infinite`) + `20×2px` dashed indicator + pulsing `2px` vertical teal stream cursor + `1.8s` shimmer skeleton bars prior to first token.
  - `Translated` (done): `2px` solid `#0f766e` header rule + `20×2px` solid teal rule.
  - `Settings changed` (stale): `1px` `#d7dfe6` header rule + `16×1px` solid `#5c6b7a` rule.
  - `Stopped`: `1px` dashed `#5c6b7a` header rule + `20px` dashed `#5c6b7a` rule.
  - `Error`: `2px` solid `#b91c1c` header rule + `20×2px` solid crimson rule.
- **Reduced Motion:** `@media (prefers-reduced-motion: reduce)` halts dash, cursor, and shimmer animations, falling back to static dashed teal rules and solid `#edf1f4` skeleton bars.

### Inline Drawers, Rail & Status Banners
- **Phrasing Notes Drawer / Shelf:** Docked above the target status bar on `bg-frame/60` behind a `1px` top hairline. Lists `1–3` notes divided by `1px` hairlines (`12px` semibold phrase, `12px` secondary explanation, and an optional pure white `3px`-radius `Alt:` card with a compact `Apply` button).
- **History Rail:** `300px` right-docked inline rail (`bg-frame`, `1px` left hairline on desktop) with a `44px` recessed header (`HISTORY`, `Clear all`, close icon) and hairline-divided rows showing `TH→EN · Written`, relative timestamp, source preview, translation preview, and a hover/focus-revealed trash action. Active restored entry highlights in `accent-tint/60`.
- **Inline Banners & Alerts:** Full-width `0px`-radius amber bars (`#fffbeb` fill, `#f3d28f` border, `#b45309` ink) sit directly beneath the top console bar for offline and rate-limit countdowns. Translation failures render inside the affected track as a `4px`-radius crimson alert (`#fef2f2` fill, `#f5c2c2` border, `#b91c1c` ink).

## Do's and Don'ts

### Do:
- **Do** keep the entire translator workspace anchored inside one hairline-ruled daylight matte shell (`#f4f6f8` / `#edf1f4` / `#ffffff`) with `0px` structural corners and `3px`–`4px` instrument controls.
- **Do** preserve `17px / 1.78` `Anuphan` on source and target text tracks with explicit `lang="th"` / `lang="en"` attributes for clean Thai diacritic rendering.
- **Do** communicate streaming, completion, cancellation, staleness, and error state through the line-form indicator and header rule grammar, respecting `prefers-reduced-motion`.
- **Do** reveal Spoken tone, polite endings, phrasing notes, History, and Compare tracks inline along existing hairlines without opening modal overlays.
- **Do** use `JetBrains Mono` with `tabular-nums` for character counters, latency metrics, keycaps, and model telemetry.

### Don't:
- **Don't** add `box-shadow` elevation, decorative gradients, glassmorphism, or pill-shaped (`9999px`) controls to panes, buttons, or badges.
- **Don't** introduce secondary brand accents or use Signal Teal (`#0f766e`) decoratively on passive chrome; reserve Amber (`#b45309`) and Crimson (`#b91c1c`) strictly for warnings, rate limits, errors, and destructive hover states.
- **Don't** dim disabled primary buttons with `opacity`—use the dedicated `#cfd9dc` / `#47585e` disabled tokens to keep contrast crisp.
- **Don't** replace inline status banners, the docked History rail, or the phrasing-notes drawer with popups, toasts, or modal dialogs that interrupt pasting and copying.
- **Don't** set Thai prose in monospace or crowd bilingual text below `1.75` line-height.
