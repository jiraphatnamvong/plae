import { NextResponse } from "next/server";
import { getTranslatorProvider } from "@/lib/providers";
import {
  ProviderConfigError,
  type Direction,
  type PoliteEnding,
  type ProviderId,
  type RegisterMode,
  type SpokenTone,
  type TranslateRequest,
} from "@/lib/providers/types";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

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

function isProviderId(value: unknown): value is ProviderId {
  return value === "gemini" || value === "qwen";
}

function isAbortError(err: unknown): boolean {
  if (err instanceof Error) {
    return err.name === "AbortError";
  }
  if (typeof err === "object" && err !== null && "name" in err) {
    return (err as { name?: unknown }).name === "AbortError";
  }
  return false;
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
  const rl = checkRateLimit("translate", getClientIp(request), {
    limit: 20,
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
    text,
    direction,
    mode,
    spokenTone,
    politeEnding,
    stream: requestedStream,
    provider: requestedProvider,
  } = body as Record<string, unknown>;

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

  if (requestedStream !== undefined && typeof requestedStream !== "boolean") {
    return NextResponse.json(
      { error: "Field 'stream' must be a boolean." },
      { status: 400 },
    );
  }

  if (requestedProvider !== undefined && !isProviderId(requestedProvider)) {
    return NextResponse.json(
      { error: "Field 'provider' must be 'gemini' or 'qwen'." },
      { status: 400 },
    );
  }

  const providerId: ProviderId = requestedProvider ?? "gemini";

  const translateReq: TranslateRequest = {
    text: trimmedText,
    direction,
    mode,
    ...(spokenTone !== undefined ? { spokenTone } : {}),
    ...(politeEnding !== undefined ? { politeEnding } : {}),
  };

  const shouldStream =
    requestedStream === true ||
    (request.headers.get("accept")?.includes("application/x-ndjson") ?? false);

  const provider = getTranslatorProvider(providerId);

  if (shouldStream) {
    if (!provider.isConfigured()) {
      return NextResponse.json(
        {
          error: `${provider.name.toUpperCase()}_API_KEY is not configured. Add it to .env.local and restart the dev server.`,
        },
        { status: 503 },
      );
    }

    const startedAt = Date.now();
    const encoder = new TextEncoder();
    let closed = false;

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (payload: Record<string, unknown>) => {
          if (closed || request.signal.aborted) {
            return;
          }
          try {
            controller.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`));
          } catch {
            closed = true;
          }
        };

        const finish = () => {
          if (closed) {
            return;
          }
          closed = true;
          try {
            controller.close();
          } catch {
            // Stream may already be closed or canceled by the client.
          }
        };

        send({
          type: "meta",
          provider: provider.name,
          model: provider.getModelName(),
        });

        try {
          for await (const chunk of provider.translateStream(
            translateReq,
            request.signal,
          )) {
            if (closed || request.signal.aborted) {
              break;
            }
            if (chunk.type === "delta") {
              send({ type: "delta", text: chunk.text });
            } else if (chunk.type === "done") {
              send({
                type: "done",
                provider: chunk.provider,
                model: chunk.model,
                latencyMs: Date.now() - startedAt,
              });
            }
          }
        } catch (err) {
          if (!request.signal.aborted && !isAbortError(err)) {
            const rateLimited = isRateLimitError(err);
            const rawMessage =
              err instanceof Error
                ? err.message
                : "Translation request failed.";
            const message = sanitizeErrorMessage(rawMessage);
            send({
              type: "error",
              error: rateLimited
                ? "Rate limit exceeded. Please wait a moment and try again."
                : message || "Translation request failed.",
              rateLimited,
            });
          }
        } finally {
          finish();
        }
      },
      cancel() {
        closed = true;
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
      },
    });
  }

  try {
    const result = await provider.translate(translateReq, request.signal);
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (request.signal.aborted || isAbortError(err)) {
      return new Response(null, { status: 499 });
    }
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
      rateLimited
        ? { status: 429, headers: { "Retry-After": "15" } }
        : { status: 500 },
    );
  }
}
