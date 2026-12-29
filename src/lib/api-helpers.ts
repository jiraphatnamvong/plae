import type {
  AppTask,
  Direction,
  Language,
  PoliteEnding,
  RegisterMode,
  SpokenTone,
} from "./providers/types";

export const MAX_TEXT_LENGTH = 3000;

export function isAppTask(value: unknown): value is AppTask {
  return value === "translate" || value === "grammar";
}

export function isDirection(value: unknown): value is Direction {
  return value === "th-to-en" || value === "en-to-th";
}

export function isLanguage(value: unknown): value is Language {
  return value === "th" || value === "en";
}

export function isRegisterMode(value: unknown): value is RegisterMode {
  return value === "written" || value === "spoken";
}

export function isSpokenTone(value: unknown): value is SpokenTone {
  return value === "polite" || value === "casual";
}

export function isPoliteEnding(value: unknown): value is PoliteEnding {
  return value === "neutral" || value === "krub" || value === "ka";
}

export function isAbortError(err: unknown): boolean {
  if (err instanceof Error) {
    return err.name === "AbortError";
  }
  if (typeof err === "object" && err !== null && "name" in err) {
    return (err as { name?: unknown }).name === "AbortError";
  }
  return false;
}

export function isRateLimitError(err: unknown): boolean {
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

export function sanitizeErrorMessage(raw: string): string {
  const secret = process.env.GEMINI_API_KEY?.trim();
  if (!secret) {
    return raw;
  }
  return raw.split(secret).join("[REDACTED]");
}
