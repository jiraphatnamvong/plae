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
const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);
const NO_TEXT_SENTINEL = "NO_TEXT_FOUND";

const OCR_SYSTEM_INSTRUCTION = [
  "You are a precise bilingual Thai-English OCR engine.",
  "Extract all readable text from the image faithfully in natural reading order.",
  "Preserve paragraph breaks, line breaks, Thai tone marks and vowels, punctuation, numbers, inline code, and URLs accurately.",
  "Do NOT translate, summarize, or comment on the text.",
  `Output ONLY the extracted text with no preamble, no surrounding quotes, and no markdown fences. If the image contains no readable text, output exactly: ${NO_TEXT_SENTINEL}`,
].join("\n");

export async function POST(request: Request) {
  const rl = checkRateLimit("extract-image", getClientIp(request), {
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

  const { imageBase64, mimeType } = body as Record<string, unknown>;

  if (typeof mimeType !== "string" || !ALLOWED_MIME_TYPES.has(mimeType)) {
    return NextResponse.json(
      { error: "Field 'mimeType' must be a supported image MIME type." },
      { status: 400 },
    );
  }

  if (typeof imageBase64 !== "string") {
    return NextResponse.json(
      { error: "Field 'imageBase64' must be a base64 string." },
      { status: 400 },
    );
  }

  const trimmedBase64 = imageBase64.trim();
  if (!trimmedBase64) {
    return NextResponse.json(
      { error: "Field 'imageBase64' cannot be empty." },
      { status: 400 },
    );
  }

  if (trimmedBase64.length > MAX_BASE64_LENGTH) {
    return NextResponse.json(
      { error: "Image payload is too large. Please use a smaller image." },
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
        createPartFromBase64(trimmedBase64, mimeType),
        createPartFromText("Extract all readable text from this image."),
      ],
      config: {
        systemInstruction: OCR_SYSTEM_INSTRUCTION,
        thinkingConfig: {
          thinkingLevel: ThinkingLevel.MINIMAL,
        },
        abortSignal: request.signal,
      },
    });

    const rawText = response.text?.trim() ?? "";
    if (!rawText || rawText === NO_TEXT_SENTINEL) {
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
      err instanceof Error ? err.message : "Failed to extract text from image.";
    const message = sanitizeErrorMessage(rawMessage);
    return NextResponse.json(
      {
        error: rateLimited
          ? "Rate limit exceeded. Please wait a moment and try again."
          : message || "Failed to extract text from image.",
      },
      rateLimited
        ? { status: 429, headers: { "Retry-After": "15" } }
        : { status: 500 },
    );
  }
}
