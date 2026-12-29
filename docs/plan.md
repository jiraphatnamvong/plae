---
title: "Plae (แปล) — TH-EN Natural Translator Research and Build Plan"
source: "Initial research session, Gemini API docs, and v1 implementation (Steps 1–6)"
date: 2026-12-29
type: plan
---

# Plae (แปล) — Research and Build Plan

*Side project · plan · 29 Dec 2026*

**In short**

- **Plae (แปล)** (`package.json` name `"plae"`) is a personal Thai ↔ English web translator and grammar checker with a 2×2 **Written / Spoken** × **Polite / Casual** control matrix, plus multimodal **Image OCR** and **Voice** (Gemini mic transcription + browser TTS).
- Stack: Next.js 16.5.1 (App Router, Turbopack), React 19.3.1, TypeScript 5.9.3 (strict), Tailwind CSS 4.3.5, and `@google/genai` 3.12.0, configured for Vercel Singapore (`sin1`).
- Model is Gemini `gemini-3.5-flash-lite` (user upgraded to Paid Tier 1 via Google AI Pro monthly credits, `USD 10/month`), wrapped behind a `TranslatorProvider` interface so future model swaps stay decoupled.
- Core v1 (Steps 1–6) and v1.1 expansions (Grammar mode, 2×2 Polite/Casual split, Image OCR, Voice mic + Listen TTS) are implemented and verified locally. Only linking Vercel `sin1` remains.

## Goal and scope

The goal is a lightweight web app for natural Thai ↔ English translation powered by an LLM API, built step-by-step together. Literal word-for-word machine translation flattens register differences, so the app centers on two explicit modes:

- **Written (ภาษาเขียน):** polished prose, documentation, and emails with no spoken particles or `ครับ/ค่ะ`.
- **Spoken (ภาษาพูด):** everyday speech with natural contractions, idioms, pronouns, and sentence-final particles.

Repository location is `D:\dev\work\project\th-en-translator` (app name **Plae (แปล)**, `package.json` name `"plae"`).

**Assumed.** No login or database is included in v1; local browser history in `localStorage` covers personal use, and `vercel.json` is ready for Vercel Singapore (`sin1`) deployment once the user links a Vercel project.

## Stack and architecture

The stack matches the user's other repos (`KhuenJai`, `eisenhower-note`, `portfolio-website`, `linktree`) so tooling and deployment patterns stay familiar.

| Layer | Choice | Notes |
| --- | --- | --- |
| Framework | Next.js 16.5.1 | App Router, Turbopack, `src/` directory, `@/*` path alias |
| UI | React 19.3.1 | Client UI paired with server Route Handler |
| Language | TypeScript 5.9.3 | `strict: true` |
| Styling | Tailwind CSS 4.3.5 | `@tailwindcss/postcss` |
| LLM SDK | `@google/genai` 3.12.0 | Replaces deprecated `@google/generative-ai` |
| Package manager | npm | `package-lock.json` |
| Hosting target | Vercel (`sin1`) | Singapore region configured in `vercel.json` |

The browser never calls Gemini directly. Next.js Route Handlers (`POST /api/translate`, `POST /api/notes`) proxy every request so API keys remain in server environment variables (`.env.local` locally and Vercel environment settings in production).

```mermaid
flowchart LR
    UI["Browser UI (React Client)"] -->|"POST /api/translate (NDJSON)"| API["Next.js API Proxy (Route Handlers)"]
    UI -->|"POST /api/notes"| API
    API --> Adapter["TranslatorProvider Adapter (src/lib/providers)"]
    Adapter --> Gemini["Gemini API (gemini-3.5-flash-lite)"]
```

The `TranslatorProvider` interface in `src/lib/providers/types.ts` decouples the API routes and UI from any specific vendor, so swapping models later only requires adding a new adapter in `src/lib/providers/`.

**Trade-off.** Routing traffic through Next.js adds one short server hop in `sin1`, but keeps API keys off the client and gives one place for validation, rate limiting, and error handling.

**Watch-out.** On this Windows machine, `npm.ps1` is blocked by PowerShell execution policy. Run `npm.cmd` and `npx.cmd` instead of bare `npm` or `npx` in PowerShell.

## LLM provider

Provider details, pricing, and deprecation notes below were verified on 29 Dec 2026.

| Provider and model | Role | Price per 1M tokens (in / out) | Register control | Status |
| --- | --- | --- | --- | --- |
| Gemini `gemini-3.5-flash-lite` | v1 pick | \$0.30 / \$2.50 (paid); Free tier available | Full `system` instruction | Active |
| Gemini `gemini-2.5-flash` | Do not target | Auto-routes to `gemini-3.5-flash-lite` | Full `system` instruction | Deprecated 1 Dec 2026 |

