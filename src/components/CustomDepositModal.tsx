"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAppKit, useAppKitAccount, useAppKitState } from "@reown/appkit/react";
import { resolveProfileWalletAddress } from "@/lib/profile-wallet";
import { createProfileTransaction } from "@/lib/profile-transactions";
import { createClient } from "@/lib/supabase/client";
import {
  ArrowDownCircle,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  LoaderCircle,
  Search,
  WalletCards,
} from "lucide-react";
import Image from "next/image";
import QRCode from "qrcode";

interface CustomDepositModalProps {
  userWalletAddress: string;
  solanaAddress?: string | null;
  userProfileId: string;
  onClose: () => void;
}

type DepositView = "methods" | "fiat" | "onchain";
type CopyStatus = "idle" | "copied" | "error";

const DEPOSIT_NETWORKS = [
  { id: "base", chainId: 8453, label: "Base", addressKind: "evm", notice: "Base", logo: "https://assets.coingecko.com/asset_platforms/images/131/small/base.jpeg" },
  { id: "ethereum", chainId: 1, label: "Ethereum (ERC20)", addressKind: "evm", notice: "Ethereum", logo: "https://assets.coingecko.com/coins/images/279/small/ethereum.png" },
  { id: "bsc", chainId: 56, label: "BNB Smart Chain (BEP20)", addressKind: "evm", notice: "BNB Smart Chain", logo: "https://assets.coingecko.com/coins/images/825/small/bnb-icon2_2x.png" },
  { id: "polygon", chainId: 137, label: "Polygon", addressKind: "evm", notice: "Polygon", logo: "https://assets.coingecko.com/coins/images/4713/small/polygon.png" },
  { id: "arbitrum", chainId: 42161, label: "Arbitrum", addressKind: "evm", notice: "Arbitrum", logo: "https://assets.coingecko.com/coins/images/16547/small/photo_2023-03-29_21.47.00.jpeg" },
  { id: "optimism", chainId: 10, label: "Optimism", addressKind: "evm", notice: "Optimism", logo: "https://assets.coingecko.com/coins/images/25244/small/Optimism.png" },
  { id: "solana", chainId: 1151111081099710, label: "Solana (SPL)", addressKind: "solana", notice: "Solana", logo: "https://assets.coingecko.com/coins/images/4128/small/solana.png" },
] as const;
type DepositNetworkId = (typeof DEPOSIT_NETWORKS)[number]["id"];
type DepositNetwork = (typeof DEPOSIT_NETWORKS)[number];

interface LifiTokenEntry {
  address?: string;
  symbol?: string;
  name?: string;
  decimals?: number;
  priceUSD?: string;
  logoURI?: string;
  chainId?: number;
}

interface DepositCoinNetwork {
  chainId: number;
  token: LifiTokenEntry;
}

interface DepositCoin {
  symbol: string;
  name: string;
  logoURI?: string;
  networks: DepositCoinNetwork[];
}

const POPULAR_COIN_ORDER = ["USDT", "USDC", "ETH", "BNB", "SOL", "POL", "WBTC", "CBBTC"];
const DEPOSIT_CHAINS_PARAM = "8453,1,56,137,42161,10,1151111081099710";

function coreCoin(
  symbol: string,
  name: string,
  logoURL: string,
  chainIds: number[],
): DepositCoin {
  return {
    symbol,
    name,
    logoURI: logoURL,
    networks: chainIds.map((chainId) => ({ chainId, token: { symbol, name } })),
  };
}

// Instant built-in catalog — renders with zero network delay. Remote LI.FI
// search results are appended behind these when the user types 2+ characters.
const CORE_DEPOSIT_COINS: DepositCoin[] = [
  coreCoin("USDT", "Tether USD", "https://assets.coingecko.com/coins/images/325/small/Tether.png", [56, 1, 137, 42161, 10, 1151111081099710]),
  coreCoin("USDC", "USD Coin", "https://assets.coingecko.com/coins/images/6319/small/usdc.png", [8453, 1, 56, 137, 42161, 10, 1151111081099710]),
  coreCoin("ETH", "Ethereum", "https://assets.coingecko.com/coins/images/279/small/ethereum.png", [8453, 1, 42161, 10]),
  coreCoin("BNB", "BNB", "https://assets.coingecko.com/coins/images/825/small/bnb-icon2_2x.png", [56]),
  coreCoin("SOL", "Solana", "https://assets.coingecko.com/coins/images/4128/small/solana.png", [1151111081099710]),
  coreCoin("POL", "Polygon", "https://assets.coingecko.com/coins/images/4713/small/polygon.png", [137]),
  coreCoin("BTC", "Bitcoin · Wrapped", "https://assets.coingecko.com/coins/images/1/small/bitcoin.png", [8453, 1, 56]),
];

