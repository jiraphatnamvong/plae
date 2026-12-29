# Plae (แปล) — TH ↔ EN Natural Translator

A personal Thai ↔ English LLM translation web app built with Next.js 16.5.1 (App Router, Turbopack), React 19.3.1, TypeScript 5.9.3 (strict), Tailwind CSS 4.3.5, and `@google/genai` 3.12.0.

The app package name is `plae`; the project folder stays `D:\dev\work\project\th-en-translator`.

## Features

- **Translate & Grammar modes:** Switch between **Translate** (TH ↔ EN) and **Grammar** (English & Thai proofreading) inside the same two-pane console.
- **2×2 Register & Tone matrix:** Pick **Written** (ภาษาเขียน) or **Spoken** (ภาษาพูด) paired with **Polite** or **Casual** tone (plus `Neutral` / `ครับ` / `ค่ะ` endings for Spoken Polite Thai).
- **Curated register prompting:** 10 translation buckets and 10 grammar buckets with few-shot pairs and Central Thai pronoun rules in `src/lib/prompts.ts`.
- **Image OCR input:** Paste a screenshot (`Ctrl+V`), drag-and-drop, or upload an image — compressed client-side and extracted into editable source text via `POST /api/extract-image`.
- **Voice input & Listen playback:** Record Thai, English, or mixed Thai–English speech (up to 60s) via `MediaRecorder` + `POST /api/transcribe`, and read output aloud with browser `speechSynthesis` (**Listen**).
- **Streaming & cancellation:** NDJSON `ReadableStream` responses from `POST /api/translate` and `POST /api/grammar` with client `AbortController` cancellation and a **Stop** button.
- **Phrasing & change notes + history:** On-demand 1–3 phrasing or grammar-change notes (`POST /api/notes`) and `localStorage` history (`HistoryRail.tsx`).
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
      grammar/route.ts        POST /api/grammar (NDJSON streaming EN/TH proofreading)
      notes/route.ts          POST /api/notes (on-demand 1–3 phrasing/change notes)
      extract-image/route.ts  POST /api/extract-image (Gemini multimodal OCR)
      transcribe/route.ts     POST /api/transcribe (Gemini multimodal speech-to-text)
    globals.css               Tailwind v4 styles and tokens
    layout.tsx                Root layout (Anuphan + JetBrains Mono)
    page.tsx                  Main entry page
  components/
    TranslatorConsole.tsx     Two-pane console, Grammar/Translate, Image & Voice UI
    PhrasingNotesShelf.tsx    On-demand phrasing/change notes drawer and control
    HistoryRail.tsx           localStorage history rail
    Icons.tsx                 Inline SVG icons
  lib/
    api-helpers.ts            Shared route validation, error classification, redaction
    prompts.ts                Translation, grammar, and notes prompt builders
    detect-language.ts        Thai vs English script detection
    image-utils.ts            Client-side canvas resize/JPEG compression for OCR
    voice-utils.ts            MediaRecorder helpers and browser speechSynthesis TTS
    history.ts                localStorage history helpers
    rate-limit.ts             Sliding-window server-side rate limiter
    providers/
      types.ts                TranslatorProvider interface and request/result types
      gemini.ts               Gemini adapter (@google/genai, gemini-3.5-flash-lite)
      index.ts                Provider factory
vercel.json                   Singapore region pinning (sin1)
PRODUCT.md                    Product specification
```

## Deploy (Vercel `sin1`)

`vercel.json` pins serverless routes to Singapore (`"regions": ["sin1"]`). When ready to deploy:

1. Link this repository to a Vercel project.
2. Add `GEMINI_API_KEY` (and optional `GEMINI_MODEL` or `RATE_LIMIT_*` variables) in Vercel Project Settings → Environment Variables.
3. Deploy via Vercel CLI or connected Git integration.
