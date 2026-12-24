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

  let body: { subject?: unknown; message?: unknown };
  try {
    body = await request.json() as { subject?: unknown; message?: unknown };
  } catch {
    return NextResponse.json({ error: "Enter a valid support request." }, { status: 400 });
  }

  const subject = typeof body.subject === "string" ? body.subject.trim() : "";
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (subject.length < 4 || subject.length > 120 || message.length < 10 || message.length > 4000) {
    return NextResponse.json(
      { error: "Add a subject (4–120 characters) and a message (10–4,000 characters)." },
      { status: 400 },
    );
  }

  const serviceClient = createServiceRoleClient();
  if (!serviceClient) {
    return NextResponse.json({ error: "Support ticket submission is unavailable." }, { status: 503 });
  }
  const { data, error } = await serviceClient
    .from("support_tickets")
    .insert({
      user_id: user.id,
      email: user.email ?? null,
      subject,
      message,
      status: "open",
    })
    .select("id, created_at")
    .single();
  if (error) {
    console.error("Support ticket insert failed:", error);
    return NextResponse.json({ error: "Unable to submit your support request." }, { status: 500 });
  }

  return NextResponse.json({ ticket: data }, { status: 201 });
}
