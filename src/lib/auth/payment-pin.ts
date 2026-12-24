import { scryptSync, randomBytes, timingSafeEqual } from "node:crypto";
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
): Promise<PaymentPinCheck> {
  if (typeof pin !== "string" || !/^\d{6}$/.test(pin)) {
    return { ok: false, status: 400, error: "Enter your 6-digit Payment PIN." };
  }

  const key = clientKey(request, `payment-pin:${userId}`);
  const remainingMs = lockoutRemainingMs(key);
  if (remainingMs > 0) {
    return {
      ok: false,
      status: 429,
      error: "Too many incorrect Payment PIN attempts.",
      retryAfterSeconds: Math.max(1, Math.ceil(remainingMs / 1000)),
    };
  }

  const serviceClient = createServiceRoleClient();
  if (!serviceClient) {
    return { ok: false, status: 503, error: "Payment PIN verification is unavailable." };
  }

  const { data, error } = await serviceClient
    .from("profiles")
    .select("payment_pin_hash")
    .eq("id", userId)
    .maybeSingle();
  if (error) {
    console.error("Payment PIN profile lookup failed:", error);
    return { ok: false, status: 500, error: "Unable to verify your Payment PIN." };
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
