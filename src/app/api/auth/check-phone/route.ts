import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { normalizePhoneNumber } from "@/lib/phone-number";

export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  if (typeof body !== "object" || body === null) {
    return NextResponse.json({ error: "Enter a valid phone number." }, { status: 400 });
  }

  const { phone, countryCode } = body as Record<string, unknown>;
  const normalized = normalizePhoneNumber(phone, countryCode);
  if (!normalized) {
    return NextResponse.json({ error: "Enter a phone number with 7–15 digits." }, { status: 400 });
  }

  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!serviceKey || !supabaseUrl) {
    return NextResponse.json({ error: "System configuration error." }, { status: 503 });
  }

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: phoneProfile, error: phoneError } = await supabase
    .from("profiles")
    .select("id")
    .eq("phone_e164", normalized.phoneE164)
    .maybeSingle();
  if (phoneError) {
    console.error("Phone registration check failed:", phoneError);
    return NextResponse.json({ error: "Unable to verify this phone number." }, { status: 500 });
  }

  if (phoneProfile) return NextResponse.json({ available: false });

  const { data: accountProfile, error: accountError } = await supabase
    .from("profiles")
    .select("id")
    .eq("rtr_account_number", normalized.rtrAccountNumber)
    .maybeSingle();
  if (accountError) {
    console.error("RTR account registration check failed:", accountError);
    return NextResponse.json({ error: "Unable to verify this phone number." }, { status: 500 });
  }

  const turnstileSecret = process.env.TURNSTILE_SECRET_KEY;
  return NextResponse.json({
    available: !accountProfile,
    serverTurnstileVerificationRequired: Boolean(turnstileSecret),
    turnstileOptional: !turnstileSecret || process.env.TURNSTILE_OPTIONAL === "true",
  });
}
