import { TranslatorConsole } from "@/components/TranslatorConsole";
import { getTranslatorProvider } from "@/lib/providers";

export default function HomePage() {
  const defaultModel = getTranslatorProvider().getModelName();
  return <TranslatorConsole defaultModel={defaultModel} />;
}
