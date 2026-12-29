---
title: "TH-EN Natural Translator — Research and Build Plan"
source: "Initial research session, Gemini API and Alibaba Cloud Model Studio docs, and Step 1 scaffold"
date: 2026-12-29
type: plan
---

# TH-EN Natural Translator — Research and Build Plan

*Side project · plan · 29 Dec 2026*

**In short**

- Build a personal Thai ↔ English web translator with two register modes: **Written** (ภาษาเขียน) and **Spoken** (ภาษาพูด).
- Stack matches existing repos: Next.js 16.5.1, React 19.3.1, TypeScript 5.9.3, Tailwind CSS 4.3.5, and `@google/genai` 3.12.0, deployed later to Vercel Singapore (`sin1`).
- Start with `gemini-3.5-flash-lite` behind a server-side `POST /api/translate` proxy and a `TranslatorProvider` interface; add `qwen-flash` or `qwen-plus` in Step 5. Avoid `qwen-mt-*` because those models drop `system` messages.
- Step 1 (skeleton and API route) is built and passes typecheck and production build. Live Gemini ping waits on `GEMINI_API_KEY` in `.env.local`, and Step 2 (prompt craft and golden test set) is next.

## Goal and scope

The goal is a lightweight web app for natural Thai ↔ English translation powered by an LLM API, built step-by-step together. Literal word-for-word machine translation flattens register differences, so the app centers on two explicit modes:

- **Written (ภาษาเขียน):** polished prose, documentation, and emails with no spoken particles or `ครับ/ค่ะ`.
- **Spoken (ภาษาพูด):** everyday speech with natural contractions, idioms, pronouns, and sentence-final particles.

Repository location is `D:\dev\work\project\th-en-translator` (git initialized, no commits yet).

**Assumed.** No login or database is included in v1; local browser history in `localStorage` covers personal use, with Vercel Singapore (`sin1`) deployment reserved for Step 6.

## Stack and architecture

The stack matches the user's other repos (`KhuenJai`, `eisenhower-note`, `portfolio-website`, `linktree`) so tooling and deployment patterns stay familiar.

| Layer | Choice | Notes |
| --- | --- | --- |
| Framework | Next.js 16.5.1 | App Router, `src/` directory, `@/*` path alias |
| UI | React 19.3.1 | Client UI paired with server Route Handler |
| Language | TypeScript 5.9.3 | `strict: true` |
| Styling | Tailwind CSS 4.3.5 | `@tailwindcss/postcss` |
| LLM SDK | `@google/genai` 3.12.0 | Replaces deprecated `@google/generative-ai` |
| Package manager | npm | `package-lock.json` |
| Hosting target | Vercel (`sin1`) | Singapore region configured in `vercel.json` |

The browser never calls Gemini or Qwen directly. A Next.js Route Handler (`POST /api/translate`) proxies every request so API keys remain in server environment variables (`.env.local` locally and Vercel environment settings in production).

```mermaid
flowchart LR
    UI["Browser UI (React Client)"] -->|"POST /api/translate"| API["Next.js API Proxy (Route Handler)"]
    API --> Adapter["TranslatorProvider Adapter (src/lib/providers)"]
    Adapter -->|"v1 default"| Gemini["Gemini API (gemini-3.5-flash-lite)"]
    Adapter -->|"Step 5 optional"| Qwen["Qwen API (OpenAI-compatible endpoint)"]
```

The `TranslatorProvider` interface in `src/lib/providers/types.ts` decouples the API route and UI from any specific vendor. Adding Qwen in Step 5 requires one new adapter file and a small registry update rather than rewriting route handlers.

**Trade-off.** Routing traffic through Next.js adds one short server hop in `sin1`, but keeps API keys off the client and gives one place for validation, rate limiting, and provider switching.

**Watch-out.** On this Windows machine, `npm.ps1` is blocked by PowerShell execution policy. Run `npm.cmd` and `npx.cmd` instead of bare `npm` or `npx` in PowerShell.

## LLM provider research

Provider details, pricing, and deprecation notes below were verified on 29 Dec 2026.

| Provider and model | Role | Price per 1M tokens (in / out) | Register control | Status |
| --- | --- | --- | --- | --- |
| Gemini `gemini-3.5-flash-lite` | v1 pick | \$0.30 / \$2.50 (paid); Free tier available | Full `system` instruction | Active |
| Gemini `gemini-2.5-flash` | Do not target | Auto-routes to `gemini-3.5-flash-lite` | Full `system` instruction | Deprecated 1 Dec 2026 |
| Qwen `qwen-flash` | Step 5 option | approx \$0.05–\$0.15 / \$0.40–\$0.47 | Full `system` instruction | Active |
| Qwen `qwen-plus` | Step 5 option | approx \$0.26–\$0.40 / \$0.78–\$1.60 | Full `system` instruction | Active |
| Qwen-MT `qwen-mt-flash` | Avoid | \$0.16 / \$0.49 | No `system` message | Active |
| Qwen-MT `qwen-mt-plus` | Avoid | \$2.46 / \$7.37 | No `system` message | Active |
| Qwen-MT `qwen-mt-turbo` | Avoid | — | No `system` message | Retired |

