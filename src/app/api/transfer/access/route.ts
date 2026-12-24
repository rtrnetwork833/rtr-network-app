import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { hasPaidUpgradePlan } from "@/lib/paid-upgrade";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const sessionClient = await createClient();
  const { data: { user }, error: sessionError } = await sessionClient.auth.getUser();
  if (sessionError || !user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!serviceKey || !supabaseUrl) {
    return NextResponse.json({ error: "System configuration error." }, { status: 503 });
  }
  const supabase = createSupabaseClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const [paidPlan, profileResult] = await Promise.all([
    hasPaidUpgradePlan(supabase, user.id),
    supabase.from("profiles").select("wallet_address").eq("id", user.id).maybeSingle(),
  ]);
  if (paidPlan.error) {
    console.error("Unable to verify paid upgrade eligibility:", paidPlan.error);
    return NextResponse.json({ error: "Unable to verify transfer access." }, { status: 500 });
  }
  if (profileResult.error) {
    console.error("Unable to load saved wallet address for transfers:", profileResult.error);
    return NextResponse.json({ error: "Unable to load your saved wallet address." }, { status: 500 });
  }

  return NextResponse.json({
    hasPaidPlan: paidPlan.hasPaidPlan,
    walletAddress: profileResult.data?.wallet_address ?? null,
  });
}
