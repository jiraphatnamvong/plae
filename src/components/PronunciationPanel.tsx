"use client";

import type { JSX } from "react";
import type {
  PronunciationFeedback,
  PronunciationVerdict,
} from "@/lib/prompts";
import { MAX_PRACTICE_SEC, formatDuration } from "@/lib/voice-utils";
import {
  AlertIcon,
  CheckIcon,
  ClearIcon,
  MicIcon,
  StopIcon,
  VolumeIcon,
} from "@/components/Icons";

export interface PronunciationPanelProps {
  targetText: string | null;
  recording: boolean;
  recordingSec: number;
  loading: boolean;
  error: string | null;
  feedback: PronunciationFeedback | null;
  disabled: boolean;
  ttsAvailable: boolean;
  speakingKey: string | null;
  onStopRecording: (discard?: boolean) => void;
  onRetry: () => void;
  onCancelLoading: () => void;
  onDismiss: () => void;
  onSpeak: (key: string, text: string, lang: "th" | "en") => void;
}

const VERDICT_META: Record<
  PronunciationVerdict,
  { label: string; colorClass: string; Icon: typeof CheckIcon }
> = {
  clear: {
    label: "Clear pronunciation",
    colorClass: "text-[var(--accent)]",
    Icon: CheckIcon,
  },
  minor_tweaks: {
    label: "Minor tweaks",
    colorClass: "text-[var(--warning)]",
    Icon: AlertIcon,
  },
  try_again: {
    label: "Try again",
    colorClass: "text-[var(--danger)]",
    Icon: AlertIcon,
  },
};

