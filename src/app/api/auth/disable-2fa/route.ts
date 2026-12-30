import { NextResponse } from "next/server";
import { checkPaymentPin, createServiceRoleClient } from "@/lib/auth/payment-pin";
import { INVALID_TOTP_CODE_MESSAGE } from "@/lib/auth/totp";
import { getActiveSession } from "@/lib/auth/active-session";

type RequestBody = {
  factorId?: unknown;
  method?: unknown;
  code?: unknown;
  pin?: unknown;
};

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const { user, supabase, sessionMatches, status, error: authError } = await getActiveSession(request);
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
    return NextResponse.json({ error: "Enter a valid 2FA disable request." }, { status: 400 });
  }

  if (typeof body.factorId !== "string" || !body.factorId.trim() || body.factorId.length > 128) {
    return NextResponse.json({ error: "A valid authenticator factor is required." }, { status: 400 });
  }

  const { data: factorsData, error: factorsError } = await supabase.auth.mfa.listFactors();
  if (factorsError) {
    console.error("Unable to verify the requested 2FA factor:", factorsError);
    return NextResponse.json({ error: "Unable to verify your active 2FA factor." }, { status: 500 });
  }
  const activeTotpFactor = (factorsData?.all ?? []).find(
    (factor) =>
      factor.id === body.factorId &&
      factor.factor_type === "totp" &&
      factor.status === "verified",
  );
  if (!activeTotpFactor) {
    return NextResponse.json({ error: "The requested active 2FA factor was not found." }, { status: 404 });
  }

  if (body.method === "authenticator") {
    if (typeof body.code !== "string" || !/^\d{6}$/.test(body.code)) {
      return NextResponse.json({ error: INVALID_TOTP_CODE_MESSAGE }, { status: 400 });
    }

    const { error: verificationError } = await supabase.auth.mfa.challengeAndVerify({
      factorId: body.factorId,
      code: body.code,
    });
    if (verificationError) {
      return NextResponse.json({ error: INVALID_TOTP_CODE_MESSAGE }, { status: 400 });
    }
  } else if (body.method === "payment_pin") {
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
  } else {
    return NextResponse.json({ error: "Choose an authenticator code or Payment PIN." }, { status: 400 });
  }

  const serviceClient = createServiceRoleClient();
  if (!serviceClient) {
    return NextResponse.json({ error: "2FA management is unavailable." }, { status: 503 });
  }

  const { error: unenrollError } = await serviceClient.auth.admin.mfa.deleteFactor({
    userId: user.id,
    id: body.factorId,
  });
  if (unenrollError) {
    console.error("2FA unenrollment failed after verification:", unenrollError);
    return NextResponse.json({ error: "Verification succeeded, but 2FA could not be disabled." }, { status: 500 });
  }

  return NextResponse.json({ disabled: true });
}
