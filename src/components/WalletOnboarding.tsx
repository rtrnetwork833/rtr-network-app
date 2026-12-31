"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAppKit, useAppKitAccount } from "@reown/appkit/react";
import { CheckCircle2, LoaderCircle, Zap } from "lucide-react";
import { FREE_TIER } from "@/lib/mining";
import { saveProfileWalletAddress } from "@/lib/wallet-profile";
import { resolveProfileSolanaAddress } from "@/lib/profile-wallet";
import { createClient } from "@/lib/supabase/client";
import { useTranslation } from "@/context/LanguageContext";

const supabase = createClient();

type WalletOnboardingProps = {
  email: string;
  onComplete: () => void;
  onSkip: () => void;
};

export default function WalletOnboarding({ email, onComplete, onSkip }: WalletOnboardingProps) {
  const { t } = useTranslation();
  const { open } = useAppKit();
  const { address, isConnected } = useAppKitAccount();
  const { address: solanaAddress } = useAppKitAccount({ namespace: "solana" });
  const [phase, setPhase] = useState<"idle" | "linking" | "activating" | "error">("idle");
  const [message, setMessage] = useState<string | null>(null);
  const handledAddressRef = useRef<string | null>(null);
  const pendingAddressRef = useRef<string | null>(null);

  const startOnboarding = useCallback(async () => {
    const walletAddress = pendingAddressRef.current;
    if (!walletAddress) return;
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
      if (solanaAddress) {
        await resolveProfileSolanaAddress(solanaAddress).catch((solanaError: unknown) => {
          console.warn("Unable to link the Solana wallet during onboarding:", solanaError);
        });
      }
    } catch (linkError) {
      console.error("Unable to link the connected wallet to the profile:", linkError);
      setPhase("error");
      setMessage("Your wallet connected, but it could not be linked to your profile. Please try again.");
      return;
    }
    setPhase("activating");
    try {
      await fetch("/api/mining/activate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tier: FREE_TIER }),
        cache: "no-store",
      });
    } catch (activationError) {
      console.error("Free node activation during onboarding failed:", activationError);
    }
    onComplete();
  }, [onComplete, solanaAddress]);

  useEffect(() => {
    if (!isConnected || !address) return;
    pendingAddressRef.current = address;
    if (handledAddressRef.current === address) return;
    handledAddressRef.current = address;
    void startOnboarding();
  }, [isConnected, address, startOnboarding]);

  const busy = phase === "linking" || phase === "activating";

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
            <button type="button" className="wallet-activate-button" onClick={() => open()}>
              {t("Initialize & Connect Node Wallet Core")}
            </button>
          ) : busy ? (
            <div className="wallet-connected-state">
              <LoaderCircle size={20} className="animate-spin" />
              <span>{phase === "linking" ? t("Linking your wallet...") : t("Activating your node...")}</span>
            </div>
          ) : phase === "error" ? (
            <button
              type="button"
              className="wallet-activate-button"
              onClick={() => {
                handledAddressRef.current = null;
                void startOnboarding();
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
