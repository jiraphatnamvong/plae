# Plae (แปล)

**Natural Thai ↔ English translator and grammar checker** with explicit register & tone control, multimodal Image OCR, and real-time Voice dictation — built with Next.js 16, React 19, TypeScript, Tailwind CSS 4, and Gemini.

[![Live Demo](https://img.shields.io/badge/Live%20Demo-plae--mu.vercel.app-0f766e?style=flat-square)](https://plae-mu.vercel.app)
[![Next.js](https://img.shields.io/badge/Next.js-16.5-111827?style=flat-square&logo=next.js)](https://nextjs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178c6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-4-06b6d4?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![License: MIT](https://img.shields.io/badge/License-MIT-52606d?style=flat-square)](LICENSE)

[**Try the Live App →**](https://plae-mu.vercel.app)

![Plae desktop interface showing live Thai-to-English Written Polite translation](docs/preview.png)

## Why Plae?

Generic machine translators flatten Thai and English tone into stiff, literal phrasing — producing unnatural `ถูก...โดย` passive translationese in Thai, dropping implied subjects (pro-drop) in English, or losing the warmth of Thai final particles (`นะ`, `เลย`, `ครับ`, `ค่ะ`).

**Plae** (from Thai แปล, *"translate"*) puts register and tone front and center inside a keyboard-first, zero-clutter two-pane console so you can paste, pick the exact tone, stream the result, and copy in seconds.

## Key Features

- **Translate & Polish modes:** Switch seamlessly between **Translate** (TH ↔ EN) and **Polish** (English & Thai natural-phrasing improvement that fixes errors *and* upgrades stiff textbook wording into native phrasing for the selected register, with an inline word-level **Diff** toggle) while keeping your current draft intact.
- **2×2 Register & Tone matrix:** Pick **Written (ภาษาเขียน)** or **Spoken (ภาษาพูด)**, then refine with **Polite** or **Casual** — plus explicit `Neutral` / `ครับ` / `ค่ะ` endings when targeting Spoken Polite Thai (with strict `ค่ะ` vs `คะ` accuracy).
- **Image OCR input:** Upload, drag-and-drop, or paste a screenshot (`Ctrl+V`) directly into the source pane; images are compressed client-side and extracted into editable text via Gemini multimodal OCR (`POST /api/extract-image`).
- **Real-time Voice + AI Male Listen (TTS):** Speak Thai, English, or mixed Thai–English code-switching with live word-by-word preview (`SpeechRecognition`) followed by Gemini audio polish on stop (`POST /api/transcribe`), and read source, output, vocab, or examples aloud with Gemini male TTS (`POST /api/speak`, `Charon` voice on `gemini-3.8-flash-lite-tts`), client-side replay caching, live `1× / 0.75×` playback speed, and automatic browser `speechSynthesis` fallback for long text (> 500 chars) or offline use.
- **Pronunciation Coach (Shadowing):** Click **Practice** on any English output or English native example (up to 15 seconds) to record yourself speaking; Gemini multimodal audio (`POST /api/pronunciation`) transcribes what it actually heard and gives a verdict (`Clear`, `Minor tweaks`, or `Try again`) plus concrete tips tailored for Thai speakers (final consonant clusters, `th`, `r/l`, vowel length, word stress) with per-word **Listen** playback.
- **Streaming & instant cancellation:** NDJSON `ReadableStream` responses with `AbortController` cancellation whenever you edit, switch modes, or click **Stop**.
- **On-demand Learning notes (Study Sheet):** One click opens a full-width hairline-ruled Study Sheet below both panes (`POST /api/notes`) with **Phrasing / Changes** (category tags, deeper explanations, Thai learner tips, and full-sentence `Alt:` replacements), **Vocabulary** (2-column desktop hairline grid with parts of speech, CEFR levels, IPA + syllable stress, Thai meanings, usage notes, collocation pairs, and Listen playback), and **Native Examples** (authentic sentences with context, reusable sentence patterns, usage notes, Listen, and English Practice shadowing).
- **Local history & resilience:** Client-side `localStorage` history rail, automatic Thai/English script detection, `Ctrl+Enter` shortcut, offline notice, and per-IP sliding-window rate limiting (`HTTP 429` + live retry countdown).

## Architecture

```mermaid
flowchart LR
    subgraph Client["Browser Client (React 19)"]
        UI["TranslatorConsole<br/>(Translate · Grammar · History · Listen TTS)"]
        Img["Canvas Resize<br/>(≤ 1600px JPEG)"]
        Mic["Live SpeechRecognition<br/>+ MediaRecorder + Silence Check"]
    end

    subgraph Server["Next.js 16 Route Handlers (Vercel sin1)"]
        T["POST /api/translate<br/>(NDJSON Stream)"]
        G["POST /api/grammar<br/>(NDJSON Stream)"]
        N["POST /api/notes"]
        O["POST /api/extract-image"]
        V["POST /api/transcribe"]
        P["POST /api/pronunciation"]
        S["POST /api/speak<br/>(Gemini TTS · Charon)"]
        RL["Sliding-Window Rate Limiter"]
    end

    UI --> T & G & N & S
    Img --> O
    Mic --> V & P
    T & G & N & O & V & P & S --> RL
    T & G --> Adapter["TranslatorProvider<br/>(GeminiProvider)"]
    Adapter & N & O & V & P & S --> Gemini["Gemini API<br/>(3.5-flash-lite + 3.8-flash-lite-tts)"]
```

## Engineering Highlights

- **Verified prompt quality:** 20 curated register/tone prompt buckets (10 translation + 10 grammar) with few-shot examples and Central Thai pronoun rules in [`src/lib/prompts.ts`](src/lib/prompts.ts). Passes **12/12** live on the bilingual golden test suite ([`data/golden-test-set.json`](data/golden-test-set.json)) at **~834 ms** average latency.
- **Serverless payload safety:** Images are resized on an offscreen `<canvas>` and voice recordings are capped at 60 seconds so base64 payloads stay safely below Vercel's 4.5 MB serverless limit.
- **Audio silence guard:** Before uploading recorded audio to Gemini, a fast client-side Web Audio API peak-amplitude check catches muted or silent recordings locally to prevent audio-LLM silence hallucinations and save API calls.
- **Decoupled provider & security:** All API keys stay server-side behind Next.js Route Handlers pinned to Singapore (`sin1`) via [`vercel.json`](vercel.json), with error-message secret redaction and a clean `TranslatorProvider` interface in [`src/lib/providers/types.ts`](src/lib/providers/types.ts).

## Tech Stack

| Layer | Technology |
| --- | --- |
| Framework | Next.js 16.5 (App Router, Turbopack) |
| UI & Styling | React 19, Tailwind CSS 4, `Anuphan` + `JetBrains Mono` |
| Language | TypeScript 5.9 (`strict: true`) |
| AI / Multimodal | Google Gemini (`gemini-3.5-flash-lite` via `@google/genai`) |
| Deployment | Vercel Singapore (`sin1`) |

## Local Development

```bash
# 1. Clone the repository
git clone https://github.com/jiraphatnamvong/plae.git
cd plae

# 2. Install dependencies
npm install

# 3. Configure environment variables
cp .env.example .env.local
# Add your GEMINI_API_KEY from Google AI Studio to .env.local

# 4. Run the development server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). *(On Windows PowerShell, use `npm.cmd` if `npm.ps1` is blocked by execution policy.)*

### Golden Evaluation

With the app running locally on port `3099` (or set `EVAL_URL`), run the 12-sentence bilingual register evaluation suite:

```bash
node scripts/eval-golden.mjs
```

## Project Structure

```text
data/
  golden-test-set.json          12-sentence bilingual register test set
docs/
  preview.png                   Desktop interface preview
  plan.md                       Architecture & build notes
scripts/
  eval-golden.mjs               Live golden-set evaluation runner
src/
  app/
    api/
      translate/route.ts        POST /api/translate (NDJSON streaming)
      grammar/route.ts          POST /api/grammar (NDJSON streaming EN/TH proofreading)
      notes/route.ts            POST /api/notes (phrasing/change notes, vocab + IPA/stress, native examples)
      pronunciation/route.ts    POST /api/pronunciation (Gemini audio shadowing coach)
      speak/route.ts            POST /api/speak (Gemini male TTS with PCM-to-WAV wrapping)
      extract-image/route.ts    POST /api/extract-image (Gemini multimodal OCR)
      transcribe/route.ts       POST /api/transcribe (Gemini multimodal speech-to-text)
    globals.css                 Tailwind v4 tokens & line-form stream animations
    layout.tsx                  Root layout (Anuphan + JetBrains Mono)
    page.tsx                    Server entry page
  components/
    TranslatorConsole.tsx       Two-pane console, Translate/Grammar, Image, Voice & Practice UI
    PronunciationPanel.tsx      Inline shadowing feedback panel (verdict, heard, tips)
    PhrasingNotesShelf.tsx      Full-width Learning Notes Study Sheet (Phrasing, 2-col Vocab, Examples)
    HistoryRail.tsx             localStorage history rail
    Icons.tsx                   Custom 16×16 stroke SVG icons
  lib/
    api-helpers.ts              Shared validation, error classification, secret redaction
    prompts.ts                  20 register/tone prompt buckets + notes prompts
    detect-language.ts          Thai vs English script auto-detection
    diff-utils.ts               Lightweight LCS inline word diff (English & Thai Intl.Segmenter)
    image-utils.ts              Client-side canvas resize & JPEG compression
    voice-utils.ts              Live SpeechRecognition, MediaRecorder, silence check, TTS
    history.ts                  localStorage history persistence
    rate-limit.ts               Sliding-window per-IP rate limiter
    providers/
      types.ts                  TranslatorProvider interface
      gemini.ts                 Gemini adapter (@google/genai)
      index.ts                  Provider factory
DESIGN.md                       Design system specification
PRODUCT.md                      Product specification
vercel.json                     Singapore region pinning (sin1)
```

## License

[MIT](LICENSE)
