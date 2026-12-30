import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/auth/payment-pin";
import { getActiveSession, noStoreHeaders } from "@/lib/auth/active-session";
import { isPreferredLanguage } from "@/lib/languages";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: Request) {
  const { user, error: authError, status } = await getActiveSession(request);
  if (authError || !user) {
    return NextResponse.json(
      { error: status === 409 ? "The active account does not match this request. Refresh your session and try again." : "Authentication required." },
      { status, headers: noStoreHeaders() },
    );
  }

  const serviceClient = createServiceRoleClient();
  if (!serviceClient) {
    return NextResponse.json({ error: "Profile settings are unavailable." }, { status: 503, headers: noStoreHeaders() });
  }
  const { data, error } = await serviceClient
    .from("profiles")
    .select("full_name, email, phone_e164, rtr_account_number, avatar_url, wallet_address, solana_address, preferred_language, payment_pin_hash, webauthn_credential_id, biometric_pay_enabled")
    .eq("id", user.id)
    .maybeSingle();
  if (error) {
    console.error("Profile settings lookup failed:", error);
    return NextResponse.json({ error: "Unable to load account settings." }, { status: 500, headers: noStoreHeaders() });
  }

  return NextResponse.json({
    profile: data
      ? {
        id: user.id,
        full_name: data.full_name,
        email: user.email || data.email || null,
        phone_e164: data.phone_e164,
        rtr_account_number: data.rtr_account_number,
        avatar_url: data.avatar_url,
        wallet_address: data.wallet_address,
        solana_address: data.solana_address,
        preferred_language: data.preferred_language || "English",
        hasPaymentPin: typeof data.payment_pin_hash === "string",
        hasWebAuthnCredential: typeof data.webauthn_credential_id === "string",
        webauthn_credential_id: data.webauthn_credential_id,
        biometric_pay_enabled: data.biometric_pay_enabled === true,
        }
      : null,
  }, { headers: noStoreHeaders() });
}

export async function PATCH(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403, headers: noStoreHeaders() });
  }

  const { user, error: authError, status } = await getActiveSession(request);
  if (authError || !user) {
    return NextResponse.json(
      { error: status === 409 ? "The active account does not match this request. Refresh your session and try again." : "Authentication required." },
      { status, headers: noStoreHeaders() },
    );
  }

  let body: { preferred_language?: unknown; biometric_pay_enabled?: unknown };
  try {
    body = await request.json() as { preferred_language?: unknown; biometric_pay_enabled?: unknown };
  } catch {
    return NextResponse.json({ error: "Enter a valid profile settings update." }, { status: 400, headers: noStoreHeaders() });
  }

  const serviceClient = createServiceRoleClient();
  if (!serviceClient) {
    return NextResponse.json({ error: "Profile settings are unavailable." }, { status: 503, headers: noStoreHeaders() });
  }

  if (Object.prototype.hasOwnProperty.call(body, "biometric_pay_enabled")) {
    if (typeof body.biometric_pay_enabled !== "boolean") {
      return NextResponse.json({ error: "Choose a valid biometric payment setting." }, { status: 400, headers: noStoreHeaders() });
    }
    if (body.biometric_pay_enabled) {
      const { data: profile, error: profileError } = await serviceClient
        .from("profiles")
        .select("webauthn_credential_id, payment_pin_hash")
        .eq("id", user.id)
        .maybeSingle();
      if (profileError) {
        console.error("Biometric payment credential lookup failed:", profileError);
        return NextResponse.json({ error: "Unable to verify your registered device." }, { status: 500, headers: noStoreHeaders() });
      }
      if (
        typeof profile?.webauthn_credential_id !== "string" ||
        typeof profile.payment_pin_hash !== "string"
      ) {
        return NextResponse.json({
          error: typeof profile?.webauthn_credential_id !== "string"
            ? "Register Fingerprint / Face ID before enabling biometric payments."
            : "Create a Payment PIN before enabling biometric payments.",
        }, { status: 409, headers: noStoreHeaders() });
      }
    }
    const { error } = await serviceClient
      .from("profiles")
      .update({ biometric_pay_enabled: body.biometric_pay_enabled })
      .eq("id", user.id);
    if (error) {
      console.error("Biometric payment setting update failed:", error);
      return NextResponse.json({ error: "Unable to save biometric payment settings." }, { status: 500, headers: noStoreHeaders() });
    }
    return NextResponse.json({ biometric_pay_enabled: body.biometric_pay_enabled }, { headers: noStoreHeaders() });
  }

  if (!isPreferredLanguage(body.preferred_language)) {
    return NextResponse.json({ error: "Choose a supported language." }, { status: 400, headers: noStoreHeaders() });
  }
  const { error } = await serviceClient
    .from("profiles")
    .update({ preferred_language: body.preferred_language })
    .eq("id", user.id);
  if (error) {
    console.error("Language preference update failed:", error);
    return NextResponse.json({ error: "Unable to save your language preference." }, { status: 500, headers: noStoreHeaders() });
  }

  return NextResponse.json({ preferred_language: body.preferred_language }, { headers: noStoreHeaders() });
}
