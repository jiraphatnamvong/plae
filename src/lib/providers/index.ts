import { GeminiProvider } from "./gemini";
import type { TranslatorProvider } from "./types";

export function getTranslatorProvider(): TranslatorProvider {
  return new GeminiProvider();
}
