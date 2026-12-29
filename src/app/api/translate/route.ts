import { NextResponse } from "next/server";
import { getTranslatorProvider } from "@/lib/providers";
import {
  ProviderConfigError,
  type Direction,
  type PoliteEnding,
  type RegisterMode,
  type SpokenTone,
  type TranslateRequest,
} from "@/lib/providers/types";

const MAX_TEXT_LENGTH = 3000;

function isDirection(value: unknown): value is Direction {
  return value === "th-to-en" || value === "en-to-th";
}

function isRegisterMode(value: unknown): value is RegisterMode {
  return value === "written" || value === "spoken";
}

function isSpokenTone(value: unknown): value is SpokenTone {
  return value === "polite" || value === "casual";
}

function isPoliteEnding(value: unknown): value is PoliteEnding {
  return value === "neutral" || value === "krub" || value === "ka";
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

function sanitizeErrorMessage(raw: string): string {
  const secrets = [
    process.env.GEMINI_API_KEY?.trim(),
    process.env.QWEN_API_KEY?.trim(),
  ].filter((secret): secret is string => Boolean(secret));

  let sanitized = raw;
  for (const secret of secrets) {
    sanitized = sanitized.split(secret).join("[REDACTED]");
  }
  return sanitized;
}

export async function POST(request: Request) {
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

  const { text, direction, mode, spokenTone, politeEnding } = body as Record<
    string,
    unknown
  >;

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

  const translateReq: TranslateRequest = {
    text: trimmedText,
    direction,
    mode,
    ...(spokenTone !== undefined ? { spokenTone } : {}),
    ...(politeEnding !== undefined ? { politeEnding } : {}),
  };

  try {
    const provider = getTranslatorProvider();
    const result = await provider.translate(translateReq, request.signal);
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof ProviderConfigError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    const rateLimited = isRateLimitError(err);
    const rawMessage =
      err instanceof Error ? err.message : "Translation request failed.";
    const message = sanitizeErrorMessage(rawMessage);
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
