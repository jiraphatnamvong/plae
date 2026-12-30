import type { Language } from "./providers/types";

export const MAX_RECORDING_SEC = 60;
export const MAX_PRACTICE_SEC = 15;
export const MAX_AI_TTS_CHARS = 500;
export type SpeechRate = 0.75 | 1;

const MAX_AUDIO_CACHE_ENTRIES = 25;

const PREFERRED_MALE_EN_VOICE_PATTERN =
  /guy|andrew|brian|christopher|google uk english male|daniel|mark|david|alex|male/i;
const PREFERRED_EN_VOICE_PATTERN =
  /natural|neural|google us english|google uk english|aria|jenny|guy|samantha|online/i;
const PREFERRED_MALE_TH_VOICE_PATTERN = /niwat|pattara|male/i;
const PREFERRED_TH_VOICE_PATTERN =
  /natural|neural|premwadee|niwat|google|online/i;

const PREFERRED_AUDIO_MIME_TYPES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4",
  "audio/ogg;codecs=opus",
  "audio/ogg",
];

export function pickAudioMimeType(): string {
  if (typeof MediaRecorder === "undefined") {
    return "";
  }
  for (const candidate of PREFERRED_AUDIO_MIME_TYPES) {
    if (MediaRecorder.isTypeSupported(candidate)) {
      return candidate;
    }
  }
  return "";
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const commaIndex = result.indexOf(",");
      if (commaIndex === -1) {
        reject(new Error("Could not encode recorded audio."));
        return;
      }
      resolve(result.slice(commaIndex + 1));
    };
    reader.onerror = () => reject(new Error("Could not read recorded audio."));
    reader.readAsDataURL(blob);
  });
}

export async function hasAudibleAudio(blob: Blob): Promise<boolean> {
  if (typeof window === "undefined") {
    return true;
  }
  const AudioCtx =
    window.AudioContext ??
    (window as Window & { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) {
    return true;
  }
  let ctx: AudioContext | null = null;
  try {
    ctx = new AudioCtx();
    const arrayBuffer = await blob.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    let peak = 0;
    for (let ch = 0; ch < decoded.numberOfChannels; ch++) {
      const samples = decoded.getChannelData(ch);
      for (let i = 0; i < samples.length; i += 8) {
        const amp = Math.abs(samples[i]);
        if (amp > peak) {
          peak = amp;
        }
        if (peak >= 0.008) {
          return true;
        }
      }
    }
    return false;
  } catch {
    return true;
  } finally {
    if (ctx) {
      await ctx.close().catch(() => undefined);
    }
  }
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function isBrowserSpeechSynthesisSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.speechSynthesis !== "undefined" &&
    typeof SpeechSynthesisUtterance !== "undefined"
  );
}

export function isTtsSupported(): boolean {
  return (
    isBrowserSpeechSynthesisSupported() ||
    (typeof window !== "undefined" && typeof Audio !== "undefined")
  );
}

interface SpeechRecognitionAlternativeLike {
  readonly transcript: string;
}

interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  readonly results: {
    readonly length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  readonly error: string;
}

interface BrowserSpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

type SpeechRecognitionConstructor = new () => BrowserSpeechRecognition;

export interface LiveSpeechController {
  stop(): void;
}

