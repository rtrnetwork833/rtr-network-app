"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  useAccount,
  useBalance,
  useEstimateGas,
  useGasPrice,
  useReadContract,
  useReadContracts,
  useSendTransaction,
  useSwitchChain,
  useWriteContract,
} from "wagmi";
import { useAppKit, useAppKitAccount, useAppKitNetwork } from "@reown/appkit/react";
import { BalanceUtil } from "@reown/appkit-controllers/utils";
import {
  encodeFunctionData,
  formatUnits,
  getAddress,
  isAddress,
  parseUnits,
  type Hash,
  type Address,
} from "viem";
import { arbitrum, base, bsc, mainnet, optimism, polygon } from "wagmi/chains";
import { createProfileTransaction } from "@/lib/profile-transactions";
import { usePaymentPin } from "@/components/PaymentPinProvider";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ArrowUpCircle,
  CheckCircle2,
  ChevronRight,
  ClipboardPaste,
  CreditCard,
  LoaderCircle,
  RefreshCw,
  Search,
  UsersRound,
  X,
} from "lucide-react";

interface CustomSendModalProps {
  onClose: () => void;
}

type Screen = "methods" | "onchain" | "internal" | "review" | "success";

type ReownBalance = Awaited<ReturnType<typeof BalanceUtil.getMyTokensWithBalance>>[number];
const emptyWalletTokens: ReownBalance[] = [];

interface WalletAsset {
  key: string;
  address: Address | null;
  symbol: string;
  name: string;
  decimals: number;
  logoUri?: string;
  isNative: boolean;
  chainId: number;
}

interface CatalogCoin {
  address: string;
  chainId: number;
  symbol: string;
  name: string;
  decimals: number;
  logoURI?: string;
  priceUSD?: string;
}

interface SendAsset {
  key: string;
  chainId: number;
  address: Address | null;
  symbol: string;
  name: string;
  decimals: number;
  logoURI?: string;
  isNative: boolean;
  isSolana?: boolean;
  balance?: bigint;
}

const SEND_CHAINS = [
  { id: base.id, name: "Base", symbol: "ETH", logo: "https://assets.coingecko.com/asset_platforms/images/131/small/base.jpeg" },
  { id: mainnet.id, name: "Ethereum", symbol: "ETH", logo: "https://assets.coingecko.com/coins/images/279/small/ethereum.png" },
  { id: bsc.id, name: "BNB Chain", symbol: "BNB", logo: "https://assets.coingecko.com/coins/images/825/small/bnb-icon2_2x.png" },
  { id: polygon.id, name: "Polygon", symbol: "POL", logo: "https://assets.coingecko.com/coins/images/4713/small/polygon.png" },
  { id: arbitrum.id, name: "Arbitrum", symbol: "ETH", logo: "https://assets.coingecko.com/coins/images/16547/small/photo_2023-03-29_21.47.00.jpeg" },
  { id: optimism.id, name: "Optimism", symbol: "ETH", logo: "https://assets.coingecko.com/coins/images/25244/small/Optimism.png" },
] as const;

const SOLANA_CHAIN_ID = 1151111081099710;
const SOLANA_CHAIN_INFO = {
  id: SOLANA_CHAIN_ID,
  name: "Solana (SPL)",
  symbol: "SOL",
  logo: "https://assets.coingecko.com/coins/images/4128/small/solana.png",
};
const ALL_SEND_CHAINS = [...SEND_CHAINS, SOLANA_CHAIN_INFO] as const;
const CATALOG_CHAINS_PARAM = "8453,1,56,137,42161,10,1151111081099710";
const PER_CHAIN_CATALOG_LIMIT = 80;

const SOLANA_ADDRESS_PATTERN = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

function isSolanaAddress(value: string) {
  return SOLANA_ADDRESS_PATTERN.test(value.trim());
}

interface NativeBalanceInfo {
  value: bigint;
  decimals: number;
  symbol: string;
}

// Per-chain native balance probe — rendered once per supported chain so the
// asset list can include live multi-chain balances without hook loops.
function AssetIcon({ logoURI, symbol }: { logoURI?: string; symbol: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#1e293b] bg-[#0d1527]">
      {logoURI && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          alt=""
          className="h-full w-full object-cover"
          onError={() => setFailed(true)}
          src={logoURI}
        />
      ) : (
        <span className="text-[11px] font-bold text-blue-300">{symbol.slice(0, 4)}</span>
      )}
    </span>
  );
}

function ChainNativeProbe({
  chainId,
  address,
  onResult,
}: {
  chainId: number;
  address: Address;
  onResult: (chainId: number, info: NativeBalanceInfo | null, failed: boolean) => void;
}) {
  const balance = useBalance({
    address,
    chainId,
    query: { refetchInterval: 15_000, retry: 1 },
  });
  const { data, isPending, isError } = balance;
  useEffect(() => {
    onResult(
      chainId,
      data ? { value: data.value, decimals: data.decimals, symbol: data.symbol } : null,
      isError,
    );
  }, [chainId, data, isError, onResult]);
  return null;
}

const erc20Abi = [
  {
    inputs: [{ name: "_owner", type: "address" }],
    name: "balanceOf",
    outputs: [{ name: "balance", type: "uint256" }],
    stateMutability: "view",
    type: "function",
  },
  {
    inputs: [
      { name: "_to", type: "address" },
      { name: "_value", type: "uint256" },
    ],
    name: "transfer",
    outputs: [{ name: "", type: "bool" }],
    stateMutability: "nonpayable",
    type: "function",
  },
] as const;

const nativeTokenAddress = "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee";

function parseTokenAmount(value: string, decimals: number) {
  if (!value || !/^\d*\.?\d*$/.test(value) || value === "." || value === "") return null;
  try {
    return parseUnits(value, decimals);
  } catch {
    return null;
  }
}

function formatTokenAmount(value: bigint, decimals: number) {
  return formatUnits(value, decimals).replace(/(\.\d*?[1-9])0+$|\.0+$/, "$1");
}

function conciseAmount(value: bigint, decimals: number, precision = 6) {
  const formatted = formatTokenAmount(value, decimals);
  const [whole, fraction] = formatted.split(".");
  const visiblePrecision =
    fraction && !/[1-9]/.test(fraction.slice(0, precision)) && /[1-9]/.test(fraction.slice(precision))
      ? 12
      : precision;
  return fraction
    ? `${whole}.${fraction.slice(0, visiblePrecision)}`.replace(/0+$/, "").replace(/\.$/, "")
    : whole;
}

