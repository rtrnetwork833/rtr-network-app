import { NextResponse } from "next/server";
import {
  clearFailures,
  clientKey,
  lockoutRemainingMs,
  MAX_PIN_ATTEMPTS,
  PIN_LOCKOUT_WINDOW_SECONDS,
  recordFailure,
} from "@/lib/auth/login-rate-limit";
import { createServiceRoleClient, hashPaymentPin } from "@/lib/auth/payment-pin";
import { INVALID_TOTP_CODE_MESSAGE } from "@/lib/auth/totp";
import { getActiveSession } from "@/lib/auth/active-session";

type RequestBody = {
  emailCode?: unknown;
  loginPin?: unknown;
  pin?: unknown;
  confirmation?: unknown;
  totpCode?: unknown;
};

function loginPinFailure(request: Request, userId: string, email: string) {
  const attemptKey = clientKey(request, email || userId);
  const failures = recordFailure(attemptKey);
  if (failures >= MAX_PIN_ATTEMPTS) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil(lockoutRemainingMs(attemptKey) / 1000) || PIN_LOCKOUT_WINDOW_SECONDS,
    );
    return NextResponse.json({ error: "RATE_LIMITED", retryAfterSeconds }, { status: 429 });
  }
  return NextResponse.json(
    { error: "Your Login PIN is incorrect.", remainingAttempts: MAX_PIN_ATTEMPTS - failures },
    { status: 401 },
  );
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const { user, supabase: sessionClient, sessionMatches, status, error: authError } = await getActiveSession(request);
  if (authError || !user) {
    return NextResponse.json({ error: "Authentication required." }, { status });
  }
  if (!sessionMatches) {
    return NextResponse.json({ error: "Your active account session is out of sync. Please sign in again." }, { status: 409 });
  }

  let body: RequestBody;
  try {
    body = await request.json() as RequestBody;
  } catch {
    return NextResponse.json({ error: "Enter the email code, Login PIN, and matching new Payment PIN." }, { status: 400 });
  }
  if (
    typeof body.emailCode !== "string" ||
    !/^\d{6}$/.test(body.emailCode) ||
    typeof body.loginPin !== "string" ||
    !/^\d{6}$/.test(body.loginPin) ||
    typeof body.pin !== "string" ||
    !/^\d{6}$/.test(body.pin) ||
    body.confirmation !== body.pin
  ) {
    return NextResponse.json({ error: "Email verification, Login PIN, and matching Payment PIN entries must be valid 6-digit values." }, { status: 400 });
  }

  const serviceClient = createServiceRoleClient();
  if (!serviceClient) {
    return NextResponse.json({ error: "Payment PIN recovery is unavailable." }, { status: 503 });
  }
  if (!user.email) {
    return NextResponse.json({ error: "A verified account email is required." }, { status: 400 });
  }

  const attemptKey = clientKey(request, user.email.trim().toLowerCase());
  const emailAttemptKey = clientKey(request, `payment-pin-email:${user.id}`);
  const remainingMs = lockoutRemainingMs(attemptKey);
  if (remainingMs > 0) {
    return NextResponse.json(
      { error: "RATE_LIMITED", retryAfterSeconds: Math.max(1, Math.ceil(remainingMs / 1000)) },
      { status: 429 },
    );
  }
  const emailRemainingMs = lockoutRemainingMs(emailAttemptKey);
  if (emailRemainingMs > 0) {
    return NextResponse.json(
      { error: "RATE_LIMITED", retryAfterSeconds: Math.max(1, Math.ceil(emailRemainingMs / 1000)) },
      { status: 429 },
    );
  }

  const { data: verification, error: verificationError } = await serviceClient.auth.signInWithPassword({
    email: user.email.trim().toLowerCase(),
    password: body.loginPin,
  });
  if (verificationError || verification.user?.id !== user.id) {
    const invalidCredentials =
      !verificationError ||
      verificationError.code === "invalid_credentials" ||
      verificationError.message === "Invalid login credentials";
    if (!invalidCredentials) {
      console.error("Payment PIN recovery Login PIN verification failed:", verificationError);
      return NextResponse.json({ error: "Unable to verify your Login PIN. Please try again." }, { status: 502 });
    }
    return loginPinFailure(request, user.id, user.email.trim().toLowerCase());
  }

  const { data: factorsData, error: factorsError } = await sessionClient.auth.mfa.listFactors();
  if (factorsError) {
    console.error("Payment PIN recovery 2FA lookup failed:", factorsError);
    return NextResponse.json({ error: "Unable to verify your 2FA status." }, { status: 502 });
  }
  const activeTotpFactor = (factorsData?.all ?? []).find(
    (factor) => factor.factor_type === "totp" && factor.status === "verified",
  );
  if (activeTotpFactor) {
    if (typeof body.totpCode !== "string" || !/^\d{6}$/.test(body.totpCode)) {
      return NextResponse.json({ error: "Enter your 6-digit authenticator code." }, { status: 400 });
    }
    const { error: totpError } = await sessionClient.auth.mfa.challengeAndVerify({
      factorId: activeTotpFactor.id,
      code: body.totpCode,
    });
    if (totpError) {
      return NextResponse.json({ error: INVALID_TOTP_CODE_MESSAGE }, { status: 400 });
    }
  }

  const { data: emailVerification, error: emailVerificationError } = await serviceClient.auth.verifyOtp({
    email: user.email.trim().toLowerCase(),
    token: body.emailCode,
    type: "email",
  });
  if (emailVerificationError || emailVerification.user?.id !== user.id) {
    const failures = recordFailure(emailAttemptKey);
    if (failures >= MAX_PIN_ATTEMPTS) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil(lockoutRemainingMs(emailAttemptKey) / 1000) || PIN_LOCKOUT_WINDOW_SECONDS,
      );
      return NextResponse.json({ error: "RATE_LIMITED", retryAfterSeconds }, { status: 429 });
    }
    return NextResponse.json(
      { error: "Your email verification code is incorrect or expired.", remainingAttempts: MAX_PIN_ATTEMPTS - failures },
      { status: 401 },
    );
  }

  const { error: updateError } = await serviceClient
    .from("profiles")
    .update({ payment_pin_hash: hashPaymentPin(body.pin) })
    .eq("id", user.id);
  if (updateError) {
    console.error("Payment PIN recovery update failed:", updateError);
    return NextResponse.json({ error: "Unable to reset your Payment PIN." }, { status: 500 });
  }

  clearFailures(attemptKey);
  clearFailures(emailAttemptKey);
  return NextResponse.json({ updated: true });
}
