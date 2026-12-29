export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSec: number;
}

interface WindowEntry {
  timestamps: number[];
  windowMs: number;
}

const DEFAULT_LIMIT = 20;
const DEFAULT_WINDOW_MS = 60_000;
const SWEEP_THRESHOLD = 1000;

const windows = new Map<string, WindowEntry>();

function parsePositiveInt(raw: string | undefined): number | null {
  if (!raw) {
    return null;
  }
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    return null;
  }
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    return null;
  }
  return parsed;
}

function pruneTimestamps(timestamps: number[], cutoff: number): void {
  let dropCount = 0;
  while (dropCount < timestamps.length && timestamps[dropCount] <= cutoff) {
    dropCount += 1;
  }
  if (dropCount > 0) {
    timestamps.splice(0, dropCount);
  }
}

function sweepStaleEntries(now: number): void {
  for (const [entryKey, entry] of windows.entries()) {
    pruneTimestamps(entry.timestamps, now - entry.windowMs);
    if (entry.timestamps.length === 0) {
      windows.delete(entryKey);
    }
  }
}

export function getClientIp(request: Request): string {
  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) {
    const firstIp = forwardedFor.split(",")[0]?.trim();
    if (firstIp) {
      return firstIp;
    }
  }

  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) {
    return realIp;
  }

  return "local";
}

export function checkRateLimit(
  bucket: string,
  key: string,
  options?: { limit?: number; windowMs?: number },
): RateLimitResult {
  const limit =
    parsePositiveInt(process.env.RATE_LIMIT_MAX) ??
    options?.limit ??
    DEFAULT_LIMIT;
  const windowMs =
    parsePositiveInt(process.env.RATE_LIMIT_WINDOW_MS) ??
    options?.windowMs ??
    DEFAULT_WINDOW_MS;

  const now = Date.now();
  if (windows.size > SWEEP_THRESHOLD) {
    sweepStaleEntries(now);
  }

  const compositeKey = `${bucket}:${key}`;
  const entry = windows.get(compositeKey);
  const timestamps = entry ? entry.timestamps : [];

  pruneTimestamps(timestamps, now - windowMs);

  if (timestamps.length >= limit) {
    const retryAfterSec = Math.max(
      1,
      Math.ceil((timestamps[0] + windowMs - now) / 1000),
    );
    windows.set(compositeKey, { timestamps, windowMs });
    return {
      allowed: false,
      limit,
      remaining: 0,
      retryAfterSec,
    };
  }

  timestamps.push(now);
  windows.set(compositeKey, { timestamps, windowMs });

  return {
    allowed: true,
    limit,
    remaining: limit - timestamps.length,
    retryAfterSec: 0,
  };
}
