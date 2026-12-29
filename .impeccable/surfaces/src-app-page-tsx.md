---
version: 1
slug: "src-app-page-tsx"
primary_target: "src/app/page.tsx"
related_targets: ["src/app/layout.tsx","src/app/globals.css"]
---

# Surface Brief — Plae Main Translator (`src/app/page.tsx`)

- **Scope:** Main single-surface bilingual Thai ↔ English translator workspace (`src/app/page.tsx`, `src/app/layout.tsx`, `src/app/globals.css`, and translator components under `src/components/`).
- **Visitor mode:** Operate.
- **Audience & job:** Bilingual Thai–English computer engineering student translating daily prose, coursework, emails, and chats—paste text, pick Written vs Spoken register (plus Polite/Casual tone), watch streamed output, copy immediately, optionally inspect 1–3 phrasing notes, revisit local history, or compare Gemini vs Qwen.
- **Guardrail:** Never slow or cluttered—zero popups, modals, or extra chrome between pasting, switching register, translating, and copying.
- **Build path:** Code-first (`.impeccable/config.json`).

## Direction contract

- **THESIS:** Plae is a keyboard-first Bilingual Spotting Console where Written vs Spoken register and live streaming state sit directly on one architectural hairline spine, refusing the generic floating blue-card Google Translate clone.
- **OWN-WORLD:** Daylight matte studio cool-ash frame (`#f4f6f8`), pure crisp reading plane (`#ffffff`), secondary recessed control rail (`#edf1f4`), high-contrast carbon ink (`#111827`), muted slate metadata (`#52606d`), 1px structural hairlines (`#d7dfe6`), one committed deep signal teal (`#0f766e`) for active register/primary action/live stream line, plus crisp amber (`#b45309`) for warning/rate-limit and crimson (`#b91c1c`) for error. Unified Thai + Latin humanist-geometric sans (`Anuphan`, designed by Cadson Demak for native Thai diacritic and Latin x-height harmony) paired with `JetBrains Mono` strictly for numeric counters, keyboard shortcut badges, and model/latency telemetry. Zero drop shadows on panes, crisp 2px–4px instrument radius, custom selection/caret/scrollbar/focus-ring theming from the palette, and line-form state indicators (solid live, animated dashed streaming, muted idle).
- **STORY:** The user lands directly in a ready dual-track workspace, types or pastes Thai or English (script auto-detected with one-click swap), toggles Written or Spoken (revealing inline Spoken tone & ending chips without layout jump), hits `Ctrl+Enter`, watches tokens stream cleanly across the target track, copies in one click, and opens phrasing notes, local history, or Qwen side-by-side comparison only when requested.
- **FIRST VIEWPORT:** Full-viewport architectural frame (max-width 1360px centered) with zero marketing hero. Row 1 (48px hairline-ruled top console bar): `Plae แปล` wordmark left, segmented `Written | Spoken` register switch + inline Spoken tone/ending selector center, History drawer toggle and Compare (Gemini vs Qwen) toggle right. Row 2 (dominant ~65vh dual-track workspace divided by a 1px vertical hairline): Left track has source language indicator (`Thai` / `English`, `Auto` badge), swap button on the spine, clear button, generous Thai/English textarea (`17px` / `1.75` line-height), and character counter (`0 / 3,000`). Right track has target language header, line-form live state indicator (`Ready` / dashed `Streaming` / `Stopped`), Copy button, streamed translation output, and inline collapsible `Phrasing notes (1–3)` trigger. Row 3 (48px hairline-ruled bottom action bar): model/provider telemetry + latency left, Stop button (while streaming) and primary teal `Translate` (`Ctrl+Enter`) action right.
- **FORM:** Bilingual Spotting Console — grounded candidate #3 (assigned), seed key `ea7362c7`, raised by `operate-c-emission-line-rail` (line-form state indicators), `rw-timetable-slide-rack` (weight/tracking/rule label hierarchy), `crouwel-grid-specimen` (shared visible hairline armature), and `digital-design-canon-metro-typographic-tiles` (zero decorative chrome).
- **FINISH:** unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.
