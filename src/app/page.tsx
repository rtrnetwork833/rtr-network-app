"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Turnstile, type TurnstileInstance } from "@marsidev/react-turnstile";
import {
  Activity,
  ArrowLeft,
  ArrowUpRight,
  ArrowDown,
  ArrowUp,
  RefreshCw,
  Bell,
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  Crown,
  Eye,
  EyeOff,
  Gamepad2,
  Globe2,
  Info,
  KeyRound,
  LayoutDashboard,
  LockKeyhole,
  LoaderCircle,
  BarChart3,
  Search,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  UserRound,
  Wallet as WalletIcon,
  X,
  Zap,
} from "lucide-react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { usePathname, useRouter } from "next/navigation";
import type { Session, User } from "@supabase/supabase-js";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { cycleSecondsForTier, FREE_CYCLE_SECONDS, FREE_TIER } from "@/lib/mining";
import { createClient } from "@/lib/supabase/client";
import { useAccount, useBalance, useDisconnect, useReadContract } from 'wagmi';
import { formatUnits, getAddress, isAddress, type Address } from 'viem';
import { base } from 'wagmi/chains';
import { resolveProfileSolanaAddress } from "@/lib/profile-wallet";
import { clearUserBrowserSession } from "@/lib/auth/clear-browser-session";
import { disconnectWalletSessions } from "@/app/providers";
import { useAppKit, useAppKitAccount } from '@reown/appkit/react';
import CustomSendModal from '@/components/CustomSendModal';
import CustomSwapModal from '@/components/CustomSwapModal';
import CustomDepositModal from '@/components/CustomDepositModal';
import CustomActivityLedger from '@/components/CustomActivityLedger';
import WalletOnboarding from '@/components/WalletOnboarding';
import WalletArchitectureModal from '@/components/WalletArchitectureModal';
import TradingDesk from '@/components/TradingDesk';
import PhoneNumberField from "@/components/PhoneNumberField";
import SendRtrModal from "@/components/SendRtrModal";
import AccountSettingsScreen from "@/components/AccountSettings";
import { usePaymentPin } from "@/components/PaymentPinProvider";
import LanguagePickerModal from "@/components/LanguagePickerModal";
import OfficialDocumentContent from "@/components/OfficialDocumentContent";
import { getOfficialDocumentTitle, type OfficialDocumentKey } from "@/lib/official-documents";
import { LANGUAGE_OPTIONS } from "@/lib/languages";
import { PHONE_COUNTRY_CODES, normalizePhoneNumber } from "@/lib/phone-number";
import { findCountryByIso, inferCountryIsoFromClient } from "@/lib/countries";
import { useTranslation } from "@/context/LanguageContext";

type View = "dashboard" | "upgrades" | "market" | "trading" | "game" | "portfolio";
type Activation = { id: string; user_id: string; tier: string; activated_at: string; expires_at: string; status?: string };
type Profile = {
  full_name?: string | null;
  avatar_url: string | null;
  total_accrued_balance?: number | string | null;
  last_balance_update?: string | null;
};
type LoginMethod = "email" | "phone";
type LastLoginHint = {
  lastMethod: LoginMethod;
  email: string;
  phone: string;
  countryCode: string;
};
type MarketAsset = { id?: string; symbol: string; name: string; price: number | null; change: number | null; volume?: number | null; marketCap?: number | null; fdv?: number | null; pairAddress?: string; sparkline?: number[]; address?: string; logoURI?: string; totalSupply?: string | null; circulatingSupply?: string | null; decimals?: number };
type MarketQuote = {
  price: number | null;
  change: number | null;
  volume: number | null;
  marketCap: number | null;
  fdv: number | null;
  totalSupply: string | null;
  circulatingSupply: string | null;
  pairAddress?: string;
};
type MarketHistoryPoint = { timestamp: number; price: number };
type MarketTimeframe = "1h" | "24h" | "7d" | "30d" | "1y";
const supabase = createClient();
const rtrTokenAbi = [{ name: "balanceOf", type: "function", stateMutability: "view", inputs: [{ name: "account", type: "address" }], outputs: [{ name: "", type: "uint256" }] }] as const;
const totalSupplyAbi = [{ name: "totalSupply", type: "function", stateMutability: "view", inputs: [], outputs: [{ name: "", type: "uint256" }] }] as const;
const LAST_LOGIN_HINT_STORAGE_KEY = "rtr_last_login_hint";
const MARKET_CACHE_KEY = "rtr-market-prices-v1";
const MARKET_QUOTE_CACHE_KEY = "rtr-base-token-quotes-v2";
const MARKET_CACHE_LIMIT = 100;
const BUILD_TIMESTAMP = process.env.NEXT_PUBLIC_BUILD_TIMESTAMP ?? "development";
const RTR_PRICE_USD = 0.075;
const RTR_TOKEN_DETAILS = {
  address: "0x1259d32d0E3dD7D28E8C96c1410712AFeeecF633",
  chainId: 8453,
  name: "RTR Network Token",
  symbol: "RTR",
  decimals: 18,
  logoURI: "/logo.png",
  priceUSD: RTR_PRICE_USD,
  change24h: 3.42,
  totalSupply: "10,000,000",
  circulatingSupply: "2,000,000",
  marketCap: 150000,
} as const;

function isValidEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function readLastLoginHint(): LastLoginHint | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(LAST_LOGIN_HINT_STORAGE_KEY);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null) return null;
    const hint = value as Record<string, unknown>;
    if (hint.lastMethod !== "email" && hint.lastMethod !== "phone") return null;
    const email = typeof hint.email === "string" ? hint.email.trim().toLowerCase() : "";
    const phone = typeof hint.phone === "string" ? hint.phone.replace(/\D/g, "").slice(0, 15) : "";
    const countryCode = typeof hint.countryCode === "string" &&
      PHONE_COUNTRY_CODES.some(([, code]) => code === hint.countryCode)
      ? hint.countryCode
      : "+234";
    if ((email && !isValidEmail(email)) || (!email && !phone)) return null;
    return { lastMethod: hint.lastMethod, email, phone, countryCode };
  } catch (error) {
    console.error("Unable to load the remembered login identifier:", error);
    return null;
  }
}

function saveLastLoginHint(hint: LastLoginHint) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LAST_LOGIN_HINT_STORAGE_KEY, JSON.stringify(hint));
  } catch (error) {
    console.error("Unable to save the remembered login identifier:", error);
  }
}

function phoneHintFromProfile(
  profile: { phone_e164?: string | null; rtr_account_number?: string | null },
  fallbackPhone: string,
  fallbackCountryCode: string,
) {
  const phoneE164 = profile.phone_e164?.trim() ?? "";
  const countryCodes = [...new Set(PHONE_COUNTRY_CODES.map(([, code]) => code))]
    .sort((left, right) => right.length - left.length);
  const matchedCountryCode = countryCodes.find((code) => phoneE164.startsWith(code));
  const phone = profile.rtr_account_number?.replace(/\D/g, "").slice(0, 15) ||
    (matchedCountryCode ? phoneE164.slice(matchedCountryCode.length).replace(/\D/g, "").slice(0, 15) : "") ||
    fallbackPhone.replace(/\D/g, "").slice(0, 15);
  const countryCode = matchedCountryCode ??
    (PHONE_COUNTRY_CODES.some(([, code]) => code === fallbackCountryCode) ? fallbackCountryCode : "+234");
  return { phone, countryCode };
}
const BASE_WETH_ADDRESS = "0x4200000000000000000000000000000000000006";
const BASE_USDC_ADDRESS = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const BASE_USDT_ADDRESS = "0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2";
const RTR_MARKET_ASSET: MarketAsset = {
  id: RTR_TOKEN_DETAILS.address,
  address: RTR_TOKEN_DETAILS.address,
  name: RTR_TOKEN_DETAILS.name,
  symbol: RTR_TOKEN_DETAILS.symbol,
  decimals: RTR_TOKEN_DETAILS.decimals,
  price: RTR_TOKEN_DETAILS.priceUSD,
  change: RTR_TOKEN_DETAILS.change24h,
  sparkline: [],
  marketCap: RTR_TOKEN_DETAILS.marketCap,
  fdv: RTR_TOKEN_DETAILS.priceUSD * Number(RTR_TOKEN_DETAILS.totalSupply.replaceAll(",", "")),
  logoURI: RTR_TOKEN_DETAILS.logoURI,
  totalSupply: RTR_TOKEN_DETAILS.totalSupply,
  circulatingSupply: RTR_TOKEN_DETAILS.circulatingSupply,
};

interface OneInchRegistryToken {
  address: string;
  symbol: string;
  name: string;
  decimals: number;
  logoURI?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isMarketQuote(value: unknown): value is MarketQuote {
  if (!isRecord(value)) return false;
  const numericOrNull = (field: string) =>
    value[field] === null || (typeof value[field] === "number" && Number.isFinite(value[field]));
  return numericOrNull("price")
    && numericOrNull("change")
    && numericOrNull("volume")
    && numericOrNull("marketCap")
    && numericOrNull("fdv")
    && (value.totalSupply === null || typeof value.totalSupply === "string")
    && (value.circulatingSupply === null || typeof value.circulatingSupply === "string")
    && (value.pairAddress === undefined || typeof value.pairAddress === "string");
}

function isOneInchRegistryToken(value: unknown): value is OneInchRegistryToken {
  return isRecord(value)
    && typeof value.address === "string"
    && typeof value.symbol === "string"
    && typeof value.name === "string"
    && typeof value.decimals === "number"
    && Number.isInteger(value.decimals)
    && (value.logoURI === undefined || typeof value.logoURI === "string");
}

function buildCoreMarketAssets(
  registryTokens: OneInchRegistryToken[],
  market: MarketAsset[],
  quoteCache: Map<string, MarketQuote>,
): MarketAsset[] {
  const registryByAddress = new Map(registryTokens.map((token) => [token.address.toLowerCase(), token]));
  const coreAssets = [
    { address: BASE_WETH_ADDRESS, symbol: "ETH", name: "Ethereum", decimals: 18 },
    { address: BASE_USDC_ADDRESS, symbol: "USDC", name: "USD Coin", decimals: 6 },
    { address: BASE_USDT_ADDRESS, symbol: "USDT", name: "Tether USD", decimals: 6 },
  ];

  return coreAssets.map((coreAsset): MarketAsset => {
    const address = coreAsset.address.toLowerCase();
    const metadata = registryByAddress.get(address);
    const cachedQuote = quoteCache.get(address);
    const marketAsset = market.find((asset) => asset.symbol.toUpperCase() === coreAsset.symbol);
    return {
      id: coreAsset.address,
      address: coreAsset.address,
      symbol: coreAsset.symbol,
      name: coreAsset.name,
      decimals: metadata?.decimals ?? coreAsset.decimals,
      logoURI: metadata?.logoURI ?? "",
      price: cachedQuote?.price ?? marketAsset?.price ?? null,
      change: cachedQuote?.change ?? marketAsset?.change ?? null,
      volume: cachedQuote?.volume ?? marketAsset?.volume ?? null,
      marketCap: cachedQuote?.marketCap ?? marketAsset?.marketCap ?? null,
      fdv: cachedQuote?.fdv ?? null,
      pairAddress: cachedQuote?.pairAddress,
      sparkline: [],
      totalSupply: cachedQuote?.totalSupply ?? marketAsset?.totalSupply ?? null,
      circulatingSupply: cachedQuote?.circulatingSupply ?? marketAsset?.circulatingSupply ?? null,
    };
  });
}

function buildMarketAssets(
  registryTokens: OneInchRegistryToken[],
  market: MarketAsset[],
  quoteCache: Map<string, MarketQuote>,
): MarketAsset[] {
  const coreAssets = buildCoreMarketAssets(registryTokens, market, quoteCache);
  const coreAddresses = new Set(coreAssets.map((asset) => asset.address?.toLowerCase()));
  const assetsByAddress = new Map<string, MarketAsset>();

  for (const token of registryTokens) {
    const address = token.address.toLowerCase();
    if (
      !isAddress(token.address) ||
      address === RTR_TOKEN_DETAILS.address.toLowerCase() ||
      token.symbol.toUpperCase() === RTR_TOKEN_DETAILS.symbol ||
      coreAddresses.has(address)
    ) continue;

    const cachedQuote = quoteCache.get(address);
    assetsByAddress.set(address, {
      id: token.address,
      address: token.address,
      symbol: token.symbol,
      name: token.name,
      decimals: token.decimals,
      logoURI: token.logoURI,
      price: cachedQuote?.price ?? null,
      change: cachedQuote?.change ?? null,
      volume: cachedQuote?.volume ?? null,
      marketCap: cachedQuote?.marketCap ?? null,
      fdv: cachedQuote?.fdv ?? null,
      pairAddress: cachedQuote?.pairAddress,
      sparkline: [],
      totalSupply: cachedQuote?.totalSupply ?? null,
      circulatingSupply: cachedQuote?.circulatingSupply ?? null,
    });
  }

  return [...coreAssets, ...assetsByAddress.values()];
}

function readMarketCache(): MarketAsset[] {
  if (typeof window === "undefined") return [];
  try {
    const cached: unknown = JSON.parse(window.localStorage.getItem(MARKET_CACHE_KEY) ?? "null");
    if (!Array.isArray(cached)) return [];
    return cached.slice(0, MARKET_CACHE_LIMIT).filter((asset): asset is MarketAsset =>
      typeof asset === "object" && asset !== null &&
      typeof asset.symbol === "string" && typeof asset.name === "string" &&
      (typeof asset.price === "number" || asset.price === null) &&
      (typeof asset.change === "number" || asset.change === null) &&
      (asset.sparkline === undefined || Array.isArray(asset.sparkline)),
    );
  } catch {
    return [];
  }
}

function writeMarketCache(assets: MarketAsset[]) {
  if (typeof window === "undefined") return;
  try {
    const compactCache = assets.slice(0, MARKET_CACHE_LIMIT).map(({ id, symbol, name, price, change, sparkline }) => ({ id, symbol, name, price, change, sparkline }));
    window.localStorage.setItem(MARKET_CACHE_KEY, JSON.stringify(compactCache));
  } catch {
    // Price cache is optional; the live market query remains authoritative.
  }
}

async function fetchWithTimeout(input: RequestInfo | URL, init: RequestInit = {}, timeoutMs = 8000) {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, cache: "no-store", signal: controller.signal });
  } finally {
    window.clearTimeout(timeout);
  }
}

async function fetchMarketRows(): Promise<MarketAsset[]> {
  const response = await fetchWithTimeout("/api/market");
  if (!response.ok) throw new Error("market unavailable");
  const marketRows = await response.json() as MarketAsset[];
  if (!Array.isArray(marketRows)) throw new Error("market unavailable");
  writeMarketCache(marketRows);
  return marketRows;
}

const tiers = [
  ["Free Node Booster", "Free", "0.16", "Base Level", "Manual 24-hour verification"],
  ["Starter Utility Boost", "4.99", "0.66", "Level 2 Priority", "30 day subscription"],
  ["Silver Protocol License", "9.99", "1.66", "Enhanced Tier", "30 day subscription"],
  ["Gold Protocol License", "19.99", "3.33", "Advanced Tier", "30 day subscription"],
  ["Premium Platform Booster", "34.99", "6.66", "High-Performance Tier", "30 day subscription"],
  ["Advanced Network Tier", "79.99", "16.66", "Enterprise Level", "30 day subscription"],
  ["Master Infrastructure Pass", "119.99", "25.00", "Ultimate Tier", "30 day subscription"],
  ["Regional Allocation Access", "199.99", "50.00", "Elite Tier", "30 day subscription"],
  ["Continental System License", "399.99", "116.66", "Core Protocol Level", "30 day subscription"],
  ["Global System Core", "499.99", "166.66", "Sovereign Protocol Level", "30 day subscription"],
  ["Sovereign Genesis License", "899.99", "333.33", "Genesis Core Level", "30 day subscription"],
];

function formatTime(seconds: number) {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  return `${days}d ${String(hours).padStart(2, "0")}h ${String(minutes).padStart(2, "0")}m ${String(secs).padStart(2, "0")}s`;
}

function formatRemainingTime(seconds: number, tier: string) {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  if (tier !== FREE_TIER && days > 0) return `${days}d ${hours}h remaining`;
  const totalHours = Math.floor(seconds / 3600);
  if (totalHours > 0) return `${totalHours}h remaining`;
  return `${Math.max(1, Math.ceil(seconds / 60))}m remaining`;
}

function calculateGlobalEarningSpeedPerSecond(activations: Activation[], now: number): number {
  if (!activations || !Array.isArray(activations)) return 0;
  
  const nowUTC = Math.floor(now / 1000) * 1000;
  let totalDailyYield = 0;
  
  // Clean mapping that matches tiers perfectly regardless of capitalization mismatches
  const TIER_MAP: Record<string, number> = {
    "free node booster": 0.16,
    "starter utility boost": 0.66,
    "silver protocol license": 1.66,
    "gold protocol license": 3.33,
    "premium platform booster": 6.66,
    "advanced network tier": 16.66,
    "master infrastructure pass": 25.00,
    "regional allocation access": 50.00,
    "continental system license": 116.66,
    "global system core": 166.66,
    "sovereign genesis license": 333.33
  };

  activations.forEach(activation => {
    const expiresAt = Date.parse(activation.expires_at);
    
    // Only process if the node contract is currently running and active
    if (activation.status === 'active' && (!Number.isFinite(expiresAt) || expiresAt > nowUTC)) {
      const nameKey = String(activation.tier || '').toLowerCase().trim();
      totalDailyYield += TIER_MAP[nameKey] || 0;
    }
  });

  return totalDailyYield / 86400;
}
// Calculate total earnings by syncing directly with the secure server calculation engine
async function calculateTotalEarnings(baseBalance: number, lastBalanceUpdate: number, activations: Activation[], now: number, currentUserId: string): Promise<number> {
  try {
    if (!currentUserId) return baseBalance;

    // Call the server RPC to fetch the true real-time balance
    const { data: serverBalance, error } = await supabase
      .rpc('get_accurate_user_balance', { target_user_id: currentUserId });

    if (error) throw error;
    
    // Return the absolute server total as the single source of truth
    return Number(serverBalance) || baseBalance;
  } catch (err) {
    console.error("Failed server-side balance sync:", err);
    return baseBalance; // Secure fallback if network is interrupted
  }
}

function formatMarketPrice(asset: MarketAsset) {
  if (typeof asset.price !== "number" || !Number.isFinite(asset.price)) return "—";
  const stablecoin = asset.symbol === "USDT" || asset.symbol === "USDC";
  return `$${asset.price.toLocaleString(undefined, { minimumFractionDigits: stablecoin ? 4 : 0, maximumFractionDigits: stablecoin ? 4 : 4 })}`;
}

