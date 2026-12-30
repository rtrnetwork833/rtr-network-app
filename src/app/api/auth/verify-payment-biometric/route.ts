import { NextResponse } from "next/server";
import {
  createBiometricPaymentToken,
  createServiceRoleClient,
} from "@/lib/auth/payment-pin";
import { getActiveSession } from "@/lib/auth/active-session";
import { createClient } from "@/lib/supabase/server";

type PasskeyAssertion = Parameters<
  Awaited<ReturnType<typeof createClient>>["auth"]["passkey"]["verifyAuthentication"]
>[0]["credential"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isPasskeyAssertion(value: unknown): value is PasskeyAssertion {
  if (!isRecord(value) || value.type !== "public-key") return false;
  if (
    typeof value.id !== "string" ||
    !/^[A-Za-z0-9_-]{10,1024}$/.test(value.id) ||
    typeof value.rawId !== "string" ||
    !/^[A-Za-z0-9_-]{10,1024}$/.test(value.rawId) ||
    !isRecord(value.response) ||
    !isRecord(value.clientExtensionResults)
  ) {
    return false;
  }
  return (
    typeof value.response.clientDataJSON === "string" &&
    typeof value.response.authenticatorData === "string" &&
    typeof value.response.signature === "string" &&
    (value.response.userHandle === undefined || typeof value.response.userHandle === "string")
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Enter a valid biometric verification response." }, { status: 400 });
  }
  if (!isRecord(body)) {
    return NextResponse.json({ error: "Enter a valid biometric verification response." }, { status: 400 });
  }
  const credential = body.credential;
  if (
    typeof body.challengeId !== "string" ||
    body.challengeId.length > 256 ||
    !isPasskeyAssertion(credential)
  ) {
    return NextResponse.json({ error: "Enter a valid biometric verification response." }, { status: 400 });
  }

  const serviceClient = createServiceRoleClient();
  if (!serviceClient) {
    return NextResponse.json({ error: "Biometric payment verification is unavailable." }, { status: 503 });
  }
  const { data: profile, error: profileError } = await serviceClient
    .from("profiles")
    .select("biometric_pay_enabled, webauthn_credential_id, payment_pin_hash")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) {
    console.error("Biometric payment profile lookup failed:", profileError);
    return NextResponse.json({ error: "Unable to load biometric payment settings." }, { status: 500 });
  }
  if (
    profile?.biometric_pay_enabled !== true ||
    typeof profile.webauthn_credential_id !== "string" ||
    typeof profile.payment_pin_hash !== "string" ||
    profile.webauthn_credential_id !== credential.id
  ) {
    return NextResponse.json({ error: "Biometric payments are not enabled for this device." }, { status: 403 });
  }

  try {
    const { data, error } = await sessionClient.auth.passkey.verifyAuthentication({
      challengeId: body.challengeId,
      credential,
    });
    if (error || data?.user?.id !== user.id) {
      return NextResponse.json({ error: "Biometric verification failed." }, { status: 401 });
    }
    return NextResponse.json({ authorizationToken: createBiometricPaymentToken(user.id) });
  } catch (verificationError) {
    console.error("Biometric payment verification failed:", verificationError);
    return NextResponse.json({ error: "Unable to verify device biometrics." }, { status: 500 });
  }
}
