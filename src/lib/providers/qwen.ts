import { buildTranslationPrompt } from "../prompts";
import {
  ProviderConfigError,
  type TranslateRequest,
  type TranslateResult,
  type TranslateStreamChunk,
  type TranslatorProvider,
} from "./types";

const DEFAULT_MODEL = "qwen-flash";
const DEFAULT_BASE_URL =
  "https://dashscope-intl.aliyuncs.com/compatible-mode/v1";
const PLACEHOLDER_API_KEY = "your_qwen_api_key_here";

interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

interface HttpError extends Error {
  status?: number;
}

interface OpenAIChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
  error?: {
    message?: string;
  };
}

interface OpenAIChatCompletionChunk {
  choices?: Array<{
    delta?: {
      content?: string | null;
    };
  }>;
  error?: {
    message?: string;
  };
}

function createHttpError(message: string, status: number): HttpError {
  const error: HttpError = new Error(message);
  error.status = status;
  return error;
}

async function readErrorFromResponse(response: Response): Promise<HttpError> {
  if (response.status === 429) {
    return createHttpError(
      "Qwen rate limit exceeded. Please wait a moment and try again.",
      429,
    );
  }

  let detail = "";
  try {
    const rawText = await response.text();
    if (rawText) {
      try {
        const parsed = JSON.parse(rawText) as {
          error?: { message?: unknown };
          message?: unknown;
        };
        if (typeof parsed.error?.message === "string") {
          detail = parsed.error.message.trim();
        } else if (typeof parsed.message === "string") {
          detail = parsed.message.trim();
        }
      } catch {
        detail = rawText.trim().slice(0, 300);
      }
    }
  } catch {
    // Ignore body read failures and fall back to status text.
  }

  const message = detail
    ? `Qwen request failed (${response.status}): ${detail}`
    : `Qwen request failed with HTTP ${response.status}.`;
  return createHttpError(message, response.status);
}

export class QwenProvider implements TranslatorProvider {
  readonly name = "qwen" as const;

  private getApiKey(): string {
    return process.env.QWEN_API_KEY?.trim() ?? "";
  }

  private getBaseUrl(): string {
    const baseUrl = process.env.QWEN_BASE_URL?.trim() || DEFAULT_BASE_URL;
    return baseUrl.replace(/\/+$/, "");
  }

  getModelName(): string {
    return process.env.QWEN_MODEL?.trim() || DEFAULT_MODEL;
  }

  isConfigured(): boolean {
    const apiKey = this.getApiKey();
    return Boolean(apiKey && apiKey !== PLACEHOLDER_API_KEY);
  }

  private buildMessages(req: TranslateRequest): ChatMessage[] {
    const payload = buildTranslationPrompt(req);
    return [
      { role: "system", content: payload.systemInstruction },
      ...payload.fewShot.flatMap<ChatMessage>((p) => [
        { role: "user", content: p.input },
        { role: "assistant", content: p.output },
      ]),
      { role: "user", content: payload.userMessage },
    ];
  }

  async translate(
    req: TranslateRequest,
    signal?: AbortSignal,
  ): Promise<TranslateResult> {
    if (!this.isConfigured()) {
      throw new ProviderConfigError(
        "QWEN_API_KEY is not configured. Add it to .env.local to compare Qwen.",
      );
    }

    const apiKey = this.getApiKey();
    const model = this.getModelName();
    const endpoint = `${this.getBaseUrl()}/chat/completions`;
    const messages = this.buildMessages(req);

    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        stream: false,
      }),
      signal,
    });

    if (!response.ok) {
      throw await readErrorFromResponse(response);
    }

    const data = (await response.json()) as OpenAIChatCompletionResponse;
    if (data.error?.message) {
      throw new Error(`Qwen error: ${data.error.message}`);
    }

    const translation = data.choices?.[0]?.message?.content?.trim();
    if (!translation) {
      throw new Error("Qwen returned an empty translation.");
    }

    return {
      translation,
      provider: this.name,
      model,
    };
  }

  async *translateStream(
    req: TranslateRequest,
    signal?: AbortSignal,
  ): AsyncGenerator<TranslateStreamChunk, void, void> {
    if (!this.isConfigured()) {
      throw new ProviderConfigError(
        "QWEN_API_KEY is not configured. Add it to .env.local to compare Qwen.",
      );
    }

    const apiKey = this.getApiKey();
    const model = this.getModelName();
    const endpoint = `${this.getBaseUrl()}/chat/completions`;
    const messages = this.buildMessages(req);

    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        stream: true,
      }),
      signal,
    });

    if (!response.ok) {
      throw await readErrorFromResponse(response);
    }

    if (!response.body) {
      throw new Error("Qwen returned an empty streaming response.");
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";
    let hasText = false;
    let streamDone = false;

    const processLine = (
      rawLine: string,
    ): { done: boolean; text: string | null } => {
      const line = rawLine.trim();
      if (!line.startsWith("data:")) {
        return { done: false, text: null };
      }

      const payload = line.slice(5).trim();
      if (!payload) {
        return { done: false, text: null };
      }
      if (payload === "[DONE]") {
        return { done: true, text: null };
      }

      let parsed: OpenAIChatCompletionChunk;
      try {
        parsed = JSON.parse(payload) as OpenAIChatCompletionChunk;
      } catch {
        return { done: false, text: null };
      }

      if (parsed.error?.message) {
        throw new Error(`Qwen stream error: ${parsed.error.message}`);
      }

      const delta = parsed.choices?.[0]?.delta?.content;
      if (typeof delta === "string" && delta.length > 0) {
        return { done: false, text: delta };
      }
      return { done: false, text: null };
    };

    try {
      while (!streamDone) {
        if (signal?.aborted) {
          return;
        }

        const { value, done } = await reader.read();
        if (done) {
          break;
        }

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          const result = processLine(line);
          if (result.done) {
            streamDone = true;
            break;
          }
          if (result.text !== null) {
            if (result.text.trim().length > 0) {
              hasText = true;
            }
            yield { type: "delta", text: result.text };
          }
        }
      }

      if (!streamDone) {
        buffer += decoder.decode();
        if (buffer.trim()) {
          for (const line of buffer.split(/\r?\n/)) {
            const result = processLine(line);
            if (result.done) {
              break;
            }
            if (result.text !== null) {
              if (result.text.trim().length > 0) {
                hasText = true;
              }
              yield { type: "delta", text: result.text };
            }
          }
        }
      }
    } finally {
      if (signal?.aborted) {
        await reader.cancel().catch(() => {});
      }
      reader.releaseLock();
    }

    if (signal?.aborted) {
      return;
    }

    if (!hasText) {
      throw new Error("Qwen returned an empty translation.");
    }

    yield {
      type: "done",
      provider: this.name,
      model,
    };
  }
}