### Gemini (v1 default)

Use `gemini-3.5-flash-lite` through the `@google/genai` SDK; the older `@google/generative-ai` package is deprecated. Google deprecated `gemini-2.5-flash` on 1 Dec 2026 and auto-routes its traffic to `gemini-3.5-flash-lite`.

A Free tier is available in Google AI Studio without a credit card, while the paid tier costs \$0.30 input / \$2.50 output per 1M tokens. Configure `thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL }` to keep latency low for interactive translation.

**Watch-out.** Free tier prompts may be used by Google to train models, so avoid pasting private or sensitive text while on the Free tier. In addition, `gemini-3.5-flash-lite` does not support custom `temperature`, `topP`, or `topK` parameters.

> **Gap.** Exact Free tier RPM, TPM, and RPD quotas are not published as a static table; they are shown per project in the Google AI Studio dashboard and have not yet been inspected for this account.

### Qwen general instruct models (Step 5)

Add `qwen-flash` (approx \$0.05–\$0.15 input / \$0.40–\$0.47 output per 1M tokens) or `qwen-plus` (approx \$0.26–\$0.40 input / \$0.78–\$1.60 output per 1M tokens) in Step 5 to compare quality and cost against Gemini. Both expose an OpenAI-compatible API through either Alibaba Cloud Model Studio International (`https://dashscope-intl.aliyuncs.com/compatible-mode/v1`, Singapore region, 1M free tokens per eligible model for 90 days) or OpenRouter.

**Watch-out.** Alibaba Cloud International billing requires an international-enabled Visa, Mastercard, AmEx, JCB, or PayPal account. Thai virtual cards and PromptPay-only cards often fail 3DS verification.

### Qwen-MT (avoid for this app)

Although `qwen-mt-flash` (\$0.16 in / \$0.49 out) and `qwen-mt-plus` (\$2.46 in / \$7.37 out) support Thai, they do not accept `system` messages or multi-turn chat. They accept only a single `user` message plus `extra_body.translation_options` (`source_lang`, `target_lang`, `domains`, `terms`, `tm_list`).

Without a `system` message or few-shot turns, enforcing nuanced Written vs Spoken register rules is much harder than with a general instruct LLM. Keep `qwen-mt-*` out of the provider plan unless requirements narrow to glossary-locked literal translation.

## Linguistic and prompting design

Each direction and register combination has distinct failure modes when translated literally. The table summarizes the target rules for `src/lib/prompts.ts` in Step 2.

| Direction | Register | Core rules |
| --- | --- | --- |
| TH → EN | Written | Infer omitted Thai subjects (pro-drop) from context; use natural English clause order; no slang. |
| EN → TH | Written | Prefer natural active voice over literal `ถูก...โดย` passive translationese; no `ครับ/ค่ะ` or spoken particles. |
| TH → EN | Spoken | Use contractions and everyday idioms; convey final particles (`นะ`, `เลย`, `อะ`, `ครับ/ค่ะ`) through English tone rather than dropping them. |
| EN → TH | Spoken | Use natural spoken phrasing (for example `โดน` instead of stiff `ถูก` where natural) paired with an explicit Spoken tone choice. |

An optional **Spoken tone pill** appears only in Spoken mode: *Polite* (default, with optional `ครับ`, `ค่ะ`, or neutral ending) or *Casual friend*. Giving the model that choice stops it from guessing pronouns and gender particles blindly.

Prompt hygiene rules apply across every mode:

- Put a strict anti-chattiness rule at the very top of the system instruction: "Output ONLY the translation—no preamble, no quotes".
- Include 3–5 curated few-shot pairs per direction and mode to anchor register and rhythm.
- Stream plain translation text first; fetch 1–3 phrasing or alternative notes only when the user asks (Step 5), so latency stays low and output stays clean.

## Current repo state (Step 1)

