import { GoogleGenAI, ThinkingLevel, type Content } from "@google/genai";
import { buildTranslationPrompt } from "../prompts";
import {
  ProviderConfigError,
  type TranslateRequest,
  type TranslateResult,
  type TranslatorProvider,
} from "./types";

const DEFAULT_MODEL = "gemini-3.5-flash-lite";
const PLACEHOLDER_API_KEY = "your_google_ai_studio_api_key_here";

export class GeminiProvider implements TranslatorProvider {
  readonly name = "gemini" as const;

  private getApiKey(): string {
    return process.env.GEMINI_API_KEY?.trim() ?? "";
  }

  isConfigured(): boolean {
    const apiKey = this.getApiKey();
    return Boolean(apiKey) && apiKey !== PLACEHOLDER_API_KEY;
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
    const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;
    const ai = new GoogleGenAI({ apiKey });
    const payload = buildTranslationPrompt(req);

    const contents: Content[] = [
      ...payload.fewShot.flatMap<Content>((pair) => [
        { role: "user", parts: [{ text: pair.input }] },
        { role: "model", parts: [{ text: pair.output }] },
      ]),
      { role: "user", parts: [{ text: payload.userMessage }] },
    ];

    const response = await ai.models.generateContent({
      model,
      contents,
      config: {
        systemInstruction: payload.systemInstruction,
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
}
