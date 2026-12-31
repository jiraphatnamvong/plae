"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
} from "react";
import { detectDirection } from "@/lib/detect-language";
import { computeInlineDiff, type DiffSegment } from "@/lib/diff-utils";
import {
  clearHistory,
  loadHistory,
  removeHistoryEntry,
  saveHistoryEntry,
  type HistoryEntry,
} from "@/lib/history";
import { prepareImageForOcr } from "@/lib/image-utils";
import {
  MAX_PRACTICE_SEC,
  MAX_RECORDING_SEC,
  blobToBase64,
  formatDuration,
  hasAudibleAudio,
  isTtsSupported,
  pickAudioMimeType,
  setActiveAudioRate,
  speakTextWithAi,
  startLiveSpeechRecognition,
  stopSpeaking,
  type LiveSpeechController,
  type SpeechRate,
} from "@/lib/voice-utils";
import type {
  AppTask,
  Direction,
  Language,
  PoliteEnding,
  ProviderId,
  RegisterMode,
  SpokenTone,
} from "@/lib/providers/types";
import type {
  ExampleSentence,
  LearningNotesPayload,
  PhrasingNote,
  PronunciationFeedback,
  PronunciationTip,
  PronunciationVerdict,
  VocabItem,
} from "@/lib/prompts";
import { HistoryRail } from "@/components/HistoryRail";
import {
  PhrasingNotesBarControl,
  PhrasingNotesDrawer,
} from "@/components/PhrasingNotesShelf";
import { PronunciationPanel } from "@/components/PronunciationPanel";
import {
  AlertIcon,
  CheckIcon,
  ClearIcon,
  ClockIcon,
  CopyIcon,
  DiffIcon,
  ImageIcon,
  MicIcon,
  SendIcon,
  StopIcon,
  SwapIcon,
  VolumeIcon,
  WifiOffIcon,
} from "@/components/Icons";

const MAX_CHARS = 3000;
const NEAR_LIMIT_CHARS = 2700;
const COPY_RESET_MS = 1800;
const DEFAULT_RETRY_AFTER_SEC = 15;
const MAX_PRACTICE_TARGET_CHARS = 600;

const VALID_PRONUNCIATION_VERDICTS = new Set<PronunciationVerdict>([
  "clear",
  "minor_tweaks",
  "try_again",
]);

function trimPracticeTarget(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length <= MAX_PRACTICE_TARGET_CHARS) {
    return trimmed;
  }
  const sliced = trimmed.slice(0, MAX_PRACTICE_TARGET_CHARS);
  const lastSpace = sliced.lastIndexOf(" ");
  return (
    lastSpace > MAX_PRACTICE_TARGET_CHARS / 2
      ? sliced.slice(0, lastSpace)
      : sliced
  ).trim();
}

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
  task: AppTask;
  text: string;
  direction: Direction;
  language: Language;
  mode: RegisterMode;
  spokenTone: SpokenTone;
  politeEnding: PoliteEnding;
}

interface SamplePrompt {
  id: string;
  label: string;
  text: string;
}

