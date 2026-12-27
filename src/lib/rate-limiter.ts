interface RateBucket {
  timestamps: number[];
}

const buckets = new Map<string, RateBucket>();

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Sliding-window per-minute rate limiter enforced on the Next.js server.
 * Clamps client-requested limits to a safe server ceiling (1..120 req/min).
 */
export function checkRateLimit(
  key: string,
  requestedRpm: number
): RateLimitResult {
  const limit = Math.min(Math.max(Math.floor(requestedRpm) || 60, 1), 120);
  const now = Date.now();
  const windowMs = 60_000;

  const bucket = buckets.get(key) ?? { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((ts) => now - ts < windowMs);

  if (bucket.timestamps.length >= limit) {
    const oldest = bucket.timestamps[0] ?? now;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((windowMs - (now - oldest)) / 1000)
    );
    buckets.set(key, bucket);
    return {
      allowed: false,
      limit,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  bucket.timestamps.push(now);
  buckets.set(key, bucket);

  return {
    allowed: true,
    limit,
    remaining: Math.max(0, limit - bucket.timestamps.length),
    retryAfterSeconds: 0,
  };
}

export function estimateTokenCount(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}

export function clampTokenBudgets(input: {
  maxInputTokens?: number;
  maxOutputTokens?: number;
}) {
  const maxInputTokens = Math.min(
    Math.max(Math.floor(input.maxInputTokens ?? 2048), 256),
    16384
  );
  const maxOutputTokens = Math.min(
    Math.max(Math.floor(input.maxOutputTokens ?? 1024), 64),
    4096
  );
  return { maxInputTokens, maxOutputTokens };
}
