import { getAddress, isAddress } from "viem";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const SOLANA_ADDRESS_PATTERN = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const { data, error } = await supabase
    .from("profiles")
    .select("wallet_address, solana_address")
    .eq("id", user.id)
    .maybeSingle();

  if (error) return NextResponse.json({ error: "Unable to load the wallet address." }, { status: 500 });
  return NextResponse.json({
    walletAddress: data?.wallet_address ?? null,
    solanaAddress: data?.solana_address ?? null,
  });
}

export async function PUT(request: Request) {
  const body = await request.json().catch(() => null) as {
    walletAddress?: unknown;
    solanaAddress?: unknown;
  } | null;

  const updates: { wallet_address?: string; solana_address?: string } = {};

  if (body?.walletAddress !== undefined) {
    if (typeof body.walletAddress !== "string" || !isAddress(body.walletAddress)) {
      return NextResponse.json({ error: "A valid wallet address is required." }, { status: 400 });
    }
    updates.wallet_address = getAddress(body.walletAddress);
  }

  if (body?.solanaAddress !== undefined) {
    if (typeof body.solanaAddress !== "string" || !SOLANA_ADDRESS_PATTERN.test(body.solanaAddress.trim())) {
      return NextResponse.json({ error: "A valid Solana address is required." }, { status: 400 });
    }
    updates.solana_address = body.solanaAddress.trim();
  }

  if (!Object.keys(updates).length) {
    return NextResponse.json({ error: "No wallet address provided." }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  // Update only the provided fields so existing profile columns are preserved.
  const { error } = await supabase
    .from("profiles")
    .update(updates)
    .eq("id", user.id);

  if (error) return NextResponse.json({ error: "Unable to save the wallet address." }, { status: 500 });
  return NextResponse.json({ ok: true });
}
