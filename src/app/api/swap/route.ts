import { NextResponse } from "next/server";

const LIFI_BASE_URL = "https://li.quest/v1";
// ETH, Base, BNB, Polygon, Arbitrum, Optimism + Solana (mainnet CAIP-2 id)
const ALLOWED_CHAIN_IDS = new Set([1, 8453, 56, 137, 42161, 10, 1151111081099710]);
const EVM_ADDRESS_PATTERN = /^0x[0-9a-fA-F]{40}$/;
const NATIVE_ADDRESSES = new Set([
  "0x0000000000000000000000000000000000000000",
  "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee",
]);

// Blue-chip assets always surface ahead of niche/vault tokens.
const BLUE_CHIP_ORDER = [
  "ETH", "USDT", "USDC", "BNB", "SOL", "POL", "WBTC", "CBBTC", "BTCB", "BTC",
  "LINK", "UNI", "AAVE", "ARB", "OP", "SHIB", "PEPE", "BONK", "JUP", "RENDER",
  "RNDR", "DOGE", "XRP", "ADA", "AVAX", "DOT", "MATIC", "LTC", "BCH", "NEAR",
  "APT", "SUI", "SEI", "TIA", "INJ", "FET", "GRT", "IMX", "LDO", "CRV",
  "MKR", "SNX", "COMP", "SUSHI", "ENS", "WIF", "FLOKI", "TON", "TRX", "XLM",
  "HBAR", "VET", "ICP", "FIL", "ETC", "ALGO", "THETA", "EGLD", "KAVA", "OSMO",
  "JUNO", "SAND", "MANA", "AXS", "GALA", "CHZ", "CAKE", "RUNE", "KSM", "XTZ",
  "EOS", "DAI", "FDUSD", "TUSD", "PYUSD", "USDE", "USD1", "USDS", "GHO", "FRAX",
];

function blueChipRank(token: { symbol?: unknown }) {
  const symbol = String(token.symbol ?? "").toUpperCase();
  const index = BLUE_CHIP_ORDER.indexOf(symbol);
  return index === -1 ? BLUE_CHIP_ORDER.length : index;
}

function slimToken(token: Record<string, unknown>) {
  return {
    address: token.address,
    chainId: token.chainId,
    symbol: token.symbol,
    name: token.name,
    decimals: token.decimals,
    logoURI: token.logoURI,
    priceUSD: token.priceUSD,
  };
}

function sortTokensBlueChip<T extends { symbol?: unknown; name?: unknown }>(list: T[]) {
  return [...list].sort((a, b) => {
    const rankDiff = blueChipRank(a) - blueChipRank(b);
    if (rankDiff !== 0) return rankDiff;
    return String(a.symbol ?? "").localeCompare(String(b.symbol ?? ""));
  });
}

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

async function fetchLifiJson(path: string, params: Record<string, string>) {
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
    return {
      error: NextResponse.json(
        {
          error: "The swap provider rejected the request.",
          providerStatus: response.status,
          providerError: body.slice(0, 1000),
        },
        { status: 502 },
      ),
    };
  }
  try {
    return { data: JSON.parse(body) as { tokens?: Record<string, unknown[]> } };
  } catch {
    return {
      error: NextResponse.json(
        { error: "The swap provider returned an invalid response." },
        { status: 502 },
      ),
    };
  }
}

