import { NextResponse } from "next/server";
import { checkPaymentPin, createServiceRoleClient, hashPaymentPin } from "@/lib/auth/payment-pin";
import { clearFailures, clientKey } from "@/lib/auth/login-rate-limit";
import { getActiveSession, noStoreHeaders } from "@/lib/auth/active-session";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type RequestBody = {
  action?: unknown;
  pin?: unknown;
  confirmation?: unknown;
  currentPin?: unknown;
  userId?: unknown;
};

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  let body: RequestBody;
  try {
    body = await request.json() as RequestBody;
  } catch {
    return NextResponse.json({ error: "Enter a valid Payment PIN request." }, { status: 400 });
  }

  const { user, status, error: authError } = await getActiveSession(request);
  if (authError || !user) {
    return NextResponse.json({ error: "Authentication required." }, { status, headers: noStoreHeaders() });
  }
  if (body.userId !== undefined && body.userId !== user.id) {
    return NextResponse.json({ error: "The active account does not match this Payment PIN request." }, { status: 403, headers: noStoreHeaders() });
  }

  const serviceClient = createServiceRoleClient();
  if (!serviceClient) {
    return NextResponse.json({ error: "Payment PIN verification is unavailable." }, { status: 503, headers: noStoreHeaders() });
  }

  const { data: profile, error: profileError } = await serviceClient
    .from("profiles")
    .select("payment_pin_hash, biometric_pay_enabled, webauthn_credential_id")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) {
    console.error("Payment PIN profile lookup failed:", profileError);
    return NextResponse.json({ error: "Unable to load your Payment PIN status." }, { status: 500, headers: noStoreHeaders() });
  }

  const hasPaymentPin = typeof profile?.payment_pin_hash === "string";
  if (body.action === "status") {
    return NextResponse.json({
      hasPin: hasPaymentPin,
      hasPaymentPin,
      valid: true,
      biometricPayEnabled: profile?.biometric_pay_enabled === true &&
        typeof profile.webauthn_credential_id === "string",
      credentialId: profile?.webauthn_credential_id ?? null,
    }, { headers: noStoreHeaders() });
  }

  const attemptKey = clientKey(request, `payment-pin:${user.id}`);
  if (body.action === "verify") {
    const result = await checkPaymentPin(request, user.id, body.pin);
    if (!result.ok) {
      return NextResponse.json(
        {
          error: result.error,
          ...(result.retryAfterSeconds ? { retryAfterSeconds: result.retryAfterSeconds } : {}),
        },
        { status: result.status },
      );
    }
    return NextResponse.json({ hasPin: hasPaymentPin, valid: true, verified: true }, { headers: noStoreHeaders() });
  }

  if (body.action !== "setup" && body.action !== "change") {
    return NextResponse.json({ error: "Choose a valid Payment PIN action." }, { status: 400 });
  }
  if (typeof body.pin !== "string" || !/^\d{6}$/.test(body.pin)) {
    return NextResponse.json({ error: "Payment PIN must contain exactly 6 digits." }, { status: 400 });
  }
  if (body.confirmation !== body.pin) {
    return NextResponse.json({ error: "The Payment PIN entries do not match." }, { status: 400 });
  }

  if (body.action === "setup" && hasPaymentPin) {
    return NextResponse.json({ error: "A Payment PIN is already set. Verify it before changing it." }, { status: 409 });
  }
  if (body.action === "change") {
    if (!hasPaymentPin) {
      return NextResponse.json({ error: "Create a Payment PIN before changing it." }, { status: 409 });
    }
    const currentPinResult = await checkPaymentPin(request, user.id, body.currentPin);
    if (!currentPinResult.ok) {
      return NextResponse.json(
        {
          error: currentPinResult.error,
          ...(currentPinResult.retryAfterSeconds
            ? { retryAfterSeconds: currentPinResult.retryAfterSeconds }
            : {}),
        },
        { status: currentPinResult.status },
      );
    }
  }

  const { error: updateError } = await serviceClient
    .from("profiles")
    .update({ payment_pin_hash: hashPaymentPin(body.pin) })
    .eq("id", user.id);
  if (updateError) {
    console.error("Payment PIN save failed:", updateError);
    return NextResponse.json({ error: "Unable to save your Payment PIN." }, { status: 500 });
  }

  clearFailures(attemptKey);
  return NextResponse.json({ hasPin: true, valid: true, verified: true }, { headers: noStoreHeaders() });
}
