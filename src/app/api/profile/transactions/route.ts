import { getAddress, isAddress } from "viem";
import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/auth/payment-pin";
import { getActiveSession, noStoreHeaders } from "@/lib/auth/active-session";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: Request) {
  const { user, status } = await getActiveSession(request);
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status, headers: noStoreHeaders() });
  const supabase = createServiceRoleClient();
  if (!supabase) return NextResponse.json({ error: "Transaction history is unavailable." }, { status: 503, headers: noStoreHeaders() });

  const { data, error } = await supabase
    .from("transactions")
    .select("user_id, wallet_address, transaction_type, status, platform")
    .eq("user_id", user.id);

  if (error) {
    console.error("Unable to load transaction history:", error);
    return NextResponse.json({ error: "Unable to load transaction history." }, { status: 500, headers: noStoreHeaders() });
  }
  return NextResponse.json({ transactions: data ?? [] }, { headers: noStoreHeaders() });
}

export async function POST(request: Request) {
  const { user, status: authStatus } = await getActiveSession(request);
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: authStatus, headers: noStoreHeaders() });
  const supabase = createServiceRoleClient();
  if (!supabase) return NextResponse.json({ error: "Transaction logging is unavailable." }, { status: 503, headers: noStoreHeaders() });

  const body: unknown = await request.json().catch(() => null);
  if (typeof body !== "object" || body === null) {
    return NextResponse.json({ error: "A valid transaction payload is required." }, { status: 400, headers: noStoreHeaders() });
  }

  const { transactionType, status: transactionStatus, platform } = body as Record<string, unknown>;
  if (
    (transactionType !== "deposit" && transactionType !== "swap" && transactionType !== "withdrawal") ||
    (transactionStatus !== "pending" && transactionStatus !== "completed") ||
    (platform !== "Meld" && platform !== "Native")
  ) {
    return NextResponse.json({ error: "The transaction details are invalid." }, { status: 400, headers: noStoreHeaders() });
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("wallet_address")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) {
    console.error("Unable to load profile wallet for transaction:", profileError);
    return NextResponse.json({ error: "Unable to load your profile wallet." }, { status: 500, headers: noStoreHeaders() });
  }
  if (!profile?.wallet_address || !isAddress(profile.wallet_address)) {
    return NextResponse.json({ error: "A valid profile wallet is required to log transactions." }, { status: 400, headers: noStoreHeaders() });
  }

  const { error } = await supabase
    .from("transactions")
    .insert({
      user_id: user.id,
      wallet_address: getAddress(profile.wallet_address),
      transaction_type: transactionType,
      status: transactionStatus,
      platform,
    });

  if (error) {
    console.error("Unable to create profile transaction:", error);
    return NextResponse.json({ error: "Unable to record this transaction." }, { status: 500, headers: noStoreHeaders() });
  }
  return NextResponse.json({ logged: true }, { status: 201, headers: noStoreHeaders() });
}
