import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import {
  clearFailures,
  clientKey,
  lockoutRemainingMs,
  MAX_PIN_ATTEMPTS,
  PIN_LOCKOUT_WINDOW_SECONDS,
  recordFailure,
} from "@/lib/auth/login-rate-limit";

type RequestBody = {
  email?: unknown;
  code?: unknown;
  newPassword?: unknown;
};

function invalidRecoveryCode(attemptKey: string) {
  const failures = recordFailure(attemptKey);
  if (failures >= MAX_PIN_ATTEMPTS) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil(lockoutRemainingMs(attemptKey) / 1000) || PIN_LOCKOUT_WINDOW_SECONDS,
    );
    return NextResponse.json({ error: "RATE_LIMITED", retryAfterSeconds }, { status: 429 });
  }
  return NextResponse.json(
    {
      error: "The recovery code or email address is incorrect.",
      remainingAttempts: MAX_PIN_ATTEMPTS - failures,
    },
    { status: 400 },
  );
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  let body: RequestBody;
  try {
    body = await request.json() as RequestBody;
  } catch {
    return NextResponse.json({ error: "Please fill in all boxes." }, { status: 400 });
  }
  if (
    typeof body.email !== "string" ||
    typeof body.code !== "string" ||
    typeof body.newPassword !== "string"
  ) {
    return NextResponse.json({ error: "Please fill in all boxes." }, { status: 400 });
  }

  const cleanEmail = body.email.trim().toLowerCase();
  const cleanCode = body.code.trim();
  const newLoginPin = body.newPassword;
  if (!cleanEmail || !/^\d{6}$/.test(cleanCode) || !/^\d{6}$/.test(newLoginPin)) {
    return NextResponse.json({ error: "Recovery codes and Login PINs must contain exactly 6 digits." }, { status: 400 });
  }

  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!serviceKey || !supabaseUrl) {
    return NextResponse.json({ error: "System configuration error." }, { status: 503 });
  }

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const attemptKey = clientKey(request, cleanEmail);
  const remainingMs = lockoutRemainingMs(attemptKey);
  if (remainingMs > 0) {
    return NextResponse.json(
      { error: "RATE_LIMITED", retryAfterSeconds: Math.max(1, Math.ceil(remainingMs / 1000)) },
      { status: 429 },
    );
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id, recovery_code")
    .eq("email", cleanEmail)
    .maybeSingle();
  if (profileError) {
    console.error("Login PIN recovery profile lookup failed:", profileError);
    return NextResponse.json({ error: "Database communication failure." }, { status: 500 });
  }
  if (!profile || profile.recovery_code !== cleanCode) {
    return invalidRecoveryCode(attemptKey);
  }

  const { data: consumedProfile, error: consumeError } = await supabase
    .from("profiles")
    .update({ recovery_code: null })
    .eq("id", profile.id)
    .eq("recovery_code", cleanCode)
    .select("id")
    .maybeSingle();
  if (consumeError) {
    console.error("Login PIN recovery code could not be consumed:", consumeError);
    return NextResponse.json({ error: "Unable to verify your recovery code." }, { status: 500 });
  }
  if (!consumedProfile) {
    return invalidRecoveryCode(attemptKey);
  }

  const { error: updateAuthError } = await supabase.auth.admin.updateUserById(
    profile.id,
    { password: newLoginPin },
  );
  if (updateAuthError) {
    console.error("Login PIN recovery update failed:", updateAuthError);
    return NextResponse.json(
      { error: "The recovery code was used, but your Login PIN could not be updated. Request a new code and try again." },
      { status: 500 },
    );
  }

  clearFailures(attemptKey);
  return NextResponse.json({ message: "Login PIN updated successfully." });
}