const TRANSLATE_SAMPLE_PROMPTS: readonly SamplePrompt[] = [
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

const GRAMMAR_SAMPLE_PROMPTS: readonly SamplePrompt[] = [
  {
    id: "polish-en-spoken",
    label: "Stiff spoken EN",
    text: "I want to ask if you have free time tomorrow because I want to discuss the project with you.",
  },
  {
    id: "grammar-en-email",
    label: "English email",
    text: "I am write to inform you that our team already finish the prototype yesterday. Please kindly check the attach report and let me know if you have any feedbacks.",
  },
  {
    id: "grammar-th-spelling",
    label: "Thai polish",
    text: "ขออนุญาติส่งไฟล์สรุปงานให้ดูนะค่ะ รบกวนช่วยเช็กตัวเลขให้หน่อยได้ไหมค่ะ ถ้ามีตรงไหนต้องแก้บอกได้เลยคะ",
  },
];

function snapshotsEqual(a: RunSnapshot, b: RunSnapshot): boolean {
  if (
    a.task !== b.task ||
    a.text !== b.text ||
    a.mode !== b.mode ||
    a.spokenTone !== b.spokenTone
  ) {
    return false;
  }
  if (a.task === "translate" && a.direction !== b.direction) {
    return false;
  }
  if (a.task === "grammar" && a.language !== b.language) {
    return false;
  }
  if (a.mode === "spoken" && a.spokenTone === "polite") {
    const targetIsThai =
      a.task === "translate" ? a.direction === "en-to-th" : a.language === "th";
    if (targetIsThai && a.politeEnding !== b.politeEnding) {
      return false;
    }
  }
  return true;
}

function getRegisterGuide(
  task: AppTask,
  direction: Direction,
  language: Language,
  mode: RegisterMode,
  spokenTone: SpokenTone,
  politeEnding: PoliteEnding,
): string {
  const targetIsThai =
    task === "translate" ? direction === "en-to-th" : language === "th";

  if (task === "grammar") {
    if (targetIsThai) {
      if (mode === "written") {
        return spokenTone === "casual"
          ? "Polish (Written Thai · Casual) — fixes spelling and smooths phrasing into approachable written Thai without ครับ/ค่ะ."
          : "Polish (Written Thai · Polite) — fixes spelling, tone marks, and refines prose into polished formal Thai without ครับ/ค่ะ.";
      }
      if (spokenTone === "casual") {
        return "Polish (Spoken Thai · Casual) — reshapes phrasing into relaxed everyday Thai speech without ครับ/ค่ะ.";
      }
      if (politeEnding === "krub") {
        return "Polish (Spoken Thai · Polite · ครับ) — reshapes phrasing into natural spoken Thai with ครับ endings.";
      }
      if (politeEnding === "ka") {
        return "Polish (Spoken Thai · Polite · ค่ะ) — reshapes phrasing with accurate ค่ะ/คะ in polite spoken Thai.";
      }
      return "Polish (Spoken Thai · Polite · Neutral) — reshapes phrasing into polite spoken Thai without gendered ครับ/ค่ะ.";
    }

    if (mode === "written") {
      return spokenTone === "casual"
        ? "Polish (Written English · Casual) — fixes errors and upgrades stiff wording into crisp, natural written English for team notes or posts."
        : "Polish (Written English · Polite) — fixes errors and refines wordy or literal phrasing into concise, professional prose.";
    }
    if (spokenTone === "casual") {
      return "Polish (Spoken English · Casual) — upgrades stiff or textbook phrasing into relaxed, idiomatic everyday spoken English.";
    }
    return "Polish (Spoken English · Polite) — upgrades stiff phrasing into warm, courteous, natural spoken English.";
  }

  if (targetIsThai) {
    if (mode === "written") {
      return spokenTone === "casual"
        ? "Written Thai (Casual) — approachable written Thai for team notes or posts, no ครับ/ค่ะ."
        : "Written Thai (Polite) — polished active-voice prose, no spoken particles or ครับ/ค่ะ.";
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
    return spokenTone === "casual"
      ? "Written English (Casual) — clear, friendly written prose suitable for team chat or notes."
      : "Written English (Polite) — natural active prose with formal structure and no slang.";
  }
  if (spokenTone === "casual") {
    return "Spoken English (Casual) — relaxed everyday phrasing with natural contractions.";
  }
  return "Spoken English (Polite) — warm, conversational phrasing suitable for colleagues or clients.";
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
  endpoint: "/api/translate" | "/api/grammar";
  controller: AbortController;
  payload: Record<string, unknown>;
  isCurrent: () => boolean;
  onMeta: (meta: StreamMeta) => void;
  onDelta: (accumulated: string) => void;
  onDone: (result: {
    output: string;
    meta: StreamMeta | null;
    latencyMs: number | null;
  }) => void;
  onError: (message: string) => void;
  onRateLimit: (seconds: number) => void;
}

async function runTextStream({
  endpoint,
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
    const response = await fetch(endpoint, {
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
          output: accumulated,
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
            : "Request failed. Please try again.";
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
          output: accumulated,
          meta: streamMeta,
          latencyMs: streamLatency,
        });
      } else {
        onError("The stream ended before returning a result. Please try again.");
      }
    }
  } catch (err) {
    if (controller.signal.aborted || !isCurrent()) {
      return;
    }
    const message =
      err instanceof SyntaxError
        ? "Received an unreadable response from the server stream."
        : `Could not reach ${endpoint}. Check your connection and try again.`;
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

export function TranslatorConsole({
  defaultModel = "gemini-3.5-flash-lite",
}: {
  defaultModel?: string;
}) {
  const [task, setTask] = useState<AppTask>("translate");
  const [text, setText] = useState("");
  const [direction, setDirection] = useState<Direction>("th-to-en");
  const [language, setLanguage] = useState<Language>("en");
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
  const [showDiff, setShowDiff] = useState(false);
  const [polishedFromText, setPolishedFromText] = useState<string | null>(null);

  const [notesData, setNotesData] = useState<LearningNotesPayload | null>(null);
  const [notesLoading, setNotesLoading] = useState(false);
  const [notesError, setNotesError] = useState<string | null>(null);
  const [notesOpen, setNotesOpen] = useState(false);

  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [activeHistoryId, setActiveHistoryId] = useState<string | null>(null);

  const [isOffline, setIsOffline] = useState(false);
  const [retryAfterSec, setRetryAfterSec] = useState(0);

  const [mediaBusy, setMediaBusy] = useState<"image" | "voice" | null>(null);
  const [voiceBusyLabel, setVoiceBusyLabel] = useState("Transcribing voice…");
  const [mediaNotice, setMediaNotice] = useState<{
    kind: "info" | "error";
    text: string;
  } | null>(null);
  const [isDraggingImage, setIsDraggingImage] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [liveDictationActive, setLiveDictationActive] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [speakingKey, setSpeakingKey] = useState<string | null>(null);
  const [speechRate, setSpeechRate] = useState<SpeechRate>(1);
  const [ttsAvailable, setTtsAvailable] = useState(false);

  const [practiceKey, setPracticeKey] = useState<string | null>(null);
  const [practiceTarget, setPracticeTarget] = useState<string | null>(null);
  const [practiceRecording, setPracticeRecording] = useState(false);
  const [practiceRecordingSec, setPracticeRecordingSec] = useState(0);
  const [practiceLoading, setPracticeLoading] = useState(false);
  const [practiceError, setPracticeError] = useState<string | null>(null);
  const [practiceFeedback, setPracticeFeedback] =
    useState<PronunciationFeedback | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const notesAbortRef = useRef<AbortController | null>(null);
  const mediaAbortRef = useRef<AbortController | null>(null);
  const speakingTokenRef = useRef(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const practiceRecorderRef = useRef<MediaRecorder | null>(null);
  const practiceStreamRef = useRef<MediaStream | null>(null);
  const practiceChunksRef = useRef<Blob[]>([]);
  const practiceDiscardRef = useRef(false);
  const practiceTimerRef = useRef<number | null>(null);
  const practiceAbortRef = useRef<AbortController | null>(null);
  const practiceLastKeyRef = useRef<string | null>(null);
  const speechControllerRef = useRef<LiveSpeechController | null>(null);
  const voiceBaseTextRef = useRef<string>("");
  const liveTranscriptRef = useRef<string>("");
  const audioChunksRef = useRef<Blob[]>([]);
  const discardRecordingRef = useRef(false);
  const recordingTimerRef = useRef<number | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const lastRunRef = useRef<RunSnapshot | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const textRef = useRef(text);
  textRef.current = text;
  const translateActionRef = useRef<{
    disabled: boolean;
    run: () => void;
  }>({ disabled: true, run: () => undefined });

  useEffect(() => {
    setHistory(loadHistory());
    setIsOffline(!navigator.onLine);
    setTtsAvailable(isTtsSupported());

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

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("keydown", handleGlobalKeyDown);
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      notesAbortRef.current?.abort();
      notesAbortRef.current = null;
      mediaAbortRef.current?.abort();
      mediaAbortRef.current = null;
      discardRecordingRef.current = true;
      speechControllerRef.current?.stop();
      speechControllerRef.current = null;
      if (recordingTimerRef.current !== null) {
        window.clearInterval(recordingTimerRef.current);
      }
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state !== "inactive"
      ) {
        mediaRecorderRef.current.stop();
      }
      mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
      practiceAbortRef.current?.abort();
      practiceAbortRef.current = null;
      practiceDiscardRef.current = true;
      if (practiceTimerRef.current !== null) {
        window.clearInterval(practiceTimerRef.current);
        practiceTimerRef.current = null;
      }
      if (
        practiceRecorderRef.current &&
        practiceRecorderRef.current.state !== "inactive"
      ) {
        practiceRecorderRef.current.stop();
      }
      practiceStreamRef.current?.getTracks().forEach((track) => track.stop());
      practiceStreamRef.current = null;
      stopSpeaking();
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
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

  function abortPrimaryStream() {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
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
    setNotesData(null);
    setNotesError(null);
    setNotesOpen(false);
  }

  function stopTts() {
    speakingTokenRef.current += 1;
    stopSpeaking();
    setSpeakingKey(null);
  }

  function handleToggleSpeechRate() {
    const nextRate: SpeechRate = speechRate === 1 ? 0.75 : 1;
    setSpeechRate(nextRate);
    if (speakingKey !== null && !setActiveAudioRate(nextRate)) {
      stopTts();
    }
  }

  function abortPracticeRequest() {
    if (practiceAbortRef.current) {
      practiceAbortRef.current.abort();
      practiceAbortRef.current = null;
    }
    setPracticeLoading(false);
  }

  function stopPracticeRecording(discard = false) {
    practiceDiscardRef.current = discard;
    if (practiceTimerRef.current !== null) {
      window.clearInterval(practiceTimerRef.current);
      practiceTimerRef.current = null;
    }
    setPracticeRecording(false);
    setPracticeRecordingSec(0);
    setPracticeKey(null);
    if (discard) {
      setPracticeTarget(null);
      practiceLastKeyRef.current = null;
    }
    if (
      practiceRecorderRef.current &&
      practiceRecorderRef.current.state !== "inactive"
    ) {
      practiceRecorderRef.current.stop();
    } else {
      practiceStreamRef.current?.getTracks().forEach((track) => track.stop());
      practiceStreamRef.current = null;
    }
  }

  function resetPracticeState() {
    abortPracticeRequest();
    if (
      practiceRecording ||
      (practiceRecorderRef.current &&
        practiceRecorderRef.current.state !== "inactive")
    ) {
      stopPracticeRecording(true);
    }
    setPracticeKey(null);
    setPracticeTarget(null);
    setPracticeError(null);
    setPracticeFeedback(null);
    practiceLastKeyRef.current = null;
  }

  function dismissPracticePanel() {
    setPracticeError(null);
    setPracticeFeedback(null);
    setPracticeTarget(null);
    setPracticeKey(null);
    practiceLastKeyRef.current = null;
  }

  async function evaluatePracticeAudio(
    blob: Blob,
    mimeType: string,
    target: string,
  ) {
    abortPracticeRequest();
    setPracticeError(null);
    setPracticeFeedback(null);
    setPracticeLoading(true);

    const controller = new AbortController();
    practiceAbortRef.current = controller;

    try {
      const audible = await hasAudibleAudio(blob);
      if (controller.signal.aborted || practiceAbortRef.current !== controller) {
        return;
      }
      if (!audible) {
        setPracticeError(
          "No speech detected — check that your microphone isn't muted and try again.",
        );
        return;
      }

      const audioBase64 = await blobToBase64(blob);
      if (controller.signal.aborted || practiceAbortRef.current !== controller) {
        return;
      }

      const response = await fetch("/api/pronunciation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          audioBase64,
          mimeType: mimeType || blob.type || "audio/webm",
          targetText: target,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        let message = `Could not evaluate pronunciation (${response.status}).`;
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
            // Fall back to default message.
          }
        }
        if (practiceAbortRef.current !== controller) {
          return;
        }
        if (response.status === 429) {
          startRetryCountdown(parseRetryAfterSeconds(response, bodyRetryAfter));
          setPracticeError(null);
          return;
        }
        setPracticeError(message);
        return;
      }

      const data = (await response.json()) as {
        verdict?: unknown;
        summary?: unknown;
        heard?: unknown;
        tips?: unknown;
      };
      if (practiceAbortRef.current !== controller) {
        return;
      }

      const verdict =
        typeof data.verdict === "string" &&
        VALID_PRONUNCIATION_VERDICTS.has(data.verdict as PronunciationVerdict)
          ? (data.verdict as PronunciationVerdict)
          : null;
      const summary =
        typeof data.summary === "string" ? data.summary.trim() : "";

      if (!verdict || !summary) {
        setPracticeError("Received an unexpected pronunciation response.");
        return;
      }

      const heard = typeof data.heard === "string" ? data.heard.trim() : "";
      const rawTips = Array.isArray(data.tips) ? data.tips : [];
      const tips: PronunciationTip[] = rawTips
        .filter(
          (item): item is Record<string, unknown> =>
            Boolean(item) && typeof item === "object",
        )
        .filter(
          (item) =>
            typeof item.word === "string" &&
            typeof item.issue === "string" &&
            typeof item.tip === "string",
        )
        .map((item) => ({
          word: (item.word as string).trim(),
          issue: (item.issue as string).trim(),
          tip: (item.tip as string).trim(),
        }))
        .filter((item) => item.word && item.issue && item.tip);

      setPracticeFeedback({
        verdict,
        summary,
        heard,
        tips,
      });
    } catch (err) {
      if (controller.signal.aborted || practiceAbortRef.current !== controller) {
        return;
      }
      setPracticeError(
        err instanceof Error
          ? err.message
          : "Could not reach /api/pronunciation. Check your connection.",
      );
    } finally {
      if (practiceAbortRef.current === controller) {
        practiceAbortRef.current = null;
        setPracticeLoading(false);
      }
    }
  }

  async function handlePractice(key: string, rawTarget: string) {
    if (practiceRecording && practiceKey === key) {
      stopPracticeRecording(false);
      return;
    }

    if (
      practiceRecording ||
      practiceLoading ||
      isStreaming ||
      mediaBusy !== null ||
      isOffline ||
      retryAfterSec > 0
    ) {
      return;
    }

    const target = trimPracticeTarget(rawTarget);
    if (!target) {
      return;
    }

    if (isRecording) {
      stopRecording(true);
    }
    stopTts();
    abortPracticeRequest();

    setPracticeError(null);
    setPracticeFeedback(null);
    setPracticeTarget(target);
    practiceLastKeyRef.current = key;

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setPracticeError("Voice recording is not supported in this browser.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      practiceStreamRef.current = stream;

      const mimeType = pickAudioMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      practiceRecorderRef.current = recorder;
      const chunks: Blob[] = [];
      practiceChunksRef.current = chunks;
      practiceDiscardRef.current = false;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunks.push(event.data);
        }
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        if (practiceStreamRef.current === stream) {
          practiceStreamRef.current = null;
        }
        const isCurrentRecorder = practiceRecorderRef.current === recorder;
        if (isCurrentRecorder) {
          practiceRecorderRef.current = null;
        }
        if (!isCurrentRecorder) {
          return;
        }
        if (practiceTimerRef.current !== null) {
          window.clearInterval(practiceTimerRef.current);
          practiceTimerRef.current = null;
        }
        setPracticeRecording(false);
        setPracticeRecordingSec(0);
        setPracticeKey(null);
        practiceChunksRef.current = [];

        if (practiceDiscardRef.current || chunks.length === 0) {
          return;
        }

        const resolvedMime =
          recorder.mimeType || mimeType || chunks[0]?.type || "audio/webm";
        const blob = new Blob(chunks, { type: resolvedMime });
        if (blob.size < 256) {
          setPracticeError(
            "Recording was too short. Speak for at least a second and try again.",
          );
          return;
        }

        void evaluatePracticeAudio(blob, resolvedMime, target);
      };

      recorder.start(250);
      setPracticeKey(key);
      setPracticeRecording(true);
      setPracticeRecordingSec(0);

      const startedAt = Date.now();
      practiceTimerRef.current = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - startedAt) / 1000);
        setPracticeRecordingSec(elapsed);
        if (elapsed >= MAX_PRACTICE_SEC) {
          stopPracticeRecording(false);
        }
      }, 250);
    } catch {
      setPracticeKey(null);
      setPracticeRecording(false);
      setPracticeError(
        "Microphone access was denied. Allow mic permission in your browser and try again.",
      );
    }
  }

  function abortMediaRequest() {
    if (mediaAbortRef.current) {
      mediaAbortRef.current.abort();
      mediaAbortRef.current = null;
    }
    setMediaBusy(null);
  }

  function stopRecording(discard = false) {
    discardRecordingRef.current = discard;
    speechControllerRef.current?.stop();
    speechControllerRef.current = null;
    setLiveDictationActive(false);
    if (recordingTimerRef.current !== null) {
      window.clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    setIsRecording(false);
    setRecordingSec(0);
    if (discard && liveTranscriptRef.current) {
      liveTranscriptRef.current = "";
      applyExtractedText(voiceBaseTextRef.current, false);
    }
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== "inactive"
    ) {
      mediaRecorderRef.current.stop();
    } else {
      mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
  }

  function applyExtractedText(nextText: string, shouldFocus = true) {
    const capped = nextText.slice(0, MAX_CHARS);
    setText(capped);

    let nextDirection = direction;
    let nextLanguage = language;
    if (autoDetect) {
      const detection = detectDirection(capped);
      if (detection.direction) {
        nextDirection = detection.direction;
        setDirection(detection.direction);
      }
      if (detection.language) {
        nextLanguage = detection.language;
        setLanguage(detection.language);
      }
    }

    reconcileStatus({
      task,
      text: capped.trim(),
      direction: nextDirection,
      language: nextLanguage,
      mode,
      spokenTone,
      politeEnding,
    });
    if (shouldFocus) {
      textareaRef.current?.focus();
    }
  }

  async function handleImageFile(file: File) {
    if (isOffline || retryAfterSec > 0) {
      return;
    }
    if (isRecording) {
      stopRecording(true);
    }
    if (practiceRecording) {
      stopPracticeRecording(true);
    }
    abortMediaRequest();
    setMediaNotice(null);
    setMediaBusy("image");

    const controller = new AbortController();
    mediaAbortRef.current = controller;

    try {
      const prepared = await prepareImageForOcr(file);
      if (controller.signal.aborted || mediaAbortRef.current !== controller) {
        return;
      }

      const response = await fetch("/api/extract-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageBase64: prepared.base64,
          mimeType: prepared.mimeType,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        let message = `Could not read image (${response.status}).`;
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
            // Fall back to default message.
          }
        }
        if (mediaAbortRef.current !== controller) {
          return;
        }
        if (response.status === 429) {
          startRetryCountdown(parseRetryAfterSeconds(response, bodyRetryAfter));
          return;
        }
        setMediaNotice({ kind: "error", text: message });
        return;
      }

      const data = (await response.json()) as {
        text?: unknown;
        truncated?: unknown;
      };
      if (mediaAbortRef.current !== controller) {
        return;
      }

      const extracted = typeof data.text === "string" ? data.text.trim() : "";
      if (!extracted) {
        setMediaNotice({
          kind: "info",
          text: "No readable text found in that image.",
        });
        return;
      }

      applyExtractedText(extracted);
      if (data.truncated === true) {
        setMediaNotice({
          kind: "info",
          text: `Image text was trimmed to the ${MAX_CHARS.toLocaleString()}-character limit.`,
        });
      }
    } catch (err) {
      if (controller.signal.aborted || mediaAbortRef.current !== controller) {
        return;
      }
      setMediaNotice({
        kind: "error",
        text:
          err instanceof Error
            ? err.message
            : "Could not extract text from that image.",
      });
    } finally {
      if (mediaAbortRef.current === controller) {
        mediaAbortRef.current = null;
        setMediaBusy(null);
      }
    }
  }

  function handleImageInputChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) {
      void handleImageFile(file);
    }
  }

  function handleSourcePaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const items = event.clipboardData?.items;
    if (!items) {
      return;
    }
    for (const item of Array.from(items)) {
      if (item.kind === "file" && item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          event.preventDefault();
          void handleImageFile(file);
          return;
        }
      }
    }
  }

  function handleSourceDragOver(event: DragEvent<HTMLElement>) {
    if (Array.from(event.dataTransfer.types).includes("Files")) {
      event.preventDefault();
      if (!isDraggingImage) {
        setIsDraggingImage(true);
      }
    }
  }

  function handleSourceDragLeave(event: DragEvent<HTMLElement>) {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setIsDraggingImage(false);
    }
  }

  function handleSourceDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    setIsDraggingImage(false);
    const file = Array.from(event.dataTransfer.files).find((f) =>
      f.type.startsWith("image/"),
    );
    if (file) {
      void handleImageFile(file);
    }
  }

  async function transcribeAudioBlob(
    blob: Blob,
    mimeType: string,
    baseText: string,
    hadLiveTranscript: boolean,
  ) {
    abortMediaRequest();
    setVoiceBusyLabel(
      hadLiveTranscript
        ? "Polishing transcript with Gemini…"
        : "Transcribing voice…",
    );
    setMediaBusy("voice");
    setMediaNotice(null);

    const controller = new AbortController();
    mediaAbortRef.current = controller;

    try {
      const audible = await hasAudibleAudio(blob);
      if (controller.signal.aborted || mediaAbortRef.current !== controller) {
        return;
      }
      if (!audible) {
        if (!hadLiveTranscript) {
          setMediaNotice({
            kind: "info",
            text: "No speech detected — check that your microphone isn't muted and try again.",
          });
        }
        return;
      }

      const audioBase64 = await blobToBase64(blob);
      if (controller.signal.aborted || mediaAbortRef.current !== controller) {
        return;
      }

      const response = await fetch("/api/transcribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          audioBase64,
          mimeType: mimeType || blob.type || "audio/webm",
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        let message = `Could not transcribe voice (${response.status}).`;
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
            // Fall back to default message.
          }
        }
        if (mediaAbortRef.current !== controller) {
          return;
        }
        if (response.status === 429) {
          startRetryCountdown(parseRetryAfterSeconds(response, bodyRetryAfter));
          return;
        }
        setMediaNotice({
          kind: hadLiveTranscript ? "info" : "error",
          text: hadLiveTranscript
            ? "Kept live dictation (Gemini polish unavailable)."
            : message,
        });
        return;
      }

      const data = (await response.json()) as {
        text?: unknown;
        truncated?: unknown;
      };
      if (mediaAbortRef.current !== controller) {
        return;
      }

      const transcript = typeof data.text === "string" ? data.text.trim() : "";
      if (!transcript) {
        if (!hadLiveTranscript) {
          setMediaNotice({
            kind: "info",
            text: "No speech detected in that recording.",
          });
        }
        return;
      }

      const combined = baseText ? `${baseText} ${transcript}` : transcript;
      applyExtractedText(combined);

      if (data.truncated === true || combined.length > MAX_CHARS) {
        setMediaNotice({
          kind: "info",
          text: `Transcript was trimmed to the ${MAX_CHARS.toLocaleString()}-character limit.`,
        });
      }
    } catch (err) {
      if (controller.signal.aborted || mediaAbortRef.current !== controller) {
        return;
      }
      setMediaNotice({
        kind: hadLiveTranscript ? "info" : "error",
        text: hadLiveTranscript
          ? "Kept live dictation (could not reach Gemini polish)."
          : err instanceof Error
            ? err.message
            : "Could not transcribe that recording.",
      });
    } finally {
      if (mediaAbortRef.current === controller) {
        mediaAbortRef.current = null;
        setMediaBusy(null);
      }
    }
  }

  async function handleToggleRecording() {
    if (isRecording) {
      stopRecording(false);
      return;
    }

    if (isOffline || retryAfterSec > 0 || mediaBusy !== null) {
      return;
    }

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setMediaNotice({
        kind: "error",
        text: "Voice recording is not supported in this browser.",
      });
      return;
    }

    resetPracticeState();
    stopTts();
    setMediaNotice(null);

    const baseText = textRef.current.trim();
    voiceBaseTextRef.current = baseText;
    liveTranscriptRef.current = "";

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const mimeType = pickAudioMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];
      discardRecordingRef.current = false;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        speechControllerRef.current?.stop();
        speechControllerRef.current = null;
        setLiveDictationActive(false);
        stream.getTracks().forEach((track) => track.stop());
        if (mediaStreamRef.current === stream) {
          mediaStreamRef.current = null;
        }
        if (mediaRecorderRef.current === recorder) {
          mediaRecorderRef.current = null;
        }
        if (recordingTimerRef.current !== null) {
          window.clearInterval(recordingTimerRef.current);
          recordingTimerRef.current = null;
        }
        setIsRecording(false);
        setRecordingSec(0);

        const chunks = audioChunksRef.current;
        audioChunksRef.current = [];
        const hadLiveTranscript = Boolean(liveTranscriptRef.current.trim());
        if (discardRecordingRef.current || chunks.length === 0) {
          return;
        }

        const resolvedMime =
          recorder.mimeType || mimeType || chunks[0]?.type || "audio/webm";
        const blob = new Blob(chunks, { type: resolvedMime });
        if (blob.size < 256) {
          if (!hadLiveTranscript) {
            setMediaNotice({
              kind: "info",
              text: "Recording was too short. Hold for at least a second and try again.",
            });
          }
          return;
        }

        void transcribeAudioBlob(blob, resolvedMime, baseText, hadLiveTranscript);
      };

      recorder.start(250);
      setIsRecording(true);
      setRecordingSec(0);

      const liveController = startLiveSpeechRecognition(
        sourceLang,
        (liveTranscript) => {
          liveTranscriptRef.current = liveTranscript;
          const combined = baseText
            ? `${baseText} ${liveTranscript}`
            : liveTranscript;
          applyExtractedText(combined, false);
        },
      );
      speechControllerRef.current = liveController;
      setLiveDictationActive(Boolean(liveController));

      const startedAt = Date.now();
      recordingTimerRef.current = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - startedAt) / 1000);
        setRecordingSec(elapsed);
        if (elapsed >= MAX_RECORDING_SEC) {
          stopRecording(false);
        }
      }, 250);
    } catch {
      setMediaNotice({
        kind: "error",
        text: "Microphone access was denied. Allow mic permission in your browser and try again.",
      });
    }
  }

  function handleSpeak(key: string, spokenText: string, lang: Language) {
    if (speakingKey === key) {
      stopTts();
      return;
    }
    if (!spokenText.trim() || !ttsAvailable) {
      return;
    }
    const token = ++speakingTokenRef.current;
    const started = speakTextWithAi(
      spokenText,
      lang,
      {
        onLoading: () => {
          if (speakingTokenRef.current === token) {
            setSpeakingKey(key);
          }
        },
        onStart: () => {
          if (speakingTokenRef.current === token) {
            setSpeakingKey(key);
          }
        },
        onEnd: () => {
          if (speakingTokenRef.current === token) {
            setSpeakingKey(null);
          }
        },
        onError: () => {
          if (speakingTokenRef.current === token) {
            setSpeakingKey(null);
          }
        },
        onRateLimit: (seconds) => {
          startRetryCountdown(seconds);
        },
      },
      speechRate,
    );
    if (started && speakingTokenRef.current === token) {
      setSpeakingKey(key);
    } else if (!started && speakingTokenRef.current === token) {
      setSpeakingKey(null);
    }
  }

  function reconcileStatus(next: RunSnapshot) {
    if (abortControllerRef.current) {
      abortPrimaryStream();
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

  function handleTaskChange(nextTask: AppTask) {
    if (nextTask === task) {
      return;
    }
    abortPrimaryStream();
    stopTts();
    clearCopyTimer();
    resetNotesState();
    resetPracticeState();
    setActiveHistoryId(null);

    let nextDirection = direction;
    let nextLanguage = language;

    if (autoDetect && text.trim()) {
      const detection = detectDirection(text);
      if (detection.direction) {
        nextDirection = detection.direction;
      }
      if (detection.language) {
        nextLanguage = detection.language;
      }
    } else if (nextTask === "grammar") {
      nextLanguage = direction === "th-to-en" ? "th" : "en";
    } else {
      nextDirection = language === "th" ? "th-to-en" : "en-to-th";
    }

    setTask(nextTask);
    setDirection(nextDirection);
    setLanguage(nextLanguage);
    setOutput("");
    setError(null);
    setMeta(null);
    setLatencyMs(null);
    setShowDiff(false);
    setPolishedFromText(null);
    lastRunRef.current = null;
    setStatus("idle");
  }

  function handleTextChange(event: ChangeEvent<HTMLTextAreaElement>) {
    const nextText = event.target.value;
    if (speakingKey === "source") {
      stopTts();
    }
    setText(nextText);

    let nextDirection = direction;
    let nextLanguage = language;
    if (autoDetect) {
      const detection = detectDirection(nextText);
      if (detection.direction) {
        nextDirection = detection.direction;
        setDirection(detection.direction);
      }
      if (detection.language) {
        nextLanguage = detection.language;
        setLanguage(detection.language);
      }
    }

    reconcileStatus({
      task,
      text: nextText.trim(),
      direction: nextDirection,
      language: nextLanguage,
      mode,
      spokenTone,
      politeEnding,
    });
  }

  function handleSampleSelect(sample: SamplePrompt) {
    abortPrimaryStream();
    abortNotesRequest();
    if (speakingKey === "source") {
      stopTts();
    }
    clearCopyTimer();

    const detection = detectDirection(sample.text);
    const nextDirection = detection.direction ?? direction;
    const nextLanguage = detection.language ?? language;
    const nextSnapshot: RunSnapshot = {
      task,
      text: sample.text.trim(),
      direction: nextDirection,
      language: nextLanguage,
      mode,
      spokenTone,
      politeEnding,
    };

    setText(sample.text);
    setAutoDetect(true);
    setDirection(nextDirection);
    setLanguage(nextLanguage);
    setError(null);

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

    textareaRef.current?.focus();
  }

  function handleModeChange(nextMode: RegisterMode) {
    if (nextMode === mode) {
      return;
    }
    setMode(nextMode);
    reconcileStatus({
      task,
      text: text.trim(),
      direction,
      language,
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
      task,
      text: text.trim(),
      direction,
      language,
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
      task,
      text: text.trim(),
      direction,
      language,
      mode,
      spokenTone,
      politeEnding: nextEnding,
    });
  }

  function handleToggleGrammarLanguage() {
    const nextLanguage: Language = language === "en" ? "th" : "en";
    const nextDirection: Direction =
      nextLanguage === "th" ? "th-to-en" : "en-to-th";
    setLanguage(nextLanguage);
    setDirection(nextDirection);
    setAutoDetect(false);
    reconcileStatus({
      task,
      text: text.trim(),
      direction: nextDirection,
      language: nextLanguage,
      mode,
      spokenTone,
      politeEnding,
    });
  }

  function handleSwap() {
    abortPrimaryStream();
    stopTts();
    clearCopyTimer();
    resetNotesState();
    resetPracticeState();
    setActiveHistoryId(null);

    const nextDirection: Direction =
      direction === "th-to-en" ? "en-to-th" : "th-to-en";
    const nextLanguage: Language =
      nextDirection === "th-to-en" ? "th" : "en";
    setDirection(nextDirection);
    setLanguage(nextLanguage);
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
    setAutoDetect(true);
    const detection = detectDirection(text);
    const nextDirection = detection.direction ?? direction;
    const nextLanguage = detection.language ?? language;
    if (detection.direction) {
      setDirection(detection.direction);
    }
    if (detection.language) {
      setLanguage(detection.language);
    }

    const nextSnapshot: RunSnapshot = {
      task,
      text: text.trim(),
      direction: nextDirection,
      language: nextLanguage,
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
  }

  function handleClear() {
    abortPrimaryStream();
    abortMediaRequest();
    if (isRecording) {
      stopRecording(true);
    }
    stopTts();
    clearCopyTimer();
    resetNotesState();
    resetPracticeState();
    setMediaNotice(null);
    setActiveHistoryId(null);
    setText("");
    setOutput("");
    setError(null);
    setMeta(null);
    setLatencyMs(null);
    setShowDiff(false);
    setPolishedFromText(null);
    setAutoDetect(true);
    lastRunRef.current = null;
    setStatus("idle");
    textareaRef.current?.focus();
  }

  function handleStop() {
    if (!abortControllerRef.current) {
      return;
    }
    abortPrimaryStream();
    setStatus(output.length > 0 ? "stopped" : "idle");
  }

  function handleSelectHistoryEntry(entry: HistoryEntry) {
    abortPrimaryStream();
    stopTts();
    clearCopyTimer();
    resetNotesState();
    resetPracticeState();

    const restoredTask: AppTask = entry.task ?? "translate";
    const restoredLanguage: Language =
      entry.language ?? (entry.direction === "th-to-en" ? "th" : "en");
    const restoredTone: SpokenTone = entry.spokenTone ?? "polite";
    const restoredEnding: PoliteEnding = entry.politeEnding ?? "neutral";

    setTask(restoredTask);
    setText(entry.text);
    setDirection(entry.direction);
    setLanguage(restoredLanguage);
    setMode(entry.mode);
    setSpokenTone(restoredTone);
    setPoliteEnding(restoredEnding);
    setAutoDetect(false);
    setOutput(entry.translation);
    setMeta({ provider: entry.provider, model: entry.model });
    setLatencyMs(null);
    setError(null);
    setShowDiff(false);
    setPolishedFromText(restoredTask === "grammar" ? entry.text.trim() : null);
    setStatus("done");
    setActiveHistoryId(entry.id);

    lastRunRef.current = {
      task: restoredTask,
      text: entry.text.trim(),
      direction: entry.direction,
      language: restoredLanguage,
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
      task: AppTask;
      sourceText: string;
      translation: string;
      direction?: Direction;
      language?: Language;
      mode: RegisterMode;
      spokenTone?: SpokenTone;
      politeEnding?: PoliteEnding;
    } = {
      task: snapshot.task,
      sourceText: snapshot.text,
      translation: output,
      mode: snapshot.mode,
    };

    if (snapshot.task === "translate") {
      payload.direction = snapshot.direction;
    } else {
      payload.language = snapshot.language;
    }

    const snapshotTargetIsThai =
      snapshot.task === "translate"
        ? snapshot.direction === "en-to-th"
        : snapshot.language === "th";

    payload.spokenTone = snapshot.spokenTone;
    if (
      snapshot.mode === "spoken" &&
      snapshot.spokenTone === "polite" &&
      snapshotTargetIsThai
    ) {
      payload.politeEnding = snapshot.politeEnding;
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
        let message = `Could not load learning notes (${response.status}).`;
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

      const data = (await response.json()) as {
        notes?: unknown;
        vocabulary?: unknown;
        examples?: unknown;
      };
      if (notesAbortRef.current !== controller) {
        return;
      }

      if (
        !Array.isArray(data.notes) &&
        !Array.isArray(data.vocabulary) &&
        !Array.isArray(data.examples)
      ) {
        setNotesError("Received an unexpected learning notes response.");
        return;
      }

      const rawNotes = Array.isArray(data.notes) ? data.notes : [];
      const rawVocab = Array.isArray(data.vocabulary) ? data.vocabulary : [];
      const rawExamples = Array.isArray(data.examples) ? data.examples : [];

      const validNotes: PhrasingNote[] = rawNotes
        .filter(
          (item): item is Record<string, unknown> =>
            Boolean(item) && typeof item === "object",
        )
        .filter(
          (item) =>
            typeof item.phrase === "string" && typeof item.note === "string",
        )
        .map((item) => ({
          phrase: (item.phrase as string).trim(),
          note: (item.note as string).trim(),
          tag:
            typeof item.tag === "string" && item.tag.trim()
              ? item.tag.trim()
              : undefined,
          thaiTip:
            typeof item.thaiTip === "string" && item.thaiTip.trim()
              ? item.thaiTip.trim()
              : undefined,
          alternative:
            typeof item.alternative === "string" && item.alternative.trim()
              ? item.alternative.trim()
              : undefined,
        }))
        .filter((item) => item.phrase && item.note);

      const validVocabulary: VocabItem[] = rawVocab
        .filter(
          (item): item is Record<string, unknown> =>
            Boolean(item) && typeof item === "object",
        )
        .filter(
          (item) =>
            typeof item.term === "string" && typeof item.meaning === "string",
        )
        .map((item) => {
          const collocations = Array.isArray(item.collocations)
            ? item.collocations
                .filter((entry): entry is string => typeof entry === "string")
                .map((entry) => entry.trim())
                .filter(Boolean)
            : [];
          return {
            term: (item.term as string).trim(),
            pos: typeof item.pos === "string" ? item.pos.trim() : "",
            meaning: (item.meaning as string).trim(),
            ipa:
              typeof item.ipa === "string" && item.ipa.trim()
                ? item.ipa.trim()
                : undefined,
            stress:
              typeof item.stress === "string" && item.stress.trim()
                ? item.stress.trim()
                : undefined,
            level:
              typeof item.level === "string" && item.level.trim()
                ? item.level.trim()
                : undefined,
            usageNote:
              typeof item.usageNote === "string" && item.usageNote.trim()
                ? item.usageNote.trim()
                : undefined,
            collocations: collocations.length > 0 ? collocations : undefined,
          };
        })
        .filter((item) => item.term && item.meaning);

      const validExamples: ExampleSentence[] = rawExamples
        .filter(
          (item): item is Record<string, unknown> =>
            Boolean(item) && typeof item === "object",
        )
        .filter(
          (item) =>
            typeof item.sentence === "string" &&
            typeof item.translation === "string",
        )
        .map((item) => ({
          sentence: (item.sentence as string).trim(),
          translation: (item.translation as string).trim(),
          context:
            typeof item.context === "string" && item.context.trim()
              ? item.context.trim()
              : undefined,
          pattern:
            typeof item.pattern === "string" && item.pattern.trim()
              ? item.pattern.trim()
              : undefined,
          note:
            typeof item.note === "string" && item.note.trim()
              ? item.note.trim()
              : undefined,
        }))
        .filter((item) => item.sentence && item.translation);

      setNotesData({
        notes: validNotes,
        vocabulary: validVocabulary,
        examples: validExamples,
      });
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

  async function handleRun() {
    const trimmed = text.trim();
    if (!trimmed || isOffline || retryAfterSec > 0) {
      return;
    }

    abortPrimaryStream();
    stopTts();
    clearCopyTimer();
    resetNotesState();
    resetPracticeState();
    setActiveHistoryId(null);

    const snapshot: RunSnapshot = {
      task,
      text: trimmed,
      direction,
      language,
      mode,
      spokenTone,
      politeEnding,
    };

    const currentTargetIsThai =
      task === "translate" ? direction === "en-to-th" : language === "th";

    const payload: Record<string, unknown> =
      task === "translate"
        ? {
            text: trimmed,
            direction,
            mode,
            stream: true,
          }
        : {
            text: trimmed,
            language,
            mode,
            stream: true,
          };

    payload.spokenTone = spokenTone;
    if (mode === "spoken" && spokenTone === "polite" && currentTargetIsThai) {
      payload.politeEnding = politeEnding;
    }

    const primaryController = new AbortController();
    abortControllerRef.current = primaryController;

    setError(null);
    setOutput("");
    setMeta(null);
    setLatencyMs(null);
    setShowDiff(false);
    setPolishedFromText(task === "grammar" ? trimmed : null);
    setStatus("streaming");

    await runTextStream({
      endpoint: task === "translate" ? "/api/translate" : "/api/grammar",
      controller: primaryController,
      payload,
      isCurrent: () => abortControllerRef.current === primaryController,
      onMeta: (nextMeta) => setMeta(nextMeta),
      onDelta: (accumulated) => setOutput(accumulated),
      onDone: ({ output: finalOutput, meta: doneMeta, latencyMs: doneLatency }) => {
        if (doneLatency !== null) {
          setLatencyMs(doneLatency);
        }
        lastRunRef.current = snapshot;
        setStatus("done");

        if (finalOutput.trim().length > 0) {
          const historyEntry: Omit<HistoryEntry, "id" | "createdAt"> = {
            task: snapshot.task,
            text: snapshot.text,
            translation: finalOutput,
            direction: snapshot.direction,
            ...(snapshot.task === "grammar"
              ? { language: snapshot.language }
              : {}),
            mode: snapshot.mode,
            provider: doneMeta?.provider ?? "gemini",
            model: doneMeta?.model ?? defaultModel,
          };
          historyEntry.spokenTone = snapshot.spokenTone;
          if (snapshot.mode === "spoken") {
            const snapshotTargetIsThai =
              snapshot.task === "translate"
                ? snapshot.direction === "en-to-th"
                : snapshot.language === "th";
            if (snapshot.spokenTone === "polite" && snapshotTargetIsThai) {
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
    });
  }

  const geminiModel = meta?.model ?? defaultModel;

  const sourceLang: Language =
    task === "translate"
      ? direction === "th-to-en"
        ? "th"
        : "en"
      : language;
  const targetLang: Language =
    task === "translate"
      ? direction === "en-to-th"
        ? "th"
        : "en"
      : language;
  const sourceLangLabel = sourceLang === "th" ? "Thai" : "English";
  const samplePrompts =
    task === "translate" ? TRANSLATE_SAMPLE_PROMPTS : GRAMMAR_SAMPLE_PROMPTS;
  const hasSourceText = text.trim().length > 0;
  const hasOutput = output.length > 0;
  const isSourceSpeaking = speakingKey === "source";
  const isOutputSpeaking = speakingKey === "output";
  const isNearLimit = text.length >= NEAR_LIMIT_CHARS;
  const showEndingControl =
    mode === "spoken" && spokenTone === "polite" && targetLang === "th";
  const isStreaming = status === "streaming";
  const showTargetActions = hasOutput && !isStreaming;
  const canShowDiff =
    task === "grammar" &&
    showTargetActions &&
    polishedFromText !== null &&
    polishedFromText.trim() !== output.trim();
  const diffSegments = useMemo<DiffSegment[] | null>(() => {
    if (!showDiff || !canShowDiff || polishedFromText === null) {
      return null;
    }
    return computeInlineDiff(polishedFromText, output, targetLang);
  }, [showDiff, canShowDiff, polishedFromText, output, targetLang]);
  const showTargetStatus = status !== "idle" || hasOutput;
  const sourceListenDisabled =
    isRecording || practiceRecording || mediaBusy !== null;
  const isOutputPracticing = practiceKey === "output" && practiceRecording;
  const practiceDisabled =
    isStreaming ||
    isRecording ||
    mediaBusy !== null ||
    isOffline ||
    retryAfterSec > 0 ||
    practiceRecording ||
    practiceLoading;
  const outputPracticeDisabled =
    isOutputPracticing ? false : !output || practiceDisabled;
  const showNotesShelf =
    output.length > 0 && (status === "done" || status === "stale");
  const translateDisabled =
    !text.trim() ||
    isStreaming ||
    isRecording ||
    mediaBusy !== null ||
    isOffline ||
    retryAfterSec > 0;
  const mediaInputDisabled = isOffline || retryAfterSec > 0 || mediaBusy !== null;
  const notesDisabled = isOffline || retryAfterSec > 0;

  useEffect(() => {
    translateActionRef.current = {
      disabled: translateDisabled,
      run: () => void handleRun(),
    };
  });

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--bg-frame)] pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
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

          <div className="no-scrollbar order-3 flex w-full flex-nowrap items-center gap-1 overflow-x-auto border-t border-[var(--hairline)] pt-2 pb-0.5 sm:order-2 sm:min-w-0 sm:flex-1 sm:flex-wrap sm:gap-2.5 sm:overflow-visible sm:border-t-0 sm:pt-0 sm:pb-0 sm:pr-3">
            <div
              role="group"
              aria-label="Task mode"
              className="inline-flex shrink-0 items-center rounded-[4px] border border-[var(--hairline)] bg-[var(--bg-surface)] p-0.5"
            >
              {(
                [
                  ["translate", "Translate"],
                  ["grammar", "Polish"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={task === value}
                  onClick={() => handleTaskChange(value)}
                  className={`min-h-8 whitespace-nowrap rounded-[3px] px-1.5 py-1 text-xs font-medium transition-colors sm:min-h-0 sm:px-2.5 ${
                    task === value
                      ? "bg-[var(--accent)] text-white"
                      : "text-[var(--ink-secondary)] hover:bg-[var(--bg-frame)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <span
              className="hidden h-5 w-px bg-[var(--hairline)] sm:block"
              aria-hidden="true"
            />

            <div
              role="group"
              aria-label="Register mode"
              className="inline-flex shrink-0 items-center rounded-[4px] border border-[var(--hairline)] bg-[var(--bg-surface)] p-0.5"
            >
              {(
                [
                  ["written", "Written"],
                  ["spoken", "Spoken"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={mode === value}
                  onClick={() => handleModeChange(value)}
                  className={`min-h-8 whitespace-nowrap rounded-[3px] px-1.5 py-1 text-xs font-medium transition-colors sm:min-h-0 sm:px-2.5 ${
                    mode === value
                      ? "bg-[var(--accent)] text-white"
                      : "text-[var(--ink-secondary)] hover:bg-[var(--bg-frame)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <span
              className="hidden h-5 w-px bg-[var(--hairline)] sm:block"
              aria-hidden="true"
            />
            <div
              role="group"
              aria-label="Tone"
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
                  className={`min-h-8 whitespace-nowrap rounded-[3px] px-1.5 py-1 text-xs font-medium transition-colors sm:min-h-0 sm:px-2.5 ${
                    spokenTone === value
                      ? "bg-[var(--accent)] text-white"
                      : "text-[var(--ink-secondary)] hover:bg-[var(--bg-frame)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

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
                    className={`min-h-8 whitespace-nowrap rounded-[3px] px-2 py-1 text-xs font-medium transition-colors sm:min-h-0 sm:px-2.5 ${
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
                    className={`min-h-8 whitespace-nowrap rounded-[3px] px-2 py-1 text-xs font-medium transition-colors sm:min-h-0 sm:px-2.5 ${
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
                    className={`min-h-8 whitespace-nowrap rounded-[3px] px-2 py-1 text-xs font-medium transition-colors sm:min-h-0 sm:px-2.5 ${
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
              aria-pressed={historyOpen}
              onClick={() => setHistoryOpen((prev) => !prev)}
              className={`inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap border-r border-[var(--hairline)] px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-offset-[-2px] lg:h-12 lg:min-h-0 lg:border-r-0 lg:px-3.5 lg:py-0 ${
                historyOpen
                  ? "bg-[var(--accent-tint)] text-[var(--accent)]"
                  : "bg-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-frame)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <ClockIcon className="h-3.5 w-3.5" />
              <span>History</span>
              {history.length > 0 && (
                <span
                  className={`rounded-[3px] px-1 py-0.5 font-mono text-[11px] leading-none tabular-nums ${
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
              You are offline. Reconnect to translate or load learning notes.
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
          <div className="flex min-w-0 flex-1 flex-col">
            <main className="grid min-w-0 flex-1 grid-cols-1 lg:grid-cols-2">
            {/* Source pane */}
            <section
              aria-label="Source text pane"
              onDragOver={handleSourceDragOver}
              onDragLeave={handleSourceDragLeave}
              onDrop={handleSourceDrop}
              className={`group relative flex min-w-0 flex-col border-b border-[var(--hairline)] transition-colors lg:border-r lg:border-b-0 ${
                isDraggingImage
                  ? "bg-[var(--accent-tint)]/30"
                  : "bg-[var(--bg-surface)]"
              }`}
            >
              <input
                ref={imageInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={handleImageInputChange}
                className="sr-only"
                aria-hidden="true"
                tabIndex={-1}
              />

              <div className="relative flex min-h-12 shrink-0 items-center justify-between gap-2 border-b border-[var(--hairline)] bg-[var(--bg-surface)] px-4 transition-colors group-focus-within:border-b-[var(--accent)] sm:h-11 sm:min-h-0 lg:pl-5 lg:pr-7">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="whitespace-nowrap text-xs font-semibold uppercase tracking-[0.06em] text-[var(--ink-primary)]">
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

                <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
                  <button
                    type="button"
                    disabled={mediaInputDisabled || isRecording}
                    aria-label="Extract text from image"
                    title="Upload image (or paste screenshot with Ctrl+V)"
                    onClick={() => imageInputRef.current?.click()}
                    className="inline-flex h-9 w-9 items-center justify-center gap-1 rounded-[3px] text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-frame)] hover:text-[var(--ink-primary)] disabled:cursor-not-allowed disabled:text-[var(--ink-muted)] disabled:hover:bg-transparent disabled:hover:text-[var(--ink-muted)] sm:h-auto sm:w-auto sm:px-2 sm:py-1"
                  >
                    <ImageIcon className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Image</span>
                  </button>
                  <button
                    type="button"
                    disabled={!isRecording && mediaInputDisabled}
                    aria-pressed={isRecording}
                    aria-label={
                      isRecording ? "Stop voice recording" : "Dictate with microphone"
                    }
                    title={
                      isRecording
                        ? "Stop recording and transcribe"
                        : "Speak Thai or English (max 60s)"
                    }
                    onClick={() => void handleToggleRecording()}
                    className={`inline-flex h-9 min-w-9 items-center justify-center gap-1 rounded-[3px] px-2 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:text-[var(--ink-muted)] disabled:hover:bg-transparent disabled:hover:text-[var(--ink-muted)] sm:h-auto sm:min-w-0 sm:py-1 ${
                      isRecording
                        ? "border border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger)]"
                        : "text-[var(--ink-secondary)] hover:bg-[var(--bg-frame)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    {isRecording ? (
                      <>
                        <StopIcon className="h-3.5 w-3.5" />
                        <span className="font-mono tabular-nums">
                          {formatDuration(recordingSec)}
                        </span>
                      </>
                    ) : (
                      <>
                        <MicIcon className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Voice</span>
                      </>
                    )}
                  </button>
                  {ttsAvailable && hasSourceText && (
                    <div className="inline-flex shrink-0 items-center">
                      <button
                        type="button"
                        disabled={!isSourceSpeaking && sourceListenDisabled}
                        aria-pressed={isSourceSpeaking}
                        aria-label={
                          isSourceSpeaking
                            ? "Stop reading source text"
                            : "Listen to source text"
                        }
                        title={
                          isSourceSpeaking
                            ? "Stop reading aloud"
                            : `Read source aloud (${speechRate === 0.75 ? "0.75×" : "1×"})`
                        }
                        onClick={() => handleSpeak("source", text, sourceLang)}
                        className={`inline-flex h-9 w-9 shrink-0 items-center justify-center gap-1 rounded-[3px] border text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:text-[var(--ink-muted)] disabled:hover:bg-transparent disabled:hover:text-[var(--ink-muted)] sm:h-auto sm:w-auto sm:px-2 sm:py-1 ${
                          isSourceSpeaking
                            ? "border-[var(--accent-tint-border)] bg-[var(--accent-tint)] text-[var(--accent)]"
                            : "border-transparent bg-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-frame)] hover:text-[var(--ink-primary)]"
                        }`}
                      >
                        {isSourceSpeaking ? (
                          <StopIcon className="h-3.5 w-3.5" />
                        ) : (
                          <VolumeIcon className="h-3.5 w-3.5" />
                        )}
                        <span className="hidden sm:inline">
                          {isSourceSpeaking ? "Stop" : "Listen"}
                        </span>
                      </button>
                      {!showTargetActions && (
                        <>
                          <span
                            className="mx-0.5 h-3 w-px bg-[var(--hairline)]"
                            aria-hidden="true"
                          />
                          <button
                            type="button"
                            aria-pressed={speechRate === 0.75}
                            aria-label={`Playback speed ${speechRate === 0.75 ? "0.75×" : "1×"}. Click to switch to ${speechRate === 0.75 ? "1×" : "0.75×"}`}
                            title={
                              speechRate === 0.75
                                ? "Slower playback active — click for 1×"
                                : "Normal playback — click for 0.75×"
                            }
                            onClick={handleToggleSpeechRate}
                            className={`inline-flex h-9 min-w-8 items-center justify-center rounded-[3px] border px-1.5 font-mono text-[11px] leading-none tabular-nums transition-colors sm:h-auto sm:min-w-0 sm:py-1 ${
                              speechRate === 0.75
                                ? "border-[var(--accent-tint-border)] bg-[var(--accent-tint)] text-[var(--accent)]"
                                : "border-transparent text-[var(--ink-muted)] hover:bg-[var(--bg-frame)] hover:text-[var(--ink-primary)]"
                            }`}
                          >
                            {speechRate === 0.75 ? "0.75×" : "1×"}
                          </button>
                        </>
                      )}
                    </div>
                  )}
                  {text.length > 0 && (
                    <button
                      type="button"
                      aria-label="Clear source text"
                      title="Clear source text"
                      onClick={handleClear}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-[3px] text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-frame)] hover:text-[var(--ink-primary)] sm:h-7 sm:w-7"
                    >
                      <ClearIcon className="h-3.5 w-3.5" />
                    </button>
                  )}
                  {task === "translate" ? (
                    <button
                      type="button"
                      aria-label="Swap languages"
                      title="Swap languages"
                      onClick={handleSwap}
                      className="inline-flex h-9 min-w-9 items-center justify-center gap-1.5 rounded-[3px] border border-[var(--hairline)] bg-[var(--bg-surface)] px-2 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--accent-tint-border)] hover:bg-[var(--accent-tint)] hover:text-[var(--accent)] sm:h-7 sm:min-w-0 lg:absolute lg:top-1/2 lg:right-0 lg:z-10 lg:w-7 lg:translate-x-1/2 lg:-translate-y-1/2 lg:justify-center lg:rounded-[4px] lg:px-0"
                    >
                      <SwapIcon className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline lg:hidden">Swap</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      aria-label={
                        language === "en"
                          ? "Switch language to Thai"
                          : "Switch language to English"
                      }
                      title={
                        language === "en"
                          ? "Switch language to Thai"
                          : "Switch language to English"
                      }
                      onClick={handleToggleGrammarLanguage}
                      className="inline-flex h-9 items-center gap-1 rounded-[3px] border border-[var(--hairline)] bg-[var(--bg-surface)] px-2 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--accent-tint-border)] hover:bg-[var(--accent-tint)] hover:text-[var(--accent)] sm:h-7"
                    >
                      <SwapIcon className="h-3.5 w-3.5" />
                      <span>{language === "en" ? "Thai" : "English"}</span>
                    </button>
                  )}
                </div>
              </div>

              <textarea
                ref={textareaRef}
                id="source-text"
                aria-label="Source text"
                lang={sourceLang}
                maxLength={MAX_CHARS}
                spellCheck={false}
                value={text}
                onChange={handleTextChange}
                onPaste={handleSourcePaste}
                placeholder={
                  task === "translate"
                    ? sourceLang === "th"
                      ? "Type or paste Thai text or a screenshot, or use Voice…"
                      : "Type or paste English text or a screenshot, or use Voice…"
                    : sourceLang === "th"
                      ? "Type or paste Thai text or a screenshot to polish…"
                      : "Type or paste English text or a screenshot to polish…"
                }
                className="min-h-[160px] w-full flex-1 resize-none bg-transparent px-4 py-4 text-[17px] leading-[1.78] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none sm:min-h-[220px] lg:min-h-[340px] lg:px-5"
              />

              {isRecording && (
                <div
                  role="status"
                  aria-live="polite"
                  className="flex items-center justify-between gap-2 border-t border-[var(--danger-border)] bg-[var(--danger-bg)]/60 px-4 py-2 text-xs text-[var(--danger)] lg:px-5"
                >
                  <span className="inline-flex items-center gap-2">
                    <span
                      className="h-2 w-2 animate-pulse rounded-full bg-[var(--danger)]"
                      aria-hidden="true"
                    />
                    <span className="tabular-nums">
                      {liveDictationActive
                        ? `Live dictation (${formatDuration(recordingSec)} / 1:00) — click Stop to polish`
                        : `Listening (${formatDuration(recordingSec)} / 1:00) — click Stop to transcribe`}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => stopRecording(true)}
                    className="shrink-0 rounded-[3px] border border-[var(--danger-border)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--danger)] transition-colors hover:bg-[var(--danger-bg)]"
                  >
                    Cancel
                  </button>
                </div>
              )}

              {mediaBusy !== null && (
                <div
                  role="status"
                  aria-live="polite"
                  className="flex items-center justify-between gap-2 border-t border-[var(--accent-tint-border)] bg-[var(--accent-tint)]/60 px-4 py-2 text-xs text-[var(--accent)] lg:px-5"
                >
                  <span className="inline-flex items-center gap-2">
                    <span
                      className="stream-dash-line inline-block h-[2px] w-5"
                      aria-hidden="true"
                    />
                    <span>
                      {mediaBusy === "image"
                        ? "Extracting text from image…"
                        : voiceBusyLabel}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={abortMediaRequest}
                    className="shrink-0 rounded-[3px] border border-[var(--accent-tint-border)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent)] transition-colors hover:bg-[var(--accent-tint)]"
                  >
                    Cancel
                  </button>
                </div>
              )}

              {mediaNotice && !isRecording && mediaBusy === null && (
                <div
                  role={mediaNotice.kind === "error" ? "alert" : "status"}
                  className={`flex items-center justify-between gap-2 border-t px-4 py-2 text-xs lg:px-5 ${
                    mediaNotice.kind === "error"
                      ? "border-[var(--danger-border)] bg-[var(--danger-bg)]/60 text-[var(--danger)]"
                      : "border-[var(--hairline)] bg-[var(--bg-frame)]/60 text-[var(--ink-secondary)]"
                  }`}
                >
                  <span className="min-w-0 break-words">{mediaNotice.text}</span>
                  <button
                    type="button"
                    aria-label="Dismiss notice"
                    onClick={() => setMediaNotice(null)}
                    className="shrink-0 rounded-[3px] p-0.5 transition-colors hover:bg-[var(--bg-surface)]"
                  >
                    <ClearIcon className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {text.trim() === "" && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 pb-3 lg:px-5">
                  <span className="text-[11px] text-[var(--ink-muted)]">
                    Try:
                  </span>
                  {samplePrompts.map((sample) => (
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
                  <span>
                    {task === "translate" ? "to translate" : "to polish"}
                  </span>
                </span>
              </div>
            </section>

            {/* Target pane */}
            <section
              aria-label={
                task === "translate"
                  ? "Translation output pane"
                  : "Polished text pane"
              }
              className="flex min-w-0 flex-col bg-[var(--bg-surface)]"
            >
              <div className="relative flex min-h-12 shrink-0 items-center justify-between gap-2 px-4 sm:h-11 sm:min-h-0 lg:pl-7 lg:pr-5">
                <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
                  <span className="whitespace-nowrap text-xs font-semibold uppercase tracking-[0.06em] text-[var(--ink-primary)]">
                    {task === "grammar" && (
                      <span className="hidden sm:inline">Polished </span>
                    )}
                    {targetLang === "th" ? "Thai" : "English"}
                  </span>
                  {showTargetStatus && (
                    <>
                      <span
                        className="h-3.5 w-px shrink-0 bg-[var(--hairline)]"
                        aria-hidden="true"
                      />
                      <StatusIndicator
                        status={status}
                        doneLabel={
                          task === "translate" ? "Translated" : "Polished"
                        }
                      />
                    </>
                  )}
                </div>

                {showTargetActions && (
                  <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
                    {canShowDiff && (
                      <button
                        type="button"
                        aria-pressed={showDiff}
                        aria-label={
                          showDiff
                            ? "Hide inline changes"
                            : "Compare changes against original draft"
                        }
                        title={
                          showDiff
                            ? "Showing word-level changes — click for clean text"
                            : "Compare against your original draft"
                        }
                        onClick={() => setShowDiff((prev) => !prev)}
                        className={`inline-flex h-9 w-9 shrink-0 items-center justify-center gap-1.5 rounded-[3px] border text-xs font-medium transition-colors sm:h-auto sm:w-auto sm:px-2 sm:py-1 ${
                          showDiff
                            ? "border-[var(--accent-tint-border)] bg-[var(--accent-tint)] text-[var(--accent)]"
                            : "border-transparent bg-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-frame)] hover:text-[var(--ink-primary)]"
                        }`}
                      >
                        <DiffIcon className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Diff</span>
                      </button>
                    )}
                    {ttsAvailable && (
                      <div className="inline-flex shrink-0 items-center">
                        <button
                          type="button"
                          aria-pressed={isOutputSpeaking}
                          aria-label={
                            isOutputSpeaking
                              ? "Stop reading aloud"
                              : "Listen to output"
                          }
                          title={
                            isOutputSpeaking
                              ? "Stop reading aloud"
                              : `Read output aloud (${speechRate === 0.75 ? "0.75×" : "1×"})`
                          }
                          onClick={() =>
                            handleSpeak("output", output, targetLang)
                          }
                          className={`inline-flex h-9 w-9 shrink-0 items-center justify-center gap-1.5 rounded-[3px] border text-xs font-medium transition-colors sm:h-auto sm:w-auto sm:px-2 sm:py-1 ${
                            isOutputSpeaking
                              ? "border-[var(--accent-tint-border)] bg-[var(--accent-tint)] text-[var(--accent)]"
                              : "border-transparent bg-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-frame)] hover:text-[var(--ink-primary)]"
                          }`}
                        >
                          {isOutputSpeaking ? (
                            <StopIcon className="h-3.5 w-3.5" />
                          ) : (
                            <VolumeIcon className="h-3.5 w-3.5" />
                          )}
                          <span className="hidden sm:inline">
                            {isOutputSpeaking ? "Stop" : "Listen"}
                          </span>
                        </button>
                        <span
                          className="mx-0.5 h-3 w-px bg-[var(--hairline)]"
                          aria-hidden="true"
                        />
                        <button
                          type="button"
                          aria-pressed={speechRate === 0.75}
                          aria-label={`Playback speed ${speechRate === 0.75 ? "0.75×" : "1×"}. Click to switch to ${speechRate === 0.75 ? "1×" : "0.75×"}`}
                          title={
                            speechRate === 0.75
                              ? "Slower playback active — click for 1×"
                              : "Normal playback — click for 0.75×"
                          }
                          onClick={handleToggleSpeechRate}
                          className={`inline-flex h-9 min-w-8 items-center justify-center rounded-[3px] border px-1.5 font-mono text-[11px] leading-none tabular-nums transition-colors sm:h-auto sm:min-w-0 sm:py-1 ${
                            speechRate === 0.75
                              ? "border-[var(--accent-tint-border)] bg-[var(--accent-tint)] text-[var(--accent)]"
                              : "border-transparent text-[var(--ink-muted)] hover:bg-[var(--bg-frame)] hover:text-[var(--ink-primary)]"
                          }`}
                        >
                          {speechRate === 0.75 ? "0.75×" : "1×"}
                        </button>
                      </div>
                    )}
                    {targetLang === "en" && (
                      <button
                        type="button"
                        disabled={outputPracticeDisabled}
                        aria-pressed={isOutputPracticing}
                        aria-label={
                          isOutputPracticing
                            ? "Stop shadowing recording and check pronunciation"
                            : "Practice speaking English output"
                        }
                        title={
                          isOutputPracticing
                            ? "Stop and check pronunciation"
                            : "Shadowing practice (max 15s)"
                        }
                        onClick={() => void handlePractice("output", output)}
                        className={`inline-flex h-9 min-w-9 shrink-0 items-center justify-center gap-1.5 rounded-[3px] border px-2 text-xs font-medium transition-colors sm:h-auto sm:min-w-0 sm:py-1 ${
                          isOutputPracticing
                            ? "border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger)]"
                            : "border-transparent bg-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-frame)] hover:text-[var(--ink-primary)] disabled:cursor-not-allowed disabled:text-[var(--ink-muted)] disabled:hover:bg-transparent disabled:hover:text-[var(--ink-muted)]"
                        }`}
                      >
                        {isOutputPracticing ? (
                          <>
                            <StopIcon className="h-3.5 w-3.5" />
                            <span className="font-mono text-[11px] leading-none tabular-nums">
                              {formatDuration(practiceRecordingSec)}
                            </span>
                          </>
                        ) : (
                          <>
                            <MicIcon className="h-3.5 w-3.5" />
                            <span className="hidden sm:inline">Practice</span>
                          </>
                        )}
                      </button>
                    )}
                    <CopyButton
                      copied={copied}
                      disabled={!output}
                      label={
                        copied
                          ? "Copied output"
                          : task === "translate"
                            ? "Copy translation"
                            : "Copy polished text"
                      }
                      onClick={() => void handleCopyPrimary()}
                    />
                  </div>
                )}

                <HeaderHairline status={status} />
              </div>

              <div className="flex min-h-[160px] flex-1 flex-col overflow-auto px-4 py-4 sm:min-h-[220px] lg:min-h-[340px] lg:px-5">
                <ProviderTrackBody
                  output={output}
                  diffSegments={diffSegments}
                  status={status}
                  error={error}
                  lang={targetLang}
                  placeholder={getRegisterGuide(
                    task,
                    direction,
                    language,
                    mode,
                    spokenTone,
                    politeEnding,
                  )}
                />
              </div>
              <PronunciationPanel
                targetText={practiceTarget}
                recording={practiceRecording}
                recordingSec={practiceRecordingSec}
                loading={practiceLoading}
                error={practiceError}
                feedback={practiceFeedback}
                disabled={practiceDisabled || !practiceTarget}
                ttsAvailable={ttsAvailable}
                speakingKey={speakingKey}
                onStopRecording={stopPracticeRecording}
                onRetry={() => {
                  if (practiceTarget) {
                    void handlePractice(
                      practiceLastKeyRef.current ?? "output",
                      practiceTarget,
                    );
                  }
                }}
                onCancelLoading={() => {
                  abortPracticeRequest();
                  setPracticeTarget(null);
                  practiceLastKeyRef.current = null;
                }}
                onDismiss={dismissPracticePanel}
                onSpeak={handleSpeak}
              />
              <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-t border-[var(--hairline)] px-4 text-xs text-[var(--ink-secondary)] lg:px-5">
                {showNotesShelf ? (
                  <>
                    <PhrasingNotesBarControl
                      data={notesData}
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
                ) : hasOutput ? (
                  <span className="ml-auto shrink-0 text-[var(--ink-muted)]">
                    <span className="font-mono tabular-nums">
                      {output.length.toLocaleString()}
                    </span>{" "}
                    chars
                  </span>
                ) : null}
              </div>
            </section>
            </main>

            {showNotesShelf && (
              <PhrasingNotesDrawer
                data={notesData}
                loading={notesLoading}
                error={notesError}
                open={notesOpen}
                disabled={notesDisabled}
                task={task}
                targetLang={targetLang}
                learningLang={task === "translate" ? "en" : language}
                ttsAvailable={ttsAvailable}
                speakingKey={speakingKey}
                practiceKey={practiceRecording ? practiceKey : null}
                practiceDisabled={practiceDisabled}
                onPractice={(key, exampleText) =>
                  void handlePractice(key, exampleText)
                }
                onSpeak={handleSpeak}
                onRequest={() => void handleRequestNotes()}
                onClose={() => setNotesOpen(false)}
                onUseAlternative={handleUseAlternative}
              />
            )}
          </div>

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
        <footer className="sticky bottom-0 z-20 flex items-center justify-between gap-3 border-t border-[var(--hairline)] bg-[var(--bg-rail)] px-4 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] lg:static lg:px-6 lg:py-2.5">
          <div className="flex min-w-0 items-center gap-2.5 text-xs text-[var(--ink-muted)]">
            {latencyMs !== null && (
              <span
                title={`${meta?.provider ?? "gemini"} · ${meta?.model ?? geminiModel}`}
                className="shrink-0 font-mono tabular-nums"
              >
                {latencyMs.toLocaleString()} ms
              </span>
            )}
          </div>

          <div className="ml-auto flex shrink-0 items-center gap-2">
            {isStreaming && (
              <button
                type="button"
                onClick={handleStop}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-[4px] border border-[var(--hairline)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-frame)] sm:min-h-0"
              >
                <StopIcon className="h-3.5 w-3.5" />
                <span>Stop</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleRun()}
              disabled={translateDisabled}
              className="inline-flex min-h-10 items-center gap-2 rounded-[4px] bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:bg-[var(--accent-disabled-bg)] disabled:text-[var(--accent-disabled-ink)] disabled:opacity-100 disabled:hover:bg-[var(--accent-disabled-bg)] sm:min-h-0"
            >
              <SendIcon className="h-3.5 w-3.5" />
              <span>{task === "translate" ? "Translate" : "Polish"}</span>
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
}: {
  copied: boolean;
  disabled: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={label}
      title={label}
      onClick={onClick}
      className={`inline-flex h-9 w-9 shrink-0 items-center justify-center gap-1.5 rounded-[3px] border text-xs font-medium transition-colors sm:h-auto sm:w-auto sm:px-2 sm:py-1 ${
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
      <span className="hidden sm:inline">{copied ? "Copied" : "Copy"}</span>
    </button>
  );
}

function ProviderTrackBody({
  output,
  diffSegments,
  status,
  error,
  lang,
  placeholder,
}: {
  output: string;
  diffSegments?: DiffSegment[] | null;
  status: ConsoleStatus;
  error: string | null;
  lang: Language;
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
            lang={lang}
          >
            {diffSegments ? (
              diffSegments.map((segment, index) => {
                if (segment.type === "removed") {
                  return (
                    <del
                      key={index}
                      className="rounded-[2px] bg-[var(--danger-bg)] px-0.5 text-[var(--danger)] line-through decoration-[var(--danger)]/60"
                    >
                      {segment.text}
                    </del>
                  );
                }
                if (segment.type === "added") {
                  return (
                    <ins
                      key={index}
                      className="rounded-[2px] bg-[var(--accent-tint)] px-0.5 text-[var(--accent)] no-underline"
                    >
                      {segment.text}
                    </ins>
                  );
                }
                return <span key={index}>{segment.text}</span>;
              })
            ) : (
              output
            )}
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

function StatusIndicator({
  status,
  doneLabel = "Translated",
}: {
  status: ConsoleStatus;
  doneLabel?: string;
}) {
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
          <span>{doneLabel}</span>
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
