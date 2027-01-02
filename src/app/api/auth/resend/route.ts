import { NextResponse } from "next/server";
import { noStoreHeaders } from "@/lib/auth/active-session";

export const dynamic = "force-dynamic";
export const revalidate = 0;

// Resend a signup OTP through GoTrue's /auth/v1/resend endpoint. The
// Turnstile token is forwarded inside gotrue_meta_security.captcha_token —
// Supabase performs the siteverify itself, so the token must NOT be verified
// or consumed here first (tokens are single-use).
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403, headers: noStoreHeaders() });
  }

  let body: { email?: unknown; captchaToken?: unknown };
  try {
    body = await request.json() as { email?: unknown; captchaToken?: unknown };
  } catch {
    return NextResponse.json({ error: "Enter a valid email address." }, { status: 400, headers: noStoreHeaders() });
  }

  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const captchaToken = typeof body.captchaToken === "string" ? body.captchaToken.trim() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "Enter a valid email address." }, { status: 400, headers: noStoreHeaders() });
  }
  if (!captchaToken) {
    return NextResponse.json(
      { error: "Security verification could not initialize in this browser. Please refresh the page and try again." },
      { status: 403, headers: noStoreHeaders() },
    );
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnonKey) {
    return NextResponse.json({ error: "Verification is temporarily unavailable." }, { status: 503, headers: noStoreHeaders() });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(`${supabaseUrl}/auth/v1/resend`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: supabaseAnonKey,
      },
      body: JSON.stringify({
        email,
        type: "signup",
        gotrue_meta_security: { captcha_token: captchaToken },
      }),
      cache: "no-store",
      signal: controller.signal,
    });
    const payload = await response.json().catch(() => ({})) as {
      msg?: string;
      error?: string;
      error_description?: string;
      message?: string;
    };
    if (!response.ok) {
      const detail =
        payload.msg ||
        payload.error_description ||
        payload.error ||
        payload.message ||
        "Unable to resend the verification code right now.";
      return NextResponse.json(
        { error: detail },
        { status: response.status >= 400 && response.status < 600 ? response.status : 502, headers: noStoreHeaders() },
      );
    }
    return NextResponse.json({ ok: true }, { headers: noStoreHeaders() });
  } catch {
    return NextResponse.json(
      { error: "Unable to resend the verification code right now. Please try again." },
      { status: 502, headers: noStoreHeaders() },
    );
  } finally {
    clearTimeout(timeout);
  }
}