### Gemini (v1 provider)

Use `gemini-3.5-flash-lite` through the `@google/genai` SDK; the older `@google/generative-ai` package is deprecated. Google deprecated `gemini-2.5-flash` on 1 Dec 2026 and auto-routes its traffic to `gemini-3.5-flash-lite`.

A Free tier is available in Google AI Studio without a credit card, while the paid tier costs \$0.30 input / \$2.50 output per 1M tokens. This project now runs on **Paid Tier 1** via Google AI Pro monthly credits (`USD 10/month`). Configure `thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL }` to keep latency low for interactive translation.

**Watch-out.** Free tier prompts may be used by Google to train models (relevant only if falling back to the Free tier). In addition, `gemini-3.5-flash-lite` does not support custom `temperature`, `topP`, or `topK` parameters.

## Linguistic and prompting design

Each direction and register combination has distinct failure modes when translated literally. The table summarizes the target rules implemented in `src/lib/prompts.ts`.

| Direction | Register | Core rules |
| --- | --- | --- |
| TH → EN | Written | Infer omitted Thai subjects (pro-drop) from context; use natural English clause order; no slang. |
| EN → TH | Written | Prefer natural active voice over literal `ถูก...โดย` passive translationese; no `ครับ/ค่ะ` or spoken particles. |
| TH → EN | Spoken | Use contractions and everyday idioms; convey final particles (`นะ`, `เลย`, `อะ`, `ครับ/ค่ะ`) through English tone rather than dropping them. |
| EN → TH | Spoken | Use natural spoken phrasing (for example `โดน` instead of stiff `ถูก` where natural) paired with an explicit Spoken tone choice. |

A **Spoken tone** selector appears only in Spoken mode: *Polite* (neutral, `ครับ`, or `ค่ะ`) or *Casual*. Giving the model that choice stops it from guessing pronouns and gender particles blindly, reinforced by a Central Thai pronoun rule.

Prompt hygiene rules apply across every mode:

- Put a strict anti-chattiness rule at the very top of the system instruction: "Output ONLY the translation—no preamble, no quotes".
- Ship 4 curated few-shot pairs across each of the 8 register/tone buckets to anchor register and rhythm.
- Stream plain translation text first; fetch 1–3 phrasing or alternative notes only when the user asks (`POST /api/notes`), so latency stays low and output stays clean.

## Current repo state (v1 complete locally)

