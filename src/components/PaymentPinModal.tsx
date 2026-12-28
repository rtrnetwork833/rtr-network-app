"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Fingerprint, LockKeyhole, ShieldCheck } from "lucide-react";
import { useTranslation } from "@/context/LanguageContext";

export type PaymentPinMode = "verify" | "setup" | "change";

type PaymentPinModalProps = {
  mode: PaymentPinMode;
  busy: boolean;
  error: string | null;
  biometricEnabled: boolean;
  onClose?: () => void;
  onBiometricVerify: () => void;
  onSubmit: (pin: string, confirmation: string, currentPin: string) => void;
};

export default function PaymentPinModal({
  mode,
  busy,
  error,
  biometricEnabled,
  onClose,
  onBiometricVerify,
  onSubmit,
}: PaymentPinModalProps) {
  const { t } = useTranslation();
  const [pin, setPin] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [currentPin, setCurrentPin] = useState("");
  const pinRef = useRef<HTMLInputElement>(null);
  const isVerify = mode === "verify";
  const isChange = mode === "change";

  useEffect(() => {
    pinRef.current?.focus();
  }, [mode]);

  return (
    <div className="payment-pin-backdrop" role="presentation">
      <section
        className="payment-pin-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="payment-pin-title"
      >
        {onClose && (
          <button
            className="payment-pin-back"
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Back"
          >
            <ArrowLeft size={19} />
          </button>
        )}
        <div className="payment-pin-icon">
          {isVerify ? <ShieldCheck size={23} /> : <LockKeyhole size={23} />}
        </div>
        <span className="eyebrow">{t("ACCOUNT SECURITY")}</span>
        <h2 id="payment-pin-title">
          {t(isVerify ? "Confirm Payment PIN" : isChange ? "Change Payment PIN" : "Create 6-Digit Payment PIN")}
        </h2>
        <p>
          {isVerify
            ? "Verify your Payment PIN to continue with this transaction."
            : "This separate PIN protects transfers, withdrawals, and other financial actions."}
        </p>
        {biometricEnabled && (
          <button
            className="payment-pin-biometric"
            type="button"
            onClick={onBiometricVerify}
            disabled={busy}
          >
            <Fingerprint size={18} />
            {t(busy ? "Verifying with biometrics..." : "Biometric Verification (Fingerprint / Face ID)")}
          </button>
        )}
        <form
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit(pin, confirmation, currentPin);
          }}
        >
          {isChange && (
            <label>
              {t("Current Payment PIN")}
              <input
                type="password"
                inputMode="numeric"
                autoComplete="current-password"
                maxLength={6}
                value={currentPin}
                onChange={(event) => setCurrentPin(event.target.value.replace(/\D/g, "").slice(0, 6))}
                required
              />
            </label>
          )}
          <label>
            {t(isVerify ? "6-Digit Payment PIN" : "New 6-Digit Payment PIN")}
            <input
              ref={pinRef}
              type="password"
              inputMode="numeric"
              autoComplete={isVerify ? "current-password" : "new-password"}
              maxLength={6}
              value={pin}
              onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, 6))}
              required
            />
          </label>
          {!isVerify && (
            <label>
              {t("Confirm Payment PIN")}
              <input
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                maxLength={6}
                value={confirmation}
                onChange={(event) => setConfirmation(event.target.value.replace(/\D/g, "").slice(0, 6))}
                required
              />
            </label>
          )}
          {error && <p className="payment-pin-error" role="alert">{error}</p>}
          <button
            className="payment-pin-submit"
            type="submit"
            disabled={
              busy ||
              pin.length !== 6 ||
              (!isVerify && confirmation.length !== 6) ||
              (isChange && currentPin.length !== 6)
            }
          >
            {t(busy ? "Please wait..." : isVerify ? "VERIFY & CONTINUE" : isChange ? "UPDATE PAYMENT PIN" : "CREATE & CONTINUE")}
          </button>
        </form>
      </section>
    </div>
  );
}
