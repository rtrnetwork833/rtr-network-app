import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

const MAX_FAILED_ATTEMPTS = 5;
const WINDOW_MS = 10 * 60 * 1000;

const failedAttempts = new Map<string, { count: number; resetAt: number }>();

function clientKey(request: Request, email: string) {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "local";
  return `${ip}:${email}`;
}

function lockoutRemainingMs(key: string) {
  const now = Date.now();
  const entry = failedAttempts.get(key);
  if (!entry || entry.resetAt <= now || entry.count < MAX_FAILED_ATTEMPTS) return 0;
  return entry.resetAt - now;
}

function recordFailure(key: string) {
  const now = Date.now();
  const entry = failedAttempts.get(key);
  if (!entry || entry.resetAt <= now) {
    failedAttempts.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return 1;
  }
  entry.count += 1;
  return entry.count;
}

export async function POST(request: Request) {
  try {
    const { email, pin } = await request.json();
    const cleanEmail = String(email ?? "").trim().toLowerCase();
    const password = String(pin ?? "").trim();

    if (!cleanEmail || !/^\d{6}$/.test(password)) {
      return NextResponse.json(
        { error: "Enter your email and 6-digit PIN." },
        { status: 400 },
      );
    }

    const key = clientKey(request, cleanEmail);
    const remainingMs = lockoutRemainingMs(key);
    if (remainingMs > 0) {
      return NextResponse.json(
        {
          error: "RATE_LIMITED",
          retryAfterSeconds: Math.max(1, Math.ceil(remainingMs / 1000)),
        },
        { status: 429 },
      );
    }

    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!serviceKey || !supabaseUrl) {
      return NextResponse.json(
        { error: "System configuration error." },
        { status: 503 },
      );
    }

    const supabase = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });

    if (error || !data.session) {
      const failures = recordFailure(key);
      const remainingAttempts = MAX_FAILED_ATTEMPTS - failures;
      // Hitting the limit on this exact attempt starts the lockout window
      // immediately — return 429 instead of "0 attempts remaining".
      if (remainingAttempts <= 0) {
        const entry = failedAttempts.get(key);
        const retryAfterSeconds = entry
          ? Math.max(1, Math.ceil((entry.resetAt - Date.now()) / 1000))
          : WINDOW_MS / 1000;
        return NextResponse.json(
          { error: "RATE_LIMITED", retryAfterSeconds },
          { status: 429 },
        );
      }
      return NextResponse.json(
        { error: "Incorrect email or PIN", remainingAttempts },
        { status: 401 },
      );
    }

    failedAttempts.delete(key);
    return NextResponse.json({
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
    });
  } catch {
    return NextResponse.json(
      { error: "An unexpected error occurred." },
      { status: 500 },
    );
  }
}
