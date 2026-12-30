import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/auth/payment-pin";
import { getActiveSession, noStoreHeaders } from "@/lib/auth/active-session";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const { user, status } = await getActiveSession(request);
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status, headers: noStoreHeaders() });
  }

  let body: { credentialId?: unknown };
  try {
    body = await request.json() as { credentialId?: unknown };
  } catch {
    return NextResponse.json({ error: "Enter a valid authenticator credential." }, { status: 400, headers: noStoreHeaders() });
  }
  if (
    body.credentialId !== null &&
    (typeof body.credentialId !== "string" || !/^[A-Za-z0-9_-]{10,1024}$/.test(body.credentialId))
  ) {
    return NextResponse.json({ error: "The authenticator credential is invalid." }, { status: 400, headers: noStoreHeaders() });
  }

  const serviceClient = createServiceRoleClient();
  if (!serviceClient) {
    return NextResponse.json({ error: "Authenticator settings are unavailable." }, { status: 503, headers: noStoreHeaders() });
  }
  const { error } = await serviceClient
    .from("profiles")
    .update({ webauthn_credential_id: body.credentialId })
    .eq("id", user.id);
  if (error) {
    console.error("WebAuthn credential profile update failed:", error);
    return NextResponse.json({ error: "Unable to save authenticator settings." }, { status: 500, headers: noStoreHeaders() });
  }

  return NextResponse.json({ saved: true }, { headers: noStoreHeaders() });
}
