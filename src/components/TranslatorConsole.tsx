"use client";

import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from "react";
import { detectDirection } from "@/lib/detect-language";
import type {
  Direction,
  PoliteEnding,
  ProviderId,
  RegisterMode,
  SpokenTone,
} from "@/lib/providers/types";
import {
  AlertIcon,
  CheckIcon,
  ClearIcon,
  CopyIcon,
  SendIcon,
  StopIcon,
  SwapIcon,
} from "@/components/Icons";

const MAX_CHARS = 3000;
const NEAR_LIMIT_CHARS = 2700;
const COPY_RESET_MS = 1800;

type ConsoleStatus =
  | "idle"
  | "streaming"
  | "done"
  | "stale"
  | "stopped"
  | "error";

interface StreamMeta {
  provider: ProviderId | string;
  model: string;
}

interface RunSnapshot {
  text: string;
  direction: Direction;
  mode: RegisterMode;
  spokenTone: SpokenTone;
  politeEnding: PoliteEnding;
}

interface SamplePrompt {
  id: string;
  label: string;
  text: string;
}

const SAMPLE_PROMPTS: readonly SamplePrompt[] = [
  {
    id: "th-email",
    label: "Thai email",
    text: "เรียนคุณสมศักดิ์ ขอนำส่งรายงานความคืบหน้าโครงการประจำเดือนเพื่อโปรดพิจารณา หากมีข้อเสนอแนะเพิ่มเติมกรุณาแจ้งกลับภายในวันศุกร์นี้ครับ",
  },
  {
    id: "en-passive",
    label: "English passive",
    text: "The final report is expected to be reviewed by the committee before the deadline is extended.",
  },
  {
    id: "th-chat",
    label: "Thai chat",
    text: "เฮ้ย เย็นนี้ไปกินข้าวแถวสยามกันป่ะ เดี๋ยวเราออกจากออฟฟิศประมาณหกโมง เจอกันหน้าบีทีเอสนะ",
  },
];

function snapshotsEqual(a: RunSnapshot, b: RunSnapshot): boolean {
  if (a.text !== b.text || a.direction !== b.direction || a.mode !== b.mode) {
    return false;
  }
  if (a.mode === "spoken") {
    if (a.spokenTone !== b.spokenTone) {
      return false;
    }
    if (
      a.spokenTone === "polite" &&
      a.direction === "en-to-th" &&
      a.politeEnding !== b.politeEnding
    ) {
      return false;
    }
  }
  return true;
}

function getRegisterGuide(
  direction: Direction,
  mode: RegisterMode,
  spokenTone: SpokenTone,
  politeEnding: PoliteEnding,
): string {
  if (direction === "en-to-th") {
    if (mode === "written") {
      return "Written Thai — natural active voice, no spoken particles or ครับ/ค่ะ.";
    }
    if (spokenTone === "casual") {
      return "Spoken Thai (Casual) — relaxed everyday wording for friends or peers, without ครับ/ค่ะ.";
    }
    if (politeEnding === "krub") {
      return "Spoken Thai (Polite · ครับ) — conversational phrasing using ครับ endings where fitting.";
    }
    if (politeEnding === "ka") {
      return "Spoken Thai (Polite · ค่ะ) — conversational phrasing using ค่ะ endings where fitting.";
    }
    return "Spoken Thai (Polite · Neutral) — conversational phrasing with polite wording and no ครับ/ค่ะ.";
  }

  if (mode === "written") {
    return "Written English — natural active prose with clear structure and a neutral tone.";
  }
  if (spokenTone === "casual") {
    return "Spoken English (Casual) — relaxed everyday phrasing with natural contractions.";
  }
  return "Spoken English (Polite) — warm, conversational phrasing suitable for colleagues or clients.";
}

