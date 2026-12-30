"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { encode as encodeMsgpack } from "@msgpack/msgpack";
import {
  useAccount,
  useReadContract,
  useSignTypedData,
  useSwitchChain,
  useWriteContract,
} from "wagmi";
import { arbitrum } from "wagmi/chains";
import { useAppKit, useAppKitAccount } from "@reown/appkit/react";
import {
  concat,
  getAddress,
  isAddress,
  keccak256,
  parseUnits,
  zeroAddress,
  type Address,
  type Hex,
} from "viem";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  Info,
  LoaderCircle,
  Lock,
  ShieldCheck,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import CustomSwapModal from "@/components/CustomSwapModal";
import { createProfileTransaction } from "@/lib/profile-transactions";
import { usePaymentPin } from "@/components/PaymentPinProvider";
import { resolveProfileWalletAddress } from "@/lib/profile-wallet";

interface VaultStrategist {
  id: string;
  name: string;
  vaultAddress: string;
  leader: string;
  tvl: number;
  apr: number;
  winRate30d: number;
  pnl30d: number;
  maxDrawdown: number;
  badge: string;
}

interface VaultEquity {
  vaultAddress: string;
  equityUsd: number;
  lockedUntil: number | null;
  name?: string;
}

type Tab = "strategists" | "copies";
type View = "list" | "config" | "confirm";

const ARBITRUM_CHAIN_ID = arbitrum.id;
const ARBITRUM_USDC = "0xaf88d065e77c8cC2239327C5EDb3A432268e5831" as Address;
const HL_BRIDGE2 = "0x2Df1c51E09aECF9cacB7bc98cB1742757f163dF7" as Address;
const HL_INFO_URL = "https://api.hyperliquid.xyz/info";
const HL_EXCHANGE_URL = "https://api.hyperliquid.xyz/exchange";
const MIN_ALLOCATION_USDC = 50;

const ALLOCATION_PRESETS = [50, 100, 250, 500];

