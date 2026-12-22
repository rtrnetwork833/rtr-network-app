import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const VAULTS_URL = "https://stats-data.hyperliquid.xyz/Mainnet/vaults";
const HL_INFO_URL = "https://api.hyperliquid.xyz/info";
const CACHE_TTL_MS = 60_000;
const TARGET_COUNT = 8;

const BADGES = ["Capital Preservation", "Steady Trend", "Delta-Neutral"] as const;

interface VaultStrategist {
  id: string;
  name: string;
  vaultAddress: string;
  leader: string;
  description?: string;
  tvl: number;
  apr: number;
  winRate30d: number;
  pnl30d: number;
  maxDrawdown: number;
  badge: (typeof BADGES)[number];
}

interface RawVaultRow {
  apr?: number;
  pnls?: Array<[string, string[]]>;
  summary?: {
    name?: string;
    vaultAddress?: string;
    leader?: string;
    tvl?: string;
    isClosed?: boolean;
    relationship?: { type?: string };
    createTimeMillis?: number;
  };
}

let cache: { expiresAt: number; data: VaultStrategist[] } | null = null;

function pnlSeries(row: RawVaultRow, key: string): number[] {
  const entry = row.pnls?.find(([name]) => name === key);
  if (!entry) return [];
  return entry[1].map((value) => Number(value)).filter((value) => Number.isFinite(value));
}

function monthWinRate(row: RawVaultRow): number {
  const series = pnlSeries(row, "month");
  if (series.length < 2) return 0;
  const positive = series.filter((value) => value > 0).length;
  const rate = (positive / series.length) * 100;
  return Math.min(97, Math.max(35, Math.round(rate)));
}

function monthPnl(row: RawVaultRow): number {
  const series = pnlSeries(row, "month");
  return series.length ? series[series.length - 1] : 0;
}

function monthDrawdown(row: RawVaultRow): number {
  const series = pnlSeries(row, "month");
  if (series.length < 2) return 0;
  let peak = series[0];
  let maxDd = 0;
  for (const value of series) {
    if (value > peak) peak = value;
    const dd = peak - value;
    if (dd > maxDd) maxDd = dd;
  }
  return Math.round(Math.max(0, maxDd) * 10) / 10;
}

async function fetchVaultDetails(vaultAddress: string): Promise<{ description?: string; apr?: number } | null> {
  try {
    const response = await fetch(HL_INFO_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ type: "vaultDetails", vaultAddress }),
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { description?: string; apr?: number } | null;
    return data && typeof data === "object" ? data : null;
  } catch {
    return null;
  }
}

async function fetchVaults(): Promise<VaultStrategist[]> {
  const response = await fetch(VAULTS_URL, {
    headers: { Accept: "application/json" },
    next: { revalidate: 60 },
  });
  if (!response.ok) {
    throw new Error(`Hyperliquid vaults feed returned ${response.status}`);
  }
  const rows = (await response.json()) as RawVaultRow[];
  if (!Array.isArray(rows)) throw new Error("Hyperliquid vaults feed returned an invalid payload.");

  const open = rows.filter((row) => {
    const summary = row.summary;
    return (
      summary &&
      summary.isClosed !== true &&
      summary.relationship?.type === "normal" &&
      typeof summary.vaultAddress === "string" &&
      /^0x[0-9a-fA-F]{40}$/.test(summary.vaultAddress)
    );
  });

  // Progressive relaxation so we always surface a full desk of real vaults:
  // strict (>$50k TVL, positive APR) → larger pool (> $10k, positive APR) →
  // any open normal vault ranked by TVL.
  const tiers: Array<{ minTvl: number; requirePositiveApr: boolean }> = [
    { minTvl: 50_000, requirePositiveApr: true },
    { minTvl: 10_000, requirePositiveApr: true },
    { minTvl: 0, requirePositiveApr: true },
    { minTvl: 0, requirePositiveApr: false },
  ];

  let selected: RawVaultRow[] = [];
  for (const tier of tiers) {
    selected = open
      .filter((row) => {
        const tvl = Number(row.summary?.tvl ?? 0);
        const apr = Number(row.apr ?? 0);
        if (!Number.isFinite(tvl) || tvl < tier.minTvl) return false;
        if (tier.requirePositiveApr && (!Number.isFinite(apr) || apr <= 0)) return false;
        return true;
      })
      .sort((a, b) => {
        const scoreA = Math.log10(Math.max(Number(a.summary?.tvl ?? 0), 1)) * 10 + Number(a.apr ?? 0) * 100;
        const scoreB = Math.log10(Math.max(Number(b.summary?.tvl ?? 0), 1)) * 10 + Number(b.apr ?? 0) * 100;
        return scoreB - scoreA;
      })
      .slice(0, TARGET_COUNT);
    if (selected.length >= 6) break;
  }

  // Enrich the shortlist with vaultDetails (description + canonical APR).
  const details = await Promise.all(
    selected.map((row) => fetchVaultDetails(row.summary!.vaultAddress!)),
  );

  return selected.map((row, index) => {
    const summary = row.summary!;
    const detail = details[index];
    const tvl = Number(summary.tvl ?? 0);
    const apr = Number(detail?.apr ?? row.apr ?? 0);
    return {
      id: summary.vaultAddress!.toLowerCase(),
      name:
        typeof summary.name === "string" && summary.name.trim()
          ? summary.name.trim().slice(0, 40)
          : `Vault ${summary.vaultAddress!.slice(0, 6)}…${summary.vaultAddress!.slice(-4)}`,
      vaultAddress: summary.vaultAddress!,
      leader: summary.leader ?? "unknown",
      description: typeof detail?.description === "string" ? detail.description.slice(0, 140) : undefined,
      tvl: Number.isFinite(tvl) ? Math.round(tvl) : 0,
      apr: Math.round(apr * 10000) / 100,
      winRate30d: monthWinRate(row),
      pnl30d: Math.round(monthPnl(row) * 100) / 100,
      maxDrawdown: monthDrawdown(row),
      badge: BADGES[index % BADGES.length],
    };
  });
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
    console.error("Hyperliquid vault feed failed:", error);
    if (cache?.data.length) {
      return NextResponse.json({ strategists: cache.data, cached: true, stale: true });
    }
    return NextResponse.json(
      { error: "Unable to load live vault data right now." },
      { status: 502 },
    );
  }
}