function getMarketTokenLogo(asset: MarketAsset) {
  if (asset.address?.toLowerCase() === RTR_TOKEN_DETAILS.address.toLowerCase()) {
    return RTR_TOKEN_DETAILS.logoURI;
  }

  const logoURI = asset.logoURI?.trim();
  if (!logoURI || logoURI === RTR_TOKEN_DETAILS.logoURI) return null;
  if (logoURI.startsWith("ipfs://")) {
    return `https://ipfs.io/ipfs/${logoURI.slice("ipfs://".length)}`;
  }
  if (/^https?:\/\//i.test(logoURI)) return logoURI;
  return null;
}

function MarketTokenLogo({ asset, large = false }: { asset: MarketAsset; large?: boolean }) {
  const [failed, setFailed] = useState(false);
  const logo = getMarketTokenLogo(asset);
  const isRTR = asset.address?.toLowerCase() === RTR_TOKEN_DETAILS.address.toLowerCase();
  const sizeClass = large ? "h-14 w-14" : "h-9 w-9";

  if (!logo || failed) {
    return (
      <div
        aria-label={`${asset.symbol} token placeholder`}
        className={`${sizeClass} flex shrink-0 items-center justify-center overflow-hidden rounded-full border-2 ${
          isRTR ? "border-emerald-500/60 bg-emerald-950/60 text-emerald-300" : "border-slate-600 bg-slate-800 text-slate-300"
        }`}
        role="img"
      >
        <span className={`${large ? "text-lg" : "text-xs"} font-bold`}>{asset.symbol.slice(0, 1).toUpperCase()}</span>
      </div>
    );
  }

  return (
    <div className={`${sizeClass} shrink-0 overflow-hidden rounded-full border-2 border-slate-600 bg-slate-900`}>
      <img
        src={logo}
        alt={`${asset.symbol} logo`}
        className="h-full w-full object-cover"
        onError={() => setFailed(true)}
      />
    </div>
  );
}

export default function Home() {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { t } = useTranslation();
  const { requirePaymentPin } = usePaymentPin();
  const [user, setUser] = useState<User | null>(null);
  const [activeWalletAddress, setActiveWalletAddress] = useState<Address | null>(null);
  const [solanaAddress, setSolanaAddress] = useState<string | null>(null);
  const [walletProfileLoading, setWalletProfileLoading] = useState(true);
  const { address: appKitEvmAddress } = useAppKitAccount();
  const { address: solanaAccountAddress } = useAppKitAccount({ namespace: "solana" });
  const { address: wagmiAddress } = useAccount();
  const { disconnectAsync: disconnectWagmi } = useDisconnect();
  const walletIdentity = `${appKitEvmAddress?.toLowerCase() ?? ""}|${wagmiAddress?.toLowerCase() ?? ""}|${solanaAccountAddress?.trim() ?? ""}`;
  const [showDepositModal, setShowDepositModal] = useState(false);
  const [, setPinState] = useState("");
  const [profileName, setProfileName] = useState<string | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [authLoading, setAuthLoading] = useState(true);
  const [view, setView] = useState<View>("dashboard");
  const [walletOnboarding, setWalletOnboarding] = useState(false);
  const previousView = useRef(view);
  const [navigationReady, setNavigationReady] = useState(false);
  const [depositStorageReady, setDepositStorageReady] = useState(false);
  const [avatar, setAvatar] = useState<string | null>(null);
  const [activations, setActivations] = useState<Activation[]>([]);
  const [, setReferralCommissions] = useState(0);
  const [isFreeActivationPending, setIsFreeActivationPending] = useState(false);
  const freeActivationPendingRef = useRef(false);
  const sessionUserIdRef = useRef<string | null | undefined>(undefined);
  const [balance, setBalance] = useState<number | null>(null);
  const [balanceLoadedAt, setBalanceLoadedAt] = useState<number | null>(null);
  const [marketCacheReady, setMarketCacheReady] = useState(false);
  const [profileRefreshRevision, setProfileRefreshRevision] = useState(0);
  const [profileIdentity, setProfileIdentity] = useState<{
    userId: string;
    email: string | null;
    walletIdentity: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [profilePhone, setProfilePhone] = useState<string | null>(null);
  const [profileAccountNumber, setProfileAccountNumber] = useState<string | null>(null);
  const profileLoadRequestRef = useRef(0);
  const walletIdentityRef = useRef(walletIdentity);
  const previousWalletIdentityRef = useRef<string | null>(null);
  const profileMatchesActiveIdentity = Boolean(
    user &&
    profileIdentity?.userId === user.id &&
    profileIdentity.email === (user.email ?? null) &&
    profileIdentity.walletIdentity === walletIdentity,
  );
  const activeProfileName = profileMatchesActiveIdentity ? profileName : null;
  const activeAvatar = profileMatchesActiveIdentity ? avatar : null;
  const activeProfileWalletAddress = profileMatchesActiveIdentity ? activeWalletAddress : null;
  const activeProfileSolanaAddress = profileMatchesActiveIdentity ? solanaAddress : null;
  const activeProfilePhone = profileMatchesActiveIdentity ? profilePhone : null;
  const activeProfileAccountNumber = profileMatchesActiveIdentity ? profileAccountNumber : null;
  useEffect(() => {
    walletIdentityRef.current = walletIdentity;
  }, [walletIdentity]);
  const refreshProfile = useCallback(async (session: Session) => {
    const requestId = ++profileLoadRequestRef.current;
    const sessionUser = session.user;
    const requestedWalletIdentity = walletIdentityRef.current;
    setWalletProfileLoading(true);
    try {
      const { data, error: profileError } = await supabase
        .from("profiles")
        .select("wallet_address, solana_address, full_name, avatar_url, email, phone_e164, rtr_account_number")
        .eq("id", sessionUser.id)
        .maybeSingle();
      if (profileError) throw profileError;

      const { data: currentSessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      if (
        requestId !== profileLoadRequestRef.current ||
        sessionUserIdRef.current !== sessionUser.id ||
        currentSessionData.session?.user.id !== sessionUser.id ||
        currentSessionData.session.user.email !== sessionUser.email ||
        walletIdentityRef.current !== requestedWalletIdentity
      ) return;

      const walletAddress = data?.wallet_address;
      setProfileName(typeof data?.full_name === "string" ? data.full_name.trim() || null : null);
      setAvatar(typeof data?.avatar_url === "string" ? data.avatar_url.trim() || null : null);
      setActiveWalletAddress(
        typeof walletAddress === "string" && isAddress(walletAddress)
          ? getAddress(walletAddress)
          : null,
      );
      setSolanaAddress(
        typeof data?.solana_address === "string" && data.solana_address.trim()
          ? data.solana_address.trim()
          : null,
      );
      setProfilePhone(typeof data?.phone_e164 === "string" ? data.phone_e164 : null);
      setProfileAccountNumber(typeof data?.rtr_account_number === "string" ? data.rtr_account_number : null);
      setProfileIdentity({
        userId: sessionUser.id,
        email: sessionUser.email ?? null,
        walletIdentity: requestedWalletIdentity,
      });
    } catch (profileError: unknown) {
      if (requestId !== profileLoadRequestRef.current || sessionUserIdRef.current !== sessionUser.id) return;
      console.error("Failed to load the active user's Supabase profile:", profileError);
      setProfileIdentity(null);
      setProfileName(null);
      setAvatar(null);
      setActiveWalletAddress(null);
      setSolanaAddress(null);
      setProfilePhone(null);
      setProfileAccountNumber(null);
      setError("Unable to load your profile. Please refresh and try again.");
    } finally {
      if (requestId === profileLoadRequestRef.current) setWalletProfileLoading(false);
    }
  }, []);

  // Adopt a session created by email verification without waiting for the
  // auth-state event round-trip, so onboarding can advance immediately.
  const adoptVerifiedSession = useCallback((session: Session) => {
    sessionUserIdRef.current = session.user.id;
    profileLoadRequestRef.current += 1;
    setProfileIdentity(null);
    setProfileName(null);
    setAvatar(null);
    setActiveWalletAddress(null);
    setSolanaAddress(null);
    setProfilePhone(null);
    setProfileAccountNumber(null);
    setWalletProfileLoading(true);
    setProfileRefreshRevision((revision) => revision + 1);
    setUser(session.user);
    setAuthLoading(false);
    setProfileLoading(true);
    setActivations([]);
    void refreshProfile(session);
  }, [refreshProfile]);

  const completeWalletOnboarding = useCallback(() => {
    setWalletOnboarding(false);
    window.sessionStorage.removeItem("rtr-wallet-onboarding");
    window.sessionStorage.removeItem("rtr_pending_onboarding");
    window.sessionStorage.removeItem("rtr_onboarding_step");
  }, []);

  useEffect(() => {
    const previousIdentity = previousWalletIdentityRef.current;
    previousWalletIdentityRef.current = walletIdentity;
    if (!user || previousIdentity === null || previousIdentity === walletIdentity) return;

    setProfileIdentity(null);
    setProfileName(null);
    setAvatar(null);
    setActiveWalletAddress(null);
    setSolanaAddress(null);
    setProfilePhone(null);
    setProfileAccountNumber(null);
    setProfileRefreshRevision((revision) => revision + 1);
    profileLoadRequestRef.current += 1;
    setWalletProfileLoading(true);

    let active = true;
    void supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (sessionError) throw sessionError;
      if (!active || data.session?.user.id !== user.id) return;
      return refreshProfile(data.session);
    }).catch((profileError: unknown) => {
      if (!active) return;
      console.error("Unable to refresh the profile after a wallet change:", profileError);
      setWalletProfileLoading(false);
      setError("Unable to refresh your profile for the active wallet.");
    });
    return () => { active = false; };
  }, [refreshProfile, user, walletIdentity]);
  const marketQuery = useQuery({
    queryKey: ["market-assets"],
    queryFn: fetchMarketRows,
    enabled: marketCacheReady,
    staleTime: 30000,
    refetchInterval: 30000,
    retry: 1,
  });
  const market = marketQuery.data ?? [];
  const [isBalanceHidden, setIsBalanceHidden] = useState(false);
  const [visibilityReady, setVisibilityReady] = useState(false);
  const [splashVisible, setSplashVisible] = useState(true);
  const [splashExiting, setSplashExiting] = useState(false);

  useEffect(() => {
    const cachedMarket = readMarketCache();
    if (cachedMarket.length) queryClient.setQueryData(["market-assets"], cachedMarket);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMarketCacheReady(true);
    window.localStorage.removeItem("rtr-market-assets-v1");
    // Never serve stale onboarding/auth pages: drop every old service worker
    // and CacheStorage entry so Chrome always runs the latest deployment.
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.getRegistrations()
        .then((registrations) => registrations.forEach((registration) => void registration.unregister()))
        .catch(() => undefined);
    }
    if ("caches" in window) {
      caches.keys()
        .then((keys) => keys.forEach((key) => void caches.delete(key)))
        .catch(() => undefined);
    }
  }, [queryClient]);

  useEffect(() => {
    const onboardingPending =
      window.sessionStorage.getItem("rtr-wallet-onboarding") === "true" ||
      window.sessionStorage.getItem("rtr_onboarding_step") === "wallet_setup";
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (onboardingPending) setWalletOnboarding(true);
    const handleOnboarding = () => setWalletOnboarding(true);
    window.addEventListener("rtr-wallet-onboarding", handleOnboarding);
    return () => window.removeEventListener("rtr-wallet-onboarding", handleOnboarding);
  }, []);

  // Authenticated users should never sit on the login route — send them to
  // the dashboard (wallet_setup users are routed to /activate-wallet by the
  // onboarding flags above).
  useEffect(() => {
    if (!user || pathname !== "/login") return;
    const onboardingPending =
      window.sessionStorage.getItem("rtr-wallet-onboarding") === "true" ||
      window.sessionStorage.getItem("rtr_onboarding_step") === "wallet_setup";
    if (!onboardingPending) router.replace("/");
  }, [user, pathname, router]);

  // A verified session that is still in the wallet_setup step must always
  // render the Reown activation screen — never the dashboard or login.
  useEffect(() => {
    if (!user) return;
    if (
      window.sessionStorage.getItem("rtr-wallet-onboarding") === "true" ||
      window.sessionStorage.getItem("rtr_onboarding_step") === "wallet_setup"
    ) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setWalletOnboarding(true);
    }
  }, [user]);

  useEffect(() => {
    if (authLoading) return;
    const splashTimer = window.setTimeout(() => {
      setSplashExiting(true);
      window.setTimeout(() => setSplashVisible(false), 420);
    }, 0);
    return () => window.clearTimeout(splashTimer);
  }, [authLoading]);

  useEffect(() => {
    const mountTimer = window.setTimeout(() => {
      const restoreDeposit = window.localStorage.getItem("rtr-deposit-modal-open") === "true";
      if (restoreDeposit) {
        previousView.current = "portfolio";
        setView("portfolio");
        setShowDepositModal(true);
      } else {
        const savedView = window.localStorage.getItem("active_tab");
        if (savedView === "dashboard" || savedView === "upgrades" || savedView === "market" || savedView === "trading" || savedView === "game" || savedView === "portfolio") {
          setView(savedView);
        }
      }
      setNavigationReady(true);
      setDepositStorageReady(true);
    }, 0);
    return () => window.clearTimeout(mountTimer);
  }, []);

  useEffect(() => {
    if (navigationReady) window.localStorage.setItem("active_tab", view);
  }, [navigationReady, view]);

  useEffect(() => {
    if (previousView.current === view) return;
    previousView.current = view;
    // Close the overlay whenever the active app tab changes.
    setShowDepositModal(false);
  }, [view]);

  useEffect(() => {
    if (!depositStorageReady) return;
    if (showDepositModal) {
      window.localStorage.setItem("rtr-deposit-modal-open", "true");
    } else {
      window.localStorage.removeItem("rtr-deposit-modal-open");
      window.localStorage.removeItem("rtr-deposit-modal-step");
    }
  }, [depositStorageReady, showDepositModal]);

  useEffect(() => {
    window.setTimeout(() => {
      const storedVisibility = window.localStorage.getItem("rtr-balance-visible");
      if (storedVisibility !== null) setIsBalanceHidden(storedVisibility === "false");
      setVisibilityReady(true);
    }, 0);
  }, []);

  useEffect(() => {
    if (visibilityReady) window.localStorage.setItem("rtr-balance-visible", String(!isBalanceHidden));
  }, [isBalanceHidden, visibilityReady]);

  useEffect(() => {
    let cancelled = false;
    let receivedAuthEvent = false;
    let sessionValidationGeneration = 0;
    // Ignore duplicate initial session delivery, but refresh profile data for
    // explicit sign-in and user-update events even when the user ID is unchanged.
    const applySession = async (session: Session | null, forceProfileRefresh = false) => {
      const requestGeneration = ++sessionValidationGeneration;
      if (session) {
        // The rtr_session cookie can lag a few hundred ms behind SIGNED_IN
        // (it is synced by a parallel request), so retry the validation once
        // before treating the session as unauthenticated.
        let sessionCheck = await fetch("/api/auth/session", {
          cache: "no-store",
          credentials: "same-origin",
        });
        if (!sessionCheck.ok && cancelled === false) {
          await new Promise((resolve) => window.setTimeout(resolve, 600));
          if (cancelled || requestGeneration !== sessionValidationGeneration) return;
          sessionCheck = await fetch("/api/auth/session", {
            cache: "no-store",
            credentials: "same-origin",
          });
        }
        try {
          const response = sessionCheck;
          const payload = await response.json().catch(() => ({})) as { user?: { id?: string } };
          if (cancelled || requestGeneration !== sessionValidationGeneration) return;
          if (!response.ok || payload.user?.id !== session.user.id) {
            console.error("Browser session does not match the active server account.");
            await applySession(null, true);
            window.setTimeout(() => {
              void supabase.auth.getSession().then(({ data }) => {
                if (data.session?.user.id === session.user.id) {
                  return supabase.auth.signOut({ scope: "local" });
                }
                return undefined;
              }).catch((signOutError: unknown) => {
                console.error("Unable to clear the mismatched browser session:", signOutError);
              });
            }, 0);
            return;
          }
        } catch (sessionValidationError) {
          if (cancelled || requestGeneration !== sessionValidationGeneration) return;
          console.error("Unable to validate the active server account:", sessionValidationError);
          await applySession(null, true);
          return;
        }
      }
      if (cancelled || requestGeneration !== sessionValidationGeneration) return;

      const sessionUser = session?.user ?? null;
      const nextUserId = sessionUser?.id ?? null;
      const previousUserId = sessionUserIdRef.current ?? null;
      const accountChanged = sessionUserIdRef.current !== nextUserId;
      if (!accountChanged && !forceProfileRefresh) return;
      sessionUserIdRef.current = nextUserId;
      profileLoadRequestRef.current += 1;
      setProfileIdentity(null);
      setProfileName(null);
      setAvatar(null);
      setActiveWalletAddress(null);
      setSolanaAddress(null);
      setProfilePhone(null);
      setProfileAccountNumber(null);
      setWalletProfileLoading(Boolean(sessionUser));
      setProfileRefreshRevision((revision) => revision + 1);
      try {
        window.localStorage.removeItem("saved_wallet_address");
        if (previousUserId && previousUserId !== nextUserId) {
          window.localStorage.removeItem(`rtr-webauthn-credential:${previousUserId}`);
        }
      } catch (storageError) {
        console.warn("Unable to clear the previous account's local profile cache:", storageError);
      }
      if (accountChanged) {
        setUser(sessionUser);
        setBalance(null);
        setBalanceLoadedAt(null);
        setProfileLoading(Boolean(sessionUser));
        setActivations([]);
        setReferralCommissions(0);
      } else if (sessionUser) {
        setUser((currentUser) =>
          currentUser?.email === sessionUser.email ? currentUser : sessionUser,
        );
      }
      if (session) {
        void refreshProfile(session);
      } else {
        setWalletProfileLoading(false);
      }
      setAuthLoading(false);
    };

    void supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (sessionError) throw sessionError;
      if (cancelled || receivedAuthEvent) return;
      void applySession(data.session ?? null);
    }).catch((sessionError: unknown) => {
      if (cancelled) return;
      console.error("Failed to restore Supabase session:", sessionError);
      setAuthLoading(false);
      setError("Unable to restore your session. Please refresh and try again.");
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (cancelled) return;
      receivedAuthEvent = true;
      void applySession(session, event === "SIGNED_IN" || event === "USER_UPDATED");
    });
    // Failsafe: never hold the splash screen hostage if session restore stalls.
    const authTimer = window.setTimeout(() => {
      if (!cancelled) setAuthLoading(false);
    }, 10000);
    return () => {
      cancelled = true;
      window.clearTimeout(authTimer);
      subscription.unsubscribe();
    };
  }, [refreshProfile]);

  useEffect(() => {
    if (!user || !solanaAccountAddress) return;
    let active = true;
    const userId = user.id;
    async function synchronizeWalletProfile() {
      const { data, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      if (data.session?.user.id !== userId) return;
      await resolveProfileSolanaAddress(solanaAccountAddress);
      if (!active) return;
      const { data: currentSession, error: currentSessionError } = await supabase.auth.getSession();
      if (currentSessionError) throw currentSessionError;
      if (currentSession.session?.user.id === userId) {
        await refreshProfile(currentSession.session);
      }
    }
    void synchronizeWalletProfile().catch((walletError: unknown) => {
      if (!active) return;
      console.error("Unable to synchronize the active Solana wallet profile:", walletError);
      setError("Unable to synchronize the active Solana wallet.");
    });
    return () => { active = false; };
  }, [refreshProfile, solanaAccountAddress, user]);

  useEffect(() => {
    if (!user) return;
    const userId = user.id;
    let cancelled = false;

    async function loadActiveNodes() {
      const { data, error: activationsError } = await supabase
        .schema("public")
        .from("booster_activations")
        .select("id, user_id, tier, activated_at, expires_at, status")
        .eq("user_id", userId)
        .eq("status", "active")
        .gt("expires_at", new Date().toISOString())
        .order("activated_at", { ascending: false });

      if (cancelled) return;
      if (activationsError) {
        console.error("Failed to load public.booster_activations:", activationsError);
        setError("Unable to load your active mining nodes.");
        return;
      }
      setActivations(data ?? []);
    }

    void loadActiveNodes().catch((loadError: unknown) => {
      if (cancelled) return;
      console.error("Failed to load active mining nodes:", loadError);
      setError("Unable to load your active mining nodes.");
    });

    return () => {
      cancelled = true;
    };
  }, [user]);

  // Global accrual speed aggregator - sum all active node rates
  const globalSpeedPerSecond = useMemo(() => {
    // eslint-disable-next-line react-hooks/purity
    const nowUTC = Date.now();
    return calculateGlobalEarningSpeedPerSecond(activations, nowUTC);
  }, [activations]);

  const balanceRef = useRef(balance);
  const balanceLoadedAtRef = useRef(balanceLoadedAt);
  const activationsRef = useRef(activations);

  useEffect(() => {
    balanceRef.current = balance;
    balanceLoadedAtRef.current = balanceLoadedAt;
    activationsRef.current = activations;
  });

  // Frontend ticker: accrues visually each second via functional state updates
  // and re-anchors to the server RPC balance engine every 60 ticks. While the
  // server balance is still null the counter stays frozen - it never accrues
  // from zero - but the resync keeps retrying until the true value arrives.
  useEffect(() => {
    if (!user || profileLoading) return;
    const userId = user.id;
    let ticks = 0;
    const intervalId = window.setInterval(() => {
      if (balanceRef.current !== null) {
        setBalance((prev) => (prev ?? 0) + globalSpeedPerSecond);
      }
      ticks += 1;
      if (ticks % 60 !== 0) return;
      void calculateTotalEarnings(
        balanceRef.current ?? 0,
        balanceLoadedAtRef.current ?? Date.now(),
        activationsRef.current,
        Date.now(),
        userId,
      ).then((syncedBalance) => {
        if (balanceRef.current === null && syncedBalance === 0) return;
        setBalance(syncedBalance);
        setBalanceLoadedAt(Date.now());
      });
    }, 1000);
    return () => window.clearInterval(intervalId);
  }, [user, profileLoading, globalSpeedPerSecond]);

  useEffect(() => {
    if (!user) return;
    const userId = user.id;
    let cancelled = false;
    async function loadProfile() {
      try {
        // Fire the avatar lookup and the server balance RPC in parallel so the
        // balance never waits on the profile query.
        const avatarRequest = supabase
          .from("profiles")
          .select("avatar_url")
          .eq("id", userId)
          .maybeSingle();

        // Call server-side RPC balance calculation engine immediately on mount
        const { data: serverBalance, error: rpcError } = await supabase
          .rpc('get_accurate_user_balance', { target_user_id: userId });

        if (cancelled) return;

        if (rpcError) {
          console.error("RPC Error:", rpcError);
          // Never write a fake zero - leave balance null so the UI shows a
          // placeholder and the ticker resync keeps retrying the RPC.
          const { data: profileData } = await avatarRequest;
          if (!cancelled) {
            setAvatar(profileData?.avatar_url?.trim() || null);
            setError("Unable to load your mining balance. Retrying automatically.");
          }
          return;
        }

        // Set serverBalance value directly into application state the moment it resolves
        setBalance(Number(serverBalance) || 0);
        setBalanceLoadedAt(Date.now()); // Record loading timestamp in milliseconds

        const { data: profileData } = await avatarRequest;
        if (!cancelled) {
          setAvatar(profileData?.avatar_url?.trim() || null);
        }

      } catch (loaderError) {
        console.error("Failed to load saved mining balance:", loaderError);
        if (!cancelled) {
          setError("Unable to load your mining balance. Retrying automatically.");
        }
      } finally {
        if (!cancelled) setProfileLoading(false);
      }
    }
    void loadProfile();
    return () => { cancelled = true; };
  }, [user]);

  async function activateTier(tier: string, paymentPin: string) {
    setError(null);
    let response: Response;
    let body: { activation?: Activation; error?: string };
    try {
      response = await fetch("/api/mining/activate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tier, paymentPin }),
      });
      body = await response.json() as { activation?: Activation; error?: string };
    } catch (activationError: unknown) {
      console.error("Failed to send the tier activation request:", activationError);
      setError("Unable to activate this node. Please try again.");
      return false;
    }
    if (!response.ok || !body.activation) {
      const message = body.error ?? "Unable to activate this tier.";
      console.error("Tier activation API returned an error:", { status: response.status, message });
      setError(message);
      return false;
    }
    const activated = body.activation;
    setActivations((current) =>
      [activated, ...current]
        .sort((left, right) => Date.parse(right.activated_at) - Date.parse(left.activated_at)),
    );
    return true;
  }

  async function purchase(tier: (typeof tiers)[number], paymentPin: string) {
    const isFreeTier = tier[0] === FREE_TIER;
    if (isFreeTier) {
      if (freeActivationPendingRef.current) return;
      const activeFreeNode = activations.some(
        (activation) => activation.tier === FREE_TIER && Date.parse(activation.expires_at) > Date.now(),
      );
      if (activeFreeNode) {
        setError("Your Free Node Booster is already active.");
        return;
      }
      freeActivationPendingRef.current = true;
      setIsFreeActivationPending(true);
    }

    try {
      if (await activateTier(tier[0], paymentPin)) {
        setView("dashboard");
      }
    } catch (purchaseError: unknown) {
      console.error("Failed to complete the tier purchase:", purchaseError);
      setError("Unable to complete this purchase. Please try again.");
    } finally {
      if (isFreeTier) {
        freeActivationPendingRef.current = false;
        setIsFreeActivationPending(false);
      }
    }
  }

  const openDepositModal = () => {
    window.localStorage.setItem("rtr-deposit-modal-step", "menu");
    setShowDepositModal(true);
  };

  const changeTab = (nextView: View) => {
    setShowDepositModal(false);
    window.localStorage.removeItem("rtr-deposit-modal-open");
    window.localStorage.removeItem("rtr-deposit-modal-step");
    setView(nextView);
  };

  const closeDepositModal = () => {
    window.localStorage.removeItem("rtr-deposit-modal-open");
    window.localStorage.removeItem("rtr-deposit-modal-step");
    setShowDepositModal(false);
  };

  async function signOut() {
    const activeEmail = user?.email?.trim().toLowerCase() ?? "";
    const previousHint = readLastLoginHint();
    const identifierPhone = phoneHintFromProfile(
      { phone_e164: activeProfilePhone, rtr_account_number: activeProfileAccountNumber },
      previousHint?.email === activeEmail ? previousHint.phone : "",
      previousHint?.email === activeEmail ? previousHint.countryCode : "+234",
    );
    if (activeEmail || identifierPhone.phone) {
      saveLastLoginHint({
        lastMethod: previousHint?.email === activeEmail
          ? previousHint.lastMethod
          : activeEmail ? "email" : "phone",
        email: activeEmail,
        ...identifierPhone,
      });
    }
    setPinState("");
    window.dispatchEvent(new Event("rtr-auth-reset"));
    sessionUserIdRef.current = null;
    profileLoadRequestRef.current += 1;
    setUser(null);
    setProfileIdentity(null);
    setProfileName(null);
    setAvatar(null);
    setActiveWalletAddress(null);
    setSolanaAddress(null);
    setProfilePhone(null);
    setProfileAccountNumber(null);
    setWalletProfileLoading(false);
    setProfileRefreshRevision((revision) => revision + 1);
    setActivations([]);
    setReferralCommissions(0);
    setBalance(0);
    setBalanceLoadedAt(Date.now());
    queryClient.clear();
    try {
      const response = await fetch("/api/auth/logout", { method: "POST", cache: "no-store" });
      if (!response.ok) {
        throw new Error(`The server logout endpoint returned HTTP ${response.status}.`);
      }
    } catch (logoutError) {
      console.error("Server-side logout request failed:", logoutError);
    }

    try {
      const { error: signOutError } = await supabase.auth.signOut({ scope: "local" });
      if (signOutError) throw signOutError;
    } catch (signOutError) {
      console.error("Supabase client logout failed:", signOutError);
    }

    try {
      await disconnectWalletSessions();
    } catch (walletError) {
      console.error("Reown wallet logout failed:", walletError);
    }

    try {
      await disconnectWagmi();
    } catch (walletError) {
      console.error("Wagmi wallet logout failed:", walletError);
    } finally {
      queryClient.clear();
      const storageFailures = clearUserBrowserSession({ clearAll: true });
      if (storageFailures.length) {
        console.error("Some browser session keys could not be removed:", storageFailures);
      }
      window.location.replace("/login");
    }
  }

  if (splashVisible) return <SplashGate exiting={splashExiting} />;
  if (!user) return <AuthOverlay onSessionVerified={adoptVerifiedSession} />;
  // Authenticated ≠ onboarded: read the onboarding flags synchronously during
  // render so SIGNED_IN can never flash the dashboard before the effect that
  // sets walletOnboarding state runs.
  const onboardingPending = walletOnboarding || (typeof window !== "undefined" && (
    window.sessionStorage.getItem("rtr-wallet-onboarding") === "true" ||
    window.sessionStorage.getItem("rtr_onboarding_step") === "wallet_setup"
  ));
  if (onboardingPending) {
    return (
      <WalletOnboarding
        email={user.email ?? ""}
        onComplete={completeWalletOnboarding}
        onSkip={completeWalletOnboarding}
      />
    );
  }
  if (pathname === "/settings") return (
    <AccountSettingsScreen
      key={`${user.id}:${profileRefreshRevision}:${walletIdentity}`}
      userId={user.id}
      onBack={() => router.push("/")}
      onSignOut={signOut}
      onAvatarChanged={setAvatar}
    />
  );

  const avatarInitials = activeProfileName
    ?.trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => Array.from(part)[0]?.toLocaleUpperCase())
    .join("") || user.email?.trim().charAt(0).toLocaleUpperCase() || "R";

  return (
    <main key={`${user.id}:${walletIdentity}`} className="app-shell" data-build={BUILD_TIMESTAMP}>
      <header className="topbar dashboard-topbar">
        <button
          className="avatar-button dashboard-profile-button"
          type="button"
          aria-label={t("Open account settings")}
          onClick={() => router.push("/settings")}
        >
          {activeAvatar
            ? <img src={activeAvatar} alt="" />
            : <span data-no-translate>{avatarInitials}</span>}
        </button>
        <div className="brand-lockup">
          <img className="shield-mark" src="/logo.png" alt="RTR NETWORK LOGO" />
          <div><strong>RTR NETWORK</strong><span>SECURE NODE PLATFORM</span></div>
        </div>
        <button className="icon-button dashboard-notifications" aria-label={t("Notifications")}><Bell size={18} /></button>
      </header>

      {view === "dashboard" && (
        <section className="identity-row">
          <div className="greeting" aria-live="polite">
            {profileLoading ? <span className="greeting-skeleton" aria-label={t("Loading profile name")} /> : activeProfileName ? <h1>{t("Hello")}, <span data-no-translate>{activeProfileName}</span></h1> : <h1>{t("Hello")}</h1>}
          </div>
          <div className="status-pill">{activeProfileName && <strong data-no-translate>{activeProfileName}</strong>}<span /> {t("Node online")}</div>
        </section>
      )}

      <section className={`content-scroll${view === "upgrades" ? " upgrades-content-scroll" : ""}`}>
        {error && <div className="error-banner" role="alert">{error}</div>}
        {view === "dashboard" && <Dashboard balance={balance} balanceLoadedAt={balanceLoadedAt} balanceLoading={profileLoading} isBalanceHidden={isBalanceHidden} onToggleBalance={() => setIsBalanceHidden((hidden) => !hidden)} activations={activations} userId={user.id} onReferralCommissions={setReferralCommissions} onBalanceUpdated={(updatedBalance) => { setBalance(updatedBalance); setBalanceLoadedAt(Date.now()); }} onViewUpgradePlans={() => changeTab("upgrades")} />}
        {view === "upgrades" && <Upgrades onPurchase={purchase} requirePaymentPin={requirePaymentPin} activations={activations} isFreeActivationPending={isFreeActivationPending} />}
        {view === "market" && <MarketView market={market} />}
        {view === "trading" && <TradingDesk />}
        {view === "game" && <PlaceholderView icon={<Gamepad2 />} title={t("Node quests")} text="Complete community missions to unlock bonus points." />}
        {view === "portfolio" && <PortfolioView market={market} activeWalletAddress={activeProfileWalletAddress} solanaAddress={activeProfileSolanaAddress} walletProfileLoading={walletProfileLoading} onOpenDeposit={openDepositModal} />}
      </section>

      {showDepositModal && (
        <CustomDepositModal
          userWalletAddress={activeProfileWalletAddress ?? ""}
          solanaAddress={activeProfileSolanaAddress}
          userProfileId={user.id}
          onClose={closeDepositModal}
        />
      )}

      <nav className="bottom-nav" aria-label="Primary navigation">
        <NavItem icon={<LayoutDashboard />} label={t("Dashboard")} active={view === "dashboard"} onClick={() => changeTab("dashboard")} />
        <NavItem icon={<Crown />} label={t("Upgrades")} active={view === "upgrades"} onClick={() => changeTab("upgrades")} />
        <NavItem icon={<TrendingUp />} label={t("Market")} active={view === "market"} onClick={() => changeTab("market")} />
        <NavItem icon={<Activity />} label={t("Trading")} active={view === "trading"} onClick={() => changeTab("trading")} />
        <NavItem icon={<Gamepad2 />} label={t("Game")} active={view === "game"} onClick={() => changeTab("game")} />
        <NavItem icon={<WalletIcon />} label={t("Portfolio")} active={view === "portfolio"} onClick={() => changeTab("portfolio")} />
      </nav>

    </main>
  );
}

