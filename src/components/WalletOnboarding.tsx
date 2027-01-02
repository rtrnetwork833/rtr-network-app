"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAppKit, useAppKitAccount } from "@reown/appkit/react";
import { CheckCircle2, LoaderCircle, Zap } from "lucide-react";
import { saveProfileWalletAddress } from "@/lib/wallet-profile";
import { resolveProfileSolanaAddress } from "@/lib/profile-wallet";
import { createClient } from "@/lib/supabase/client";
import { useTranslation } from "@/context/LanguageContext";

const supabase = createClient();

// The embedded wallet provisions the EVM and Solana namespaces
// asynchronously — give Solana up to this long to appear before linking
// with the EVM address only.
const SOLANA_PROVISION_TIMEOUT_MS = 12_000;

// Reown's <w3m-modal> closes when its backdrop overlay (wui-flex with
// data-testid="w3m-modal-overlay" inside the shadow root) is clicked. During
// mandatory onboarding we block clicks that land directly on that overlay so
// an accidental outside tap can't dismiss the wallet window — the card's own
// controls (including its X close button) are unaffected.
function lockAppKitModalBackdrop() {
  const patched = new WeakSet<HTMLElement>();
  const patchModal = (modal: Element) => {
    const host = modal as HTMLElement;
    const shadow = host.shadowRoot;
    if (!shadow || patched.has(host)) return;
    patched.add(host);
    shadow.addEventListener(
      "click",
      (event) => {
        const target = event.target as Element | null;
        if (target?.getAttribute?.("data-testid") === "w3m-modal-overlay") {
          event.stopPropagation();
          event.preventDefault();
        }
      },
      true,
    );
  };
  const scan = () => document.querySelectorAll("w3m-modal").forEach(patchModal);
  scan();
  const observer = new MutationObserver(scan);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  return () => observer.disconnect();
}

type WalletOnboardingProps = {
  email: string;
  onComplete: () => void;
  onSkip: () => void;
};

export default function WalletOnboarding({ email, onComplete, onSkip }: WalletOnboardingProps) {
  const { t } = useTranslation();
  const { open, close } = useAppKit();
  const { address, isConnected } = useAppKitAccount();
  const { address: solanaAddress } = useAppKitAccount({ namespace: "solana" });
  const [phase, setPhase] = useState<"idle" | "provisioning" | "linking" | "error">("idle");
  const [message, setMessage] = useState<string | null>(null);
  const handledAddressRef = useRef<string | null>(null);
  const pendingAddressRef = useRef<string | null>(null);
  const solanaAddressRef = useRef<string | null>(null);

  useEffect(() => {
    solanaAddressRef.current = solanaAddress ?? null;
  }, [solanaAddress]);

  // While onboarding is mandatory, lock the Reown modal backdrop and expose
  // the state to CSS via a body class.
  useEffect(() => {
    document.body.classList.add("onboarding-wallet-locked");
    const disconnect = lockAppKitModalBackdrop();
    return () => {
      document.body.classList.remove("onboarding-wallet-locked");
      disconnect();
    };
  }, []);

  const linkWallet = useCallback(async (walletAddress: string) => {
    setPhase("linking");
    setMessage(null);
    try {
      const { data } = await supabase.auth.getSession();
      if (data.session) {
        await fetch("/api/auth/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ accessToken: data.session.access_token, event: "SIGNED_IN" }),
          cache: "no-store",
          credentials: "same-origin",
        }).catch(() => undefined);
      }
      await saveProfileWalletAddress(walletAddress as `0x${string}`);
      window.localStorage.setItem("saved_wallet_address", walletAddress);

      const solAddr = solanaAddressRef.current;
      if (solAddr) {
        await resolveProfileSolanaAddress(solAddr).catch((solanaError: unknown) => {
          console.warn("Unable to link the Solana wallet during onboarding:", solanaError);
        });
      }
    } catch (linkError) {
      console.error("Unable to link the connected wallet to the profile:", linkError);
      setPhase("error");
      setMessage("Your wallet connected, but it could not be linked to your profile. Please try again.");
      return;
    }
    // Onboarding ends here — node plans are NOT auto-activated. The user
    // explicitly activates the Free 24-Hour Plan (or a paid tier) from the
    // Upgrades tab once they reach the dashboard.
    onComplete();
  }, [onComplete]);

  useEffect(() => {
    if (!isConnected || !address) return;
    // Dismiss Reown's modal the instant the wallet connects — before it can
    // flip to its internal account view ($0.00 / Buy Crypto / Receive).
    void close().catch(() => undefined);
    pendingAddressRef.current = address;
    if (handledAddressRef.current === address) return;
    handledAddressRef.current = address;
    setPhase("provisioning");
  }, [isConnected, address, close]);

  // Once the EVM wallet is connected, hold on "Finalizing your EVM & Solana
  // node wallet..." until the Solana namespace reports an address (or the
  // provisioning timeout elapses), then link both to the profile.
  useEffect(() => {
    if (phase !== "provisioning") return;
    const walletAddress = pendingAddressRef.current;
    if (!walletAddress) return;
    if (solanaAddressRef.current) {
      void linkWallet(walletAddress);
      return;
    }
    const timer = window.setTimeout(() => {
      void linkWallet(walletAddress);
    }, SOLANA_PROVISION_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [phase, solanaAddress, linkWallet]);

  const busy = phase === "provisioning" || phase === "linking";

  return (
    <main className="app-shell auth-shell">
      <div className="auth-panel otp-panel">
        <img className="shield-mark" src="/logo.png" alt="RTR Network shield" />
        <span className="eyebrow">{t("REGISTRATION ACTIVATION")}</span>
        <h1>{t("Activate Your Secure Node Core")}</h1>
        <p>
          {email ? <>{t("Signed in as")} <span data-no-translate>{email}</span>. </> : null}
          {t("Initialize your permanent RTR Network Node Wallet to access your portfolio assets, transaction nodes, and exchange channels securely.")}
        </p>
        <div className="wallet-activation-card">
          <div className="wallet-activation-icon">
            <Zap size={24} />
          </div>
          {!isConnected ? (
            <>
              <button type="button" className="wallet-activate-button" onClick={() => open()}>
                {t("Initialize & Connect Node Wallet Core")}
              </button>
              <span className="phone-helper-note" style={{ display: "block", textAlign: "center", marginTop: 8 }}>
                {t("Wallet setup is required to continue — closing the wallet window keeps you on this screen.")}
              </span>
            </>
          ) : busy ? (
            <div className="wallet-connected-state">
              <LoaderCircle size={20} className="animate-spin" />
              <span>
                {phase === "provisioning"
                  ? t("Finalizing your EVM & Solana node wallet...")
                  : t("Linking your wallet...")}
              </span>
            </div>
          ) : phase === "error" ? (
            <button
              type="button"
              className="wallet-activate-button"
              onClick={() => {
                handledAddressRef.current = null;
                setPhase("idle");
                const walletAddress = pendingAddressRef.current;
                if (walletAddress) void linkWallet(walletAddress);
              }}
            >
              {t("Retry Wallet Linking")}
            </button>
          ) : (
            <div className="wallet-connected-state">
              <CheckCircle2 size={20} />
              <span>{t("Wallet Connected")}</span>
            </div>
          )}
        </div>
        {message && <div className="auth-message" role="alert">{message}</div>}
        <button type="button" className="auth-switch" onClick={onSkip} disabled={busy}>
          {t("I'll connect my wallet later")}
        </button>
      </div>
    </main>
  );
}
