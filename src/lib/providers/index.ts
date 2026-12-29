import { GeminiProvider } from "./gemini";
import { QwenProvider } from "./qwen";
import type { ProviderId, TranslatorProvider } from "./types";

export interface ProviderStatus {
  id: ProviderId;
  label: string;
  model: string;
  configured: boolean;
}

export function getTranslatorProvider(
  id: ProviderId = "gemini",
): TranslatorProvider {
  if (id === "qwen") {
    return new QwenProvider();
  }
  return new GeminiProvider();
}

export function getProvidersStatus(): ProviderStatus[] {
  const gemini = new GeminiProvider();
  const qwen = new QwenProvider();

  return [
    {
      id: "gemini",
      label: "Gemini",
      model: gemini.getModelName(),
      configured: gemini.isConfigured(),
    },
    {
      id: "qwen",
      label: "Qwen",
      model: qwen.getModelName(),
      configured: qwen.isConfigured(),
    },
  ];
}
