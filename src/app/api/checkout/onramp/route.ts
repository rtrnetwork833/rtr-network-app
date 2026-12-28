import { getAddress, isAddress } from "viem";
import { NextResponse } from "next/server";
import { checkPaymentPin } from "@/lib/auth/payment-pin";
import { createClient } from "@/lib/supabase/server";

interface MeldWidgetResponse {
  widgetUrl?: unknown;
}

// Unified Meld configuration — set these in Vercel environment variables.
// MELD_BASE_URL defaults to Meld's sandbox API so test traffic never hits
// the live network unless explicitly overridden.
const MELD_BASE_URL = (
  process.env.MELD_BASE_URL || "https://api-sb.meld.io"
).trim().replace(/\/+$/, "");
const MELD_API_KEY = (
  process.env.MELD_API_KEY || process.env.MELD_SECRET_KEY || ""
).trim();
const MELD_PUBLIC_KEY = (
  process.env.MELD_PUBLIC_KEY || process.env.NEXT_PUBLIC_MELD_PUBLIC_KEY || ""
).trim();

const ALLOWED_MELD_API_HOSTS = new Set(["api.meld.io", "api-sb.meld.io"]);
// Meld's widget-session endpoint path — override via MELD_WIDGET_PATH if your
// Meld plan exposes it under /v1 (e.g. "/v1/crypto/session/widget/url").
const MELD_WIDGET_PATH = (
  process.env.MELD_WIDGET_PATH || "/crypto/session/widget/url"
).trim();

function isAllowedCheckoutHost(hostname: string) {
  const allowedHosts = new Set(["meldcrypto.com", "sb.meldcrypto.com"]);
  const configuredHost = process.env.MELD_CHECKOUT_HOST?.trim().toLowerCase();
  if (configuredHost) allowedHosts.add(configuredHost);
  return allowedHosts.has(hostname.toLowerCase());
}

export async function POST(request: Request) {
  const requestOrigin = request.headers.get("origin");
  if (requestOrigin && requestOrigin !== new URL(request.url).origin) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  let supabase;
  let user;
  try {
    supabase = await createClient();
    const authResult = await supabase.auth.getUser();
    if (authResult.error) throw authResult.error;
    user = authResult.data.user;
  } catch (error) {
    console.error("Unable to authenticate Meld on-ramp request:", error);
    return NextResponse.json({ error: "Unable to verify your session." }, { status: 500 });
  }
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  // Optional JSON body may specify the checkout direction (BUY for deposits,
  // SELL for withdrawals) and currency pair. Defaults preserve on-ramp behavior.
  let requestBody: { transactionType?: unknown; walletAddress?: unknown; paymentPin?: unknown } = {};
  try {
    requestBody = (await request.json()) as typeof requestBody;
  } catch {
    requestBody = {};
  }
  const paymentPinResult = await checkPaymentPin(request, user.id, requestBody.paymentPin, { allowBiometricToken: true });
  if (!paymentPinResult.ok) {
    return NextResponse.json(
      {
        error: paymentPinResult.error,
        ...(paymentPinResult.retryAfterSeconds
          ? { retryAfterSeconds: paymentPinResult.retryAfterSeconds }
          : {}),
      },
      { status: paymentPinResult.status },
    );
  }
  const sessionType = requestBody.transactionType === "SELL" ? "SELL" : "BUY";

  let apiBase: URL;
  try {
    apiBase = new URL(MELD_BASE_URL.trim());
    if (
      apiBase.protocol !== "https:" ||
      !ALLOWED_MELD_API_HOSTS.has(apiBase.hostname)
    ) {
      throw new Error(`unsupported Meld API host: ${apiBase.hostname}`);
    }
    if (!MELD_WIDGET_PATH.startsWith("/")) {
      throw new Error(`invalid MELD_WIDGET_PATH: ${MELD_WIDGET_PATH}`);
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.error("Invalid Meld API configuration:", reason);
    return NextResponse.json(
      {
        error: "Meld checkout is not configured correctly.",
        configError: reason,
      },
      { status: 500 },
    );
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("wallet_address")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) {
    console.error("Unable to load profile wallet for Meld checkout:", profileError);
    return NextResponse.json({ error: "Unable to load your profile wallet." }, { status: 500 });
  }
  if (!profile?.wallet_address || !isAddress(profile.wallet_address)) {
    return NextResponse.json(
      { error: "A valid profile wallet is required for fiat deposit." },
      { status: 400 },
    );
  }

  let providerResponse: Response;
  try {
    providerResponse = await fetch(`${apiBase.origin}${MELD_WIDGET_PATH}`, {
      method: "POST",
      headers: {
        Authorization: `BASIC ${MELD_API_KEY}`,
        Accept: "application/json",
        "Content-Type": "application/json",
        "Meld-Version": "2026-02-03",
      },
      body: JSON.stringify({
        publicKey: MELD_PUBLIC_KEY,
        sessionType,
        prefill: {
          walletAddress: getAddress(profile.wallet_address),
        },
        locked: ["walletAddress"],
        externalCustomerId: user.id,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    console.error("Meld checkout URL request failed:", error);
    return NextResponse.json(
      { error: "Unable to connect to the payment provider. Please try again." },
      { status: 502 },
    );
  }

  if (!providerResponse.ok) {
    const providerErrorText = await providerResponse.text().catch(() => "");
    console.error(
      "Meld checkout URL request was rejected:",
      providerResponse.status,
      providerErrorText,
    );
    return NextResponse.json(
      {
        error: "The payment provider could not create a checkout session.",
        providerStatus: providerResponse.status,
        providerError: providerErrorText.slice(0, 1000),
      },
      { status: 502 },
    );
  }

  let providerPayload: MeldWidgetResponse;
  try {
    providerPayload = await providerResponse.json() as MeldWidgetResponse;
  } catch (error) {
    console.error("Meld returned an invalid checkout response:", error);
    return NextResponse.json(
      { error: "The payment provider returned an invalid session." },
      { status: 502 },
    );
  }

  if (typeof providerPayload.widgetUrl !== "string") {
    console.error("Meld checkout response did not contain a widget URL.");
    return NextResponse.json(
      { error: "The payment provider returned an invalid session." },
      { status: 502 },
    );
  }

  let widgetUrl: URL;
  try {
    widgetUrl = new URL(providerPayload.widgetUrl);
  } catch (error) {
    console.error("Meld returned an invalid checkout URL:", error);
    return NextResponse.json(
      { error: "The payment provider returned an invalid session URL." },
      { status: 502 },
    );
  }
  if (widgetUrl.protocol !== "https:" || !isAllowedCheckoutHost(widgetUrl.hostname)) {
    console.error("Meld returned a checkout URL with an unsupported origin.");
    return NextResponse.json(
      { error: "The payment provider returned an invalid session URL." },
      { status: 502 },
    );
  }

  const checkoutUrl = widgetUrl.toString();
  return NextResponse.json(
    { sessionUrl: checkoutUrl, url: checkoutUrl },
    { headers: { "Cache-Control": "no-store" } },
  );
}
