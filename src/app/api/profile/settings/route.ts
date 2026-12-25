import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/auth/payment-pin";
import { createClient } from "@/lib/supabase/server";
import { isPreferredLanguage } from "@/lib/languages";

async function getAuthenticatedUser(request: Request) {
  const sessionClient = await createClient();
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const { data: { user }, error } = token
    ? await sessionClient.auth.getUser(token)
    : await sessionClient.auth.getUser();
  return { user, error };
}

export async function GET(request: Request) {
  const { user, error: authError } = await getAuthenticatedUser(request);
  if (authError || !user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const serviceClient = createServiceRoleClient();
  if (!serviceClient) {
    return NextResponse.json({ error: "Profile settings are unavailable." }, { status: 503 });
  }
  const { data, error } = await serviceClient
    .from("profiles")
    .select("full_name, email, rtr_account_number, avatar_url, preferred_language, payment_pin_hash, webauthn_credential_id")
    .eq("id", user.id)
    .maybeSingle();
  if (error) {
    console.error("Profile settings lookup failed:", error);
    return NextResponse.json({ error: "Unable to load account settings." }, { status: 500 });
  }

  return NextResponse.json({
    profile: data
      ? {
          full_name: data.full_name,
          email: data.email || user.email || null,
          rtr_account_number: data.rtr_account_number,
          avatar_url: data.avatar_url,
          preferred_language: data.preferred_language || "English",
          hasPaymentPin: typeof data.payment_pin_hash === "string",
          hasWebAuthnCredential: typeof data.webauthn_credential_id === "string",
          webauthn_credential_id: data.webauthn_credential_id,
        }
      : null,
  });
}

export async function PATCH(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const { user, error: authError } = await getAuthenticatedUser(request);
  if (authError || !user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  let body: { preferred_language?: unknown };
  try {
    body = await request.json() as { preferred_language?: unknown };
  } catch {
    return NextResponse.json({ error: "Enter a valid language preference." }, { status: 400 });
  }
  if (!isPreferredLanguage(body.preferred_language)) {
    return NextResponse.json({ error: "Choose a supported language." }, { status: 400 });
  }

  const serviceClient = createServiceRoleClient();
  if (!serviceClient) {
    return NextResponse.json({ error: "Profile settings are unavailable." }, { status: 503 });
  }
  const { error } = await serviceClient
    .from("profiles")
    .update({ preferred_language: body.preferred_language })
    .eq("id", user.id);
  if (error) {
    console.error("Language preference update failed:", error);
    return NextResponse.json({ error: "Unable to save your language preference." }, { status: 500 });
  }

  return NextResponse.json({ preferred_language: body.preferred_language });
}
