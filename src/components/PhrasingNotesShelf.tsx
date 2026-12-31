"use client";

import { useEffect, useRef, useState, type JSX, type KeyboardEvent } from "react";
import {
  AlertIcon,
  ClearIcon,
  MicIcon,
  SparkleIcon,
  StopIcon,
  VolumeIcon,
} from "@/components/Icons";
import type {
  ExampleSentence,
  LearningNotesPayload,
  PhrasingNote,
  VocabItem,
} from "@/lib/prompts";

export type {
  ExampleSentence,
  LearningNotesPayload,
  PhrasingNote,
  VocabItem,
};

export interface LearningNotesProps {
  data: LearningNotesPayload | null;
  loading: boolean;
  error: string | null;
  open: boolean;
  disabled: boolean;
  task: "translate" | "grammar";
  targetLang: "th" | "en";
  learningLang?: "th" | "en";
  ttsAvailable: boolean;
  speakingKey: string | null;
  practiceKey?: string | null;
  practiceDisabled?: boolean;
  onPractice?: (key: string, text: string) => void;
  onSpeak: (key: string, text: string, lang: "th" | "en") => void;
  onRequest: () => void;
  onToggle: () => void;
  onClose?: () => void;
  onUseAlternative: (alternative: string) => void;
}

type NotesTab = "phrasing" | "vocab" | "examples";

const TAB_ORDER: readonly NotesTab[] = ["phrasing", "vocab", "examples"];

function pickDefaultTab(data: LearningNotesPayload): NotesTab {
  if (data.notes.length > 0) {
    return "phrasing";
  }
  if (data.vocabulary.length > 0) {
    return "vocab";
  }
  if (data.examples.length > 0) {
    return "examples";
  }
  return "phrasing";
}

