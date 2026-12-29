# TH ↔ EN Natural Translator

Step 1 of 6: Skeleton & API Ping.

A minimal Thai ↔ English LLM translation web app built with Next.js (App Router), React 19, TypeScript, Tailwind CSS v4, and `@google/genai`.

## Setup

1. Install dependencies (if not already installed):
   ```powershell
   npm.cmd install
   ```
2. Add your Google AI Studio API key to `.env.local`:
   ```env
   GEMINI_API_KEY=your_actual_key_here
   ```
   Optionally override the model (defaults to `gemini-3.5-flash-lite`):
   ```env
   GEMINI_MODEL=gemini-3.5-flash-lite
   ```
3. Start the dev server:
   ```powershell
   npm.cmd run dev
   ```
4. Open `http://localhost:3000`, pick a direction and mode, enter text, and click **Translate**.

## Current scope (Step 1)

- Provider interface (`src/lib/providers/types.ts`), Gemini provider (`src/lib/providers/gemini.ts`), and provider registry (`src/lib/providers/index.ts`).
- `POST /api/translate` endpoint with input validation, missing-key handling (`503`), and clean error responses.
- Minimal UI to verify the end-to-end API ping.
