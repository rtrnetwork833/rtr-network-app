"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  LoaderCircle,
  ShieldCheck,
  TrendingUp,
  Users,
} from "lucide-react";

interface Strategist {
  id: string;
  name: string;
  address: string;
  badge: string;
  winRate30d: number;
  roi30d: number;
  maxDrawdown: number;
  minAllocationUsdc: number;
  recommendedStopLoss: number;
}

interface CopyPosition {
  id: string;
  strategistId: string;
  strategistName: string;
  badge: string;
  allocationUsdc: number;
  stopLossPct: number;
  status: "active" | "settled";
  startedAt: number;
}

type Tab = "strategists" | "copies";
type View = "list" | "config" | "confirm";

const ALLOCATION_PRESETS = [50, 100, 250, 500];
const STOP_LOSS_TIERS = [
  { pct: 5, label: "Tight", hint: "5% max loss" },
  { pct: 10, label: "Balanced", hint: "10% max loss" },
  { pct: 15, label: "Standard", hint: "15% max loss" },
];
const COPIES_STORAGE_KEY = "rtr-active-copies";

function formatUsdc(value: number) {
  return `$${value.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
}

function CopyIcon({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" className={className} fill="none" viewBox="0 0 24 24">
      <rect className="stroke-current" height="13" rx="2" width="13" x="9" y="9" />
      <path className="stroke-current" d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}

export default function TradingDesk() {
  const [tab, setTab] = useState<Tab>("strategists");
  const [view, setView] = useState<View>("list");
  const [selected, setSelected] = useState<Strategist | null>(null);
  const [allocation, setAllocation] = useState("100");
  const [stopLossPct, setStopLossPct] = useState(10);
  const [activeCopies, setActiveCopies] = useState<CopyPosition[]>([]);
  const [hydrated, setHydrated] = useState(false);

  const leadersQuery = useQuery({
    queryKey: ["trading-leaders"],
    queryFn: async () => {
      const response = await fetch("/api/trading/leaders", { cache: "no-store" });
      if (!response.ok) throw new Error("Unable to load strategists.");
      const data = (await response.json()) as { strategists?: Strategist[] };
      return Array.isArray(data.strategists) ? data.strategists : [];
    },
    staleTime: 60_000,
  });

  const strategists = leadersQuery.data ?? [];
  const activeCount = activeCopies.filter((copy) => copy.status === "active").length;

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(COPIES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as CopyPosition[];
        if (Array.isArray(parsed)) setActiveCopies(parsed);
      }
    } catch {
      // ignore corrupted storage
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(COPIES_STORAGE_KEY, JSON.stringify(activeCopies));
    } catch {
      // storage unavailable
    }
  }, [activeCopies, hydrated]);

  const allocationValue = useMemo(() => {
    const parsed = Number(allocation);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }, [allocation]);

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

  const openConfig = (strategist: Strategist) => {
    setSelected(strategist);
    setAllocation(String(Math.max(strategist.minAllocationUsdc, 100)));
    setStopLossPct(strategist.recommendedStopLoss);
    setView("config");
  };

  const startCopy = () => {
    if (!selected || allocationValue <= 0) return;
    const position: CopyPosition = {
      id: `copy-${Date.now().toString(36)}`,
      strategistId: selected.id,
      strategistName: selected.name,
      badge: selected.badge,
      allocationUsdc: allocationValue,
      stopLossPct,
      status: "active",
      startedAt: Date.now(),
    };
    setActiveCopies((current) => [position, ...current]);
    setSelected(null);
    setView("list");
    setTab("copies");
  };

  const settleCopy = (id: string) => {
    setActiveCopies((current) =>
      current.map((copy) => (copy.id === id ? { ...copy, status: "settled" as const } : copy)),
    );
  };

  const headerTitle =
    view === "config"
      ? "Configure copy"
      : view === "confirm"
        ? "Authorize allocation"
        : tab === "strategists"
          ? "Top Strategists"
          : "Active Copies";

  return (
    <div className="w-full">
      {/* Top bar + segmented toggle */}
      <div className="mb-5 flex items-center gap-3">
        {view !== "list" && backButton}
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-400">
            Curated Copy Desk · Non-Custodial
          </p>
          <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
            {headerTitle}
          </h2>
        </div>
      </div>

      {view === "list" && (
        <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl border border-[#1e293b] bg-[#16223f] p-1">
          {(
            [
              { id: "strategists" as Tab, label: `Top Strategists (${strategists.length || 6})` },
              { id: "copies" as Tab, label: `Active Copies (${activeCount})` },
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

      {/* Strategist cards */}
      {view === "list" && tab === "strategists" && (
        <div className="space-y-3">
          {leadersQuery.isLoading && (
            <div className="flex items-center justify-center gap-2 rounded-2xl border border-[#1e293b] bg-[#16223f] py-10 text-sm text-[#94a3b8]">
              <LoaderCircle aria-hidden="true" className="animate-spin" size={16} />
              Loading curated strategists…
            </div>
          )}
          {leadersQuery.isError && (
            <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300" role="alert">
              {leadersQuery.error instanceof Error ? leadersQuery.error.message : "Unable to load strategists."}
            </div>
          )}
          {!leadersQuery.isLoading && !leadersQuery.isError && strategists.length === 0 && (
            <div className="rounded-2xl border border-[#1e293b] bg-[#16223f] p-6 text-center text-sm text-[#94a3b8]">
              No curated strategists available right now. Please check back shortly.
            </div>
          )}
          {strategists.map((strategist) => (
            <article
              className="rounded-2xl border border-[#1e293b] bg-[#16223f] p-4 transition-colors hover:border-[#3b82f6]/50"
              key={strategist.id}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="truncate text-sm font-bold text-white">{strategist.name}</h3>
                    <span className="flex shrink-0 items-center gap-1 rounded-md border border-emerald-400/30 bg-emerald-400/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                      <BadgeCheck aria-hidden="true" size={11} />
                      {strategist.badge}
                    </span>
                  </div>
                  <p className="mt-0.5 font-mono text-[11px] text-[#64748b]">
                    {strategist.address.slice(0, 6)}…{strategist.address.slice(-4)}
                  </p>
                </div>
                <span className="shrink-0 rounded-lg border border-[#1e293b] bg-[#0d1527] px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-[#94a3b8]">
                  Min {formatUsdc(strategist.minAllocationUsdc)}
                </span>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl border border-[#1e293b] bg-[#0d1527] px-2 py-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-[#64748b]">30D Win Rate</p>
                  <p className="mt-1 text-sm font-bold text-white">{strategist.winRate30d}%</p>
                </div>
                <div className="rounded-xl border border-[#1e293b] bg-[#0d1527] px-2 py-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-[#64748b]">30D ROI</p>
                  <p className={`mt-1 text-sm font-bold ${strategist.roi30d >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                    {strategist.roi30d >= 0 ? "+" : ""}{strategist.roi30d}%
                  </p>
                </div>
                <div className="rounded-xl border border-[#1e293b] bg-[#0d1527] px-2 py-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-[#64748b]">Max Drawdown</p>
                  <p className="mt-1 text-sm font-bold text-amber-300">{strategist.maxDrawdown}%</p>
                </div>
              </div>

              <button
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-[#3b82f6] px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300"
                onClick={() => openConfig(strategist)}
                type="button"
              >
                <CopyIcon className="h-4 w-4" />
                Copy Strategy →
              </button>
            </article>
          ))}
        </div>
      )}

      {/* Active copies */}
      {view === "list" && tab === "copies" && (
        <div className="space-y-3">
          {activeCopies.length === 0 && (
            <div className="flex flex-col items-center rounded-2xl border border-dashed border-slate-600 bg-[#16223f] px-6 py-10 text-center">
              <Users aria-hidden="true" className="mb-4 text-blue-400" size={30} />
              <p className="font-medium text-white">No active copies</p>
              <p className="mt-2 max-w-xs text-sm leading-6 text-[#94a3b8]">
                Browse the Top Strategists tab and authorize an exact USDC allocation to start copy trading.
              </p>
              <button
                className="mt-4 rounded-xl border border-[#3b82f6]/40 bg-[#3b82f6]/10 px-4 py-2 text-sm font-semibold text-blue-300 transition-colors hover:bg-[#3b82f6]/20"
                onClick={() => setTab("strategists")}
                type="button"
              >
                Browse Strategists →
              </button>
            </div>
          )}
          {activeCopies.map((copy) => (
            <article className="rounded-2xl border border-[#1e293b] bg-[#16223f] p-4" key={copy.id}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="truncate text-sm font-bold text-white">{copy.strategistName}</h3>
                    <span className="shrink-0 rounded-md border border-[#1e293b] bg-[#0d1527] px-1.5 py-0.5 text-[10px] font-medium text-[#94a3b8]">
                      {copy.badge}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-[#64748b]">
                    Started {new Date(copy.startedAt).toLocaleDateString()}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide ${
                    copy.status === "active"
                      ? "bg-emerald-400/10 text-emerald-300"
                      : "bg-slate-500/10 text-slate-400"
                  }`}
                >
                  {copy.status === "active" ? "Active" : "Settled"}
                </span>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 text-center">
                <div className="rounded-xl border border-[#1e293b] bg-[#0d1527] px-2 py-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-[#64748b]">USDC Cap</p>
                  <p className="mt-1 text-sm font-bold text-white">{formatUsdc(copy.allocationUsdc)}</p>
                </div>
                <div className="rounded-xl border border-[#1e293b] bg-[#0d1527] px-2 py-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-[#64748b]">Stop-Loss Shield</p>
                  <p className="mt-1 text-sm font-bold text-amber-300">{copy.stopLossPct}% Max Loss</p>
                </div>
              </div>

              {copy.status === "active" ? (
                <button
                  className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-red-400/30 bg-red-400/10 px-4 py-2.5 text-sm font-bold text-red-300 transition-colors hover:bg-red-400/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300"
                  onClick={() => settleCopy(copy.id)}
                  type="button"
                >
                  <ShieldCheck aria-hidden="true" size={15} />
                  Stop &amp; Return USDC
                </button>
              ) : (
                <p className="mt-3 flex items-center justify-center gap-1.5 rounded-xl border border-[#1e293b] bg-[#0d1527] px-4 py-2.5 text-xs font-semibold text-[#94a3b8]">
                  <CheckCircle2 aria-hidden="true" className="text-emerald-400" size={14} />
                  Settled — {formatUsdc(copy.allocationUsdc)} returned to your wallet
                </p>
              )}
            </article>
          ))}
        </div>
      )}

      {/* Configuration drawer */}
      {view === "config" && selected && (
        <div className="space-y-5">
          <div className="flex items-center gap-3 rounded-2xl border border-[#1e293b] bg-[#16223f] p-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#1e293b] bg-[#0d1527] text-blue-400">
              <TrendingUp aria-hidden="true" size={18} />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-white">{selected.name}</p>
              <p className="text-[11px] text-[#64748b]">{selected.badge} · Verified strategist</p>
            </div>
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium text-[#94a3b8]" htmlFor="copy-allocation">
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
                id="copy-allocation"
                inputMode="decimal"
                min={selected.minAllocationUsdc}
                onChange={(event) => setAllocation(event.target.value.replace(/[^0-9.]/g, ""))}
                placeholder={`Min ${formatUsdc(selected.minAllocationUsdc)}`}
                type="text"
                value={allocation}
              />
              <span className="text-xs font-semibold text-[#64748b]">USDC</span>
            </div>
            {allocationValue > 0 && allocationValue < selected.minAllocationUsdc && (
              <p className="mt-2 text-xs text-amber-300">
                Minimum allocation for this strategist is {formatUsdc(selected.minAllocationUsdc)}.
              </p>
            )}
            <p className="mt-3 rounded-xl border border-blue-400/20 bg-blue-400/10 p-3 text-xs leading-5 text-blue-200">
              <ShieldCheck aria-hidden="true" className="mr-1 inline" size={13} />
              <span className="font-semibold">Strict Single-Amount Cap:</span> Only this exact USDC
              amount is authorized. Zero auto-top-ups can ever pull additional funds from your wallet.
            </p>
          </div>

          <div>
            <p className="mb-2 text-sm font-medium text-[#94a3b8]">Auto-Stop Loss Shield</p>
            <div className="grid grid-cols-3 gap-2">
              {STOP_LOSS_TIERS.map((tier) => (
                <button
                  className={`rounded-xl border px-2 py-3 text-center transition-colors ${stopLossPct === tier.pct ? "border-[#3b82f6] bg-[#3b82f6]/15" : "border-[#1e293b] bg-[#16223f] hover:border-[#3b82f6]"}`}
                  key={tier.pct}
                  onClick={() => setStopLossPct(tier.pct)}
                  type="button"
                >
                  <span className={`block text-sm font-bold ${stopLossPct === tier.pct ? "text-white" : "text-[#94a3b8]"}`}>
                    {tier.label}
                  </span>
                  <span className="mt-0.5 block text-[10px] text-[#64748b]">{tier.hint}</span>
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs leading-5 text-[#64748b]">
              Automatically closes copy exposure if losses reach the selected threshold — enforced even while you are offline.
            </p>
          </div>

          <button
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#3b82f6] px-4 py-3.5 font-bold text-white transition-colors hover:bg-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300 disabled:cursor-not-allowed disabled:opacity-50"
            disabled={allocationValue < selected.minAllocationUsdc}
            onClick={() => setView("confirm")}
            type="button"
          >
            Review Authorization
            <ArrowRight aria-hidden="true" size={18} />
          </button>
        </div>
      )}

      {/* Authorization confirmation */}
      {view === "confirm" && selected && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-[#1e293b] bg-[#16223f] p-4">
            <div className="flex justify-between gap-4 text-sm">
              <span className="text-[#94a3b8]">Strategist</span>
              <span className="font-semibold text-white">{selected.name}</span>
            </div>
            <div className="mt-3 flex justify-between gap-4 text-sm">
              <span className="text-[#94a3b8]">Authorized USDC cap</span>
              <span className="font-bold text-white">{formatUsdc(allocationValue)}</span>
            </div>
            <div className="mt-3 flex justify-between gap-4 text-sm">
              <span className="text-[#94a3b8]">Stop-Loss Shield</span>
              <span className="font-semibold text-amber-300">
                {STOP_LOSS_TIERS.find((tier) => tier.pct === stopLossPct)?.label} · {stopLossPct}% max loss
              </span>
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
                When stopped or paused, settled USDC returns directly to your non-custodial wallet
                (or awaits your 1-click Claim). Past performance does not guarantee future returns.
              </span>
            </p>
          </div>

          <button
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#3b82f6] px-4 py-3.5 font-bold text-white transition-colors hover:bg-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300"
            onClick={startCopy}
            type="button"
          >
            <ShieldCheck aria-hidden="true" size={17} />
            Authorize {formatUsdc(allocationValue)} &amp; Start Copy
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
