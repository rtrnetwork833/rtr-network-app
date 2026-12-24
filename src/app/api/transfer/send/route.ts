import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { isAddress } from "viem";
import { clientKey, clearFailures, lockoutRemainingMs, MAX_PIN_ATTEMPTS, PIN_LOCKOUT_WINDOW_SECONDS, recordFailure } from "@/lib/auth/login-rate-limit";
import { hasPaidUpgradePlan } from "@/lib/paid-upgrade";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const sessionClient = await createClient();
  const { data: { user }, error: sessionError } = await sessionClient.auth.getUser();
  if (sessionError || !user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const body: unknown = await request.json().catch(() => null);
  if (typeof body !== "object" || body === null) {
    return NextResponse.json({ error: "Enter a valid transfer request." }, { status: 400 });
  }
  const { destinationType, recipientId, walletAddress, amount, pin } = body as Record<string, unknown>;
  const sendType = destinationType === undefined ? "user" : destinationType;
  const amountText = typeof amount === "string"
    ? amount.trim()
    : typeof amount === "number" && Number.isFinite(amount)
      ? String(amount)
      : "";
  const transferAmount = Number(amountText);
  if (
    (sendType !== "user" && sendType !== "wallet") ||
    !/^\d+(?:\.\d{1,18})?$/.test(amountText) ||
    amountText.length > 40 ||
    !Number.isFinite(transferAmount)
  ) {
    return NextResponse.json({ error: "Enter a valid destination and positive RTR amount." }, { status: 400 });
  }
  if (transferAmount < 1) {
    return NextResponse.json({ error: "Minimum transfer amount is 1 RTR" }, { status: 400 });
  }
  if (
    (sendType === "user" && (typeof recipientId !== "string" || recipientId === user.id)) ||
    (sendType === "wallet" && (typeof walletAddress !== "string" || !isAddress(walletAddress))) ||
    typeof pin !== "string" ||
    !/^\d{6}$/.test(pin)
  ) {
    return NextResponse.json({ error: "Enter a different recipient or valid wallet address, and your 6-digit PIN." }, { status: 400 });
  }

  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!serviceKey || !supabaseUrl) {
    return NextResponse.json({ error: "System configuration error." }, { status: 503 });
  }
  const supabase = createSupabaseClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: sender, error: senderError } = await supabase
    .from("profiles")
    .select("email")
    .eq("id", user.id)
    .maybeSingle();
  if (senderError) {
    console.error("Transfer sender profile lookup failed:", senderError);
    return NextResponse.json({ error: "Unable to verify your RTR account." }, { status: 500 });
  }
  if (!sender?.email) return NextResponse.json({ error: "Your RTR account profile is unavailable." }, { status: 404 });

  const paidPlan = await hasPaidUpgradePlan(supabase, user.id);
  if (paidPlan.error) {
    console.error("Unable to verify sender paid upgrade plan:", paidPlan.error);
    return NextResponse.json({ error: "Unable to verify transfer access." }, { status: 500 });
  }
  if (!paidPlan.hasPaidPlan) {
    return NextResponse.json({
      error: "UPGRADE_REQUIRED",
      message: "Purchase at least 1 plan on the Upgrades tab to unlock RTR transfers.",
    }, { status: 403 });
  }

  const attemptKey = clientKey(request, sender.email.toLowerCase());
  const remainingMs = lockoutRemainingMs(attemptKey);
  if (remainingMs > 0) {
    return NextResponse.json({
      error: "RATE_LIMITED",
      retryAfterSeconds: Math.max(1, Math.ceil(remainingMs / 1000)),
    }, { status: 429 });
  }

  const { error: pinError } = await supabase.auth.signInWithPassword({
    email: sender.email,
    password: pin,
  });
  if (pinError) {
    const failures = recordFailure(attemptKey);
    const remainingAttempts = MAX_PIN_ATTEMPTS - failures;
    if (remainingAttempts <= 0) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil(lockoutRemainingMs(attemptKey) / 1000) || PIN_LOCKOUT_WINDOW_SECONDS,
      );
      return NextResponse.json({ error: "RATE_LIMITED", retryAfterSeconds }, { status: 429 });
    }
    return NextResponse.json({ error: "Incorrect PIN.", remainingAttempts }, { status: 401 });
  }
  clearFailures(attemptKey);

  let pendingTransactionId: string | null = null;
  if (sendType === "wallet") {
    const { error: withdrawalError } = await supabase.rpc("request_rtr_wallet_withdrawal", {
      p_sender_id: user.id,
      p_wallet_address: walletAddress,
      p_amount: amountText,
    });
    if (withdrawalError) {
      console.error("RTR wallet withdrawal request failed:", withdrawalError);
      return NextResponse.json({
        error: /insufficient|balance/i.test(withdrawalError.message)
          ? "Insufficient RTR balance."
          : "Unable to submit this wallet withdrawal request.",
      }, { status: 400 });
    }
  } else {
    if (typeof recipientId !== "string") {
      return NextResponse.json({ error: "A valid RTR recipient is required." }, { status: 400 });
    }
    const { data: recipient, error: recipientError } = await supabase
      .from("profiles")
      .select("id")
      .eq("id", recipientId)
      .maybeSingle();
    if (recipientError) {
      console.error("Transfer recipient verification failed:", recipientError);
      return NextResponse.json({ error: "Unable to verify this recipient." }, { status: 500 });
    }
    if (!recipient) return NextResponse.json({ error: "The recipient account is unavailable." }, { status: 404 });

    const { data: pendingTransaction, error: transactionError } = await supabase
      .from("transactions")
      .insert({
        user_id: user.id,
        recipient_id: recipient.id,
        amount: amountText,
        transaction_type: "transfer",
        status: "pending",
        platform: "Native",
      })
      .select("id")
      .single();
    if (transactionError) {
      console.error("Unable to prepare RTR transfer record:", transactionError);
      return NextResponse.json({ error: "Unable to record this transfer. No RTR was sent." }, { status: 500 });
    }
    pendingTransactionId = pendingTransaction.id;

    const { error: transferError } = await supabase.rpc("transfer_rtr_between_users", {
      p_sender_id: user.id,
      p_recipient_id: recipient.id,
      p_amount: amountText,
    });
    if (transferError) {
      const { error: cleanupError } = await supabase
        .from("transactions")
        .delete()
        .eq("id", pendingTransaction.id);
      if (cleanupError) console.error("Unable to remove failed RTR transfer record:", cleanupError);
      console.error("RTR transfer RPC failed:", transferError);
      return NextResponse.json({
        error: /insufficient|balance/i.test(transferError.message)
          ? "Insufficient RTR balance."
          : "Unable to complete this RTR transfer.",
      }, { status: 400 });
    }
  }

  const { data: updatedProfile, error: balanceError } = await supabase
    .from("profiles")
    .select("total_accrued_balance")
    .eq("id", user.id)
    .single();
  if (balanceError) {
    console.error("RTR transfer completed but the updated balance could not be loaded:", balanceError);
    return NextResponse.json({
      error: "The transfer completed, but your updated RTR balance could not be loaded. Refresh your dashboard.",
      transferCompleted: true,
      amount: amountText,
    }, { status: 500 });
  }

  const updatedBalance = Number(updatedProfile.total_accrued_balance);
  if (
    updatedProfile.total_accrued_balance === null ||
    updatedProfile.total_accrued_balance === undefined ||
    !Number.isFinite(updatedBalance)
  ) {
    console.error("RTR transfer completed but the profile balance is not a valid number.");
    return NextResponse.json({
      error: "The transfer completed, but your updated RTR balance could not be loaded. Refresh your dashboard.",
      transferCompleted: true,
      amount: amountText,
    }, { status: 500 });
  }

  if (pendingTransactionId) {
    const { error: transactionUpdateError } = await supabase
      .from("transactions")
      .update({ status: "completed" })
      .eq("id", pendingTransactionId);
    if (transactionUpdateError) {
      console.error("RTR transfer completed but transaction status update failed:", transactionUpdateError);
      return NextResponse.json({
        error: "The transfer completed, but its receipt could not be finalized. Refresh your activity.",
        transferCompleted: true,
        balance: updatedBalance,
        amount: amountText,
      }, { status: 500 });
    }
  }

  return NextResponse.json({
    balance: updatedBalance,
    amount: amountText,
    destinationType: sendType,
    ...(sendType === "wallet" ? { walletAddress } : {}),
    ...(sendType === "wallet" ? { withdrawalStatus: "pending" } : {}),
  });
}
