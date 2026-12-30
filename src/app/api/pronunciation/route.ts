import {
  GoogleGenAI,
  ThinkingLevel,
  createPartFromBase64,
  createPartFromText,
} from "@google/genai";
import { NextResponse } from "next/server";
import {
  isAbortError,
  isRateLimitError,
  sanitizeErrorMessage,
} from "@/lib/api-helpers";
import {
  buildPronunciationPrompt,
  type PronunciationFeedback,
  type PronunciationTip,
  type PronunciationVerdict,
} from "@/lib/prompts";
import { GeminiProvider } from "@/lib/providers/gemini";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const MAX_TARGET_TEXT_LENGTH = 600;
const MAX_BASE64_LENGTH = 2_000_000;
const MAX_TIPS = 3;

const ALLOWED_AUDIO_MIME_TYPES = new Set([
  "audio/webm",
  "audio/mp4",
  "audio/ogg",
  "audio/wav",
  "audio/mpeg",
  "audio/aac",
]);

const VALID_VERDICTS = new Set<PronunciationVerdict>([
  "clear",
  "minor_tweaks",
  "try_again",
]);

const PRONUNCIATION_RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    heard: { type: "string" },
    verdict: {
      type: "string",
      enum: ["clear", "minor_tweaks", "try_again"],
    },
    summary: { type: "string" },
    tips: {
      type: "array",
      items: {
        type: "object",
        properties: {
          word: { type: "string" },
          issue: { type: "string" },
          tip: { type: "string" },
        },
        required: ["word", "issue", "tip"],
      },
    },
  },
  required: ["heard", "verdict", "summary", "tips"],
} as const;

