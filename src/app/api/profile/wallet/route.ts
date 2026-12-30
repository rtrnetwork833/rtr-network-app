import { getAddress, isAddress } from "viem";
import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/auth/payment-pin";
import { getActiveSession, noStoreHeaders } from "@/lib/auth/active-session";

const SOLANA_ADDRESS_PATTERN = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: Request) {
  const { user, status } = await getActiveSession(request);
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status, headers: noStoreHeaders() });
  const supabase = createServiceRoleClient();
  if (!supabase) return NextResponse.json({ error: "Wallet settings are unavailable." }, { status: 503, headers: noStoreHeaders() });

  const { data, error } = await supabase
    .from("profiles")
    .select("wallet_address, solana_address")
    .eq("id", user.id)
    .maybeSingle();

  if (error) return NextResponse.json({ error: "Unable to load the wallet address." }, { status: 500, headers: noStoreHeaders() });
  return NextResponse.json({
    walletAddress: data?.wallet_address ?? null,
    solanaAddress: data?.solana_address ?? null,
  }, { headers: noStoreHeaders() });
}

export async function PUT(request: Request) {
  const { user, status } = await getActiveSession(request);
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status, headers: noStoreHeaders() });

  const body = await request.json().catch(() => null) as {
    walletAddress?: unknown;
    solanaAddress?: unknown;
  } | null;

  const updates: { wallet_address?: string; solana_address?: string } = {};

  if (body?.walletAddress !== undefined) {
    if (typeof body.walletAddress !== "string" || !isAddress(body.walletAddress)) {
      return NextResponse.json({ error: "A valid wallet address is required." }, { status: 400, headers: noStoreHeaders() });
    }
    updates.wallet_address = getAddress(body.walletAddress);
  }

  if (body?.solanaAddress !== undefined) {
    if (typeof body.solanaAddress !== "string" || !SOLANA_ADDRESS_PATTERN.test(body.solanaAddress.trim())) {
      return NextResponse.json({ error: "A valid Solana address is required." }, { status: 400, headers: noStoreHeaders() });
    }
    updates.solana_address = body.solanaAddress.trim();
  }

  if (!Object.keys(updates).length) {
    return NextResponse.json({ error: "No wallet address provided." }, { status: 400, headers: noStoreHeaders() });
  }

  const supabase = createServiceRoleClient();
  if (!supabase) return NextResponse.json({ error: "Wallet settings are unavailable." }, { status: 503, headers: noStoreHeaders() });

  const { error } = await supabase
    .from("profiles")
    .update(updates)
    .eq("id", user.id);

  if (error) return NextResponse.json({ error: "Unable to save the wallet address." }, { status: 500, headers: noStoreHeaders() });
  return NextResponse.json({ ok: true }, { headers: noStoreHeaders() });
}
