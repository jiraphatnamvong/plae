import { GoogleGenAI, ThinkingLevel, type Content } from "@google/genai";
import {
  buildGrammarPrompt,
  buildTranslationPrompt,
  type PromptPayload,
} from "../prompts";
import {
  ProviderConfigError,
  type GrammarRequest,
  type GrammarResult,
  type TranslateRequest,
  type TranslateResult,
  type TranslateStreamChunk,
  type TranslatorProvider,
} from "./types";

const DEFAULT_MODEL = "gemini-3.5-flash-lite";
const PLACEHOLDER_API_KEY = "your_google_ai_studio_api_key_here";
const SHORT_INPUT_THINKING_CHARS = 60;

function pickThinkingLevel(text: string): ThinkingLevel {
  return text.trim().length <= SHORT_INPUT_THINKING_CHARS
    ? ThinkingLevel.LOW
    : ThinkingLevel.MINIMAL;
}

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

  private buildContents(payload: PromptPayload): {
    systemInstruction: string;
    contents: Content[];
  } {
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

  private async runGenerate(
    payload: PromptPayload,
    emptyErrorMessage: string,
    thinkingLevel: ThinkingLevel,
    signal?: AbortSignal,
  ): Promise<{ text: string; model: string }> {
    if (!this.isConfigured()) {
      throw new ProviderConfigError(
        "GEMINI_API_KEY is not configured. Add it to .env.local and restart the dev server.",
      );
    }

    const apiKey = this.getApiKey();
    const model = this.getModelName();
    const ai = new GoogleGenAI({ apiKey });
    const { systemInstruction, contents } = this.buildContents(payload);

    const response = await ai.models.generateContent({
      model,
      contents,
      config: {
        systemInstruction,
        thinkingConfig: {
          thinkingLevel,
        },
        ...(signal ? { abortSignal: signal } : {}),
      },
    });

    const text = response.text?.trim();
    if (!text) {
      throw new Error(emptyErrorMessage);
    }

    return { text, model };
  }

  private async *runStream(
    payload: PromptPayload,
    emptyErrorMessage: string,
    thinkingLevel: ThinkingLevel,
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
    const { systemInstruction, contents } = this.buildContents(payload);

    const stream = await ai.models.generateContentStream({
      model,
      contents,
      config: {
        systemInstruction,
        thinkingConfig: {
          thinkingLevel,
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
      throw new Error(emptyErrorMessage);
    }

    yield {
      type: "done",
      provider: this.name,
      model,
    };
  }

  async translate(
    req: TranslateRequest,
    signal?: AbortSignal,
  ): Promise<TranslateResult> {
    const { text, model } = await this.runGenerate(
      buildTranslationPrompt(req),
      "Gemini returned an empty translation.",
      pickThinkingLevel(req.text),
      signal,
    );
    return {
      translation: text,
      provider: this.name,
      model,
    };
  }

  async *translateStream(
    req: TranslateRequest,
    signal?: AbortSignal,
  ): AsyncGenerator<TranslateStreamChunk, void, void> {
    yield* this.runStream(
      buildTranslationPrompt(req),
      "Gemini returned an empty translation.",
      pickThinkingLevel(req.text),
      signal,
    );
  }

  async correctGrammar(
    req: GrammarRequest,
    signal?: AbortSignal,
  ): Promise<GrammarResult> {
    const { text, model } = await this.runGenerate(
      buildGrammarPrompt(req),
      "Gemini returned an empty grammar correction.",
      pickThinkingLevel(req.text),
      signal,
    );
    return {
      corrected: text,
      provider: this.name,
      model,
    };
  }

  async *correctGrammarStream(
    req: GrammarRequest,
    signal?: AbortSignal,
  ): AsyncGenerator<TranslateStreamChunk, void, void> {
    yield* this.runStream(
      buildGrammarPrompt(req),
      "Gemini returned an empty grammar correction.",
      pickThinkingLevel(req.text),
      signal,
    );
  }
}
