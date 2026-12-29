"use client";

import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import { detectDirection } from "@/lib/detect-language";
import {
  clearHistory,
  loadHistory,
  removeHistoryEntry,
  saveHistoryEntry,
  type HistoryEntry,
} from "@/lib/history";
import type {
  Direction,
  PoliteEnding,
  ProviderId,
  RegisterMode,
  SpokenTone,
} from "@/lib/providers/types";
import { HistoryRail } from "@/components/HistoryRail";
import {
  PhrasingNotesBarControl,
  PhrasingNotesDrawer,
  PhrasingNotesShelf,
  type PhrasingNote,
} from "@/components/PhrasingNotesShelf";
import {
  AlertIcon,
  CheckIcon,
  ClearIcon,
  ClockIcon,
  ColumnsIcon,
  CopyIcon,
  SendIcon,
  StopIcon,
  SwapIcon,
  WifiOffIcon,
} from "@/components/Icons";

const MAX_CHARS = 3000;
const NEAR_LIMIT_CHARS = 2700;
const COPY_RESET_MS = 1800;
const DEFAULT_RETRY_AFTER_SEC = 15;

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

interface ProviderInfo {
  id: ProviderId;
  label: string;
  model: string;
  configured: boolean;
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

function parseRetryAfterSeconds(
  response: Response,
  bodyRetryAfter?: unknown,
): number {
  const header = response.headers.get("Retry-After");
  if (header) {
    const numeric = Number(header.trim());
    if (Number.isFinite(numeric) && numeric > 0) {
      return Math.ceil(numeric);
    }
    const parsedDate = Date.parse(header);
    if (Number.isFinite(parsedDate)) {
      const deltaSec = Math.ceil((parsedDate - Date.now()) / 1000);
      if (deltaSec > 0) {
        return deltaSec;
      }
    }
  }
  if (
    typeof bodyRetryAfter === "number" &&
    Number.isFinite(bodyRetryAfter) &&
    bodyRetryAfter > 0
  ) {
    return Math.ceil(bodyRetryAfter);
  }
  return DEFAULT_RETRY_AFTER_SEC;
}

interface StreamCallbacks {
  controller: AbortController;
  payload: {
    text: string;
    direction: Direction;
    mode: RegisterMode;
    spokenTone?: SpokenTone;
    politeEnding?: PoliteEnding;
    provider?: ProviderId;
    stream: true;
  };
  isCurrent: () => boolean;
  onMeta: (meta: StreamMeta) => void;
  onDelta: (accumulated: string) => void;
  onDone: (result: {
    translation: string;
    meta: StreamMeta | null;
    latencyMs: number | null;
  }) => void;
  onError: (message: string) => void;
  onRateLimit: (seconds: number) => void;
}

async function runTranslationStream({
  controller,
  payload,
  isCurrent,
  onMeta,
  onDelta,
  onDone,
  onError,
  onRateLimit,
}: StreamCallbacks): Promise<void> {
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
      let bodyRetryAfter: unknown;
      const contentType = response.headers.get("content-type") ?? "";
      if (contentType.includes("application/json")) {
        try {
          const data = (await response.json()) as {
            error?: unknown;
            retryAfter?: unknown;
          };
          bodyRetryAfter = data.retryAfter;
          if (typeof data.error === "string" && data.error.trim()) {
            message = data.error;
          }
        } catch {
          // Fall back to the HTTP status message if the error body is malformed.
        }
      }
      if (!isCurrent()) {
        return;
      }
      if (response.status === 429) {
        onRateLimit(parseRetryAfterSeconds(response, bodyRetryAfter));
        return;
      }
      onError(message);
      return;
    }

    if (!response.body) {
      if (isCurrent()) {
        onError("The server returned an empty response stream.");
      }
      return;
    }

    reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let accumulated = "";
    let receivedDone = false;
    let streamMeta: StreamMeta | null = null;
    let streamLatency: number | null = null;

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
          streamMeta = { provider: parsed.provider, model: parsed.model };
          onMeta(streamMeta);
        }
        return true;
      }

      if (type === "delta") {
        if (typeof parsed.text === "string") {
          accumulated += parsed.text;
          onDelta(accumulated);
        }
        return true;
      }

      if (type === "done") {
        receivedDone = true;
        if (
          typeof parsed.provider === "string" &&
          typeof parsed.model === "string"
        ) {
          streamMeta = { provider: parsed.provider, model: parsed.model };
          onMeta(streamMeta);
        }
        if (typeof parsed.latencyMs === "number") {
          streamLatency = parsed.latencyMs;
        }
        onDone({
          translation: accumulated,
          meta: streamMeta,
          latencyMs: streamLatency,
        });
        return true;
      }

      if (type === "error") {
        if (parsed.rateLimited === true) {
          const seconds =
            typeof parsed.retryAfter === "number" &&
            Number.isFinite(parsed.retryAfter) &&
            parsed.retryAfter > 0
              ? Math.ceil(parsed.retryAfter)
              : DEFAULT_RETRY_AFTER_SEC;
          onRateLimit(seconds);
          return false;
        }
        const baseMessage =
          typeof parsed.error === "string" && parsed.error.trim()
            ? parsed.error
            : "Translation failed. Please try again.";
        onError(baseMessage);
        return false;
      }

      return true;
    };

    while (true) {
      const { value, done } = await reader.read();
      if (controller.signal.aborted || !isCurrent()) {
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
    if (buffer.trim() && !controller.signal.aborted && isCurrent()) {
      if (!handleLine(buffer)) {
        return;
      }
    }

    if (!receivedDone && !controller.signal.aborted && isCurrent()) {
      if (accumulated.length > 0) {
        onDone({
          translation: accumulated,
          meta: streamMeta,
          latencyMs: streamLatency,
        });
      } else {
        onError(
          "The stream ended before returning a translation. Please try again.",
        );
      }
    }
  } catch (err) {
    if (controller.signal.aborted || !isCurrent()) {
      return;
    }
    const message =
      err instanceof SyntaxError
        ? "Received an unreadable response from the translation stream."
        : "Could not reach /api/translate. Check your connection and try again.";
    onError(message);
  } finally {
    if (reader) {
      if (shouldCancelReader) {
        await reader.cancel().catch(() => undefined);
      }
      reader.releaseLock();
    }
  }
}

