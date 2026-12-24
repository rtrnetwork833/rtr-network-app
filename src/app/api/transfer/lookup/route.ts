import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { PHONE_COUNTRY_CODES, normalizePhoneNumber } from "@/lib/phone-number";

function parsePhoneIdentifier(identifier: string) {
  const compact = identifier.replace(/[\s()-]/g, "");
  const digits = compact.replace(/\D/g, "");

  if (/^\d{10}$/.test(digits)) {
    return normalizePhoneNumber(digits, "+234");
  }
  if (/^0\d{10}$/.test(digits)) {
    return normalizePhoneNumber(digits, "+234");
  }
  if (/^234\d{10}$/.test(digits)) {
    return normalizePhoneNumber(digits.slice(3), "+234");
  }

  const internationalDigits = compact.startsWith("+") ? digits : "";
  if (!internationalDigits) return null;

  const countryCode = [...new Set(PHONE_COUNTRY_CODES.map(([, code]) => code))]
    .sort((left, right) => right.length - left.length)
    .find((code) => internationalDigits.startsWith(code.slice(1)));
  if (!countryCode) return null;

  return normalizePhoneNumber(internationalDigits.slice(countryCode.length - 1), countryCode);
}

export async function POST(request: Request) {
  const sessionClient = await createClient();
  const { data: { user }, error: sessionError } = await sessionClient.auth.getUser();
  if (sessionError || !user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const body: unknown = await request.json().catch(() => null);
  const identifier =
    typeof body === "object" && body !== null && "identifier" in body &&
    typeof body.identifier === "string"
      ? body.identifier.trim()
      : "";
  if (!identifier || identifier.length > 254) {
    return NextResponse.json({ error: "Enter an email, phone, or RTR Account Number." }, { status: 400 });
  }

  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!serviceKey || !supabaseUrl) {
    return NextResponse.json({ error: "System configuration error." }, { status: 503 });
  }
  const supabase = createSupabaseClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  let query = supabase.from("profiles").select("id, full_name, rtr_account_number");
  if (identifier.includes("@")) {
    query = query.eq("email", identifier.toLowerCase());
  } else {
    const normalized = parsePhoneIdentifier(identifier);
    if (!normalized) {
      return NextResponse.json({ error: "Enter a valid email, 10-digit RTR account number, or phone number." }, { status: 400 });
    }
    const { data: byPhone, error: phoneError } = await supabase
      .from("profiles")
      .select("id, full_name, rtr_account_number")
      .eq("phone_e164", normalized.phoneE164)
      .maybeSingle();
    if (phoneError) {
      console.error("Transfer recipient phone lookup failed:", phoneError);
      return NextResponse.json({ error: "Unable to look up this recipient." }, { status: 500 });
    }
    if (byPhone) return NextResponse.json({ recipient: byPhone });
    query = query.eq("rtr_account_number", normalized.rtrAccountNumber);
  }

  const { data: recipient, error } = await query.maybeSingle();
  if (error) {
    console.error("Transfer recipient lookup failed:", error);
    return NextResponse.json({ error: "Unable to look up this recipient." }, { status: 500 });
  }
  if (!recipient) return NextResponse.json({ error: "No RTR account was found for those details." }, { status: 404 });
  return NextResponse.json({ recipient });
}