function groupTokenEntries(entries: LifiTokenEntry[]): DepositCoin[] {
  const coinMap = new Map<string, DepositCoin>();
  for (const token of entries) {
    const symbol = typeof token.symbol === "string" ? token.symbol.trim() : "";
    if (!symbol) continue;
    const key = symbol.toUpperCase();
    let coin = coinMap.get(key);
    if (!coin) {
      coin = {
        symbol,
        name: typeof token.name === "string" && token.name.trim() ? token.name.trim() : symbol,
        logoURI: typeof token.logoURI === "string" ? token.logoURI : undefined,
        networks: [],
      };
      coinMap.set(key, coin);
    }
    if (!coin.logoURI && typeof token.logoURI === "string") coin.logoURI = token.logoURI;
    const chainId = typeof token.chainId === "number" ? token.chainId : Number(token.chainId);
    if (Number.isInteger(chainId) && !coin.networks.some((entry) => entry.chainId === chainId)) {
      coin.networks.push({ chainId, token });
    }
  }
  const coins = [...coinMap.values()];
  const rank = (coin: DepositCoin) => {
    const index = POPULAR_COIN_ORDER.indexOf(coin.symbol.toUpperCase());
    return index === -1 ? POPULAR_COIN_ORDER.length : index;
  };
  return coins.sort((a, b) => {
    const rankDiff = rank(a) - rank(b);
    return rankDiff !== 0 ? rankDiff : a.symbol.localeCompare(b.symbol);
  });
}

function CoinIcon({ symbol, logoURI }: { symbol: string; logoURI?: string }) {
  return (
    <span className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#1e293b] bg-[#0d1527]">
      <span className="text-[10px] font-bold text-blue-300">{symbol.slice(0, 3)}</span>
      {logoURI && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          alt=""
          className="absolute inset-0 h-full w-full object-contain"
          onError={(event) => {
            event.currentTarget.style.display = "none";
          }}
          src={logoURI}
        />
      )}
    </span>
  );
}

function NetworkIcon({ logo, fallback }: { logo?: string; fallback: string }) {
  return (
    <span className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#1e293b] bg-[#0d1527]">
      <span className="text-[9px] font-bold text-blue-300">{fallback}</span>
      {logo && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          alt=""
          className="absolute inset-0 h-full w-full object-contain"
          onError={(event) => {
            event.currentTarget.style.display = "none";
          }}
          src={logo}
        />
      )}
    </span>
  );
}

const depositModalStepKey = "rtr-deposit-modal-step";

function getStoredDepositView(): DepositView {
  if (typeof window === "undefined") return "methods";

  const savedStep = window.localStorage.getItem(depositModalStepKey);
  if (savedStep === "onchain") return savedStep;
  return "methods";
}

