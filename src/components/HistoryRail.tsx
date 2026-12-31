"use client";

import { useEffect, useState } from "react";
import type { HistoryEntry } from "@/lib/history";
import { ClearIcon, TrashIcon } from "@/components/Icons";

export interface HistoryRailProps {
  entries: HistoryEntry[];
  activeId: string | null;
  onSelect: (entry: HistoryEntry) => void;
  onRemove: (id: string) => void;
  onClearAll: () => void;
  onClose: () => void;
}

function formatDirectionTag(entry: HistoryEntry): string {
  const reg = entry.mode === "written" ? "Written" : "Spoken";
  const tone =
    entry.spokenTone === "casual"
      ? "Casual"
      : entry.spokenTone === "polite"
        ? "Polite"
        : null;
  const style = tone ? `${reg} · ${tone}` : reg;
  if (entry.task === "grammar") {
    const lang =
      entry.language ?? (entry.direction === "th-to-en" ? "th" : "en");
    return `${lang.toUpperCase()} · Polish · ${style}`;
  }
  const dir = entry.direction === "th-to-en" ? "TH→EN" : "EN→TH";
  return `${dir} · ${style}`;
}

function formatRelativeTime(timestamp: number, now: number): string {
  if (now <= 0) {
    return "";
  }
  const diffSec = Math.max(0, Math.floor((now - timestamp) / 1000));
  if (diffSec < 45) {
    return "Just now";
  }
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return `${diffMin}m ago`;
  }
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) {
    return `${diffHour}h ago`;
  }
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 30) {
    return `${diffDay}d ago`;
  }
  return new Date(timestamp).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

export function HistoryRail({
  entries,
  activeId,
  onSelect,
  onRemove,
  onClearAll,
  onClose,
}: HistoryRailProps) {
  const [now, setNow] = useState(0);

  useEffect(() => {
    setNow(Date.now());
    const timer = window.setInterval(() => {
      setNow(Date.now());
    }, 60_000);
    return () => {
      window.clearInterval(timer);
    };
  }, []);

  return (
    <aside
      aria-label="Translation history"
      className="flex w-full shrink-0 flex-col border-t border-[var(--hairline)] bg-[var(--bg-frame)] lg:w-[300px] lg:border-t-0 lg:border-l"
    >
      <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-[var(--hairline)] bg-[var(--bg-rail)] px-4">
        <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-[var(--ink-primary)]">
          History
        </h2>

        <div className="flex shrink-0 items-center gap-1.5">
          {entries.length > 0 && (
            <button
              type="button"
              onClick={onClearAll}
              className="rounded-[3px] px-2 py-1 text-[11px] font-medium text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-frame)] hover:text-[var(--danger)]"
            >
              Clear all
            </button>
          )}
          <button
            type="button"
            aria-label="Close history"
            title="Close history"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-[3px] text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-frame)] hover:text-[var(--ink-primary)] sm:h-7 sm:w-7"
          >
            <ClearIcon className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {entries.length === 0 ? (
        <div className="flex flex-1 items-start px-4 py-6">
          <p className="max-w-[240px] text-xs leading-relaxed text-[var(--ink-muted)]">
            Translations you run stay saved in this browser.
          </p>
        </div>
      ) : (
        <ul className="flex-1 divide-y divide-[var(--hairline)] overflow-auto">
          {entries.map((entry) => {
            const isActive = entry.id === activeId;
            return (
              <li
                key={entry.id}
                className={`group flex items-start transition-colors ${
                  isActive
                    ? "bg-[var(--accent-tint)]/60"
                    : "hover:bg-[var(--bg-surface)]"
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelect(entry)}
                  className="min-w-0 flex-1 px-4 py-3 text-left focus-visible:outline-offset-[-2px]"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="truncate text-[var(--ink-secondary)]">
                      {formatDirectionTag(entry)}
                    </span>
                    <span className="shrink-0 tabular-nums text-[var(--ink-muted)]">
                      {formatRelativeTime(entry.createdAt, now)}
                    </span>
                  </div>
                  <p className="mt-1 truncate text-xs font-medium text-[var(--ink-primary)]">
                    {entry.text}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-[var(--ink-secondary)]">
                    {entry.translation}
                  </p>
                </button>
                <button
                  type="button"
                  aria-label="Remove entry"
                  title="Remove entry"
                  onClick={() => onRemove(entry.id)}
                  className="mt-2.5 mr-2 shrink-0 rounded-[3px] p-1 text-[var(--ink-muted)] opacity-70 transition-opacity hover:bg-[var(--bg-rail)] hover:text-[var(--danger)] focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100"
                >
                  <TrashIcon className="h-3.5 w-3.5" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );
}
