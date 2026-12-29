import type {
  AppTask,
  Direction,
  Language,
  PoliteEnding,
  ProviderId,
  RegisterMode,
  SpokenTone,
} from "./providers/types";

const STORAGE_KEY = "plae:history:v1";
const MAX_ENTRIES = 40;

export interface HistoryEntry {
  id: string;
  createdAt: number;
  task?: AppTask;
  text: string;
  translation: string;
  direction: Direction;
  language?: Language;
  mode: RegisterMode;
  spokenTone?: SpokenTone;
  politeEnding?: PoliteEnding;
  provider: ProviderId | string;
  model: string;
}

function canUseStorage(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

function createId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function isValidEntry(value: unknown): value is HistoryEntry {
  if (!value || typeof value !== "object") {
    return false;
  }
  const item = value as Record<string, unknown>;
  return (
    typeof item.id === "string" &&
    typeof item.createdAt === "number" &&
    typeof item.text === "string" &&
    typeof item.translation === "string" &&
    (item.direction === "th-to-en" || item.direction === "en-to-th") &&
    (item.mode === "written" || item.mode === "spoken") &&
    typeof item.provider === "string" &&
    typeof item.model === "string"
  );
}

function persistHistory(entries: HistoryEntry[]): void {
  if (!canUseStorage()) {
    return;
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Ignore storage quota or restricted-context errors.
  }
}

export function loadHistory(): HistoryEntry[] {
  if (!canUseStorage()) {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter(isValidEntry).slice(0, MAX_ENTRIES);
  } catch {
    return [];
  }
}

export function saveHistoryEntry(
  entry: Omit<HistoryEntry, "id" | "createdAt">,
): HistoryEntry[] {
  const current = loadHistory();
  const newest = current[0];
  if (
    newest &&
    (newest.task ?? "translate") === (entry.task ?? "translate") &&
    newest.text === entry.text &&
    newest.translation === entry.translation &&
    newest.direction === entry.direction &&
    newest.language === entry.language &&
    newest.mode === entry.mode &&
    newest.spokenTone === entry.spokenTone &&
    newest.politeEnding === entry.politeEnding &&
    newest.provider === entry.provider
  ) {
    return current;
  }

  const nextEntry: HistoryEntry = {
    ...entry,
    id: createId(),
    createdAt: Date.now(),
  };

  const next = [nextEntry, ...current].slice(0, MAX_ENTRIES);
  persistHistory(next);
  return next;
}

export function removeHistoryEntry(id: string): HistoryEntry[] {
  const current = loadHistory();
  const next = current.filter((entry) => entry.id !== id);
  persistHistory(next);
  return next;
}

export function clearHistory(): HistoryEntry[] {
  if (canUseStorage()) {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage access errors.
    }
  }
  return [];
}