export function startLiveSpeechRecognition(
  lang: Language,
  onTranscript: (transcript: string) => void,
): LiveSpeechController | null {
  if (typeof window === "undefined") {
    return null;
  }

  const win = window as Window & {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  const Ctor = win.SpeechRecognition ?? win.webkitSpeechRecognition;
  if (!Ctor) {
    return null;
  }

  let recognition: BrowserSpeechRecognition;
  try {
    recognition = new Ctor();
  } catch {
    return null;
  }

  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.lang = lang === "th" ? "th-TH" : "en-US";

  let stopped = false;
  let committedFinal = "";
  let sessionFinal = "";

  recognition.onresult = (event) => {
    if (stopped) {
      return;
    }
    let nextFinal = "";
    let nextInterim = "";
    for (let i = 0; i < event.results.length; i++) {
      const result = event.results[i];
      const chunk = result?.[0]?.transcript ?? "";
      if (!chunk) {
        continue;
      }
      if (result.isFinal) {
        nextFinal += chunk;
      } else {
        nextInterim += chunk;
      }
    }
    sessionFinal = nextFinal.trim();
    const combined = [committedFinal, sessionFinal, nextInterim.trim()]
      .filter(Boolean)
      .join(" ")
      .trim();
    if (combined) {
      onTranscript(combined);
    }
  };

  recognition.onerror = (event) => {
    if (
      event.error === "not-allowed" ||
      event.error === "service-not-allowed" ||
      event.error === "audio-capture"
    ) {
      stopped = true;
    }
  };

  recognition.onend = () => {
    if (sessionFinal) {
      committedFinal = [committedFinal, sessionFinal].filter(Boolean).join(" ");
      sessionFinal = "";
    }
    if (!stopped) {
      try {
        recognition.start();
      } catch {
        stopped = true;
      }
    }
  };

  try {
    recognition.start();
  } catch {
    return null;
  }

  return {
    stop() {
      if (stopped) {
        return;
      }
      stopped = true;
      try {
        recognition.stop();
      } catch {
        // Ignore stop errors if recognition already ended.
      }
    },
  };
}

const ttsAudioCache = new Map<string, string>();
let activeAudio: HTMLAudioElement | null = null;
let activeTtsAbort: AbortController | null = null;

function rememberAudioUrl(cacheKey: string, url: string): void {
  if (ttsAudioCache.has(cacheKey)) {
    const existing = ttsAudioCache.get(cacheKey)!;
    ttsAudioCache.delete(cacheKey);
    if (existing !== url) {
      URL.revokeObjectURL(existing);
    }
  }
  ttsAudioCache.set(cacheKey, url);
  while (ttsAudioCache.size > MAX_AUDIO_CACHE_ENTRIES) {
    const oldestKey = ttsAudioCache.keys().next().value;
    if (oldestKey === undefined) {
      break;
    }
    const oldestUrl = ttsAudioCache.get(oldestKey);
    ttsAudioCache.delete(oldestKey);
    if (oldestUrl) {
      URL.revokeObjectURL(oldestUrl);
    }
  }
}

export function setActiveAudioRate(rate: SpeechRate): boolean {
  if (!activeAudio) {
    return false;
  }
  activeAudio.playbackRate = rate;
  return true;
}

export function stopSpeaking(): void {
  if (activeTtsAbort) {
    activeTtsAbort.abort();
    activeTtsAbort = null;
  }
  if (activeAudio) {
    activeAudio.onplay = null;
    activeAudio.onended = null;
    activeAudio.onerror = null;
    activeAudio.pause();
    activeAudio.currentTime = 0;
    activeAudio = null;
  }
  if (isBrowserSpeechSynthesisSupported()) {
    window.speechSynthesis.cancel();
  }
}

function pickBestVoice(
  voices: SpeechSynthesisVoice[],
  lang: Language,
): SpeechSynthesisVoice | undefined {
  let bestVoice: SpeechSynthesisVoice | undefined;
  let bestScore = 0;

  for (const voice of voices) {
    const tag = voice.lang.toLowerCase();
    let score = 0;

    if (lang === "en") {
      const isEnUs = tag === "en-us" || tag.startsWith("en-us-");
      const isEnGb = tag === "en-gb" || tag.startsWith("en-gb-");
      const isPreferred = PREFERRED_EN_VOICE_PATTERN.test(voice.name);
      const isMale = PREFERRED_MALE_EN_VOICE_PATTERN.test(voice.name);

      if (isEnUs && isPreferred && isMale) {
        score = 8;
      } else if (isEnGb && isPreferred && isMale) {
        score = 7;
      } else if (isEnUs && isMale) {
        score = 6;
      } else if (isEnUs && isPreferred) {
        score = 5;
      } else if (isEnGb && isPreferred) {
        score = 4;
      } else if (tag === "en-us") {
        score = 3;
      } else if (isEnGb) {
        score = 2;
      } else if (tag.startsWith("en-")) {
        score = 1;
      }
    } else {
      const isThTh = tag === "th-th" || tag.startsWith("th-th-");
      const isPreferred = PREFERRED_TH_VOICE_PATTERN.test(voice.name);
      const isMale = PREFERRED_MALE_TH_VOICE_PATTERN.test(voice.name);

      if (isThTh && isPreferred && isMale) {
        score = 5;
      } else if (isThTh && isMale) {
        score = 4;
      } else if (isThTh && isPreferred) {
        score = 3;
      } else if (tag === "th-th") {
        score = 2;
      } else if (tag.startsWith("th")) {
        score = 1;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestVoice = voice;
    }
  }

  return bestVoice;
}

export function speakText(
  text: string,
  lang: Language,
  callbacks: { onStart?: () => void; onEnd?: () => void; onError?: () => void },
  rate: SpeechRate = 1,
): boolean {
  if (!isBrowserSpeechSynthesisSupported() || !text.trim()) {
    return false;
  }

  window.speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(text);
  const targetLocale = lang === "th" ? "th-TH" : "en-US";
  utterance.rate = rate;

  const preferredVoice = pickBestVoice(
    window.speechSynthesis.getVoices(),
    lang,
  );
  if (preferredVoice) {
    utterance.voice = preferredVoice;
    utterance.lang = preferredVoice.lang || targetLocale;
  } else {
    utterance.lang = targetLocale;
  }

  utterance.onstart = () => callbacks.onStart?.();
  utterance.onend = () => callbacks.onEnd?.();
  utterance.onerror = () => callbacks.onError?.();

  window.speechSynthesis.speak(utterance);
  return true;
}

function playCachedAudioUrl(
  url: string,
  rate: SpeechRate,
  callbacks: {
    onStart?: () => void;
    onEnd?: () => void;
    onError?: () => void;
  },
): void {
  const audio = new Audio(url);
  audio.playbackRate = rate;
  if ("preservesPitch" in audio) {
    audio.preservesPitch = true;
  }
  activeAudio = audio;

  audio.onplay = () => {
    if (activeAudio === audio) {
      callbacks.onStart?.();
    }
  };
  audio.onended = () => {
    if (activeAudio === audio) {
      activeAudio = null;
      callbacks.onEnd?.();
    }
  };
  audio.onerror = () => {
    if (activeAudio === audio) {
      activeAudio = null;
      callbacks.onError?.();
    }
  };

  void audio.play().catch(() => {
    if (activeAudio === audio) {
      activeAudio = null;
      callbacks.onError?.();
    }
  });
}

export function speakTextWithAi(
  text: string,
  lang: Language,
  callbacks: {
    onLoading?: () => void;
    onStart?: () => void;
    onEnd?: () => void;
    onError?: () => void;
    onRateLimit?: (retryAfterSec: number) => void;
  },
  rate: SpeechRate = 1,
): boolean {
  const trimmed = text.trim();
  if (!trimmed || !isTtsSupported()) {
    return false;
  }

  stopSpeaking();

  const canUseAi =
    typeof Audio !== "undefined" &&
    trimmed.length <= MAX_AI_TTS_CHARS &&
    (typeof navigator === "undefined" || navigator.onLine !== false);

  if (!canUseAi) {
    return speakText(trimmed, lang, callbacks, rate);
  }

  const cacheKey = `${lang}:${trimmed}`;
  const cachedUrl = ttsAudioCache.get(cacheKey);
  if (cachedUrl) {
    ttsAudioCache.delete(cacheKey);
    ttsAudioCache.set(cacheKey, cachedUrl);
    playCachedAudioUrl(cachedUrl, rate, {
      onStart: callbacks.onStart,
      onEnd: callbacks.onEnd,
      onError: () => {
        ttsAudioCache.delete(cacheKey);
        URL.revokeObjectURL(cachedUrl);
        if (!speakText(trimmed, lang, callbacks, rate)) {
          callbacks.onError?.();
        }
      },
    });
    return true;
  }

  const controller = new AbortController();
  activeTtsAbort = controller;
  callbacks.onLoading?.();

  void (async () => {
    try {
      const response = await fetch("/api/speak", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: trimmed, lang }),
        signal: controller.signal,
      });

      if (controller.signal.aborted || activeTtsAbort !== controller) {
        return;
      }

      if (response.status === 429) {
        activeTtsAbort = null;
        const header = response.headers.get("Retry-After");
        const parsed = header ? Number(header.trim()) : 15;
        callbacks.onRateLimit?.(
          Number.isFinite(parsed) && parsed > 0 ? Math.ceil(parsed) : 15,
        );
        if (!speakText(trimmed, lang, callbacks, rate)) {
          callbacks.onEnd?.();
        }
        return;
      }

      if (!response.ok) {
        activeTtsAbort = null;
        if (!speakText(trimmed, lang, callbacks, rate)) {
          callbacks.onError?.();
        }
        return;
      }

      const blob = await response.blob();
      if (controller.signal.aborted || activeTtsAbort !== controller) {
        return;
      }
      activeTtsAbort = null;

      if (blob.size < 64) {
        if (!speakText(trimmed, lang, callbacks, rate)) {
          callbacks.onError?.();
        }
        return;
      }

      const objectUrl = URL.createObjectURL(blob);
      rememberAudioUrl(cacheKey, objectUrl);
      playCachedAudioUrl(objectUrl, rate, {
        onStart: callbacks.onStart,
        onEnd: callbacks.onEnd,
        onError: () => {
          if (!speakText(trimmed, lang, callbacks, rate)) {
            callbacks.onError?.();
          }
        },
      });
    } catch {
      if (controller.signal.aborted || activeTtsAbort !== controller) {
        return;
      }
      activeTtsAbort = null;
      if (!speakText(trimmed, lang, callbacks, rate)) {
        callbacks.onError?.();
      }
    }
  })();

  return true;
}
