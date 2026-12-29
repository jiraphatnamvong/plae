import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { NextResponse } from "next/server";
import {
  MAX_TEXT_LENGTH,
  isAbortError,
  isAppTask,
  isDirection,
  isLanguage,
  isPoliteEnding,
  isRateLimitError,
  isRegisterMode,
  isSpokenTone,
  sanitizeErrorMessage,
} from "@/lib/api-helpers";
import {
  buildGrammarNotesPrompt,
  buildNotesPrompt,
  type PhrasingNote,
} from "@/lib/prompts";
import { GeminiProvider } from "@/lib/providers/gemini";
import type { AppTask } from "@/lib/providers/types";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const MAX_NOTES = 3;

function stripMarkdownFences(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenceMatch ? fenceMatch[1].trim() : trimmed;
}

function parseNotesResponse(raw: string): PhrasingNote[] {
  const cleaned = stripMarkdownFences(raw);
  const parsed: unknown = JSON.parse(cleaned);

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("Gemini returned invalid phrasing notes.");
  }

  const rawNotes = (parsed as { notes?: unknown }).notes;
  if (!Array.isArray(rawNotes)) {
    throw new Error("Gemini returned invalid phrasing notes.");
  }

  const notes: PhrasingNote[] = [];
  for (const item of rawNotes) {
    if (notes.length >= MAX_NOTES) {
      break;
    }
    if (typeof item !== "object" || item === null || Array.isArray(item)) {
      continue;
    }

    const record = item as Record<string, unknown>;
    const phrase =
      typeof record.phrase === "string" ? record.phrase.trim() : "";
    const note = typeof record.note === "string" ? record.note.trim() : "";
    if (!phrase || !note) {
      continue;
    }

    const alternative =
      typeof record.alternative === "string"
        ? record.alternative.trim()
        : "";

    notes.push(alternative ? { phrase, note, alternative } : { phrase, note });
  }

  return notes;
}

export async function POST(request: Request) {
  const rl = checkRateLimit("notes", getClientIp(request), {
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

  const {
    task: requestedTask,
    sourceText,
    translation,
    direction,
    language,
    mode,
    spokenTone,
    politeEnding,
  } = body as Record<string, unknown>;

  if (requestedTask !== undefined && !isAppTask(requestedTask)) {
    return NextResponse.json(
      { error: "Field 'task' must be 'translate' or 'grammar'." },
      { status: 400 },
    );
  }

  const task: AppTask = requestedTask ?? "translate";

  if (typeof sourceText !== "string") {
    return NextResponse.json(
      { error: "Field 'sourceText' must be a string." },
      { status: 400 },
    );
  }

  const trimmedSource = sourceText.trim();
  if (!trimmedSource) {
    return NextResponse.json(
      { error: "Field 'sourceText' cannot be empty." },
      { status: 400 },
    );
  }

  if (trimmedSource.length > MAX_TEXT_LENGTH) {
    return NextResponse.json(
      {
        error: `Field 'sourceText' must be at most ${MAX_TEXT_LENGTH} characters.`,
      },
      { status: 400 },
    );
  }

  if (typeof translation !== "string") {
    return NextResponse.json(
      { error: "Field 'translation' must be a string." },
      { status: 400 },
    );
  }

  const trimmedTranslation = translation.trim();
  if (!trimmedTranslation) {
    return NextResponse.json(
      { error: "Field 'translation' cannot be empty." },
      { status: 400 },
    );
  }

  if (trimmedTranslation.length > MAX_TEXT_LENGTH) {
    return NextResponse.json(
      {
        error: `Field 'translation' must be at most ${MAX_TEXT_LENGTH} characters.`,
      },
      { status: 400 },
    );
  }

  if (task === "translate") {
    if (!isDirection(direction)) {
      return NextResponse.json(
        { error: "Field 'direction' must be 'th-to-en' or 'en-to-th'." },
        { status: 400 },
      );
    }
  } else if (!isLanguage(language)) {
    return NextResponse.json(
      { error: "Field 'language' must be 'th' or 'en'." },
      { status: 400 },
    );
  }

  if (!isRegisterMode(mode)) {
    return NextResponse.json(
      { error: "Field 'mode' must be 'written' or 'spoken'." },
      { status: 400 },
    );
  }

  if (spokenTone !== undefined && !isSpokenTone(spokenTone)) {
    return NextResponse.json(
      { error: "Field 'spokenTone' must be 'polite' or 'casual'." },
      { status: 400 },
    );
  }

  if (politeEnding !== undefined && !isPoliteEnding(politeEnding)) {
    return NextResponse.json(
      { error: "Field 'politeEnding' must be 'neutral', 'krub', or 'ka'." },
      { status: 400 },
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
    task === "grammar"
      ? buildGrammarNotesPrompt({
          sourceText: trimmedSource,
          correctedText: trimmedTranslation,
          language: language as "th" | "en",
          mode,
          ...(spokenTone !== undefined ? { spokenTone } : {}),
          ...(politeEnding !== undefined ? { politeEnding } : {}),
        })
      : buildNotesPrompt({
          sourceText: trimmedSource,
          translation: trimmedTranslation,
          direction: direction as "th-to-en" | "en-to-th",
          mode,
          ...(spokenTone !== undefined ? { spokenTone } : {}),
          ...(politeEnding !== undefined ? { politeEnding } : {}),
        });

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model,
      contents: userMessage,
      config: {
        systemInstruction,
        responseMimeType: "application/json",
        thinkingConfig: {
          thinkingLevel: ThinkingLevel.MINIMAL,
        },
        abortSignal: request.signal,
      },
    });

    const rawText = response.text?.trim();
    if (!rawText) {
      throw new Error("Gemini returned empty phrasing notes.");
    }

    const notes = parseNotesResponse(rawText);
    return NextResponse.json(
      {
        notes,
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
      err instanceof Error ? err.message : "Failed to generate phrasing notes.";
    const message = sanitizeErrorMessage(rawMessage);
    return NextResponse.json(
      {
        error: rateLimited
          ? "Rate limit exceeded. Please wait a moment and try again."
          : message || "Failed to generate phrasing notes.",
      },
      rateLimited
        ? { status: 429, headers: { "Retry-After": "15" } }
        : { status: 500 },
    );
  }
}