function getTelemetrySummary(
  direction: Direction,
  mode: RegisterMode,
  spokenTone: SpokenTone,
  politeEnding: PoliteEnding,
): string {
  const dir = direction === "th-to-en" ? "TH → EN" : "EN → TH";
  if (mode === "written") {
    return `${dir} · Written`;
  }
  const tone = spokenTone === "polite" ? "Polite" : "Casual";
  if (spokenTone === "polite" && direction === "en-to-th") {
    const ending =
      politeEnding === "krub"
        ? "ครับ"
        : politeEnding === "ka"
          ? "ค่ะ"
          : "Neutral";
    return `${dir} · Spoken · ${tone} · ${ending}`;
  }
  return `${dir} · Spoken · ${tone}`;
}

export function TranslatorConsole() {
  const [text, setText] = useState("");
  const [direction, setDirection] = useState<Direction>("th-to-en");
  const [autoDetect, setAutoDetect] = useState(true);
  const [detectedDirection, setDetectedDirection] =
    useState<Direction | null>(null);
  const [mode, setMode] = useState<RegisterMode>("written");
  const [spokenTone, setSpokenTone] = useState<SpokenTone>("polite");
  const [politeEnding, setPoliteEnding] = useState<PoliteEnding>("neutral");

  const [output, setOutput] = useState("");
  const [status, setStatus] = useState<ConsoleStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [meta, setMeta] = useState<StreamMeta | null>(null);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);
  const lastRunRef = useRef<RunSnapshot | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  function clearCopyTimer() {
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    setCopied(false);
  }

  function abortActiveStream() {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
  }

  function reconcileStatus(next: RunSnapshot) {
    if (abortControllerRef.current) {
      abortActiveStream();
      setStatus(output.length > 0 ? "stopped" : "idle");
      return;
    }
    if (
      output.length > 0 &&
      lastRunRef.current &&
      (status === "done" || status === "stale")
    ) {
      setStatus(snapshotsEqual(lastRunRef.current, next) ? "done" : "stale");
    }
  }

  function handleTextChange(event: ChangeEvent<HTMLTextAreaElement>) {
    const nextText = event.target.value;
    setText(nextText);

    let nextDirection = direction;
    if (autoDetect) {
      const detection = detectDirection(nextText);
      setDetectedDirection(detection.direction);
      if (detection.direction) {
        nextDirection = detection.direction;
        setDirection(detection.direction);
      }
    }

    reconcileStatus({
      text: nextText.trim(),
      direction: nextDirection,
      mode,
      spokenTone,
      politeEnding,
    });
  }

  function handleSampleSelect(sample: SamplePrompt) {
    abortActiveStream();
    clearCopyTimer();

    const detection = detectDirection(sample.text);
    const nextDirection = detection.direction ?? direction;

    setText(sample.text);
    setAutoDetect(true);
    setDetectedDirection(detection.direction);
    setDirection(nextDirection);
    setError(null);

    if (
      output.length > 0 &&
      lastRunRef.current &&
      (status === "done" || status === "stale")
    ) {
      setStatus(
        snapshotsEqual(lastRunRef.current, {
          text: sample.text.trim(),
          direction: nextDirection,
          mode,
          spokenTone,
          politeEnding,
        })
          ? "done"
          : "stale",
      );
    } else if (status === "streaming" || status === "error") {
      setStatus(output.length > 0 && status === "streaming" ? "stopped" : "idle");
    }

    textareaRef.current?.focus();
  }

  function handleModeChange(nextMode: RegisterMode) {
    if (nextMode === mode) {
      return;
    }
    setMode(nextMode);
    reconcileStatus({
      text: text.trim(),
      direction,
      mode: nextMode,
      spokenTone,
      politeEnding,
    });
  }

  function handleToneChange(nextTone: SpokenTone) {
    if (nextTone === spokenTone) {
      return;
    }
    setSpokenTone(nextTone);
    reconcileStatus({
      text: text.trim(),
      direction,
      mode,
      spokenTone: nextTone,
      politeEnding,
    });
  }

  function handleEndingChange(nextEnding: PoliteEnding) {
    if (nextEnding === politeEnding) {
      return;
    }
    setPoliteEnding(nextEnding);
    reconcileStatus({
      text: text.trim(),
      direction,
      mode,
      spokenTone,
      politeEnding: nextEnding,
    });
  }

  function handleSwap() {
    abortActiveStream();
    clearCopyTimer();

    const nextDirection: Direction =
      direction === "th-to-en" ? "en-to-th" : "th-to-en";
    setDirection(nextDirection);
    setAutoDetect(false);

    if (output.trim().length > 0) {
      setText(output.slice(0, MAX_CHARS));
      setOutput("");
      setMeta(null);
      setLatencyMs(null);
      setError(null);
      lastRunRef.current = null;
      setStatus("idle");
      return;
    }

    if (status === "streaming") {
      setStatus("idle");
    }
  }

  function handleEnableAutoDetect() {
    abortActiveStream();
    setAutoDetect(true);
    const detection = detectDirection(text);
    setDetectedDirection(detection.direction);
    const nextDirection = detection.direction ?? direction;
    if (detection.direction) {
      setDirection(detection.direction);
    }

    if (
      output.length > 0 &&
      lastRunRef.current &&
      (status === "done" || status === "stale")
    ) {
      setStatus(
        snapshotsEqual(lastRunRef.current, {
          text: text.trim(),
          direction: nextDirection,
          mode,
          spokenTone,
          politeEnding,
        })
          ? "done"
          : "stale",
      );
    } else if (status === "streaming") {
      setStatus(output.length > 0 ? "stopped" : "idle");
    }
  }

  function handleClear() {
    abortActiveStream();
    clearCopyTimer();
    setText("");
    setOutput("");
    setError(null);
    setMeta(null);
    setLatencyMs(null);
    setDetectedDirection(null);
    setAutoDetect(true);
    lastRunRef.current = null;
    setStatus("idle");
    textareaRef.current?.focus();
  }

  function handleStop() {
    if (!abortControllerRef.current) {
      return;
    }
    abortActiveStream();
    setStatus("stopped");
  }

  async function handleCopy() {
    if (!output || !navigator.clipboard) {
      return;
    }
    try {
      await navigator.clipboard.writeText(output);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      setCopied(true);
      copyTimerRef.current = window.setTimeout(() => {
        setCopied(false);
        copyTimerRef.current = null;
      }, COPY_RESET_MS);
    } catch {
      setCopied(false);
    }
  }

  function handleTextareaKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (
      (event.ctrlKey || event.metaKey) &&
      event.key === "Enter" &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      void handleTranslate();
    }
  }

  async function handleTranslate() {
    const trimmed = text.trim();
    if (!trimmed) {
      return;
    }

    abortActiveStream();
    clearCopyTimer();

    const controller = new AbortController();
    abortControllerRef.current = controller;

    const snapshot: RunSnapshot = {
      text: trimmed,
      direction,
      mode,
      spokenTone,
      politeEnding,
    };

    const payload: {
      text: string;
      direction: Direction;
      mode: RegisterMode;
      spokenTone?: SpokenTone;
      politeEnding?: PoliteEnding;
      stream: true;
    } = {
      text: trimmed,
      direction,
      mode,
      stream: true,
    };

    if (mode === "spoken") {
      payload.spokenTone = spokenTone;
      if (spokenTone === "polite" && direction === "en-to-th") {
        payload.politeEnding = politeEnding;
      }
    }

    setError(null);
    setOutput("");
    setMeta(null);
    setLatencyMs(null);
    setStatus("streaming");

    let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
    let shouldCancelReader = false;

    try {
      const response = await fetch("/api/translate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/x-ndjson",
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (!response.ok) {
        let message = `Request failed (${response.status}${
          response.statusText ? ` ${response.statusText}` : ""
        }).`;
        const contentType = response.headers.get("content-type") ?? "";
        if (contentType.includes("application/json")) {
          try {
            const data = (await response.json()) as { error?: unknown };
            if (typeof data.error === "string" && data.error.trim()) {
              message = data.error;
            }
          } catch {
            // Fall back to the HTTP status message if the error body is malformed.
          }
        }
        if (abortControllerRef.current === controller) {
          setError(message);
          setStatus("error");
        }
        return;
      }

      if (!response.body) {
        if (abortControllerRef.current === controller) {
          setError("The server returned an empty response stream.");
          setStatus("error");
        }
        return;
      }

      reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let accumulated = "";
      let receivedDone = false;

      const handleLine = (rawLine: string): boolean => {
        const line = rawLine.trim();
        if (!line) {
          return true;
        }
        const parsed = JSON.parse(line) as Record<string, unknown>;
        const type = parsed.type;

        if (type === "meta") {
          if (
            typeof parsed.provider === "string" &&
            typeof parsed.model === "string"
          ) {
            setMeta({ provider: parsed.provider, model: parsed.model });
          }
          return true;
        }

        if (type === "delta") {
          if (typeof parsed.text === "string") {
            accumulated += parsed.text;
            setOutput(accumulated);
          }
          return true;
        }

        if (type === "done") {
          receivedDone = true;
          if (
            typeof parsed.provider === "string" &&
            typeof parsed.model === "string"
          ) {
            setMeta({ provider: parsed.provider, model: parsed.model });
          }
          if (typeof parsed.latencyMs === "number") {
            setLatencyMs(parsed.latencyMs);
          }
          lastRunRef.current = snapshot;
          setStatus("done");
          return true;
        }

        if (type === "error") {
          const baseMessage =
            typeof parsed.error === "string" && parsed.error.trim()
              ? parsed.error
              : "Translation failed. Please try again.";
          const message =
            parsed.rateLimited === true &&
            !baseMessage.toLowerCase().includes("wait")
              ? `${baseMessage} Please wait a moment and try again.`
              : baseMessage;
          setError(message);
          setStatus("error");
          return false;
        }

        return true;
      };

      while (true) {
        const { value, done } = await reader.read();
        if (controller.signal.aborted || abortControllerRef.current !== controller) {
          shouldCancelReader = true;
          return;
        }
        if (done) {
          break;
        }
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!handleLine(line)) {
            shouldCancelReader = true;
            return;
          }
        }
      }

      buffer += decoder.decode();
      if (
        buffer.trim() &&
        !controller.signal.aborted &&
        abortControllerRef.current === controller
      ) {
        if (!handleLine(buffer)) {
          return;
        }
      }

      if (
        !receivedDone &&
        !controller.signal.aborted &&
        abortControllerRef.current === controller
      ) {
        if (accumulated.length > 0) {
          lastRunRef.current = snapshot;
          setStatus("done");
        } else {
          setError(
            "The stream ended before returning a translation. Please try again.",
          );
          setStatus("error");
        }
      }
    } catch (err) {
      if (
        controller.signal.aborted ||
        abortControllerRef.current !== controller
      ) {
        return;
      }
      const message =
        err instanceof SyntaxError
          ? "Received an unreadable response from the translation stream."
          : "Could not reach /api/translate. Check your connection and try again.";
      setError(message);
      setStatus("error");
    } finally {
      if (reader) {
        if (shouldCancelReader) {
          await reader.cancel().catch(() => undefined);
        }
        reader.releaseLock();
      }
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  }

  const sourceLangLabel = direction === "th-to-en" ? "Thai" : "English";
  const targetLangLabel = direction === "en-to-th" ? "Thai" : "English";
  const isNearLimit = text.length >= NEAR_LIMIT_CHARS;
  const showEndingControl =
    mode === "spoken" && spokenTone === "polite" && direction === "en-to-th";

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--bg-frame)]">
      <div className="mx-auto flex w-full max-w-[1360px] flex-1 flex-col border-[var(--hairline)] bg-[var(--bg-surface)] lg:border-x">
        {/* Top console bar */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--hairline)] bg-[var(--bg-rail)] px-4 py-2.5 lg:px-6">
          <h1 className="flex shrink-0 items-baseline gap-2 text-base font-semibold tracking-tight text-[var(--ink-primary)]">
            <span>Plae</span>
            <span
              lang="th"
              className="text-sm font-normal text-[var(--ink-secondary)]"
            >
              แปล
            </span>
          </h1>

          <div className="flex flex-wrap items-center gap-2.5">
            <div
              role="group"
              aria-label="Register mode"
              className="inline-flex items-center rounded-[4px] border border-[var(--hairline)] bg-[var(--bg-surface)] p-0.5"
            >
              <button
                type="button"
                aria-pressed={mode === "written"}
                onClick={() => handleModeChange("written")}
                className={`flex items-center gap-1.5 whitespace-nowrap rounded-[3px] px-2.5 py-1 text-xs font-medium transition-colors ${
                  mode === "written"
                    ? "bg-[var(--accent)] text-white"
                    : "text-[var(--ink-secondary)] hover:bg-[var(--bg-frame)] hover:text-[var(--ink-primary)]"
                }`}
              >
                <span>Written</span>
                <span
                  lang="th"
                  className={`hidden text-[11px] font-normal sm:inline ${
                    mode === "written" ? "text-white/85" : "text-[var(--ink-muted)]"
                  }`}
                >
                  ภาษาเขียน
                </span>
              </button>
              <button
                type="button"
                aria-pressed={mode === "spoken"}
                onClick={() => handleModeChange("spoken")}
                className={`flex items-center gap-1.5 whitespace-nowrap rounded-[3px] px-2.5 py-1 text-xs font-medium transition-colors ${
                  mode === "spoken"
                    ? "bg-[var(--accent)] text-white"
                    : "text-[var(--ink-secondary)] hover:bg-[var(--bg-frame)] hover:text-[var(--ink-primary)]"
                }`}
              >
                <span>Spoken</span>
                <span
                  lang="th"
                  className={`hidden text-[11px] font-normal sm:inline ${
                    mode === "spoken" ? "text-white/85" : "text-[var(--ink-muted)]"
                  }`}
                >
                  ภาษาพูด
                </span>
              </button>
            </div>

            {mode === "spoken" && (
              <>
                <span
                  className="hidden h-5 w-px bg-[var(--hairline)] sm:block"
                  aria-hidden="true"
                />
                <div
                  role="group"
                  aria-label="Spoken tone"
                  className="inline-flex items-center rounded-[4px] border border-[var(--hairline)] bg-[var(--bg-surface)] p-0.5"
                >
                  {(
                    [
                      ["polite", "Polite"],
                      ["casual", "Casual"],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={spokenTone === value}
                      onClick={() => handleToneChange(value)}
                      className={`whitespace-nowrap rounded-[3px] px-2.5 py-1 text-xs font-medium transition-colors ${
                        spokenTone === value
                          ? "bg-[var(--accent)] text-white"
                          : "text-[var(--ink-secondary)] hover:bg-[var(--bg-frame)] hover:text-[var(--ink-primary)]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </>
            )}

            {showEndingControl && (
              <>
                <span
                  className="hidden h-5 w-px bg-[var(--hairline)] sm:block"
                  aria-hidden="true"
                />
                <div
                  role="group"
                  aria-label="Polite ending"
                  className="inline-flex items-center rounded-[4px] border border-[var(--hairline)] bg-[var(--bg-surface)] p-0.5"
                >
                  <button
                    type="button"
                    aria-pressed={politeEnding === "neutral"}
                    onClick={() => handleEndingChange("neutral")}
                    className={`whitespace-nowrap rounded-[3px] px-2.5 py-1 text-xs font-medium transition-colors ${
                      politeEnding === "neutral"
                        ? "bg-[var(--accent)] text-white"
                        : "text-[var(--ink-secondary)] hover:bg-[var(--bg-frame)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    Neutral
                  </button>
                  <button
                    type="button"
                    lang="th"
                    aria-pressed={politeEnding === "krub"}
                    onClick={() => handleEndingChange("krub")}
                    className={`whitespace-nowrap rounded-[3px] px-2.5 py-1 text-xs font-medium transition-colors ${
                      politeEnding === "krub"
                        ? "bg-[var(--accent)] text-white"
                        : "text-[var(--ink-secondary)] hover:bg-[var(--bg-frame)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    ครับ
                  </button>
                  <button
                    type="button"
                    lang="th"
                    aria-pressed={politeEnding === "ka"}
                    onClick={() => handleEndingChange("ka")}
                    className={`whitespace-nowrap rounded-[3px] px-2.5 py-1 text-xs font-medium transition-colors ${
                      politeEnding === "ka"
                        ? "bg-[var(--accent)] text-white"
                        : "text-[var(--ink-secondary)] hover:bg-[var(--bg-frame)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    ค่ะ
                  </button>
                </div>
              </>
            )}
          </div>

          <div className="hidden w-16 shrink-0 lg:block" aria-hidden="true" />
        </header>

        {/* Dual-pane workspace */}
        <main className="grid min-h-[420px] flex-1 grid-cols-1 lg:grid-cols-2">
          {/* Source pane */}
          <section
            aria-label="Source text pane"
            className="group flex min-w-0 flex-col border-b border-[var(--hairline)] bg-[var(--bg-surface)] lg:border-r lg:border-b-0"
          >
            <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-[var(--hairline)] bg-[var(--bg-surface)] px-4 transition-colors group-focus-within:border-b-[var(--accent)] lg:px-5">
              <div className="flex min-w-0 items-center gap-2">
                <span className="text-xs font-semibold uppercase tracking-[0.06em] text-[var(--ink-primary)]">
                  {sourceLangLabel}
                </span>
                {autoDetect && detectedDirection !== null && (
                  <span className="rounded-[3px] border border-[var(--accent-tint-border)] bg-[var(--accent-tint)] px-1.5 py-0.5 font-mono text-[11px] leading-none text-[var(--accent)]">
                    Auto
                  </span>
                )}
                {!autoDetect && (
                  <button
                    type="button"
                    onClick={handleEnableAutoDetect}
                    title="Re-enable automatic language detection"
                    className="rounded-[3px] border border-[var(--hairline)] bg-[var(--bg-rail)] px-1.5 py-0.5 font-mono text-[11px] leading-none text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-frame)] hover:text-[var(--ink-primary)]"
                  >
                    Auto off
                  </button>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {text.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClear}
                    className="inline-flex items-center gap-1 rounded-[3px] px-2 py-1 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-frame)] hover:text-[var(--ink-primary)]"
                  >
                    <ClearIcon className="h-3.5 w-3.5" />
                    <span>Clear</span>
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Swap languages"
                  title="Swap languages"
                  onClick={handleSwap}
                  className="inline-flex items-center gap-1.5 rounded-[3px] border border-[var(--hairline)] px-2 py-1 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-frame)] hover:text-[var(--ink-primary)]"
                >
                  <SwapIcon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Swap</span>
                </button>
              </div>
            </div>

            <textarea
              ref={textareaRef}
              id="source-text"
              aria-label="Source text"
              lang={direction === "th-to-en" ? "th" : "en"}
              maxLength={MAX_CHARS}
              spellCheck={false}
              value={text}
              onChange={handleTextChange}
              onKeyDown={handleTextareaKeyDown}
              placeholder={
                direction === "th-to-en"
                  ? "Type or paste Thai text…"
                  : "Type or paste English text…"
              }
              className="min-h-[220px] w-full flex-1 resize-none bg-transparent px-4 py-4 text-[17px] leading-[1.78] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none lg:min-h-[340px] lg:px-5"
            />

            {text.trim() === "" && (
              <div className="flex flex-wrap items-center gap-2 px-4 pb-3 lg:px-5">
                <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                  Try:
                </span>
                {SAMPLE_PROMPTS.map((sample) => (
                  <button
                    key={sample.id}
                    type="button"
                    onClick={() => handleSampleSelect(sample)}
                    className="rounded-[4px] border border-[var(--hairline)] bg-[var(--bg-frame)] px-2.5 py-1 text-xs text-[var(--ink-secondary)] transition-colors hover:border-[var(--accent-tint-border)] hover:bg-[var(--accent-tint)] hover:text-[var(--accent)]"
                  >
                    {sample.label}
                  </button>
                ))}
              </div>
            )}

            <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-t border-[var(--hairline)] px-4 font-mono text-xs tabular-nums text-[var(--ink-secondary)] lg:px-5">
              <span
                className={
                  isNearLimit
                    ? "rounded-[3px] border border-[var(--warning-border)] bg-[var(--warning-bg)] px-1.5 py-0.5 text-[var(--warning)]"
                    : undefined
                }
              >
                {text.length.toLocaleString()} / {MAX_CHARS.toLocaleString()}
              </span>
              <span className="text-[var(--ink-muted)]">
                <kbd className="rounded-[3px] border border-[var(--hairline)] bg-[var(--bg-frame)] px-1 py-0.5 font-mono text-[11px] text-[var(--ink-secondary)]">
                  Ctrl
                </kbd>
                +
                <kbd className="rounded-[3px] border border-[var(--hairline)] bg-[var(--bg-frame)] px-1 py-0.5 font-mono text-[11px] text-[var(--ink-secondary)]">
                  Enter
                </kbd>{" "}
                to translate
              </span>
            </div>
          </section>

          {/* Target pane */}
          <section
            aria-label="Translation output pane"
            className="flex min-w-0 flex-col bg-[var(--bg-surface)]"
          >
            <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-[var(--hairline)] px-4 lg:px-5">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="text-xs font-semibold uppercase tracking-[0.06em] text-[var(--ink-primary)]">
                  {targetLangLabel}
                </span>
                <span
                  className="h-3.5 w-px bg-[var(--hairline)]"
                  aria-hidden="true"
                />
                <StatusIndicator status={status} />
              </div>

              <button
                type="button"
                disabled={!output}
                aria-label={
                  copied ? "Copied translation" : "Copy translation"
                }
                onClick={() => void handleCopy()}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-[3px] border px-2 py-1 text-xs font-medium transition-colors ${
                  copied
                    ? "border-[var(--accent-tint-border)] bg-[var(--accent-tint)] text-[var(--accent)]"
                    : "border-[var(--hairline)] text-[var(--ink-secondary)] hover:bg-[var(--bg-frame)] hover:text-[var(--ink-primary)] disabled:cursor-not-allowed disabled:text-[var(--ink-muted)] disabled:opacity-50 disabled:hover:bg-transparent disabled:hover:text-[var(--ink-muted)]"
                }`}
              >
                {copied ? (
                  <CheckIcon className="h-3.5 w-3.5" />
                ) : (
                  <CopyIcon className="h-3.5 w-3.5" />
                )}
                <span>{copied ? "Copied" : "Copy"}</span>
              </button>
            </div>

            <div className="flex min-h-[220px] flex-1 flex-col overflow-auto px-4 py-4 lg:min-h-[340px] lg:px-5">
              {error && (
                <div
                  role="alert"
                  className="mb-3 flex items-start gap-2.5 rounded-[4px] border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3.5 py-2.5 text-sm leading-relaxed text-[var(--danger)]"
                >
                  <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" />
                  <p className="min-w-0 break-words">{error}</p>
                </div>
              )}

              <div aria-live="polite" aria-atomic="false" className="flex-1">
                {output ? (
                  <div
                    className="whitespace-pre-wrap break-words text-[17px] leading-[1.78] text-[var(--ink-primary)]"
                    lang={direction === "en-to-th" ? "th" : "en"}
                  >
                    {output}
                    {status === "streaming" && (
                      <span
                        className="stream-cursor ml-0.5 inline-block h-[1.05em] w-[2px] animate-pulse bg-[var(--accent)] align-[-0.15em]"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                ) : status === "streaming" ? (
                  <div
                    role="status"
                    aria-label="Translating"
                    className="space-y-3 pt-1.5"
                  >
                    <div className="skeleton-bar h-4 w-[82%] rounded-[3px]" />
                    <div className="skeleton-bar h-4 w-[94%] rounded-[3px]" />
                    <div className="skeleton-bar h-4 w-[58%] rounded-[3px]" />
                  </div>
                ) : !error ? (
                  <p className="max-w-md pt-0.5 text-sm leading-relaxed text-[var(--ink-muted)]">
                    {getRegisterGuide(
                      direction,
                      mode,
                      spokenTone,
                      politeEnding,
                    )}
                  </p>
                ) : null}
              </div>
            </div>
          </section>
        </main>

        {/* Action and telemetry footer */}
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--hairline)] bg-[var(--bg-rail)] px-4 py-2.5 lg:px-6">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-xs tabular-nums text-[var(--ink-secondary)]">
            {meta ? (
              <>
                <span className="truncate">
                  {meta.provider} · {meta.model}
                </span>
                {latencyMs !== null && (
                  <>
                    <span
                      className="text-[var(--hairline)]"
                      aria-hidden="true"
                    >
                      |
                    </span>
                    <span>{latencyMs.toLocaleString()} ms</span>
                  </>
                )}
              </>
            ) : (
              <span>
                {getTelemetrySummary(
                  direction,
                  mode,
                  spokenTone,
                  politeEnding,
                )}
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {status === "streaming" && (
              <button
                type="button"
                onClick={handleStop}
                className="inline-flex items-center gap-1.5 rounded-[4px] border border-[var(--hairline)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-frame)]"
              >
                <StopIcon className="h-3.5 w-3.5" />
                <span>Stop</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleTranslate()}
              disabled={!text.trim() || status === "streaming"}
              className="inline-flex items-center gap-2 rounded-[4px] bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <SendIcon className="h-3.5 w-3.5" />
              <span>Translate</span>
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}

function StatusIndicator({ status }: { status: ConsoleStatus }) {
  switch (status) {
    case "streaming":
      return (
        <span className="inline-flex items-center gap-2 whitespace-nowrap font-mono text-[11px] leading-none text-[var(--accent)]">
          <span
            className="stream-dash-line inline-block h-[2px] w-5"
            aria-hidden="true"
          />
          <span>Streaming</span>
        </span>
      );
    case "done":
      return (
        <span className="inline-flex items-center gap-2 whitespace-nowrap font-mono text-[11px] leading-none text-[var(--accent)]">
          <span
            className="inline-block h-[2px] w-5 bg-[var(--accent)]"
            aria-hidden="true"
          />
          <span>Translated</span>
        </span>
      );
    case "stale":
      return (
        <span className="inline-flex items-center gap-2 whitespace-nowrap font-mono text-[11px] leading-none text-[var(--ink-secondary)]">
          <span
            className="inline-block h-[1px] w-4 bg-[var(--ink-muted)]"
            aria-hidden="true"
          />
          <span>Settings changed</span>
        </span>
      );
    case "stopped":
      return (
        <span className="inline-flex items-center gap-2 whitespace-nowrap font-mono text-[11px] leading-none text-[var(--ink-secondary)]">
          <span
            className="inline-block w-5 border-t border-dashed border-[var(--ink-muted)]"
            aria-hidden="true"
          />
          <span>Stopped</span>
        </span>
      );
    case "error":
      return (
        <span className="inline-flex items-center gap-2 whitespace-nowrap font-mono text-[11px] leading-none text-[var(--danger)]">
          <span
            className="inline-block h-[2px] w-5 bg-[var(--danger)]"
            aria-hidden="true"
          />
          <span>Error</span>
        </span>
      );
    case "idle":
    default:
      return (
        <span className="inline-flex items-center gap-2 whitespace-nowrap font-mono text-[11px] leading-none text-[var(--ink-muted)]">
          <span
            className="inline-block h-[1px] w-4 bg-[var(--ink-muted)]/60"
            aria-hidden="true"
          />
          <span>Ready</span>
        </span>
      );
  }
}
