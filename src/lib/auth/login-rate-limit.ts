const MAX_FAILED_ATTEMPTS = 5;
const WINDOW_MS = 10 * 60 * 1000;

const failedAttempts = new Map<string, { count: number; resetAt: number }>();

export function clientKey(request: Request, identifier: string) {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "local";
  return `${ip}:${identifier}`;
}

export function lockoutRemainingMs(key: string) {
  const now = Date.now();
  const entry = failedAttempts.get(key);
  if (!entry || entry.resetAt <= now || entry.count < MAX_FAILED_ATTEMPTS) return 0;
  return entry.resetAt - now;
}

export function recordFailure(key: string) {
  const now = Date.now();
  const entry = failedAttempts.get(key);
  if (!entry || entry.resetAt <= now) {
    failedAttempts.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return 1;
  }
  entry.count += 1;
  return entry.count;
}

export function clearFailures(key: string) {
  failedAttempts.delete(key);
}

export const MAX_PIN_ATTEMPTS = MAX_FAILED_ATTEMPTS;
export const PIN_LOCKOUT_WINDOW_SECONDS = WINDOW_MS / 1000;
