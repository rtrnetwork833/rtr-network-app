import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import {
  clearFailures,
  clientKey,
  lockoutRemainingMs,
  MAX_PIN_ATTEMPTS,
  PIN_LOCKOUT_WINDOW_SECONDS,
  recordFailure,
} from "@/lib/auth/login-rate-limit";
import { createClient } from "@/lib/supabase/server";

type RequestBody = {
  currentPin?: unknown;
  newPin?: unknown;
};

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const sessionClient = await createClient();
  const { data: { user }, error: authError } = await sessionClient.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  let body: RequestBody;
  try {
    body = await request.json() as RequestBody;
  } catch {
    return NextResponse.json({ error: "Enter your current and new 6-digit sign-in PIN." }, { status: 400 });
  }
  if (
    typeof body.currentPin !== "string" ||
    !/^\d{6}$/.test(body.currentPin) ||
    typeof body.newPin !== "string" ||
    !/^\d{6}$/.test(body.newPin)
  ) {
    return NextResponse.json({ error: "Sign-in PINs must contain exactly 6 digits." }, { status: 400 });
  }

  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!serviceKey || !supabaseUrl) {
    return NextResponse.json({ error: "Sign-in PIN updates are unavailable." }, { status: 503 });
  }

  const serviceClient = createSupabaseClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const attemptKey = clientKey(request, user.email?.trim().toLowerCase() || user.id);
  const remainingMs = lockoutRemainingMs(attemptKey);
  if (remainingMs > 0) {
    return NextResponse.json(
      { error: "RATE_LIMITED", retryAfterSeconds: Math.max(1, Math.ceil(remainingMs / 1000)) },
      { status: 429 },
    );
  }

  if (!user.email) {
    return NextResponse.json({ error: "A verified account email is required to change your sign-in PIN." }, { status: 400 });
  }

  const { data: verification, error: verificationError } = await serviceClient.auth.signInWithPassword({
    email: user.email.trim().toLowerCase(),
    password: body.currentPin,
  });
  if (verificationError) {
    const invalidCredentials =
      verificationError.code === "invalid_credentials" ||
      verificationError.message === "Invalid login credentials";
    if (!invalidCredentials) {
      console.error("Sign-in PIN verification failed:", verificationError);
      return NextResponse.json(
        { error: "Unable to verify your current sign-in PIN. Please try again." },
        { status: 502 },
      );
    }

    const failures = recordFailure(attemptKey);
    if (failures >= MAX_PIN_ATTEMPTS) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil(lockoutRemainingMs(attemptKey) / 1000) || PIN_LOCKOUT_WINDOW_SECONDS,
      );
      return NextResponse.json({ error: "RATE_LIMITED", retryAfterSeconds }, { status: 429 });
    }
    return NextResponse.json(
      { error: "Your current password or sign-in PIN is incorrect.", remainingAttempts: MAX_PIN_ATTEMPTS - failures },
      { status: 401 },
    );
  }

  if (verification.user?.id !== user.id) {
    const failures = recordFailure(attemptKey);
    if (failures >= MAX_PIN_ATTEMPTS) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil(lockoutRemainingMs(attemptKey) / 1000) || PIN_LOCKOUT_WINDOW_SECONDS,
      );
      return NextResponse.json({ error: "RATE_LIMITED", retryAfterSeconds }, { status: 429 });
    }
    return NextResponse.json(
      { error: "Your current password or sign-in PIN is incorrect.", remainingAttempts: MAX_PIN_ATTEMPTS - failures },
      { status: 401 },
    );
  }

  const { error: updateError } = await serviceClient.auth.admin.updateUserById(user.id, {
    password: body.newPin,
  });
  if (updateError) {
    console.error("Sign-in PIN update failed:", updateError);
    return NextResponse.json({ error: "Unable to update your sign-in PIN." }, { status: 500 });
  }

  clearFailures(attemptKey);
  return NextResponse.json({ updated: true });
}
