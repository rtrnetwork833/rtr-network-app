"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  formatUnits,
  getAddress,
  isAddress,
  parseUnits,
  zeroAddress,
  type Address,
  type Hash,
} from "viem";
import {
  useAccount,
  useBalance,
  useReadContract,
  useSendTransaction,
  useSwitchChain,
  useWriteContract,
} from "wagmi";
import {
  ArrowDownUp,
  ArrowLeft,
  Check,
  ChevronDown,
  LoaderCircle,
  Search,
  ShieldCheck,
} from "lucide-react";
import { useAppKitAccount } from "@reown/appkit/react";
import { arbitrum, base, bsc, mainnet, optimism, polygon } from "wagmi/chains";
import { createProfileTransaction } from "@/lib/profile-transactions";
import { usePaymentPin } from "@/components/PaymentPinProvider";

interface CustomSwapModalProps {
  activeWalletAddress: `0x${string}` | null;
  onClose: () => void;
}

interface LifiToken {
  address: string;
  chainId: number;
  symbol: string;
  decimals: number;
  name: string;
  logoURI?: string;
  priceUSD?: string;
}

interface LifiQuoteResponse {
  id?: string;
  estimate?: {
    toAmount?: string;
    toAmountMin?: string;
    approvalAddress?: string;
    executionDuration?: number;
    feeCosts?: Array<{ name?: string; amountUSD?: string }>;
  };
  action?: {
    fromToken?: LifiToken;
    toToken?: LifiToken;
    fromAmount?: string;
    slippage?: number;
  };
  transactionRequest?: {
    to?: string;
    data?: string;
    value?: string;
    gasLimit?: string;
    chainId?: number;
  };
}

type ModalView = "convert" | "history";
type TokenSide = "spend" | "receive";

const SUPPORTED_CHAINS = [
  { id: base.id, name: "Base", wagmi: base, nativeSymbol: "ETH" },
  { id: mainnet.id, name: "Ethereum", wagmi: mainnet, nativeSymbol: "ETH" },
  { id: bsc.id, name: "BNB Chain", wagmi: bsc, nativeSymbol: "BNB" },
  { id: polygon.id, name: "Polygon", wagmi: polygon, nativeSymbol: "POL" },
  { id: arbitrum.id, name: "Arbitrum", wagmi: arbitrum, nativeSymbol: "ETH" },
  { id: optimism.id, name: "Optimism", wagmi: optimism, nativeSymbol: "ETH" },
] as const;

const NATIVE_ADDRESS = "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee";

// Blue-chip assets always surface ahead of niche/vault tokens in selectors.
const SWAP_BLUE_CHIP_ORDER = [
  "ETH", "USDT", "USDC", "BNB", "SOL", "POL", "WBTC", "CBBTC", "BTCB", "BTC",
  "LINK", "UNI", "AAVE", "ARB", "OP", "SHIB", "PEPE", "BONK", "JUP", "RENDER",
  "RNDR", "DOGE", "XRP", "ADA", "AVAX", "DOT", "MATIC", "LTC", "BCH", "DAI",
  "FDUSD", "PYUSD", "USDE", "USDS", "GHO", "FRAX",
];

function swapTokenRank(token: LifiToken) {
  const index = SWAP_BLUE_CHIP_ORDER.indexOf(token.symbol.toUpperCase());
  return index === -1 ? SWAP_BLUE_CHIP_ORDER.length : index;
}
const ERC20_ABI = [
  {
    name: "allowance",
    type: "function",
    stateMutability: "view",
    inputs: [
      { name: "owner", type: "address" },
      { name: "spender", type: "address" },
    ],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    name: "approve",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "spender", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
] as const;

function isNativeToken(address?: string) {
  if (!address) return false;
  const lower = address.toLowerCase();
  return lower === zeroAddress || lower === NATIVE_ADDRESS;
}

function toLifiTokenAddress(token: LifiToken) {
  return isNativeToken(token.address) ? NATIVE_ADDRESS : token.address;
}

function formatTokenAmount(value?: string, decimals = 6) {
  if (!value) return "0.00";
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric === 0) return "0.00";
  return numeric.toLocaleString(undefined, { maximumFractionDigits: decimals });
}