function normalizeAudioMimeType(raw: string): string | null {
  const base = raw.split(";")[0]?.trim().toLowerCase() ?? "";
  if (ALLOWED_AUDIO_MIME_TYPES.has(base)) {
    return base;
  }
  if (base === "audio/x-wav") {
    return "audio/wav";
  }
  if (base === "audio/mp3") {
    return "audio/mpeg";
  }
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stripMarkdownFences(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenceMatch ? fenceMatch[1].trim() : trimmed;
}

function isPronunciationVerdict(value: unknown): value is PronunciationVerdict {
  return (
    typeof value === "string" &&
    VALID_VERDICTS.has(value as PronunciationVerdict)
  );
}

function parsePronunciationResponse(raw: string): PronunciationFeedback {
  const cleaned = stripMarkdownFences(raw);
  const parsed: unknown = JSON.parse(cleaned);

  if (!isRecord(parsed)) {
    throw new Error("Gemini returned invalid pronunciation feedback.");
  }

  if (!isPronunciationVerdict(parsed.verdict)) {
    throw new Error("Gemini returned invalid pronunciation feedback.");
  }

  const summary =
    typeof parsed.summary === "string" ? parsed.summary.trim() : "";
  if (!summary) {
    throw new Error("Gemini returned invalid pronunciation feedback.");
  }

  const heard = typeof parsed.heard === "string" ? parsed.heard.trim() : "";

  const tips: PronunciationTip[] = [];
  if (Array.isArray(parsed.tips)) {
    for (const item of parsed.tips) {
      if (tips.length >= MAX_TIPS) {
        break;
      }
      if (!isRecord(item)) {
        continue;
      }

      const word = typeof item.word === "string" ? item.word.trim() : "";
      const issue = typeof item.issue === "string" ? item.issue.trim() : "";
      const tip = typeof item.tip === "string" ? item.tip.trim() : "";
      if (!word || !issue || !tip) {
        continue;
      }

      tips.push({ word, issue, tip });
    }
  }

  return {
    verdict: parsed.verdict,
    summary,
    heard,
    tips,
  };
}

export async function POST(request: Request) {
  const rl = checkRateLimit("pronunciation", getClientIp(request), {
    limit: 15,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      {
        error: `Too many requests. Please wait ${rl.retryAfterSec}s and try again.`,
        retryAfter: rl.retryAfterSec,
      },
      {
        status: 429,
        headers: { "Retry-After": String(rl.retryAfterSec) },
      },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return NextResponse.json(
      { error: "Request body must be a JSON object." },
      { status: 400 },
    );
  }

  const { targetText, mimeType, audioBase64 } = body as Record<string, unknown>;

  if (typeof targetText !== "string") {
    return NextResponse.json(
      { error: "Field 'targetText' must be a string." },
      { status: 400 },
    );
  }

  const trimmedTargetText = targetText.trim();
  if (!trimmedTargetText) {
    return NextResponse.json(
      { error: "Field 'targetText' cannot be empty." },
      { status: 400 },
    );
  }

  if (trimmedTargetText.length > MAX_TARGET_TEXT_LENGTH) {
    return NextResponse.json(
      {
        error: `Field 'targetText' must be at most ${MAX_TARGET_TEXT_LENGTH} characters.`,
      },
      { status: 400 },
    );
  }

  if (typeof mimeType !== "string") {
    return NextResponse.json(
      { error: "Field 'mimeType' must be a string." },
      { status: 400 },
    );
  }

  const normalizedMime = normalizeAudioMimeType(mimeType);
  if (!normalizedMime) {
    return NextResponse.json(
      { error: "Unsupported audio format." },
      { status: 400 },
    );
  }

  if (typeof audioBase64 !== "string") {
    return NextResponse.json(
      { error: "Field 'audioBase64' must be a base64 string." },
      { status: 400 },
    );
  }

  const trimmedBase64 = audioBase64.trim();
  if (!trimmedBase64) {
    return NextResponse.json(
      { error: "Field 'audioBase64' cannot be empty." },
      { status: 400 },
    );
  }

  if (trimmedBase64.length > MAX_BASE64_LENGTH) {
    return NextResponse.json(
      {
        error:
          "Audio recording is too large. Please keep practice recordings under 15 seconds.",
      },
      { status: 413 },
    );
  }

  const gemini = new GeminiProvider();
  if (!gemini.isConfigured()) {
    return NextResponse.json(
      {
        error:
          "GEMINI_API_KEY is not configured. Add it to .env.local and restart the dev server.",
      },
      { status: 503 },
    );
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim() ?? "";
  const model = gemini.getModelName();
  const { systemInstruction, userMessage } =
    buildPronunciationPrompt(trimmedTargetText);

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model,
      contents: [
        createPartFromBase64(trimmedBase64, normalizedMime),
        createPartFromText(userMessage),
      ],
      config: {
        systemInstruction,
        responseMimeType: "application/json",
        responseJsonSchema: PRONUNCIATION_RESPONSE_SCHEMA,
        thinkingConfig: {
          thinkingLevel: ThinkingLevel.LOW,
        },
        abortSignal: request.signal,
      },
    });

    const rawText = response.text?.trim();
    if (!rawText) {
      throw new Error("Gemini returned empty pronunciation feedback.");
    }

    const { verdict, summary, heard, tips } =
      parsePronunciationResponse(rawText);

    return NextResponse.json(
      {
        verdict,
        summary,
        heard,
        tips,
        provider: "gemini",
        model,
      },
      { status: 200 },
    );
  } catch (err) {
    if (request.signal.aborted || isAbortError(err)) {
      return new Response(null, { status: 499 });
    }
    const rateLimited = isRateLimitError(err);
    const rawMessage =
      err instanceof Error
        ? err.message
        : "Failed to evaluate pronunciation.";
    const message = sanitizeErrorMessage(rawMessage);
    return NextResponse.json(
      {
        error: rateLimited
          ? "Rate limit exceeded. Please wait a moment and try again."
          : message || "Failed to evaluate pronunciation.",
      },
      rateLimited
        ? { status: 429, headers: { "Retry-After": "15" } }
        : { status: 500 },
    );
  }
}
