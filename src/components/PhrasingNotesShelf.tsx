"use client";

import { AlertIcon, SparkleIcon } from "@/components/Icons";

export interface PhrasingNote {
  phrase: string;
  note: string;
  alternative?: string;
}

export interface PhrasingNotesShelfProps {
  notes: PhrasingNote[] | null;
  loading: boolean;
  error: string | null;
  open: boolean;
  disabled: boolean;
  onRequest: () => void;
  onToggle: () => void;
  onUseAlternative: (alternative: string) => void;
}

export function PhrasingNotesShelf({
  notes,
  loading,
  error,
  open,
  disabled,
  onRequest,
  onToggle,
  onUseAlternative,
}: PhrasingNotesShelfProps) {
  if (loading) {
    return (
      <div
        role="status"
        aria-label="Loading phrasing notes"
        className="border-t border-[var(--hairline)] bg-[var(--bg-frame)]/60 px-4 py-3 lg:px-5"
      >
        <div className="mb-2.5 flex items-center gap-2 text-xs text-[var(--ink-secondary)]">
          <SparkleIcon className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
          <span className="font-medium text-[var(--ink-primary)]">
            Phrasing notes
          </span>
          <span className="font-mono text-[11px] text-[var(--ink-muted)]">
            Loading…
          </span>
        </div>
        <div className="space-y-2">
          <div className="skeleton-bar h-3.5 w-[78%] rounded-[3px]" />
          <div className="skeleton-bar h-3.5 w-[56%] rounded-[3px]" />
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
        <div className="flex min-w-0 items-center gap-2 text-xs text-[var(--danger)]">
          <AlertIcon className="h-3.5 w-3.5 shrink-0" />
          <span className="min-w-0 break-words">{error}</span>
        </div>
        <button
          type="button"
          disabled={disabled}
          onClick={onRequest}
          className="shrink-0 rounded-[3px] border border-[var(--danger-border)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--danger)] transition-colors hover:bg-[var(--danger-bg)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          Retry
        </button>
      </div>
    );
  }

  if (notes === null) {
    return (
      <div className="flex items-center justify-between gap-2 border-t border-[var(--hairline)] bg-[var(--bg-frame)]/40 px-4 py-2 lg:px-5">
        <button
          type="button"
          disabled={disabled}
          onClick={onRequest}
          className="inline-flex items-center gap-1.5 rounded-[3px] border border-[var(--hairline)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--accent-tint-border)] hover:bg-[var(--accent-tint)] hover:text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-[var(--hairline)] disabled:hover:bg-[var(--bg-surface)] disabled:hover:text-[var(--ink-secondary)]"
        >
          <SparkleIcon className="h-3.5 w-3.5" />
          <span>Phrasing notes (1–3)</span>
        </button>
      </div>
    );
  }

  return (
    <div className="border-t border-[var(--hairline)] bg-[var(--bg-frame)]/60">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left transition-colors hover:bg-[var(--bg-rail)]/60 lg:px-5"
      >
        <span className="flex items-center gap-2 text-xs font-medium text-[var(--ink-primary)]">
          <SparkleIcon className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
          <span>Phrasing notes</span>
          <span className="rounded-[3px] border border-[var(--hairline)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[11px] leading-none tabular-nums text-[var(--ink-secondary)]">
            {notes.length}
          </span>
        </span>
        <span className="font-mono text-[11px] text-[var(--ink-muted)]">
          {open ? "Hide" : "Show"}
        </span>
      </button>

      {open && (
        <div className="border-t border-[var(--hairline)] px-4 py-3 lg:px-5">
          {notes.length === 0 ? (
            <p className="text-xs leading-relaxed text-[var(--ink-muted)]">
              No notable phrasing adjustments for this translation.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--hairline)]">
              {notes.map((item, index) => (
                <li
                  key={`${item.phrase}-${index}`}
                  className={index === 0 ? "pb-2.5" : "py-2.5 last:pb-0"}
                >
                  <p className="text-xs font-semibold text-[var(--ink-primary)]">
                    {item.phrase}
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
                    {item.note}
                  </p>
                  {item.alternative && item.alternative.trim() && (
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 rounded-[3px] border border-[var(--hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5">
                      <p className="min-w-0 break-words text-xs text-[var(--ink-primary)]">
                        <span className="mr-1.5 font-mono text-[11px] text-[var(--ink-muted)]">
                          Alt:
                        </span>
                        {item.alternative}
                      </p>
                      <button
                        type="button"
                        aria-label={`Apply alternative: ${item.alternative}`}
                        onClick={() => onUseAlternative(item.alternative!)}
                        className="shrink-0 rounded-[3px] border border-[var(--hairline)] bg-[var(--bg-frame)] px-2 py-0.5 text-[11px] font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--accent-tint-border)] hover:bg-[var(--accent-tint)] hover:text-[var(--accent)]"
                      >
                        Apply
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
