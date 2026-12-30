import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getActiveSession, getCookieValue, noStoreHeaders } from "@/lib/auth/active-session";

export const dynamic = "force-dynamic";
export const revalidate = 0;

function getTokenSubject(token: string) {
  try {
    const encodedPayload = token.split(".")[1];
    if (!encodedPayload) return null;
    const payload = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8")) as { sub?: unknown };
    return typeof payload.sub === "string" ? payload.sub : null;
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  const { user, status } = await getActiveSession(request);
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status, headers: noStoreHeaders() });
  }
  return NextResponse.json(
    { user: { id: user.id, email: user.email ?? null } },
    { headers: noStoreHeaders() },
  );
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403, headers: noStoreHeaders() });
  }

  let body: { accessToken?: unknown; event?: unknown };
  try {
    body = await request.json() as { accessToken?: unknown; event?: unknown };
  } catch {
    return NextResponse.json({ error: "A valid active session is required." }, { status: 400, headers: noStoreHeaders() });
  }
  if (typeof body.accessToken !== "string" || body.accessToken.length < 20) {
    return NextResponse.json({ error: "A valid active session is required." }, { status: 400, headers: noStoreHeaders() });
  }
  if (
    body.event !== "INITIAL_SESSION" &&
    body.event !== "SIGNED_IN" &&
    body.event !== "TOKEN_REFRESHED" &&
    body.event !== "USER_UPDATED"
  ) {
    return NextResponse.json({ error: "The active session event is invalid." }, { status: 400, headers: noStoreHeaders() });
  }

  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser(body.accessToken);
  if (error || !user) {
    return NextResponse.json({ error: "The active session could not be verified." }, { status: 401, headers: noStoreHeaders() });
  }

  const existingToken = getCookieValue(request, "rtr_session");
  if (existingToken === "") {
    return NextResponse.json({ error: "The active session cookie is ambiguous." }, { status: 409, headers: noStoreHeaders() });
  }
  if (existingToken && body.event !== "SIGNED_IN") {
    const { data: { user: existingUser }, error: existingError } = await supabase.auth.getUser(existingToken);
    const sameExpiredSession = Boolean(existingError) && getTokenSubject(existingToken) === user.id;
    if ((!sameExpiredSession && existingError) || (!existingError && existingUser?.id !== user.id)) {
      return NextResponse.json(
        { error: "The active account changed. Sign in again to continue." },
        { status: 409, headers: noStoreHeaders() },
      );
    }
  }

  const response = NextResponse.json({ ok: true }, { headers: noStoreHeaders() });
  response.cookies.set("rtr_session", body.accessToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60,
  });
  return response;
}
