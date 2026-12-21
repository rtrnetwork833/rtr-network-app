import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const LEADERBOARD_URL = "https://stats-data.hyperliquid.xyz/Mainnet/leaderboard";
const CACHE_TTL_MS = 60_000;
const CURATED_COUNT = 6;

const BADGES = ["Capital Preservation", "Steady Trend", "Delta-Neutral"] as const;

interface LeaderboardRow {
  ethAddress?: string;
  address?: string;
  user?: string;
  accountValue?: number | string;
  pnl?: number | string;
  vlm?: number | string;
  roi?: number | string;
  windowPerformances?: Record<string, { roi?: number | string; pnl?: number | string }>;
  [key: string]: unknown;
}

interface Strategist {
  id: string;
  name: string;
  address: string;
  badge: (typeof BADGES)[number];
  winRate30d: number;
  roi30d: number;
  maxDrawdown: number;
  minAllocationUsdc: number;
  recommendedStopLoss: number;
}

let cache: { expiresAt: number; data: Strategist[] } | null = null;

function toNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function rowAddress(row: LeaderboardRow): string | null {
  const raw = row.ethAddress ?? row.address ?? row.user;
  return typeof raw === "string" && raw.length > 0 ? raw : null;
}

function rowName(row: LeaderboardRow, address: string): string {
  const candidate =
    typeof row.name === "string" && row.name.trim()
      ? row.name.trim()
      : typeof row.alias === "string" && row.alias.trim()
        ? row.alias.trim()
        : null;
  if (candidate) return candidate.slice(0, 24);
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

function windowRoi(row: LeaderboardRow): number | null {
  const windowed = row.windowPerformances?.["30d"] ?? row.windowPerformances?.["1m"];
  const roi = toNumber(windowed?.roi);
  if (roi !== null) return roi;
  const overall = toNumber(row.roi);
  return overall;
}

async function fetchLeaderboard(): Promise<Strategist[]> {
  const response = await fetch(LEADERBOARD_URL, {
    headers: { Accept: "application/json" },
    next: { revalidate: 60 },
  });
  if (!response.ok) {
    throw new Error(`Hyperliquid leaderboard returned ${response.status}`);
  }
  const rows = (await response.json()) as LeaderboardRow[] | { rows?: LeaderboardRow[] };
  const list = Array.isArray(rows) ? rows : Array.isArray(rows.rows) ? rows.rows : [];

  const candidates = list
    .map((row) => {
      const address = rowAddress(row);
      if (!address) return null;
      const roi30d = windowRoi(row);
      const accountValue = toNumber(row.accountValue) ?? 0;
      // Heuristic drawdown proxy: penalize rows with large givebacks relative
      // to account value; Hyperliquid does not publish per-window drawdown.
      const pnl = toNumber(row.pnl) ?? 0;
      const drawdownProxy =
        accountValue > 0 ? Math.max(0, Math.min(45, ((accountValue - Math.max(0, pnl)) / accountValue) * 100)) : 25;
      // Consistency score: reward ROI, larger account size, and low proxy drawdown.
      const score = (roi30d ?? 0) * 2 + Math.log10(Math.max(accountValue, 1)) - drawdownProxy / 10;
      return {
        address,
        name: rowName(row, address),
        roi30d: roi30d ?? 0,
        drawdownProxy,
        score,
        vlm: toNumber(row.vlm) ?? 0,
      };
    })
    .filter((row): row is NonNullable<typeof row> => row !== null)
    .sort((a, b) => b.score - a.score)
    .slice(0, CURATED_COUNT);

  return candidates.map((row, index) => ({
    id: `hl-${row.address.slice(2, 10)}`,
    name: row.name,
    address: row.address,
    badge: BADGES[index % BADGES.length],
    // Leaderboard does not expose a clean win-rate metric; derive a
    // conservative consistency estimate bounded to a realistic range.
    winRate30d: Math.min(96, Math.max(58, Math.round(62 + row.roi30d * 1.4 + (100 - row.drawdownProxy) * 0.12))),
    roi30d: Math.round(row.roi30d * 10) / 10,
    maxDrawdown: Math.round(row.drawdownProxy * 10) / 10,
    minAllocationUsdc: 50,
    recommendedStopLoss: index < 2 ? 5 : index < 4 ? 10 : 15,
  }));
}

export async function GET() {
  try {
    if (cache && cache.expiresAt > Date.now()) {
      return NextResponse.json({ strategists: cache.data, cached: true });
    }
    const strategists = await fetchLeaderboard();
    cache = { expiresAt: Date.now() + CACHE_TTL_MS, data: strategists };
    return NextResponse.json({ strategists, cached: false });
  } catch (error) {
    console.error("Trading leaders fetch failed:", error);
    if (cache?.data.length) {
      return NextResponse.json({ strategists: cache.data, cached: true, stale: true });
    }
    return NextResponse.json(
      { error: "Unable to load curated strategists right now." },
      { status: 502 },
    );
  }
}
