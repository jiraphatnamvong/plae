import {
  GoogleGenAI,
  ThinkingLevel,
  createPartFromBase64,
  createPartFromText,
} from "@google/genai";
import { NextResponse } from "next/server";
import {
  MAX_TEXT_LENGTH,
  isAbortError,
  isRateLimitError,
  sanitizeErrorMessage,
} from "@/lib/api-helpers";
import { GeminiProvider } from "@/lib/providers/gemini";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const MAX_BASE64_LENGTH = 3_500_000;
const ALLOWED_AUDIO_MIME_TYPES = new Set([
  "audio/webm",
  "audio/mp4",
  "audio/ogg",
  "audio/wav",
  "audio/mpeg",
  "audio/aac",
]);
const NO_SPEECH_SENTINEL = "NO_SPEECH_FOUND";

const TRANSCRIBE_SYSTEM_INSTRUCTION = [
  "You are a precise bilingual Thai-English speech transcription engine.",
  "Transcribe ONLY words that are clearly spoken in the audio, verbatim in their original language(s), including natural Thai-English code-switching (keep Thai words in Thai script and English terms in English script).",
  "Add clean punctuation where appropriate. Do NOT translate, summarize, or add speaker labels.",
  `If the audio is silent, contains only background noise, or has no clearly spoken words, do NOT guess or invent greetings or phrases—output ONLY: ${NO_SPEECH_SENTINEL}`,
  "Output ONLY the transcript (or the sentinel above) with no preamble, no surrounding quotes, and no markdown formatting.",
].join("\n");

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

export async function POST(request: Request) {
  const rl = checkRateLimit("transcribe", getClientIp(request), {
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

  const { audioBase64, mimeType } = body as Record<string, unknown>;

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
      { error: "Audio recording is too large. Please keep recordings under 60 seconds." },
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

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model,
      contents: [
        createPartFromBase64(trimmedBase64, normalizedMime),
        createPartFromText("Transcribe this speech accurately."),
      ],
      config: {
        systemInstruction: TRANSCRIBE_SYSTEM_INSTRUCTION,
        thinkingConfig: {
          thinkingLevel: ThinkingLevel.MINIMAL,
        },
        abortSignal: request.signal,
      },
    });

    const rawText = response.text?.trim() ?? "";
    if (!rawText || rawText === NO_SPEECH_SENTINEL) {
      return NextResponse.json(
        {
          text: "",
          truncated: false,
          provider: "gemini",
          model,
        },
        { status: 200 },
      );
    }

    const truncated = rawText.length > MAX_TEXT_LENGTH;
    const text = truncated ? rawText.slice(0, MAX_TEXT_LENGTH) : rawText;

    return NextResponse.json(
      {
        text,
        truncated,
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
      err instanceof Error ? err.message : "Failed to transcribe audio.";
    const message = sanitizeErrorMessage(rawMessage);
    return NextResponse.json(
      {
        error: rateLimited
          ? "Rate limit exceeded. Please wait a moment and try again."
          : message || "Failed to transcribe audio.",
      },
      rateLimited
        ? { status: 429, headers: { "Retry-After": "15" } }
        : { status: 500 },
    );
  }
}
