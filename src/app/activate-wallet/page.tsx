"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";
import WalletOnboarding from "@/components/WalletOnboarding";
import { createClient } from "@/lib/supabase/client";

const supabase = createClient();

function clearOnboardingState() {
  window.sessionStorage.removeItem("rtr-wallet-onboarding");
  window.sessionStorage.removeItem("rtr_pending_onboarding");
  window.sessionStorage.removeItem("rtr_onboarding_step");
}

export default function ActivateWalletPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [email, setEmail] = useState("");

  useEffect(() => {
    let active = true;
    async function guard() {
      try {
        const { data } = await supabase.auth.getSession();
        const session = data.session;
        if (!session) {
          router.replace("/login");
          return;
        }
        const sessionResponse = await fetch("/api/auth/session", {
          cache: "no-store",
          credentials: "same-origin",
        });
        if (!sessionResponse.ok) {
          router.replace("/login");
          return;
        }
        const walletResponse = await fetch("/api/profile/wallet", {
          cache: "no-store",
          credentials: "same-origin",
        });
        if (walletResponse.ok) {
          const walletBody = await walletResponse.json().catch(() => ({})) as { walletAddress?: unknown };
          if (typeof walletBody.walletAddress === "string" && walletBody.walletAddress.trim()) {
            clearOnboardingState();
            router.replace("/");
            return;
          }
        }
        if (!active) return;
        setEmail(session.user.email?.trim() ?? "");
        setReady(true);
      } catch {
        if (active) router.replace("/login");
      }
    }
    void guard();
    return () => { active = false; };
  }, [router]);

  if (!ready) {
    return (
      <main className="app-shell auth-shell">
        <div className="auth-panel otp-panel" style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: 180 }}>
          <LoaderCircle size={28} className="animate-spin" aria-label="Loading" />
        </div>
      </main>
    );
  }

  return (
    <WalletOnboarding
      email={email}
      onComplete={() => {
        clearOnboardingState();
        router.replace("/");
      }}
      onSkip={() => {
        clearOnboardingState();
        router.replace("/");
      }}
    />
  );
}
