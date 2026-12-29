import { NextResponse } from "next/server";
import { getTranslatorProvider } from "@/lib/providers";
import type { Direction, RegisterMode } from "@/lib/providers/types";

const MAX_TEXT_LENGTH = 3000;
const PLACEHOLDER_API_KEY = "your_google_ai_studio_api_key_here";

function isDirection(value: unknown): value is Direction {
  return value === "th-to-en" || value === "en-to-th";
}

function isRegisterMode(value: unknown): value is RegisterMode {
  return value === "written" || value === "spoken";
}

function isRateLimitError(err: unknown): boolean {
  if (typeof err === "object" && err !== null && "status" in err) {
    if ((err as { status?: unknown }).status === 429) {
      return true;
    }
  }
  if (err instanceof Error) {
    return (
      err.message.includes("429") ||
      err.message.includes("RESOURCE_EXHAUSTED") ||
      err.message.toLowerCase().includes("rate limit")
    );
  }
  return false;
}

function sanitizeErrorMessage(raw: string, apiKey: string): string {
  if (!apiKey) return raw;
  return raw.split(apiKey).join("[REDACTED]");
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (typeof body !== "object" || body === null) {
    return NextResponse.json(
      { error: "Request body must be a JSON object." },
      { status: 400 },
    );
  }

  const { text, direction, mode } = body as Record<string, unknown>;

  if (typeof text !== "string") {
    return NextResponse.json(
      { error: "Field 'text' must be a string." },
      { status: 400 },
    );
  }

  const trimmedText = text.trim();
  if (!trimmedText) {
    return NextResponse.json(
      { error: "Field 'text' cannot be empty." },
      { status: 400 },
    );
  }

  if (trimmedText.length > MAX_TEXT_LENGTH) {
    return NextResponse.json(
      { error: `Field 'text' must be at most ${MAX_TEXT_LENGTH} characters.` },
      { status: 400 },
    );
  }

  if (!isDirection(direction)) {
    return NextResponse.json(
      { error: "Field 'direction' must be 'th-to-en' or 'en-to-th'." },
      { status: 400 },
    );
  }

  if (!isRegisterMode(mode)) {
    return NextResponse.json(
      { error: "Field 'mode' must be 'written' or 'spoken'." },
      { status: 400 },
    );
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim() ?? "";
  if (!apiKey || apiKey === PLACEHOLDER_API_KEY) {
    return NextResponse.json(
      {
        error:
          "GEMINI_API_KEY is not configured. Add it to .env.local and restart the dev server.",
      },
      { status: 503 },
    );
  }

  try {
    const provider = getTranslatorProvider();
    const result = await provider.translate({
      text: trimmedText,
      direction,
      mode,
    });
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    const rateLimited = isRateLimitError(err);
    const rawMessage =
      err instanceof Error ? err.message : "Translation request failed.";
    const message = sanitizeErrorMessage(rawMessage, apiKey);
    return NextResponse.json(
      {
        error: rateLimited
          ? "Rate limit exceeded. Please wait a moment and try again."
          : message || "Translation request failed.",
      },
      { status: rateLimited ? 429 : 500 },
    );
  }
}
