import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/auth/payment-pin";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const sessionClient = await createClient();
  const { data: { user }, error: authError } = await sessionClient.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  let body: { credentialId?: unknown };
  try {
    body = await request.json() as { credentialId?: unknown };
  } catch {
    return NextResponse.json({ error: "Enter a valid authenticator credential." }, { status: 400 });
  }
  if (
    body.credentialId !== null &&
    (typeof body.credentialId !== "string" || !/^[A-Za-z0-9_-]{10,1024}$/.test(body.credentialId))
  ) {
    return NextResponse.json({ error: "The authenticator credential is invalid." }, { status: 400 });
  }

  const serviceClient = createServiceRoleClient();
  if (!serviceClient) {
    return NextResponse.json({ error: "Authenticator settings are unavailable." }, { status: 503 });
  }
  const { error } = await serviceClient
    .from("profiles")
    .update({ webauthn_credential_id: body.credentialId })
    .eq("id", user.id);
  if (error) {
    console.error("WebAuthn credential profile update failed:", error);
    return NextResponse.json({ error: "Unable to save authenticator settings." }, { status: 500 });
  }

  return NextResponse.json({ saved: true });
}