function Dashboard({ balance, balanceLoadedAt, balanceLoading, isBalanceHidden, onToggleBalance, activations, userId, onReferralCommissions, onBalanceUpdated, onViewUpgradePlans }: { balance: number | null; balanceLoadedAt: number | null; balanceLoading: boolean; isBalanceHidden: boolean; onToggleBalance: () => void; activations: Activation[]; userId: string; onReferralCommissions: (total: number) => void; onBalanceUpdated: (balance: number) => void; onViewUpgradePlans: () => void }) {
  const { t } = useTranslation();
  const [now, setNow] = useState(() => Date.now());
  const [showSendModal, setShowSendModal] = useState(false);

  // Frontend UI ticker only - visual animation, no database saves
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const nowUTC = Math.floor(now / 1000) * 1000;

  const activeActivations = useMemo(
    () => activations
      .filter((activation) => Date.parse(activation.expires_at) > nowUTC)
      .sort((left, right) => Date.parse(right.activated_at) - Date.parse(left.activated_at)),
    [activations, nowUTC],
  );
  const currentActivation = activeActivations[0];
  const remaining = currentActivation
    ? Math.max(0, Math.floor((Date.parse(currentActivation.expires_at) - nowUTC) / 1000))
    : 0;
  const cycleSeconds = currentActivation
    ? cycleSecondsForTier(currentActivation.tier) ?? FREE_CYCLE_SECONDS
    : FREE_CYCLE_SECONDS;
  const progress = Math.min(100, (remaining / cycleSeconds) * 100);
  
  // Display the ticking balance - frontend UI ticker only. A null balance means
  // the server RPC has not resolved yet, so show a placeholder - never 0.0000.
  const displayBalance = balanceLoading
    ? "Loading..."
    : isBalanceHidden
      ? "••••••"
      : balance === null
        ? "—"
        : balance.toFixed(4);
  const displayFiatBalance = balanceLoading
    ? "Loading..."
    : isBalanceHidden
      ? "••••••"
      : balance === null
        ? "—"
        : `$${(balance * 0.075).toFixed(2)}`;

  return <div className="dashboard-view">
    <div className="balance-card">
      <div className="balance-card-content">
        <div className="balance-label"><span className="eyebrow">{t("TOTAL ACCRUED")}</span><button className="balance-toggle" type="button" onClick={onToggleBalance} aria-label={isBalanceHidden ? t("Show balance") : t("Hide balance")}>{isBalanceHidden ? <EyeOff size={16} /> : <Eye size={16} />}</button></div>
        <strong>{displayBalance} <small>RTR</small></strong>
        <span className="balance-fiat">{displayFiatBalance}</span>
      </div>
      <div className="balance-card-actions">
        <div className="balance-icon"><Zap size={21} /></div>
        <button className="balance-send-button" type="button" onClick={() => setShowSendModal(true)}><ArrowUpRight size={15} /> {t("Send")}</button>
      </div>
    </div>
    <div className="section-heading"><div><span className="eyebrow">{t("ACTIVE NODE")}</span><h2>{currentActivation?.tier ?? t("No Active Node")}</h2></div>{currentActivation && <span className="live-dot">{t("LIVE")}</span>}</div>
    <div className="ring-wrap"><div className="progress-ring" style={{ "--progress": `${progress * 3.6}deg` } as React.CSSProperties}><div className="ring-inner"><Sparkles size={17} /><strong>{formatTime(remaining)}</strong><span>{currentActivation ? t("Accumulating") : t("Ready to collect")}</span></div></div></div>
    <section className="active-nodes-panel" aria-label={t("Active mining nodes")}>
      <h3>{t("Active Nodes")}</h3>
      {activeActivations.length > 0 ? (
        <div className="active-node-list">
          {activeActivations.map((activation) => {
            const earningPower = tiers.find(([tierName]) => tierName === activation.tier)?.[2];
            const nodeRemaining = Math.max(0, Math.floor((Date.parse(activation.expires_at) - now) / 1000));
            return (
              <div className="active-node-row" key={activation.id}>
                <span className="active-node-name"><span className="active-node-dot" />{activation.tier}</span>
                <span className="active-node-remaining">{formatRemainingTime(nodeRemaining, activation.tier)}</span>
                <span className="active-node-earning">{earningPower ? `+${earningPower} RTR/day` : "Rate unavailable"}</span>
              </div>
            );
          })}
        </div>
      ) : <p className="active-nodes-empty">{t("No active mining nodes.")}</p>}
      {!currentActivation && (
        <button type="button" className="tier-button dashboard-activate-button" onClick={onViewUpgradePlans}>
          {t("Activate Free Node")} <ArrowUpRight size={16} />
        </button>
      )}
    </section>
    <ReferralCircle userId={userId} onCommissionsChange={onReferralCommissions} />
    <div className="metric-grid"><div><span>{t("Network")}</span><strong>{t("Base Mainnet")}</strong></div></div>
    {showSendModal && <SendRtrModal balance={balance} senderId={userId} onBalanceUpdated={onBalanceUpdated} onClose={() => setShowSendModal(false)} onViewUpgradePlans={onViewUpgradePlans} />}
  </div>;
}

type ReferralReferee = { id: string; label: string; joinedAt: string | null; isPremium: boolean };
type ReferralProfileRow = { id: string; full_name: string | null; email: string | null; created_at: string | null };