function TokenIcon({ token }: { token?: LifiToken }) {
  if (!token) {
    return (
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#1e293b] bg-[#0d1527] text-xs font-bold text-slate-500">
        ?
      </span>
    );
  }
  return (
    <span
      aria-label={`${token.symbol} logo`}
      className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#1e293b] bg-[#0d1527] text-xs font-bold text-white"
      role="img"
      style={
        token.logoURI
          ? {
              backgroundImage: `url("${token.logoURI}")`,
              backgroundPosition: "center",
              backgroundSize: "cover",
            }
          : undefined
      }
    >
      {token.logoURI ? <span className="sr-only">{token.symbol}</span> : token.symbol.slice(0, 1)}
    </span>
  );
}

export default function CustomSwapModal({ activeWalletAddress, onClose }: CustomSwapModalProps) {
  const { requirePaymentPin } = usePaymentPin();
  const [view, setView] = useState<ModalView>("convert");
  const [fromChainId, setFromChainId] = useState<number>(base.id);
  const [toChainId, setToChainId] = useState<number>(base.id);
  const [chainPicker, setChainPicker] = useState<"from" | "to" | null>(null);
  const [selectorSide, setSelectorSide] = useState<TokenSide | null>(null);
  const [networkFilter, setNetworkFilter] = useState<"all" | number>("all");
  const [search, setSearch] = useState("");
  const [visibleTokenCount, setVisibleTokenCount] = useState(60);
  const [tokensByChain, setTokensByChain] = useState<Record<number, LifiToken[]>>({});
  const [tokensLoading, setTokensLoading] = useState(true);
  const [tokenLoadError, setTokenLoadError] = useState("");

  const [fromToken, setFromToken] = useState<LifiToken>();
  const [toToken, setToToken] = useState<LifiToken>();
  const [fromAmount, setFromAmount] = useState("");

  const [quote, setQuote] = useState<LifiQuoteResponse | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState("");
  const [executingSwap, setExecutingSwap] = useState(false);
  const [executionStep, setExecutionStep] = useState("");
  const [txHash, setTxHash] = useState("");
  const [actionError, setActionError] = useState("");

  const { address: connectedAddress } = useAppKitAccount();
  const { address: wagmiAddress, chainId: walletChainId } = useAccount();
  const { switchChainAsync } = useSwitchChain();
  const { sendTransactionAsync } = useSendTransaction();
  const { writeContractAsync } = useWriteContract();

  const balanceAddress =
    activeWalletAddress ??
    wagmiAddress ??
    (connectedAddress && isAddress(connectedAddress) ? getAddress(connectedAddress) : undefined);

  const quoteRequestId = useRef(0);

  // Load token lists for all supported chains once via the LI.FI proxy.
  useEffect(() => {
    let active = true;
    const loadTokens = async () => {
      setTokensLoading(true);
      setTokenLoadError("");
      try {
        const chainIds = SUPPORTED_CHAINS.map((c) => c.id).join(",");
        const response = await fetch(`/api/swap?chains=${chainIds}`);
        const data = await response.json();
        if (!response.ok) {
          throw new Error(
            typeof data?.error === "string" ? data.error : "Unable to load multi-chain tokens.",
          );
        }
        if (active && data?.tokens && typeof data.tokens === "object") {
          const parsed: Record<number, LifiToken[]> = {};
          for (const chain of SUPPORTED_CHAINS) {
            const list = Array.isArray(data.tokens[String(chain.id)])
              ? (data.tokens[String(chain.id)] as LifiToken[])
              : [];
            parsed[chain.id] = list.filter(
              (token) => token && typeof token.address === "string" && typeof token.symbol === "string",
            );
            // Guarantee the chain's native asset is always selectable even if
            // LI.FI's token list is still loading or omits it.
            const hasNative = parsed[chain.id].some((token) => isNativeToken(token.address));
            if (!hasNative) {
              parsed[chain.id] = [
                {
                  address: NATIVE_ADDRESS,
                  chainId: chain.id,
                  symbol: chain.nativeSymbol,
                  name: `${chain.name} Native`,
                  decimals: 18,
                },
                ...parsed[chain.id],
              ];
            }
          }
          setTokensByChain(parsed);
        }
      } catch (error) {
        console.error("Failed to fetch LI.FI tokens:", error);
        if (active) {
          setTokenLoadError("Unable to load multi-chain assets. Please check your connection and retry.");
        }
      } finally {
        if (active) setTokensLoading(false);
      }
    };
    void loadTokens();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (selectorSide) setSelectorSide(null);
      else onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose, selectorSide]);

  const fromChainTokens = useMemo(
    () => tokensByChain[fromChainId] ?? [],
    [tokensByChain, fromChainId],
  );
  const toChainTokens = useMemo(
    () => tokensByChain[toChainId] ?? [],
    [tokensByChain, toChainId],
  );

  const selectedFromToken = useMemo(() => {
    if (fromToken && fromToken.chainId === fromChainId) return fromToken;
    return (
      fromChainTokens.find((t) => isNativeToken(t.address)) ??
      fromChainTokens.find((t) => t.symbol === "USDC") ??
      fromChainTokens[0]
    );
  }, [fromChainTokens, fromToken, fromChainId]);

  const selectedToToken = useMemo(() => {
    const fromKey = selectedFromToken
      ? `${selectedFromToken.chainId}:${selectedFromToken.address.toLowerCase()}`
      : "";
    const isSameAsset = (token: LifiToken) =>
      `${token.chainId}:${token.address.toLowerCase()}` === fromKey;
    if (toToken && toToken.chainId === toChainId && !isSameAsset(toToken)) {
      return toToken;
    }
    return (
      toChainTokens.find((t) => t.symbol === "USDC" && !isSameAsset(t)) ??
      toChainTokens.find((t) => t.symbol === "USDT" && !isSameAsset(t)) ??
      toChainTokens.find((t) => !isSameAsset(t)) ??
      toChainTokens[0]
    );
  }, [toChainTokens, toToken, toChainId, selectedFromToken]);

  const fromAmountNumber = Number(fromAmount);
  const amountIsValid =
    Number.isFinite(fromAmountNumber) && fromAmountNumber > 0 && Boolean(selectedFromToken);

  const fromAmountRaw = useMemo(() => {
    if (!amountIsValid || !selectedFromToken) return null;
    try {
      return parseUnits(fromAmount, selectedFromToken.decimals).toString();
    } catch {
      return null;
    }
  }, [amountIsValid, fromAmount, selectedFromToken]);

  const fromNativeBalance = useBalance({
    address: balanceAddress,
    chainId: fromChainId,
    query: { enabled: Boolean(balanceAddress && selectedFromToken && isNativeToken(selectedFromToken.address)), refetchInterval: 15_000 },
  });

  const fromTokenAddress =
    selectedFromToken && !isNativeToken(selectedFromToken.address) && isAddress(selectedFromToken.address)
      ? getAddress(selectedFromToken.address)
      : undefined;

  const fromErc20Balance = useReadContract({
    address: fromTokenAddress,
    abi: [
      {
        name: "balanceOf",
        type: "function",
        stateMutability: "view",
        inputs: [{ name: "account", type: "address" }],
        outputs: [{ name: "", type: "uint256" }],
      },
    ],
    functionName: "balanceOf",
    args: balanceAddress ? [balanceAddress] : undefined,
    chainId: fromChainId,
    query: { enabled: Boolean(balanceAddress && fromTokenAddress), refetchInterval: 15_000 },
  });

  const fromBalanceRaw = isNativeToken(selectedFromToken?.address)
    ? fromNativeBalance.data?.value
    : typeof fromErc20Balance.data === "bigint"
      ? fromErc20Balance.data
      : undefined;

  const fromBalanceFormatted = isNativeToken(selectedFromToken?.address)
    ? fromNativeBalance.data
      ? formatUnits(fromNativeBalance.data.value, fromNativeBalance.data.decimals)
      : undefined
    : typeof fromErc20Balance.data === "bigint" && selectedFromToken
      ? formatUnits(fromErc20Balance.data, selectedFromToken.decimals)
      : undefined;

  const insufficientBalance =
    amountIsValid &&
    fromAmountRaw !== null &&
    fromBalanceRaw !== undefined &&
    BigInt(fromAmountRaw) > fromBalanceRaw;

  // Debounced LI.FI quote request through the server proxy.
  useEffect(() => {
    if (!amountIsValid || !fromAmountRaw || !selectedFromToken || !selectedToToken || !balanceAddress) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setQuote(null);
      setQuoteError("");
      setQuoteLoading(false);
      return;
    }
    if (insufficientBalance) {
      setQuote(null);
      setQuoteError("Insufficient balance for this swap.");
      setQuoteLoading(false);
      return;
    }

    const requestId = ++quoteRequestId.current;
    setQuoteLoading(true);
    setQuoteError("");
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({
          action: "quote",
          fromChain: String(fromChainId),
          toChain: String(toChainId),
          fromToken: toLifiTokenAddress(selectedFromToken),
          toToken: toLifiTokenAddress(selectedToToken),
          fromAmount: fromAmountRaw,
          fromAddress: balanceAddress,
        });
        const response = await fetch(`/api/swap?${params.toString()}`);
        const data = (await response.json().catch(() => null)) as
          | (LifiQuoteResponse & { error?: string; providerStatus?: number; providerError?: string })
          | null;
        if (requestId !== quoteRequestId.current) return;
        if (!response.ok || !data || typeof data !== "object") {
          const detail =
            typeof data?.providerStatus === "number"
              ? ` [Meld-style provider ${data.providerStatus}]`
              : "";
          throw new Error(
            (typeof data?.error === "string" ? data.error : "Unable to fetch a swap quote.") + detail,
          );
        }
        setQuote(data);
      } catch (error) {
        if (requestId !== quoteRequestId.current) return;
        setQuote(null);
        setQuoteError(error instanceof Error ? error.message : "Unable to fetch a swap quote.");
      } finally {
        if (requestId === quoteRequestId.current) setQuoteLoading(false);
      }
    }, 700);

    return () => window.clearTimeout(timer);
  }, [
    amountIsValid,
    fromAmountRaw,
    selectedFromToken,
    selectedToToken,
    fromChainId,
    toChainId,
    balanceAddress,
    insufficientBalance,
  ]);

  const estimatedToAmount = quote?.estimate?.toAmount
    ? Number(formatUnits(BigInt(quote.estimate.toAmount), selectedToToken?.decimals ?? 18))
    : undefined;
  const approvalAddress = quote?.estimate?.approvalAddress;

  const approvalNeeded = useMemo(() => {
    if (!approvalAddress || !fromTokenAddress || isNativeToken(selectedFromToken?.address)) return false;
    return isAddress(approvalAddress);
  }, [approvalAddress, fromTokenAddress, selectedFromToken]);

  const allowanceRead = useReadContract({
    address: fromTokenAddress,
    abi: ERC20_ABI,
    functionName: "allowance",
    args: balanceAddress && approvalAddress && isAddress(approvalAddress)
      ? [balanceAddress, getAddress(approvalAddress)]
      : undefined,
    chainId: fromChainId,
    query: { enabled: approvalNeeded, refetchInterval: 15_000 },
  });

  const allowanceRaw = typeof allowanceRead.data === "bigint" ? allowanceRead.data : undefined;
  const needsApproval =
    approvalNeeded &&
    fromAmountRaw !== null &&
    (allowanceRaw === undefined || allowanceRaw < BigInt(fromAmountRaw));

  // Token list for the side currently open in the selector, blue-chip sorted.
  // Search always spans every supported chain; the network pills only narrow
  // the browse (non-search) view.
  const sideChainTokens = selectorSide === "spend" ? fromChainTokens : toChainTokens;
  const allChainTokens = useMemo(
    () => SUPPORTED_CHAINS.flatMap((chain) => tokensByChain[chain.id] ?? []),
    [tokensByChain],
  );
  const filteredTokens = useMemo(() => {
    const query = search.trim().toLowerCase();
    const pool = query
      ? allChainTokens
      : networkFilter === "all"
        ? sideChainTokens
        : (tokensByChain[networkFilter] ?? []);
    const filtered = !query
      ? pool
      : pool.filter(
          (token) =>
            token.symbol.toLowerCase().includes(query) ||
            token.name.toLowerCase().includes(query) ||
            token.address.toLowerCase().includes(query),
        );
    return [...filtered].sort((a, b) => {
      const rankDiff = swapTokenRank(a) - swapTokenRank(b);
      return rankDiff !== 0 ? rankDiff : a.symbol.localeCompare(b.symbol);
    });
  }, [sideChainTokens, allChainTokens, tokensByChain, search, networkFilter]);

  // Scroll-batching: render 60 at a time, +60 near the bottom of the list.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setVisibleTokenCount(60);
  }, [selectorSide, search, networkFilter, fromChainId, toChainId]);

  const selectToken = (side: TokenSide, token: LifiToken) => {
    // Picking a token from another network switches that side's chain too.
    if (side === "spend") {
      if (token.chainId !== fromChainId) {
        setFromChainId(token.chainId);
        setFromToken(undefined);
      }
      setFromToken(token);
      if (selectedToToken?.chainId === token.chainId &&
          selectedToToken.address.toLowerCase() === token.address.toLowerCase()) {
        setToToken(undefined);
      }
    } else {
      if (token.chainId !== toChainId) {
        setToChainId(token.chainId);
        setToToken(undefined);
      }
      setToToken(token);
      if (selectedFromToken?.chainId === token.chainId &&
          selectedFromToken.address.toLowerCase() === token.address.toLowerCase()) {
        setFromToken(undefined);
      }
    }
    setSelectorSide(null);
    setSearch("");
    setQuote(null);
    setQuoteError("");
  };

  const switchDirection = () => {
    setFromChainId(toChainId);
    setToChainId(fromChainId);
    setFromToken(selectedToToken);
    setToToken(selectedFromToken);
    setFromAmount("");
    setQuote(null);
    setQuoteError("");
  };

  const executeSwap = async (_paymentPin: string) => {
    if (!quote?.transactionRequest || !balanceAddress) {
      setActionError("A valid swap quote is required before executing.");
      return;
    }
    const tx = quote.transactionRequest;
    const txChainId = tx.chainId ?? fromChainId;
    if (!tx.to || !tx.data) {
      setActionError("The provider returned an incomplete transaction. Please try again.");
      return;
    }
    setExecutingSwap(true);
    setActionError("");
    try {
      if (walletChainId !== txChainId) {
        setExecutionStep("Switching network...");
        await switchChainAsync({ chainId: txChainId });
      }

      if (needsApproval && approvalAddress && fromTokenAddress && fromAmountRaw) {
        setExecutionStep("Approving token spend...");
        await writeContractAsync({
          address: fromTokenAddress,
          abi: ERC20_ABI,
          functionName: "approve",
          args: [getAddress(approvalAddress), BigInt(fromAmountRaw)],
          chainId: txChainId,
        });
      }

      setExecutionStep("Confirm in your wallet...");
      const hash: Hash = await sendTransactionAsync({
        to: getAddress(tx.to),
        data: tx.data as `0x${string}`,
        value: tx.value ? BigInt(tx.value) : undefined,
        chainId: txChainId,
      });
      setTxHash(hash);
      await createProfileTransaction({
        transactionType: "swap",
        status: "pending",
        platform: "Native",
      }).catch((logError) => {
        console.error("Unable to log swap transaction:", logError);
      });
      setView("history");
    } catch (error) {
      console.error("Swap execution failed:", error);
      setActionError(error instanceof Error ? error.message : "Swap failed. Please try again.");
    } finally {
      setExecutingSwap(false);
      setExecutionStep("");
    }
  };

  const insufficientFunds = insufficientBalance;
  const canReview =
    amountIsValid &&
    !insufficientFunds &&
    !quoteLoading &&
    Boolean(quote?.transactionRequest) &&
    !executingSwap;

  const backButton = (
    <button
      aria-label={view === "history" ? "Back to swap" : selectorSide ? "Back to assets" : "Close swap"}
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#1e293b] bg-[#16223f] text-slate-300 transition-colors hover:border-[#3b82f6] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3b82f6]"
      onClick={() => {
        if (view === "history") setView("convert");
        else if (selectorSide) setSelectorSide(null);
        else onClose();
      }}
      type="button"
    >
      <ArrowLeft aria-hidden="true" size={19} />
    </button>
  );

  const chainName = (chainId: number) =>
    SUPPORTED_CHAINS.find((chain) => chain.id === chainId)?.name ?? "Network";

  const chainPickerMenu = (activeChainId: number, onSelect: (chainId: number) => void) => (
    <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-56 overflow-y-auto rounded-xl border border-[#1e293b] bg-[#0d1527] p-1 shadow-2xl">
      {SUPPORTED_CHAINS.map((chain) => (
        <button
          className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm transition-colors hover:bg-[#16223f] ${chain.id === activeChainId ? "text-white" : "text-[#94a3b8]"}`}
          key={chain.id}
          onClick={() => {
            onSelect(chain.id);
            setChainPicker(null);
          }}
          type="button"
        >
          <span className="font-medium">{chain.name}</span>
          {chain.id === activeChainId && <Check aria-hidden="true" className="text-blue-400" size={16} />}
        </button>
      ))}
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto bg-[#0d1527]/95 p-0 backdrop-blur-md sm:px-6 sm:pb-6"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        aria-labelledby="swap-modal-title"
        aria-modal="true"
        className="swap-modal-sheet relative min-h-dvh w-full max-w-lg border border-[#1e293b] bg-[#0d1527] p-5 pb-10 shadow-[0_24px_100px_rgba(0,0,0,0.55)] sm:min-h-0 sm:rounded-3xl sm:p-7"
        role="dialog"
      >
        <div className="swap-modal-view" key={view}>
          {view === "convert" && (
            <>
              <div className="mb-6 flex items-center gap-3">
                {backButton}
                <div className="min-w-0">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-blue-400">
                    Multi-chain swap
                  </p>
                  <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl" id="swap-modal-title">
                    Convert assets
                  </h2>
                  <p className="mt-2 text-sm leading-6 text-[#94a3b8]">
                    Swap across Base, Ethereum, BNB Chain, Polygon, Arbitrum and Optimism via LI.FI.
                  </p>
                </div>
              </div>

              {/* From / To token cards — each with its own network selector */}
              <div className="space-y-3">
                <div className="relative rounded-2xl border border-[#1e293b] bg-[#16223f] p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[#94a3b8]">You pay</span>
                    <span className="text-xs text-[#94a3b8]">
                      Balance:{" "}
                      <span className="font-semibold text-white">
                        {fromBalanceFormatted !== undefined
                          ? `${formatTokenAmount(fromBalanceFormatted, 6)} ${selectedFromToken?.symbol ?? ""}`
                          : "—"}
                      </span>
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      className="flex min-w-0 flex-1 items-center gap-3 rounded-xl border border-[#1e293b] bg-[#0d1527] px-3 py-2.5 text-left transition-colors hover:border-[#3b82f6]"
                      onClick={() => { setChainPicker(null); setSelectorSide("spend"); setSearch(""); setNetworkFilter(fromChainId); }}
                      type="button"
                    >
                      <TokenIcon token={selectedFromToken} />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-bold text-white">
                          {selectedFromToken?.symbol ?? "Select"}
                        </span>
                        <span className="block truncate text-[11px] text-[#94a3b8]">
                          {selectedFromToken?.name ?? ""}
                        </span>
                      </span>
                      <ChevronDown aria-hidden="true" className="ml-auto shrink-0 text-slate-500" size={16} />
                    </button>
                    <input
                      className="w-28 rounded-xl border border-[#1e293b] bg-[#0d1527] px-3 py-2.5 text-right font-mono text-sm text-white outline-none transition-colors placeholder:text-slate-600 focus:border-[#3b82f6]"
                      inputMode="decimal"
                      onChange={(event) => setFromAmount(event.target.value.replace(/[^0-9.]/g, ""))}
                      placeholder="0.00"
                      type="text"
                      value={fromAmount}
                    />
                  </div>
                  <div className="relative mt-3">
                    <button
                      className="flex items-center gap-2 rounded-lg border border-[#1e293b] bg-[#0d1527] px-3 py-2 text-xs transition-colors hover:border-[#3b82f6]"
                      onClick={() => setChainPicker(chainPicker === "from" ? null : "from")}
                      type="button"
                    >
                      <span className="text-[#94a3b8]">Network:</span>
                      <span className="font-semibold text-white">{chainName(fromChainId)}</span>
                      <ChevronDown aria-hidden="true" className="text-slate-500" size={14} />
                    </button>
                    {chainPicker === "from" &&
                      chainPickerMenu(fromChainId, (chainId) => {
                        setFromChainId(chainId);
                        setFromToken(undefined);
                        setFromAmount("");
                        setQuote(null);
                        setQuoteError("");
                      })}
                  </div>
                  {insufficientFunds && (
                    <p className="mt-2 text-xs font-medium text-red-400">Insufficient balance</p>
                  )}
                </div>

                <div className="flex justify-center">
                  <button
                    aria-label="Reverse swap direction"
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-[#1e293b] bg-[#16223f] text-blue-400 transition-colors hover:border-[#3b82f6] hover:text-white"
                    onClick={switchDirection}
                    type="button"
                  >
                    <ArrowDownUp aria-hidden="true" size={17} />
                  </button>
                </div>

                <div className="relative rounded-2xl border border-[#1e293b] bg-[#16223f] p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[#94a3b8]">You receive</span>
                    <span className="text-xs text-[#94a3b8]">
                      ≈{" "}
                      <span className="font-semibold text-white">
                        {estimatedToAmount !== undefined
                          ? `${formatTokenAmount(String(estimatedToAmount), 6)} ${selectedToToken?.symbol ?? ""}`
                          : quoteLoading
                            ? "Quoting..."
                            : "—"}
                      </span>
                    </span>
                  </div>
                  <button
                    className="flex w-full items-center gap-3 rounded-xl border border-[#1e293b] bg-[#0d1527] px-3 py-2.5 text-left transition-colors hover:border-[#3b82f6]"
                    onClick={() => { setChainPicker(null); setSelectorSide("receive"); setSearch(""); setNetworkFilter(toChainId); }}
                    type="button"
                  >
                    <TokenIcon token={selectedToToken} />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-bold text-white">
                        {selectedToToken?.symbol ?? "Select"}
                      </span>
                      <span className="block truncate text-[11px] text-[#94a3b8]">
                        {selectedToToken?.name ?? ""}
                      </span>
                    </span>
                    <ChevronDown aria-hidden="true" className="ml-auto shrink-0 text-slate-500" size={16} />
                  </button>
                  <div className="relative mt-3">
                    <button
                      className="flex items-center gap-2 rounded-lg border border-[#1e293b] bg-[#0d1527] px-3 py-2 text-xs transition-colors hover:border-[#3b82f6]"
                      onClick={() => setChainPicker(chainPicker === "to" ? null : "to")}
                      type="button"
                    >
                      <span className="text-[#94a3b8]">Network:</span>
                      <span className="font-semibold text-white">{chainName(toChainId)}</span>
                      <ChevronDown aria-hidden="true" className="text-slate-500" size={14} />
                    </button>
                    {chainPicker === "to" &&
                      chainPickerMenu(toChainId, (chainId) => {
                        setToChainId(chainId);
                        setToToken(undefined);
                        setQuote(null);
                        setQuoteError("");
                      })}
                  </div>
                </div>
              </div>

              {(quoteError || actionError) && (
                <div className="mt-4 flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300" role="alert">
                  <span>{quoteError || actionError}</span>
                </div>
              )}

              {quote?.estimate?.feeCosts && quote.estimate.feeCosts.length > 0 && (
                <p className="mt-3 text-center text-[11px] text-[#94a3b8]">
                  Includes provider fees
                  {quote.estimate.executionDuration
                    ? ` · est. ${Math.ceil(quote.estimate.executionDuration / 60)} min`
                    : ""}
                </p>
              )}

              <button
                className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-[#3b82f6] px-4 py-3.5 font-bold text-white transition-colors hover:bg-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300 disabled:cursor-not-allowed disabled:opacity-50"
                disabled={!canReview}
                onClick={() => {
                  setActionError("");
                  setTxHash("");
                  setView("history");
                  void requirePaymentPin(executeSwap);
                }}
                type="button"
              >
                {executingSwap || quoteLoading ? (
                  <>
                    <LoaderCircle aria-hidden="true" className="animate-spin" size={18} />
                    {executingSwap ? executionStep || "Processing..." : "Fetching quote..."}
                  </>
                ) : needsApproval ? (
                  "Review & approve swap"
                ) : (
                  "Review & swap"
                )}
              </button>

              {tokensLoading && (
                <p className="mt-3 text-center text-xs text-[#94a3b8]">Loading multi-chain assets...</p>
              )}
              {tokenLoadError && (
                <p className="mt-3 text-center text-xs text-red-300" role="alert">{tokenLoadError}</p>
              )}
            </>
          )}

          {view === "history" && (
            <div className="py-6">
              <div className="mb-4">{backButton}</div>
              <div className="mb-6 flex items-start gap-3">
                <ShieldCheck aria-hidden="true" className="mt-1 shrink-0 text-emerald-400" size={22} />
                <div>
                  <h2 className="text-xl font-bold text-white" id="swap-modal-title">
                    {txHash ? "Swap submitted" : "Processing swap"}
                  </h2>
                  <p className="mt-1 text-sm leading-6 text-[#94a3b8]">
                    {txHash
                      ? "Your swap transaction was submitted to the network. It may take a few minutes to settle."
                      : actionError
                        ? "The swap could not be completed."
                        : "Confirm the transaction in your connected wallet to finish the swap."}
                  </p>
                </div>
              </div>
              {txHash && (
                <p className="mb-4 break-all rounded-xl border border-[#1e293b] bg-[#16223f] p-3 font-mono text-xs text-[#94a3b8]">
                  {txHash}
                </p>
              )}
              {actionError && !txHash && (
                <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300" role="alert">
                  <span>{actionError}</span>
                </div>
              )}
              <button
                className="mt-4 w-full rounded-xl bg-[#3b82f6] px-4 py-3 font-bold text-white transition-colors hover:bg-blue-500"
                onClick={() => {
                  setView("convert");
                  setFromAmount("");
                  setQuote(null);
                }}
                type="button"
              >
                Done
              </button>
            </div>
          )}
        </div>

        {/* Token selector sheet */}
        {selectorSide && (
          <div className="absolute inset-0 z-20 flex flex-col rounded-3xl bg-[#0d1527]">
            <div className="flex items-center gap-3 border-b border-[#1e293b] p-4">
              <button
                aria-label="Back to swap"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-[#1e293b] bg-[#16223f] text-slate-300 transition-colors hover:border-[#3b82f6] hover:text-white"
                onClick={() => setSelectorSide(null)}
                type="button"
              >
                <ArrowLeft aria-hidden="true" size={18} />
              </button>
              <h3 className="text-base font-bold text-white">
                {selectorSide === "spend" ? "Select asset to pay" : "Select asset to receive"}
              </h3>
            </div>
            <div className="border-b border-[#1e293b] p-4">
              <div className="flex items-center gap-2 rounded-xl border border-[#1e293b] bg-[#16223f] px-3 py-2.5">
                <Search aria-hidden="true" className="text-slate-500" size={16} />
                <input
                  autoFocus
                  className="w-full bg-transparent text-sm text-white outline-none placeholder:text-slate-500"
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search by name, symbol or address"
                  type="text"
                  value={search}
                />
              </div>
              {!search.trim() && (
                <div className="mt-2.5 flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  <button
                    className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${networkFilter === "all" ? "border-[#3b82f6] bg-[#3b82f6]/15 text-white" : "border-[#1e293b] bg-[#16223f] text-[#94a3b8] hover:border-[#3b82f6]"}`}
                    onClick={() => setNetworkFilter("all")}
                    type="button"
                  >
                    All Networks
                  </button>
                  {SUPPORTED_CHAINS.map((chain) => (
                    <button
                      className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${networkFilter === chain.id ? "border-[#3b82f6] bg-[#3b82f6]/15 text-white" : "border-[#1e293b] bg-[#16223f] text-[#94a3b8] hover:border-[#3b82f6]"}`}
                      key={chain.id}
                      onClick={() => setNetworkFilter(chain.id)}
                      type="button"
                    >
                      {chain.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div
              className="flex-1 overflow-y-auto p-2"
              onScroll={(event) => {
                const el = event.currentTarget;
                if (el.scrollTop + el.clientHeight >= el.scrollHeight - 240) {
                  setVisibleTokenCount((count) =>
                    Math.min(count + 60, filteredTokens.length),
                  );
                }
              }}
            >
              {tokensLoading ? (
                <p className="py-10 text-center text-sm text-[#94a3b8]">Loading assets...</p>
              ) : filteredTokens.length ? (
                <>
                {filteredTokens.slice(0, visibleTokenCount).map((token) => {
                  const activeToken = selectorSide === "spend" ? selectedFromToken : selectedToToken;
                  const isSelected =
                    activeToken?.chainId === token.chainId &&
                    activeToken.address.toLowerCase() === token.address.toLowerCase();
                  return (
                    <button
                      className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition-colors hover:bg-[#16223f] ${isSelected ? "bg-[#16223f]" : ""}`}
                      key={`${token.chainId}-${token.address}`}
                      onClick={() => selectToken(selectorSide, token)}
                      type="button"
                    >
                      <TokenIcon token={token} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="truncate text-sm font-bold text-white">{token.symbol}</span>
                          <span className="shrink-0 rounded-md border border-[#1e293b] bg-[#0d1527] px-1.5 py-0.5 text-[10px] font-medium text-[#94a3b8]">
                            {chainName(token.chainId)}
                          </span>
                        </span>
                        <span className="block truncate text-[11px] text-[#94a3b8]">{token.name}</span>
                      </span>
                      {token.priceUSD && Number(token.priceUSD) > 0 && (
                        <span className="text-xs text-[#94a3b8]">
                          ${Number(token.priceUSD).toLocaleString(undefined, { maximumFractionDigits: 4 })}
                        </span>
                      )}
                    </button>
                  );
                })}
                {visibleTokenCount < filteredTokens.length && (
                  <p className="py-2 text-center text-[11px] text-[#64748b]">
                    Scroll for more assets…
                  </p>
                )}
                </>
              ) : (
                <p className="py-10 text-center text-sm text-[#94a3b8]">No supported assets match that search.</p>
              )}
            </div>
          </div>
        )}

      </section>
    </div>
  );
}