Step 1 is complete inside `D:\dev\work\project\th-en-translator\`. All core scaffolding files exist with no commits made yet.

| Path | Purpose |
| --- | --- |
| `src/lib/providers/types.ts` | Defines `Direction`, `RegisterMode`, `TranslateRequest`, `TranslateResult`, and `TranslatorProvider`. |
| `src/lib/providers/gemini.ts` | Implements `GeminiProvider` with default `gemini-3.5-flash-lite`, `ThinkingLevel.MINIMAL`, and a 3-line Step-1 placeholder system prompt. |
| `src/lib/providers/index.ts` | Exports `getTranslatorProvider()` factory. |
| `src/app/api/translate/route.ts` | `POST /api/translate` with JSON/input validation up to 3,000 chars, `503` missing-key check, `429` rate-limit detection, and API-key redaction. |
| `src/app/page.tsx`, `src/app/layout.tsx`, `src/app/globals.css` | Minimal Step-1 test form. |
| `package.json`, `tsconfig.json`, `next.config.ts`, `postcss.config.mjs` | Project config for Next.js 16.5.1, TypeScript strict mode, and Tailwind CSS 4.3.5. |
| `vercel.json` | Configures deployment region `regions: ["sin1"]`. |
| `.gitignore`, `.env.example`, `.env.local`, `README.md` | Ignores `.env*` while keeping `.env.example`; `.env.local` contains blank `GEMINI_API_KEY=`. |

Checks already passed:

- `npx.cmd tsc --noEmit` — exit 0.
- `npm.cmd run build` — exit 0.
- `git status --short` — confirmed `.env.local` is ignored.

> **Gap.** A live Gemini API response has not been verified yet because `GEMINI_API_KEY` in `.env.local` is still blank.

## Build roadmap

The app is built in six steps. Step 1 is done; Steps 2–6 are pending, owned jointly by the user and AI assistant with no fixed calendar dates yet.

1. **Step 1 — Skeleton and API Ping (Done):** Next.js scaffold, `TranslatorProvider` interface, `GeminiProvider` adapter, `POST /api/translate` proxy route, minimal test form, and verified typecheck/build. Live ping still awaits an API key.
2. **Step 2 — Prompt Craft and Golden Test Set (Next):** Replace the 3-line placeholder prompt with `src/lib/prompts.ts` covering all TH ↔ EN × Written/Spoken rules, 3–5 few-shot pairs per combination, and the Spoken tone option; create a 12-sentence golden test set to grade register accuracy.
3. **Step 3 — Two-Pane Translator UI:** Add auto-detection of Thai vs English script with a manual swap control, Written/Spoken mode switch, Spoken tone pill (Spoken mode only), copy button, character counter, and `Ctrl+Enter` shortcut.
4. **Step 4 — Streaming and Cancellation:** Stream translation chunks with `ReadableStream` from `/api/translate` and attach a client `AbortController` so switching modes or editing cancels in-flight requests cleanly.
5. **Step 5 — Notes, History, and Qwen Adapter:** Add on-demand 1–3 phrasing/alternative notes, `localStorage` history, and `src/lib/providers/qwen.ts` to compare Gemini vs Qwen (`qwen-flash` or `qwen-plus`) side by side.
6. **Step 6 — Hardening and Deploy:** Add server-side rate limiting returning `HTTP 429` with a `Retry-After` header, polish error and offline states, and deploy to Vercel `sin1`.

## Risks and open questions

- **Project name:** Keep `th-en-translator` as the folder and repository name, or rename it before creating a remote GitHub repo and Vercel project?
- **Provider tier for Steps 1–4:** Confirm staying on Gemini Free tier for Steps 1–4 (using non-sensitive test text only) before evaluating Qwen in Step 5.
- **Qwen billing path:** Decide between Alibaba Cloud Model Studio International (requires international card or PayPal passing 3DS) and OpenRouter when starting Step 5.
- **Missing key and quota check:** Populate `GEMINI_API_KEY` and record the actual project RPM/TPM/RPD limits from Google AI Studio before relying on the app daily.
- **Unverified model knobs:** Because `gemini-3.5-flash-lite` rejects custom `temperature`, `topP`, and `topK`, prompt wording and few-shot pairs carry all register control; test carefully against the 12-sentence golden test set.

## Resume in a new session

1. Read `D:\dev\work\project\th-en-translator\docs\plan.md` first for context.
2. Answer the open questions (keep or rename `th-en-translator`; confirm Gemini Free tier for Steps 1–4).
3. Put a valid `GEMINI_API_KEY` into `D:\dev\work\project\th-en-translator\.env.local`, start the dev server with `npm.cmd run dev`, and verify one live round-trip through `POST /api/translate`.
4. Note the live Free tier RPM/TPM/RPD limits shown in Google AI Studio.
5. Begin Step 2 by designing `src/lib/prompts.ts` and the 12-sentence golden test set together.
