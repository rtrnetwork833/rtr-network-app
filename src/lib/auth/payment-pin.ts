import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import {
  clearFailures,
  clientKey,
  lockoutRemainingMs,
  MAX_PIN_ATTEMPTS,
  PIN_LOCKOUT_WINDOW_SECONDS,
  recordFailure,
} from "@/lib/auth/login-rate-limit";

const HASH_BYTES = 64;
const BIOMETRIC_TOKEN_PREFIX = "bpay.";
const BIOMETRIC_TOKEN_TTL_MS = 90_000;

export function hashPaymentPin(pin: string) {
  const salt = randomBytes(16);
  const hash = scryptSync(pin, salt, HASH_BYTES);
  return `scrypt$${salt.toString("base64url")}$${hash.toString("base64url")}`;
}

export function isValidPaymentPinHash(pin: string, storedHash: string) {
  const [algorithm, saltValue, hashValue] = storedHash.split("$");
  if (algorithm !== "scrypt" || !saltValue || !hashValue) return false;

  try {
    const salt = Buffer.from(saltValue, "base64url");
    const expected = Buffer.from(hashValue, "base64url");
    if (expected.length !== HASH_BYTES) return false;
    const actual = scryptSync(pin, salt, HASH_BYTES);
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function createServiceRoleClient() {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!serviceKey || !supabaseUrl) return null;

  return createSupabaseClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export function createBiometricPaymentToken(userId: string) {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) throw new Error("Payment authorization signing is unavailable.");

  const payload = Buffer.from(JSON.stringify({
    userId,
    expiresAt: Date.now() + BIOMETRIC_TOKEN_TTL_MS,
    nonce: randomBytes(16).toString("base64url"),
  })).toString("base64url");
  const signature = createHmac("sha256", secret).update(payload).digest("base64url");
  return `${BIOMETRIC_TOKEN_PREFIX}${payload}.${signature}`;
}

export function isBiometricPaymentToken(token: string, userId: string) {
  if (!token.startsWith(BIOMETRIC_TOKEN_PREFIX)) return false;

  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) return false;

  const [payload, signature] = token.slice(BIOMETRIC_TOKEN_PREFIX.length).split(".");
  if (!payload || !signature) return false;
  const expectedSignature = createHmac("sha256", secret).update(payload).digest();
  let receivedSignature: Buffer;
  try {
    receivedSignature = Buffer.from(signature, "base64url");
  } catch {
    return false;
  }
  if (
    receivedSignature.length !== expectedSignature.length ||
    !timingSafeEqual(receivedSignature, expectedSignature)
  ) {
    return false;
  }

  try {
    const decoded: unknown = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return (
      typeof decoded === "object" &&
      decoded !== null &&
      "userId" in decoded &&
      decoded.userId === userId &&
      "expiresAt" in decoded &&
      typeof decoded.expiresAt === "number" &&
      decoded.expiresAt > Date.now() &&
      decoded.expiresAt <= Date.now() + BIOMETRIC_TOKEN_TTL_MS
    );
  } catch {
    return false;
  }
}

type PaymentPinCheck =
  | { ok: true }
  | {
      ok: false;
      status: number;
      error: string;
      retryAfterSeconds?: number;
    };

export async function checkPaymentPin(
  request: Request,
  userId: string,
  pin: unknown,
  options: { allowBiometricToken?: boolean } = {},
): Promise<PaymentPinCheck> {
  const biometricTokenValid = Boolean(
    options.allowBiometricToken &&
    typeof pin === "string" &&
    isBiometricPaymentToken(pin, userId),
  );
  if (!biometricTokenValid && (typeof pin !== "string" || !/^\d{6}$/.test(pin))) {
    return { ok: false, status: 400, error: "Enter your 6-digit Payment PIN." };
  }

  const key = clientKey(request, `payment-pin:${userId}`);
  if (!biometricTokenValid) {
    const remainingMs = lockoutRemainingMs(key);
    if (remainingMs > 0) {
      return {
        ok: false,
        status: 429,
        error: "Too many incorrect Payment PIN attempts.",
        retryAfterSeconds: Math.max(1, Math.ceil(remainingMs / 1000)),
      };
    }
  }

  const serviceClient = createServiceRoleClient();
  if (!serviceClient) {
    return { ok: false, status: 503, error: "Payment PIN verification is unavailable." };
  }

  const { data, error } = await serviceClient
    .from("profiles")
    .select("payment_pin_hash, biometric_pay_enabled")
    .eq("id", userId)
    .maybeSingle();
  if (error) {
    console.error("Payment PIN profile lookup failed:", error);
    return { ok: false, status: 500, error: "Unable to verify your Payment PIN." };
  }
  if (biometricTokenValid) {
    return typeof data?.payment_pin_hash === "string" && data.biometric_pay_enabled === true
      ? { ok: true }
      : { ok: false, status: 401, error: "Biometric payment authorization is no longer active." };
  }
  if (typeof pin !== "string") {
    return { ok: false, status: 400, error: "Enter your 6-digit Payment PIN." };
  }
  if (typeof data?.payment_pin_hash !== "string") {
    return {
      ok: false,
      status: 428,
      error: "Create a Payment PIN before continuing.",
    };
  }

  if (!isValidPaymentPinHash(pin, data.payment_pin_hash)) {
    const failures = recordFailure(key);
    const remainingAttempts = MAX_PIN_ATTEMPTS - failures;
    if (remainingAttempts <= 0) {
      return {
        ok: false,
        status: 429,
        error: "Too many incorrect Payment PIN attempts.",
        retryAfterSeconds: Math.max(
          1,
          Math.ceil(lockoutRemainingMs(key) / 1000) || PIN_LOCKOUT_WINDOW_SECONDS,
        ),
      };
    }
    return {
      ok: false,
      status: 401,
      error: "Incorrect Payment PIN.",
    };
  }

  clearFailures(key);
  return { ok: true };
}
