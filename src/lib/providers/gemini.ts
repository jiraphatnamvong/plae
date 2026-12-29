import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import type {
  Direction,
  RegisterMode,
  TranslateRequest,
  TranslateResult,
  TranslatorProvider,
} from "./types";

const DEFAULT_MODEL = "gemini-3.5-flash-lite";

function formatDirection(direction: Direction): string {
  return direction === "th-to-en" ? "Thai → English" : "English → Thai";
}

function formatMode(mode: RegisterMode): string {
  return mode === "written" ? "Written" : "Spoken";
}

function buildSystemInstruction(
  direction: Direction,
  mode: RegisterMode,
): string {
  // Step 1 placeholder prompt. Full prompt engineering and few-shot examples come in Step 2.
  return [
    `Translate the user's text from ${formatDirection(direction)}.`,
    `Register mode: ${formatMode(mode)}.`,
    "Output ONLY the translation with no preamble, explanations, or surrounding quotes.",
  ].join(" ");
}

export class GeminiProvider implements TranslatorProvider {
  readonly name = "gemini";

  async translate(req: TranslateRequest): Promise<TranslateResult> {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY is not configured.");
    }

    const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;
    const ai = new GoogleGenAI({ apiKey });

    const response = await ai.models.generateContent({
      model,
      contents: req.text,
      config: {
        systemInstruction: buildSystemInstruction(req.direction, req.mode),
        thinkingConfig: {
          thinkingLevel: ThinkingLevel.MINIMAL,
        },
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
