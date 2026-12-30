"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import PaymentPinModal, { type PaymentPinMode } from "@/components/PaymentPinModal";
import { createClient } from "@/lib/supabase/client";

const supabase = createClient();

type AuthorizedAction = (paymentPin: string) => Promise<void>;
type PaymentPinContextValue = {
  requirePaymentPin: (action: AuthorizedAction) => Promise<void>;
};

const PaymentPinContext = createContext<PaymentPinContextValue | null>(null);

export function usePaymentPin() {
  const context = useContext(PaymentPinContext);
  if (!context) throw new Error("usePaymentPin must be used inside PaymentPinProvider.");
  return context;
}

export default function PaymentPinProvider({ children }: { children: ReactNode }) {
  const pendingAction = useRef<AuthorizedAction | null>(null);
  const requestVersion = useRef(0);
  const [mode, setMode] = useState<PaymentPinMode>("verify");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [biometricEnabled, setBiometricEnabled] = useState(false);
  const [credentialId, setCredentialId] = useState<string | null>(null);

  useEffect(() => {
    const reset = () => {
      requestVersion.current += 1;
      pendingAction.current = null;
      setOpen(false);
      setBusy(false);
      setError(null);
      setBiometricEnabled(false);
      setCredentialId(null);
    };
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") {
        window.setTimeout(reset, 0);
      }
    });
    window.addEventListener("rtr-auth-reset", reset);
    return () => {
      subscription.unsubscribe();
      window.removeEventListener("rtr-auth-reset", reset);
    };
  }, []);

  const getActiveUser = useCallback(async () => {
    const { data, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) throw sessionError;
    if (!data.session?.user.id) throw new Error("Authentication required.");
    return {
      userId: data.session.user.id,
      authorization: `Bearer ${data.session.access_token}`,
    };
  }, []);

  const requirePaymentPin = useCallback(async (action: AuthorizedAction) => {
    if (pendingAction.current || busy) return;
    const activeRequestVersion = ++requestVersion.current;
    pendingAction.current = action;
    setError(null);
    setBusy(true);
    setOpen(true);
    try {
      const activeUser = await getActiveUser();
      const response = await fetch("/api/auth/verify-payment-pin", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: activeUser.authorization,
        },
        body: JSON.stringify({ action: "status", userId: activeUser.userId }),
        cache: "no-store",
      });
      const body = await response.json() as {
        hasPin?: boolean;
        hasPaymentPin?: boolean;
        valid?: boolean;
        biometricPayEnabled?: boolean;
        credentialId?: string | null;
        error?: string;
      };
      if (requestVersion.current !== activeRequestVersion || pendingAction.current !== action) return;
      const hasPin = body.hasPin ?? body.hasPaymentPin;
      if (!response.ok || body.valid !== true || typeof hasPin !== "boolean") {
        throw new Error(body.error || "Unable to load Payment PIN status.");
      }
      setBiometricEnabled(body.biometricPayEnabled === true && typeof body.credentialId === "string");
      setCredentialId(typeof body.credentialId === "string" ? body.credentialId : null);
      setMode(hasPin ? "verify" : "setup");
    } catch (statusError) {
      if (requestVersion.current === activeRequestVersion) {
        setError(statusError instanceof Error ? statusError.message : "Unable to load Payment PIN status.");
      }
    } finally {
      if (requestVersion.current === activeRequestVersion) setBusy(false);
    }
  }, [busy, getActiveUser]);

  const submitPin = useCallback(async (pin: string, confirmation: string) => {
    const activeRequestVersion = requestVersion.current;
    setBusy(true);
    setError(null);
    try {
      const activeUser = await getActiveUser();
      const response = await fetch("/api/auth/verify-payment-pin", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: activeUser.authorization,
        },
        body: JSON.stringify(
          mode === "setup"
            ? { action: "setup", pin, confirmation, userId: activeUser.userId }
            : { action: "verify", pin, userId: activeUser.userId },
        ),
        cache: "no-store",
      });
      const body = await response.json() as { valid?: boolean; verified?: boolean; error?: string; retryAfterSeconds?: number };
      if (requestVersion.current !== activeRequestVersion || !pendingAction.current) return;
      if (!response.ok || body.valid !== true || body.verified !== true) {
        const lockout = typeof body.retryAfterSeconds === "number"
          ? ` Try again in ${String(Math.floor(body.retryAfterSeconds / 60)).padStart(2, "0")}:${String(body.retryAfterSeconds % 60).padStart(2, "0")}.`
          : "";
        throw new Error((body.error || "Unable to verify your Payment PIN.") + lockout);
      }

      const action = pendingAction.current;
      pendingAction.current = null;
      setOpen(false);
      if (action) await action(pin);
    } catch (submitError) {
      if (requestVersion.current === activeRequestVersion) {
        setError(submitError instanceof Error ? submitError.message : "Unable to verify your Payment PIN.");
      }
    } finally {
      if (requestVersion.current === activeRequestVersion) setBusy(false);
    }
  }, [getActiveUser, mode]);

  const verifyBiometric = useCallback(async () => {
    if (busy || !credentialId || !pendingAction.current) return;
    if (typeof PublicKeyCredential === "undefined" || !navigator.credentials) {
      setError("This browser does not support device biometrics.");
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const { data: options, error: optionsError } = await supabase.auth.passkey.startAuthentication();
      if (optionsError) throw optionsError;
      if (!options) throw new Error("The passkey service returned no authentication options.");
      const allowedCredentials = options.options.allowCredentials?.filter(
        (credential) => credential.id === credentialId,
      );
      if (!allowedCredentials?.length) {
        throw new Error("The registered biometric credential is unavailable. Use your Payment PIN instead.");
      }
      const publicKey = PublicKeyCredential.parseRequestOptionsFromJSON({
        challenge: options.options.challenge,
        timeout: options.options.timeout,
        rpId: options.options.rpId,
        allowCredentials: allowedCredentials,
        userVerification: "required",
      });
      publicKey.userVerification = "required";
      const credential = await navigator.credentials.get({ publicKey });
      if (!(credential instanceof PublicKeyCredential)) {
        throw new Error("Biometric verification was cancelled. Enter your Payment PIN to continue.");
      }

      const response = await fetch("/api/auth/verify-payment-biometric", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          challengeId: options.challenge_id,
          credential: credential.toJSON(),
        }),
        cache: "no-store",
      });
      const body = await response.json() as { authorizationToken?: string; error?: string };
      if (!response.ok || typeof body.authorizationToken !== "string") {
        throw new Error(body.error || "Unable to verify device biometrics.");
      }

      const action = pendingAction.current;
      pendingAction.current = null;
      setOpen(false);
      if (action) await action(body.authorizationToken);
    } catch (biometricError) {
      setError(biometricError instanceof Error ? biometricError.message : "Unable to verify device biometrics.");
    } finally {
      setBusy(false);
    }
  }, [busy, credentialId]);

  const close = useCallback(() => {
    if (busy) return;
    pendingAction.current = null;
    setOpen(false);
    setError(null);
  }, [busy]);

  return (
    <PaymentPinContext.Provider value={{ requirePaymentPin }}>
      {children}
      {open && (
        <PaymentPinModal
          mode={mode}
          busy={busy}
          error={error}
          biometricEnabled={mode === "verify" && biometricEnabled}
          onClose={close}
          onBiometricVerify={() => void verifyBiometric()}
          onSubmit={(pin, confirmation) => void submitPin(pin, confirmation)}
        />
      )}
    </PaymentPinContext.Provider>
  );
}