export default function CustomDepositModal({
  userWalletAddress,
  solanaAddress,
  userProfileId,
  onClose,
}: CustomDepositModalProps) {
  const [view, setView] = useState<DepositView>(getStoredDepositView);
  const [copyStatus, setCopyStatus] = useState<CopyStatus>("idle");
  const [onrampError, setOnrampError] = useState("");
  const [paymentWalletAddress, setPaymentWalletAddress] = useState("");
  const [depositNetwork, setDepositNetwork] = useState<DepositNetworkId>("base");
  const [onchainStep, setOnchainStep] = useState<"asset" | "qr">("asset");
  const [showNetworkSheet, setShowNetworkSheet] = useState(false);
  const [depositAssetQuery, setDepositAssetQuery] = useState("");
  const [debouncedAssetQuery, setDebouncedAssetQuery] = useState("");
  const [selectedCoin, setSelectedCoin] = useState<DepositCoin | null>(null);
  const [isVerifyingWallet, setIsVerifyingWallet] = useState(false);
  const [isLoggingPayment, setIsLoggingPayment] = useState(false);
  const copyTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const connectModalWasOpened = useRef(false);
  const walletVerificationRequest = useRef(0);
  const { open } = useAppKit();
  const { address: appKitAddress, isConnected, status } = useAppKitAccount();
  const {
    initialized: appKitInitialized,
    loading: appKitLoading,
    open: isAppKitModalOpen,
  } = useAppKitState();
  const isAppKitInitializing = !appKitInitialized || appKitLoading;
  const isWalletSessionPending = status === "connecting" || status === "reconnecting";

  const updateView = (nextView: DepositView) => {
    setView(nextView);
    if (typeof window !== "undefined") {
      const savedStep = nextView === "onchain" ? "onchain" : "menu";
      window.localStorage.setItem(depositModalStepKey, savedStep);
    }
  };

  // Debounce the catalog search so mobile browsers never fire a request per keystroke.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedAssetQuery(depositAssetQuery.trim());
    }, 350);
    return () => window.clearTimeout(timer);
  }, [depositAssetQuery]);

  // Remote LI.FI search — only fires once the user types 2+ characters.
  // CORE_DEPOSIT_COINS renders instantly regardless; this only appends extras.
  const depositTokensQuery = useQuery({
    queryKey: ["lifi-deposit-search", debouncedAssetQuery],
    queryFn: async () => {
      const response = await fetch(
        `/api/swap?q=${encodeURIComponent(debouncedAssetQuery)}&chains=${DEPOSIT_CHAINS_PARAM}`,
        { cache: "no-store" },
      );
      if (!response.ok) throw new Error("Unable to search supported coins.");
      return response.json() as Promise<{ coins?: LifiTokenEntry[] }>;
    },
    enabled: view === "onchain" && debouncedAssetQuery.length >= 2,
    staleTime: 60_000,
    retry: 1,
  });

  const remoteDepositCoins = useMemo<DepositCoin[]>(() => {
    const list = depositTokensQuery.data?.coins;
    return Array.isArray(list) ? groupTokenEntries(list) : [];
  }, [depositTokensQuery.data]);

  // Background fetch of the top popular coins — fires once when the on-chain
  // view opens, never blocks the UI, and appends below the core coins.
  const depositPopularQuery = useQuery({
    queryKey: ["lifi-deposit-popular"],
    queryFn: async () => {
      const response = await fetch(`/api/swap?top=60&chains=${DEPOSIT_CHAINS_PARAM}`, {
        cache: "no-store",
      });
      if (!response.ok) throw new Error("Unable to load popular coins.");
      return response.json() as Promise<{ coins?: LifiTokenEntry[] }>;
    },
    enabled: view === "onchain",
    staleTime: Infinity,
    retry: 1,
  });

  const popularDepositCoins = useMemo<DepositCoin[]>(() => {
    const list = depositPopularQuery.data?.coins;
    return Array.isArray(list) ? groupTokenEntries(list) : [];
  }, [depositPopularQuery.data]);

  // Core coins render instantly; popular coins append below them (deduped by
  // symbol) for browse mode, remote search matches take over while typing.
  const filteredDepositCoins = useMemo<DepositCoin[]>(() => {
    const query = depositAssetQuery.trim().toLowerCase();
    if (query.length >= 2) {
      const coreMatches = CORE_DEPOSIT_COINS.filter(
        (coin) =>
          coin.symbol.toLowerCase().includes(query) || coin.name.toLowerCase().includes(query),
      );
      const coreSymbols = new Set(coreMatches.map((coin) => coin.symbol.toUpperCase()));
      const remoteMatches = remoteDepositCoins.filter(
        (coin) => !coreSymbols.has(coin.symbol.toUpperCase()),
      );
      return [...coreMatches, ...remoteMatches].slice(0, 30);
    }
    const coreSymbols = new Set(CORE_DEPOSIT_COINS.map((coin) => coin.symbol.toUpperCase()));
    const extras = popularDepositCoins.filter(
      (coin) => !coreSymbols.has(coin.symbol.toUpperCase()),
    );
    return [...CORE_DEPOSIT_COINS, ...extras].slice(0, 80);
  }, [depositAssetQuery, remoteDepositCoins, popularDepositCoins]);

  // Only the networks where the selected coin actually exists.
  const coinNetworks = useMemo<DepositNetwork[]>(() => {
    if (!selectedCoin) return [];
    const availableChainIds = new Set(selectedCoin.networks.map((entry) => entry.chainId));
    return DEPOSIT_NETWORKS.filter((network) => availableChainIds.has(network.chainId));
  }, [selectedCoin]);

  const selectDepositCoin = (coin: DepositCoin) => {
    setSelectedCoin(coin);
    // Default to the coin's primary network (first listed), falling back to
    // the first supported chain — e.g. USDT→BSC, USDC/ETH→Base, SOL→Solana.
    const preferredChainId = coin.networks[0]?.chainId;
    const defaultNetwork =
      DEPOSIT_NETWORKS.find((network) => network.chainId === preferredChainId) ??
      DEPOSIT_NETWORKS.find((network) =>
        coin.networks.some((entry) => entry.chainId === network.chainId),
      );
    if (defaultNetwork) setDepositNetwork(defaultNetwork.id);
    setCopyStatus("idle");
    setShowNetworkSheet(false);
    setOnchainStep("qr");
  };

  const depositAddress = userWalletAddress;
  const selectedNetwork =
    (onchainStep === "qr" && selectedCoin
      ? coinNetworks.find((network) => network.id === depositNetwork) ?? coinNetworks[0]
      : undefined) ?? DEPOSIT_NETWORKS[0];
  const isSolanaSelected = selectedNetwork.addressKind === "solana";
  const linkedSolanaAddress = solanaAddress?.trim() ?? "";
  const activeDepositAddress = isSolanaSelected ? linkedSolanaAddress : depositAddress;

  const qrCodeQuery = useQuery({
    queryKey: ["deposit-wallet-qr", selectedCoin?.symbol, depositNetwork, activeDepositAddress],
    queryFn: () =>
      QRCode.toDataURL(activeDepositAddress, {
        width: 160,
        margin: 2,
        errorCorrectionLevel: "M",
      }),
    enabled: view === "onchain" && onchainStep === "qr" && Boolean(activeDepositAddress),
    staleTime: Infinity,
    retry: false,
  });

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  useEffect(() => {
    if (!isConnected || !appKitAddress) return;

    let active = true;
    void resolveProfileWalletAddress(appKitAddress)
      .then((profileAddress) => {
        if (!active) return;
        if (
          profileAddress &&
          profileAddress.toLowerCase() !== appKitAddress.toLowerCase()
        ) {
          setOnrampError("Your connected wallet does not match the wallet saved to your profile.");
          return;
        }
        setPaymentWalletAddress(profileAddress ?? "");
      })
      .catch((error: unknown) => {
        console.error("Unable to sync the connected wallet to the profile:", error);
        if (active) {
          setOnrampError(
            error instanceof Error ? error.message : "Unable to save your connected wallet.",
          );
        }
      });

    return () => {
      active = false;
    };
  }, [appKitAddress, isConnected]);

  useEffect(() => {
    if (!isVerifyingWallet) return;

    if (isAppKitModalOpen) {
      connectModalWasOpened.current = true;
      return;
    }

    if (connectModalWasOpened.current && !isConnected) {
      connectModalWasOpened.current = false;
      setIsVerifyingWallet(false);
      setOnrampError("Wallet verification was cancelled. Try again to continue with your deposit.");
    }
  }, [isAppKitModalOpen, isConnected, isVerifyingWallet]);

  useEffect(() => {
    if (!isVerifyingWallet || !isConnected || !appKitAddress) return;

    let active = true;
    const requestId = ++walletVerificationRequest.current;
    void resolveProfileWalletAddress(appKitAddress)
      .then((profileAddress) => {
        if (!active || requestId !== walletVerificationRequest.current) return;
        if (!profileAddress) {
          throw new Error("Unable to resolve a wallet address for this deposit.");
        }
        if (
          profileAddress.toLowerCase() !== appKitAddress.toLowerCase() ||
          (userWalletAddress &&
            userWalletAddress.toLowerCase() !== appKitAddress.toLowerCase())
        ) {
          throw new Error("The connected wallet does not match the wallet saved to your profile.");
        }

        connectModalWasOpened.current = false;
        setPaymentWalletAddress(profileAddress);
        updateView("fiat");
        setIsVerifyingWallet(false);
      })
      .catch((error: unknown) => {
        if (!active || requestId !== walletVerificationRequest.current) return;
        console.error("Unable to verify the connected wallet for deposit:", error);
        connectModalWasOpened.current = false;
        setOnrampError(error instanceof Error ? error.message : "Unable to verify your wallet.");
        setIsVerifyingWallet(false);
      });

    return () => {
      active = false;
    };
  }, [appKitAddress, isConnected, isVerifyingWallet, userWalletAddress]);

  useEffect(
    () => () => {
      if (copyTimeout.current) clearTimeout(copyTimeout.current);
    },
    [],
  );

  const handleCopyAddress = async () => {
    if (copyTimeout.current) clearTimeout(copyTimeout.current);
    if (!activeDepositAddress) return;

    try {
      await navigator.clipboard.writeText(activeDepositAddress);
      setCopyStatus("copied");
    } catch (error) {
      console.error("Failed to copy deposit address:", error);
      setCopyStatus("error");
    }

    copyTimeout.current = setTimeout(() => setCopyStatus("idle"), 2000);
  };

  const closeModal = () => {
    if (copyTimeout.current) clearTimeout(copyTimeout.current);
    onClose();
  };

  const openFiatDeposit = async () => {
    setOnrampError("");
    if (isAppKitInitializing) {
      setOnrampError("The secure payment terminal is still initializing. Please try again shortly.");
      return;
    }
    if (isWalletSessionPending) {
      setOnrampError("Your secure wallet session is still connecting. Please wait a moment.");
      return;
    }

    setIsVerifyingWallet(true);
    if (isConnected && appKitAddress) return;

    try {
      await open({ view: "Connect" });
    } catch (error) {
      console.error("Failed to open AppKit wallet verification:", error);
      setOnrampError(error instanceof Error ? error.message : "Unable to verify your wallet.");
      setIsVerifyingWallet(false);
    }
  };

  const openMeldSandbox = async (walletAddress: string) => {
    try {
      const response = await fetch("/api/checkout/onramp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          walletAddress,
          transactionType: "BUY",
          destinationCurrencyCode: "USDC_BASE",
          sourceCurrencyCode: "NGN",
        }),
      });
      const data = (await response.json().catch(() => null)) as {
        url?: unknown;
        sessionUrl?: unknown;
        error?: unknown;
        providerStatus?: unknown;
        providerError?: unknown;
      } | null;
      const checkoutUrl =
        typeof data?.url === "string"
          ? data.url
          : typeof data?.sessionUrl === "string"
            ? data.sessionUrl
            : null;
      if (!response.ok || !checkoutUrl) {
        const providerDetail =
          typeof data?.providerStatus === "number"
            ? ` [Meld ${data.providerStatus}: ${typeof data?.providerError === "string" ? data.providerError : "no details"}]`
            : "";
        throw new Error(
          (typeof data?.error === "string"
            ? data.error
            : "Unable to open the payment provider.") + providerDetail,
        );
      }
      // Popup blockers (mobile Safari/Chrome) can return null — fall back to
      // a same-tab redirect so the checkout still opens.
      const popup = window.open(checkoutUrl, "_blank", "noopener,noreferrer");
      if (!popup) {
        window.location.assign(checkoutUrl);
      }
    } catch (error) {
      console.error("Failed to open Meld checkout:", error);
      setOnrampError(
        error instanceof Error ? error.message : "Unable to open the on-ramp.",
      );
    }
  };

  const continueToOnramp = async () => {
    setOnrampError("");
    if (!isConnected || !appKitAddress) {
      updateView("methods");
      setOnrampError("Your wallet session needs verification. Select Fiat Deposit to reconnect securely.");
      return;
    }

    let profileAddress: string | null;
    try {
      profileAddress = await resolveProfileWalletAddress(appKitAddress);
      if (
        profileAddress &&
        appKitAddress &&
        profileAddress.toLowerCase() !== appKitAddress.toLowerCase()
      ) {
        throw new Error("Your connected wallet does not match the wallet saved to your profile.");
      }
      if (!profileAddress) {
        throw new Error("Unable to resolve a wallet address for this deposit.");
      }
      setPaymentWalletAddress(profileAddress);
    } catch (error) {
      console.error("Unable to resolve the profile wallet for on-ramp:", error);
      setOnrampError(error instanceof Error ? error.message : "Unable to load your profile wallet.");
      return;
    }

    setIsLoggingPayment(true);
    try {
      await createProfileTransaction({
        transactionType: "deposit",
        status: "pending",
        platform: "Meld",
      });
      // Pull the authoritative wallet address straight from the user's
      // Supabase profile row before building the checkout link.
      let dbWalletAddress = "";
      try {
        const supabase = createClient();
        const { data: authData } = await supabase.auth.getUser();
        if (authData.user) {
          const { data: profileRow } = await supabase
            .from("profiles")
            .select("wallet_address")
            .eq("id", authData.user.id)
            .maybeSingle();
          dbWalletAddress =
            typeof profileRow?.wallet_address === "string"
              ? profileRow.wallet_address
              : "";
        }
      } catch (dbError) {
        console.error("Unable to read profile wallet for Meld checkout:", dbError);
      }

      // Launch the verified Meld Sandbox checkout in a new tab via the
      // backend-minted session URL.
      await openMeldSandbox(dbWalletAddress || profileAddress || appKitAddress || userWalletAddress);
    } catch (error) {
      console.error("Failed to open Reown on-ramp:", error);
      setOnrampError(error instanceof Error ? error.message : "Unable to open the on-ramp.");
    } finally {
      setIsLoggingPayment(false);
    }
  };

  const backButton = (
    <button
      aria-label={view === "methods" ? "Close deposit" : "Back"}
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#1e293b] bg-[#16223f] text-slate-300 transition-colors hover:border-[#3b82f6] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3b82f6]"
      onClick={() => {
        if (view === "methods") closeModal();
        else if (view === "onchain") setOnchainStep("asset");
        else updateView("methods");
      }}
      type="button"
    >
      <ArrowLeft aria-hidden="true" size={19} />
    </button>
  );

  return (
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center bg-[#0d1527]/95 p-0 backdrop-blur-md sm:p-6"
      onClick={(event) => {
        if (event.target === event.currentTarget) closeModal();
      }}
    >
      <section
        aria-labelledby="deposit-modal-title"
        aria-modal="true"
        className={`deposit-modal-sheet relative w-full overflow-y-auto bg-[#0d1527] max-w-lg border border-[#1e293b] p-5 pb-24 shadow-[0_24px_100px_rgba(0,0,0,0.55)] sm:rounded-3xl sm:p-7 sm:pb-24 ${
          view === "methods"
            ? "max-h-[92dvh] rounded-t-3xl rounded-b-none"
            : "max-h-[100dvh] min-h-[100dvh] rounded-none sm:max-h-[92dvh] sm:min-h-0"
        }`}
        role="dialog"
      >
        <div key={view} className="deposit-modal-view">
          {view === "methods" && (
            <>
              <div className="mb-7 flex items-center gap-3">
                {backButton}
                <div className="min-w-0">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-blue-400">
                    Add funds
                  </p>
                  <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl" id="deposit-modal-title">
                    Select Method
                  </h2>
                  <p className="mt-2 text-sm leading-6 text-[#94a3b8]">
                    Choose how you would like to add funds to your wallet.
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                <button
                  className="group flex w-full items-center gap-4 rounded-2xl border border-[#1e293b] bg-[#16223f] p-4 text-left transition-all duration-200 hover:border-[#3b82f6] hover:bg-[#192949] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3b82f6] disabled:cursor-not-allowed disabled:opacity-70 sm:p-5"
                  disabled={isVerifyingWallet || isAppKitInitializing || isWalletSessionPending}
                  onClick={() => void openFiatDeposit()}
                  type="button"
                >
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#1e293b] bg-[#0d1527] text-white transition-colors group-hover:border-blue-500/50">
                    {isVerifyingWallet || isAppKitInitializing || isWalletSessionPending ? (
                      <LoaderCircle aria-hidden="true" className="animate-spin text-blue-300" size={23} />
                    ) : (
                      <WalletCards aria-hidden="true" size={23} strokeWidth={1.8} />
                    )}
                  </span>
                  <span aria-live="polite" className="min-w-0 flex-1">
                    <span className="block font-semibold text-white">Fiat Deposit</span>
                    <span className="mt-1 block text-sm leading-5 text-[#94a3b8]">
                      {isVerifyingWallet
                        ? "Verifying secure wallet gateway..."
                        : isAppKitInitializing
                          ? "Initializing secure payment terminal..."
                          : isWalletSessionPending
                            ? "Restoring your secure wallet session..."
                            : isConnected
                              ? "Pay via Bank Transfer, Card, Google Pay, Apple Pay and more"
                              : "Continue with email, social sign-in, or a connected wallet"}
                    </span>
                  </span>
                  {isVerifyingWallet || isAppKitInitializing || isWalletSessionPending ? (
                    <LoaderCircle aria-hidden="true" className="animate-spin text-blue-300" size={20} />
                  ) : (
                    <ChevronRight aria-hidden="true" className="shrink-0 text-slate-500 transition-colors group-hover:text-[#3b82f6]" size={20} />
                  )}
                </button>

                <button
                  className="group flex w-full items-center gap-4 rounded-2xl border border-[#1e293b] bg-[#16223f] p-4 text-left transition-all duration-200 hover:border-[#3b82f6] hover:bg-[#192949] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3b82f6] sm:p-5"
                  onClick={() => {
                    setOnchainStep("asset");
                    setSelectedCoin(null);
                    updateView("onchain");
                  }}
                  type="button"
                >
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#1e293b] bg-[#0d1527] text-white transition-colors group-hover:border-blue-500/50">
                    <ArrowDownCircle aria-hidden="true" size={23} strokeWidth={1.8} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-white">Onchain Deposit</span>
                    <span className="mt-1 block text-sm leading-5 text-[#94a3b8]">
                      Deposit crypto from other exchanges
                    </span>
                  </span>
                  <ChevronRight aria-hidden="true" className="shrink-0 text-slate-500 transition-colors group-hover:text-[#3b82f6]" size={20} />
                </button>
              </div>
              {onrampError && (
                <p className="mt-3 text-sm text-red-300" role="alert">
                  {onrampError}
                </p>
              )}
            </>
          )}

          {view === "fiat" && (
            <>
              <div className="mb-6 flex items-center gap-3">
                {backButton}
                <div className="min-w-0">
                  <p className="mb-1 text-xs font-semibold uppercase tracking-[0.2em] text-blue-400">
                    Fiat deposit
                  </p>
                  <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl" id="deposit-modal-title">
                    Payment details
                  </h2>
                </div>
              </div>

              <div className="space-y-5">
                {paymentWalletAddress && (
                  <p className="rounded-xl border border-[#1e293b] bg-[#16223f]/70 p-3 text-xs leading-5 text-[#94a3b8]">
                    Funds will be sent to your connected wallet{" "}
                    <span className="font-mono text-slate-200">
                      {paymentWalletAddress}
                    </span>
                    . No address entry is needed.
                  </p>
                )}

                {onrampError && (
                  <p className="text-sm text-red-300" role="alert">
                    {onrampError}
                  </p>
                )}

                <button
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#3b82f6] px-4 py-3.5 font-bold text-white transition-colors hover:bg-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300 disabled:cursor-not-allowed disabled:opacity-50"
                  disabled={isLoggingPayment}
                  onClick={() => void continueToOnramp()}
                  type="button"
                >
                  {isLoggingPayment ? "Preparing secure payment..." : "Continue to payment"}
                  {isLoggingPayment ? (
                    <LoaderCircle aria-hidden="true" className="animate-spin" size={18} />
                  ) : (
                    <ChevronRight aria-hidden="true" size={18} />
                  )}
                </button>
              </div>
            </>
          )}

          {view === "onchain" && (
            <>
              <div className="mb-5 flex items-center gap-3">
                {backButton}
                <div className="min-w-0">
                  <p className="mb-1 text-xs font-semibold uppercase tracking-[0.2em] text-blue-400">
                    Wallet transfer
                  </p>
                  {onchainStep === "asset" ? (
                    <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl" id="deposit-modal-title">
                      On-Chain Deposit
                    </h2>
                  ) : (
                    <div className="flex items-center gap-2.5">
                      {selectedCoin && (
                        <CoinIcon logoURI={selectedCoin.logoURI} symbol={selectedCoin.symbol} />
                      )}
                      <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl" id="deposit-modal-title">
                        Deposit {selectedCoin?.symbol ?? ""}
                      </h2>
                    </div>
                  )}
                </div>
              </div>

              {onchainStep === "asset" && (
                <>
                  {/* Live coin catalog search */}
                  <div className="relative mb-3">
                    <Search
                      aria-hidden="true"
                      className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500"
                      size={16}
                    />
                    <input
                      aria-label="Search supported coins"
                      className="w-full rounded-xl border border-[#1e293b] bg-[#16223f] py-3 pl-10 pr-4 text-sm text-white placeholder:text-slate-500 outline-none transition-colors focus:border-[#3b82f6] focus:ring-1 focus:ring-[#3b82f6]"
                      onChange={(event) => setDepositAssetQuery(event.target.value)}
                      placeholder="Search coins (e.g. USDT, BTC, SOL)"
                      type="search"
                      value={depositAssetQuery}
                    />
                  </div>

                  <div className="max-h-[52dvh] space-y-1.5 overflow-y-auto pr-1">
                    {debouncedAssetQuery.length >= 2 && depositTokensQuery.isFetching && (
                      <p className="py-2 text-center text-[11px] text-[#64748b]">
                        Searching all networks...
                      </p>
                    )}
                    {debouncedAssetQuery.length >= 2 && depositTokensQuery.isError && (
                      <p className="py-4 text-center text-xs text-amber-300/80">
                        Live search unavailable — showing core coins.
                      </p>
                    )}
                    {filteredDepositCoins.length === 0 && (
                      <p className="py-8 text-center text-sm text-[#94a3b8]">
                        No supported coins match your search.
                      </p>
                    )}
                    {filteredDepositCoins.map((coin) => (
                      <button
                        className="group flex w-full items-center gap-3 rounded-xl border border-[#1e293b] bg-[#16223f] p-3 text-left transition-colors hover:border-[#3b82f6]/60 hover:bg-[#192949] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3b82f6]"
                        key={coin.symbol}
                        onClick={() => selectDepositCoin(coin)}
                        type="button"
                      >
                        <CoinIcon logoURI={coin.logoURI} symbol={coin.symbol} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-white">
                            {coin.symbol}
                          </span>
                          <span className="block truncate text-xs text-[#94a3b8]">{coin.name}</span>
                        </span>
                        <span className="shrink-0 rounded-full border border-[#1e293b] bg-[#0d1527] px-2.5 py-1 text-[10px] font-semibold text-slate-400">
                          {coin.networks.length} {coin.networks.length === 1 ? "network" : "networks"}
                        </span>
                        <ChevronRight
                          aria-hidden="true"
                          className="shrink-0 text-slate-500 transition-colors group-hover:text-[#3b82f6]"
                          size={18}
                        />
                      </button>
                    ))}
                  </div>
                </>
              )}

              {onchainStep === "qr" && selectedCoin && (
                <>
                  {/* Network selector — opens bottom sheet when the coin has 2+ networks */}
                  {coinNetworks.length > 1 ? (
                    <button
                      className="mb-5 flex w-full items-center justify-between rounded-xl border border-[#1e293b] bg-[#16223f] px-4 py-3 text-left transition-colors hover:border-[#3b82f6]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3b82f6]"
                      onClick={() => setShowNetworkSheet(true)}
                      type="button"
                    >
                      <span className="text-sm text-[#94a3b8]">
                        Network: <span className="font-semibold text-white">{selectedNetwork.label}</span>
                      </span>
                      <span className="flex items-center gap-1 text-xs font-semibold text-blue-400">
                        Change <ChevronDown aria-hidden="true" size={14} />
                      </span>
                    </button>
                  ) : (
                    <div className="mb-5 flex w-full items-center justify-between rounded-xl border border-[#1e293b] bg-[#16223f] px-4 py-3">
                      <span className="text-sm text-[#94a3b8]">
                        Network: <span className="font-semibold text-white">{selectedNetwork.label}</span>
                      </span>
                    </div>
                  )}

                  <div className="mb-5 flex flex-col items-center rounded-2xl border border-[#1e293b] bg-[#16223f] px-5 py-5">
                    <div className="flex h-44 w-44 items-center justify-center rounded-2xl bg-white p-2.5 shadow-lg shadow-black/20">
                      {qrCodeQuery.data ? (
                        <Image
                          alt="Deposit wallet QR code"
                          className="h-40 w-40"
                          height={160}
                          src={qrCodeQuery.data}
                          unoptimized
                          width={160}
                        />
                      ) : (
                        <div className="flex h-40 w-40 items-center justify-center px-3 text-center text-xs text-slate-600">
                          {!activeDepositAddress
                            ? isSolanaSelected
                              ? "No Solana address linked"
                              : "Link a wallet to receive crypto"
                            : qrCodeQuery.isError
                              ? "Unable to generate QR code"
                              : "Generating QR code..."}
                        </div>
                      )}
                    </div>
                    <p className="mt-3 text-xs text-[#94a3b8]">
                      Scan to deposit {selectedCoin.symbol} on {selectedNetwork.label}
                    </p>
                  </div>

                  <p className="mb-2 text-sm font-medium text-[#94a3b8]">Deposit address</p>
                  <div className="flex items-center gap-2 rounded-xl border border-[#1e293b] bg-[#16223f] p-2.5 sm:p-3">
                    <span className="min-w-0 flex-1 break-all font-mono text-xs leading-5 text-white sm:text-sm">
                      {activeDepositAddress || (isSolanaSelected ? "No Solana address is linked" : "No profile wallet is linked")}
                    </span>
                    <button
                      aria-label={copyStatus === "copied" ? "Address copied" : "Copy deposit address"}
                      className={`flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3b82f6] ${
                        copyStatus === "copied"
                          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                          : copyStatus === "error"
                            ? "border-red-500/30 bg-red-500/10 text-red-300"
                            : "border-[#1e293b] bg-[#0d1527] text-white hover:border-[#3b82f6]"
                      }`}
                      disabled={!activeDepositAddress || copyStatus === "copied"}
                      onClick={handleCopyAddress}
                      type="button"
                    >
                      {copyStatus === "copied" ? (
                        <Check aria-hidden="true" size={15} />
                      ) : (
                        <Copy aria-hidden="true" size={15} />
                      )}
                      {copyStatus === "copied" ? "Copied!" : copyStatus === "error" ? "Failed" : "Copy"}
                    </button>
                  </div>
                  <div className="mt-5 rounded-xl border border-[#1e293b] bg-[#16223f]/70 p-3.5">
                    <p className="text-xs leading-5 text-[#94a3b8]">
                      {`Send only ${selectedCoin.symbol} via the ${selectedNetwork.notice} network to this address. Sending any other coin or using a different network may result in permanent loss.`}
                    </p>
                  </div>
                </>
              )}

              {/* Network picker — slide-up sheet (backdrop tap does NOT close) */}
              {showNetworkSheet && selectedCoin && (
                <div className="fixed inset-0 z-[120] flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center">
                  <div
                    aria-label="Select network"
                    aria-modal="true"
                    className="deposit-network-sheet flex max-h-[85dvh] w-full max-w-lg flex-col rounded-t-3xl border border-[#1e293b] bg-[#0d1527] p-5 pb-6 shadow-2xl sm:rounded-3xl"
                    role="dialog"
                  >
                    <div className="mb-4 flex items-center gap-3">
                      <button
                        aria-label="Back to deposit address"
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#1e293b] bg-[#16223f] text-slate-300 transition-colors hover:border-[#3b82f6] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3b82f6]"
                        onClick={() => setShowNetworkSheet(false)}
                        type="button"
                      >
                        <ArrowLeft aria-hidden="true" size={17} />
                      </button>
                      <h3 className="text-base font-bold text-white">Select Network</h3>
                    </div>
                    <div className="flex-1 space-y-2.5 overflow-y-auto overscroll-contain pb-6">
                      {coinNetworks.map((network) => {
                        const isSolanaCard = network.addressKind === "solana";
                        const cardDisabled = isSolanaCard && !linkedSolanaAddress;
                        const isActive = network.id === selectedNetwork.id;
                        return (
                          <button
                            className={`flex w-full items-center gap-3 rounded-xl border p-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3b82f6] ${
                              isActive
                                ? "border-[#3b82f6] bg-[#3b82f6]/10"
                                : "border-[#1e293b] bg-[#16223f] hover:border-[#3b82f6]/60 hover:bg-[#192949]"
                            } ${cardDisabled ? "opacity-50" : ""}`}
                            disabled={cardDisabled}
                            key={network.id}
                            onClick={() => {
                              setDepositNetwork(network.id);
                              setCopyStatus("idle");
                              setShowNetworkSheet(false);
                            }}
                            title={isSolanaCard && !linkedSolanaAddress ? "No Solana address linked" : undefined}
                            type="button"
                          >
                            <NetworkIcon
                              fallback={isSolanaCard ? "SOL" : "0x"}
                              logo={network.logo}
                            />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-semibold text-white">
                                {network.label}
                              </span>
                              <span className="block text-xs text-[#94a3b8]">
                                {isSolanaCard ? "Solana wallet address" : "EVM wallet address (0x...)"}
                              </span>
                            </span>
                            {isActive && (
                              <Check aria-hidden="true" className="shrink-0 text-blue-400" size={18} />
                            )}
                          </button>
                        );
                      })}
                    </div>
                    {coinNetworks.some((network) => network.addressKind === "solana") && !linkedSolanaAddress && (
                      <p className="mt-3 shrink-0 text-xs text-amber-300" role="alert">
                        No Solana address is linked to your profile yet. Activate Solana from the Portfolio wallet card to enable this network.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </>
          )}

        </div>
        <style>{`
          @keyframes depositModalSheetIn {
            from { opacity: 0.96; transform: translateY(100%); }
            to { opacity: 1; transform: translateY(0); }
          }
          .deposit-modal-sheet { animation: depositModalSheetIn 320ms cubic-bezier(0.22, 1, 0.36, 1); }
          @keyframes depositModalViewIn {
            from { opacity: 0; transform: translateY(6px); }
            to { opacity: 1; transform: translateY(0); }
          }
          .deposit-modal-view { animation: depositModalViewIn 180ms ease-out; }
          @keyframes depositNetworkSheetIn {
            from { opacity: 0.9; transform: translateY(100%); }
            to { opacity: 1; transform: translateY(0); }
          }
          .deposit-network-sheet { animation: depositNetworkSheetIn 260ms cubic-bezier(0.22, 1, 0.36, 1); }
          @media (prefers-reduced-motion: reduce) {
            .deposit-modal-sheet,
            .deposit-modal-view,
            .deposit-network-sheet { animation: none; }
          }
        `}</style>
      </section>
    </div>
  );
}