async function fetchLifi(path: string, params: Record<string, string>) {
  const result = await fetchLifiJson(path, params);
  if ("error" in result) return result.error;
  return NextResponse.json(result.data);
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

  // Popular mode: ?top=60 returns a slim deduped set covering the top N coin
  // symbols — every chain entry per symbol is preserved so clients can still
  // map networks, but the payload stays small enough for mobile.
  const topParam = searchParams.get("top");
  if (topParam) {
    const limit = Math.min(Math.max(Number(topParam) || 0, 1), 100);
    const chainIds = parseChainIds(searchParams.get("chains"));
    if (!chainIds.length) {
      return NextResponse.json({ error: "No supported chains requested." }, { status: 400 });
    }
    const result = await fetchLifiJson("/tokens", { chains: chainIds.join(",") });
    if ("error" in result) return result.error;

    const POPULAR_ORDER = [
      "USDT", "USDC", "ETH", "BNB", "SOL", "POL", "WBTC", "CBBTC", "BTC",
      "LINK", "UNI", "AAVE", "ARB", "OP", "SHIB", "PEPE", "BONK", "JUP",
      "RENDER", "RNDR", "DOGE", "XRP", "ADA", "AVAX", "DOT", "LTC", "BCH",
      "NEAR", "APT", "SUI", "SEI", "TIA", "INJ", "FET", "GRT", "IMX", "LDO",
      "CRV", "MKR", "SNX", "COMP", "SUSHI", "ENS", "WIF", "FLOKI", "TON",
      "TRX", "XLM", "HBAR", "VET", "ICP", "FIL", "ETC", "ALGO", "THETA",
      "EGLD", "KAVA", "OSMO", "JUNO", "SAND", "MANA", "AXS", "GALA", "CHZ",
      "CAKE", "RUNE", "KSM", "XTZ", "EOS",
    ];

    // Group raw entries by symbol, keeping the best representative entry.
    const symbols = new Map<string, { entries: Array<Record<string, unknown>> }>();
    const rawTokens = result.data?.tokens;
    if (rawTokens && typeof rawTokens === "object") {
      for (const list of Object.values(rawTokens)) {
        if (!Array.isArray(list)) continue;
        for (const token of list as Array<Record<string, unknown>>) {
          const symbol = String(token.symbol ?? "").trim();
          if (!symbol) continue;
          const key = symbol.toUpperCase();
          let group = symbols.get(key);
          if (!group) {
            group = { entries: [] };
            symbols.set(key, group);
          }
          group.entries.push(token);
        }
      }
    }

    const ranked = [...symbols.entries()]
      .map(([key, group]) => {
        const best = group.entries.reduce((top, entry) => {
          const score = (e: Record<string, unknown>) =>
            (e.logoURI ? 1 : 0) + (e.priceUSD ? 1 : 0);
          return score(entry) > score(top) ? entry : top;
        });
        const index = POPULAR_ORDER.indexOf(key);
        return { key, best, entries: group.entries, rank: index === -1 ? POPULAR_ORDER.length : index };
      })
      .sort((a, b) => (a.rank !== b.rank ? a.rank - b.rank : a.key.localeCompare(b.key)))
      .slice(0, limit);

    const slim = (token: Record<string, unknown>) => ({
      address: token.address,
      symbol: token.symbol,
      name: token.name,
      decimals: token.decimals,
      priceUSD: token.priceUSD,
      logoURI: token.logoURI,
      chainId: token.chainId,
    });

    const coins = ranked.flatMap((group) => group.entries.map(slim));
    return NextResponse.json({ coins });
  }

  // Search mode: ?q=<term> returns a slim, capped flat coin list for the
  // deposit picker instead of the full multi-thousand-token payload.
  const searchQuery = searchParams.get("q")?.trim().toLowerCase() ?? "";
  if (searchQuery) {
    const chainIds = parseChainIds(searchParams.get("chains"));
    if (!chainIds.length) {
      return NextResponse.json({ error: "No supported chains requested." }, { status: 400 });
    }
    const result = await fetchLifiJson("/tokens", { chains: chainIds.join(",") });
    if ("error" in result) return result.error;

    const allTokens: Array<Record<string, unknown>> = [];
    const rawTokens = result.data?.tokens;
    if (rawTokens && typeof rawTokens === "object") {
      for (const list of Object.values(rawTokens)) {
        if (Array.isArray(list)) allTokens.push(...(list as Array<Record<string, unknown>>));
      }
    }

    const completeness = (token: Record<string, unknown>) =>
      (token.logoURI ? 1 : 0) + (token.priceUSD ? 1 : 0);

    const coins = allTokens
      .filter((token) => {
        const symbol = String(token.symbol ?? "").toLowerCase();
        const name = String(token.name ?? "").toLowerCase();
        return symbol.includes(searchQuery) || name.includes(searchQuery);
      })
      .map((token) => ({
        address: token.address,
        symbol: token.symbol,
        name: token.name,
        decimals: token.decimals,
        priceUSD: token.priceUSD,
        logoURI: token.logoURI,
        chainId: token.chainId,
      }))
      .sort((a, b) => completeness(b) - completeness(a))
      .slice(0, 40);

    return NextResponse.json({ coins });
  }

  // Catalog mode: ?catalog=1 returns EVERY valid token across the requested
  // chains as one flat, field-stripped, blue-chip-sorted array. Clients group
  // and batch-render it themselves — nothing is arbitrarily capped here.
  if (searchParams.get("catalog")) {
    const chainIds = parseChainIds(searchParams.get("chains"));
    if (!chainIds.length) {
      return NextResponse.json({ error: "No supported chains requested." }, { status: 400 });
    }
    const result = await fetchLifiJson("/tokens", { chains: chainIds.join(",") });
    if ("error" in result) return result.error;
    const rawTokens = result.data?.tokens;
    const all: Array<Record<string, unknown>> = [];
    if (rawTokens && typeof rawTokens === "object") {
      for (const list of Object.values(rawTokens)) {
        if (Array.isArray(list)) all.push(...(list as Array<Record<string, unknown>>));
      }
    }
    const valid = all.filter(
      (token) =>
        typeof token.address === "string" &&
        typeof token.symbol === "string" &&
        token.symbol.trim().length > 0,
    );
    return NextResponse.json({ coins: sortTokensBlueChip(valid).map(slimToken) });
  }

  // Default action: full per-chain token lists (LI.FI /tokens), stripped to
  // essential fields and blue-chip sorted so majors always surface first.
  const chainIds = parseChainIds(searchParams.get("chains"));
  if (!chainIds.length) {
    return NextResponse.json({ error: "No supported chains requested." }, { status: 400 });
  }
  const result = await fetchLifiJson("/tokens", { chains: chainIds.join(",") });
  if ("error" in result) return result.error;

  const rawTokens = result.data?.tokens;
  const tokens: Record<string, unknown[]> = {};
  if (rawTokens && typeof rawTokens === "object") {
    for (const [chainKey, list] of Object.entries(rawTokens)) {
      if (!Array.isArray(list)) continue;
      tokens[chainKey] = sortTokensBlueChip(
        (list as Array<Record<string, unknown>>).filter(
          (token) =>
            typeof token.address === "string" &&
            typeof token.symbol === "string" &&
            token.symbol.trim().length > 0,
        ),
      ).map(slimToken);
    }
  }
  return NextResponse.json({ tokens });
}