export function PronunciationPanel({
  targetText,
  recording,
  recordingSec,
  loading,
  error,
  feedback,
  disabled,
  ttsAvailable,
  speakingKey,
  onStopRecording,
  onRetry,
  onCancelLoading,
  onDismiss,
  onSpeak,
}: PronunciationPanelProps): JSX.Element | null {
  if (!recording && !loading && !error && !feedback) {
    return null;
  }

  if (recording) {
    const snippet = targetText?.trim() || "";
    return (
      <div
        role="status"
        aria-live="polite"
        className="border-t border-[var(--danger-border)] bg-[var(--danger-bg)]/60 px-4 py-2.5 lg:px-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2 text-xs text-[var(--danger)]">
            <span
              aria-hidden="true"
              className="inline-block h-[2px] w-4 shrink-0 bg-[var(--danger)]"
            />
            <span className="shrink-0 font-medium">Shadowing</span>
            <span className="shrink-0 font-mono text-[11px] leading-none tabular-nums">
              ({formatDuration(recordingSec)} / {formatDuration(MAX_PRACTICE_SEC)})
            </span>
            {snippet && (
              <span
                lang="en"
                className="min-w-0 truncate text-[var(--ink-secondary)]"
              >
                &ldquo;{snippet}&rdquo;
              </span>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => onStopRecording(false)}
              className="inline-flex min-h-9 items-center gap-1 rounded-[3px] border border-[var(--danger-border)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--danger)] transition-colors hover:bg-[var(--danger-bg)] sm:min-h-0"
            >
              <StopIcon className="h-3.5 w-3.5" />
              <span>Stop &amp; check</span>
            </button>
            <button
              type="button"
              onClick={() => onStopRecording(true)}
              className="inline-flex min-h-9 items-center rounded-[3px] border border-[var(--hairline)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-frame)] hover:text-[var(--ink-primary)] sm:min-h-0"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div
        role="status"
        aria-live="polite"
        aria-label="Checking pronunciation"
        className="border-t border-[var(--hairline)] bg-[var(--bg-frame)]/60 px-4 py-3 lg:px-5"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-[var(--ink-secondary)]">
            Checking pronunciation…
          </span>
          <button
            type="button"
            onClick={onCancelLoading}
            className="shrink-0 rounded-[3px] border border-[var(--hairline)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-frame)] hover:text-[var(--ink-primary)]"
          >
            Cancel
          </button>
        </div>
        <div className="mt-2 space-y-2">
          <div className="skeleton-bar h-3.5 w-[76%] rounded-[3px]" />
          <div className="skeleton-bar h-3.5 w-[54%] rounded-[3px]" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--danger-border)] bg-[var(--danger-bg)]/60 px-4 py-2.5 lg:px-5"
      >
        <div className="flex min-w-0 flex-1 items-center gap-2 text-xs text-[var(--danger)]">
          <AlertIcon className="h-3.5 w-3.5 shrink-0" />
          <span className="min-w-0 break-words leading-[1.6]">{error}</span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            disabled={disabled}
            onClick={onRetry}
            className="inline-flex items-center gap-1 rounded-[3px] border border-[var(--danger-border)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--danger)] transition-colors hover:bg-[var(--danger-bg)] disabled:cursor-not-allowed disabled:border-[var(--hairline)] disabled:bg-[var(--bg-rail)] disabled:text-[var(--ink-muted)] disabled:hover:bg-[var(--bg-rail)]"
          >
            <MicIcon className="h-3.5 w-3.5" />
            <span>Retry</span>
          </button>
          <button
            type="button"
            aria-label="Dismiss pronunciation error"
            title="Dismiss"
            onClick={onDismiss}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[3px] text-[var(--danger)] transition-colors hover:bg-[var(--bg-surface)] sm:h-6 sm:w-6"
          >
            <ClearIcon className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    );
  }

  if (!feedback) {
    return null;
  }

  const verdictMeta = VERDICT_META[feedback.verdict];
  const VerdictIcon = verdictMeta.Icon;

  return (
    <div
      role="region"
      aria-label="Pronunciation feedback"
      className="overflow-auto border-t border-[var(--hairline)] bg-[var(--bg-frame)]/50 px-4 py-3 lg:max-h-[280px] lg:px-5"
    >
      <div className="flex items-center justify-between gap-2">
        <div
          className={`flex min-w-0 items-center gap-1.5 text-xs font-semibold leading-[1.5] ${verdictMeta.colorClass}`}
        >
          <VerdictIcon className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{verdictMeta.label}</span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            disabled={disabled}
            title="Record again"
            onClick={onRetry}
            className="inline-flex min-h-9 items-center gap-1 rounded-[3px] border border-transparent bg-transparent px-2 py-1 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-surface)] hover:text-[var(--ink-primary)] disabled:cursor-not-allowed disabled:text-[var(--ink-muted)] disabled:hover:bg-transparent disabled:hover:text-[var(--ink-muted)] sm:min-h-0"
          >
            <MicIcon className="h-3.5 w-3.5" />
            <span>Retry</span>
          </button>
          <button
            type="button"
            aria-label="Dismiss pronunciation feedback"
            title="Dismiss"
            onClick={onDismiss}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[3px] text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-surface)] hover:text-[var(--ink-primary)] sm:h-6 sm:w-6"
          >
            <ClearIcon className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <p className="mt-1.5 text-xs leading-[1.6] text-[var(--ink-primary)]">
        {feedback.summary}
      </p>

      {feedback.heard.trim() && (
        <p className="mt-1 text-[11px] leading-[1.5] text-[var(--ink-muted)]">
          Heard: <span lang="en">&ldquo;{feedback.heard}&rdquo;</span>
        </p>
      )}

      {feedback.tips.length > 0 && (
        <ul className="mt-2.5 divide-y divide-[var(--hairline)] border-t border-[var(--hairline)] pt-2">
          {feedback.tips.map((tip, index) => {
            const speakKey = `pron-tip-${index}`;
            const isThisSpeaking = speakingKey === speakKey;
            return (
              <li
                key={`${tip.word}-${index}`}
                className="py-2 first:pt-0 last:pb-0"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    lang="en"
                    className="min-w-0 break-words text-xs font-semibold leading-[1.5] text-[var(--ink-primary)]"
                  >
                    {tip.word}
                  </span>
                  {ttsAvailable && (
                    <button
                      type="button"
                      aria-pressed={isThisSpeaking}
                      aria-label={
                        isThisSpeaking
                          ? "Stop reading aloud"
                          : `Listen to ${tip.word}`
                      }
                      title={
                        isThisSpeaking
                          ? "Stop reading aloud"
                          : `Listen to ${tip.word}`
                      }
                      onClick={() => onSpeak(speakKey, tip.word, "en")}
                      className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[3px] border transition-colors sm:h-6 sm:w-6 ${
                        isThisSpeaking
                          ? "border-[var(--accent-tint-border)] bg-[var(--accent-tint)] text-[var(--accent)]"
                          : "border-transparent bg-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--ink-primary)]"
                      }`}
                    >
                      {isThisSpeaking ? (
                        <StopIcon className="h-3.5 w-3.5" />
                      ) : (
                        <VolumeIcon className="h-3.5 w-3.5" />
                      )}
                    </button>
                  )}
                </div>
                <p className="mt-0.5 text-xs leading-[1.6] text-[var(--ink-secondary)]">
                  {tip.issue}
                </p>
                {tip.tip && (
                  <p className="mt-0.5 text-[11px] leading-[1.5] text-[var(--ink-muted)]">
                    {tip.tip}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
