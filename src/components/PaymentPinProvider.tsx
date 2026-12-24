"use client";

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import PaymentPinModal, { type PaymentPinMode } from "@/components/PaymentPinModal";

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
  const [mode, setMode] = useState<PaymentPinMode>("verify");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const requirePaymentPin = useCallback(async (action: AuthorizedAction) => {
    if (pendingAction.current || busy) return;
    pendingAction.current = action;
    setError(null);
    setBusy(true);
    setOpen(true);
    try {
      const response = await fetch("/api/auth/verify-payment-pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "status" }),
        cache: "no-store",
      });
      const body = await response.json() as { hasPaymentPin?: boolean; error?: string };
      if (!response.ok || typeof body.hasPaymentPin !== "boolean") {
        throw new Error(body.error || "Unable to load Payment PIN status.");
      }
      setMode(body.hasPaymentPin ? "verify" : "setup");
    } catch (statusError) {
      setError(statusError instanceof Error ? statusError.message : "Unable to load Payment PIN status.");
    } finally {
      setBusy(false);
    }
  }, [busy]);

  const submitPin = useCallback(async (pin: string, confirmation: string) => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/auth/verify-payment-pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          mode === "setup"
            ? { action: "setup", pin, confirmation }
            : { action: "verify", pin },
        ),
        cache: "no-store",
      });
      const body = await response.json() as { verified?: boolean; error?: string; retryAfterSeconds?: number };
      if (!response.ok || body.verified !== true) {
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
      setError(submitError instanceof Error ? submitError.message : "Unable to verify your Payment PIN.");
    } finally {
      setBusy(false);
    }
  }, [mode]);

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
          onClose={close}
          onSubmit={(pin, confirmation) => void submitPin(pin, confirmation)}
        />
      )}
    </PaymentPinContext.Provider>
  );
}
