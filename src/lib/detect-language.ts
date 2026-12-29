import type { Direction, Language } from "./providers/types";

export interface DetectionResult {
  direction: Direction | null;
  language: Language | null;
  thaiCount: number;
  latinCount: number;
}

// Thai letters, vowels, and combining marks (excludes baht symbol ฿, digits, and punctuation).
const THAI_LETTER_REGEX = /[\u0E01-\u0E3A\u0E40-\u0E4E]/g;
const LATIN_LETTER_REGEX = /[A-Za-z]/g;
const THAI_DOMINANCE_RATIO = 0.35;

export function detectDirection(text: string): DetectionResult {
  const thaiCount = text.match(THAI_LETTER_REGEX)?.length ?? 0;
  const latinCount = text.match(LATIN_LETTER_REGEX)?.length ?? 0;

  if (thaiCount === 0 && latinCount === 0) {
    return { direction: null, language: null, thaiCount: 0, latinCount: 0 };
  }

  // Thai text frequently embeds English technical terms, so a lower ratio still indicates Thai→English.
  const isThai =
    thaiCount > 0 && thaiCount >= latinCount * THAI_DOMINANCE_RATIO;
  const direction: Direction = isThai ? "th-to-en" : "en-to-th";
  const language: Language = isThai ? "th" : "en";

  return { direction, language, thaiCount, latinCount };
}
