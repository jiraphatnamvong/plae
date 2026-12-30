import type { Language } from "./providers/types";

export interface DiffSegment {
  type: "equal" | "removed" | "added";
  text: string;
}

const MAX_LCS_TOKENS = 600;

function tokenizeForDiff(text: string, lang: Language): string[] {
  if (!text) {
    return [];
  }

  if (
    lang === "th" &&
    typeof Intl !== "undefined" &&
    typeof Intl.Segmenter === "function"
  ) {
    try {
      const segmenter = new Intl.Segmenter("th", { granularity: "word" });
      const tokens: string[] = [];
      for (const part of segmenter.segment(text)) {
        tokens.push(part.segment);
      }
      return tokens;
    } catch {
      // Fall back to regex tokenization below.
    }
  }

  // Split into whitespace runs, word tokens (incl. apostrophes/hyphens), or individual punctuation/symbols.
  return text.match(/\s+|[A-Za-z0-9]+(?:['’\-][A-Za-z0-9]+)*|[^\sA-Za-z0-9]/g) ?? [text];
}

function mergeSegments(raw: DiffSegment[]): DiffSegment[] {
  const merged: DiffSegment[] = [];
  for (const seg of raw) {
    if (!seg.text) {
      continue;
    }
    const prev = merged[merged.length - 1];
    if (prev && prev.type === seg.type) {
      prev.text += seg.text;
    } else {
      merged.push({ ...seg });
    }
  }
  return merged;
}

function lcsDiff(a: string[], b: string[]): DiffSegment[] {
  const n = a.length;
  const m = b.length;

  // Trim common prefix and suffix to keep DP matrix small.
  let start = 0;
  while (start < n && start < m && a[start] === b[start]) {
    start += 1;
  }

  let endA = n - 1;
  let endB = m - 1;
  while (endA >= start && endB >= start && a[endA] === b[endB]) {
    endA -= 1;
    endB -= 1;
  }

  const prefix: DiffSegment[] =
    start > 0 ? [{ type: "equal", text: a.slice(0, start).join("") }] : [];
  const suffix: DiffSegment[] =
    endA < n - 1 ? [{ type: "equal", text: a.slice(endA + 1).join("") }] : [];

  const midA = a.slice(start, endA + 1);
  const midB = b.slice(start, endB + 1);
  const la = midA.length;
  const lb = midB.length;

  if (la === 0 && lb === 0) {
    return mergeSegments([...prefix, ...suffix]);
  }
  if (la === 0) {
    return mergeSegments([
      ...prefix,
      { type: "added", text: midB.join("") },
      ...suffix,
    ]);
  }
  if (lb === 0) {
    return mergeSegments([
      ...prefix,
      { type: "removed", text: midA.join("") },
      ...suffix,
    ]);
  }

  // Flat Int32Array LCS table for fast, low-memory backtracking.
  const cols = lb + 1;
  const dp = new Int32Array((la + 1) * cols);

  for (let i = la - 1; i >= 0; i -= 1) {
    const rowOffset = i * cols;
    const nextRowOffset = (i + 1) * cols;
    for (let j = lb - 1; j >= 0; j -= 1) {
      if (midA[i] === midB[j]) {
        dp[rowOffset + j] = dp[nextRowOffset + j + 1] + 1;
      } else {
        const down = dp[nextRowOffset + j];
        const right = dp[rowOffset + j + 1];
        dp[rowOffset + j] = down >= right ? down : right;
      }
    }
  }

  const midSegments: DiffSegment[] = [];
  let i = 0;
  let j = 0;
  while (i < la && j < lb) {
    if (midA[i] === midB[j]) {
      midSegments.push({ type: "equal", text: midA[i] });
      i += 1;
      j += 1;
    } else if (dp[(i + 1) * cols + j] >= dp[i * cols + (j + 1)]) {
      midSegments.push({ type: "removed", text: midA[i] });
      i += 1;
    } else {
      midSegments.push({ type: "added", text: midB[j] });
      j += 1;
    }
  }
  while (i < la) {
    midSegments.push({ type: "removed", text: midA[i] });
    i += 1;
  }
  while (j < lb) {
    midSegments.push({ type: "added", text: midB[j] });
    j += 1;
  }

  return mergeSegments([...prefix, ...midSegments, ...suffix]);
}

export function computeInlineDiff(
  before: string,
  after: string,
  lang: Language,
): DiffSegment[] {
  const cleanBefore = before.trim();
  const cleanAfter = after.trim();
  if (cleanBefore === cleanAfter) {
    return cleanAfter ? [{ type: "equal", text: cleanAfter }] : [];
  }

  const tokensA = tokenizeForDiff(cleanBefore, lang);
  const tokensB = tokenizeForDiff(cleanAfter, lang);

  if (tokensA.length > MAX_LCS_TOKENS || tokensB.length > MAX_LCS_TOKENS) {
    const linesA = cleanBefore.split(/(\r?\n)/);
    const linesB = cleanAfter.split(/(\r?\n)/);
    if (linesA.length <= MAX_LCS_TOKENS && linesB.length <= MAX_LCS_TOKENS) {
      return lcsDiff(linesA, linesB);
    }
    return [
      { type: "removed", text: cleanBefore },
      { type: "added", text: ` ${cleanAfter}` },
    ];
  }

  return lcsDiff(tokensA, tokensB);
}
