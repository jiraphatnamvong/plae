# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

A bilingual Thai–English computer engineering student using a Windows laptop (1920×1080) and occasionally mobile for daily writing, coursework, messages, and quick personal translations.

## Product Purpose

**Plae** (from Thai แปล, "translate") is a fast, lightweight personal Thai ↔ English web translator powered by an LLM API. Its purpose is to produce genuinely natural Thai and English rather than literal, robotic machine translation—letting the user paste text, pick the register, read the streamed translation, and copy it with minimal clicks.

## Positioning

Generic translators flatten tone into stiff textbook phrasing (literal `ถูก...โดย` passives in Thai, dropped subjects or missing particle warmth in English). Plae centers on explicit register control: **Written (ภาษาเขียน)** for polished prose, emails, and documentation versus **Spoken (ภาษาพูด)** for everyday speech, complete with a **Spoken tone** control (*Polite* with optional `ครับ` / `ค่ะ` / neutral ending, or *Casual friend*).

## Operating Context

- Used in short, frequent bursts between coding, writing emails, reading docs, and chatting.
- Single-user personal tool with no login or server database in v1; translation history stays in browser `localStorage`.
- Hosted locally during development (`npm.cmd run dev`) and designed for Vercel Singapore (`sin1`) deployment via a server-side Next.js Route Handler proxy (`POST /api/translate`).
- Model is Gemini `gemini-3.5-flash-lite` (Paid Tier 1 via Google AI Pro monthly credits), behind a `TranslatorProvider` interface for future flexibility.

## Capabilities and Constraints

- Two-pane Thai ↔ English **Translate** and English/Thai **Grammar** console with automatic script detection and one-click direction swap.
- Explicit **Written / Spoken** register switch paired with **Polite / Casual** tone (plus `Neutral` / `ครับ` / `ค่ะ` endings when targeting Spoken Polite Thai).
- **Image OCR input** (upload, drag-and-drop, or `Ctrl+V` screenshot paste, resized client-side before Gemini extraction into editable source text) and **Voice support** (Gemini multimodal mic transcription up to 60s + free browser **Listen** TTS playback).
- Streaming output via `ReadableStream` with `AbortController` cancellation whenever the user edits, switches modes, or stops generation.
- On-demand 1–3 phrasing or grammar-change notes (never cluttering the main output by default), local browser history, character counter (3,000-char limit), one-click copy, and `Ctrl+Enter` shortcut.
- Provider abstraction (`TranslatorProvider`) running Gemini (`gemini-3.5-flash-lite`).
- Server-side rate limiting (`HTTP 429` with `Retry-After`) and clear offline/error states.
- **Anti-failure guardrail:** Must never feel slow or cluttered—no unnecessary chrome panels, popups, or extra clicks before pasting, switching register, translating, and copying.

## Brand Commitments

- Name: **Plae** (short for Thai แปล).
- Local repository folder stays `D:\dev\work\project\th-en-translator` (no directory rename).

## Evidence on Hand

- Live verified Step 2 prompt library (`src/lib/prompts.ts`) and 12-sentence golden test set (`data/golden-test-set.json`) passing 12/12 live against `gemini-3.5-flash-lite` (~904 ms average latency).
- No marketing testimonials, external customer counts, or benchmark claims exist and none may be invented.

## Product Principles

1. **Speed to paste, switch, and copy:** The primary translation workflow sits immediately in the first viewport with zero detours or modals.
2. **Register is the hero control:** Written vs Spoken (and Spoken tone when active) must be unmistakable, fast to toggle, and clearly reflected in output.
3. **Progressive disclosure for extras:** Phrasing notes and history stay tucked cleanly out of the way until asked for.
4. **Equal typographic respect for Thai and Latin:** Thai diacritics/tone marks and English prose must read comfortably side by side without cramped line heights.
5. **Honest system state:** Streaming, cancellation, rate-limit countdowns, and offline errors are communicated clearly inline.

## Accessibility & Inclusion

- Full keyboard operability (`Ctrl+Enter` to translate, accessible button groups with `aria-pressed`, live regions for streamed output and errors, clear focus indicators).
- Comfortable bilingual legibility for Thai tone marks/vowels alongside Latin text.