All 6 roadmap steps are implemented locally inside `D:\dev\work\project\th-en-translator\`.

| Path | Purpose |
| --- | --- |
| `src/lib/providers/types.ts` | Defines `Direction`, `RegisterMode`, `TranslateRequest`, `TranslateResult`, and `TranslatorProvider`. |
| `src/lib/providers/gemini.ts` | Implements `GeminiProvider` (`gemini-3.5-flash-lite` default, `ThinkingLevel.MINIMAL`). |
| `src/lib/providers/index.ts` | Exports `getTranslatorProvider()` factory. |
| `src/lib/prompts.ts` | 8 register/tone buckets × 4 curated few-shot pairs plus Central Thai pronoun rule. |
| `src/lib/detect-language.ts` | Thai vs English script auto-detection. |
| `src/lib/history.ts` | `localStorage` translation history helpers. |
| `src/lib/rate-limit.ts` | Sliding-window server-side rate limiter returning HTTP `429` + `Retry-After`. |
| `src/app/api/translate/route.ts` | `POST /api/translate` with NDJSON `ReadableStream` streaming, validation, rate limiting, and clean error handling. |
| `src/app/api/notes/route.ts` | `POST /api/notes` returning on-demand 1–3 phrasing notes. |
| `src/components/TranslatorConsole.tsx` | Two-pane Bilingual Spotting Console UI, auto-detect, spine swap, Spoken tone switch, streaming & `AbortController` Stop button, copy, 3,000-char counter, `Ctrl+Enter`, offline banner, and rate-limit countdown. |
| `src/components/PhrasingNotesShelf.tsx` | On-demand 1–3 phrasing notes drawer and control UI. |
| `src/components/HistoryRail.tsx` | `localStorage` history rail UI. |
| `src/components/Icons.tsx` | Inline SVG icon components. |
| `src/app/page.tsx`, `src/app/layout.tsx`, `src/app/globals.css` | App shell, `Anuphan` + `JetBrains Mono` typography, and Tailwind CSS v4 styles. |
| `data/golden-test-set.json`, `scripts/eval-golden.mjs` | 12-sentence golden test set and live evaluation script. |
| `package.json`, `tsconfig.json`, `next.config.ts`, `postcss.config.mjs`, `vercel.json` | Project config (`"name": "plae"`, Next.js 16.5.1, TypeScript strict, Tailwind CSS 4.3.5, `regions: ["sin1"]`). |
| `.gitignore`, `.env.example`, `.env.local`, `README.md` | Ignores `.env*` while keeping `.env.example`; `.env.local` stays untracked. |
| `PRODUCT.md`, `DESIGN.md`, `.impeccable/design.json` | Product record and shipped design-system documentation (tokens, typography, layout, and rules). |

Checks passed:

- Step 1 checks: `npx.cmd tsc --noEmit` (exit 0), `npm.cmd run build` (exit 0), `git status --short` (confirmed `.env.local` ignored), and live Gemini API ping verified.
- `node scripts/eval-golden.mjs` — **12/12 passed** live against `gemini-3.5-flash-lite` (~904 ms average).
- `impeccable detect --json` — **0 findings**.
- `impeccable-finish-reviewer` — verdict **`disposition: ship`** at `1440×900` and `390×844`.

## Build roadmap

Steps 1–5 are complete; Step 6 code and hardening are complete locally, leaving only Vercel deployment when the user links Vercel.

1. **Step 1 — Skeleton and API Ping (Done):** Next.js scaffold, `TranslatorProvider` interface, `GeminiProvider` adapter, `POST /api/translate` proxy route, and live Gemini API ping verified.
2. **Step 2 — Prompt Craft and Golden Test Set (Done):** Built `src/lib/prompts.ts` (8 register/tone buckets × 4 curated few-shot pairs + Central Thai pronoun rule), `data/golden-test-set.json` (12 sentences), and `scripts/eval-golden.mjs`; passed 12/12 live against `gemini-3.5-flash-lite` (~904 ms avg).
3. **Step 3 — Two-Pane Translator UI (Done):** Built the Bilingual Spotting Console (`TranslatorConsole.tsx`, `Icons.tsx`, `Anuphan` + `JetBrains Mono`) with `src/lib/detect-language.ts` auto-detect, central spine swap, Written/Spoken switch + Spoken tone (`Polite` neutral/`ครับ`/`ค่ะ`, `Casual`), copy button, 3,000-char counter, and global `Ctrl+Enter` shortcut.
4. **Step 4 — Streaming and Cancellation (Done):** Added NDJSON `ReadableStream` streaming on `POST /api/translate` plus client `AbortController` cancellation and a Stop button.
5. **Step 5 — Notes and History (Done):** Added on-demand 1–3 phrasing notes (`POST /api/notes` + `PhrasingNotesShelf.tsx`) and `localStorage` history (`src/lib/history.ts` + `HistoryRail.tsx`). (Qwen compare mode was dropped to keep v1 focused on Gemini.)
6. **Step 6 — Hardening and Deploy (Code & hardening done; Vercel deploy pending):** Added sliding-window server-side rate limiting (`src/lib/rate-limit.ts`, HTTP `429` + `Retry-After` header + live client countdown), offline detection banner, clean error handling, and `vercel.json` (`sin1`).
7. **Step 7 — Grammar, 2×2 Tone Matrix, Image OCR, and Voice (Done):** Added **Translate | Grammar** mode (`POST /api/grammar` + `POST /api/notes` change notes), **Polite | Casual** tone for both Written and Spoken, client-compressed **Image OCR** (`src/lib/image-utils.ts` + `POST /api/extract-image`), and **Voice** (`src/lib/voice-utils.ts` + `POST /api/transcribe` + browser `speechSynthesis` Listen playback). Ready to deploy when the user links Vercel.

## Risks and open questions

**Resolved**

- **Project name:** App name is **Plae (แปล)** (`package.json` name `"plae"`); folder stays `D:\dev\work\project\th-en-translator`.
- **Provider billing tier:** Upgraded to **Paid Tier 1** via Google AI Pro monthly credits (`USD 10/month`).
- **Register control without sampling knobs:** `gemini-3.5-flash-lite` rejects custom `temperature`, `topP`, and `topK`, so prompt rules and 4 few-shot pairs per bucket carry register control; verified at **12/12** on `data/golden-test-set.json`.

**Remaining (optional / pending user action)**

- **Vercel `sin1` link & deploy:** Link the repository to a Vercel project, configure `GEMINI_API_KEY` (and any optional `GEMINI_MODEL` or `RATE_LIMIT_*` variables), and deploy to `sin1`.

## Next actions (optional)

1. Link this repo to Vercel, add `GEMINI_API_KEY` (and optional overrides from `.env.example`) in Vercel environment settings, and deploy to `sin1`.
2. Re-run `node scripts/eval-golden.mjs` whenever editing `src/lib/prompts.ts` or changing `GEMINI_MODEL`.
