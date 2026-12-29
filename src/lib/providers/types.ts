export type Direction = "th-to-en" | "en-to-th";
export type RegisterMode = "written" | "spoken";
export type SpokenTone = "polite" | "casual";
export type PoliteEnding = "neutral" | "krub" | "ka";
export type ProviderId = "gemini" | "qwen";

export interface TranslateRequest {
  text: string;
  direction: Direction;
  mode: RegisterMode;
  spokenTone?: SpokenTone;
  politeEnding?: PoliteEnding;
}

export interface TranslateResult {
  translation: string;
  provider: string;
  model: string;
}

export type TranslateStreamChunk =
  | { type: "delta"; text: string }
  | { type: "done"; provider: ProviderId; model: string };

export class ProviderConfigError extends Error {
  readonly statusCode = 503;
  constructor(message: string) {
    super(message);
    this.name = "ProviderConfigError";
  }
}

export interface TranslatorProvider {
  readonly name: ProviderId;
  getModelName(): string;
  isConfigured(): boolean;
  translate(req: TranslateRequest, signal?: AbortSignal): Promise<TranslateResult>;
  translateStream(
    req: TranslateRequest,
    signal?: AbortSignal,
  ): AsyncGenerator<TranslateStreamChunk, void, void>;
}
