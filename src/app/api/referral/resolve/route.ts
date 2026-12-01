import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

export async function POST(request: Request) {
  try {
    const { code } = await request.json();

    const normalizedCode = typeof code === "string" ? code.trim().toUpperCase() : "";
    if (!normalizedCode || normalizedCode.length > 64) {
      return NextResponse.json({ id: null });
    }

    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;

    if (!serviceKey || !supabaseUrl) {
      return NextResponse.json({ error: "System configuration error." }, { status: 503 });
    }

    const supabase = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: inviter, error } = await supabase
      .from("profiles")
      .select("id")
      .eq("referral_code", normalizedCode)
      .maybeSingle();

    if (error) {
      console.error("Referral code lookup failed:", error);
      return NextResponse.json({ error: "Unable to resolve referral code." }, { status: 500 });
    }

    return NextResponse.json({ id: inviter?.id ?? null });
  } catch {
    return NextResponse.json({ error: "An unexpected error occurred." }, { status: 500 });
  }
}
