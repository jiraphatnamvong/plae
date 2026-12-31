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
  type ExampleSentence,
  type LearningNotesPayload,
  type PhrasingNote,
  type VocabItem,
} from "@/lib/prompts";
import { GeminiProvider } from "@/lib/providers/gemini";
import type { AppTask } from "@/lib/providers/types";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const MAX_NOTES = 4;
const MAX_VOCAB = 6;
const MAX_EXAMPLES = 4;
const MAX_COLLOCATIONS = 3;

const LEARNING_NOTES_RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    notes: {
      type: "array",
      items: {
        type: "object",
        properties: {
          phrase: { type: "string" },
          note: { type: "string" },
          tag: { type: "string" },
          thaiTip: { type: "string" },
          alternative: { type: "string" },
        },
        required: ["phrase", "note"],
      },
    },
    vocabulary: {
      type: "array",
      items: {
        type: "object",
        properties: {
          term: { type: "string" },
          pos: { type: "string" },
          meaning: { type: "string" },
          ipa: { type: "string" },
          stress: { type: "string" },
          level: { type: "string" },
          usageNote: { type: "string" },
          collocations: { type: "array", items: { type: "string" } },
        },
        required: ["term", "pos", "meaning"],
      },
    },
    examples: {
      type: "array",
      items: {
        type: "object",
        properties: {
          sentence: { type: "string" },
          translation: { type: "string" },
          context: { type: "string" },
          pattern: { type: "string" },
          note: { type: "string" },
        },
        required: ["sentence", "translation"],
      },
    },
  },
  required: ["notes", "vocabulary", "examples"],
} as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stripMarkdownFences(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenceMatch ? fenceMatch[1].trim() : trimmed;
}

function readOptionalString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function parseNotesResponse(raw: string): LearningNotesPayload {
  const cleaned = stripMarkdownFences(raw);
  const parsed: unknown = JSON.parse(cleaned);

  if (!isRecord(parsed)) {
    throw new Error("Gemini returned invalid learning notes.");
  }

  const rawNotes = parsed.notes;
  const rawVocabulary = parsed.vocabulary;
  const rawExamples = parsed.examples;
  if (
    !Array.isArray(rawNotes) &&
    !Array.isArray(rawVocabulary) &&
    !Array.isArray(rawExamples)
  ) {
    throw new Error("Gemini returned invalid learning notes.");
  }

  const notes: PhrasingNote[] = [];
  if (Array.isArray(rawNotes)) {
    for (const item of rawNotes) {
      if (notes.length >= MAX_NOTES) {
        break;
      }
      if (!isRecord(item)) {
        continue;
      }

      const phrase = readOptionalString(item.phrase);
      const note = readOptionalString(item.note);
      if (!phrase || !note) {
        continue;
      }

      const tag = readOptionalString(item.tag);
      const thaiTip = readOptionalString(item.thaiTip);
      const alternative = readOptionalString(item.alternative);

      notes.push({
        phrase,
        note,
        ...(tag ? { tag } : {}),
        ...(thaiTip ? { thaiTip } : {}),
        ...(alternative ? { alternative } : {}),
      });
    }
  }

  const vocabulary: VocabItem[] = [];
  if (Array.isArray(rawVocabulary)) {
    for (const item of rawVocabulary) {
      if (vocabulary.length >= MAX_VOCAB) {
        break;
      }
      if (!isRecord(item)) {
        continue;
      }

      const term = readOptionalString(item.term);
      const pos = readOptionalString(item.pos);
      const meaning = readOptionalString(item.meaning);
      if (!term || !pos || !meaning) {
        continue;
      }

      const ipa = readOptionalString(item.ipa);
      const stress = readOptionalString(item.stress);
      const level = readOptionalString(item.level);
      const usageNote = readOptionalString(item.usageNote);

      const collocations: string[] = [];
      if (Array.isArray(item.collocations)) {
        const seen = new Set<string>();
        for (const rawCollocation of item.collocations) {
          if (collocations.length >= MAX_COLLOCATIONS) {
            break;
          }
          if (typeof rawCollocation !== "string") {
            continue;
          }
          const trimmed = rawCollocation.trim();
          if (!trimmed) {
            continue;
          }
          const key = trimmed.toLowerCase();
          if (seen.has(key)) {
            continue;
          }
          seen.add(key);
          collocations.push(trimmed);
        }
      }

      vocabulary.push({
        term,
        pos,
        meaning,
        ...(ipa ? { ipa } : {}),
        ...(stress ? { stress } : {}),
        ...(level ? { level } : {}),
        ...(usageNote ? { usageNote } : {}),
        ...(collocations.length > 0 ? { collocations } : {}),
      });
    }
  }

  const examples: ExampleSentence[] = [];
  if (Array.isArray(rawExamples)) {
    for (const item of rawExamples) {
      if (examples.length >= MAX_EXAMPLES) {
        break;
      }
      if (!isRecord(item)) {
        continue;
      }

      const sentence = readOptionalString(item.sentence);
      const translation = readOptionalString(item.translation);
      if (!sentence || !translation) {
        continue;
      }

      const context = readOptionalString(item.context);
      const pattern = readOptionalString(item.pattern);
      const note = readOptionalString(item.note);

      examples.push({
        sentence,
        translation,
        ...(context ? { context } : {}),
        ...(pattern ? { pattern } : {}),
        ...(note ? { note } : {}),
      });
    }
  }

  return { notes, vocabulary, examples };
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
        responseJsonSchema: LEARNING_NOTES_RESPONSE_SCHEMA,
        thinkingConfig: {
          thinkingLevel: ThinkingLevel.MINIMAL,
        },
        abortSignal: request.signal,
      },
    });

    const rawText = response.text?.trim();
    if (!rawText) {
      throw new Error("Gemini returned empty learning notes.");
    }

    const { notes, vocabulary, examples } = parseNotesResponse(rawText);
    return NextResponse.json(
      {
        notes,
        vocabulary,
        examples,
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
      err instanceof Error ? err.message : "Failed to generate learning notes.";
    const message = sanitizeErrorMessage(rawMessage);
    return NextResponse.json(
      {
        error: rateLimited
          ? "Rate limit exceeded. Please wait a moment and try again."
          : message || "Failed to generate learning notes.",
      },
      rateLimited
        ? { status: 429, headers: { "Retry-After": "15" } }
        : { status: 500 },
    );
  }
}