export default function CustomSendModal({ onClose }: CustomSendModalProps) {
  const { requirePaymentPin } = usePaymentPin();
  const { address, chainId, isConnected } = useAccount();
  const { address: appKitAddress, isConnected: isAppKitConnected } = useAppKitAccount();
  const { address: solanaAccountAddress } = useAppKitAccount({ namespace: "solana" });
  const { caipNetwork } = useAppKitNetwork();
  const { open } = useAppKit();
  const { switchChainAsync, isPending: isSwitchingChain } = useSwitchChain();
  const { sendTransactionAsync, isPending: isNativePending, error: nativeError } = useSendTransaction();
  const { writeContractAsync, isPending: isTokenPending, error: tokenError } = useWriteContract();

  const [screen, setScreen] = useState<Screen>("methods");
  const [selectedTokenKey, setSelectedTokenKey] = useState("");
  const [destinationAddress, setDestinationAddress] = useState("");
  const [amount, setAmount] = useState("");
  const [sendError, setSendError] = useState("");
  const [isGeneratingWithdrawal, setIsGeneratingWithdrawal] = useState(false);
  const [transactionHash, setTransactionHash] = useState("");
  const [assetSnapshot, setAssetSnapshot] = useState<{
    address: string;
    refreshCount: number;
    tokens: ReownBalance[];
    error?: string;
  } | null>(null);
  const [assetRefreshCount, setAssetRefreshCount] = useState(0);
  const [nativeBalances, setNativeBalances] = useState<Record<number, NativeBalanceInfo | null>>({});
  const [nativeProbeFailed, setNativeProbeFailed] = useState<Record<number, boolean>>({});
  const [assetPickerOpen, setAssetPickerOpen] = useState(false);
  const [assetSearch, setAssetSearch] = useState("");
  const [assetNetworkFilter, setAssetNetworkFilter] = useState<"all" | number>("all");
  const [visibleAssetCount, setVisibleAssetCount] = useState(60);
  const [profileSolanaAddress, setProfileSolanaAddress] = useState<string | null>(null);
  const [solanaBalanceLamports, setSolanaBalanceLamports] = useState<bigint | null>(null);

  const handleNativeProbeResult = useMemo(
    () => (chainId: number, info: NativeBalanceInfo | null, failed: boolean) => {
      setNativeBalances((current) =>
        current[chainId] === info ? current : { ...current, [chainId]: info },
      );
      setNativeProbeFailed((current) =>
        current[chainId] === failed ? current : { ...current, [chainId]: failed },
      );
    },
    [],
  );

  const walletAddress = address ?? (appKitAddress && isAddress(appKitAddress) ? getAddress(appKitAddress) : undefined);
  const walletSessionConnected = Boolean((isConnected || isAppKitConnected) && walletAddress);
  const balanceAddress = walletSessionConnected ? walletAddress : undefined;
  const isBaseNetwork = caipNetwork?.caipNetworkId === `eip155:${base.id}`;
  const snapshotMatchesWallet =
    Boolean(balanceAddress && assetSnapshot?.address === balanceAddress.toLowerCase());
  const assetListLoading = Boolean(
    balanceAddress &&
    isBaseNetwork &&
    (!snapshotMatchesWallet || assetSnapshot?.refreshCount !== assetRefreshCount),
  );
  const assetListError =
    snapshotMatchesWallet && assetSnapshot?.refreshCount === assetRefreshCount
      ? assetSnapshot.error ?? ""
      : "";
  const discoveredTokens =
    snapshotMatchesWallet && assetSnapshot?.refreshCount === assetRefreshCount
      ? assetSnapshot.tokens
      : emptyWalletTokens;

  useEffect(() => {
    let active = true;

    if (!walletSessionConnected || !balanceAddress || !caipNetwork || !isBaseNetwork) {
      return () => {
        active = false;
      };
    }

    const snapshotAddress = balanceAddress.toLowerCase();
    void BalanceUtil.getMyTokensWithBalance({
      address: balanceAddress,
      caipNetwork,
      forceUpdate: String(assetRefreshCount),
    })
      .then((tokens) => {
        if (active) {
          setAssetSnapshot({
            address: snapshotAddress,
            refreshCount: assetRefreshCount,
            tokens,
          });
        }
      })
      .catch((error: unknown) => {
        console.error("Unable to load wallet assets for sending:", error);
        if (active) {
          setAssetSnapshot({
            address: snapshotAddress,
            refreshCount: assetRefreshCount,
            tokens: [],
            error: "Unable to load wallet assets. Please refresh and try again.",
          });
        }
      });

    return () => {
      active = false;
    };
  }, [assetRefreshCount, balanceAddress, caipNetwork, isBaseNetwork, walletSessionConnected]);

  // Live multi-chain token catalog (same blue-chip sorted feed as Deposit/Swap).
  const catalogQuery = useQuery({
    queryKey: ["send-asset-catalog", CATALOG_CHAINS_PARAM],
    queryFn: async () => {
      const response = await fetch(`/api/swap?catalog=1&chains=${CATALOG_CHAINS_PARAM}`);
      if (!response.ok) throw new Error("Unable to load the asset catalog.");
      const data = (await response.json()) as { coins?: CatalogCoin[] };
      return Array.isArray(data.coins) ? data.coins : [];
    },
    staleTime: Infinity,
    enabled: screen === "onchain" || assetPickerOpen,
  });

  // Resolve the user's permanent Solana address: live Reown account first,
  // then the address stored on their Supabase profile.
  const solanaAddress = solanaAccountAddress ?? profileSolanaAddress;
  useEffect(() => {
    if (solanaAccountAddress || profileSolanaAddress) return;
    let active = true;
    void fetch("/api/profile/wallet", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { solanaAddress?: string | null } | null) => {
        if (active && typeof body?.solanaAddress === "string" && body.solanaAddress) {
          setProfileSolanaAddress(body.solanaAddress);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [solanaAccountAddress, profileSolanaAddress]);

  // Live SOL balance via public Solana RPC (lamports → SOL, 9 decimals).
  useEffect(() => {
    if (!solanaAddress) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSolanaBalanceLamports(null);
      return;
    }
    let active = true;
    void fetch("https://api.mainnet-beta.solana.com", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "getBalance",
        params: [solanaAddress],
      }),
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { result?: { value?: number } } | null) => {
        if (active && typeof body?.result?.value === "number") {
          setSolanaBalanceLamports(BigInt(body.result.value));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [solanaAddress]);

  const assetCandidates = useMemo(() => {
    const uniqueAssets = new Map<string, WalletAsset>();
    for (const token of discoveredTokens) {
      const caipChainId = `eip155:${base.id}`;
      const caipPrefix = `${caipChainId}:`;
      if (token.chainId !== caipChainId) continue;
      const decimals = Number(token.quantity?.decimals);
      if (!Number.isInteger(decimals) || decimals < 0) continue;
      const reportedBalance = parseTokenAmount(token.quantity?.numeric ?? "", decimals);
      if (reportedBalance === null || reportedBalance <= BigInt(0)) continue;
      const rawAddress = token.address
        ? token.address.startsWith(caipPrefix)
          ? token.address.slice(caipPrefix.length)
          : token.address
        : nativeTokenAddress;
      if (!isAddress(rawAddress)) continue;
      const isNative = rawAddress.toLowerCase() === nativeTokenAddress;
      const key = `${caipPrefix}${rawAddress}`.toLowerCase();
      if (!uniqueAssets.has(key)) {
        uniqueAssets.set(key, {
          key,
          address: isNative ? null : getAddress(rawAddress),
          symbol: token.symbol,
          name: token.name,
          decimals,
          logoUri: token.iconUrl || undefined,
          isNative,
          chainId: base.id,
        });
      }
    }
    return [...uniqueAssets.values()];
  }, [discoveredTokens]);

  const nativeBalance = useBalance({
    address: balanceAddress,
    chainId: base.id,
    query: {
      enabled: Boolean(balanceAddress && assetCandidates.some((token) => token.isNative)),
      refetchInterval: 12_000,
    },
  });
  const erc20Assets = assetCandidates.filter(
    (token): token is WalletAsset & { address: Address } => !token.isNative && token.address !== null,
  );
  const erc20Balances = useReadContracts({
    contracts: balanceAddress
      ? erc20Assets.map((token) => ({
          address: token.address,
          abi: erc20Abi,
          functionName: "balanceOf",
          args: [balanceAddress],
          chainId: base.id,
        }))
      : [],
    query: {
      enabled: Boolean(balanceAddress && erc20Assets.length),
      refetchInterval: 12_000,
    },
  });

  // Multi-chain native assets (Ethereum, BNB Chain, Polygon, Arbitrum,
  // Optimism) powered by the per-chain balance probes rendered below.
  const otherChainNativeAssets = useMemo(() => {
    return SEND_CHAINS.filter((chain) => chain.id !== base.id).map((chain) => ({
      key: `eip155:${chain.id}:native`,
      address: null,
      symbol: chain.symbol,
      name: `${chain.name} Native`,
      decimals: nativeBalances[chain.id]?.decimals ?? 18,
      logoUri: chain.logo,
      isNative: true,
      chainId: chain.id,
      balance: nativeBalances[chain.id]?.value,
    }));
  }, [nativeBalances]);

  const liveAssets = useMemo(() => {
    let erc20Index = 0;
    const baseAssets = assetCandidates.flatMap((token) => {
      const balance = token.isNative
        ? nativeBalance.data?.value
        : erc20Balances.data?.[erc20Index++]?.result;
      return typeof balance === "bigint" && balance > BigInt(0)
        ? [{ ...token, balance }]
        : [];
    });
    const multiChainAssets = otherChainNativeAssets.filter(
      (token): token is typeof token & { balance: bigint } =>
        typeof token.balance === "bigint" && token.balance > BigInt(0),
    );
    return [...baseAssets, ...multiChainAssets];
  }, [assetCandidates, erc20Balances.data, nativeBalance.data?.value, otherChainNativeAssets]);

  // Full multi-chain asset catalog: every EVM chain contributes its native
  // asset plus its top LI.FI tokens; Solana contributes native SOL.
  const catalogAssets = useMemo<SendAsset[]>(() => {
    const evmChainIds = new Set<number>(SEND_CHAINS.map((chain) => chain.id));
    const coinsByChain = new Map<number, CatalogCoin[]>();
    for (const coin of catalogQuery.data ?? []) {
      if (!evmChainIds.has(coin.chainId)) continue;
      if (
        !coin.address ||
        !coin.symbol ||
        coin.address.toLowerCase() === nativeTokenAddress ||
        !Number.isInteger(coin.decimals) ||
        coin.decimals < 0 ||
        coin.decimals > 36
      ) {
        continue;
      }
      const list = coinsByChain.get(coin.chainId) ?? [];
      if (list.length < PER_CHAIN_CATALOG_LIMIT) list.push(coin);
      coinsByChain.set(coin.chainId, list);
    }
    const assets: SendAsset[] = [];
    for (const chain of SEND_CHAINS) {
      const info = nativeBalances[chain.id];
      assets.push({
        key: `${chain.id}:native`,
        chainId: chain.id,
        address: null,
        symbol: chain.symbol,
        name: `${chain.name} Native`,
        decimals: info?.decimals ?? 18,
        logoURI: chain.logo,
        isNative: true,
        balance: info?.value,
      });
      for (const coin of coinsByChain.get(chain.id) ?? []) {
        assets.push({
          key: `${chain.id}:${coin.address.toLowerCase()}`,
          chainId: coin.chainId,
          address: isAddress(coin.address) ? getAddress(coin.address) : null,
          symbol: coin.symbol,
          name: coin.name,
          decimals: coin.decimals,
          logoURI: coin.logoURI,
          isNative: false,
        });
      }
    }
    if (solanaAddress) {
      assets.push({
        key: `${SOLANA_CHAIN_ID}:native`,
        chainId: SOLANA_CHAIN_ID,
        address: null,
        symbol: "SOL",
        name: "Solana",
        decimals: 9,
        logoURI: SOLANA_CHAIN_INFO.logo,
        isNative: true,
        isSolana: true,
        balance: solanaBalanceLamports ?? undefined,
      });
    }
    return assets;
  }, [catalogQuery.data, nativeBalances, solanaAddress, solanaBalanceLamports]);

  // Merge discovered positive-balance assets over the catalog so holdings
  // always sort to the top while every supported coin stays browsable.
  const allSendAssets = useMemo<SendAsset[]>(() => {
    const map = new Map<string, SendAsset>();
    for (const asset of catalogAssets) map.set(asset.key, asset);
    for (const token of liveAssets) {
      const rawKey = `${token.chainId}:${(token.address ?? nativeTokenAddress).toLowerCase()}`;
      const existing = map.get(rawKey);
      if (existing) {
        map.set(rawKey, { ...existing, balance: token.balance });
      } else {
        map.set(rawKey, {
          key: rawKey,
          chainId: token.chainId,
          address: token.address,
          symbol: token.symbol,
          name: token.name,
          decimals: token.decimals,
          logoURI: token.logoUri,
          isNative: token.isNative,
          balance: token.balance,
        });
      }
    }
    return [...map.values()].sort(
      (a, b) =>
        Number(b.balance !== undefined && b.balance > BigInt(0)) -
        Number(a.balance !== undefined && a.balance > BigInt(0)),
    );
  }, [catalogAssets, liveAssets]);

  const filteredPickerAssets = useMemo(() => {
    const query = assetSearch.trim().toLowerCase();
    const pool =
      assetNetworkFilter === "all"
        ? allSendAssets
        : allSendAssets.filter((asset) => asset.chainId === assetNetworkFilter);
    if (!query) return pool;
    return pool.filter(
      (asset) =>
        asset.symbol.toLowerCase().includes(query) ||
        asset.name.toLowerCase().includes(query),
    );
  }, [allSendAssets, assetSearch, assetNetworkFilter]);

  const selectedToken =
    allSendAssets.find((asset) => asset.key === selectedTokenKey) ??
    allSendAssets.find((asset) => asset.balance !== undefined && asset.balance > BigInt(0)) ??
    allSendAssets[0];

  // Lazily fetch the balance of whichever catalog token is selected so users
  // can send any supported coin, not just discovered holdings.
  const selectedErc20Balance = useReadContract({
    address:
      selectedToken && !selectedToken.isNative && !selectedToken.isSolana && selectedToken.address
        ? selectedToken.address
        : undefined,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: balanceAddress ? [balanceAddress] : undefined,
    chainId: selectedToken?.chainId,
    query: {
      enabled: Boolean(
        balanceAddress &&
          selectedToken &&
          !selectedToken.isNative &&
          !selectedToken.isSolana &&
          selectedToken.address &&
          selectedToken.balance === undefined,
      ),
      refetchInterval: 12_000,
    },
  });

  const amountValue = selectedToken ? parseTokenAmount(amount, selectedToken.decimals) : null;
  const isSolanaSend = selectedToken?.isSolana === true || selectedToken?.chainId === SOLANA_CHAIN_ID;
  const evmDestination =
    !isSolanaSend && isAddress(destinationAddress) ? getAddress(destinationAddress) : undefined;
  const solanaDestination =
    isSolanaSend && isSolanaAddress(destinationAddress) ? destinationAddress.trim() : undefined;
  const destinationLooksValid = isSolanaSend ? Boolean(solanaDestination) : Boolean(evmDestination);
  const tokenBalance =
    selectedToken?.balance ??
    (typeof selectedErc20Balance.data === "bigint" ? selectedErc20Balance.data : undefined);
  const balanceKnown = Boolean(selectedToken && typeof tokenBalance === "bigint");
  const wagmiSessionMatches =
    Boolean(isConnected && address && walletAddress && address.toLowerCase() === walletAddress.toLowerCase());
  const assetBalanceLoading = Boolean(
    assetCandidates.length &&
    ((assetCandidates.some((token) => token.isNative) && nativeBalance.isPending) ||
      (erc20Assets.length > 0 && erc20Balances.isPending)),
  );
  const assetBalanceError =
    nativeBalance.isError ||
    Boolean(erc20Balances.data?.some((result) => result.status === "failure"));
  const insufficientBalance =
    balanceKnown && amountValue !== null && tokenBalance !== undefined && amountValue > tokenBalance;
  const amountIsPositive = amountValue !== null && amountValue > BigInt(0);
  const validForm = Boolean(
    walletSessionConnected &&
    selectedToken &&
    destinationLooksValid &&
    amountIsPositive &&
    balanceKnown &&
    !insufficientBalance &&
    (selectedToken.isNative || selectedToken.address),
  );
  const solanaSendBlocked = isSolanaSend;
  const sendChainId = selectedToken?.chainId ?? base.id;
  const sendChainName =
    ALL_SEND_CHAINS.find((chain) => chain.id === sendChainId)?.name ?? "this network";
  const sendChainSymbol =
    ALL_SEND_CHAINS.find((chain) => chain.id === sendChainId)?.symbol ?? "ETH";
  const estimateReady = Boolean(
    screen === "review" &&
    validForm &&
    walletSessionConnected &&
    wagmiSessionMatches &&
    chainId === sendChainId,
  );

  const transferData =
    selectedToken && !selectedToken.isNative && evmDestination && amountValue !== null
      ? encodeFunctionData({
          abi: erc20Abi,
          functionName: "transfer",
          args: [evmDestination, amountValue],
        })
      : undefined;
  const gasEstimate = useEstimateGas({
    account: address,
    to: selectedToken?.isNative ? evmDestination : (selectedToken?.address ?? undefined),
    value: selectedToken?.isNative ? amountValue ?? undefined : undefined,
    data: selectedToken && !selectedToken.isNative ? transferData : undefined,
    chainId: sendChainId,
    query: { enabled: estimateReady, retry: false },
  });
  const gasPrice = useGasPrice({
    chainId: sendChainId,
    query: { enabled: estimateReady, retry: false },
  });
  const estimatedFee =
    gasEstimate.data !== undefined && gasPrice.data !== undefined
      ? gasEstimate.data * gasPrice.data
      : undefined;
  const transactionPending = isNativePending || isTokenPending;

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const returnToMethods = () => {
    setScreen("methods");
    setSendError("");
  };

  const openReview = () => {
    setSendError("");
    setScreen("review");
  };

  const handleFiatWithdrawal = async (paymentPin: string) => {
    if (isGeneratingWithdrawal) return;
    setSendError("");

    const checkoutWindow = window.open("about:blank", "_blank");
    if (!checkoutWindow) {
      setSendError("Allow pop-ups for this site to open the secure withdrawal terminal.");
      return;
    }
    checkoutWindow.opener = null;
    setIsGeneratingWithdrawal(true);

    try {
      await createProfileTransaction({
        transactionType: "withdrawal",
        status: "pending",
        platform: "Meld",
      });

      const response = await fetch("/api/checkout/offramp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentPin }),
        cache: "no-store",
      });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const message =
          typeof body === "object" &&
          body !== null &&
          "error" in body &&
          typeof body.error === "string"
            ? body.error
            : "Unable to create the secure withdrawal terminal.";
        throw new Error(message);
      }

      if (
        typeof body !== "object" ||
        body === null ||
        !("sessionUrl" in body) ||
        typeof body.sessionUrl !== "string"
      ) {
        throw new Error("The withdrawal provider returned an invalid checkout session.");
      }

      const sessionUrl = new URL(body.sessionUrl);
      if (sessionUrl.protocol !== "https:") {
        throw new Error("The withdrawal provider returned an insecure checkout URL.");
      }
      checkoutWindow.location.replace(sessionUrl.toString());
    } catch (error) {
      checkoutWindow.close();
      console.error("Unable to create Meld withdrawal checkout:", error);
      setSendError(error instanceof Error ? error.message : "Unable to open the secure withdrawal terminal.");
    } finally {
      setIsGeneratingWithdrawal(false);
    }
  };

  const handleSend = async (_paymentPin: string) => {
    setSendError("");
    if (!walletSessionConnected || !selectedToken || !destinationLooksValid || amountValue === null || !validForm) {
      setSendError("Check the destination, amount, and available balance before continuing.");
      return;
    }
    if (solanaSendBlocked || !evmDestination) {
      setSendError("Solana transfers are not yet supported. Please send an EVM asset instead.");
      return;
    }
    try {
      if (!wagmiSessionMatches) {
        await open();
        return;
      }
      if (chainId !== sendChainId) {
        await switchChainAsync({ chainId: sendChainId });
      }
      if (gasEstimate.data === undefined || gasPrice.data === undefined) {
        setSendError("A network fee estimate is required before sending.");
        return;
      }

      const amountNumber = Number(amount);
      if (!Number.isFinite(amountNumber)) {
        setSendError("Enter a valid amount before sending.");
        return;
      }
      await createProfileTransaction({
        transactionType: "withdrawal",
        status: "pending",
        platform: "Native",
      });

      let hash: Hash;
      if (selectedToken.isNative) {
        hash = await sendTransactionAsync({
          to: evmDestination,
          value: amountValue,
          chainId: sendChainId,
        });
      } else {
        if (!selectedToken.address) throw new Error("The selected token contract is unavailable.");
        hash = await writeContractAsync({
          address: selectedToken.address,
          abi: erc20Abi,
          functionName: "transfer",
          args: [evmDestination, amountValue],
          chainId: sendChainId,
        });
      }

      setTransactionHash(hash);
      setScreen("success");
    } catch (error) {
      console.error("Transaction failed:", error);
      setSendError(error instanceof Error ? error.message : "Transaction failed. Please try again.");
    }
  };

  const backButton = (
    <button
      aria-label={
        screen === "methods" || screen === "success"
          ? "Close Send Crypto"
          : screen === "review"
            ? "Back to on-chain send"
            : "Back to select method"
      }
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#1e293b] bg-[#16223f] text-slate-300 transition-colors hover:border-[#3b82f6] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3b82f6]"
      onClick={() => {
        if (screen === "methods" || screen === "success") onClose();
        else if (screen === "review") setScreen("onchain");
        else returnToMethods();
      }}
      type="button"
    >
      <ArrowLeft aria-hidden="true" size={19} />
    </button>
  );

  return (
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto bg-[#0d1527] p-0 backdrop-blur-md sm:px-6 sm:pb-6"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        aria-labelledby="send-modal-title"
        aria-modal="true"
        className="send-modal-sheet relative min-h-dvh w-full max-w-lg border border-[#1e293b] bg-[#0d1527] p-5 pb-10 shadow-[0_24px_100px_rgba(0,0,0,0.55)] sm:min-h-0 sm:rounded-3xl sm:p-7"
        role="dialog"
      >
        <div className="send-modal-view" key={screen}>
          {screen === "methods" && (
            <>
              <div className="mb-7 flex items-center gap-3">
                {backButton}
                <div className="min-w-0">
                  <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl" id="send-modal-title">
                    Select method
                  </h2>
                  <p className="mt-2 text-sm leading-6 text-[#94a3b8]">
                    Choose how you would like to send your crypto.
                  </p>
                </div>
              </div>
              <div className="space-y-3">
                <button
                  aria-busy={isGeneratingWithdrawal}
                  className="group flex w-full items-center gap-4 rounded-2xl border border-[#1e293b] bg-[#16223f] p-4 text-left transition-all duration-200 hover:border-[#3b82f6] hover:bg-[#192949] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3b82f6] disabled:cursor-not-allowed disabled:opacity-70 sm:p-5"
                  disabled={isGeneratingWithdrawal}
                  onClick={() => void requirePaymentPin(handleFiatWithdrawal)}
                  type="button"
                >
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#1e293b] bg-[#0d1527] text-white transition-colors group-hover:border-blue-500/50">
                    {isGeneratingWithdrawal ? (
                      <LoaderCircle aria-hidden="true" className="animate-spin text-blue-300" size={23} />
                    ) : (
                      <CreditCard aria-hidden="true" size={23} strokeWidth={1.8} />
                    )}
                  </span>
                  <span aria-live="polite" className="min-w-0 flex-1">
                    <span className="block font-semibold text-white">Fiat Withdrawal</span>
                    <span className="mt-1 block text-sm leading-5 text-[#94a3b8]">
                      {isGeneratingWithdrawal
                        ? "Generating secure withdrawal terminal..."
                        : "Withdraw to Bank Transfer, Card, or local mobile wallets"}
                    </span>
                  </span>
                  {isGeneratingWithdrawal ? (
                    <LoaderCircle aria-hidden="true" className="animate-spin text-blue-300" size={20} />
                  ) : (
                    <ChevronRight aria-hidden="true" className="shrink-0 text-slate-500 transition-colors group-hover:text-[#3b82f6]" size={20} />
                  )}
                </button>

                <button
                  className="group flex w-full items-center gap-4 rounded-2xl border border-[#1e293b] bg-[#16223f] p-4 text-left transition-all duration-200 hover:border-[#3b82f6] hover:bg-[#192949] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3b82f6] sm:p-5"
                  onClick={() => setScreen("onchain")}
                  type="button"
                >
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#1e293b] bg-[#0d1527] text-white transition-colors group-hover:border-blue-500/50">
                    <ArrowUpCircle aria-hidden="true" size={23} strokeWidth={1.8} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-white">On Chain</span>
                    <span className="mt-1 block text-sm leading-5 text-[#94a3b8]">
                      Send cryptocurrency to another exchange
                    </span>
                  </span>
                  <ChevronRight aria-hidden="true" className="shrink-0 text-slate-500 transition-colors group-hover:text-[#3b82f6]" size={20} />
                </button>

                <button
                  className="group flex w-full items-center gap-4 rounded-2xl border border-[#1e293b] bg-[#16223f] p-4 text-left transition-all duration-200 hover:border-[#3b82f6] hover:bg-[#192949] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3b82f6] sm:p-5"
                  onClick={() => setScreen("internal")}
                  type="button"
                >
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#1e293b] bg-[#0d1527] text-white transition-colors group-hover:border-blue-500/50">
                    <UsersRound aria-hidden="true" size={23} strokeWidth={1.8} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-white">Send to RTR users</span>
                    <span className="mt-1 block text-sm leading-5 text-[#94a3b8]">Send via phone or Email</span>
                  </span>
                  <ChevronRight aria-hidden="true" className="shrink-0 text-slate-500 transition-colors group-hover:text-[#3b82f6]" size={20} />
                </button>
              </div>
              {screen === "methods" && sendError && (
                <p className="mt-3 text-sm text-red-300" role="alert">{sendError}</p>
              )}
            </>
          )}

          {(screen === "internal" || screen === "onchain") && (
            <div className="mb-7 flex items-center gap-3">
              {backButton}
              <h2 className="min-w-0 pt-1.5 text-xl font-bold tracking-tight text-white sm:text-2xl" id="send-modal-title">
                {screen === "internal" ? "Send to RTR users" : "On-Chain Send"}
              </h2>
            </div>
          )}

          {screen === "internal" && (
            <div className="flex min-h-64 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-600 bg-[#16223f] px-6 py-10 text-center">
              <UsersRound aria-hidden="true" className="mb-5 text-blue-400" size={32} />
              <p className="font-medium text-white">Internal transfers</p>
              <p className="mt-2 max-w-xs text-sm leading-6 text-[#94a3b8]">
                Sending to RTR users by phone or email will be available here.
              </p>
            </div>
          )}

          {screen === "onchain" && (
            <div className="space-y-5">
              <div>
                <div className="mb-2 flex items-center justify-between gap-3">
                  <label className="text-sm font-medium text-[#94a3b8]" htmlFor="send-asset">
                    Asset
                  </label>
                  <button
                    aria-label="Refresh wallet assets"
                    className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-blue-300 transition-colors hover:bg-[#16223f] hover:text-white disabled:opacity-50"
                    disabled={assetListLoading || !walletSessionConnected || !isBaseNetwork}
                    onClick={() => {
                      void nativeBalance.refetch();
                      void erc20Balances.refetch();
                      setAssetRefreshCount((count) => count + 1);
                    }}
                    type="button"
                  >
                    <RefreshCw aria-hidden="true" className={assetListLoading ? "animate-spin" : ""} size={14} />
                    Refresh
                  </button>
                </div>
                <button
                  aria-busy={catalogQuery.isLoading}
                  className="flex w-full items-center gap-3 rounded-xl border border-[#1e293b] bg-[#16223f] px-4 py-3 text-left transition-colors hover:border-[#3b82f6] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#3b82f6]"
                  onClick={() => {
                    setAssetPickerOpen(true);
                    setAssetSearch("");
                    setAssetNetworkFilter("all");
                    setVisibleAssetCount(60);
                  }}
                  type="button"
                >
                  {selectedToken ? (
                    <>
                      <AssetIcon logoURI={selectedToken.logoURI} symbol={selectedToken.symbol} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="truncate text-sm font-bold text-white">{selectedToken.symbol}</span>
                          <span className="shrink-0 rounded-md border border-[#1e293b] bg-[#0d1527] px-1.5 py-0.5 text-[10px] font-medium text-[#94a3b8]">
                            {ALL_SEND_CHAINS.find((chain) => chain.id === selectedToken.chainId)?.name ?? "Network"}
                          </span>
                        </span>
                        <span className="block truncate text-[11px] text-[#94a3b8]">{selectedToken.name}</span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block text-xs font-semibold text-white">
                          {tokenBalance !== undefined
                            ? `${formatTokenAmount(tokenBalance, selectedToken.decimals)} ${selectedToken.symbol}`
                            : "—"}
                        </span>
                        <span className="block text-[10px] text-[#64748b]">Available</span>
                      </span>
                    </>
                  ) : (
                    <span className="text-sm text-[#94a3b8]">
                      {walletSessionConnected ? "Select an asset" : "Connect a wallet to send"}
                    </span>
                  )}
                  <ChevronRight aria-hidden="true" className="shrink-0 text-slate-500" size={18} />
                </button>
                {assetPickerOpen && (
                  <div className="absolute inset-0 z-20 flex flex-col rounded-3xl bg-[#0d1527]">
                    <div className="flex items-center gap-3 border-b border-[#1e293b] p-4">
                      <button
                        aria-label="Back to send form"
                        className="flex h-10 w-10 items-center justify-center rounded-full border border-[#1e293b] bg-[#16223f] text-slate-300 transition-colors hover:border-[#3b82f6] hover:text-white"
                        onClick={() => setAssetPickerOpen(false)}
                        type="button"
                      >
                        <ArrowLeft aria-hidden="true" size={18} />
                      </button>
                      <h3 className="text-base font-bold text-white">Select asset</h3>
                    </div>
                    <div className="border-b border-[#1e293b] p-4">
                      <div className="flex items-center gap-2 rounded-xl border border-[#1e293b] bg-[#16223f] px-3 py-2.5">
                        <Search aria-hidden="true" className="text-slate-500" size={16} />
                        <input
                          autoFocus
                          className="w-full bg-transparent text-sm text-white outline-none placeholder:text-slate-500"
                          onChange={(event) => {
                            setAssetSearch(event.target.value);
                            setVisibleAssetCount(60);
                          }}
                          placeholder="Search coins across all networks"
                          type="text"
                          value={assetSearch}
                        />
                      </div>
                      <div className="mt-2.5 flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                        <button
                          className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${assetNetworkFilter === "all" ? "border-[#3b82f6] bg-[#3b82f6]/15 text-white" : "border-[#1e293b] bg-[#16223f] text-[#94a3b8] hover:border-[#3b82f6]"}`}
                          onClick={() => { setAssetNetworkFilter("all"); setVisibleAssetCount(60); }}
                          type="button"
                        >
                          All Networks
                        </button>
                        {ALL_SEND_CHAINS.map((chain) => (
                          <button
                            className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${assetNetworkFilter === chain.id ? "border-[#3b82f6] bg-[#3b82f6]/15 text-white" : "border-[#1e293b] bg-[#16223f] text-[#94a3b8] hover:border-[#3b82f6]"}`}
                            key={chain.id}
                            onClick={() => { setAssetNetworkFilter(chain.id); setVisibleAssetCount(60); }}
                            type="button"
                          >
                            {chain.name}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div
                      className="flex-1 overflow-y-auto p-2"
                      onScroll={(event) => {
                        const el = event.currentTarget;
                        if (el.scrollTop + el.clientHeight >= el.scrollHeight - 240) {
                          setVisibleAssetCount((count) => Math.min(count + 60, filteredPickerAssets.length));
                        }
                      }}
                    >
                      {catalogQuery.isLoading && allSendAssets.length <= SEND_CHAINS.length + 1 ? (
                        <p className="py-10 text-center text-sm text-[#94a3b8]">Loading assets...</p>
                      ) : filteredPickerAssets.length ? (
                        <>
                          {filteredPickerAssets.slice(0, visibleAssetCount).map((asset) => {
                            const isSelected = selectedToken?.key === asset.key;
                            return (
                              <button
                                className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition-colors hover:bg-[#16223f] ${isSelected ? "bg-[#16223f]" : ""}`}
                                key={asset.key}
                                onClick={() => {
                                  setSelectedTokenKey(asset.key);
                                  setAmount("");
                                  setSendError("");
                                  setAssetPickerOpen(false);
                                }}
                                type="button"
                              >
                                <AssetIcon logoURI={asset.logoURI} symbol={asset.symbol} />
                                <span className="min-w-0 flex-1">
                                  <span className="flex items-center gap-2">
                                    <span className="truncate text-sm font-bold text-white">{asset.symbol}</span>
                                    <span className="shrink-0 rounded-md border border-[#1e293b] bg-[#0d1527] px-1.5 py-0.5 text-[10px] font-medium text-[#94a3b8]">
                                      {ALL_SEND_CHAINS.find((chain) => chain.id === asset.chainId)?.name ?? "Network"}
                                    </span>
                                  </span>
                                  <span className="block truncate text-[11px] text-[#94a3b8]">{asset.name}</span>
                                </span>
                                {asset.balance !== undefined && asset.balance > BigInt(0) && (
                                  <span className="shrink-0 text-right text-xs text-[#94a3b8]">
                                    {formatTokenAmount(asset.balance, asset.decimals)}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                          {visibleAssetCount < filteredPickerAssets.length && (
                            <p className="py-2 text-center text-[11px] text-[#64748b]">
                              Scroll for more assets…
                            </p>
                          )}
                        </>
                      ) : (
                        <p className="py-10 text-center text-sm text-[#94a3b8]">
                          {assetSearch.trim() ? "No assets match that search." : "No assets available."}
                        </p>
                      )}
                    </div>
                  </div>
                )}
                {assetListError && (
                  <p className="mt-2 text-xs text-red-300" role="alert">{assetListError}</p>
                )}
                {!assetListLoading && !assetListError && !liveAssets.length && (
                  <p className="mt-2 text-xs text-[#94a3b8]">
                    {walletSessionConnected
                      ? "No token balances detected yet — browse the full multi-chain catalog below."
                      : "Connect a wallet to send crypto."}
                  </p>
                )}
                {assetBalanceError && (
                  <p className="mt-2 text-xs text-red-300" role="alert">
                    Unable to verify one or more wallet balances. Refresh assets and try again.
                  </p>
                )}
              </div>

              {selectedToken && (
                <p className="-mt-2 text-xs text-[#94a3b8]">
                  Sending <span className="font-semibold text-white">{selectedToken.symbol}</span> via{" "}
                  <span className="font-semibold text-white">
                    {ALL_SEND_CHAINS.find((chain) => chain.id === selectedToken.chainId)?.name ?? "Network"}
                  </span>
                </p>
              )}

              <div>
                <label className="mb-2 block text-sm font-medium text-[#94a3b8]" htmlFor="send-destination">
                  Destination address
                </label>
                <div className="relative">
                  <input
                    autoComplete="off"
                    className="w-full rounded-xl border border-[#1e293b] bg-[#16223f] px-4 py-3 pr-20 font-mono text-sm text-white outline-none transition-colors placeholder:text-slate-500 focus:border-[#3b82f6] focus:ring-1 focus:ring-[#3b82f6]"
                    id="send-destination"
                    onChange={(event) => setDestinationAddress(event.target.value.trim())}
                    placeholder={isSolanaSend ? "Enter Solana wallet address" : "Enter destination wallet address (0x…)"}
                    spellCheck={false}
                    value={destinationAddress}
                  />
                  <button
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg border border-[#1e293b] bg-[#0d1527] px-2.5 py-1.5 text-[11px] font-bold text-blue-300 transition-colors hover:border-[#3b82f6] hover:text-white"
                    onClick={async () => {
                      try {
                        const text = await navigator.clipboard.readText();
                        if (text) setDestinationAddress(text.trim());
                      } catch {
                        setSendError("Clipboard access was denied. Paste the address manually.");
                      }
                    }}
                    type="button"
                  >
                    <span className="flex items-center gap-1">
                      <ClipboardPaste aria-hidden="true" size={12} />
                      Paste
                    </span>
                  </button>
                </div>
                {destinationAddress && !destinationLooksValid && (
                  <p className="mt-2 text-xs text-red-300">
                    {isSolanaSend ? "Enter a valid Solana address." : "Enter a valid 0x wallet address."}
                  </p>
                )}
                {isSolanaSend && destinationLooksValid && (
                  <p className="mt-2 text-xs text-amber-300/90">
                    Solana transfers are not yet supported — select an EVM asset to send.
                  </p>
                )}
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-[#94a3b8]" htmlFor="send-amount">
                  Amount
                </label>
                <input
                  className="w-full rounded-xl border border-[#1e293b] bg-[#16223f] px-4 py-3 font-mono text-lg text-white outline-none transition-colors placeholder:text-slate-500 focus:border-[#3b82f6] focus:ring-1 focus:ring-[#3b82f6]"
                  id="send-amount"
                  inputMode="decimal"
                  onChange={(event) => setAmount(event.target.value)}
                  placeholder="0.00"
                  type="text"
                  value={amount}
                />
                <div className="mt-2 flex items-center justify-between gap-3">
                  <p className="text-xs text-[#94a3b8]">
                    {selectedToken && tokenBalance !== undefined
                      ? `Available: ${formatTokenAmount(tokenBalance, selectedToken.decimals)} ${selectedToken.symbol}`
                      : assetBalanceLoading || assetListLoading
                        ? "Loading balance..."
                        : "Available: —"}
                  </p>
                  <button
                    className="rounded-lg border border-[#1e293b] bg-[#16223f] px-3 py-1.5 text-xs font-bold text-blue-300 transition-colors hover:border-[#3b82f6] hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                    disabled={tokenBalance === undefined}
                    onClick={() => {
                      if (selectedToken && tokenBalance !== undefined) {
                        setAmount(formatTokenAmount(tokenBalance, selectedToken.decimals));
                      }
                    }}
                    type="button"
                  >
                    Max
                  </button>
                </div>
                {assetBalanceError && (
                  <p className="mt-2 text-xs text-red-300" role="alert">
                    Unable to load the live balance. Refresh wallet assets and try again.
                  </p>
                )}
                {insufficientBalance && (
                  <p className="mt-2 text-xs font-medium text-red-400">Insufficient balance</p>
                )}
              </div>

              {sendError && (
                <div className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300" role="alert">
                  <AlertCircle aria-hidden="true" className="mt-0.5 shrink-0" size={16} />
                  <span>{sendError}</span>
                </div>
              )}

              <button
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#3b82f6] px-4 py-3.5 font-bold text-white transition-colors hover:bg-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300 disabled:cursor-not-allowed disabled:opacity-50"
                disabled={!validForm || solanaSendBlocked}
                onClick={openReview}
                type="button"
              >
                Preview
                <ArrowRight aria-hidden="true" size={18} />
              </button>
            </div>
          )}

          {screen === "review" && (
            <>
              <div className="mb-6 flex items-center gap-3">
                {backButton}
                <h2 className="min-w-0 pt-1.5 text-xl font-bold tracking-tight text-white sm:text-2xl" id="send-modal-title">
                  Review transfer
                </h2>
              </div>

              <div className="space-y-3 rounded-2xl border border-[#1e293b] bg-[#16223f] p-4">
                <div className="flex justify-between gap-4 text-sm">
                  <span className="text-[#94a3b8]">You send</span>
                  <span className="font-semibold text-white">{amount} {selectedToken?.symbol}</span>
                </div>
                <div className="flex justify-between gap-4 text-sm">
                  <span className="text-[#94a3b8]">To</span>
                  <span className="max-w-[65%] break-all text-right font-mono text-xs text-white">{destinationAddress}</span>
                </div>
                <div className="border-t border-[#1e293b] pt-3">
                  <div className="flex justify-between gap-4 text-sm">
                    <span className="text-[#94a3b8]">Estimated network fee</span>
                    <span className="text-right font-semibold text-white">
                      {gasEstimate.isFetching || gasPrice.isFetching
                        ? "Estimating..."
                        : estimatedFee !== undefined
                          ? `${conciseAmount(estimatedFee, 18, 8)} ${sendChainSymbol}`
                          : "Unavailable"}
                    </span>
                  </div>
                </div>
              </div>

              {!wagmiSessionMatches ? (
                <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-amber-400/20 bg-amber-400/10 p-3 text-sm text-amber-200">
                  <span>Connect your active wallet to estimate fees and continue.</span>
                  <button
                    className="shrink-0 rounded-lg border border-amber-200/30 px-3 py-1.5 text-xs font-semibold hover:bg-amber-200/10"
                    onClick={() => {
                      setSendError("");
                      void open().catch((error: unknown) => {
                        setSendError(error instanceof Error ? error.message : "Unable to open wallet connection.");
                      });
                    }}
                    type="button"
                  >
                    Connect
                  </button>
                </div>
              ) : chainId !== sendChainId ? (
                <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-amber-400/20 bg-amber-400/10 p-3 text-sm text-amber-200">
                  <span>Switch your connected wallet to {sendChainName} to estimate fees and continue.</span>
                  <button
                    className="shrink-0 rounded-lg border border-amber-200/30 px-3 py-1.5 text-xs font-semibold hover:bg-amber-200/10 disabled:opacity-50"
                    disabled={isSwitchingChain}
                    onClick={() => {
                      void switchChainAsync({ chainId: sendChainId }).catch((error: unknown) => {
                        setSendError(error instanceof Error ? error.message : `Unable to switch to ${sendChainName}.`);
                      });
                    }}
                    type="button"
                  >
                    {isSwitchingChain ? "Switching..." : "Switch"}
                  </button>
                </div>
              ) : null}

              {(gasEstimate.isError || gasPrice.isError || nativeError || tokenError || sendError) && (
                <div className="mt-4 flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300" role="alert">
                  <AlertCircle aria-hidden="true" className="mt-0.5 shrink-0" size={16} />
                  <span>
                    {sendError ||
                      (gasEstimate.isError || gasPrice.isError
                        ? "Unable to estimate the network fee. Check the address and wallet network, then try again."
                        : nativeError?.message || tokenError?.message)}
                  </span>
                </div>
              )}

              <button
                className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-[#3b82f6] px-4 py-3.5 font-bold text-white transition-colors hover:bg-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300 disabled:cursor-not-allowed disabled:opacity-50"
                disabled={
                  !estimateReady ||
                  gasEstimate.isFetching ||
                  gasPrice.isFetching ||
                  estimatedFee === undefined ||
                  gasEstimate.isError ||
                  gasPrice.isError ||
                  transactionPending
                }
                onClick={() => void requirePaymentPin(handleSend)}
                type="button"
              >
                {transactionPending ? (
                  <>
                    <LoaderCircle aria-hidden="true" className="animate-spin" size={18} />
                    Sending...
                  </>
                ) : (
                  <>
                    Confirm and send
                    <ArrowRight aria-hidden="true" size={18} />
                  </>
                )}
              </button>
            </>
          )}

          {screen === "success" && (
            <div className="py-6 text-center">
              <div className="mb-4 flex items-center gap-3">
                {backButton}
              </div>
              <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-400">
                <CheckCircle2 aria-hidden="true" size={34} />
              </div>
              <h2 className="text-xl font-bold text-white" id="send-modal-title">Transaction submitted</h2>
              <p className="mt-2 text-sm leading-6 text-[#94a3b8]">
                Your transfer has been submitted to the {sendChainName} network.
              </p>
              {transactionHash && (
                <p className="mt-4 break-all rounded-xl border border-[#1e293b] bg-[#16223f] p-3 font-mono text-xs text-[#94a3b8]">
                  {transactionHash}
                </p>
              )}
              <button
                className="mt-6 w-full rounded-xl bg-[#3b82f6] px-4 py-3 font-bold text-white transition-colors hover:bg-blue-500"
                onClick={onClose}
                type="button"
              >
                Close
              </button>
            </div>
          )}
        </div>
        {walletSessionConnected &&
          balanceAddress &&
          SEND_CHAINS.map((chain) => (
            <ChainNativeProbe
              address={balanceAddress}
              chainId={chain.id}
              key={chain.id}
              onResult={handleNativeProbeResult}
            />
          ))}
        <style>{`
          @keyframes sendModalViewIn {
            from { opacity: 0; transform: translateY(6px); }
            to { opacity: 1; transform: translateY(0); }
          }
          .send-modal-view { animation: sendModalViewIn 180ms ease-out; }
          @media (prefers-reduced-motion: reduce) {
            .send-modal-view { animation: none; }
          }
        `}</style>
      </section>
    </div>
  );
}
