import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/auth/payment-pin";
import { noStoreHeaders } from "@/lib/auth/active-session";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const BREVO_ENDPOINT = "https://api.brevo.com/v3/smtp/email";
const RESEND_COOLDOWN_MS = 60_000;

function jsonError(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers: noStoreHeaders() });
}

// Resend the signup OTP without any client-side captcha: the server mints a
// fresh code via the Admin API (generateLink type "signup") and delivers it
// through our own Brevo sender. A per-email 60-second cooldown is enforced
// server-side via profiles.last_otp_resend_at.
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return jsonError("Invalid request origin.", 403);
  }

  let body: { email?: unknown };
  try {
    body = await request.json() as { email?: unknown };
  } catch {
    return jsonError("Enter a valid email address.", 400);
  }

  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return jsonError("Enter a valid email address.", 400);
  }

  const supabaseAdmin = createServiceRoleClient();
  const brevoApiKey = process.env.BREVO_API_KEY;
  const senderEmail = process.env.BREVO_SENDER_EMAIL?.trim() || "no-reply@rtrnetwork.com";
  if (!supabaseAdmin || !brevoApiKey) {
    return jsonError("Verification is temporarily unavailable.", 503);
  }

  // Server-side rate limit: one resend per email every 60 seconds.
  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("id, last_otp_resend_at")
    .eq("email", email)
    .maybeSingle();

  if (profile?.last_otp_resend_at) {
    const lastResendAt = new Date(profile.last_otp_resend_at as string).getTime();
    const remainingMs = RESEND_COOLDOWN_MS - (Date.now() - lastResendAt);
    if (remainingMs > 0) {
      return NextResponse.json(
        { error: `Please wait ${Math.ceil(remainingMs / 1000)} seconds before requesting another code.`, retryAfterSeconds: Math.ceil(remainingMs / 1000) },
        { status: 429, headers: { ...noStoreHeaders(), "Retry-After": String(Math.ceil(remainingMs / 1000)) } },
      );
    }
  }

  // Mint a fresh OTP server-side via the Admin API — magiclink works on the
  // existing (still-unverified) user and returns the same style of 6-digit
  // code Supabase would email; we deliver it ourselves via Brevo. This
  // bypasses the client-side captcha that /auth/v1/resend enforces.
  const { data: linkData, error: linkError } = await supabaseAdmin.auth.admin.generateLink({
    type: "magiclink",
    email,
    options: { redirectTo: `${new URL(request.url).origin}/login` },
  });
  const otpCode =
    typeof linkData?.properties?.email_otp === "string"
      ? linkData.properties.email_otp
      : null;
  if (linkError || !otpCode) {
    console.error("Signup OTP generation failed:", linkError);
    return jsonError(
      linkError?.message || "Unable to generate a new verification code right now.",
      linkError ? 400 : 502,
    );
  }

  let emailSent = false;
  try {
    const emailResponse = await fetch(BREVO_ENDPOINT, {
      method: "POST",
      headers: { "api-key": brevoApiKey, "Content-Type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        sender: { email: senderEmail, name: process.env.BREVO_SENDER_NAME ?? "RTR Network" },
        to: [{ email }],
        subject: "Your RTR Network verification code",
        textContent: `Your RTR Network verification code is ${otpCode}. It expires shortly — enter it on the verification screen to activate your account. If you did not request this code, you can ignore this email.`,
      }),
      cache: "no-store",
    });
    emailSent = emailResponse.ok;
    if (!emailSent) {
      console.error("Brevo OTP resend failed with status:", emailResponse.status);
    }
  } catch (brevoError) {
    console.error("Brevo OTP resend request failed:", brevoError);
    emailSent = false;
  }

  if (!emailSent) {
    return jsonError("Unable to send the verification email right now. Please try again.", 502);
  }

  // Stamp the cooldown only after a successful send.
  if (profile?.id) {
    const { error: stampError } = await supabaseAdmin
      .from("profiles")
      .update({ last_otp_resend_at: new Date().toISOString() })
      .eq("id", profile.id);
    if (stampError) {
      console.warn("Unable to record OTP resend timestamp:", stampError);
    }
  }

  return NextResponse.json({ ok: true }, { headers: noStoreHeaders() });
}
