export type AppTask = "translate" | "grammar";
export type Language = "th" | "en";
export type Direction = "th-to-en" | "en-to-th";
export type RegisterMode = "written" | "spoken";
export type SpokenTone = "polite" | "casual";
export type PoliteEnding = "neutral" | "krub" | "ka";
export type ProviderId = "gemini";

export interface TranslateRequest {
  text: string;
  direction: Direction;
  mode: RegisterMode;
  spokenTone?: SpokenTone;
  politeEnding?: PoliteEnding;
}

export interface GrammarRequest {
  text: string;
  language: Language;
  mode: RegisterMode;
  spokenTone?: SpokenTone;
  politeEnding?: PoliteEnding;
}

export interface TranslateResult {
  translation: string;
  provider: string;
  model: string;
}

export interface GrammarResult {
  corrected: string;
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
  correctGrammar(
    req: GrammarRequest,
    signal?: AbortSignal,
  ): Promise<GrammarResult>;
  correctGrammarStream(
    req: GrammarRequest,
    signal?: AbortSignal,
  ): AsyncGenerator<TranslateStreamChunk, void, void>;
}
