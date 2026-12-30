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
import { normalizePhoneNumber } from "@/lib/phone-number";

export async function POST(request: Request) {
  try {
    const body: unknown = await request.json();
    if (typeof body !== "object" || body === null) {
      return NextResponse.json({ error: "Enter your sign-in details." }, { status: 400 });
    }
    const { email, phone, countryCode, pin } = body as Record<string, unknown>;
    const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    const normalizedPhone = normalizePhoneNumber(phone, countryCode);
    const password = typeof pin === "string" ? pin.trim() : "";
    const isEmailLogin = Boolean(cleanEmail);

    if ((!isEmailLogin && !normalizedPhone) || !/^\d{6}$/.test(password)) {
      return NextResponse.json(
        { error: "Enter a valid email or phone number and 6-digit PIN." },
        { status: 400 },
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

    let loginEmail = cleanEmail;
    let attemptKey = clientKey(request, cleanEmail || normalizedPhone!.phoneE164);
    if (!isEmailLogin) {
      const { data: profileByPhone, error: phoneError } = await supabase
        .from("profiles")
        .select("email")
        .eq("phone_e164", normalizedPhone!.phoneE164)
        .maybeSingle();
      if (phoneError) {
        console.error("Phone sign-in profile lookup failed:", phoneError);
        return NextResponse.json({ error: "Unable to look up this account." }, { status: 500 });
      }

      let profile = profileByPhone;
      if (!profile) {
        const { data: profileByAccount, error: accountError } = await supabase
          .from("profiles")
          .select("email")
          .eq("rtr_account_number", normalizedPhone!.rtrAccountNumber)
          .maybeSingle();
        if (accountError) {
          console.error("RTR account sign-in lookup failed:", accountError);
          return NextResponse.json({ error: "Unable to look up this account." }, { status: 500 });
        }
        profile = profileByAccount;
      }

      loginEmail = typeof profile?.email === "string" ? profile.email.trim().toLowerCase() : "";
      if (!loginEmail) {
        const failures = recordFailure(attemptKey);
        const remainingAttempts = MAX_PIN_ATTEMPTS - failures;
        const retryAfterSeconds = lockoutRemainingMs(attemptKey);
        if (retryAfterSeconds > 0) {
          return NextResponse.json(
            { error: "RATE_LIMITED", retryAfterSeconds: Math.ceil(retryAfterSeconds / 1000) },
            { status: 429 },
          );
        }
        return NextResponse.json({
          error: "Incorrect phone / RTR account number or PIN",
          remainingAttempts,
        }, { status: 401 });
      }
      attemptKey = clientKey(request, loginEmail);
    }

    const remainingMs = lockoutRemainingMs(attemptKey);
    if (remainingMs > 0) {
      return NextResponse.json(
        {
          error: "RATE_LIMITED",
          retryAfterSeconds: Math.max(1, Math.ceil(remainingMs / 1000)),
        },
        { status: 429 },
      );
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email: loginEmail,
      password,
    });

    if (error || !data.session) {
      const failures = recordFailure(attemptKey);
      const remainingAttempts = MAX_PIN_ATTEMPTS - failures;
      // Hitting the limit on this exact attempt starts the lockout window
      // immediately — return 429 instead of "0 attempts remaining".
      if (remainingAttempts <= 0) {
        const retryAfterSeconds = Math.max(
          1,
          Math.ceil(lockoutRemainingMs(attemptKey) / 1000) || PIN_LOCKOUT_WINDOW_SECONDS,
        );
        return NextResponse.json(
          { error: "RATE_LIMITED", retryAfterSeconds },
          { status: 429 },
        );
      }
      return NextResponse.json(
        { error: "Incorrect email or phone / RTR account number or PIN", remainingAttempts },
        { status: 401 },
      );
    }

    clearFailures(attemptKey);
    const response = NextResponse.json({
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
    }, {
      headers: {
        "Cache-Control": "private, no-store, no-cache, max-age=0, must-revalidate",
        Pragma: "no-cache",
      },
    });
    response.cookies.set("rtr_session", data.session.access_token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: data.session.expires_in,
    });
    for (const cookie of (request.headers.get("cookie") ?? "").split(";")) {
      const name = cookie.trim().split("=")[0];
      if (name?.startsWith("sb-")) {
        response.cookies.set(name, "", {
          httpOnly: true,
          secure: process.env.NODE_ENV === "production",
          sameSite: "lax",
          path: "/",
          maxAge: 0,
          expires: new Date(0),
        });
      }
    }
    return response;
  } catch (error) {
    console.error("Sign-in request failed:", error);
    return NextResponse.json(
      { error: "An unexpected error occurred." },
      { status: 500 },
    );
  }
}
