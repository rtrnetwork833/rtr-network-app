import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/auth/payment-pin";
import { noStoreHeaders } from "@/lib/auth/active-session";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403, headers: noStoreHeaders() });
  }

  let body: { email?: unknown; token?: unknown };
  try {
    body = await request.json() as { email?: unknown; token?: unknown };
  } catch {
    return NextResponse.json({ error: "Enter your email address and the 6-digit verification code." }, { status: 400, headers: noStoreHeaders() });
  }

  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const token = typeof body.token === "string" ? body.token.replace(/\D/g, "").slice(0, 6) : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^\d{6}$/.test(token)) {
    return NextResponse.json({ error: "Enter your email address and the 6-digit verification code." }, { status: 400, headers: noStoreHeaders() });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const supabaseAdmin = createServiceRoleClient();
  if (!supabaseUrl || !supabaseAnonKey || !supabaseAdmin) {
    return NextResponse.json({ error: "Account verification is temporarily unavailable." }, { status: 503, headers: noStoreHeaders() });
  }

  const verifyController = new AbortController();
  const verifyTimeout = setTimeout(() => verifyController.abort(), 10000);
  const verifyWithType = (type: string) =>
    fetch(`${supabaseUrl}/auth/v1/verify`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: supabaseAnonKey,
      },
      body: JSON.stringify({ type, email, token }),
      cache: "no-store",
      signal: verifyController.signal,
    });
  let verifyPayload: {
    user?: { id?: string; email?: string };
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    msg?: string;
    error?: string;
    error_description?: string;
  } = {};
  try {
    // Signup confirmations are issued under type "signup", but some Supabase
    // configurations surface the same OTP under the generic "email" type,
    // and admin-minted resend codes arrive as "magiclink" — try all three so
    // a valid inbox code always verifies on the first attempt.
    let verifyResponse = await verifyWithType("signup");
    verifyPayload = await verifyResponse.json().catch(() => ({})) as typeof verifyPayload;
    if (!verifyResponse.ok) {
      verifyResponse = await verifyWithType("email");
      verifyPayload = await verifyResponse.json().catch(() => ({})) as typeof verifyPayload;
    }
    if (!verifyResponse.ok) {
      verifyResponse = await verifyWithType("magiclink");
      verifyPayload = await verifyResponse.json().catch(() => ({})) as typeof verifyPayload;
    }
    if (!verifyResponse.ok) {
      return NextResponse.json(
        { error: verifyPayload.error_description || verifyPayload.msg || verifyPayload.error || "That verification code is invalid or has expired." },
        { status: 401, headers: noStoreHeaders() },
      );
    }
  } catch (verifyError) {
    console.error("Signup OTP verification request failed:", verifyError);
    return NextResponse.json({ error: "Unable to verify the code right now. Please try again." }, { status: 502, headers: noStoreHeaders() });
  } finally {
    clearTimeout(verifyTimeout);
  }

  const userId = typeof verifyPayload.user?.id === "string" ? verifyPayload.user.id : null;
  if (!userId) {
    return NextResponse.json({ error: "That verification code is invalid or has expired." }, { status: 401, headers: noStoreHeaders() });
  }
  const verifiedEmail = typeof verifyPayload.user?.email === "string" ? verifyPayload.user.email : email;

  const { error: profileError } = await supabaseAdmin
    .from("profiles")
    .update({ email_verified: true })
    .eq("id", userId);
  if (profileError) {
    console.warn("Unable to mark the profile email as verified:", profileError);
  }

  const accessToken = typeof verifyPayload.access_token === "string" ? verifyPayload.access_token : null;
  const refreshToken = typeof verifyPayload.refresh_token === "string" ? verifyPayload.refresh_token : null;
  const expiresIn = typeof verifyPayload.expires_in === "number" ? verifyPayload.expires_in : 3600;
  const response = NextResponse.json({
    success: true,
    verified: true,
    nextStep: "wallet_setup",
    user: { id: userId, email: verifiedEmail, wallet_address: null },
    access_token: accessToken,
    refresh_token: refreshToken,
    expires_in: expiresIn,
  }, { headers: noStoreHeaders() });

  if (accessToken) {
    response.cookies.set("rtr_session", accessToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: expiresIn,
    });
  }
  return response;
}
