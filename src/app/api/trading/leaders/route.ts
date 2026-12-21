import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const HL_INFO_URL = "https://api.hyperliquid.xyz/info";
const CACHE_TTL_MS = 60_000;
const MIN_TVL_USD = 50_000;
const CURATED_COUNT = 6;

const BADGES = ["Capital Preservation", "Steady Trend", "Delta-Neutral"] as const;

interface VaultSummary {
  id: string;
  name: string;
  vaultAddress: string;
  leader: string;
  tvl: number;
  apr: number;
  badge: (typeof BADGES)[number];
}

interface RawVaultSummary {
  vaultAddress?: string;
  name?: string;
  leader?: string;
  tvl?: number | string;
  apr?: number | string;
  isClosed?: boolean;
  followerState?: { tvl?: number | string };
  [key: string]: unknown;
}

let cache: { expiresAt: number; data: VaultSummary[] } | null = null;

function toNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

async function fetchVaults(): Promise<VaultSummary[]> {
  const response = await fetch(HL_INFO_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ type: "vaultSummaries" }),
    next: { revalidate: 60 },
  });
  if (!response.ok) {
    throw new Error(`Hyperliquid vaultSummaries returned ${response.status}`);
  }
  const rows = (await response.json()) as RawVaultSummary[] | { summaries?: RawVaultSummary[] };
  const list = Array.isArray(rows) ? rows : Array.isArray(rows.summaries) ? rows.summaries : [];

  const vaults = list
    .map((row) => {
      const vaultAddress = typeof row.vaultAddress === "string" ? row.vaultAddress : null;
      if (!vaultAddress || !/^0x[0-9a-fA-F]{40}$/.test(vaultAddress)) return null;
      if (row.isClosed === true) return null;
      const tvl =
        toNumber(row.tvl) ??
        toNumber(row.followerState?.tvl) ??
        0;
      const apr = toNumber(row.apr) ?? 0;
      if (tvl <= MIN_TVL_USD || apr <= 0) return null;
      return {
        id: vaultAddress.toLowerCase(),
        name:
          typeof row.name === "string" && row.name.trim()
            ? row.name.trim().slice(0, 32)
            : `Vault ${vaultAddress.slice(0, 6)}…${vaultAddress.slice(-4)}`,
        vaultAddress,
        leader:
          typeof row.leader === "string" && row.leader
            ? row.leader
            : "unknown",
        tvl,
        apr,
        score: Math.log10(Math.max(tvl, 1)) * 10 + apr,
      };
    })
    .filter((row): row is NonNullable<typeof row> => row !== null)
    .sort((a, b) => b.score - a.score)
    .slice(0, CURATED_COUNT)
    .map((row, index) => ({
      id: row.id,
      name: row.name,
      vaultAddress: row.vaultAddress,
      leader: row.leader,
      tvl: Math.round(row.tvl),
      apr: Math.round(row.apr * 100) / 100,
      badge: BADGES[index % BADGES.length],
    }));

  return vaults;
}

export async function GET() {
  try {
    if (cache && cache.expiresAt > Date.now()) {
      return NextResponse.json({ strategists: cache.data, cached: true });
    }
    const strategists = await fetchVaults();
    cache = { expiresAt: Date.now() + CACHE_TTL_MS, data: strategists };
    return NextResponse.json({ strategists, cached: false });
  } catch (error) {
    console.error("Hyperliquid vault fetch failed:", error);
    if (cache?.data.length) {
      return NextResponse.json({ strategists: cache.data, cached: true, stale: true });
    }
    return NextResponse.json(
      { error: "Unable to load live vault data right now." },
      { status: 502 },
    );
  }
}