export function PhrasingNotesDrawer({
  data,
  loading,
  error,
  open,
  disabled,
  task,
  targetLang,
  learningLang,
  ttsAvailable,
  speakingKey,
  practiceKey = null,
  practiceDisabled = false,
  onPractice,
  onSpeak,
  onRequest,
  onClose,
  onUseAlternative,
}: Omit<LearningNotesProps, "onToggle">): JSX.Element | null {
  const [activeTab, setActiveTab] = useState<NotesTab>(() =>
    data ? pickDefaultTab(data) : "phrasing",
  );
  const tabRefs = useRef<Record<NotesTab, HTMLButtonElement | null>>({
    phrasing: null,
    vocab: null,
    examples: null,
  });

  useEffect(() => {
    if (data) {
      setActiveTab(pickDefaultTab(data));
    }
  }, [data]);

  if (loading) {
    return (
      <div
        role="status"
        aria-label="Loading learning notes"
        className="shrink-0 border-t border-[var(--hairline)] bg-[var(--bg-frame)]/60 px-4 py-3 lg:px-6"
      >
        <div className="max-w-2xl space-y-2">
          <div className="skeleton-bar h-3.5 w-[78%] rounded-[3px]" />
          <div className="skeleton-bar h-3.5 w-[64%] rounded-[3px]" />
          <div className="skeleton-bar h-3.5 w-[50%] rounded-[3px]" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[var(--danger-border)] bg-[var(--danger-bg)]/60 px-4 py-3 lg:px-6"
      >
        <div className="flex min-w-0 items-center gap-2 text-xs text-[var(--danger)]">
          <AlertIcon className="h-3.5 w-3.5 shrink-0" />
          <span className="min-w-0 break-words leading-[1.6]">{error}</span>
        </div>
        <button
          type="button"
          disabled={disabled}
          onClick={onRequest}
          className="shrink-0 rounded-[3px] border border-[var(--danger-border)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--danger)] transition-colors hover:bg-[var(--danger-bg)] disabled:cursor-not-allowed disabled:border-[var(--hairline)] disabled:bg-[var(--bg-rail)] disabled:text-[var(--ink-muted)] disabled:hover:bg-[var(--bg-rail)]"
        >
          Retry
        </button>
      </div>
    );
  }

  if (data === null || !open) {
    return null;
  }

  const studyLang: "th" | "en" = learningLang ?? targetLang;
  const explanationLang: "th" | "en" = studyLang === "en" ? "th" : "en";
  const phrasingEmptyMessage =
    task === "translate"
      ? "No notable phrasing adjustments for this translation."
      : "Your text already sounds natural for this register.";

  const tabs: readonly { id: NotesTab; label: string; count: number }[] = [
    {
      id: "phrasing",
      label: task === "translate" ? "Phrasing" : "Changes",
      count: data.notes.length,
    },
    {
      id: "vocab",
      label: "Vocab",
      count: data.vocabulary.length,
    },
    {
      id: "examples",
      label: "Examples",
      count: data.examples.length,
    },
  ];

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, current: NotesTab) {
    const currentIndex = TAB_ORDER.indexOf(current);
    let nextTab: NotesTab | null = null;

    if (event.key === "ArrowRight") {
      nextTab = TAB_ORDER[(currentIndex + 1) % TAB_ORDER.length];
    } else if (event.key === "ArrowLeft") {
      nextTab = TAB_ORDER[(currentIndex - 1 + TAB_ORDER.length) % TAB_ORDER.length];
    } else if (event.key === "Home") {
      nextTab = TAB_ORDER[0];
    } else if (event.key === "End") {
      nextTab = TAB_ORDER[TAB_ORDER.length - 1];
    }

    if (nextTab) {
      event.preventDefault();
      setActiveTab(nextTab);
      tabRefs.current[nextTab]?.focus();
    }
  }

  const vocabLastRowStart =
    data.vocabulary.length > 0
      ? Math.floor((data.vocabulary.length - 1) / 2) * 2
      : 0;

  return (
    <div className="flex shrink-0 flex-col border-t border-[var(--hairline)] bg-[var(--bg-frame)]/60 lg:max-h-[560px]">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--hairline)] bg-[var(--bg-rail)]/60 px-4 lg:px-6">
        <div
          role="tablist"
          aria-label="Learning notes sections"
          className="flex min-w-0 items-center gap-1 overflow-x-auto"
        >
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[tab.id] = el;
                }}
                id={`learning-notes-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-controls={`learning-notes-panel-${tab.id}`}
                tabIndex={isActive ? 0 : -1}
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(event) => handleTabKeyDown(event, tab.id)}
                className={`relative inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap px-3 text-xs transition-colors focus-visible:outline-offset-[-2px] ${
                  isActive
                    ? "font-semibold text-[var(--ink-primary)]"
                    : "font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                }`}
              >
                <span>{tab.label}</span>
                <span className="rounded-[3px] border border-[var(--hairline)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[11px] leading-none tabular-nums text-[var(--ink-secondary)]">
                  {tab.count}
                </span>
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-[var(--accent)]"
                  />
                )}
              </button>
            );
          })}
        </div>

        {onClose && (
          <button
            type="button"
            aria-label="Close learning notes"
            title="Close learning notes"
            onClick={onClose}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[3px] text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-surface)] hover:text-[var(--ink-primary)] sm:h-7 sm:w-7"
          >
            <ClearIcon className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div
        id={`learning-notes-panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`learning-notes-tab-${activeTab}`}
        tabIndex={0}
        className={`flex-1 overflow-auto focus-visible:outline-offset-[-2px] ${
          activeTab === "vocab" && data.vocabulary.length > 0
            ? "px-4 lg:px-0"
            : "px-4 lg:px-6"
        }`}
      >
        {activeTab === "phrasing" &&
          (data.notes.length === 0 ? (
            <p className="py-4 text-xs leading-[1.6] text-[var(--ink-muted)]">
              {phrasingEmptyMessage}
            </p>
          ) : (
            <ul className="divide-y divide-[var(--hairline)]">
              {data.notes.map((item, index) => {
                const tag = item.tag?.trim();
                const thaiTip = item.thaiTip?.trim();
                const alternative = item.alternative?.trim();
                return (
                  <li key={`${item.phrase}-${index}`} className="py-3.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold leading-[1.55] text-[var(--ink-primary)]">
                        {item.phrase}
                      </p>
                      {tag && (
                        <span className="shrink-0 rounded-[3px] border border-[var(--hairline)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[11px] leading-none text-[var(--ink-secondary)]">
                          {tag}
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 max-w-[74ch] text-xs leading-[1.7] text-[var(--ink-secondary)]">
                      {item.note}
                    </p>
                    {thaiTip && (
                      <p className="mt-1.5 max-w-[74ch] text-xs leading-[1.7] text-[var(--ink-secondary)]">
                        <span className="mr-1.5 text-[11px] font-medium text-[var(--ink-muted)]">
                          Thai tip:
                        </span>
                        <span lang="th">{thaiTip}</span>
                      </p>
                    )}
                    {alternative && (
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-[3px] border border-[var(--hairline)] bg-[var(--bg-surface)] px-3 py-2">
                        <p className="min-w-0 break-words text-xs leading-[1.6] text-[var(--ink-primary)]">
                          <span className="mr-1.5 text-[11px] text-[var(--ink-muted)]">
                            Alt:
                          </span>
                          <span lang={targetLang}>{alternative}</span>
                        </p>
                        <button
                          type="button"
                          aria-label={`Apply alternative: ${alternative}`}
                          onClick={() => onUseAlternative(alternative)}
                          className="inline-flex min-h-9 shrink-0 items-center rounded-[3px] border border-[var(--hairline)] bg-[var(--bg-frame)] px-3 text-[11px] font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--accent-tint-border)] hover:bg-[var(--accent-tint)] hover:text-[var(--accent)] sm:min-h-0 sm:px-2 sm:py-0.5"
                        >
                          Apply
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          ))}

        {activeTab === "vocab" &&
          (data.vocabulary.length === 0 ? (
            <p className="py-4 text-xs leading-[1.6] text-[var(--ink-muted)]">
              No standout vocabulary notes for this text.
            </p>
          ) : (
            <ul className="grid grid-cols-1 divide-y divide-[var(--hairline)] lg:grid-cols-2 lg:divide-y-0">
              {data.vocabulary.map((item, index) => {
                const speakKey = `vocab-${index}`;
                const isThisSpeaking = speakingKey === speakKey;
                const level = item.level?.trim();
                const usageNote = item.usageNote?.trim();
                const collocations = Array.isArray(item.collocations)
                  ? item.collocations
                      .map((entry) => entry.trim())
                      .filter(Boolean)
                  : [];
                const hasBottomBorder = index < vocabLastRowStart;
                const hasRightBorder = index % 2 === 0;
                return (
                  <li
                    key={`${item.term}-${index}`}
                    className={`min-w-0 py-3.5 lg:px-5 lg:py-4 ${
                      hasRightBorder
                        ? "lg:border-r lg:border-[var(--hairline)]"
                        : ""
                    } ${
                      hasBottomBorder
                        ? "lg:border-b lg:border-[var(--hairline)]"
                        : ""
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <span
                          lang={studyLang}
                          className="min-w-0 break-words text-sm font-semibold leading-[1.5] text-[var(--ink-primary)]"
                        >
                          {item.term}
                        </span>
                        {item.pos.trim() && (
                          <span className="shrink-0 rounded-[3px] border border-[var(--hairline)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[11px] leading-none text-[var(--ink-secondary)]">
                            {item.pos}
                          </span>
                        )}
                        {level && (
                          <span
                            className={`shrink-0 rounded-[3px] border border-[var(--hairline)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[11px] leading-none text-[var(--ink-muted)] ${
                              !/[\u0E00-\u0E7F]/.test(level) ? "font-mono" : ""
                            }`}
                          >
                            {level}
                          </span>
                        )}
                      </div>
                      {ttsAvailable && (
                        <button
                          type="button"
                          aria-pressed={isThisSpeaking}
                          aria-label={
                            isThisSpeaking
                              ? "Stop reading aloud"
                              : `Listen to ${item.term}`
                          }
                          title={
                            isThisSpeaking
                              ? "Stop reading aloud"
                              : `Listen to ${item.term}`
                          }
                          onClick={() => onSpeak(speakKey, item.term, studyLang)}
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
                    {(item.ipa?.trim() || item.stress?.trim()) && (
                      <div
                        lang={studyLang}
                        className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs leading-[1.5]"
                      >
                        {item.ipa?.trim() && (
                          <span className="text-[var(--ink-secondary)]">
                            {item.ipa.trim()}
                          </span>
                        )}
                        {item.ipa?.trim() && item.stress?.trim() && (
                          <span
                            aria-hidden="true"
                            className="text-[var(--ink-muted)]"
                          >
                            ·
                          </span>
                        )}
                        {item.stress?.trim() && (
                          <span className="text-[11px] text-[var(--ink-muted)]">
                            {item.stress.trim()}
                          </span>
                        )}
                      </div>
                    )}
                    <p
                      lang={explanationLang}
                      className="mt-1.5 text-sm leading-[1.65] text-[var(--ink-primary)]"
                    >
                      {item.meaning}
                    </p>
                    {usageNote && (
                      <p className="mt-1 text-xs leading-[1.65] text-[var(--ink-secondary)]">
                        {usageNote}
                      </p>
                    )}
                    {collocations.length > 0 && (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] text-[var(--ink-muted)]">
                          Pairs:
                        </span>
                        {collocations.map((collocation, cIndex) => (
                          <span
                            key={`${collocation}-${cIndex}`}
                            lang={studyLang}
                            className="rounded-[3px] border border-[var(--hairline)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] leading-[1.4] text-[var(--ink-secondary)]"
                          >
                            {collocation}
                          </span>
                        ))}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          ))}

        {activeTab === "examples" &&
          (data.examples.length === 0 ? (
            <p className="py-4 text-xs leading-[1.6] text-[var(--ink-muted)]">
              No native example sentences available for this text.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--hairline)]">
              {data.examples.map((item, index) => {
                const speakKey = `example-${index}`;
                const isThisSpeaking = speakingKey === speakKey;
                const practiceRowKey = `example-${index}`;
                const isThisPracticing = practiceKey === practiceRowKey;
                const isPracticeBtnDisabled =
                  !isThisPracticing && practiceDisabled;
                const context = item.context?.trim();
                const pattern = item.pattern?.trim();
                const exampleNote = item.note?.trim();
                return (
                  <li key={`${item.sentence}-${index}`} className="py-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <p
                        lang={studyLang}
                        className="min-w-0 break-words text-sm font-medium leading-[1.65] text-[var(--ink-primary)]"
                      >
                        {item.sentence}
                      </p>
                      <div className="flex shrink-0 items-center gap-2 sm:gap-1.5">
                        {context && (
                          <span className="hidden rounded-[3px] border border-[var(--hairline)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[11px] leading-none text-[var(--ink-muted)] sm:inline">
                            {context}
                          </span>
                        )}
                        {ttsAvailable && (
                          <button
                            type="button"
                            aria-pressed={isThisSpeaking}
                            aria-label={
                              isThisSpeaking
                                ? "Stop reading aloud"
                                : `Listen to ${item.sentence}`
                            }
                            title={
                              isThisSpeaking
                                ? "Stop reading aloud"
                                : "Listen to example"
                            }
                            onClick={() =>
                              onSpeak(speakKey, item.sentence, studyLang)
                            }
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
                        {studyLang === "en" && onPractice && (
                          <button
                            type="button"
                            disabled={isPracticeBtnDisabled}
                            aria-pressed={isThisPracticing}
                            aria-label={
                              isThisPracticing
                                ? "Stop shadowing recording"
                                : `Practice saying ${item.sentence}`
                            }
                            title={
                              isThisPracticing
                                ? "Stop and check pronunciation"
                                : "Practice saying this sentence"
                            }
                            onClick={() =>
                              onPractice(practiceRowKey, item.sentence)
                            }
                            className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[3px] border transition-colors sm:h-6 sm:w-6 ${
                              isThisPracticing
                                ? "border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger)]"
                                : "border-transparent bg-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--ink-primary)] disabled:cursor-not-allowed disabled:text-[var(--ink-muted)] disabled:hover:bg-transparent disabled:hover:text-[var(--ink-muted)]"
                            }`}
                          >
                            {isThisPracticing ? (
                              <StopIcon className="h-3.5 w-3.5" />
                            ) : (
                              <MicIcon className="h-3.5 w-3.5" />
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                    {context && (
                      <div className="mt-1 sm:hidden">
                        <span className="inline-block rounded-[3px] border border-[var(--hairline)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[11px] leading-none text-[var(--ink-muted)]">
                          {context}
                        </span>
                      </div>
                    )}
                    <p
                      lang={explanationLang}
                      className="mt-1 max-w-[74ch] text-xs leading-[1.7] text-[var(--ink-secondary)]"
                    >
                      {item.translation}
                    </p>
                    {(pattern || exampleNote) && (
                      <div className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs leading-[1.65]">
                        {pattern && (
                          <span className="inline-flex flex-wrap items-baseline gap-1.5">
                            <span className="text-[11px] font-medium text-[var(--ink-muted)]">
                              Pattern:
                            </span>
                            <span
                              lang={studyLang}
                              className={`max-w-full break-words whitespace-normal rounded-[3px] border border-[var(--hairline)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[11px] text-[var(--ink-primary)] ${
                                studyLang === "en" &&
                                !/[\u0E00-\u0E7F]/.test(pattern)
                                  ? "font-mono"
                                  : ""
                              }`}
                            >
                              {pattern}
                            </span>
                          </span>
                        )}
                        {exampleNote && (
                          <span className="max-w-[74ch] text-xs text-[var(--ink-secondary)]">
                            {exampleNote}
                          </span>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          ))}
      </div>
    </div>
  );
}

export function PhrasingNotesBarControl({
  data,
  loading,
  error,
  open,
  disabled,
  onRequest,
  onToggle,
}: Pick<
  LearningNotesProps,
  "data" | "loading" | "error" | "open" | "disabled" | "onRequest" | "onToggle"
>): JSX.Element {
  if (loading) {
    return (
      <span className="inline-flex min-w-0 items-center gap-1.5 text-xs text-[var(--ink-secondary)]">
        <SparkleIcon className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
        <span className="truncate font-medium text-[var(--ink-primary)]">
          Learning notes
        </span>
        <span className="shrink-0 text-[11px] text-[var(--ink-muted)]">
          · Loading…
        </span>
      </span>
    );
  }

  if (error) {
    return (
      <span className="inline-flex min-w-0 items-center gap-1.5 text-xs text-[var(--danger)]">
        <AlertIcon className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate font-medium">Learning notes</span>
        <span className="shrink-0 text-[11px]">· Unavailable</span>
      </span>
    );
  }

  if (data === null) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={onRequest}
        className="inline-flex h-9 items-center gap-1.5 rounded-[3px] px-2 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:bg-[var(--accent-tint)] hover:text-[var(--accent)] disabled:cursor-not-allowed disabled:text-[var(--ink-muted)] disabled:hover:bg-transparent disabled:hover:text-[var(--ink-muted)] sm:h-7 sm:px-1.5"
      >
        <SparkleIcon className="h-3.5 w-3.5 shrink-0" />
        <span className="whitespace-nowrap">Learning notes</span>
      </button>
    );
  }

  const totalCount =
    data.notes.length + data.vocabulary.length + data.examples.length;

  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onToggle}
      className="inline-flex h-9 min-w-0 items-center gap-1.5 rounded-[3px] px-2 text-xs font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-rail)]/70 sm:h-7 sm:px-1.5"
    >
      <SparkleIcon className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
      <span className="truncate">Learning notes</span>
      <span className="rounded-[3px] border border-[var(--hairline)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[11px] leading-none tabular-nums text-[var(--ink-secondary)]">
        {totalCount}
      </span>
      <span className="shrink-0 text-[11px] font-normal text-[var(--ink-muted)]">
        · {open ? "Hide" : "Show"}
      </span>
    </button>
  );
}