function ReferralCircle({ userId, onCommissionsChange }: { userId: string; onCommissionsChange?: (total: number) => void }) {
  const { t } = useTranslation();
  const [refereeCount, setRefereeCount] = useState<number | null>(null);
  const [premiumCount, setPremiumCount] = useState(0);
  const [commissions, setCommissions] = useState(0);
  const [referralCode, setReferralCode] = useState<string | null>(null);
  const [referees, setReferees] = useState<ReferralReferee[]>([]);
  const [activePanel, setActivePanel] = useState<"referrals" | "premium" | "link" | null>(null);
  const [linkCode, setLinkCode] = useState("");
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkMessage, setLinkMessage] = useState<{ kind: "error" | "success"; text: string } | null>(null);
  const [showProtocol, setShowProtocol] = useState(false);
  const [isReferralDataHidden, setIsReferralDataHidden] = useState(() =>
    typeof window !== "undefined" && window.localStorage.getItem("rtr-referral-hidden") === "1",
  );
  const panelHistoryPushed = useRef(false);
  const protocolHistoryPushed = useRef(false);

  // Privacy toggle persists across sessions/renders via localStorage.
  useEffect(() => {
    window.localStorage.setItem("rtr-referral-hidden", isReferralDataHidden ? "1" : "0");
  }, [isReferralDataHidden]);

  useEffect(() => {
    let cancelled = false;
    async function loadReferralStats() {
      const nowIso = new Date().toISOString();
      const [ownProfile, refereesResult, rewardsResult] = await Promise.all([
        supabase.from("profiles").select("referral_code").eq("id", userId).maybeSingle(),
        supabase.from("profiles").select("id, full_name, email, created_at").eq("referred_by", userId),
        supabase.from("referral_rewards").select("amount").eq("referrer_id", userId),
      ]);
      if (cancelled) return;

      const refereeRows = (refereesResult.error ? [] : refereesResult.data ?? []) as ReferralProfileRow[];
      const rewardRows = (rewardsResult.error ? [] : rewardsResult.data ?? []) as { amount?: unknown }[];
      const totalCommissions = rewardRows.reduce((sum, row) => sum + (Number(row.amount) || 0), 0);

      const premiumIds = new Set<string>();
      if (refereeRows.length > 0) {
        const { data: paidRows } = await supabase
          .from("booster_activations")
          .select("user_id, tier")
          .in("user_id", refereeRows.map((row) => row.id))
          .eq("status", "active")
          .gt("expires_at", nowIso)
          .neq("tier", FREE_TIER);
        for (const row of (paidRows ?? []) as { user_id?: string | null }[]) {
          if (row.user_id) premiumIds.add(row.user_id);
        }
      }
      if (cancelled) return;

      setReferralCode(typeof ownProfile.data?.referral_code === "string" ? ownProfile.data.referral_code : null);
      setRefereeCount(refereeRows.length);
      setPremiumCount(premiumIds.size);
      setCommissions(totalCommissions);
      onCommissionsChange?.(totalCommissions);
      setReferees(refereeRows.map((row) => ({
        id: row.id,
        label: row.full_name?.trim() || row.email || "RTR member",
        joinedAt: row.created_at,
        isPremium: premiumIds.has(row.id),
      })));
    }
    void loadReferralStats().catch((error: unknown) => {
      console.error("Failed to load referral stats:", error);
      if (!cancelled) setRefereeCount(0);
    });
    return () => { cancelled = true; };
  }, [userId]);

  // Hardware back-button integration: each open panel registers a virtual
  // history step so Android/iOS/desktop back gestures dismiss the panel
  // natively instead of navigating away. Body scroll is locked while open.
  useEffect(() => {
    if (activePanel === null) {
      panelHistoryPushed.current = false;
      document.body.style.overflow = "";
      return;
    }
    if (!panelHistoryPushed.current) {
      window.history.pushState({ referralPanel: activePanel }, "");
      panelHistoryPushed.current = true;
    }
    document.body.style.overflow = "hidden";
    const onPopState = () => {
      panelHistoryPushed.current = false;
      setActivePanel(null);
      setLinkMessage(null);
    };
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("popstate", onPopState);
      document.body.style.overflow = "";
    };
  }, [activePanel]);

  // Protocol Specification overlay: same virtual-history-step pattern so the
  // hardware back button dismisses the document natively. Scroll never moves
  // because the dashboard stays mounted underneath.
  useEffect(() => {
    if (!showProtocol) {
      protocolHistoryPushed.current = false;
      return;
    }
    if (!protocolHistoryPushed.current) {
      window.history.pushState({ protocolOverlay: true }, "");
      protocolHistoryPushed.current = true;
    }
    document.body.style.overflow = "hidden";
    const onPopState = () => {
      protocolHistoryPushed.current = false;
      setShowProtocol(false);
    };
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("popstate", onPopState);
      document.body.style.overflow = "";
    };
  }, [showProtocol]);

  async function linkReferrer(event: React.FormEvent) {
    event.preventDefault();
    const codeValue = linkCode.trim().toUpperCase();
    if (!codeValue || linkBusy) return;
    setLinkBusy(true);
    setLinkMessage(null);
    try {
      const { data: resultMessage, error } = await supabase.rpc('link_referrer_via_code', { target_user_id: userId, input_code: codeValue });
      if (error) throw error;
      const messageText = typeof resultMessage === "string" ? resultMessage : JSON.stringify(resultMessage ?? "");
      if (messageText.includes("ERROR")) {
        setLinkMessage({ kind: "error", text: messageText });
        return;
      }
      setLinkMessage({ kind: "success", text: "Referral account linked successfully." });
      window.setTimeout(() => {
        closeReferralPanel();
      }, 1400);
    } catch (linkError: unknown) {
      console.error("Failed to link referrer:", linkError);
      setLinkMessage({ kind: "error", text: "Unable to link this referral code right now. Please try again." });
    } finally {
      setLinkBusy(false);
    }
  }

  function closeReferralPanel() {
    setActivePanel(null);
    setLinkMessage(null);
    // Consume the virtual history step pushed when the panel opened so the
    // browser back stack stays clean for subsequent hardware back presses.
    if (window.history.state?.referralPanel) {
      window.history.back();
    }
  }

  function closeProtocolOverlay() {
    setShowProtocol(false);
    // Consume the virtual history step pushed when the overlay opened.
    if (window.history.state?.protocolOverlay) {
      window.history.back();
    }
  }

  const panelReferees = activePanel === "premium" ? referees.filter((referee) => referee.isPremium) : referees;
  const panelTitle = activePanel === "premium" ? t("Premium Referrals") : t("Your Referrals");

  return (
    <section className="referral-circle-panel" aria-label={t("Referral tracking")}>
      <div className="section-heading">
        <div><span className="eyebrow">{t("REFERRAL NETWORK")}</span><h2>{t("Invite & Earn")}</h2></div>
        <button
          type="button"
          className="referral-privacy-toggle"
          onClick={() => setIsReferralDataHidden((hidden) => !hidden)}
          aria-label={isReferralDataHidden ? t("Show referral metrics") : t("Hide referral metrics")}
          aria-pressed={isReferralDataHidden}
        >
          {isReferralDataHidden ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>
      <div className="referral-circle-stage">
      <div className="referral-circle" role="group" aria-label={t("Referral statistics")}>
        <button type="button" className="referral-segment referral-segment-tl" onClick={() => setActivePanel("referrals")}>
          <UserRound size={15} />
          <strong>{isReferralDataHidden ? "••••" : (refereeCount ?? "—")}</strong>
          <span>{t("Referrals")}</span>
        </button>
        <button type="button" className="referral-segment referral-segment-tr" onClick={() => setActivePanel("premium")}>
          <Crown size={15} />
          <strong>{isReferralDataHidden ? "••••" : (refereeCount === null ? "—" : premiumCount)}</strong>
          <span>{t("Premium")}</span>
        </button>
        <div className="referral-segment referral-segment-mid">
          <WalletIcon size={15} />
          <strong>{isReferralDataHidden ? "••••" : (refereeCount === null ? "—" : `${commissions.toFixed(2)} RTR`)}</strong>
          <span>{t("Commissions")}</span>
        </div>
        <div className="referral-segment referral-segment-bottom">
          <Sparkles size={15} />
          <span className="referral-code-chip">{referralCode ?? "…"}</span>
          <span>{t("Invite & earn")}</span>
        </div>
      </div>
      <button type="button" className="referral-link-button" onClick={() => { setLinkMessage(null); setActivePanel("link"); }}>
        <KeyRound size={15} />
        <span>{t("Enter Invite Code")}</span>
      </button>
      </div>
      <button type="button" className="referral-promo-card" onClick={() => setShowProtocol(true)}>
        <span className="eyebrow">{t("BASE NETWORK ECOSYSTEM")}</span>
        <strong>{t("RTR Network Ecosystem Protocol & Node Incentives")}</strong>
        <span className="referral-promo-cta">{t("View protocol specification")} <ChevronRight size={14} /></span>
      </button>
      {activePanel !== null && (
        <div className="referral-panel" role="dialog" aria-modal="true" aria-label={activePanel === "link" ? t("Link referrer") : panelTitle}>
          <header className="referral-panel-header">
            <button className="settings-back referral-panel-back" type="button" onClick={closeReferralPanel} aria-label={t("Go back")} disabled={linkBusy}>
              <ChevronRight size={22} />
            </button>
            <h2>{activePanel === "link" ? t("Link Referrer") : panelTitle}</h2>
            <span className="referral-panel-spacer" />
          </header>
          <div className="referral-panel-body">
            {activePanel === "link" ? (
              <form className="referral-link-form" onSubmit={linkReferrer}>
                <input className="referral-link-input" type="text" value={linkCode} onChange={(event) => setLinkCode(event.target.value.toUpperCase())} maxLength={32} autoComplete="off" placeholder={t("Enter invite code (e.g. RTR-1A2B3C4D)")} required />
                <button className="referral-link-submit" type="submit" disabled={linkBusy || !linkCode.trim()}>
                  {linkBusy ? t("LINKING...") : t("LINK ACCOUNT")}
                </button>
              </form>
            ) : panelReferees.length === 0 ? (
              <p className="referral-panel-empty">{t("No referrals yet. Share your code")} {referralCode ? <strong>{referralCode}</strong> : ""} {t("to start earning.")}</p>
            ) : (
              <ul className="referral-list">
                {panelReferees.map((referee) => (
                  <li key={referee.id}>
                    <span data-no-translate>{referee.label}</span>
                    <em className={referee.isPremium ? "referral-premium" : ""}>{referee.isPremium ? t("Premium") : t("Member")}</em>
                  </li>
                ))}
              </ul>
            )}
            {activePanel === "link" && linkMessage && (
              <div className={`referral-link-message ${linkMessage.kind === "error" ? "referral-link-error" : "referral-link-success"}`} role="alert">
                {linkMessage.text}
              </div>
            )}
            {activePanel === "link" && (
              <p className="portfolio-modal-caption">Enter the invite code shared by the member who referred you.</p>
            )}
          </div>
        </div>
      )}
      {showProtocol && (
        <div className="referral-panel protocol-overlay" role="dialog" aria-modal="true" aria-label="Protocol Specification">
          <header className="referral-panel-header">
            <button className="settings-back referral-panel-back" type="button" onClick={closeProtocolOverlay} aria-label="Go back">
              <ChevronRight size={22} />
            </button>
            <h2>Protocol Specification</h2>
            <img className="benefits-logo" src="http://rtrnetwork.com/logo.png" alt="RTR Network" width={40} height="auto" />
          </header>
          <div className="referral-panel-body protocol-panel-body">
            <article className="benefits-document">
              <span className="eyebrow">RTR NETWORK ECOSYSTEM</span>
              <h1>THE RTR NETWORK PROTOCOL SPECIFICATION &amp; DECENTRALIZED NODE INCENTIVE FRAMEWORK</h1>
              <h2>SECURE HIGH-PERFORMANCE BLOCKCHAIN SCALING SECURED BY THE BASE LAYER-2 NETWORK</h2>

              <h3>1. Executive Summary &amp; Core Infrastructure Alignment</h3>
              <p>The RTR Network (Real-Time Rewards Network, accessible at rtrnetwork.com) represents a high-throughput, enterprise-grade cryptographic mining and computation network engineered specifically for decentralized data distribution. Built upon and explicitly secured by the Base Layer-2 network ecosystem, the RTR protocol leverages cutting-edge optimistic rollups to deliver low-latency transaction validation, institutional security parameters, and unparalleled throughput scaling.</p>
              <p>To expand global node density and achieve distributed network resilience, the protocol utilizes an automated, cryptographically secured Node Affiliate Incentive Engine. This mechanism rewards active ecosystem participants for anchoring new node allocations, thereby accelerating infrastructure scaling while maintaining compliance and computational integrity across the Base consensus layer.</p>

              <h3>2. The Mechanics of the Automated Smart-Contract Affiliate Engine</h3>
              <p>Unlike traditional speculative referral systems, the RTR Network employs an immutable, server-side ledger framework governed directly by Cloud-RPC execution layers. Every cryptographic linkage between an introducing node operator and a newly activated account profile is recorded permanently inside the public ledger, eliminating client-side vulnerability and protecting the liquidity layer from manipulation, Sybil attacks, or data drops.</p>
              <p>When an invited entity registers an account and deploys capital to provision active hardware infrastructure, the event is immediately processed by the network’s master calculation engine. The system evaluates the unique cryptographic signature of the activation row, matches it against the verified registration linkage, and automatically credits fixed token incentives directly into the introducing operator&rsquo;s wallet balance. This operation runs seamlessly on the server side, ensuring absolute transparency, regulatory audibility, and instant settlement.</p>

              <h3>3. Institutional Tiered Allocation Matrix</h3>
              <p>The RTR protocol features a strict 10-tier hardware deployment framework designed to scale network processing capabilities. Incentives are dynamically adjusted relative to the computational yield weight of the deployed node contract.</p>
              <p>Upon the successful integration and initialization of any active premium node tier within an operator&rsquo;s linked network, the core protocol automatically executes an instant fixed coin drop to the upstream referrer according to the master tier specification matrix:</p>
              <ul className="benefits-tier-list">
                <li>Starter Utility Boost Infrastructure Lease ──&gt; Allocation: 1.00 RTR</li>
                <li>Silver Protocol License Infrastructure Lease ──&gt; Allocation: 3.00 RTR</li>
                <li>Gold Protocol License Infrastructure Lease ──&gt; Allocation: 6.00 RTR</li>
                <li>Premium Platform Booster Infrastructure Lease ──&gt; Allocation: 12.00 RTR</li>
                <li>Advanced Network Tier Infrastructure Lease ──&gt; Allocation: 30.00 RTR</li>
                <li>Master Infrastructure Pass Lease ──&gt; Allocation: 45.00 RTR</li>
                <li>Regional Allocation Access Lease ──&gt; Allocation: 90.00 RTR</li>
                <li>Continental System License Lease ──&gt; Allocation: 210.00 RTR</li>
                <li>Global System Core Lease ──&gt; Allocation: 300.00 RTR</li>
                <li>Sovereign Genesis License Lease ──&gt; Allocation: 500.00 RTR</li>
              </ul>

              <h3>4. Continuous Multi-Lease Validation &amp; Perpetual Tracking</h3>
              <p>The RTR Network Incentive Engine tracks nodes at a granular, contractual level rather than a singular user level. Because multiple node booster packages can run simultaneously on an individual account profile to compound daily hashing performance, the network treats every singular activation as an independent infrastructure provisioning event.</p>
              <p>Consequently, whenever a linked user provisions a new premium node booster contract to scale up their computation arrays, the smart-contract affiliate logic re-triggers instantly. The exact fixed token bonus corresponding to that newly initialized tier is calculated and securely committed back to the referrer&rsquo;s master table profile balance. This structure provides a continuous, highly secure pipeline of passive cryptographic rewards directly correlated to real network expansion.</p>

              <h3>5. Technical Security, Compliance, and Sybil Defenses</h3>
              <p>Ecosystem integrity is maintained through multi-layered defensive engineering. To prevent automated manipulation and exploitative multi-account setups, the platform relies on strict Conversion Guardrails. While free accounts can fully provision trial configurations to observe system monitoring tools, all wallet conversion privileges, liquidity transformations, and token withdrawals are strictly locked behind an account activation verification step requiring the activation of a premium node license.</p>
              <p>Furthermore, because all data settlement actions are decoupled from frontend JavaScript environments and bound directly to Supabase RPC security modules protected by Row Level Security (RLS) under a SECURITY DEFINER authority status, the protocol completely shields wallet states from malicious injections, unauthorized state writes, and transaction spoofing. The result is a regulatory-compliant, high-performance, and perfectly predictable financial ecosystem tailored for permanent decentralized operations.</p>
            </article>
          </div>
        </div>
      )}
    </section>
  );
}
function PortfolioView({ market, activeWalletAddress, solanaAddress, walletProfileLoading, onOpenDeposit }: { market: MarketAsset[]; activeWalletAddress: Address | null; solanaAddress: string | null; walletProfileLoading: boolean; onOpenDeposit: () => void }) {
  const { t } = useTranslation();
  const [isPrivate, setIsPrivate] = useState(false);
  const [isMounted, setIsMounted] = useState(false);
  const [showSwapModal, setShowSwapModal] = useState(false);
  const [showSendModal, setShowSendModal] = useState(false);
  const [showActivityLedger, setShowActivityLedger] = useState(false);
  const [showWalletArchitecture, setShowWalletArchitecture] = useState(false);
  const [showWalletError, setShowWalletError] = useState(false);
  const [copiedWallet, setCopiedWallet] = useState<"evm" | "solana" | null>(null);
  const { open } = useAppKit();
  const { address: solanaAccountAddress } = useAppKitAccount({ namespace: "solana" });

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIsMounted(true);
  }, []);

  const copyWalletAddress = async (kind: "evm" | "solana", value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedWallet(kind);
      window.setTimeout(() => setCopiedWallet((current) => (current === kind ? null : current)), 1600);
    } catch {
      setCopiedWallet(null);
    }
  };

  const portfolioAddress = activeWalletAddress ?? undefined;
  const nativeBalance = useBalance({ address: portfolioAddress });
  const rtrTokenAddress = process.env.NEXT_PUBLIC_RTR_TOKEN_ADDRESS as Address | undefined;
  const rtrBalance = useReadContract({
    address: rtrTokenAddress,
    abi: rtrTokenAbi,
    functionName: "balanceOf",
    args: portfolioAddress ? [portfolioAddress] : undefined,
    query: { enabled: Boolean(portfolioAddress && rtrTokenAddress) },
  });

  const priceFor = (symbol: string) => market.find((asset) => asset.symbol === symbol)?.price ?? null;
  const rtrAmount = typeof rtrBalance.data === "bigint" ? Number(formatUnits(rtrBalance.data, 18)) : portfolioAddress ? 0 : 0;
  const ethAmount = nativeBalance.data ? Number(formatUnits(nativeBalance.data.value, nativeBalance.data.decimals)) : portfolioAddress ? 0 : 0;
  const rtrValue = rtrAmount * (priceFor("RTR") ?? 0);
  const ethValue = ethAmount * (priceFor("ETH") ?? 0);
  const totalValue = rtrValue + ethValue;
  const assetsLoading = walletProfileLoading || Boolean(portfolioAddress && (nativeBalance.isLoading || rtrBalance.isLoading));

  // Dynamic asset ledger array
  const assets = [
    {
      symbol: "RTR",
      name: "RTR Network",
      balance: rtrAmount,
      value: rtrValue,
      icon: "R",
      iconBg: "bg-purple-600",
      iconShadow: "shadow-purple-500/20",
    },
    {
      symbol: "ETH",
      name: "Ethereum",
      balance: ethAmount,
      value: ethValue,
      icon: "Ξ",
      iconBg: "bg-slate-800",
      iconShadow: "shadow-slate-500/20",
    },
  ].filter((asset) => asset.balance > 0);

  function formatUsdValue(value: number) {
    if (!Number.isFinite(value) || value === 0) return "0.00";
    return value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  const handleAction = (action: () => void) => {
    if (!activeWalletAddress) {
      setShowWalletError(true);
      return;
    }
    action();
  };

  if (!isMounted) return null;

  return (
    <div className="portfolio-view w-full px-0 py-6 space-y-6 select-none animate-fadeIn">
      
      {/* =========================================================================
          ZONE 1: HORIZONTALLY EXPANDED BALANCE CARD WITH CLEAN NO-WRAP LAYOUT
          ========================================================================= */}
      <div className="bg-[#11192e] border border-blue-900/30 rounded-2xl p-5 shadow-xl relative overflow-hidden w-full mx-0">
        <div className="flex items-center w-full mb-3 text-xs font-bold tracking-wide">
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-slate-400 uppercase text-[11px] whitespace-nowrap">{t("EST. TOTAL VALUE")}</span>
            <button 
              type="button" 
              onClick={() => setIsPrivate(!isPrivate)} 
              className="text-slate-400 hover:text-white transition-colors p-0.5 flex items-center justify-center"
              aria-label={isPrivate ? t("Show balance") : t("Hide balance")}
            >
              {isPrivate ? <EyeOff size={14} /> : <Eye size={14} />}
            </button>
          </div>
          <div className="flex-grow min-w-[24px]"></div>
          <button
            onClick={() => handleAction(() => setShowActivityLedger(true))}
            className="text-blue-400 hover:text-blue-300 transition-colors text-[11px] text-right font-bold whitespace-nowrap shrink-0 block"
          >
            {t("Transaction History")} ›
          </button>
        </div>

        <div className="flex items-baseline gap-1.5 mt-2">
          <span className="text-4xl font-black text-white tracking-tight font-sans">
            {"$" + (isPrivate ? "••••••" : formatUsdValue(totalValue))}
          </span>
          <span className="text-sm font-extrabold text-blue-400 tracking-wide uppercase">USD</span>
        </div>

        <div className="mt-5 pt-3 border-t border-slate-800/40 text-[11px] text-slate-400 font-mono space-y-2 w-full">
          <div className="flex justify-between items-center gap-3">
            <span className="text-slate-500 font-sans font-semibold uppercase tracking-wider text-[10px]">{t("Node Wallet · EVM")}</span>
            {portfolioAddress ? (
              <span className="flex items-center gap-2 min-w-0">
                <span className="tracking-wider text-xs text-slate-400 truncate">{`${portfolioAddress.slice(0, 6)}...${portfolioAddress.slice(-4)}`}</span>
                <button
                  type="button"
                  aria-label={t("Copy EVM wallet address")}
                  onClick={() => void copyWalletAddress("evm", portfolioAddress)}
                  className="shrink-0 text-blue-400 hover:text-blue-300 transition-colors"
                >
                  {copiedWallet === "evm" ? <Check size={13} /> : <Copy size={13} />}
                </button>
              </span>
            ) : (
              <span className={`tracking-wider text-xs ${walletProfileLoading ? "text-blue-400 animate-pulse" : "text-slate-600"}`}>
                {walletProfileLoading ? t("Loading...") : t("No Wallet Linked")}
              </span>
            )}
          </div>
          <div className="flex justify-between items-center gap-3">
            <span className="text-slate-500 font-sans font-semibold uppercase tracking-wider text-[10px]">{t("Node Wallet · Solana")}</span>
            {solanaAddress ? (
              <span className="flex items-center gap-2 min-w-0">
                <span className="tracking-wider text-xs text-slate-400 truncate">{`${solanaAddress.slice(0, 4)}...${solanaAddress.slice(-4)}`}</span>
                <button
                  type="button"
                  aria-label={t("Copy Solana wallet address")}
                  onClick={() => void copyWalletAddress("solana", solanaAddress)}
                  className="shrink-0 text-blue-400 hover:text-blue-300 transition-colors"
                >
                  {copiedWallet === "solana" ? <Check size={13} /> : <Copy size={13} />}
                </button>
              </span>
            ) : solanaAccountAddress ? (
              <span className="tracking-wider text-xs text-blue-400 animate-pulse">{t("Syncing…")}</span>
            ) : (
              <button
                type="button"
                onClick={() => void open({ view: "Connect", namespace: "solana" })}
                className="tracking-wider text-xs font-semibold text-blue-400 hover:text-blue-300 transition-colors"
              >
                {t("Activate Solana")} →
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setShowWalletArchitecture(true)}
            className="border-t border-[#1e293b]/80 pt-3 mt-3 text-xs text-[#94a3b8] hover:text-blue-400 flex items-center justify-between w-full transition-colors"
          >
            <span className="flex items-center gap-1.5">
              <ShieldCheck size={13} aria-hidden="true" />
              {t("Non-Custodial Wallet & Custody Disclosure")}
            </span>
            <span aria-hidden="true">→</span>
          </button>
        </div>
      </div>

     {/* =========================================================================
          ZONE 2: REOWN-STYLE LIGHT BLUE 3-ACTION CONTROL HUB WITH DEDICATED FIXED TARGET HOOKS
          ========================================================================= */}
      <div className="grid grid-cols-3 gap-4 py-2 justify-items-center w-full">
        
        {/* BUTTON 1: DEPOSIT - OPEN CUSTOM DEPOSIT MODAL */}
        <button
          onClick={() => {
            if (!activeWalletAddress && !walletProfileLoading) {
              setShowWalletError(true);
              return;
            }
            onOpenDeposit();
          }}
          className="flex flex-col items-center justify-center group focus:outline-none w-full"
        >
          <div className="w-full aspect-square max-w-[72px] rounded-2xl bg-[#1a2b4c] border border-blue-500/30 flex items-center justify-center text-[#3b82f6] shadow-lg shadow-blue-500/5 transition-all duration-200 group-hover:scale-105 group-hover:bg-[#223a66] group-hover:border-blue-400/50">
            <ArrowDown size={24} className="stroke-[2.5]" />
          </div>
          <span className="text-xs font-bold text-slate-300 mt-2.5 tracking-wide group-hover:text-white transition-colors">
            {t("Deposit")}
          </span>
        </button>

        {/* BUTTON 2: CONVERT - OPEN CUSTOM SWAP MODAL */}
        <button
          onClick={() => handleAction(() => setShowSwapModal(true))}
          className="flex flex-col items-center justify-center group group-hover:scale-105 focus:outline-none w-full"
        >
          <div className="w-full aspect-square max-w-[72px] rounded-2xl bg-[#1a2b4c] border border-blue-500/30 flex items-center justify-center text-[#3b82f6] shadow-lg shadow-blue-500/5 transition-all duration-200 group-hover:scale-105 group-hover:bg-[#223a66] group-hover:border-blue-400/50">
            <RefreshCw size={22} className="stroke-[2.5]" />
          </div>
          <span className="text-xs font-bold text-slate-300 mt-2.5 tracking-wide group-hover:text-white transition-colors">
            {t("Convert")}
          </span>
        </button>

        {/* BUTTON 3: SEND CRYPTO - NATIVE WALLETSEND PANEL */}
        <button
          onClick={() => setShowSendModal(true)}
          className="flex flex-col items-center justify-center group focus:outline-none w-full"
        >
          <div className="w-full aspect-square max-w-[72px] rounded-2xl bg-[#1a2b4c] border border-blue-500/30 flex items-center justify-center text-[#3b82f6] shadow-lg shadow-blue-500/5 transition-all duration-200 group-hover:scale-105 group-hover:bg-[#223a66] group-hover:border-blue-400/50">
            <ArrowUp size={24} className="stroke-[2.5]" />
          </div>
          <span className="text-xs font-bold text-slate-300 mt-2.5 tracking-wide group-hover:text-white transition-colors">
            {t("Send Crypto")}
          </span>
        </button>

      </div>

      {/* =========================================================================
          ZONE 3: PRODUCTION LIVE MULTI-ASSET BLOCKCHAIN LEDGER DIRECTORY
          ========================================================================= */}
      <div className="portfolio-section-heading pt-2 w-full">
        <h3 className="text-xs font-bold tracking-widest text-slate-500 uppercase">{t("Assets Ledger")}</h3>
      </div>
      
      <div className="portfolio-holdings flex flex-col gap-2.5 w-full">
        {assetsLoading ? (
          <div className="text-center py-8 text-slate-400" role="status">
            {t("Scanning wallet assets...")}
          </div>
        ) : assets.length === 0 ? (
          <div className="text-center py-8 text-slate-500 text-sm">
            {t("No assets found in your wallet")}
          </div>
        ) : (
          assets.map((asset) => (
            <div
              key={asset.symbol}
              className="flex justify-between items-center bg-[#11192e]/40 p-4 rounded-xl border border-blue-950/40 w-full"
            >
              <span className="flex items-center gap-3">
                <div className={`w-10 h-10 rounded-full ${asset.iconBg} flex items-center justify-center font-bold text-white shadow-lg ${asset.iconShadow} text-sm`}>
                  {asset.icon}
                </div>
                <div>
                  <strong className="block text-sm text-white font-semibold tracking-wide">{asset.name}</strong>
                  <small className="block text-xs text-slate-500 uppercase tracking-wider font-medium">{asset.symbol}</small>
                </div>
              </span>
              <div className="text-right">
                <strong className="block text-sm text-white font-bold tracking-wide portfolio-blur-target" data-private={isPrivate}>
                  {isPrivate ? "••••" : `${asset.balance.toLocaleString(undefined, { maximumFractionDigits: 4 })} ${asset.symbol}`}
                </strong>
                <small className="text-xs text-slate-400 font-semibold tracking-wide portfolio-blur-target" data-private={isPrivate}>
                  {isPrivate ? "••••" : `$${formatUsdValue(asset.value)}`}
                </small>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Custom Modals */}
      {showSwapModal && <CustomSwapModal activeWalletAddress={activeWalletAddress} onClose={() => setShowSwapModal(false)} />}
      {showSendModal && <CustomSendModal onClose={() => setShowSendModal(false)} />}
      {showActivityLedger && <CustomActivityLedger activeWalletAddress={activeWalletAddress} onClose={() => setShowActivityLedger(false)} />}
      {showWalletArchitecture && <WalletArchitectureModal onClose={() => setShowWalletArchitecture(false)} />}
      
      {/* Wallet Connection Error Modal */}
      {showWalletError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="bg-[#11192e] border border-blue-900/30 rounded-2xl p-6 w-full max-w-md shadow-2xl">
            <div className="text-center">
              <div className="w-16 h-16 rounded-full bg-red-500/20 flex items-center justify-center mx-auto mb-4">
                <X size={32} className="text-red-400" />
              </div>
              <h3 className="text-lg font-bold text-white mb-2">{t("Wallet Not Linked")}</h3>
              <p className="text-slate-400 text-sm mb-6">{t("Link a wallet to your profile to continue.")}</p>
              <button
                onClick={() => setShowWalletError(false)}
                className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl transition-colors"
              >
                {t("Close")}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
function SplashGate({ exiting }: { exiting: boolean }) {
  const { t } = useTranslation();
  return <main className={`app-shell auth-loading${exiting ? " splash-exiting" : ""}`} aria-label={t("Loading RTR Network")}><img className="splash-logo" src="/logo.png" alt="RTR Network shield" /></main>;
}

function Upgrades({ onPurchase, requirePaymentPin, activations, isFreeActivationPending }: { onPurchase: (tier: (typeof tiers)[number], paymentPin: string) => Promise<void>; requirePaymentPin: (action: (paymentPin: string) => Promise<void>) => Promise<void>; activations: Activation[]; isFreeActivationPending: boolean }) {
  const { t } = useTranslation();
  const [now, setNow] = useState(() => Date.now());
  const [showHardwareSpec, setShowHardwareSpec] = useState(false);
  const hardwareHistoryPushed = useRef(false);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Hardware back-button integration: opening the spec overlay registers a
  // virtual history step so Android/iOS/desktop back dismisses it natively.
  // The store stays mounted underneath, so scroll never resets.
  useEffect(() => {
    if (!showHardwareSpec) {
      hardwareHistoryPushed.current = false;
      return;
    }
    if (!hardwareHistoryPushed.current) {
      window.history.pushState({ hardwareSpecOverlay: true }, "");
      hardwareHistoryPushed.current = true;
    }
    document.body.style.overflow = "hidden";
    const onPopState = () => {
      hardwareHistoryPushed.current = false;
      setShowHardwareSpec(false);
    };
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("popstate", onPopState);
      document.body.style.overflow = "";
    };
  }, [showHardwareSpec]);

  function closeHardwareSpec() {
    setShowHardwareSpec(false);
    // Consume the virtual history step pushed when the overlay opened.
    if (window.history.state?.hardwareSpecOverlay) {
      window.history.back();
    }
  }

  const isFreeNodeActive = activations.some(
    (activation) => activation.tier === FREE_TIER && Date.parse(activation.expires_at) > now,
  );

  return (
    <div className="upgrades-view">
      <div className="page-intro">
        <span className="eyebrow">{t("PROTOCOL STORE")}</span>
        <h2>{t("Choose your node tier")}</h2>
        <p>Every paid tier runs for a fixed 30-day cycle and streams allocation directly from the deployment treasury.</p>
      </div>
      <button
        type="button"
        className="upgrades-info-card"
        onClick={() => setShowHardwareSpec(true)}
      >
        <span className="eyebrow">{t("ECOSYSTEM FRAMEWORK")}</span>
        <strong>{t("Ecosystem Infrastructure Framework & Calculation Protocol")}</strong>
        <span className="upgrades-info-subtitle">Review the technical specifications, compliance standards, and server-side Cloud-RPC cryptographic auditing parameters governing our 10 tier network computation licenses. Click to view full protocol documentation.</span>
        <span className="referral-promo-cta">{t("View protocol documentation")} <ChevronRight size={14} /></span>
      </button>
      <div className="tier-list">
        {tiers.map((tier, index) => {
          const isFreeTier = tier[0] === FREE_TIER;
          const freeButtonDisabled = isFreeTier && (isFreeNodeActive || isFreeActivationPending);
          const buttonLabel = isFreeTier
            ? isFreeNodeActive ? "Active" : isFreeActivationPending ? "Activating..." : "Activate free node"
            : "Purchase with USDC";

          return (
            <article className={index === 3 ? "tier-card featured" : "tier-card"} key={tier[0]}>
              <div className="tier-top">
                <span className="tier-number">0{index + 1}</span>
                {index === 3 && <span className="featured-label">{t("POPULAR")}</span>}
              </div>
              <h3>{tier[0]}</h3>
              <div className="tier-price">{tier[1] === "Free" ? "Free" : `$${tier[1]}`}<small>{tier[1] === "Free" ? "" : " USDC"}</small></div>
              <div className="tier-speed"><Zap size={15} /> {tier[2]} RTR <span>/ day</span></div>
              <div className="tier-details">
                <span><Globe2 size={14} /> {tier[3]}</span>
                <span><LockKeyhole size={14} /> {tier[4]}</span>
              </div>
              <button
                className="tier-button"
                disabled={freeButtonDisabled}
                onClick={() => {
                  const startPurchase = (paymentPin: string) => onPurchase(tier, paymentPin);
                  if (Number(tier[1]) > 0) {
                    void requirePaymentPin(startPurchase);
                  } else {
                    void onPurchase(tier, "");
                  }
                }}
              >
                {t(buttonLabel)}
                {!(isFreeTier && isFreeNodeActive) && <ArrowUpRight size={16} />}
              </button>
            </article>
          );
        })}
      </div>
      {showHardwareSpec && (
        <div className="referral-panel protocol-overlay" role="dialog" aria-modal="true" aria-label="Infrastructure Specification">
          <header className="referral-panel-header">
            <button className="settings-back referral-panel-back" type="button" onClick={closeHardwareSpec} aria-label="Return to store">
              <ChevronRight size={22} />
            </button>
            <h2>Infrastructure Specification</h2>
            <img className="benefits-logo" src="http://rtrnetwork.com/logo.png" alt="RTR Network" width={40} height="auto" />
          </header>
          <div className="referral-panel-body protocol-panel-body">
            <article className="benefits-document">
              <span className="eyebrow">RTR NETWORK ECOSYSTEM</span>
              <h1>THE REAL-TIME REWARDS (RTR) NETWORK HARDWARE SPECIFICATION &amp; PROTOCOL FISCAL INFRASTRUCTURE PROTOCOL</h1>
              <h2>REGULATORY COMPLIANCE, ON-CHAIN TRANSPARENCY, AND MASTER LAYER-2 SECURITY RULES</h2>

              <h3>1. Purpose of Infrastructure Upgrades &amp; Transparent Asset Allocation</h3>
              <p>The secondary computation tiers hosted within the Real-Time Rewards (RTR) Network Protocol Store (rtrnetwork.com) represent formalized decentralized cloud computing infrastructure agreements. When an ecosystem operator initiates an asset deployment to upgrade their processing capacity beyond the baseline trial tier (&ldquo;Free Node Booster&rdquo;), they are actively provisioning dedicated processing allocations directly out of the deployment treasury.</p>
              <p>Each upscale tier introduces specific hardware resource definitions optimized for scaling data processing density over fixed, immutable 30-day runtime cycles. This resource framework serves a critical macroeconomic stabilization function: by requiring operators to align capital deposits with real computing runtime provisions, the protocol completely mitigates network congestion, blocks botting loops, and builds long-term operational resilience across the ecosystem’s Base L2 infrastructure node cluster.</p>

              <h3>2. Base Network Smart-Contract Deployment &amp; Public Verifiability</h3>
              <p>To guarantee absolute global transparency for users, compliance lawyers, and regulatory authorities, the RTR token is built upon and natively deployed directly to the Base Network Mainnet ecosystem. Operating as a decentralized Layer-2 scaling architecture secured by Ethereum&rsquo;s baseline consensus layer, all smart-contract distributions, token minting schedules, and allocation transfers are 100% public, immutable, and verifiable on the blockchain ledger via Base explorer networks.</p>
              <p>This deep architectural integration ensures that the RTR Network is entirely transparent. The ecosystem does not engage in speculative, untraceable data activities; instead, it enforces public, verifiable on-chain block emissions directly tracking real-world infrastructure allocations, proving to auditors and law enforcement agencies that the tokens are securely issued straight from the verified protocol treasury.</p>

              <h3>3. Advanced Algorithmic Yield Determination &amp; Multiplier Metrics</h3>
              <p>The calculation of cryptographic allocations across all 10 tiers of premium node machinery is dictated strictly by a server-side programmatic scheduling loop. Total reward metrics are derived sequentially based on real-world execution windows, factoring in the exact tier classification weight chosen by the account profile.</p>
              <p>Rather than relying on variable or speculative mining factors, the RTR ledger enforces strict mathematical predictability. Every single node contract is configured with a deterministic fixed yield rate per 24-hour cycle. The computational velocity scales dynamically up the infrastructure ladder, progressing cleanly from basic utility nodes to heavy master-level processing units:</p>
              <ul className="benefits-tier-list">
                <li>Starter Utility Boost Infrastructure License ──&gt; 0.66 RTR / 24-Hour Cycle</li>
                <li>Silver Protocol License Infrastructure License ──&gt; 1.66 RTR / 24-Hour Cycle</li>
                <li>Gold Protocol License Infrastructure License ──&gt; 3.33 RTR / 24-Hour Cycle</li>
                <li>Premium Platform Booster Infrastructure License ──&gt; 6.66 RTR / 24-Hour Cycle</li>
                <li>Advanced Network Tier Infrastructure License ──&gt; 16.66 RTR / 24-Hour Cycle</li>
                <li>Master Infrastructure Pass Infrastructure License ──&gt; 25.00 RTR / 24-Hour Cycle</li>
                <li>Regional Allocation Access Infrastructure License ──&gt; 50.00 RTR / 24-Hour Cycle</li>
                <li>Continental System License Infrastructure License ──&gt; 116.66 RTR / 24-Hour Cycle</li>
                <li>Global System Core Infrastructure License ──&gt; 166.66 RTR / 24-Hour Cycle</li>
                <li>Sovereign Genesis License Infrastructure License ──&gt; 333.33 RTR / 24-Hour Cycle</li>
              </ul>

              <h3>4. Real-Time Cryptographic Wallet Accounting &amp; Cloud-RPC Validation</h3>
              <p>To meet the stringent compliance parameters required by regulatory bodies, institutional auditors, and law enforcement agencies, the RTR Network completely avoids high-risk browser-side calculations or client-directed database adjustments. The entire calculation framework runs inside a secure, sandboxed cloud-database infrastructure layer governed by specialized PostgreSQL RPC (Remote Procedure Call) master calculation engines.</p>
              <p>When an operator accesses or refreshes their interface layer, the frontend web application invokes a secure, read-only transaction command: <code>public.get_accurate_user_balance()</code>. The server-side code immediately queries the user&rsquo;s active table logs, maps their exact contract identities, calculates elapsed duration using high-precision atomic server timestamps (<code>EXTRACT(EPOCH FROM ...)</code>), and outputs the true balance down to the eighth decimal place.</p>
              <p>Once the data is calculated, the system bypasses standard client permissions entirely through a server-locked query instruction (<code>SECURITY DEFINER</code>), committing the updated balance state directly into the central ledger. This architecture renders the balance tracking system completely immune to script injections, transaction spoofing, local timing hacks, or memory alterations.</p>

              <h3>5. Contractual Expiration Protocols and Hardware Cycling</h3>
              <p>Every premium node deployment is governed by an automated time-lock constraint. Upon the conclusion of the designated 30-day computational lifecycle, the smart contract tracking engine halts yield accumulation for that specific entry. If a contract reaches its target expiration timestamp (<code>expires_at</code>), the server calculation script identifies the time delta breach and stops tracking allocations for that specific node block.</p>
              <p>This strict lifecycle regulation ensures that the issuance of network rewards is directly tied to ongoing computing resource availability and active infrastructure licensing, creating an exceptionally stable, predictable, and legally auditable ledger framework built for permanent enterprise deployment.</p>
            </article>
          </div>
        </div>
      )}
    </div>
  );
}

function AuthOverlay({ onSessionVerified }: { onSessionVerified?: (session: Session) => void }) {
  const router = useRouter();
  const { language, setLanguage, t } = useTranslation();
  const [profilePreview, setProfilePreview] = useState<Profile | null>(null);
  const [mode, setMode] = useState<"login" | "signup" | "recovery">("login");
  const [loginMethod, setLoginMethod] = useState<LoginMethod>("email");
  const [loginCountryCode, setLoginCountryCode] = useState("+234");
  const [loginPhone, setLoginPhone] = useState("");
  const [loginHint, setLoginHint] = useState<LastLoginHint | null>(null);
  const [signupCountryCode, setSignupCountryCode] = useState("+234");
  const [signupPhone, setSignupPhone] = useState("");
  const [email, setEmail] = useState("");
  const [pinState, setPinState] = useState("");
  const [fullName, setFullName] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [paymentPin, setPaymentPin] = useState("");
  const [confirmPaymentPin, setConfirmPaymentPin] = useState("");
  const [signupVerification, setSignupVerification] = useState(false);
  const [recoveryVerification, setRecoveryVerification] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState("");
  const [recoveryPassword, setRecoveryPassword] = useState("");
  const [enteredToken, setEnteredToken] = useState("");
  const [referralCode, setReferralCode] = useState("");
  const [referralLocked, setReferralLocked] = useState(false);
  const [showDobInfo, setShowDobInfo] = useState(false);
  const [languagePickerOpen, setLanguagePickerOpen] = useState(false);
  const [legalDocument, setLegalDocument] = useState<OfficialDocumentKey | null>(null);
  const [emailVisible, setEmailVisible] = useState(true);
  const [authPreferencesReady, setAuthPreferencesReady] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [isUserTyping, setIsUserTyping] = useState(false);
  const [resendSeconds, setResendSeconds] = useState(60);
  const [resendConfirmation, setResendConfirmation] = useState<string | null>(null);
  const [lockoutSecondsLeft, setLockoutSecondsLeft] = useState(0);
  const [securityCheckPending, setSecurityCheckPending] = useState(false);
  const signupCountryTouched = useRef(false);
  const loginCountryTouched = useRef(false);
  const turnstileRef = useRef<TurnstileInstance | null>(null);
  const captchaTokenRef = useRef<{ value: string; createdAt: number } | null>(null);
  const captchaErrorCountRef = useRef(0);
  const captchaRetryFrameRef = useRef<number | null>(null);
  const turnstileSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";
  // display:none prevents the invisible Turnstile iframe from executing on
  // some browsers — park it off-screen instead so the challenge always runs.
  const turnstileHiddenStyle: React.CSSProperties = {
    position: "fixed",
    left: "-9999px",
    top: "0",
    width: "1px",
    height: "1px",
    overflow: "hidden",
    opacity: 0,
    pointerEvents: "none",
  };
  const selectedLanguage = LANGUAGE_OPTIONS.find((option) => option.value === language) ?? LANGUAGE_OPTIONS[0];
  const authLegalDocuments: Array<{ key: OfficialDocumentKey; label: string }> = [
    { key: "terms", label: "Terms of Service" },
    { key: "privacy", label: "Privacy Policy" },
    { key: "risk", label: "Risk Disclosure" },
  ];
  const authLegalLinks = (
    <nav className="auth-legal-links" aria-label="Legal documents">
      {authLegalDocuments.map(({ key, label }) => (
        <a
          href={`#${key}`}
          key={key}
          onClick={(event) => {
            event.preventDefault();
            setLegalDocument(key);
            window.scrollTo(0, 0);
          }}
        >
          {label}
        </a>
      ))}
    </nav>
  );
  const resetCaptcha = () => {
    captchaTokenRef.current = null;
    captchaErrorCountRef.current = 0;
    turnstileRef.current?.reset();
  };
  const retryCaptcha = () => {
    captchaTokenRef.current = null;
    turnstileRef.current?.reset();
    if (captchaRetryFrameRef.current !== null) {
      window.cancelAnimationFrame(captchaRetryFrameRef.current);
    }
    captchaRetryFrameRef.current = window.requestAnimationFrame(() => {
      captchaRetryFrameRef.current = null;
      turnstileRef.current?.execute();
    });
  };
  const handleCaptchaSuccess = (token: string) => {
    captchaTokenRef.current = { value: token, createdAt: Date.now() };
    captchaErrorCountRef.current = 0;
  };
  const handleCaptchaError = () => {
    captchaTokenRef.current = null;
    if (captchaErrorCountRef.current >= 1) return;
    captchaErrorCountRef.current += 1;
    retryCaptcha();
  };
  const languagePickerModal = languagePickerOpen ? (
    <LanguagePickerModal
      selectedLanguage={language}
      onClose={() => setLanguagePickerOpen(false)}
      onSelect={(nextLanguage) => {
        void setLanguage(nextLanguage, false);
        setLanguagePickerOpen(false);
      }}
    />
  ) : null;

  // Live MM:SS lockout countdown — ticks once per second and auto-unlocks
  // (clears the banner and refocuses the PIN field) at zero.
  const lockoutActive = lockoutSecondsLeft > 0;
  const wasLockedOut = useRef(false);
  useEffect(() => {
    if (!lockoutActive) {
      if (wasLockedOut.current) {
        wasLockedOut.current = false;
        window.requestAnimationFrame(() => pinInput.current?.focus());
      }
      return;
    }
    wasLockedOut.current = true;
    const timer = window.setInterval(() => {
      setLockoutSecondsLeft((seconds) => Math.max(0, seconds - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [lockoutActive]);

  // Invisible Turnstile: reuse a fresh token (<4min old), otherwise execute
  // the widget and wait up to `timeoutMs` for the callback. Returns
  // undefined on failure — callers must NOT send an empty token to Supabase.
  const resolveCaptchaToken = async (timeoutMs = 6_000): Promise<string | undefined> => {
    const cachedToken = captchaTokenRef.current;
    if (cachedToken && Date.now() - cachedToken.createdAt < 240_000) {
      return cachedToken.value;
    }
    if (!turnstileSiteKey) {
      console.warn("[Turnstile] NEXT_PUBLIC_TURNSTILE_SITE_KEY is not configured.");
      return undefined;
    }
    const widget = turnstileRef.current;
    if (!widget) {
      console.warn("[Turnstile] Widget is not mounted yet — cannot generate a token.");
      return undefined;
    }
    try {
      if (cachedToken) {
        captchaTokenRef.current = null;
        widget.reset();
        await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
      }
      widget.execute();
      return await widget.getResponsePromise(timeoutMs);
    } catch (error) {
      console.warn("[Turnstile] Token generation failed:", error);
      return undefined;
    }
  };

  // Turnstile tokens are single-use — always mint a fresh one for resend.
  const resolveFreshCaptchaToken = async (timeoutMs = 6_000): Promise<string | undefined> => {
    if (!turnstileSiteKey) {
      console.warn("[Turnstile] NEXT_PUBLIC_TURNSTILE_SITE_KEY is not configured.");
      return undefined;
    }
    const widget = turnstileRef.current;
    if (!widget) {
      console.warn("[Turnstile] Widget is not mounted yet — cannot generate a token.");
      return undefined;
    }
    captchaTokenRef.current = null;
    widget.reset();
    await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
    const activeWidget = turnstileRef.current;
    if (!activeWidget) {
      console.warn("[Turnstile] Widget unmounted during token refresh.");
      return undefined;
    }
    try {
      activeWidget.execute();
      return await activeWidget.getResponsePromise(timeoutMs);
    } catch (error) {
      console.warn("[Turnstile] Fresh token generation failed:", error);
      return undefined;
    }
  };

  const CAPTCHA_UNAVAILABLE_MESSAGE =
    "Security verification could not initialize in this browser. Please enable JavaScript and cookies for this site, or try again in Chrome or Safari.";

  // Warm the invisible widget as soon as the signup form appears so a token
  // is usually ready before the user clicks CREATE ACCOUNT.
  useEffect(() => {
    captchaTokenRef.current = null;
    captchaErrorCountRef.current = 0;
    if (!turnstileSiteKey || mode !== "signup" || signupVerification) return;
    const timer = window.setTimeout(() => {
      turnstileRef.current?.execute();
    }, 250);
    return () => window.clearTimeout(timer);
  }, [turnstileSiteKey, mode, signupVerification]);

  useEffect(() => () => {
    if (captchaRetryFrameRef.current !== null) {
      window.cancelAnimationFrame(captchaRetryFrameRef.current);
    }
  }, []);

  const pinInput = useRef<HTMLInputElement>(null);
  const loginForm = useRef<HTMLFormElement>(null);
  const pinIsValid = /^\d{6}$/.test(pinState);
  const pinsMatch = pinIsValid && pinState === confirmPin;
  const paymentPinsMatch = /^\d{6}$/.test(paymentPin) && paymentPin === confirmPaymentPin;

  useLayoutEffect(() => {
    if (!authPreferencesReady || mode !== "login" || signupVerification || recoveryVerification) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPinState("");
    if (pinInput.current) {
      pinInput.current.value = "";
      pinInput.current.setAttribute("autocomplete", "new-password");
    }
  }, [authPreferencesReady, mode, recoveryVerification, signupVerification]);

  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect */
    const savedMode = window.sessionStorage.getItem("rtr-auth-view");
    const urlReferral = new URLSearchParams(window.location.search).get("ref")?.trim().toUpperCase() ?? "";
    const initialMode = savedMode === "signup" || savedMode === "recovery"
      ? savedMode
      : urlReferral ? "signup" : "login";
    const hint = readLastLoginHint();
    const verifying = window.sessionStorage.getItem("rtr-signup-verification") === "true";
    setMode(initialMode);
    setLoginHint(hint);
    if (initialMode === "login" && hint) {
      setLoginMethod(hint.lastMethod);
      setEmail(hint.email);
      setLoginPhone(hint.phone);
      setLoginCountryCode(hint.countryCode);
    }
    setSignupVerification(verifying);
    if (initialMode === "signup" && !verifying) prepareFreshSignup();
    setEmailVisible(window.localStorage.getItem("rtr-email-visible") !== "false");
    window.sessionStorage.removeItem("rtr-signup-email");
    // Only restore an email for the OTP verification screen — never pre-fill
    // the signup form with a previous user's login hint.
    if (verifying) {
      setEmail((current) => {
        if (current.trim()) return current;
        const urlEmail = new URLSearchParams(window.location.search).get("email")?.trim();
        if (urlEmail) return urlEmail;
        try {
          const pending = JSON.parse(window.sessionStorage.getItem("rtr_pending_verification") ?? "null") as { email?: unknown; expiresAt?: unknown } | null;
          if (
            pending &&
            typeof pending.email === "string" &&
            pending.email.trim() &&
            (typeof pending.expiresAt !== "number" || pending.expiresAt > Date.now())
          ) {
            return pending.email.trim();
          }
        } catch {}
        return current;
      });
    }
    const resendCooldownUntil = Number(window.sessionStorage.getItem("rtr-resend-cooldown-until") ?? 0);
    if (Number.isFinite(resendCooldownUntil) && resendCooldownUntil > Date.now()) {
      setResendSeconds(Math.min(60, Math.max(0, Math.ceil((resendCooldownUntil - Date.now()) / 1000))));
    }
    if (urlReferral) {
      setReferralCode(urlReferral.slice(0, 32));
      setReferralLocked(true);
    }
    setAuthPreferencesReady(true);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  // Auto-detect the visitor's country once for both phone selectors — the
  // geo API covers production (Vercel/Cloudflare headers); timezone/locale
  // inference is the localhost fallback. A remembered login hint or a manual
  // selection always wins over detection.
  useEffect(() => {
    if (!authPreferencesReady) return;
    let cancelled = false;
    void (async () => {
      let iso: string | null = null;
      try {
        const response = await fetch("/api/geo", { cache: "no-store" });
        const body = (await response.json()) as { country?: unknown };
        if (typeof body.country === "string" && /^[A-Za-z]{2}$/.test(body.country)) {
          iso = body.country.toUpperCase();
        }
      } catch {}
      if (!iso) iso = inferCountryIsoFromClient();
      if (!iso || cancelled) return;
      const country = findCountryByIso(iso);
      if (!country) return;
      if (!signupCountryTouched.current) setSignupCountryCode(country.dialCode);
      const hasLoginHint = window.localStorage.getItem(LAST_LOGIN_HINT_STORAGE_KEY) !== null;
      if (!loginCountryTouched.current && !hasLoginHint) setLoginCountryCode(country.dialCode);
    })();
    return () => {
      cancelled = true;
    };
  }, [authPreferencesReady]);

  function handleLoginEmailChange(value: string) {
    setEmail(value);
    setProfilePreview(null);
    if (loginHint && value.trim().toLowerCase() !== loginHint.email) setLoginPhone("");
  }

  function handleLoginPhoneChange(value: string) {
    const normalizedPhone = value.replace(/\D/g, "").slice(0, 15);
    setLoginPhone(normalizedPhone);
    if (
      loginHint &&
      (!normalizedPhone ||
        normalizedPhone !== loginHint.phone ||
        loginCountryCode !== loginHint.countryCode)
    ) {
      setEmail("");
      setProfilePreview(null);
    }
  }

  function handleLoginCountryCodeChange(value: string) {
    loginCountryTouched.current = true;
    setLoginCountryCode(value);
    if (loginHint && (loginPhone !== loginHint.phone || value !== loginHint.countryCode)) {
      setEmail("");
      setProfilePreview(null);
    }
  }

  function switchLoginAccount() {
    setLoginHint(null);
    setEmail("");
    setLoginPhone("");
    setLoginCountryCode("+234");
    setPinState("");
    setProfilePreview(null);
    setMessage(null);
    try {
      window.localStorage.removeItem(LAST_LOGIN_HINT_STORAGE_KEY);
    } catch (error) {
      console.error("Unable to clear the remembered login identifier:", error);
    }
  }

  // Purge every trace of a previous session before a fresh signup so Chrome
  // can never mix an old user's cookies, storage, or wallet with the new one.
  function prepareFreshSignup() {
    try {
      void fetch("/api/auth/logout", { method: "POST", cache: "no-store", credentials: "same-origin" })
        .catch(() => undefined);
    } catch {}
    try {
      document.cookie.split(";").forEach((cookie) => {
        const name = cookie.trim().split("=")[0];
        if (name?.startsWith("sb-")) {
          document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
        }
      });
      window.sessionStorage.clear();
      window.localStorage.removeItem(LAST_LOGIN_HINT_STORAGE_KEY);
    } catch {}
    void supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
    void disconnectWalletSessions().catch(() => undefined);
  }

  // Switching to signup must never inherit the remembered login identity or
  // any half-typed credentials — every signup field starts empty.
  function switchToSignup() {
    prepareFreshSignup();
    setMode("signup");
    setMessage(null);
    setShowDobInfo(false);
    setEmail("");
    setProfilePreview(null);
    setFullName("");
    setDateOfBirth("");
    setSignupPhone("");
    setSignupCountryCode("+234");
    setPinState("");
    setConfirmPin("");
    setPaymentPin("");
    setConfirmPaymentPin("");
  }

  useEffect(() => {
    if (!authPreferencesReady) return;
    window.sessionStorage.setItem("rtr-auth-view", mode);
  }, [authPreferencesReady, mode]);

  useEffect(() => {
    if (!authPreferencesReady) return;
    window.localStorage.setItem("rtr-email-visible", String(emailVisible));
  }, [authPreferencesReady, emailVisible]);

  useEffect(() => {
    if (!authPreferencesReady) return;
    if (signupVerification) window.sessionStorage.setItem("rtr-signup-verification", "true");
    else window.sessionStorage.removeItem("rtr-signup-verification");
  }, [authPreferencesReady, signupVerification]);

  useEffect(() => {
    if (!signupVerification) return;
    const timer = window.setInterval(() => {
      setResendSeconds((seconds) => Math.max(0, seconds - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [signupVerification]);

  useEffect(() => {
    const resetAuthForm = () => {
      setEmail("");
      setLoginPhone("");
      setSignupPhone("");
      setPinState("");
      if (pinInput.current) pinInput.current.value = "";
      setFullName("");
      setDateOfBirth("");
      setConfirmPin("");
      setEnteredToken("");
      setReferralCode("");
      setReferralLocked(false);
      setRecoveryCode("");
      setRecoveryPassword("");
      setSignupVerification(false);
      setRecoveryVerification(false);
      setMessage(null);
      setResendConfirmation(null);
      setProfilePreview(null);
      setBusy(false);
      setIsUserTyping(false);
      window.sessionStorage.removeItem("rtr-auth-view");
      window.sessionStorage.removeItem("rtr-signup-verification");
      window.sessionStorage.removeItem("rtr-signup-email");
      window.sessionStorage.removeItem("rtr-wallet-onboarding");
      window.sessionStorage.removeItem("rtr_pending_onboarding");
      window.sessionStorage.removeItem("rtr_onboarding_step");
      window.sessionStorage.removeItem("rtr_pending_verification");
      window.sessionStorage.removeItem("rtr-resend-cooldown-until");
    };
    window.addEventListener("rtr-auth-reset", resetAuthForm);
    return () => window.removeEventListener("rtr-auth-reset", resetAuthForm);
  }, []);

  useEffect(() => {
    if (mode !== "login" || loginMethod !== "email" || !email.includes("@")) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetchWithTimeout("/api/auth/profile", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) });
        const body = await response.json() as { profile: Profile | null };
        if (!cancelled) setProfilePreview(body.profile);
      } catch {
        if (!cancelled) setProfilePreview(null);
      }
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [email, loginMethod, mode]);

  // The verify screen never asks for an email — resolve it from signup
  // state, then sessionStorage/URL fallbacks so reloads still work.
  function verificationEmail(): string {
    const stateEmail = email.trim().toLowerCase();
    if (stateEmail) return stateEmail;
    try {
      const pending = JSON.parse(window.sessionStorage.getItem("rtr_pending_verification") ?? "null") as { email?: unknown } | null;
      if (pending && typeof pending.email === "string" && pending.email.trim()) {
        return pending.email.trim().toLowerCase();
      }
    } catch {}
    const urlEmail = new URLSearchParams(window.location.search).get("email")?.trim().toLowerCase();
    return urlEmail || "";
  }

  async function verifySignupCode(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    const verifyEmail = verificationEmail();
    const otpCode = enteredToken.replace(/\D/g, "").slice(0, 6);
    if (otpCode.length !== 6) {
      setMessage("Enter the 6-digit verification code.");
      return;
    }
    if (!verifyEmail) {
      setMessage("Your verification session expired. Please sign up again.");
      return;
    }
    setBusy(true);
    setMessage(null);
    setResendConfirmation(null);
    try {
      // Verify the OTP server-side so the rtr_session cookie is issued in the
      // same response — before SIGNED_IN fires — and route guards never see an
      // authenticated browser session without an active server session.
      const response = await fetchWithTimeout("/api/auth/verify-signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: verifyEmail, token: otpCode }),
        credentials: "same-origin",
      });
      const payload = await response.json().catch(() => ({})) as {
        error?: string;
        access_token?: string | null;
        refresh_token?: string | null;
      };
      if (!response.ok) {
        setMessage(payload.error || "That verification code is invalid or has expired.");
        return;
      }
      if (!payload.access_token || !payload.refresh_token) {
        setMessage("Your account is verified. Please sign in with your 6-digit PIN.");
        setSignupVerification(false);
        setMode("login");
        return;
      }

      window.sessionStorage.removeItem("rtr_pending_verification");
      window.sessionStorage.removeItem("rtr-resend-cooldown-until");
      window.sessionStorage.removeItem("rtr-signup-verification");
      window.history.replaceState(null, "", window.location.pathname);

      const { error: sessionError } = await supabase.auth.setSession({
        access_token: payload.access_token,
        refresh_token: payload.refresh_token,
      });
      if (sessionError) {
        setMessage("Verified, but the session could not be restored. Please sign in with your 6-digit PIN.");
        setSignupVerification(false);
        setMode("login");
        return;
      }

      const { data: sessionData } = await supabase.auth.getSession();
      const session = sessionData.session;
      if (!session) {
        setSignupVerification(false);
        setMode("login");
        setMessage("Your account is verified. Please sign in with your 6-digit PIN.");
        return;
      }

      // Persist onboarding state only after SIGNED_IN has fired — the auth
      // listener clears sessionStorage during sign-in.
      window.sessionStorage.setItem("rtr_onboarding_step", "wallet_setup");
      window.sessionStorage.setItem("rtr_pending_onboarding", JSON.stringify({
        userId: session.user.id,
        email: verifyEmail,
        step: "wallet_setup",
        expiresAt: Date.now() + 24 * 60 * 60 * 1000,
      }));
      window.sessionStorage.setItem("rtr-wallet-onboarding", "true");
      // Step 3 lives on its own route so auth-state resets on /login can
      // never overwrite it.
      onSessionVerified?.(session);
      router.replace("/activate-wallet");
      setEnteredToken("");
      setMessage(null);
    } finally {
      setBusy(false);
    }
  }

  async function resendSignupCode() {
    const resendEmail = verificationEmail();
    if (busy || resendSeconds > 0 || !resendEmail) {
      if (!busy && resendSeconds <= 0 && !resendEmail) setMessage("Your verification session expired. Please sign up again.");
      return;
    }
    setBusy(true);
    setMessage(null);
    setResendConfirmation(null);
    try {
      // Resend also needs a fresh single-use captcha token for Supabase's
      // captcha protection — never send an empty one.
      setSecurityCheckPending(true);
      const captchaToken = await resolveFreshCaptchaToken();
      setSecurityCheckPending(false);
      if (!captchaToken) {
        resetCaptcha();
        setMessage(CAPTCHA_UNAVAILABLE_MESSAGE);
        return;
      }
      const result = await supabase.auth.resend({
        type: "signup",
        email: resendEmail,
        options: { captchaToken },
      });
      resetCaptcha();
      if (result.error) {
        setMessage(result.error.message);
        return;
      }
      setResendSeconds(60);
      window.sessionStorage.setItem("rtr-resend-cooldown-until", String(Date.now() + 60_000));
      setResendConfirmation("A new 6-digit code has been sent to your email.");
    } catch {
      setMessage("Unable to resend the verification code right now. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function submitLogin(pin: string) {
    if (busy || (loginMethod === "email" ? !email.trim() : loginPhone.length < 7) || pin.length !== 6) return;
    const submittedPin = pin;
    if (pinInput.current) pinInput.current.value = "";
    setPinState("");
    setBusy(true);
    setMessage(null);
    try {
     // Instant login: the server route verifies the PIN and returns a session
     // directly.
     const response = await fetch("/api/auth/login", {
       method: "POST",
       headers: { "Content-Type": "application/json" },
       body: JSON.stringify(loginMethod === "email"
         ? { email: email.trim(), pin: submittedPin }
         : { phone: loginPhone, countryCode: loginCountryCode, pin: submittedPin }),
     });
     const payload = await response.json().catch(() => ({})) as { access_token?: string; refresh_token?: string; error?: string; retryAfterSeconds?: number; remainingAttempts?: number };
     if (response.status === 429 || payload.error === "RATE_LIMITED") {
       const seconds = typeof payload.retryAfterSeconds === "number" && payload.retryAfterSeconds > 0 ? payload.retryAfterSeconds : 600;
       setLockoutSecondsLeft(seconds);
       setPinState("");
       if (pinInput.current) pinInput.current.value = "";
       setMessage(null);
       return;
     }
     if (!response.ok || !payload.access_token || !payload.refresh_token) {
       const baseMessage = payload.error || "Incorrect email or PIN";
       const remaining = typeof payload.remainingAttempts === "number" ? payload.remainingAttempts : null;
       setMessage(remaining !== null && remaining <= 2 ? `${baseMessage} (${remaining} attempt${remaining === 1 ? "" : "s"} remaining)` : baseMessage);
       window.requestAnimationFrame(() => pinInput.current?.focus());
       return;
     }
     const { error: sessionError } = await supabase.auth.setSession({
       access_token: payload.access_token,
       refresh_token: payload.refresh_token,
     });
     if (sessionError) {
       setMessage("Signed in, but the session could not be restored. Please try again.");
       return;
     }

      const { data: authenticatedSession, error: authenticatedSessionError } = await supabase.auth.getSession();
      if (authenticatedSessionError) throw authenticatedSessionError;
      const session = authenticatedSession.session;
      if (!session) {
        setMessage("Signed in, but the session could not be restored. Please try again.");
        return;
      }

      let hintEmail = session.user.email?.trim().toLowerCase() || email.trim().toLowerCase();
      let hintPhone = loginMethod === "phone" ? loginPhone : "";
      let hintCountryCode = loginCountryCode;
      let walletSetupRequired = false;
      try {
        const profileResponse = await fetch("/api/profile/settings", {
          headers: { Authorization: `Bearer ${session.access_token}` },
          cache: "no-store",
        });
        if (!profileResponse.ok) {
          throw new Error(`Unable to load the active account profile (HTTP ${profileResponse.status}).`);
        }
        const profileBody = await profileResponse.json() as {
          profile?: {
            email?: string | null;
            phone_e164?: string | null;
            rtr_account_number?: string | null;
            wallet_address?: string | null;
          } | null;
        };
        const activeProfile = profileBody.profile;
        if (activeProfile) {
          hintEmail = activeProfile.email?.trim().toLowerCase() || hintEmail;
          const phoneHint = phoneHintFromProfile(activeProfile, hintPhone, hintCountryCode);
          hintPhone = phoneHint.phone;
          hintCountryCode = phoneHint.countryCode;
          if (activeProfile.wallet_address) {
            window.localStorage.setItem("saved_wallet_address", activeProfile.wallet_address);
          } else {
            walletSetupRequired = true;
          }
        }
      } catch (profileError) {
        console.error("Failed to fetch the active profile after login:", profileError);
      }
      if (walletSetupRequired) {
        try {
          window.sessionStorage.setItem("rtr_onboarding_step", "wallet_setup");
          window.sessionStorage.setItem("rtr_pending_onboarding", JSON.stringify({
            userId: session.user.id,
            email: hintEmail,
            step: "wallet_setup",
            expiresAt: Date.now() + 24 * 60 * 60 * 1000,
          }));
          window.sessionStorage.setItem("rtr-wallet-onboarding", "true");
          router.replace("/activate-wallet");
        } catch {
          // Non-fatal: onboarding state is best-effort.
        }
      }
      const nextLoginHint: LastLoginHint = {
        lastMethod: loginMethod,
        email: hintEmail,
        phone: hintPhone.replace(/\D/g, "").slice(0, 15),
        countryCode: hintCountryCode,
      };
      saveLastLoginHint(nextLoginHint);
      setLoginHint(nextLoginHint);

      if (pinInput.current) pinInput.current.value = "";
      setPinState("");
      loginForm.current?.reset();
    } catch {
      setMessage("Unable to sign in right now. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (mode === "signup" && (!/^\d{6}$/.test(paymentPin) || !paymentPinsMatch)) {
      setMessage("Enter and confirm a matching 6-digit Payment PIN.");
      return;
    }
    if (mode === "signup") prepareFreshSignup();
    setBusy(true);
    setMessage(null);
    try {
      if (mode === "recovery") {
        const response = await fetchWithTimeout("/api/auth/recover", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: email.trim().toLowerCase(), dateOfBirth }),
        });
        const body = await response.json() as { error?: string };
        if (!response.ok) {
          setMessage(body.error || "The details provided do not match our records.");
          return;
        }
        setRecoveryCode("");
        setRecoveryPassword("");
        setRecoveryVerification(true);
        return;
      }

      const normalizedPhone = signupPhone.replace(/\D/g, "");
      if (normalizedPhone.length < 7 || normalizedPhone.length > 15) {
        setMessage("Enter a phone number with 7–15 digits.");
        return;
      }

      const phoneCheckResponse = await fetchWithTimeout("/api/auth/check-phone", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: normalizedPhone, countryCode: signupCountryCode }),
      });
      const phoneCheck = await phoneCheckResponse.json() as {
        available?: boolean;
        error?: string;
      };
      if (!phoneCheckResponse.ok) {
        setMessage(phoneCheck.error || "Unable to verify this phone number.");
        return;
      }
      if (!phoneCheck.available) {
        setMessage("This phone number is already registered to another account.");
        return;
      }

      const signupCompletionToken = Array.from(
        crypto.getRandomValues(new Uint8Array(32)),
        (byte) => byte.toString(16).padStart(2, "0"),
      ).join("");
      const normalizedEmail = email.trim().toLowerCase();
      const normalizedSignupPhone = normalizePhoneNumber(signupPhone, signupCountryCode);
      if (!normalizedSignupPhone) {
        setMessage("Enter a valid phone number for the selected country.");
        return;
      }
      const { phoneE164, rtrAccountNumber } = normalizedSignupPhone;
      // Supabase captcha protection requires a token — wait up to 6s for the
      // invisible widget. Never send an empty token: fail loudly instead.
      setSecurityCheckPending(true);
      const captchaToken = await resolveCaptchaToken();
      setSecurityCheckPending(false);
      if (!captchaToken) {
        resetCaptcha();
        setMessage(CAPTCHA_UNAVAILABLE_MESSAGE);
        return;
      }
      const result = await supabase.auth.signUp({
        email: normalizedEmail,
        password: pinState,
        options: {
          data: {
            display_name: fullName.trim(),
            date_of_birth: dateOfBirth,
            phone_e164: phoneE164,
            rtr_account_number: rtrAccountNumber,
            preferred_language: language,
            signup_completion_token: signupCompletionToken,
          },
          captchaToken,
        },
      });
      resetCaptcha();
      if (result.error) {
        setMessage(result.error.message);
        return;
      }
      if (!result.data.user) {
        setMessage("Unable to create your account. Please try again.");
        return;
      }

      // Mint a second single-use Turnstile token for complete-signup — the
      // signUp token above was already consumed by Supabase's own captcha
      // check, and Turnstile tokens cannot be validated twice.
      setSecurityCheckPending(true);
      const signupCaptchaToken = await resolveFreshCaptchaToken();
      setSecurityCheckPending(false);
      const completeSignupResponse = await fetchWithTimeout("/api/auth/complete-signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: result.data.user.id,
          captchaToken: signupCaptchaToken ?? null,
          email: normalizedEmail,
          fullName: fullName.trim(),
          dateOfBirth,
          phoneE164,
          rtrAccountNumber,
          paymentPin,
          preferredLanguage: language,
          referralCode: referralCode.trim().toUpperCase() || null,
          signupCompletionToken,
        }),
      });
      const completeSignupBody = await completeSignupResponse.json() as {
        error?: string;
        profileSaved?: boolean;
        orphanedUserDeleted?: boolean;
      };
      if (!completeSignupResponse.ok || completeSignupBody.profileSaved !== true) {
        if (completeSignupBody.orphanedUserDeleted) {
          try {
            const logoutResponse = await fetch("/api/auth/logout", { method: "POST", cache: "no-store" });
            if (!logoutResponse.ok) {
              throw new Error(`The server logout endpoint returned HTTP ${logoutResponse.status}.`);
            }
          } catch (logoutError) {
            console.error("Unable to clear the deleted signup server session:", logoutError);
          }
          const { error: signOutError } = await supabase.auth.signOut({ scope: "local" });
          if (signOutError) console.error("Unable to clear the deleted signup client session:", signOutError);
        }
        setMessage(completeSignupBody.error || "Unable to complete account setup. Please try again.");
        return;
      }
      setPinState("");
      setConfirmPin("");
      setPaymentPin("");
      setConfirmPaymentPin("");
      setResendSeconds(60);
      window.sessionStorage.setItem("rtr_pending_verification", JSON.stringify({
        email: normalizedEmail,
        userId: result.data.user.id,
        expiresAt: Date.now() + 24 * 60 * 60 * 1000,
      }));
      window.sessionStorage.setItem("rtr-resend-cooldown-until", String(Date.now() + 60_000));
      window.history.replaceState(null, "", `${window.location.pathname}?email=${encodeURIComponent(normalizedEmail)}`);
      setSignupVerification(true);
    } catch {
      setMessage("Unable to complete your request right now. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function submitRecoveryVerification(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetchWithTimeout("/api/auth/verify-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim().toLowerCase(), code: recoveryCode, newPassword: recoveryPassword }),
      });
      const body = await response.json() as { error?: string; message?: string };
      if (!response.ok) {
        setMessage(body.error || "Recovery code verification failed.");
        return;
      }
      setPinState("");
      if (pinInput.current) pinInput.current.value = "";
      setConfirmPin("");
      setRecoveryVerification(false);
      setRecoveryCode("");
      setRecoveryPassword("");
      setDateOfBirth("");
      setMode("login");
      setMessage(body.message || "Your Login PIN has been changed. You can now log in.");
    } catch {
      setMessage("Unable to verify your recovery code right now. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!authPreferencesReady) return null;

  if (legalDocument) return (
    <main className="app-shell official-document-shell">
      <header className="official-document-header">
        <button
          type="button"
          className="official-document-back"
          aria-label={mode === "login" ? t("Back to sign in") : t("Back to sign up")}
          onClick={() => setLegalDocument(null)}
        >
          <span aria-hidden="true">←</span>
        </button>
        <strong>{getOfficialDocumentTitle(legalDocument)}</strong>
      </header>
      <OfficialDocumentContent documentKey={legalDocument} />
    </main>
  );

  if (mode === "recovery" && recoveryVerification) return (
    <main className="app-shell auth-shell">
      <div className="auth-panel">
        <img className="shield-mark" src="/logo.png" alt="RTR Network shield" />
        <span className="eyebrow">{t("ACCOUNT RECOVERY")}</span>
        <h1>{t("Enter your recovery code")}</h1>
        <p>{t("Enter the code sent to")} <span data-no-translate>{email}</span>, {t("then choose a new 6-digit PIN.")}</p>
        <form autoComplete="off" onSubmit={submitRecoveryVerification}>
          <label>{t("6-digit recovery code")}<input type="text" inputMode="numeric" maxLength={6} pattern="[0-9]{6}" autoComplete="one-time-code" value={recoveryCode} onChange={(event) => setRecoveryCode(event.target.value.replace(/\D/g, "").slice(0, 6))} required /></label>
          <label>{t("New 6-digit PIN")}<input type="password" inputMode="numeric" maxLength={6} pattern="[0-9]{6}" autoComplete="new-password" value={recoveryPassword} onChange={(event) => setRecoveryPassword(event.target.value.replace(/\D/g, "").slice(0, 6))} required /></label>
          {message && <div className="auth-message" role="alert">{message}</div>}
          <button className="primary-button auth-submit" type="submit" disabled={busy || recoveryCode.length !== 6 || recoveryPassword.length !== 6}>{busy ? t("Verifying recovery code...") : t("Reset PIN")}</button>
        </form>
        <button type="button" className="auth-switch" disabled={busy} onClick={() => { setRecoveryVerification(false); setRecoveryCode(""); setRecoveryPassword(""); setMessage(null); }}>{t("Back")}</button>
      </div>
    </main>
  );

  if (signupVerification) return (
    <main className="app-shell auth-shell">
      <div className="auth-panel otp-panel">
        <img className="shield-mark" src="/logo.png" alt="RTR Network shield" />
        <span className="eyebrow">{t("REGISTRATION ACTIVATION")}</span>
        <h1>{t("Verify Your Account")}</h1>
        <p>{t("Enter the 6-digit verification code sent to")} <span data-no-translate>{verificationEmail() || "your email address"}</span>.</p>
        <form onSubmit={verifySignupCode}>
          <label className="otp-label">{t("Email verification code")}
            <input className="otp-input" type="text" inputMode="numeric" maxLength={6} pattern="[0-9]*" value={enteredToken} onChange={(event) => setEnteredToken(event.target.value.replace(/\D/g, "").slice(0, 6))} required autoComplete="one-time-code" />
          </label>
          {message && <div className="auth-message" role="alert">{message}</div>}
          {resendConfirmation && <div className="auth-message" role="status" style={{ color: "#4ade80", background: "rgba(74, 222, 128, 0.08)", borderColor: "rgba(74, 222, 128, 0.25)" }}>{resendConfirmation}</div>}
          <button className="primary-button auth-submit" disabled={busy || enteredToken.length !== 6}>
            {busy ? <><span className="loading-dots" aria-hidden="true"><i /><i /><i /></span>{t("Verifying code...")}</> : t("Verify Email & Continue")}
          </button>
        </form>
        {turnstileSiteKey && <div style={turnstileHiddenStyle} aria-hidden="true">
          <Turnstile
            id="rtr-verify-turnstile"
            ref={turnstileRef}
            siteKey={turnstileSiteKey}
            options={{
              theme: "dark",
              size: "invisible",
              execution: "render",
              retry: "never",
              refreshExpired: "manual",
              refreshTimeout: "manual",
            }}
            scriptOptions={{
              onError: () => console.warn("[Turnstile] Script failed to load; continuing without captcha"),
            }}
            onSuccess={handleCaptchaSuccess}
            onExpire={retryCaptcha}
            onError={handleCaptchaError}
            onTimeout={retryCaptcha}
          />
        </div>}
        <p className="resend-status" aria-live="polite">{resendSeconds > 0 ? <>{t("Resend code in")} 00:{String(resendSeconds).padStart(2, "0")}</> : t("You can request a new code.")}</p>
        <button type="button" className="auth-switch" disabled={busy || resendSeconds > 0} onClick={() => void resendSignupCode()}>
          {busy ? <><LoaderCircle size={14} aria-hidden="true" className="animate-spin" /> {t("Sending...")}</> : t("Resend Code")}
        </button>
        <button type="button" className="auth-switch" onClick={() => { setSignupVerification(false); setMode("login"); setMessage(null); router.push("/login"); }}>{t("Back to Login")}</button>
      </div>
    </main>
  );

  if (mode === "login") return (
    <main className="app-shell auth-shell">
      <div className="auth-panel login-panel">
        <header className="auth-topbar">
          <img className="auth-topbar-logo" src="/logo.png" alt="RTR Network" />
          <button
            className="auth-language-pill"
            type="button"
            onClick={() => setLanguagePickerOpen(true)}
            aria-label={t("Choose a language")}
          >
            <Globe2 size={15} />
            <span>{selectedLanguage.englishName}</span>
            <ChevronRight size={14} />
          </button>
        </header>
        <div className="auth-identity login-auth-identity">
          <strong data-no-translate>{profilePreview?.full_name?.trim() || "RTR Network member"}</strong>
          <span className="auth-identity-subtitle">{t("Secure node access")}</span>
          <span className="eyebrow">{t("SECURE NODE PLATFORM")}</span>
          <h1>{t("Welcome back")}</h1>
          <p>Enter your 6-digit PIN to access your persistent node dashboard.</p>
        </div>
        <form ref={loginForm} autoComplete="off" style={{ width: "100%" }} onSubmit={(event) => { event.preventDefault(); void submitLogin(pinState); }}>
          <div className="login-method-toggle" role="group" aria-label={t("Sign-in method")}>
            <button type="button" className={loginMethod === "email" ? "active" : ""} aria-pressed={loginMethod === "email"} onClick={() => { setLoginMethod("email"); setPinState(""); setMessage(null); setProfilePreview(null); }}>{t("Email")}</button>
            <button type="button" className={loginMethod === "phone" ? "active" : ""} aria-pressed={loginMethod === "phone"} onClick={() => { setLoginMethod("phone"); setPinState(""); setMessage(null); setProfilePreview(null); }}>{t("Phone / Account")}</button>
          </div>
          {loginMethod === "email" ? (
            <>
              <label>{t("User email")}
                <div className="email-input-wrap">
                  <input id="user-email-address" name="user-email-address" type={emailVisible ? "email" : "password"} value={email} onChange={(event) => handleLoginEmailChange(event.target.value)} required autoComplete="username" aria-label={t("User email address")} />
                  <button type="button" className="email-visibility" onClick={() => setEmailVisible((visible) => !visible)} aria-label={emailVisible ? t("Hide email address") : t("Show email address")}>{emailVisible ? <EyeOff size={16} /> : <Eye size={16} />}</button>
                </div>
              </label>
              {loginHint && <button type="button" className="login-switch-account" onClick={switchLoginAccount}>{t("Not you? Switch account")}</button>}
              <button type="button" className="login-method-link" onClick={() => { setLoginMethod("phone"); setPinState(""); setMessage(null); }}>{t("Login with Phone / RTR Account Number")}</button>
            </>
          ) : (
            <>
              <PhoneNumberField
                id="login-phone"
                countryCode={loginCountryCode}
                onCountryCodeChange={handleLoginCountryCodeChange}
                phone={loginPhone}
                onPhoneChange={handleLoginPhoneChange}
              />
              {loginHint && <button type="button" className="login-switch-account" onClick={switchLoginAccount}>{t("Not you? Switch account")}</button>}
              <button type="button" className="login-method-link" onClick={() => { setLoginMethod("email"); setPinState(""); setMessage(null); }}>{t("Login with Email")}</button>
            </>
          )}
          <label>{t("6-digit PIN")}
            <div className="pin-input-wrap">
              <input ref={pinInput} id="user-pin-code" name="user-pin-code" className="pin-input" type="password" autoComplete="new-password" inputMode="numeric" maxLength={6} value={pinState} disabled={lockoutSecondsLeft > 0} onKeyDown={(event) => { if (/^\d$/.test(event.key)) setIsUserTyping(true); }} onChange={(event) => { const pin = event.target.value.replace(/\D/g, "").slice(0, 6); setPinState(pin); if (pin.length === 6 && isUserTyping) { void submitLogin(pin); setIsUserTyping(false); } }} pattern="[0-9]{6}" required />
            </div>
          </label>
          {lockoutSecondsLeft > 0 && (
            <div className="login-lockout" role="alert">
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
                <span className="login-lockout-heading">
                  <LockKeyhole size={15} aria-hidden="true" />
                  {t("Too many incorrect PIN attempts")}
                </span>
                <span className="login-lockout-countdown">
                  {t("Try again in")} {String(Math.floor(lockoutSecondsLeft / 60)).padStart(2, "0")}:{String(lockoutSecondsLeft % 60).padStart(2, "0")}
                </span>
              </div>
              <p className="login-lockout-note">
                Your account is safe. For your security, login is temporarily paused after multiple incorrect PIN attempts. You will be able to log in again automatically once the countdown finishes.
              </p>
            </div>
          )}
          {message && <div className="auth-message" role="alert">{message}</div>}
          {busy && <div className="login-status" aria-live="polite">{t("Verifying secure PIN...")}</div>}
          <div style={{ background: "#13232c", border: "1px solid #213743", borderRadius: "10px", padding: "14px 18px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "16px", margin: "12px 0", boxSizing: "border-box" }}>
            <span style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <CheckCircle2 size={18} aria-hidden="true" style={{ color: "#4ade80", filter: "drop-shadow(0 0 6px rgba(74, 222, 128, 0.55))" }} />
              <span style={{ fontSize: "14px", fontWeight: 600, lineHeight: 1.35, color: "#4ade80" }}>{t("Encrypted node")}<br />{t("session")}</span>
            </span>
            <span style={{ fontSize: "13px", lineHeight: 1.35, textAlign: "left", color: "#8fa3b0" }}>{t("Protected by")}<br />Cloudflare</span>
          </div>
          <button className="primary-button auth-submit" type="submit" disabled={busy || !pinIsValid || lockoutSecondsLeft > 0 || (loginMethod === "email" ? !email.trim() : loginPhone.length < 7)}>{busy ? t("Verifying secure PIN...") : t("Log in")}</button>
        </form>
        <button type="button" className="auth-switch" onClick={() => { setMode("recovery"); setRecoveryVerification(false); setRecoveryCode(""); setRecoveryPassword(""); setMessage(null); setPinState(""); }}>{t("Forgot your PIN?")}</button>
        <button type="button" className="auth-switch" onClick={switchToSignup}>{t("Need an account? Sign up")}</button>
        {authLegalLinks}
      </div>
      {languagePickerModal}
    </main>
  );

  const isSignup = mode === "signup";
  const isRecovery = mode === "recovery";
  const canSubmit = Boolean(email.trim()) && (isSignup ? Boolean(fullName.trim() && dateOfBirth && pinsMatch && paymentPinsMatch && signupPhone.length >= 7 && signupPhone.length <= 15) : Boolean(dateOfBirth));

  return (
    <main className="app-shell auth-shell">
      <div className="auth-panel">
        <header className="auth-topbar">
          <img className="auth-topbar-logo" src="/logo.png" alt="RTR Network" />
          <button
            className="auth-language-pill"
            type="button"
            onClick={() => setLanguagePickerOpen(true)}
            aria-label={t("Choose a language")}
          >
            <Globe2 size={15} />
            <span>{selectedLanguage.englishName}</span>
            <ChevronRight size={14} />
          </button>
        </header>
        <span className="eyebrow">{t("SECURE NODE PLATFORM")}</span>
        <h1>{t(isRecovery ? "Recover your account" : "Create your account")}</h1>
        <p>{isRecovery ? "Verify your registered details to receive a secure password reset code." : "Create a secure account for your persistent node dashboard."}</p>
        <form autoComplete="off" onSubmit={submit}>
          {isSignup && <label>{t("Full name")}<input type="text" value={fullName} onChange={(event) => setFullName(event.target.value)} required autoComplete="off" /></label>}
          <label>{t("Email address")}<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required autoComplete={isSignup ? "off" : "email"} /></label>
          {isSignup && <PhoneNumberField
            id="signup-phone"
            countryCode={signupCountryCode}
            onCountryCodeChange={(code) => {
              signupCountryTouched.current = true;
              setSignupCountryCode(code);
            }}
            phone={signupPhone}
            onPhoneChange={setSignupPhone}
            helperNote="Your phone number is also your unique RTR Account Number for instant transfers."
          />}
          <label className="date-field">{t("Date of birth")}
            <div className="date-input-wrap">
              <input type="date" value={dateOfBirth} onChange={(event) => setDateOfBirth(event.target.value)} required />
              <button type="button" className="info-button" aria-label={t("Why we need your date of birth")} aria-expanded={showDobInfo} onClick={() => setShowDobInfo(!showDobInfo)}><Info size={15} /></button>
              {showDobInfo && <div className="dob-tooltip" role="tooltip"><strong>{t("Why we need your date of birth")}:</strong><span>Account recovery: verify your identity if you lose access.</span><span>Anti-hack protection: this helps prevent fraudulent reset requests.</span><span>Security lock: this information cannot be changed after registration.</span></div>}
            </div>
          </label>
          {isSignup && <>
            <label>{t("Create 6-digit PIN")}<div className="pin-input-wrap"><input type="password" value={pinState} onChange={(event) => setPinState(event.target.value.replace(/\D/g, "").slice(0, 6))} required inputMode="numeric" maxLength={6} pattern="[0-9]{6}" autoComplete="new-password" /></div></label>
            <label>{t("Confirm 6-digit PIN")}<div className="pin-input-wrap"><input type="password" value={confirmPin} onChange={(event) => setConfirmPin(event.target.value.replace(/\D/g, "").slice(0, 6))} required inputMode="numeric" maxLength={6} pattern="[0-9]{6}" autoComplete="new-password" /></div></label>
            {confirmPin && !pinsMatch && <div className="pin-error" role="alert">{t("PINs must match and contain exactly 6 digits.")}</div>}
            <div className="signup-payment-pin-section">
              <strong>{t("Payment Security")}</strong>
              <label>{t("Create 6-Digit Payment PIN")}<input type="password" inputMode="numeric" maxLength={6} pattern="[0-9]{6}" autoComplete="new-password" value={paymentPin} onChange={(event) => setPaymentPin(event.target.value.replace(/\D/g, "").slice(0, 6))} required /></label>
              <label>{t("Confirm 6-Digit Payment PIN")}<input type="password" inputMode="numeric" maxLength={6} pattern="[0-9]{6}" autoComplete="new-password" value={confirmPaymentPin} onChange={(event) => setConfirmPaymentPin(event.target.value.replace(/\D/g, "").slice(0, 6))} required /></label>
              {confirmPaymentPin && !paymentPinsMatch && <div className="pin-error" role="alert">{t("Payment PINs must match and contain exactly 6 digits.")}</div>}
            </div>
            <label>{t("Referral Code (Optional)")}<input type="text" value={referralCode} onChange={(event) => setReferralCode(event.target.value.toUpperCase())} disabled={referralLocked} maxLength={32} autoComplete="off" placeholder="e.g. RTR-1A2B3C4D" /></label>
            {referralLocked && <div className="referral-locked-note">{t("Referral applied from your invite link.")}</div>}
          </>}
          {message && <div className="auth-message" role="alert">{message}</div>}
          {isSignup && authLegalLinks}
          {isSignup && turnstileSiteKey && <div style={turnstileHiddenStyle} aria-hidden="true">
            <Turnstile
              id="rtr-signup-turnstile"
              ref={turnstileRef}
              siteKey={turnstileSiteKey}
              options={{
                theme: "dark",
                size: "invisible",
                execution: "render",
                retry: "never",
                refreshExpired: "manual",
                refreshTimeout: "manual",
              }}
              scriptOptions={{
                onError: () => console.warn("[Turnstile] Script failed to load; continuing without captcha"),
              }}
              onSuccess={handleCaptchaSuccess}
              onExpire={retryCaptcha}
              onError={handleCaptchaError}
              onTimeout={retryCaptcha}
            />
          </div>}
          <button className="primary-button auth-submit" type="submit" disabled={busy || !canSubmit}>{busy ? (securityCheckPending ? <><span className="loading-dots" aria-hidden="true"><i /><i /><i /></span>{t("Verifying security...")}</> : isRecovery ? t("Sending recovery code...") : t("Securing account...")) : isRecovery ? t("Send recovery code") : t("Create account")}</button>
          {isSignup && turnstileSiteKey && (
            <p style={{ margin: "10px 0 0", fontSize: "11px", color: "#8fa3b0", textAlign: "center", letterSpacing: "0.02em" }}>
              Protected by Cloudflare Turnstile
            </p>
          )}
        </form>
        <button type="button" className="auth-switch" onClick={() => { setMode("login"); setMessage(null); setShowDobInfo(false); }}>{t("Back to log in")}</button>
      </div>
      {languagePickerModal}
    </main>
  );
}

function MarketView({ market }: { market: MarketAsset[] }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [selectedAsset, setSelectedAsset] = useState<MarketAsset | null>(null);
  const [loading, setLoading] = useState(true);
  const [allTokens, setAllTokens] = useState<MarketAsset[]>([RTR_MARKET_ASSET]);
  const [visibleCount, setVisibleCount] = useState(50);
  const [searchResults, setSearchResults] = useState<MarketAsset[] | null>(null);
  const [comparedAddresses, setComparedAddresses] = useState<string[]>([]);
  const [quoteLoadingAddresses, setQuoteLoadingAddresses] = useState<string[]>([]);
  const [timeframe, setTimeframe] = useState<MarketTimeframe>("24h");
  const [quoteRefreshTick, setQuoteRefreshTick] = useState(0);
  const [chartState, setChartState] = useState<{
    key: string;
    points: MarketHistoryPoint[];
    loading: boolean;
    error: string | null;
  }>({ key: "", points: [], loading: false, error: null });
  const requestedQuoteAddresses = useRef(new Set<string>());
  const quoteCache = useRef(new Map<string, MarketQuote>());
  const drawerHistoryEntry = useRef(false);
  const { open } = useAppKit();

  useEffect(() => {
    try {
      const cached: unknown = JSON.parse(window.localStorage.getItem(MARKET_QUOTE_CACHE_KEY) ?? "null");
      if (!isRecord(cached)) return;
      for (const [address, value] of Object.entries(cached)) {
        if (isAddress(address) && isMarketQuote(value)) quoteCache.current.set(address.toLowerCase(), value);
      }
    } catch {
      // The persisted quote cache is optional; live market data remains authoritative.
    }
  }, []);

  useEffect(() => {
    const interval = window.setInterval(() => {
      requestedQuoteAddresses.current.clear();
      setQuoteRefreshTick((current) => current + 1);
    }, 30_000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const loadBaseMarketRegistry = async () => {
      try {
        const response = await fetch("https://tokens.1inch.io/v1.2/8453", {
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(`1inch token registry request failed: ${response.status}`);
        }

        const registry: unknown = await response.json();
        if (!isRecord(registry)) {
          throw new Error("1inch returned an invalid Base token registry.");
        }

        const registryTokens = Object.values(registry)
          .filter(isOneInchRegistryToken)
          .filter((token) =>
            isAddress(token.address) &&
            token.symbol.trim() !== "" &&
            token.decimals >= 0 &&
            token.decimals <= 255,
          );
        const verifiedEcosystem = buildMarketAssets(registryTokens, market, quoteCache.current);

        if (!controller.signal.aborted) {
          setAllTokens([RTR_MARKET_ASSET, ...verifiedEcosystem]);
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        console.error("Error setting up market view:", error);
        setAllTokens([
          RTR_MARKET_ASSET,
          ...buildCoreMarketAssets([], market, quoteCache.current),
        ]);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };

    void loadBaseMarketRegistry();
    return () => controller.abort();
  }, [market]);

  // Search filter with async debounce
  useEffect(() => {
    const searchTokens = async () => {
      if (!query.trim()) {
        setSearchResults(null);
        return;
      }

      const normalizedQuery = query.trim().toLowerCase();
      const filtered = allTokens.filter((token) =>
        token.symbol.toLowerCase().includes(normalizedQuery) ||
        token.name.toLowerCase().includes(normalizedQuery)
      );
      setSearchResults(filtered);
    };

    const timer = setTimeout(searchTokens, 300);
    return () => clearTimeout(timer);
  }, [query, allTokens]);

  // Load more tokens on scroll
  const loadMore = () => {
    setVisibleCount((prev) => prev + 50);
  };

  // Display tokens
  const displayTokens = searchResults ?? allTokens.slice(0, visibleCount);
  const quoteRequestAssets = displayTokens
    .filter((token) => token.symbol.toUpperCase() !== RTR_TOKEN_DETAILS.symbol && token.address && isAddress(token.address))
    .filter((token, index, assets) => assets.findIndex((asset) =>
      asset.address?.toLowerCase() === token.address?.toLowerCase()
    ) === index);
  const quoteRequestKey = [...new Set(quoteRequestAssets.map((token) => token.address!.toLowerCase()))].join(",");
  const quoteRequestDecimalKey = quoteRequestAssets
    .map((token) => `${token.address!.toLowerCase()}:${token.decimals ?? 18}`)
    .join(",");

  useEffect(() => {
    if (!quoteRequestKey) return;
    const addresses = quoteRequestKey.split(",").filter((address) => !requestedQuoteAddresses.current.has(address));
    if (addresses.length === 0) return;
    addresses.forEach((address) => requestedQuoteAddresses.current.add(address));
    setQuoteLoadingAddresses((current) => [...new Set([...current, ...addresses])]);
    const controller = new AbortController();

    const loadTokenQuotes = async () => {
      const quotes = new Map<string, MarketQuote>();

      try {
        const batches: string[][] = [];
        for (let index = 0; index < addresses.length; index += 30) {
          batches.push(addresses.slice(index, index + 30));
        }

        const decimalByAddress = new Map(quoteRequestDecimalKey.split(",").filter(Boolean).map((entry) => {
          const [address, decimals] = entry.split(":");
          return [address, decimals] as const;
        }));

        await Promise.all(batches.map(async (batch) => {
          const decimals = batch.map((address) => decimalByAddress.get(address) ?? "18").join(",");
          const response = await fetch(
            `/api/market/token-data?addresses=${batch.join(",")}&decimals=${decimals}`,
            { signal: controller.signal },
          );
          if (!response.ok) throw new Error(`Token quote request failed: ${response.status}`);
          const payload: unknown = await response.json();
          if (!isRecord(payload)) throw new Error("Token quote response was invalid.");

          for (const address of batch) {
            const quote = payload[address];
            if (!isRecord(quote)) continue;
            const numericField = (field: string) =>
              typeof quote[field] === "number" && Number.isFinite(quote[field]) ? quote[field] as number : null;
            quotes.set(address, {
              price: numericField("price"),
              change: numericField("change"),
              volume: numericField("volume"),
              marketCap: numericField("marketCap"),
              fdv: numericField("fdv"),
              totalSupply: typeof quote.totalSupply === "string" ? quote.totalSupply : null,
              circulatingSupply: typeof quote.circulatingSupply === "string" ? quote.circulatingSupply : null,
              pairAddress: typeof quote.pairAddress === "string" ? quote.pairAddress : undefined,
            });
          }
        }));

        if (controller.signal.aborted) return;
        setAllTokens((previous) => previous.map((token) => {
          const address = token.address?.toLowerCase();
          const quote = address ? quotes.get(address) : undefined;
          if (!address || !quote) return token;

          const cachedQuote = quoteCache.current.get(address);
          const mergedQuote = {
            price: quote.price ?? cachedQuote?.price ?? token.price,
            change: quote.change ?? cachedQuote?.change ?? token.change,
            volume: quote.volume ?? cachedQuote?.volume ?? token.volume ?? null,
            marketCap: quote.marketCap ?? cachedQuote?.marketCap ?? token.marketCap ?? null,
            fdv: quote.fdv ?? cachedQuote?.fdv ?? token.fdv ?? null,
            totalSupply: quote.totalSupply ?? cachedQuote?.totalSupply ?? token.totalSupply ?? null,
            circulatingSupply: quote.circulatingSupply ?? cachedQuote?.circulatingSupply ?? token.circulatingSupply ?? null,
            pairAddress: quote.pairAddress ?? cachedQuote?.pairAddress ?? token.pairAddress,
          };
          quoteCache.current.set(address, mergedQuote);
          return { ...token, ...mergedQuote };
        }));
        try {
          window.localStorage.setItem(
            MARKET_QUOTE_CACHE_KEY,
            JSON.stringify(Object.fromEntries(quoteCache.current)),
          );
        } catch {
          // A full or disabled storage area does not block the live quote update.
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          console.error("Unable to load live Base token quotes:", error);
        }
      } finally {
        setQuoteLoadingAddresses((current) => current.filter((address) => !addresses.includes(address)));
      }
    };

    void loadTokenQuotes();
    return () => controller.abort();
  }, [quoteRefreshTick, quoteRequestKey, quoteRequestDecimalKey]);

  const activeSelectedAsset = selectedAsset
    ? allTokens.find((token) => token.address?.toLowerCase() === selectedAsset.address?.toLowerCase()) ?? selectedAsset
    : null;
  const selectedTokenAddress = activeSelectedAsset?.address && isAddress(activeSelectedAsset.address)
    ? getAddress(activeSelectedAsset.address)
    : undefined;
  const selectedOnchainSupply = useReadContract({
    address: selectedTokenAddress,
    abi: totalSupplyAbi,
    functionName: "totalSupply",
    chainId: base.id,
    query: {
      enabled: Boolean(selectedTokenAddress && selectedTokenAddress.toLowerCase() !== RTR_TOKEN_DETAILS.address.toLowerCase()),
    },
  });
  const sortedTokens = [
    RTR_MARKET_ASSET,
    ...displayTokens.filter((token) => token.symbol.toUpperCase() !== RTR_TOKEN_DETAILS.symbol),
  ];
  const chartKey = activeSelectedAsset?.pairAddress
    ? `${activeSelectedAsset.pairAddress}:${timeframe}`
    : "";
  const comparedAssets = comparedAddresses
    .map((address) => allTokens.find((token) => token.address?.toLowerCase() === address))
    .filter((token): token is MarketAsset => Boolean(token));
  const isQuoteLoading = (asset: MarketAsset) =>
    Boolean(asset.address && quoteLoadingAddresses.includes(asset.address.toLowerCase()));
  const selectedQuoteLoading = activeSelectedAsset ? isQuoteLoading(activeSelectedAsset) : false;
  const isAssetDrawerOpen = activeSelectedAsset !== null;
  const marketGridStyle = {
    display: "grid",
    gridTemplateColumns: "0.8fr 2.5fr 1.5fr 1.2fr",
    width: "100%",
    alignItems: "center",
  } as const;

  useEffect(() => {
    if (!isAssetDrawerOpen) return;

    const historyState = window.history.state;
    if (!isRecord(historyState) || historyState.rtrMarketAssetDrawer !== true) {
      window.history.pushState(
        { ...(isRecord(historyState) ? historyState : {}), rtrMarketAssetDrawer: true },
        "",
        window.location.href,
      );
    }
    drawerHistoryEntry.current = true;

    const handlePopState = () => {
      drawerHistoryEntry.current = false;
      setSelectedAsset(null);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (drawerHistoryEntry.current) {
        drawerHistoryEntry.current = false;
        window.history.back();
      } else {
        setSelectedAsset(null);
      }
    };

    window.addEventListener("popstate", handlePopState);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("popstate", handlePopState);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isAssetDrawerOpen]);

  const closeAssetDrawer = () => {
    if (drawerHistoryEntry.current) {
      drawerHistoryEntry.current = false;
      window.history.back();
      return;
    }
    setSelectedAsset(null);
  };

  useEffect(() => {
    if (!chartKey || !activeSelectedAsset?.pairAddress) return;
    const controller = new AbortController();
    let active = true;

    const loadHistory = async () => {
      setChartState({ key: chartKey, points: [], loading: true, error: null });
      try {
        const response = await fetch(
          `/api/market/token-history?pair=${activeSelectedAsset.pairAddress}&timeframe=${timeframe}`,
          { signal: controller.signal },
        );
        if (!response.ok) throw new Error("Price history is unavailable.");
        const payload: unknown = await response.json();
        const rawPoints = isRecord(payload) && Array.isArray(payload.points) ? payload.points : null;
        if (!rawPoints) throw new Error("Price history response was invalid.");

        const points = rawPoints.flatMap((point) => {
          if (!isRecord(point) || typeof point.timestamp !== "number" || typeof point.price !== "number") return [];
          return Number.isFinite(point.timestamp) && Number.isFinite(point.price)
            ? [{ timestamp: point.timestamp, price: point.price }]
            : [];
        });
        if (active) setChartState({ key: chartKey, points, loading: false, error: null });
      } catch (error) {
        if (active && !controller.signal.aborted) {
          setChartState({
            key: chartKey,
            points: [],
            loading: false,
            error: error instanceof Error ? error.message : "Price history is unavailable.",
          });
        }
      }
    };

    void loadHistory();
    return () => {
      active = false;
      controller.abort();
    };
  }, [activeSelectedAsset?.pairAddress, chartKey, timeframe]);

  const isCompared = Boolean(activeSelectedAsset?.address && comparedAddresses.includes(activeSelectedAsset.address.toLowerCase()));
  const chartData = chartState.key === chartKey ? chartState.points : [];
  const chartLoading = Boolean(chartKey && chartState.key !== chartKey) || (chartState.key === chartKey && chartState.loading);
  const chartError = chartState.key === chartKey ? chartState.error : null;
  const formatUsdStat = (value: number | null | undefined) => typeof value !== "number" || !Number.isFinite(value)
    ? null
    : `$${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
  const formatSupply = (value: string | null | undefined) => {
    if (typeof value !== "string" || value.trim() === "") return null;
    const match = value.replaceAll(",", "").match(/^(\d+)(?:\.(\d+))?$/);
    if (!match) return value;

    let whole = match[1].replace(/^0+(?=\d)/, "");
    const fraction = match[2] ?? "";
    let hundredths = Number(fraction.padEnd(2, "0").slice(0, 2));
    if (Number(fraction[2] ?? "0") >= 5) hundredths += 1;
    if (hundredths === 100) {
      hundredths = 0;
      const digits = whole.split("");
      let carry = true;
      for (let index = digits.length - 1; index >= 0 && carry; index -= 1) {
        const digit = Number(digits[index]) + 1;
        digits[index] = String(digit % 10);
        carry = digit === 10;
      }
      whole = `${carry ? "1" : ""}${digits.join("")}`;
    }

    const groupedWhole = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    const formattedFraction = String(hundredths).padStart(2, "0").replace(/0+$/, "");
    return formattedFraction ? `${groupedWhole}.${formattedFraction}` : groupedWhole;
  };
  const onchainSupplyValue = activeSelectedAsset && typeof selectedOnchainSupply.data === "bigint"
    ? formatUnits(selectedOnchainSupply.data, activeSelectedAsset.decimals ?? 18)
    : null;
  const circulatingSupply = formatSupply(activeSelectedAsset?.circulatingSupply);
  const totalSupply = onchainSupplyValue ?? formatSupply(activeSelectedAsset?.totalSupply);
  const supplyFallbackLabel = selectedOnchainSupply.isPending
    ? "Syncing On-Chain..."
    : selectedOnchainSupply.isError ? "Supply unavailable" : "Syncing On-Chain...";
  const formatDetailedPrice = (value: number | null | undefined) => typeof value !== "number" || !Number.isFinite(value)
    ? "Price unavailable"
    : `$${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 8 })}`;
  const hasSelectedChange = typeof activeSelectedAsset?.change === "number" && Number.isFinite(activeSelectedAsset.change);
  const selectedStats = activeSelectedAsset ? [
    { label: "Market Cap", value: formatUsdStat(activeSelectedAsset.marketCap) },
    { label: "24h Trading Volume", value: formatUsdStat(activeSelectedAsset.volume) },
    { label: "Fully Diluted Valuation", value: formatUsdStat(activeSelectedAsset.fdv) },
  ].filter((stat) => stat.value !== null || selectedQuoteLoading) : [];

  return <div className="market-view">
    <div className="page-intro"><span className="eyebrow">{t("BASE ECOSYSTEM")}</span><h2>{t("Market monitor")}</h2><p>Live spot prices and real-time movement across the RTR ecosystem.</p></div>
    <label className="market-search"><Search size={17} aria-hidden="true" /><span className="sr-only">{t("Search market assets")}</span><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("Search by symbol or name")} /></label>
    <div className="w-full bg-[#0d1527]/60 border border-slate-800/80 rounded-2xl overflow-hidden shadow-xl mt-4" aria-label={t("Base ecosystem market monitor")}>
      <div className="gap-2 px-5 py-4 text-[11px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-800/80 bg-[#0d1527]" style={marketGridStyle}>
        <div className="text-left">{t("# TREND")}</div>
        <div className="text-left">{t("ASSET")}</div>
        <div className="text-right">{t("SPOT PRICE")}</div>
        <div className="text-right">{t("LIVE CHANGE")}</div>
      </div>
      <div className="divide-y divide-slate-800/40 max-h-[500px] overflow-y-auto custom-scrollbar">
        {loading ? (
          <div className="px-5 py-8 text-center text-sm text-slate-400">{t("Loading assets...")}</div>
        ) : (
          <>
            {sortedTokens.map((asset, index) => {
              const isRTR = asset.symbol.toUpperCase() === RTR_TOKEN_DETAILS.symbol;
              const isSelected = activeSelectedAsset?.address?.toLowerCase() === asset.address?.toLowerCase();
              const hasChange = typeof asset.change === "number" && Number.isFinite(asset.change);
              const changeIsPositive = (asset.change ?? 0) >= 0;

              return (
                <div
                  key={asset.address || index}
                  onClick={() => setSelectedAsset(asset)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") setSelectedAsset(asset);
                  }}
                  role="button"
                  tabIndex={0}
                  aria-label={`View ${asset.name} (${asset.symbol}) details`}
                  className={`gap-2 px-5 py-4 text-xs cursor-pointer transition-all duration-150 ${
                    isSelected ? "bg-blue-500/5 border-l-2 border-blue-500" : "hover:bg-[#121c33]/50"
                  }`}
                  style={marketGridStyle}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-bold text-slate-500 font-mono">{index + 1}</span>
                    {hasChange && (
                      (asset.change ?? 0) >= 0
                        ? <TrendingUp size={14} className="shrink-0 text-emerald-400" aria-label={t("Trending up")} />
                        : <ArrowDown size={14} className="shrink-0 text-rose-400" aria-label={t("Trending down")} />
                    )}
                    {isRTR && (
                      <span className="bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-1.5 py-0.5 rounded-[4px] text-[9px] font-extrabold uppercase tracking-wide">
                        {t("Featured")}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 min-w-0">
                    <MarketTokenLogo asset={asset} />
                    <div className="min-w-0 truncate">
                      <span className="font-bold block text-slate-100 tracking-wide uppercase font-mono">{asset.symbol}</span>
                      {!isRTR && <span className="text-[10px] text-slate-400 block font-medium truncate">{asset.name}</span>}
                    </div>
                  </div>
                  <div className="text-right font-bold text-slate-200 font-mono">
                    {typeof asset.price !== "number" || !Number.isFinite(asset.price)
                      ? isQuoteLoading(asset) ? "Loading..." : "—"
                      : formatMarketPrice(asset)}
                  </div>
                  <div className={`text-right font-bold font-mono ${
                    changeIsPositive ? "text-emerald-400" : "text-rose-400"
                  }`}>
                    {hasChange ? (
                      <>
                        {changeIsPositive ? "▲ +" : "▼ "}
                        {Math.abs(asset.change ?? 0).toFixed(2)}%
                      </>
                    ) : (
                      <span className="text-slate-500">{isQuoteLoading(asset) ? "Loading..." : "—"}</span>
                    )}
                  </div>
                </div>
              );
            })}
            {visibleCount < allTokens.length && !searchResults && (
              <button className="load-more-button w-full" onClick={loadMore}>{t("Load More Assets")}</button>
            )}
          </>
        )}
      </div>
    </div>
    {activeSelectedAsset && (
      <div className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/75 p-0 backdrop-blur-sm sm:items-center sm:p-5" onClick={closeAssetDrawer}>
        <section
          aria-label={`${activeSelectedAsset.name} asset details`}
          aria-modal="true"
          className="max-h-[94vh] w-full max-w-3xl overflow-y-auto rounded-t-3xl border border-slate-700/80 bg-[#0b1220] p-5 text-slate-100 shadow-2xl sm:rounded-3xl sm:p-7"
          onClick={(event) => event.stopPropagation()}
          role="dialog"
        >
          <div className="mb-6 flex items-start justify-between gap-4">
            <div className="flex min-w-0 items-center gap-4">
              <button
                type="button"
                className="rounded-xl border border-slate-700 p-2 text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
                onClick={closeAssetDrawer}
                aria-label={t("Back to market list")}
              >
                <ArrowLeft size={20} />
              </button>
              <MarketTokenLogo asset={activeSelectedAsset} large />
              <div className="min-w-0">
                <span className="text-xs font-bold uppercase tracking-[0.18em] text-blue-300">{t("Base asset")}</span>
                <h2 className="truncate text-xl font-bold text-white sm:text-2xl">{activeSelectedAsset.name}</h2>
                <span className="font-mono text-sm font-semibold text-slate-400">{activeSelectedAsset.symbol}</span>
              </div>
            </div>
            <button type="button" className="rounded-xl border border-slate-700 p-2 text-slate-300 hover:bg-slate-800" onClick={closeAssetDrawer} aria-label={t("Close asset details")}>
              <X size={20} />
            </button>
          </div>

          <div className="mb-6 flex flex-wrap items-end gap-x-4 gap-y-2">
            <strong className="font-mono text-3xl font-bold tracking-tight text-white sm:text-4xl">
              {typeof activeSelectedAsset.price !== "number" && selectedQuoteLoading ? "Loading..." : formatDetailedPrice(activeSelectedAsset.price)}
            </strong>
            <span className={`mb-1 rounded-lg px-2.5 py-1 text-sm font-bold ${
              (activeSelectedAsset.change ?? 0) >= 0
                ? "bg-emerald-500/10 text-emerald-400"
                : "bg-rose-500/10 text-rose-400"
            }`}>
              {!hasSelectedChange
                ? selectedQuoteLoading ? "Loading 24h change..." : "24h change unavailable"
                : `${(activeSelectedAsset.change ?? 0) >= 0 ? "+" : ""}${(activeSelectedAsset.change ?? 0).toFixed(2)}% (24h)`}
            </span>
          </div>

          {(selectedStats.length > 0 || selectedQuoteLoading) && (
            <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {selectedStats.map((stat) => (
                <div key={stat.label} className="rounded-2xl border border-slate-800 bg-[#101a2d] p-4">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-400">{t(stat.label)}</span>
                  <strong className="mt-2 block font-mono text-lg text-white">
                    {stat.value ?? "Data loading..."}
                  </strong>
                </div>
              ))}
            </div>
          )}
          <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-slate-800 bg-[#101a2d] p-4">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-400">{t("Circulating Supply")}</span>
              <strong className="mt-2 block font-mono text-lg text-white">
                {formatSupply(circulatingSupply) ?? supplyFallbackLabel}
              </strong>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-[#101a2d] p-4">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-400">{t("Total Supply")}</span>
              <strong className="mt-2 block font-mono text-lg text-white">
                {formatSupply(totalSupply) ?? supplyFallbackLabel}
              </strong>
            </div>
          </div>

          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-200"><BarChart3 size={16} className="text-blue-300" /> {t("Price performance")}</div>
            <div className="flex gap-1 rounded-xl border border-slate-800 bg-[#101a2d] p-1" aria-label={t("Chart timeframe")}>
              {(["1h", "24h", "7d", "30d", "1y"] as const).map((period) => (
                <button
                  key={period}
                  type="button"
                  aria-pressed={timeframe === period}
                  onClick={() => setTimeframe(period)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors ${
                    timeframe === period ? "bg-blue-500 text-white" : "text-slate-400 hover:text-white"
                  }`}
                >
                  {period}
                </button>
              ))}
            </div>
          </div>

          <div className="mb-6 h-56 rounded-2xl border border-slate-800 bg-[#101a2d]/70 p-3">
            {chartLoading || selectedQuoteLoading && !chartKey ? (
              <div className="flex h-full items-center justify-center text-sm text-slate-400">Loading price history...</div>
            ) : chartKey && chartData.length > 1 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                  <defs>
                    <linearGradient id="market-detail-gradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#3b82f6" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#243149" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="timestamp"
                    tickFormatter={(value: number) => new Date(value * 1000).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                    tick={{ fill: "#94a3b8", fontSize: 10 }}
                    axisLine={false}
                    tickLine={false}
                    minTickGap={24}
                  />
                  <YAxis
                    domain={["auto", "auto"]}
                    tickFormatter={(value: number) => `$${Number(value).toLocaleString(undefined, { maximumFractionDigits: 4 })}`}
                    tick={{ fill: "#94a3b8", fontSize: 10 }}
                    axisLine={false}
                    tickLine={false}
                    width={72}
                  />
                  <Tooltip
                    contentStyle={{ background: "#0b1220", border: "1px solid #334155", borderRadius: 12 }}
                    labelFormatter={(value) => new Date(Number(value) * 1000).toLocaleString()}
                    formatter={(value) => [formatDetailedPrice(typeof value === "number" ? value : Number(value)), "Price"]}
                  />
                  <Area type="monotone" dataKey="price" stroke="#60a5fa" strokeWidth={2} fill="url(#market-detail-gradient)" isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-2 px-5 text-center text-sm text-slate-400">
                <span>{chartError ?? (chartKey ? "Price history is not available for this asset yet." : "A live trading pair is not available for this asset.")}</span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3">
            <button
              type="button"
              className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-slate-600 bg-[#101a2d] px-5 py-3 text-sm font-bold text-slate-100 transition-colors hover:border-blue-400 hover:bg-[#16243d]"
              onClick={() => {
                const address = activeSelectedAsset.address?.toLowerCase();
                if (!address) return;
                setComparedAddresses((current) => current.includes(address)
                  ? current.filter((item) => item !== address)
                  : current.length < 4 ? [...current, address] : current);
              }}
            >
              <BarChart3 size={17} /> {isCompared ? "Remove from Compare" : "Compare"}
            </button>
          </div>
          {comparedAssets.length > 0 && (
            <div className="mt-4 rounded-xl border border-slate-800 bg-[#101a2d] p-3">
              <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">Comparison watchlist · up to 4 assets</div>
              <div className="flex flex-wrap gap-2">
                {comparedAssets.map((asset) => (
                  <span key={asset.address} className="rounded-lg border border-slate-700 bg-[#0b1220] px-2.5 py-1.5 text-xs font-semibold text-slate-200">
                    {asset.symbol} <span className="ml-1 font-mono text-slate-400">{formatDetailedPrice(asset.price)}</span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    )}
  </div>;
}

function PlaceholderView({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) { const { t } = useTranslation(); return <div className="placeholder-view"><div className="placeholder-icon">{icon}</div><span className="eyebrow">{t("COMING ONLINE")}</span><h2>{title}</h2><p>{text}</p><button className="primary-button">{t("View protocol status")} <ArrowUpRight size={16} /></button></div>; }

function NavItem({ icon, label, active, onClick }: { icon: React.ReactNode; label: string; active: boolean; onClick: () => void }) {
  const { t } = useTranslation();
  return <button className={active ? "nav-item active" : "nav-item"} onClick={onClick}>{icon}<span>{t(label)}</span></button>;
}
