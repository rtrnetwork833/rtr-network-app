import { NextResponse } from "next/server";

const LIFI_BASE_URL = "https://li.quest/v1";
// ETH, Base, BNB, Polygon, Arbitrum, Optimism + Solana (mainnet CAIP-2 id)
const ALLOWED_CHAIN_IDS = new Set([1, 8453, 56, 137, 42161, 10, 1151111081099710]);
const EVM_ADDRESS_PATTERN = /^0x[0-9a-fA-F]{40}$/;
const NATIVE_ADDRESSES = new Set([
  "0x0000000000000000000000000000000000000000",
  "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee",
]);

function lifiHeaders() {
  const headers: Record<string, string> = { Accept: "application/json" };
  const apiKey = process.env.LIFI_API_KEY?.trim();
  if (apiKey) headers["x-lifi-api-key"] = apiKey;
  return headers;
}

function parseChainIds(raw: string | null) {
  const ids = (raw ?? [...ALLOWED_CHAIN_IDS].join(","))
    .split(",")
    .map((value) => Number(value.trim()))
    .filter((value) => Number.isInteger(value) && ALLOWED_CHAIN_IDS.has(value));
  return [...new Set(ids)];
}

async function fetchLifi(path: string, params: Record<string, string>) {
  const url = new URL(`${LIFI_BASE_URL}${path}`);
  for (const [key, value] of Object.entries(params)) {
    if (value) url.searchParams.set(key, value);
  }
  const response = await fetch(url, {
    headers: lifiHeaders(),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const body = await response.text();
  if (!response.ok) {
    console.error("LI.FI request failed:", response.status, body.slice(0, 500));
    return NextResponse.json(
      {
        error: "The swap provider rejected the request.",
        providerStatus: response.status,
        providerError: body.slice(0, 1000),
      },
      { status: 502 },
    );
  }
  try {
    return NextResponse.json(JSON.parse(body));
  } catch {
    return NextResponse.json({ error: "The swap provider returned an invalid response." }, { status: 502 });
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const action = searchParams.get("action");
  const integrator = process.env.NEXT_PUBLIC_LIFI_INTEGRATOR || "rtr-network";
  const fee = process.env.NEXT_PUBLIC_LIFI_FEE || "0.01";

  if (action === "quote") {
    const fromChain = Number(searchParams.get("fromChain"));
    const toChain = Number(searchParams.get("toChain"));
    const fromToken = searchParams.get("fromToken") ?? "";
    const toToken = searchParams.get("toToken") ?? "";
    const fromAmount = searchParams.get("fromAmount") ?? "";
    const fromAddress = searchParams.get("fromAddress") ?? "";

    if (!ALLOWED_CHAIN_IDS.has(fromChain) || !ALLOWED_CHAIN_IDS.has(toChain)) {
      return NextResponse.json({ error: "Unsupported chain for swap quote." }, { status: 400 });
    }
    const isNative = (value: string) => NATIVE_ADDRESSES.has(value.toLowerCase());
    const isEvmChain = (value: number) => value !== 1151111081099710;
    if (
      !isEvmChain(fromChain) ||
      !isEvmChain(toChain) ||
      (!isNative(fromToken) && !EVM_ADDRESS_PATTERN.test(fromToken)) ||
      (!isNative(toToken) && !EVM_ADDRESS_PATTERN.test(toToken)) ||
      !EVM_ADDRESS_PATTERN.test(fromAddress) ||
      !/^\d+$/.test(fromAmount)
    ) {
      return NextResponse.json({ error: "Invalid swap quote parameters." }, { status: 400 });
    }

    return fetchLifi("/quote", {
      fromChain: String(fromChain),
      toChain: String(toChain),
      fromToken,
      toToken,
      fromAmount,
      fromAddress,
      integrator,
      fee,
      order: "CHEAPEST",
    });
  }

  // Default action: token lists per chain (LI.FI /tokens)
  const chainIds = parseChainIds(searchParams.get("chains"));
  if (!chainIds.length) {
    return NextResponse.json({ error: "No supported chains requested." }, { status: 400 });
  }
  return fetchLifi("/tokens", { chains: chainIds.join(",") });
}
