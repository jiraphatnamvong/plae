export type Direction = "th-to-en" | "en-to-th";
export type RegisterMode = "written" | "spoken";

export interface TranslateRequest {
  text: string;
  direction: Direction;
  mode: RegisterMode;
}

export interface TranslateResult {
  translation: string;
  provider: string;
  model: string;
}

export interface TranslatorProvider {
  readonly name: string;
  translate(req: TranslateRequest): Promise<TranslateResult>;
}
