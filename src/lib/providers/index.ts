import { GeminiProvider } from "./gemini";
import type { TranslatorProvider } from "./types";

export function getTranslatorProvider(): TranslatorProvider {
  // Step 5 will add provider selection (e.g. Qwen) here.
  return new GeminiProvider();
}