export function TranslatorConsole() {
  const [text, setText] = useState("");
  const [direction, setDirection] = useState<Direction>("th-to-en");
  const [autoDetect, setAutoDetect] = useState(true);
  const [mode, setMode] = useState<RegisterMode>("written");
  const [spokenTone, setSpokenTone] = useState<SpokenTone>("polite");
  const [politeEnding, setPoliteEnding] = useState<PoliteEnding>("neutral");

  const [output, setOutput] = useState("");
  const [status, setStatus] = useState<ConsoleStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [meta, setMeta] = useState<StreamMeta | null>(null);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);

  const [qwenOutput, setQwenOutput] = useState("");
  const [qwenStatus, setQwenStatus] = useState<ConsoleStatus>("idle");
  const [qwenError, setQwenError] = useState<string | null>(null);
  const [qwenMeta, setQwenMeta] = useState<StreamMeta | null>(null);
  const [qwenLatencyMs, setQwenLatencyMs] = useState<number | null>(null);
  const [qwenCopied, setQwenCopied] = useState(false);

  const [compareMode, setCompareMode] = useState(false);
  const [providers, setProviders] = useState<ProviderInfo[] | null>(null);
  const [providersLoaded, setProvidersLoaded] = useState(false);

  const [notes, setNotes] = useState<PhrasingNote[] | null>(null);
  const [notesLoading, setNotesLoading] = useState(false);
  const [notesError, setNotesError] = useState<string | null>(null);
  const [notesOpen, setNotesOpen] = useState(false);

  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [activeHistoryId, setActiveHistoryId] = useState<string | null>(null);

  const [isOffline, setIsOffline] = useState(false);
  const [retryAfterSec, setRetryAfterSec] = useState(0);

  const abortControllerRef = useRef<AbortController | null>(null);
  const qwenAbortRef = useRef<AbortController | null>(null);
  const notesAbortRef = useRef<AbortController | null>(null);
  const lastRunRef = useRef<RunSnapshot | null>(null);
  const qwenLastRunRef = useRef<RunSnapshot | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const qwenCopyTimerRef = useRef<number | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const translateActionRef = useRef<{
    disabled: boolean;
    run: () => void;
  }>({ disabled: true, run: () => undefined });

  useEffect(() => {
    setHistory(loadHistory());
    setIsOffline(!navigator.onLine);

    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    const handleGlobalKeyDown = (event: KeyboardEvent) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        event.key === "Enter" &&
        !event.isComposing &&
        !event.repeat &&
        !translateActionRef.current.disabled
      ) {
        event.preventDefault();
        translateActionRef.current.run();
      }
    };
    window.addEventListener("keydown", handleGlobalKeyDown);

    const controller = new AbortController();
    fetch("/api/providers", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) {
          return;
        }
        const data = (await response.json()) as { providers?: unknown };
        if (Array.isArray(data.providers)) {
          const valid = data.providers.filter(
            (item): item is ProviderInfo =>
              Boolean(item) &&
              typeof item === "object" &&
              (item.id === "gemini" || item.id === "qwen") &&
              typeof item.label === "string" &&
              typeof item.model === "string" &&
              typeof item.configured === "boolean",
          );
          setProviders(valid);
        }
      })
      .catch(() => {
        // Provider discovery is best-effort; fallback labels stay active.
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setProvidersLoaded(true);
        }
      });

    return () => {
      controller.abort();
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("keydown", handleGlobalKeyDown);
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      qwenAbortRef.current?.abort();
      qwenAbortRef.current = null;
      notesAbortRef.current?.abort();
      notesAbortRef.current = null;
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      if (qwenCopyTimerRef.current !== null) {
        window.clearTimeout(qwenCopyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (retryAfterSec <= 0) {
      return;
    }
    const timer = window.setTimeout(() => {
      setRetryAfterSec((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => {
      window.clearTimeout(timer);
    };
  }, [retryAfterSec]);

  function startRetryCountdown(seconds: number) {
    const safeSeconds = Math.max(1, Math.ceil(seconds));
    setRetryAfterSec((prev) => Math.max(prev, safeSeconds));
  }

  function clearCopyTimer() {
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    setCopied(false);
  }

  function clearQwenCopyTimer() {
    if (qwenCopyTimerRef.current !== null) {
      window.clearTimeout(qwenCopyTimerRef.current);
      qwenCopyTimerRef.current = null;
    }
    setQwenCopied(false);
  }

  function abortPrimaryStream() {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
  }

  function abortQwenStream() {
    if (qwenAbortRef.current) {
      qwenAbortRef.current.abort();
      qwenAbortRef.current = null;
    }
  }

  function abortNotesRequest() {
    if (notesAbortRef.current) {
      notesAbortRef.current.abort();
      notesAbortRef.current = null;
    }
    setNotesLoading(false);
  }

  function resetNotesState() {
    abortNotesRequest();
    setNotes(null);
    setNotesError(null);
    setNotesOpen(false);
  }

  function resetQwenState() {
    abortQwenStream();
    clearQwenCopyTimer();
    setQwenOutput("");
    setQwenStatus("idle");
    setQwenError(null);
    setQwenMeta(null);
    setQwenLatencyMs(null);
    qwenLastRunRef.current = null;
  }

  function reconcileStatus(next: RunSnapshot) {
    const wasPrimaryStreaming = Boolean(abortControllerRef.current);
    const wasQwenStreaming = Boolean(qwenAbortRef.current);

    if (wasPrimaryStreaming || wasQwenStreaming) {
      if (wasPrimaryStreaming) {
        abortPrimaryStream();
        setStatus(output.length > 0 ? "stopped" : "idle");
      }
      if (wasQwenStreaming) {
        abortQwenStream();
        setQwenStatus(qwenOutput.length > 0 ? "stopped" : "idle");
      }
      return;
    }

    if (
      output.length > 0 &&
      lastRunRef.current &&
      (status === "done" || status === "stale")
    ) {
      setStatus(snapshotsEqual(lastRunRef.current, next) ? "done" : "stale");
    }

    if (
      qwenOutput.length > 0 &&
      qwenLastRunRef.current &&
      (qwenStatus === "done" || qwenStatus === "stale")
    ) {
      setQwenStatus(
        snapshotsEqual(qwenLastRunRef.current, next) ? "done" : "stale",
      );
    }
  }

  function handleTextChange(event: ChangeEvent<HTMLTextAreaElement>) {
    const nextText = event.target.value;
    setText(nextText);

    let nextDirection = direction;
    if (autoDetect) {
      const detection = detectDirection(nextText);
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
    abortPrimaryStream();
    abortQwenStream();
    abortNotesRequest();
    clearCopyTimer();
    clearQwenCopyTimer();

    const detection = detectDirection(sample.text);
    const nextDirection = detection.direction ?? direction;
    const nextSnapshot: RunSnapshot = {
      text: sample.text.trim(),
      direction: nextDirection,
      mode,
      spokenTone,
      politeEnding,
    };

    setText(sample.text);
    setAutoDetect(true);
    setDirection(nextDirection);
    setError(null);
    setQwenError(null);

    if (
      output.length > 0 &&
      lastRunRef.current &&
      (status === "done" || status === "stale")
    ) {
      setStatus(
        snapshotsEqual(lastRunRef.current, nextSnapshot) ? "done" : "stale",
      );
    } else if (status === "streaming" || status === "error") {
      setStatus(
        output.length > 0 && status === "streaming" ? "stopped" : "idle",
      );
    }

    if (
      qwenOutput.length > 0 &&
      qwenLastRunRef.current &&
      (qwenStatus === "done" || qwenStatus === "stale")
    ) {
      setQwenStatus(
        snapshotsEqual(qwenLastRunRef.current, nextSnapshot) ? "done" : "stale",
      );
    } else if (qwenStatus === "streaming" || qwenStatus === "error") {
      setQwenStatus(
        qwenOutput.length > 0 && qwenStatus === "streaming"
          ? "stopped"
          : "idle",
      );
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
    abortPrimaryStream();
    clearCopyTimer();
    resetNotesState();
    resetQwenState();
    setActiveHistoryId(null);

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
    abortPrimaryStream();
    abortQwenStream();
    setAutoDetect(true);
    const detection = detectDirection(text);
    const nextDirection = detection.direction ?? direction;
    if (detection.direction) {
      setDirection(detection.direction);
    }

    const nextSnapshot: RunSnapshot = {
      text: text.trim(),
      direction: nextDirection,
      mode,
      spokenTone,
      politeEnding,
    };

    if (
      output.length > 0 &&
      lastRunRef.current &&
      (status === "done" || status === "stale")
    ) {
      setStatus(
        snapshotsEqual(lastRunRef.current, nextSnapshot) ? "done" : "stale",
      );
    } else if (status === "streaming") {
      setStatus(output.length > 0 ? "stopped" : "idle");
    }

    if (
      qwenOutput.length > 0 &&
      qwenLastRunRef.current &&
      (qwenStatus === "done" || qwenStatus === "stale")
    ) {
      setQwenStatus(
        snapshotsEqual(qwenLastRunRef.current, nextSnapshot) ? "done" : "stale",
      );
    } else if (qwenStatus === "streaming") {
      setQwenStatus(qwenOutput.length > 0 ? "stopped" : "idle");
    }
  }

  function handleClear() {
    abortPrimaryStream();
    clearCopyTimer();
    resetNotesState();
    resetQwenState();
    setActiveHistoryId(null);
    setText("");
    setOutput("");
    setError(null);
    setMeta(null);
    setLatencyMs(null);
    setAutoDetect(true);
    lastRunRef.current = null;
    setStatus("idle");
    textareaRef.current?.focus();
  }

  function handleStop() {
    const hadPrimary = Boolean(abortControllerRef.current);
    const hadQwen = Boolean(qwenAbortRef.current);
    if (!hadPrimary && !hadQwen) {
      return;
    }
    if (hadPrimary) {
      abortPrimaryStream();
      setStatus(output.length > 0 ? "stopped" : "idle");
    }
    if (hadQwen) {
      abortQwenStream();
      setQwenStatus(qwenOutput.length > 0 ? "stopped" : "idle");
    }
  }

  function handleToggleCompare() {
    setCompareMode((prev) => {
      const next = !prev;
      if (!next && qwenAbortRef.current) {
        abortQwenStream();
        setQwenStatus(qwenOutput.length > 0 ? "stopped" : "idle");
      }
      return next;
    });
  }

  function handleSelectHistoryEntry(entry: HistoryEntry) {
    abortPrimaryStream();
    clearCopyTimer();
    resetNotesState();
    resetQwenState();

    const restoredTone: SpokenTone = entry.spokenTone ?? "polite";
    const restoredEnding: PoliteEnding = entry.politeEnding ?? "neutral";

    setText(entry.text);
    setDirection(entry.direction);
    setMode(entry.mode);
    setSpokenTone(restoredTone);
    setPoliteEnding(restoredEnding);
    setAutoDetect(false);
    setOutput(entry.translation);
    setMeta({ provider: entry.provider, model: entry.model });
    setLatencyMs(null);
    setError(null);
    setStatus("done");
    setActiveHistoryId(entry.id);

    lastRunRef.current = {
      text: entry.text.trim(),
      direction: entry.direction,
      mode: entry.mode,
      spokenTone: restoredTone,
      politeEnding: restoredEnding,
    };
  }

  function handleRemoveHistoryEntry(id: string) {
    const updated = removeHistoryEntry(id);
    setHistory(updated);
    if (activeHistoryId === id) {
      setActiveHistoryId(null);
    }
  }

  function handleClearHistory() {
    const updated = clearHistory();
    setHistory(updated);
    setActiveHistoryId(null);
  }

  async function handleCopyPrimary() {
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

  async function handleCopyQwen() {
    if (!qwenOutput || !navigator.clipboard) {
      return;
    }
    try {
      await navigator.clipboard.writeText(qwenOutput);
      if (qwenCopyTimerRef.current !== null) {
        window.clearTimeout(qwenCopyTimerRef.current);
      }
      setQwenCopied(true);
      qwenCopyTimerRef.current = window.setTimeout(() => {
        setQwenCopied(false);
        qwenCopyTimerRef.current = null;
      }, COPY_RESET_MS);
    } catch {
      setQwenCopied(false);
    }
  }

  function handleUseAlternative(alternative: string) {
    clearCopyTimer();
    setOutput(alternative);
  }

  async function handleRequestNotes() {
    const snapshot = lastRunRef.current;
    if (!snapshot || !output.trim() || isOffline || retryAfterSec > 0) {
      return;
    }

    abortNotesRequest();

    const controller = new AbortController();
    notesAbortRef.current = controller;

    const payload: {
      sourceText: string;
      translation: string;
      direction: Direction;
      mode: RegisterMode;
      spokenTone?: SpokenTone;
      politeEnding?: PoliteEnding;
    } = {
      sourceText: snapshot.text,
      translation: output,
      direction: snapshot.direction,
      mode: snapshot.mode,
    };

    if (snapshot.mode === "spoken") {
      payload.spokenTone = snapshot.spokenTone;
      if (
        snapshot.spokenTone === "polite" &&
        snapshot.direction === "en-to-th"
      ) {
        payload.politeEnding = snapshot.politeEnding;
      }
    }

    setNotesLoading(true);
    setNotesError(null);

    try {
      const response = await fetch("/api/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (!response.ok) {
        let message = `Could not load phrasing notes (${response.status}).`;
        let bodyRetryAfter: unknown;
        const contentType = response.headers.get("content-type") ?? "";
        if (contentType.includes("application/json")) {
          try {
            const data = (await response.json()) as {
              error?: unknown;
              retryAfter?: unknown;
            };
            bodyRetryAfter = data.retryAfter;
            if (typeof data.error === "string" && data.error.trim()) {
              message = data.error;
            }
          } catch {
            // Fall back to default error message.
          }
        }
        if (notesAbortRef.current !== controller) {
          return;
        }
        if (response.status === 429) {
          startRetryCountdown(parseRetryAfterSeconds(response, bodyRetryAfter));
          setNotesError(null);
          return;
        }
        setNotesError(message);
        return;
      }

      const data = (await response.json()) as { notes?: unknown };
      if (notesAbortRef.current !== controller) {
        return;
      }

      if (!Array.isArray(data.notes)) {
        setNotesError("Received an unexpected phrasing notes response.");
        return;
      }

      const validNotes: PhrasingNote[] = data.notes
        .filter(
          (item): item is Record<string, unknown> =>
            Boolean(item) && typeof item === "object",
        )
        .filter(
          (item) =>
            typeof item.phrase === "string" && typeof item.note === "string",
        )
        .map((item) => ({
          phrase: item.phrase as string,
          note: item.note as string,
          alternative:
            typeof item.alternative === "string" ? item.alternative : undefined,
        }));

      setNotes(validNotes);
      setNotesOpen(true);
      setNotesError(null);
    } catch {
      if (controller.signal.aborted || notesAbortRef.current !== controller) {
        return;
      }
      setNotesError("Could not reach /api/notes. Check your connection.");
    } finally {
      if (notesAbortRef.current === controller) {
        notesAbortRef.current = null;
        setNotesLoading(false);
      }
    }
  }

  async function handleTranslate() {
    const trimmed = text.trim();
    if (!trimmed || isOffline || retryAfterSec > 0) {
      return;
    }

    abortPrimaryStream();
    abortQwenStream();
    clearCopyTimer();
    clearQwenCopyTimer();
    resetNotesState();
    setActiveHistoryId(null);

    const snapshot: RunSnapshot = {
      text: trimmed,
      direction,
      mode,
      spokenTone,
      politeEnding,
    };

    const basePayload: {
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
      basePayload.spokenTone = spokenTone;
      if (spokenTone === "polite" && direction === "en-to-th") {
        basePayload.politeEnding = politeEnding;
      }
    }

    const qwenProviderInfo = providers?.find((p) => p.id === "qwen");
    const shouldRunQwen = compareMode && qwenProviderInfo?.configured === true;

    const primaryController = new AbortController();
    abortControllerRef.current = primaryController;

    setError(null);
    setOutput("");
    setMeta(null);
    setLatencyMs(null);
    setStatus("streaming");

    const tasks: Promise<void>[] = [
      runTranslationStream({
        controller: primaryController,
        payload: compareMode
          ? { ...basePayload, provider: "gemini" }
          : basePayload,
        isCurrent: () => abortControllerRef.current === primaryController,
        onMeta: (nextMeta) => setMeta(nextMeta),
        onDelta: (accumulated) => setOutput(accumulated),
        onDone: ({ translation, meta: doneMeta, latencyMs: doneLatency }) => {
          if (doneLatency !== null) {
            setLatencyMs(doneLatency);
          }
          lastRunRef.current = snapshot;
          setStatus("done");

          if (translation.trim().length > 0) {
            const historyEntry: Omit<HistoryEntry, "id" | "createdAt"> = {
              text: snapshot.text,
              translation,
              direction: snapshot.direction,
              mode: snapshot.mode,
              provider: doneMeta?.provider ?? "gemini",
              model: doneMeta?.model ?? geminiModel,
            };
            if (snapshot.mode === "spoken") {
              historyEntry.spokenTone = snapshot.spokenTone;
              if (
                snapshot.spokenTone === "polite" &&
                snapshot.direction === "en-to-th"
              ) {
                historyEntry.politeEnding = snapshot.politeEnding;
              }
            }
            const updated = saveHistoryEntry(historyEntry);
            setHistory(updated);
            setActiveHistoryId(updated[0]?.id ?? null);
          }
        },
        onError: (message) => {
          setError(message);
          setStatus("error");
        },
        onRateLimit: (seconds) => {
          startRetryCountdown(seconds);
          setError(null);
          setStatus("error");
        },
      }).finally(() => {
        if (abortControllerRef.current === primaryController) {
          abortControllerRef.current = null;
        }
      }),
    ];

    if (shouldRunQwen) {
      const qwenController = new AbortController();
      qwenAbortRef.current = qwenController;

      setQwenError(null);
      setQwenOutput("");
      setQwenMeta(null);
      setQwenLatencyMs(null);
      setQwenStatus("streaming");

      tasks.push(
        runTranslationStream({
          controller: qwenController,
          payload: { ...basePayload, provider: "qwen" },
          isCurrent: () => qwenAbortRef.current === qwenController,
          onMeta: (nextMeta) => setQwenMeta(nextMeta),
          onDelta: (accumulated) => setQwenOutput(accumulated),
          onDone: ({ latencyMs: doneLatency }) => {
            if (doneLatency !== null) {
              setQwenLatencyMs(doneLatency);
            }
            qwenLastRunRef.current = snapshot;
            setQwenStatus("done");
          },
          onError: (message) => {
            setQwenError(message);
            setQwenStatus("error");
          },
          onRateLimit: (seconds) => {
            startRetryCountdown(seconds);
            setQwenError(null);
            setQwenStatus("error");
          },
        }).finally(() => {
          if (qwenAbortRef.current === qwenController) {
            qwenAbortRef.current = null;
          }
        }),
      );
    }

    await Promise.all(tasks);
  }

  const geminiInfo = providers?.find((p) => p.id === "gemini");
  const qwenInfo = providers?.find((p) => p.id === "qwen");
  const geminiLabel = geminiInfo?.label ?? "Gemini";
  const geminiModel = meta?.model ?? geminiInfo?.model ?? "gemini-3.5-flash-lite";
  const qwenLabel = qwenInfo?.label ?? "Qwen";
  const qwenModel = qwenMeta?.model ?? qwenInfo?.model ?? "qwen-flash";
  const qwenConfigured = qwenInfo?.configured === true;

  const sourceLangLabel = direction === "th-to-en" ? "Thai" : "English";
  const targetLangLabel = direction === "en-to-th" ? "Thai" : "English";
  const isNearLimit = text.length >= NEAR_LIMIT_CHARS;
  const showEndingControl =
    mode === "spoken" && spokenTone === "polite" && direction === "en-to-th";
  const isAnyStreaming = status === "streaming" || qwenStatus === "streaming";
  const showNotesShelf =
    output.length > 0 && (status === "done" || status === "stale");
  const translateDisabled =
    !text.trim() || isAnyStreaming || isOffline || retryAfterSec > 0;
  const notesDisabled = isOffline || retryAfterSec > 0;

  useEffect(() => {
    translateActionRef.current = {
      disabled: translateDisabled,
      run: () => void handleTranslate(),
    };
  });

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--bg-frame)]">
      <div className="mx-auto flex w-full max-w-[1360px] flex-1 flex-col border-[var(--hairline)] bg-[var(--bg-surface)] lg:border-x">
        {/* Top console bar */}
        <header className="flex flex-wrap items-center gap-y-2 border-b border-[var(--hairline)] bg-[var(--bg-rail)] px-4 py-2 sm:gap-y-0 lg:min-h-12 lg:flex-nowrap lg:py-0 lg:pl-6 lg:pr-0">
          <h1 className="order-1 flex shrink-0 items-baseline gap-2 text-base font-semibold tracking-tight text-[var(--ink-primary)]">
            <span>Plae</span>
            <span
              lang="th"
              className="text-sm font-normal text-[var(--ink-secondary)]"
            >
              แปล
            </span>
          </h1>

          <span
            className="mx-3 hidden h-5 w-px shrink-0 bg-[var(--hairline)] sm:order-2 sm:block lg:h-12"
            aria-hidden="true"
          />

          <div className="order-3 flex w-full flex-wrap items-center gap-2 border-t border-[var(--hairline)] pt-2 sm:order-2 sm:min-w-0 sm:flex-1 sm:gap-2.5 sm:border-t-0 sm:pt-0 sm:pr-3">
            <div
              role="group"
              aria-label="Register mode"
              className="inline-flex shrink-0 items-center rounded-[4px] border border-[var(--hairline)] bg-[var(--bg-surface)] p-0.5"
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
                  className={`text-[11px] font-normal ${
                    mode === "written"
                      ? "text-white/95"
                      : "text-[var(--ink-muted)]"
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
                  className={`text-[11px] font-normal ${
                    mode === "spoken"
                      ? "text-white/95"
                      : "text-[var(--ink-muted)]"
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
                  className="inline-flex shrink-0 items-center rounded-[4px] border border-[var(--hairline)] bg-[var(--bg-surface)] p-0.5"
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
                  className="inline-flex shrink-0 items-center rounded-[4px] border border-[var(--hairline)] bg-[var(--bg-surface)] p-0.5"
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

          <div className="order-2 ml-auto flex shrink-0 items-stretch border-l border-[var(--hairline)] sm:order-3 lg:self-stretch">
            <button
              type="button"
              aria-pressed={compareMode}
              onClick={handleToggleCompare}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-offset-[-2px] lg:h-12 lg:px-3.5 lg:py-0 ${
                compareMode
                  ? "bg-[var(--accent-tint)] text-[var(--accent)]"
                  : "bg-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-frame)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <ColumnsIcon className="h-3.5 w-3.5" />
              <span>Compare</span>
            </button>
            <button
              type="button"
              aria-pressed={historyOpen}
              onClick={() => setHistoryOpen((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap border-l border-r border-[var(--hairline)] px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-offset-[-2px] lg:h-12 lg:border-r-0 lg:px-3.5 lg:py-0 ${
                historyOpen
                  ? "bg-[var(--accent-tint)] text-[var(--accent)]"
                  : "bg-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-frame)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <ClockIcon className="h-3.5 w-3.5" />
              <span>History</span>
              {history.length > 0 && (
                <span
                  className={`rounded-[3px] px-1 py-0.5 font-mono text-[10px] leading-none tabular-nums ${
                    historyOpen
                      ? "bg-[var(--bg-surface)] text-[var(--accent)]"
                      : "bg-[var(--bg-surface)] text-[var(--ink-secondary)]"
                  }`}
                >
                  {history.length}
                </span>
              )}
            </button>
          </div>
        </header>

        {/* Inline offline notice */}
        {isOffline && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-2 border-b border-[var(--warning-border)] bg-[var(--warning-bg)] px-4 py-2 text-xs text-[var(--warning)] lg:px-6"
          >
            <WifiOffIcon className="h-3.5 w-3.5 shrink-0" />
            <span>
              You are offline. Reconnect to translate or load phrasing notes.
            </span>
          </div>
        )}

        {/* Inline rate-limit countdown notice */}
        {retryAfterSec > 0 && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-2 border-b border-[var(--warning-border)] bg-[var(--warning-bg)] px-4 py-2 text-xs text-[var(--warning)] lg:px-6"
          >
            <AlertIcon className="h-3.5 w-3.5 shrink-0" />
            <span className="tabular-nums">
              Rate limit reached — try again in {retryAfterSec}s.
            </span>
          </div>
        )}

        {/* Workspace + optional inline history rail */}
        <div className="flex min-h-[420px] flex-1 flex-col lg:flex-row">
          <main className="grid min-w-0 flex-1 grid-cols-1 lg:grid-cols-2">
            {/* Source pane */}
            <section
              aria-label="Source text pane"
              className="group relative flex min-w-0 flex-col border-b border-[var(--hairline)] bg-[var(--bg-surface)] lg:border-r lg:border-b-0"
            >
              <div className="relative flex h-11 shrink-0 items-center justify-between gap-2 border-b border-[var(--hairline)] bg-[var(--bg-surface)] px-4 transition-colors group-focus-within:border-b-[var(--accent)] lg:pl-5 lg:pr-7">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="text-xs font-semibold uppercase tracking-[0.06em] text-[var(--ink-primary)]">
                    {sourceLangLabel}
                  </span>
                  {autoDetect && (
                    <span className="rounded-[3px] border border-[var(--accent-tint-border)] bg-[var(--accent-tint)] px-1.5 py-0.5 text-[11px] leading-none text-[var(--accent)]">
                      Auto
                    </span>
                  )}
                  {!autoDetect && (
                    <button
                      type="button"
                      onClick={handleEnableAutoDetect}
                      title="Re-enable automatic language detection"
                      className="rounded-[3px] border border-[var(--hairline)] bg-[var(--bg-rail)] px-1.5 py-0.5 text-[11px] leading-none text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-frame)] hover:text-[var(--ink-primary)]"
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
                    className="inline-flex h-7 items-center gap-1.5 rounded-[3px] border border-[var(--hairline)] bg-[var(--bg-surface)] px-2 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--accent-tint-border)] hover:bg-[var(--accent-tint)] hover:text-[var(--accent)] lg:absolute lg:top-1/2 lg:right-0 lg:z-10 lg:w-7 lg:translate-x-1/2 lg:-translate-y-1/2 lg:justify-center lg:rounded-[4px] lg:px-0"
                  >
                    <SwapIcon className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline lg:hidden">Swap</span>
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
                placeholder={
                  direction === "th-to-en"
                    ? "Type or paste Thai text…"
                    : "Type or paste English text…"
                }
                className="min-h-[220px] w-full flex-1 resize-none bg-transparent px-4 py-4 text-[17px] leading-[1.78] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none lg:min-h-[340px] lg:px-5"
              />

              {text.trim() === "" && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 pb-3 lg:px-5">
                  <span className="text-[11px] text-[var(--ink-muted)]">
                    Try:
                  </span>
                  {SAMPLE_PROMPTS.map((sample) => (
                    <button
                      key={sample.id}
                      type="button"
                      onClick={() => handleSampleSelect(sample)}
                      className="border-b border-[var(--hairline)] pb-0.5 text-xs text-[var(--ink-secondary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
                    >
                      {sample.label}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-t border-[var(--hairline)] px-4 text-xs text-[var(--ink-secondary)] lg:px-5">
                <span
                  className={`font-mono tabular-nums ${
                    isNearLimit
                      ? "rounded-[3px] border border-[var(--warning-border)] bg-[var(--warning-bg)] px-1.5 py-0.5 text-[var(--warning)]"
                      : ""
                  }`}
                >
                  {text.length.toLocaleString()} / {MAX_CHARS.toLocaleString()}
                </span>
                <span className="hidden items-center gap-1 text-[var(--ink-muted)] sm:inline-flex">
                  <kbd className="rounded-[3px] border border-[var(--hairline)] bg-[var(--bg-frame)] px-1 py-0.5 font-mono text-[11px] leading-none text-[var(--ink-secondary)]">
                    Ctrl
                  </kbd>
                  <span aria-hidden="true">+</span>
                  <kbd className="rounded-[3px] border border-[var(--hairline)] bg-[var(--bg-frame)] px-1 py-0.5 font-mono text-[11px] leading-none text-[var(--ink-secondary)]">
                    Enter
                  </kbd>
                  <span>to translate</span>
                </span>
              </div>
            </section>

            {/* Target pane */}
            <section
              aria-label="Translation output pane"
              className="flex min-w-0 flex-col bg-[var(--bg-surface)]"
            >
              <div className="relative flex h-11 shrink-0 items-center justify-between gap-2 px-4 lg:pl-7 lg:pr-5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="text-xs font-semibold uppercase tracking-[0.06em] text-[var(--ink-primary)]">
                    {targetLangLabel}
                  </span>
                  <span
                    className="h-3.5 w-px bg-[var(--hairline)]"
                    aria-hidden="true"
                  />
                  {compareMode ? (
                    <span className="text-[11px] leading-none text-[var(--ink-secondary)]">
                      Gemini vs Qwen
                    </span>
                  ) : (
                    <StatusIndicator status={status} />
                  )}
                </div>

                {!compareMode && (
                  <CopyButton
                    copied={copied}
                    disabled={!output}
                    label={copied ? "Copied translation" : "Copy translation"}
                    onClick={() => void handleCopyPrimary()}
                  />
                )}

                <HeaderHairline status={compareMode ? "idle" : status} />
              </div>

              {compareMode ? (
                <div className="flex flex-1 flex-col divide-y divide-[var(--hairline)]">
                  {/* Primary track: Gemini */}
                  <div className="flex min-w-0 flex-1 flex-col">
                    <div className="relative flex h-9 shrink-0 items-center justify-between gap-2 bg-[var(--bg-frame)]/50 px-4 lg:px-5">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="text-xs font-semibold text-[var(--ink-primary)]">
                          {geminiLabel}
                        </span>
                        <span className="hidden truncate font-mono text-[11px] text-[var(--ink-muted)] sm:inline">
                          {geminiModel}
                        </span>
                        <span
                          className="h-3 w-px bg-[var(--hairline)]"
                          aria-hidden="true"
                        />
                        <StatusIndicator status={status} />
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {latencyMs !== null && (
                          <span className="font-mono text-[11px] tabular-nums text-[var(--ink-muted)]">
                            {latencyMs.toLocaleString()} ms
                          </span>
                        )}
                        <CopyButton
                          copied={copied}
                          disabled={!output}
                          label={
                            copied
                              ? `Copied ${geminiLabel} translation`
                              : `Copy ${geminiLabel} translation`
                          }
                          onClick={() => void handleCopyPrimary()}
                          compact
                        />
                      </div>
                      <HeaderHairline status={status} />
                    </div>

                    <div className="flex min-h-[150px] flex-1 flex-col overflow-auto px-4 py-3.5 lg:px-5">
                      <ProviderTrackBody
                        output={output}
                        status={status}
                        error={error}
                        direction={direction}
                        placeholder={getRegisterGuide(
                          direction,
                          mode,
                          spokenTone,
                          politeEnding,
                        )}
                      />
                    </div>

                    {showNotesShelf && (
                      <PhrasingNotesShelf
                        notes={notes}
                        loading={notesLoading}
                        error={notesError}
                        open={notesOpen}
                        disabled={notesDisabled}
                        onRequest={() => void handleRequestNotes()}
                        onToggle={() => setNotesOpen((prev) => !prev)}
                        onUseAlternative={handleUseAlternative}
                      />
                    )}
                  </div>

                  {/* Secondary track: Qwen */}
                  <div className="flex min-w-0 flex-1 flex-col">
                    <div className="relative flex h-9 shrink-0 items-center justify-between gap-2 bg-[var(--bg-frame)]/50 px-4 lg:px-5">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="text-xs font-semibold text-[var(--ink-primary)]">
                          {qwenLabel}
                        </span>
                        <span className="hidden truncate font-mono text-[11px] text-[var(--ink-muted)] sm:inline">
                          {qwenModel}
                        </span>
                        <span
                          className="h-3 w-px bg-[var(--hairline)]"
                          aria-hidden="true"
                        />
                        {qwenConfigured ? (
                          <StatusIndicator status={qwenStatus} />
                        ) : (
                          <span className="whitespace-nowrap text-[11px] leading-none text-[var(--ink-muted)]">
                            {providersLoaded ? "Unconfigured" : "Checking"}
                          </span>
                        )}
                      </div>
                      {qwenConfigured && (
                        <div className="flex shrink-0 items-center gap-2">
                          {qwenLatencyMs !== null && (
                            <span className="font-mono text-[11px] tabular-nums text-[var(--ink-muted)]">
                              {qwenLatencyMs.toLocaleString()} ms
                            </span>
                          )}
                          <CopyButton
                            copied={qwenCopied}
                            disabled={!qwenOutput}
                            label={
                              qwenCopied
                                ? `Copied ${qwenLabel} translation`
                                : `Copy ${qwenLabel} translation`
                            }
                            onClick={() => void handleCopyQwen()}
                            compact
                          />
                        </div>
                      )}
                      <HeaderHairline
                        status={qwenConfigured ? qwenStatus : "idle"}
                      />
                    </div>

                    <div className="flex min-h-[140px] flex-1 flex-col overflow-auto px-4 py-3.5 lg:px-5">
                      {!providersLoaded ? (
                        <p className="text-xs leading-relaxed text-[var(--ink-muted)]">
                          Checking provider availability…
                        </p>
                      ) : !qwenConfigured ? (
                        <p className="max-w-md text-xs leading-relaxed text-[var(--ink-secondary)]">
                          Qwen adapter ready — add{" "}
                          <code className="rounded-[3px] border border-[var(--hairline)] bg-[var(--bg-frame)] px-1 py-0.5 font-mono text-[11px] text-[var(--ink-primary)]">
                            QWEN_API_KEY
                          </code>{" "}
                          to{" "}
                          <code className="rounded-[3px] border border-[var(--hairline)] bg-[var(--bg-frame)] px-1 py-0.5 font-mono text-[11px] text-[var(--ink-primary)]">
                            .env.local
                          </code>{" "}
                          and restart the dev server to compare live.
                        </p>
                      ) : (
                        <ProviderTrackBody
                          output={qwenOutput}
                          status={qwenStatus}
                          error={qwenError}
                          direction={direction}
                          placeholder="Click Translate to run Qwen alongside Gemini."
                        />
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex min-h-[220px] flex-1 flex-col overflow-auto px-4 py-4 lg:min-h-[340px] lg:px-5">
                    <ProviderTrackBody
                      output={output}
                      status={status}
                      error={error}
                      direction={direction}
                      placeholder={getRegisterGuide(
                        direction,
                        mode,
                        spokenTone,
                        politeEnding,
                      )}
                    />
                  </div>
                  {showNotesShelf && (
                    <PhrasingNotesDrawer
                      notes={notes}
                      loading={notesLoading}
                      error={notesError}
                      open={notesOpen}
                      disabled={notesDisabled}
                      onRequest={() => void handleRequestNotes()}
                      onUseAlternative={handleUseAlternative}
                    />
                  )}
                </>
              )}

              <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-t border-[var(--hairline)] px-4 text-xs text-[var(--ink-secondary)] lg:px-5">
                {compareMode ? (
                  <>
                    <span className="min-w-0 truncate">
                      <span className="text-[var(--ink-muted)]">
                        {geminiLabel}{" "}
                      </span>
                      <span className="font-mono tabular-nums">
                        {output.length.toLocaleString()}
                      </span>
                      {qwenConfigured && (
                        <>
                          <span
                            className="mx-1.5 text-[var(--hairline)]"
                            aria-hidden="true"
                          >
                            |
                          </span>
                          <span className="text-[var(--ink-muted)]">
                            {qwenLabel}{" "}
                          </span>
                          <span className="font-mono tabular-nums">
                            {qwenOutput.length.toLocaleString()}
                          </span>
                        </>
                      )}
                      <span className="text-[var(--ink-muted)]"> chars</span>
                    </span>
                    <span className="hidden shrink-0 text-[var(--ink-muted)] sm:inline">
                      {getTelemetrySummary(
                        direction,
                        mode,
                        spokenTone,
                        politeEnding,
                      )}
                    </span>
                  </>
                ) : showNotesShelf ? (
                  <>
                    <PhrasingNotesBarControl
                      notes={notes}
                      loading={notesLoading}
                      error={notesError}
                      open={notesOpen}
                      disabled={notesDisabled}
                      onRequest={() => void handleRequestNotes()}
                      onToggle={() => setNotesOpen((prev) => !prev)}
                    />
                    <span className="shrink-0 text-[var(--ink-muted)]">
                      <span className="font-mono tabular-nums">
                        {output.length.toLocaleString()}
                      </span>{" "}
                      chars
                    </span>
                  </>
                ) : output.length > 0 ? (
                  <>
                    <span className="shrink-0">
                      <span className="font-mono tabular-nums">
                        {output.length.toLocaleString()}
                      </span>
                      <span className="text-[var(--ink-muted)]"> chars</span>
                    </span>
                    <span className="hidden truncate text-[var(--ink-muted)] sm:inline">
                      {getTelemetrySummary(
                        direction,
                        mode,
                        spokenTone,
                        politeEnding,
                      )}
                    </span>
                  </>
                ) : (
                  <span className="truncate text-[var(--ink-muted)]">
                    {getTelemetrySummary(
                      direction,
                      mode,
                      spokenTone,
                      politeEnding,
                    )}
                  </span>
                )}
              </div>
            </section>
          </main>

          {historyOpen && (
            <HistoryRail
              entries={history}
              activeId={activeHistoryId}
              onSelect={handleSelectHistoryEntry}
              onRemove={handleRemoveHistoryEntry}
              onClearAll={handleClearHistory}
              onClose={() => setHistoryOpen(false)}
            />
          )}
        </div>

        {/* Action and telemetry footer */}
        <footer className="flex items-center justify-between gap-3 border-t border-[var(--hairline)] bg-[var(--bg-rail)] px-4 py-2.5 lg:px-6">
          <div className="flex min-w-0 items-center gap-2.5 text-xs text-[var(--ink-secondary)]">
            <span className="truncate font-mono">
              {meta?.provider ?? "gemini"} · {meta?.model ?? geminiModel}
            </span>
            {latencyMs !== null && (
              <>
                <span
                  className="h-3.5 w-px shrink-0 bg-[var(--hairline)]"
                  aria-hidden="true"
                />
                <span className="shrink-0 font-mono tabular-nums">
                  {latencyMs.toLocaleString()} ms
                </span>
              </>
            )}
          </div>

          <div className="ml-auto flex shrink-0 items-center gap-2">
            {isAnyStreaming && (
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
              disabled={translateDisabled}
              className="inline-flex items-center gap-2 rounded-[4px] bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:bg-[var(--accent-disabled-bg)] disabled:text-[var(--accent-disabled-ink)] disabled:opacity-100 disabled:hover:bg-[var(--accent-disabled-bg)]"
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

function CopyButton({
  copied,
  disabled,
  label,
  onClick,
  compact = false,
}: {
  copied: boolean;
  disabled: boolean;
  label: string;
  onClick: () => void;
  compact?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={label}
      onClick={onClick}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-[3px] border font-medium transition-colors ${
        compact ? "px-2 py-0.5 text-[11px]" : "px-2 py-1 text-xs"
      } ${
        copied
          ? "border-[var(--accent-tint-border)] bg-[var(--accent-tint)] text-[var(--accent)]"
          : "border-transparent bg-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-frame)] hover:text-[var(--ink-primary)] disabled:cursor-not-allowed disabled:text-[var(--ink-muted)] disabled:hover:bg-transparent disabled:hover:text-[var(--ink-muted)]"
      }`}
    >
      {copied ? (
        <CheckIcon className="h-3.5 w-3.5" />
      ) : (
        <CopyIcon className="h-3.5 w-3.5" />
      )}
      <span>{copied ? "Copied" : "Copy"}</span>
    </button>
  );
}

function ProviderTrackBody({
  output,
  status,
  error,
  direction,
  placeholder,
}: {
  output: string;
  status: ConsoleStatus;
  error: string | null;
  direction: Direction;
  placeholder: string;
}) {
  return (
    <>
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
          <div role="status" aria-label="Translating" className="space-y-3 pt-1.5">
            <div className="skeleton-bar h-4 w-[82%] rounded-[3px]" />
            <div className="skeleton-bar h-4 w-[94%] rounded-[3px]" />
            <div className="skeleton-bar h-4 w-[58%] rounded-[3px]" />
          </div>
        ) : !error ? (
          <p className="max-w-md pt-0.5 text-sm leading-relaxed text-[var(--ink-muted)]">
            {placeholder}
          </p>
        ) : null}
      </div>
    </>
  );
}

function HeaderHairline({ status }: { status: ConsoleStatus }) {
  switch (status) {
    case "streaming":
      return (
        <span
          className="stream-header-line pointer-events-none absolute inset-x-0 bottom-0 h-[2px]"
          aria-hidden="true"
        />
      );
    case "done":
      return (
        <span
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-[var(--accent)]"
          aria-hidden="true"
        />
      );
    case "stopped":
      return (
        <span
          className="pointer-events-none absolute inset-x-0 bottom-0 h-0 border-t border-dashed border-[var(--ink-muted)]"
          aria-hidden="true"
        />
      );
    case "error":
      return (
        <span
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-[var(--danger)]"
          aria-hidden="true"
        />
      );
    case "stale":
    case "idle":
    default:
      return (
        <span
          className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-[var(--hairline)]"
          aria-hidden="true"
        />
      );
  }
}

function StatusIndicator({ status }: { status: ConsoleStatus }) {
  switch (status) {
    case "streaming":
      return (
        <span className="inline-flex items-center gap-2 whitespace-nowrap text-[11px] leading-none text-[var(--accent)]">
          <span
            className="stream-dash-line inline-block h-[2px] w-5"
            aria-hidden="true"
          />
          <span>Streaming</span>
        </span>
      );
    case "done":
      return (
        <span className="inline-flex items-center gap-2 whitespace-nowrap text-[11px] leading-none text-[var(--accent)]">
          <span
            className="inline-block h-[2px] w-5 bg-[var(--accent)]"
            aria-hidden="true"
          />
          <span>Translated</span>
        </span>
      );
    case "stale":
      return (
        <span className="inline-flex items-center gap-2 whitespace-nowrap text-[11px] leading-none text-[var(--ink-secondary)]">
          <span
            className="inline-block h-[1px] w-4 bg-[var(--ink-muted)]"
            aria-hidden="true"
          />
          <span>Settings changed</span>
        </span>
      );
    case "stopped":
      return (
        <span className="inline-flex items-center gap-2 whitespace-nowrap text-[11px] leading-none text-[var(--ink-secondary)]">
          <span
            className="inline-block w-5 border-t border-dashed border-[var(--ink-muted)]"
            aria-hidden="true"
          />
          <span>Stopped</span>
        </span>
      );
    case "error":
      return (
        <span className="inline-flex items-center gap-2 whitespace-nowrap text-[11px] leading-none text-[var(--danger)]">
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
        <span className="inline-flex items-center gap-2 whitespace-nowrap text-[11px] leading-none text-[var(--ink-muted)]">
          <span
            className="inline-block h-[1px] w-4 bg-[var(--ink-muted)]/60"
            aria-hidden="true"
          />
          <span>Ready</span>
        </span>
      );
  }
}
