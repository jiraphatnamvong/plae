import { GoogleGenAI, ThinkingLevel, type Content } from "@google/genai";
import { buildTranslationPrompt } from "../prompts";
import {
  ProviderConfigError,
  type TranslateRequest,
  type TranslateResult,
  type TranslateStreamChunk,
  type TranslatorProvider,
} from "./types";

const DEFAULT_MODEL = "gemini-3.5-flash-lite";
const PLACEHOLDER_API_KEY = "your_google_ai_studio_api_key_here";

export class GeminiProvider implements TranslatorProvider {
  readonly name = "gemini" as const;

  private getApiKey(): string {
    return process.env.GEMINI_API_KEY?.trim() ?? "";
  }

  getModelName(): string {
    return process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;
  }

  isConfigured(): boolean {
    const apiKey = this.getApiKey();
    return Boolean(apiKey) && apiKey !== PLACEHOLDER_API_KEY;
  }

  private buildRequestPayload(req: TranslateRequest): {
    systemInstruction: string;
    contents: Content[];
  } {
    const payload = buildTranslationPrompt(req);
    const contents: Content[] = [
      ...payload.fewShot.flatMap<Content>((pair) => [
        { role: "user", parts: [{ text: pair.input }] },
        { role: "model", parts: [{ text: pair.output }] },
      ]),
      { role: "user", parts: [{ text: payload.userMessage }] },
    ];
    return {
      systemInstruction: payload.systemInstruction,
      contents,
    };
  }

  async translate(
    req: TranslateRequest,
    signal?: AbortSignal,
  ): Promise<TranslateResult> {
    if (!this.isConfigured()) {
      throw new ProviderConfigError(
        "GEMINI_API_KEY is not configured. Add it to .env.local and restart the dev server.",
      );
    }

    const apiKey = this.getApiKey();
    const model = this.getModelName();
    const ai = new GoogleGenAI({ apiKey });
    const { systemInstruction, contents } = this.buildRequestPayload(req);

    const response = await ai.models.generateContent({
      model,
      contents,
      config: {
        systemInstruction,
        thinkingConfig: {
          thinkingLevel: ThinkingLevel.MINIMAL,
        },
        ...(signal ? { abortSignal: signal } : {}),
      },
    });

    const translation = response.text?.trim();
    if (!translation) {
      throw new Error("Gemini returned an empty translation.");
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
        "GEMINI_API_KEY is not configured. Add it to .env.local and restart the dev server.",
      );
    }

    const apiKey = this.getApiKey();
    const model = this.getModelName();
    const ai = new GoogleGenAI({ apiKey });
    const { systemInstruction, contents } = this.buildRequestPayload(req);

    const stream = await ai.models.generateContentStream({
      model,
      contents,
      config: {
        systemInstruction,
        thinkingConfig: {
          thinkingLevel: ThinkingLevel.MINIMAL,
        },
        ...(signal ? { abortSignal: signal } : {}),
      },
    });

    let hasText = false;
    for await (const chunk of stream) {
      if (signal?.aborted) {
        return;
      }
      const text = chunk.text;
      if (text) {
        if (text.trim().length > 0) {
          hasText = true;
        }
        yield { type: "delta", text };
      }
    }

    if (signal?.aborted) {
      return;
    }

    if (!hasText) {
      throw new Error("Gemini returned an empty translation.");
    }

    yield {
      type: "done",
      provider: this.name,
      model,
    };
  }
}