const usdcAbi = [
  {
    inputs: [{ name: "owner", type: "address" }],
    name: "balanceOf",
    outputs: [{ name: "", type: "uint256" }],
    stateMutability: "view",
    type: "function",
  },
  {
    inputs: [
      { name: "spender", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    name: "approve",
    outputs: [{ name: "", type: "bool" }],
    stateMutability: "nonpayable",
    type: "function",
  },
] as const;

function formatUsdc(value: number) {
  return `$${value.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
}

function shortAddress(address: string) {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

// --- Hyperliquid L1 vaultTransfer signing ---------------------------------
// vaultTransfer is an L1 action: msgpack(action) + nonce + vaultAddress flag
// is hashed, and the resulting connectionId is signed as Exchange/Agent
// EIP-712 typed data (phantom agent), per the official Python SDK.

function nonceToBytes8(nonce: number): Hex {
  const hex = nonce.toString(16).padStart(16, "0");
  return `0x${hex}` as Hex;
}

function vaultTransferActionHash(
  action: Record<string, unknown>,
  nonce: number,
): Hex {
  const packed = encodeMsgpack(action);
  const parts: Uint8Array[] = [packed, hexToBytes(nonceToBytes8(nonce)), new Uint8Array([0x00])];
  return keccak256(concat(parts));
}

function hexToBytes(hex: Hex): Uint8Array {
  const clean = hex.slice(2);
  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function buildVaultTransferAction(
  vaultAddress: string,
  isDeposit: boolean,
  usd: number,
) {
  return {
    type: "vaultTransfer",
    vaultAddress,
    isDeposit,
    usd,
  };
}

const AGENT_TYPES = {
  Agent: [
    { name: "source", type: "string" },
    { name: "connectionId", type: "bytes32" },
  ],
  EIP712Domain: [
    { name: "name", type: "string" },
    { name: "version", type: "string" },
    { name: "chainId", type: "uint256" },
    { name: "verifyingContract", type: "address" },
  ],
} as const;

type SignTypedDataFn = (args: {
  domain: Record<string, unknown>;
  types: Record<string, unknown>;
  primaryType: string;
  message: Record<string, unknown>;
}) => Promise<Hex>;

async function submitVaultTransfer(
  signTypedDataAsync: SignTypedDataFn,
  vaultAddress: string,
  isDeposit: boolean,
  usd: number,
) {
  const nonce = Date.now();
  const action = buildVaultTransferAction(vaultAddress, isDeposit, usd);
  const connectionId = vaultTransferActionHash(action, nonce);
  const signatureHex = await signTypedDataAsync({
    domain: {
      name: "Exchange",
      version: "1",
      chainId: 1337,
      verifyingContract: zeroAddress,
    },
    types: AGENT_TYPES,
    primaryType: "Agent",
    message: { source: "a", connectionId },
  });
  const sig = signatureHex.slice(2);
  const r = `0x${sig.slice(0, 64)}` as Hex;
  const s = `0x${sig.slice(64, 128)}` as Hex;
  const v = parseInt(sig.slice(128, 130), 16);
  const response = await fetch(HL_EXCHANGE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action,
      nonce,
      signature: { r, s, v },
    }),
  });
  const body = (await response.json().catch(() => null)) as
    | { status?: string; response?: { type?: string }; [key: string]: unknown }
    | null;
  if (!response.ok || body?.status !== "ok") {
    throw new Error(
      typeof body === "object" && body !== null && "response" in body
        ? JSON.stringify(body.response)
        : "Hyperliquid rejected the vault transfer.",
    );
  }
  return body;
}

async function fetchVaultEquities(user: string): Promise<VaultEquity[]> {
  const response = await fetch(HL_INFO_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ type: "userVaultEquities", user }),
    cache: "no-store",
  });
  if (!response.ok) throw new Error("Unable to load vault positions.");
  const data = (await response.json()) as
    | Record<string, { equity?: number | string; lockedUntil?: number }>
    | Array<{ vaultAddress?: string; equity?: number | string; lockedUntil?: number }>
    | null;
  const entries: VaultEquity[] = [];
  if (Array.isArray(data)) {
    for (const row of data) {
      if (!row?.vaultAddress) continue;
      const equity = Number(row.equity ?? 0);
      if (!Number.isFinite(equity) || equity <= 0) continue;
      entries.push({
        vaultAddress: row.vaultAddress,
        equityUsd: equity,
        lockedUntil: typeof row.lockedUntil === "number" ? row.lockedUntil : null,
      });
    }
  } else if (data && typeof data === "object") {
    for (const [vaultAddress, row] of Object.entries(data)) {
      const equity = Number(row?.equity ?? 0);
      if (!Number.isFinite(equity) || equity <= 0) continue;
      entries.push({
        vaultAddress,
        equityUsd: equity,
        lockedUntil: typeof row?.lockedUntil === "number" ? row.lockedUntil : null,
      });
    }
  }
  return entries;
}

export default function TradingDesk() {
  const { requirePaymentPin } = usePaymentPin();
  const { address, chainId } = useAccount();
  const { address: appKitAddress } = useAppKitAccount();
  const { open } = useAppKit();
  const { switchChainAsync, isPending: isSwitchingChain } = useSwitchChain();
  const { writeContractAsync, isPending: isApproving } = useWriteContract();
  const { signTypedDataAsync } = useSignTypedData();
  const queryClient = useQueryClient();

  const connectedAddress =
    address ?? (appKitAddress && isAddress(appKitAddress) ? getAddress(appKitAddress) : null);
  // Resolve the permanent profile wallet so mobile page loads recognize the
  // user's saved 0x… address even before wagmi finishes initializing.
  const [profileWallet, setProfileWallet] = useState<Address | null>(null);
  useEffect(() => {
    let active = true;
    resolveProfileWalletAddress(appKitAddress ?? undefined)
      .then((resolved) => {
        if (active) setProfileWallet(resolved);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [appKitAddress]);
  const walletAddress = connectedAddress ?? profileWallet;
  const walletConnected = Boolean(walletAddress);

  const [tab, setTab] = useState<Tab>("strategists");
  const [view, setView] = useState<View>("list");
  const [selected, setSelected] = useState<VaultStrategist | null>(null);
  const [allocation, setAllocation] = useState("100");
  const [showSwap, setShowSwap] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [executionStep, setExecutionStep] = useState("");
  const [actionError, setActionError] = useState("");
  const [lastTxHash, setLastTxHash] = useState("");

  const leadersQuery = useQuery({
    queryKey: ["trading-vaults"],
    queryFn: async () => {
      const response = await fetch("/api/trading/leaders", { cache: "no-store" });
      if (!response.ok) throw new Error("Unable to load live vaults.");
      const data = (await response.json()) as { strategists?: VaultStrategist[] };
      return Array.isArray(data.strategists) ? data.strategists : [];
    },
    staleTime: 60_000,
  });

  const vaults = leadersQuery.data ?? [];

  const usdcBalance = useReadContract({
    address: ARBITRUM_USDC,
    abi: usdcAbi,
    functionName: "balanceOf",
    args: walletAddress ? [walletAddress] : undefined,
    chainId: ARBITRUM_CHAIN_ID,
    query: { enabled: Boolean(walletAddress), refetchInterval: 15_000 },
  });
  const usdcBalanceFormatted =
    typeof usdcBalance.data === "bigint" ? Number(usdcBalance.data) / 1e6 : undefined;

  const equitiesQuery = useQuery({
    queryKey: ["hl-vault-equities", walletAddress?.toLowerCase()],
    queryFn: () => fetchVaultEquities(walletAddress as string),
    enabled: Boolean(walletAddress),
    refetchInterval: 30_000,
  });
  const equities = equitiesQuery.data ?? [];

  const allocationValue = useMemo(() => {
    const parsed = Number(allocation);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }, [allocation]);

  const vaultName = (vaultAddress: string) =>
    vaults.find((vault) => vault.vaultAddress.toLowerCase() === vaultAddress.toLowerCase())?.name ??
    shortAddress(vaultAddress);

  const backButton = (
    <button
      aria-label="Go back"
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#1e293b] bg-[#16223f] text-slate-300 transition-colors hover:border-[#3b82f6] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3b82f6]"
      onClick={() => {
        if (view === "confirm" && selected) setView("config");
        else if (view === "config") setView("list");
        else setTab(tab === "strategists" ? "copies" : "strategists");
      }}
      type="button"
    >
      <ArrowLeft aria-hidden="true" size={19} />
    </button>
  );

  const openConfig = (vault: VaultStrategist) => {
    setSelected(vault);
    setAllocation(String(Math.max(MIN_ALLOCATION_USDC, 100)));
    setView("config");
    setActionError("");
  };

  const ensureArbitrum = async () => {
    if (chainId !== ARBITRUM_CHAIN_ID) {
      await switchChainAsync({ chainId: ARBITRUM_CHAIN_ID });
    }
  };

  const executeDeposit = async (_paymentPin: string) => {
    if (!selected || !walletAddress || allocationValue <= 0) return;
    setExecuting(true);
    setActionError("");
    setLastTxHash("");
    try {
      setExecutionStep("Switching to Arbitrum…");
      await ensureArbitrum();

      setExecutionStep("Approving exact USDC amount…");
      const approveHash = await writeContractAsync({
        address: ARBITRUM_USDC,
        abi: usdcAbi,
        functionName: "approve",
        args: [HL_BRIDGE2, parseUnits(allocationValue.toFixed(6), 6)],
        chainId: ARBITRUM_CHAIN_ID,
      });
      setLastTxHash(approveHash);

      setExecutionStep("Signing vault authorization…");
      await submitVaultTransfer(
        signTypedDataAsync as unknown as SignTypedDataFn,
        selected.vaultAddress,
        true,
        allocationValue,
      );

      await createProfileTransaction({
        transactionType: "deposit",
        status: "pending",
        platform: "Native",
      }).catch(() => {});

      setView("list");
      setTab("copies");
      setSelected(null);
      void queryClient.invalidateQueries({ queryKey: ["hl-vault-equities"] });
      void usdcBalance.refetch();
    } catch (error) {
      console.error("Vault deposit failed:", error);
      setActionError(error instanceof Error ? error.message : "Vault deposit failed. Please try again.");
    } finally {
      setExecuting(false);
      setExecutionStep("");
    }
  };

  const executeWithdrawal = async (vaultAddress: string, equityUsd: number, _paymentPin: string) => {
    if (!walletAddress || equityUsd <= 0) return;
    setExecuting(true);
    setActionError("");
    try {
      setExecutionStep("Signing withdrawal…");
      await submitVaultTransfer(
        signTypedDataAsync as unknown as SignTypedDataFn,
        vaultAddress,
        false,
        equityUsd,
      );
      await createProfileTransaction({
        transactionType: "withdrawal",
        status: "pending",
        platform: "Native",
      }).catch(() => {});
      void queryClient.invalidateQueries({ queryKey: ["hl-vault-equities"] });
    } catch (error) {
      console.error("Vault withdrawal failed:", error);
      setActionError(error instanceof Error ? error.message : "Withdrawal failed. Please try again.");
    } finally {
      setExecuting(false);
      setExecutionStep("");
    }
  };

  const headerTitle =
    view === "config"
      ? "Configure allocation"
      : view === "confirm"
        ? "Authorize deposit"
        : tab === "strategists"
          ? "Live Vault Strategies"
          : "Vault Positions";

  const insufficientUsdc =
    usdcBalanceFormatted !== undefined && allocationValue > usdcBalanceFormatted;

  return (
    <div className="w-full">
      {showSwap && walletAddress && (
        <CustomSwapModal activeWalletAddress={walletAddress} onClose={() => setShowSwap(false)} />
      )}

      {/* Top bar */}
      <div className="mb-5 flex items-center gap-3">
        {view !== "list" && backButton}
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-400">
            Hyperliquid Vaults · Arbitrum USDC · Non-Custodial
          </p>
          <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">{headerTitle}</h2>
        </div>
        {walletConnected && (
          <span className="flex shrink-0 items-center gap-1.5 rounded-lg border border-[#1e293b] bg-[#16223f] px-2.5 py-1.5 text-[11px] font-semibold text-[#94a3b8]">
            <Wallet aria-hidden="true" size={12} className="text-blue-400" />
            {usdcBalanceFormatted !== undefined ? formatUsdc(usdcBalanceFormatted) : "…"} USDC
          </span>
        )}
      </div>

      {view === "list" && (
        <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl border border-[#1e293b] bg-[#16223f] p-1">
          {(
            [
              { id: "strategists" as Tab, label: `Vaults (${leadersQuery.isLoading ? "…" : vaults.length})` },
              { id: "copies" as Tab, label: `Positions (${equities.length})` },
            ]
          ).map((item) => (
            <button
              className={`rounded-lg px-3 py-2 text-xs font-bold transition-colors ${tab === item.id ? "bg-[#3b82f6] text-white" : "text-[#94a3b8] hover:text-white"}`}
              key={item.id}
              onClick={() => setTab(item.id)}
              type="button"
            >
              {item.label}
            </button>
          ))}
        </div>
      )}

      {/* Transparency notice */}
      {view === "list" && (
        <div className="mb-4 rounded-2xl border border-blue-400/20 bg-blue-400/10 p-4">
          <p className="flex items-start gap-2 text-xs leading-5 text-blue-100">
            <Info aria-hidden="true" className="mt-0.5 shrink-0" size={14} />
            <span>
              Deposits settle as <span className="font-semibold">Arbitrum USDC</span> to Hyperliquid&apos;s
              audited vault bridge. Vault equity is subject to Hyperliquid&apos;s standard{" "}
              <span className="font-semibold">~4-day lockup</span> before withdrawal, and all positions
              carry market risk. RTR Network never takes custody of your funds.
            </span>
          </p>
        </div>
      )}

      {/* Vault cards */}
      {view === "list" && tab === "strategists" && (
        <div className="space-y-3">
          {leadersQuery.isLoading && (
            <div className="flex items-center justify-center gap-2 rounded-2xl border border-[#1e293b] bg-[#16223f] py-10 text-sm text-[#94a3b8]">
              <LoaderCircle aria-hidden="true" className="animate-spin" size={16} />
              Loading live Hyperliquid vaults…
            </div>
          )}
          {leadersQuery.isError && (
            <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300" role="alert">
              {leadersQuery.error instanceof Error ? leadersQuery.error.message : "Unable to load vaults."}
            </div>
          )}
          {!leadersQuery.isLoading && !leadersQuery.isError && vaults.length === 0 && (
            <div className="rounded-2xl border border-[#1e293b] bg-[#16223f] p-6 text-center text-sm text-[#94a3b8]">
              No eligible vaults right now. Please check back shortly.
            </div>
          )}
          {vaults.map((vault) => {
            return (
              <article
                className="rounded-2xl border border-[#1e293b] bg-[#16223f] p-4 transition-colors hover:border-[#3b82f6]/50"
                key={vault.id}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="truncate text-sm font-bold text-white">{vault.name}</h3>
                      <span className="flex shrink-0 items-center gap-1 rounded-md border border-emerald-400/30 bg-emerald-400/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                        <BadgeCheck aria-hidden="true" size={11} />
                        {vault.badge}
                      </span>
                    </div>
                    <p className="mt-0.5 font-mono text-[11px] text-[#64748b]">
                      Leader {shortAddress(vault.leader)} · Vault {shortAddress(vault.vaultAddress)}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-lg border border-[#1e293b] bg-[#0d1527] px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-[#94a3b8]">
                    TVL {vault.tvl >= 1e6 ? `$${(vault.tvl / 1e6).toFixed(1)}M` : formatUsdc(vault.tvl)}
                  </span>
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl border border-[#1e293b] bg-[#0d1527] px-2 py-2.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-[#64748b]">Vault TVL</p>
                    <p className="mt-1 text-sm font-bold text-white">
                      {vault.tvl >= 1e6 ? `$${(vault.tvl / 1e6).toFixed(1)}M` : formatUsdc(vault.tvl)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#1e293b] bg-[#0d1527] px-2 py-2.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-[#64748b]">APR</p>
                    <p className={`mt-1 text-sm font-bold ${vault.apr >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                      {vault.apr >= 0 ? "+" : ""}{vault.apr}%
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#1e293b] bg-[#0d1527] px-2 py-2.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-[#64748b]">30D Win Rate</p>
                    <p className="mt-1 text-sm font-bold text-white">{vault.winRate30d}%</p>
                  </div>
                </div>

                <button
                  className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-[#3b82f6] px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300"
                  onClick={() => openConfig(vault)}
                  type="button"
                >
                  <TrendingUp aria-hidden="true" size={15} />
                  Allocate USDC →
                </button>
              </article>
            );
          })}
        </div>
      )}

      {/* Live positions */}
      {view === "list" && tab === "copies" && (
        <div className="space-y-3">
          {!walletConnected && (
            <div className="flex flex-col items-center rounded-2xl border border-dashed border-slate-600 bg-[#16223f] px-6 py-10 text-center">
              <Wallet aria-hidden="true" className="mb-4 text-blue-400" size={30} />
              <p className="font-medium text-white">Connect your wallet</p>
              <p className="mt-2 max-w-xs text-sm leading-6 text-[#94a3b8]">
                Connect your Reown wallet to view your live Hyperliquid vault positions.
              </p>
              <button
                className="mt-4 rounded-xl bg-[#3b82f6] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-500"
                onClick={() => void open()}
                type="button"
              >
                Connect Wallet
              </button>
            </div>
          )}
          {walletConnected && equitiesQuery.isLoading && (
            <div className="flex items-center justify-center gap-2 rounded-2xl border border-[#1e293b] bg-[#16223f] py-10 text-sm text-[#94a3b8]">
              <LoaderCircle aria-hidden="true" className="animate-spin" size={16} />
              Loading on-chain positions…
            </div>
          )}
          {walletConnected && !equitiesQuery.isLoading && equities.length === 0 && (
            <div className="flex flex-col items-center rounded-2xl border border-dashed border-slate-600 bg-[#16223f] px-6 py-10 text-center">
              <Users aria-hidden="true" className="mb-4 text-blue-400" size={30} />
              <p className="font-medium text-white">No vault positions</p>
              <p className="mt-2 max-w-xs text-sm leading-6 text-[#94a3b8]">
                Deposit Arbitrum USDC into a vault strategy to open your first position.
              </p>
              <button
                className="mt-4 rounded-xl border border-[#3b82f6]/40 bg-[#3b82f6]/10 px-4 py-2 text-sm font-semibold text-blue-300 transition-colors hover:bg-[#3b82f6]/20"
                onClick={() => setTab("strategists")}
                type="button"
              >
                Browse Vaults →
              </button>
            </div>
          )}
          {equities.map((position) => {
            // eslint-disable-next-line react-hooks/purity
            const now = Date.now();
            const locked = position.lockedUntil !== null && position.lockedUntil > now;
            const unlockDate =
              position.lockedUntil !== null ? new Date(position.lockedUntil).toLocaleDateString() : null;
            return (
              <article className="rounded-2xl border border-[#1e293b] bg-[#16223f] p-4" key={position.vaultAddress}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-bold text-white">{vaultName(position.vaultAddress)}</h3>
                    <p className="mt-0.5 font-mono text-[11px] text-[#64748b]">
                      {shortAddress(position.vaultAddress)}
                    </p>
                  </div>
                  <span
                    className={`flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide ${
                      locked ? "bg-amber-400/10 text-amber-300" : "bg-emerald-400/10 text-emerald-300"
                    }`}
                  >
                    {locked ? <Lock aria-hidden="true" size={10} /> : <CheckCircle2 aria-hidden="true" size={10} />}
                    {locked ? "Locked" : "Unlocked"}
                  </span>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2 text-center">
                  <div className="rounded-xl border border-[#1e293b] bg-[#0d1527] px-2 py-2.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-[#64748b]">Live Equity</p>
                    <p className="mt-1 text-sm font-bold text-white">{formatUsdc(position.equityUsd)}</p>
                  </div>
                  <div className="rounded-xl border border-[#1e293b] bg-[#0d1527] px-2 py-2.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-[#64748b]">Lockup</p>
                    <p className="mt-1 text-sm font-bold text-white">
                      {locked && unlockDate ? unlockDate : "None"}
                    </p>
                  </div>
                </div>

                {locked ? (
                  <p className="mt-3 rounded-xl border border-amber-400/20 bg-amber-400/10 px-3 py-2.5 text-center text-xs text-amber-200">
                    Hyperliquid&apos;s ~4-day vault lockup is active — withdrawals unlock {unlockDate}.
                  </p>
                ) : (
                  <button
                    className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-400/10 px-4 py-2.5 text-sm font-bold text-emerald-300 transition-colors hover:bg-emerald-400/20 disabled:opacity-50"
                    disabled={executing}
                    onClick={() => void requirePaymentPin((paymentPin) => executeWithdrawal(position.vaultAddress, position.equityUsd, paymentPin))}
                    type="button"
                  >
                    {executing ? (
                      <LoaderCircle aria-hidden="true" className="animate-spin" size={15} />
                    ) : (
                      <ArrowRight aria-hidden="true" size={15} />
                    )}
                    Withdraw {formatUsdc(position.equityUsd)} USDC
                  </button>
                )}
              </article>
            );
          })}
          {actionError && (
            <div className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300" role="alert">
              <AlertTriangle aria-hidden="true" className="mt-0.5 shrink-0" size={16} />
              <span>{actionError}</span>
            </div>
          )}
        </div>
      )}

      {/* Allocation configuration */}
      {view === "config" && selected && (
        <div className="space-y-5">
          <div className="flex items-center gap-3 rounded-2xl border border-[#1e293b] bg-[#16223f] p-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#1e293b] bg-[#0d1527] text-blue-400">
              <TrendingUp aria-hidden="true" size={18} />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-white">{selected.name}</p>
              <p className="text-[11px] text-[#64748b]">
                {selected.badge} · TVL {selected.tvl >= 1e6 ? `$${(selected.tvl / 1e6).toFixed(1)}M` : formatUsdc(selected.tvl)} · APR {selected.apr >= 0 ? "+" : ""}{selected.apr}% · 30D PnL {selected.pnl30d >= 0 ? "+" : ""}{selected.pnl30d}%
              </p>
            </div>
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium text-[#94a3b8]" htmlFor="vault-allocation">
              Exact USDC allocation
            </label>
            <div className="grid grid-cols-4 gap-2">
              {ALLOCATION_PRESETS.map((preset) => (
                <button
                  className={`rounded-xl border px-2 py-2.5 text-sm font-bold transition-colors ${allocationValue === preset ? "border-[#3b82f6] bg-[#3b82f6]/15 text-white" : "border-[#1e293b] bg-[#16223f] text-[#94a3b8] hover:border-[#3b82f6]"}`}
                  key={preset}
                  onClick={() => setAllocation(String(preset))}
                  type="button"
                >
                  {formatUsdc(preset)}
                </button>
              ))}
            </div>
            <div className="mt-2 flex items-center gap-2 rounded-xl border border-[#1e293b] bg-[#16223f] px-4 py-3">
              <span className="text-sm font-semibold text-[#94a3b8]">$</span>
              <input
                className="w-full bg-transparent font-mono text-sm text-white outline-none placeholder:text-slate-500"
                id="vault-allocation"
                inputMode="decimal"
                onChange={(event) => setAllocation(event.target.value.replace(/[^0-9.]/g, ""))}
                placeholder={`Min ${formatUsdc(MIN_ALLOCATION_USDC)}`}
                type="text"
                value={allocation}
              />
              <span className="text-xs font-semibold text-[#64748b]">USDC</span>
            </div>

            <div className="mt-3 rounded-xl border border-[#1e293b] bg-[#16223f] p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#94a3b8]">Your Arbitrum USDC balance</span>
                <span className="font-bold text-white">
                  {usdcBalanceFormatted !== undefined ? formatUsdc(usdcBalanceFormatted) : "…"}
                </span>
              </div>
              {insufficientUsdc && (
                <button
                  className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg border border-blue-400/30 bg-blue-400/10 px-3 py-2 text-xs font-bold text-blue-300 transition-colors hover:bg-blue-400/20"
                  onClick={() => setShowSwap(true)}
                  type="button"
                >
                  Convert Any Coin to Arbitrum USDC →
                </button>
              )}
            </div>

            <p className="mt-3 rounded-xl border border-blue-400/20 bg-blue-400/10 p-3 text-xs leading-5 text-blue-200">
              <ShieldCheck aria-hidden="true" className="mr-1 inline" size={13} />
              <span className="font-semibold">Exact-Amount Authorization:</span> Only this exact USDC
              amount is approved and deposited. No unlimited approvals, no auto-top-ups.
            </p>
          </div>

          <button
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#3b82f6] px-4 py-3.5 font-bold text-white transition-colors hover:bg-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300 disabled:cursor-not-allowed disabled:opacity-50"
            disabled={allocationValue < MIN_ALLOCATION_USDC || !walletConnected}
            onClick={() => setView("confirm")}
            type="button"
          >
            {!walletConnected ? "Connect wallet to continue" : "Review Authorization"}
            <ArrowRight aria-hidden="true" size={18} />
          </button>
          {!walletConnected && (
            <button
              className="w-full rounded-xl border border-[#3b82f6]/40 bg-[#3b82f6]/10 px-4 py-2.5 text-sm font-semibold text-blue-300 transition-colors hover:bg-[#3b82f6]/20"
              onClick={() => void open()}
              type="button"
            >
              Connect Wallet
            </button>
          )}
        </div>
      )}

      {/* Authorization confirmation */}
      {view === "confirm" && selected && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-[#1e293b] bg-[#16223f] p-4">
            <div className="flex justify-between gap-4 text-sm">
              <span className="text-[#94a3b8]">Vault</span>
              <span className="font-semibold text-white">{selected.name}</span>
            </div>
            <div className="mt-3 flex justify-between gap-4 text-sm">
              <span className="text-[#94a3b8]">Deposit (Arbitrum USDC)</span>
              <span className="font-bold text-white">{formatUsdc(allocationValue)}</span>
            </div>
            <div className="mt-3 flex justify-between gap-4 text-sm">
              <span className="text-[#94a3b8]">Network</span>
              <span className="font-semibold text-white">Arbitrum One</span>
            </div>
            <div className="mt-3 flex justify-between gap-4 text-sm">
              <span className="text-[#94a3b8]">Custody</span>
              <span className="font-semibold text-emerald-400">Non-custodial · your wallet</span>
            </div>
          </div>

          <div className="rounded-2xl border border-amber-400/20 bg-amber-400/10 p-4">
            <p className="flex items-start gap-2 text-sm leading-6 text-amber-100">
              <AlertTriangle aria-hidden="true" className="mt-0.5 shrink-0" size={16} />
              <span>
                Deposits settle as Arbitrum USDC through Hyperliquid&apos;s Bridge2 contract and are
                subject to the standard ~4-day vault lockup. When unlocked, withdrawals return USDC
                directly to your non-custodial wallet. Past performance does not guarantee future returns.
              </span>
            </p>
          </div>

          {actionError && (
            <div className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300" role="alert">
              <AlertTriangle aria-hidden="true" className="mt-0.5 shrink-0" size={16} />
              <span>{actionError}</span>
            </div>
          )}

          <button
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#3b82f6] px-4 py-3.5 font-bold text-white transition-colors hover:bg-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300 disabled:opacity-60"
            disabled={executing || isApproving || isSwitchingChain}
            onClick={() => void requirePaymentPin(executeDeposit)}
            type="button"
          >
            {executing || isApproving || isSwitchingChain ? (
              <>
                <LoaderCircle aria-hidden="true" className="animate-spin" size={17} />
                {executionStep || "Processing…"}
              </>
            ) : (
              <>
                <ShieldCheck aria-hidden="true" size={17} />
                Authorize {formatUsdc(allocationValue)} &amp; Deposit
              </>
            )}
          </button>
          <button
            className="w-full rounded-xl border border-[#1e293b] bg-[#16223f] px-4 py-3 text-sm font-semibold text-[#94a3b8] transition-colors hover:border-[#3b82f6] hover:text-white"
            onClick={() => setView("config")}
            type="button"
          >
            Back to configuration
          </button>
        </div>
      )}
    </div>
  );
}
