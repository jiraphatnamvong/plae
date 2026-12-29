# Plae (แปล) — TH ↔ EN Natural Translator

A personal Thai ↔ English LLM translation web app built with Next.js 16.5.1 (App Router, Turbopack), React 19.3.1, TypeScript 5.9.3 (strict), Tailwind CSS 4.3.5, and `@google/genai` 3.12.0.

The app package name is `plae`; the project folder stays `D:\dev\work\project\th-en-translator`.

## Features

- **Written & Spoken registers:** Switch between **Written** (ภาษาเขียน) and **Spoken** (ภาษาพูด), with a **Spoken tone** selector (`Polite` — neutral, `ครับ`, or `ค่ะ`; `Casual`).
- **Curated register prompting:** 8 register/tone buckets × 4 few-shot pairs plus Central Thai pronoun rules in `src/lib/prompts.ts`.
- **Two-pane Bilingual Spotting Console:** `Anuphan` + `JetBrains Mono` UI with auto-detection of Thai vs English script, central spine swap, copy button, 3,000-character counter, and global `Ctrl+Enter` shortcut.
- **Streaming & cancellation:** NDJSON `ReadableStream` responses from `POST /api/translate` with client `AbortController` cancellation and a **Stop** button.
- **Phrasing notes & history:** On-demand 1–3 phrasing notes (`POST /api/notes`) and `localStorage` translation history (`HistoryRail.tsx`).
- **Provider adapter & compare mode:** Gemini (`gemini-3.5-flash-lite` default) plus an OpenAI-compatible Qwen adapter (`qwen-flash` default, ready for `QWEN_API_KEY`) for side-by-side Gemini vs Qwen comparison. `qwen-mt-*` models are intentionally avoided because they drop `system` messages.
- **Hardening & UX resilience:** Sliding-window server-side rate limiting (`HTTP 429` + `Retry-After` header + live client countdown), offline detection banner, and clean error states.

## Setup

On Windows PowerShell, use `npm.cmd` and `npx.cmd` if `npm.ps1` is blocked by execution policy.

1. Install dependencies:
   ```powershell
   npm.cmd install
   ```
2. Copy `.env.example` to `.env.local` and configure your keys:
   ```env
   GEMINI_API_KEY=your_google_ai_studio_api_key_here
   # Optional override (defaults to gemini-3.5-flash-lite)
   # GEMINI_MODEL=gemini-3.5-flash-lite

   # Optional Qwen comparison provider (OpenAI-compatible DashScope endpoint)
   # Use general instruction models such as qwen-flash or qwen-plus (do not use qwen-mt-*)
   # QWEN_API_KEY=your_qwen_api_key_here
   # QWEN_MODEL=qwen-flash
   # QWEN_BASE_URL=https://dashscope-intl.aliyuncs.com/compatible-mode/v1

   # Optional server-side rate limiter overrides
   # RATE_LIMIT_MAX=20
   # RATE_LIMIT_WINDOW_MS=60000
   ```
3. Start the dev server:
   ```powershell
   npm.cmd run dev
   ```
   Open `http://localhost:3000`.
4. Build for production:
   ```powershell
   npm.cmd run build
   ```

## Golden evaluation

Run the 12-sentence register evaluation suite (`data/golden-test-set.json`) live against Gemini:

```powershell
node scripts/eval-golden.mjs
```

Last verified live run: **12/12 passed** against `gemini-3.5-flash-lite` (~904 ms average).

## Project structure

```text
data/
  golden-test-set.json        12-sentence golden test set
scripts/
  eval-golden.mjs             Live golden-set evaluation runner
src/
  app/
    api/
      translate/route.ts      POST /api/translate (NDJSON streaming + rate limit)
      notes/route.ts          POST /api/notes (on-demand 1–3 phrasing notes)
      providers/route.ts      GET /api/providers (available provider metadata)
    globals.css               Tailwind v4 styles and tokens
    layout.tsx                Root layout (Anuphan + JetBrains Mono)
    page.tsx                  Main entry page
  components/
    TranslatorConsole.tsx     Two-pane console, controls, streaming, compare mode
    PhrasingNotesShelf.tsx    On-demand phrasing notes shelf
    HistoryRail.tsx           localStorage history rail
    Icons.tsx                 Inline SVG icons
  lib/
    prompts.ts                8 register/tone buckets × 4 few-shot pairs + rules
    detect-language.ts        Thai vs English script detection
    history.ts                localStorage history helpers
    rate-limit.ts             Sliding-window server-side rate limiter
    providers/
      types.ts                TranslatorProvider interface and request/result types
      gemini.ts               Gemini adapter (@google/genai, gemini-3.5-flash-lite)
      qwen.ts                 OpenAI-compatible Qwen adapter (qwen-flash default)
      index.ts                Provider registry
vercel.json                   Singapore region pinning (sin1)
PRODUCT.md                    Product specification
```

## Deploy (Vercel `sin1`)

`vercel.json` pins serverless routes to Singapore (`"regions": ["sin1"]`). When ready to deploy:

1. Link this repository to a Vercel project.
2. Add `GEMINI_API_KEY` (and optional `GEMINI_MODEL`, `QWEN_*`, or `RATE_LIMIT_*` variables) in Vercel Project Settings → Environment Variables.
3. Deploy via Vercel CLI or connected Git integration.
