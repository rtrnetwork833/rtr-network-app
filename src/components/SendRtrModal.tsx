"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowUpRight, CheckCircle2, LoaderCircle, ShieldCheck, Wallet } from "lucide-react";
import { isAddress } from "viem";
import { usePaymentPin } from "@/components/PaymentPinProvider";
import { useTranslation } from "@/context/LanguageContext";

type Recipient = {
  id: string;
  full_name: string | null;
  rtr_account_number: string | null;
};

type SendMode = "user" | "wallet";
type TransferReceipt = {
  amount: string;
  destinationType: SendMode;
  recipientName?: string;
  walletAddress?: string;
};

type SendRtrModalProps = {
  balance: number | null;
  senderId: string;
  onBalanceUpdated: (balance: number) => void;
  onClose: () => void;
  onViewUpgradePlans: () => void;
};

export default function SendRtrModal({
  balance,
  senderId,
  onBalanceUpdated,
  onClose,
  onViewUpgradePlans,
}: SendRtrModalProps) {
  const [sendMode, setSendMode] = useState<SendMode>("user");
  const [identifier, setIdentifier] = useState("");
  const [recipient, setRecipient] = useState<Recipient | null>(null);
  const [lookupMessage, setLookupMessage] = useState<string | null>(null);
  const [walletAddress, setWalletAddress] = useState("");
  const [hasPaidPlan, setHasPaidPlan] = useState<boolean | null>(null);
  const [accessLoading, setAccessLoading] = useState(true);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<TransferReceipt | null>(null);
  const lookupRequest = useRef(0);
  const { requirePaymentPin } = usePaymentPin();
  const { t } = useTranslation();

  useEffect(() => {
    let active = true;
    void fetch("/api/transfer/access", { cache: "no-store" })
      .then(async (response) => {
        const body = await response.json() as { hasPaidPlan?: boolean; walletAddress?: string | null; error?: string };
        if (!response.ok || typeof body.hasPaidPlan !== "boolean") {
          throw new Error(body.error || "Unable to verify transfer access.");
        }
        if (!active) return;
        setHasPaidPlan(body.hasPaidPlan);
        setWalletAddress((current) => current || body.walletAddress || "");
      })
      .catch((error: unknown) => {
        if (active) {
          setAccessError(error instanceof Error ? error.message : "Unable to verify transfer access.");
        }
      })
      .finally(() => {
        if (active) setAccessLoading(false);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (sendMode !== "user") return;
    const cleanIdentifier = identifier.trim();
    if (!cleanIdentifier) return;

    const requestId = ++lookupRequest.current;
    let active = true;
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/transfer/lookup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ identifier: cleanIdentifier }),
        });
        const body = await response.json() as { recipient?: Recipient; error?: string };
        if (!active || requestId !== lookupRequest.current) return;
        if (!response.ok || !body.recipient) {
          setLookupMessage(response.status === 404 ? null : body.error || "Unable to look up this recipient.");
          return;
        }
        if (body.recipient.id === senderId) {
          setLookupMessage("You cannot send RTR to your own account.");
          return;
        }
        setRecipient(body.recipient);
      } catch {
        if (active && requestId === lookupRequest.current) {
          setLookupMessage("Unable to look up this recipient. Check your connection and try again.");
        }
      }
    }, 350);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [identifier, senderId, sendMode]);

  async function sendTransfer(paymentPin: string) {
    if (
      busy ||
      hasPaidPlan !== true ||
      !amount ||
      Number(amount) < 1 ||
      (sendMode === "user" && !recipient) ||
      (sendMode === "wallet" && !isAddress(walletAddress))
    ) return;
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch("/api/transfer/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sendMode === "user"
          ? { destinationType: "user", recipientId: recipient?.id, amount, paymentPin }
          : { destinationType: "wallet", walletAddress, amount, paymentPin }),
      });
      const body = await response.json() as {
        amount?: number | string;
        balance?: number;
        destinationType?: SendMode;
        error?: string;
        message?: string;
        retryAfterSeconds?: number;
        transferCompleted?: boolean;
        walletAddress?: string;
        withdrawalStatus?: string;
      };
      if (typeof body.balance === "number" && Number.isFinite(body.balance)) {
        onBalanceUpdated(body.balance);
      }
      if (body.error === "UPGRADE_REQUIRED") {
        setHasPaidPlan(false);
        setMessage(null);
        return;
      }
      if (
        body.transferCompleted &&
        (typeof body.amount === "number" || typeof body.amount === "string") &&
        Number.isFinite(Number(body.amount))
      ) {
        setReceipt({
          amount: String(body.amount),
          destinationType: sendMode,
          ...(sendMode === "user"
            ? { recipientName: recipient?.full_name?.trim() || "RTR member" }
            : { walletAddress }),
        });
        return;
      }
      if (!response.ok) {
        if (response.status === 429 && typeof body.retryAfterSeconds === "number") {
          const minutes = String(Math.floor(body.retryAfterSeconds / 60)).padStart(2, "0");
          const seconds = String(body.retryAfterSeconds % 60).padStart(2, "0");
          setMessage(`Too many incorrect Payment PIN attempts. Try again in ${minutes}:${seconds}.`);
        } else {
          setMessage(body.error || "Unable to complete the RTR transfer.");
        }
        return;
      }
      if ((typeof body.amount !== "number" && typeof body.amount !== "string") || typeof body.balance !== "number") {
        setMessage("Transfer completed, but the receipt details could not be loaded. Refresh your dashboard.");
        return;
      }
      setReceipt({
        amount: String(body.amount),
        destinationType: sendMode,
        ...(sendMode === "user"
          ? { recipientName: recipient?.full_name?.trim() || "RTR member" }
          : { walletAddress }),
      });
    } catch {
      setMessage("Unable to complete the transfer. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  function requestTransfer(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void requirePaymentPin((paymentPin) => sendTransfer(paymentPin));
  }

  const maxAmount = Math.max(0, balance ?? 0);

  return (
    <div className="send-rtr-screen">
      <section className="send-rtr-modal" role="dialog" aria-modal="true" aria-labelledby="send-rtr-title">
        <header className="send-rtr-header">
          <button className="send-rtr-back" type="button" onClick={onClose} disabled={busy} aria-label={t("Back from Send RTR")}>
            <ArrowLeft size={19} />
          </button>
          <div className="send-rtr-title-group">
            <span className="eyebrow">{t("PEER-TO-PEER")}</span>
            <h2 id="send-rtr-title">{t("Send RTR")}</h2>
          </div>
        </header>

        <div className="send-destination-tabs" role="group" aria-label={t("RTR destination")}>
          <button
            type="button"
            className={sendMode === "user" ? "active" : ""}
            aria-pressed={sendMode === "user"}
            onClick={() => { setSendMode("user"); setMessage(null); }}
          >
            <strong>{t("Send to RTR User")}</strong>
            <span>{t("Instant via Email, Phone, or Account No.")}</span>
          </button>
          <button
            type="button"
            className={sendMode === "wallet" ? "active" : ""}
            aria-pressed={sendMode === "wallet"}
            onClick={() => { setSendMode("wallet"); setMessage(null); }}
          >
            <strong>{t("Withdraw to Wallet")}</strong>
            <span>{t("Send RTR to external wallet address")}</span>
          </button>
        </div>

        {hasPaidPlan === false && (
          <div className="send-upgrade-required" role="alert">
            <span className="send-upgrade-icon"><ShieldCheck size={18} /></span>
            <div>
              <strong>{t("Paid plan required")}</strong>
              <p>At least 1 paid Upgrade plan is required to send or withdraw RTR. The Free plan does not unlock transfers.</p>
              <button type="button" onClick={onViewUpgradePlans}>{t("View Upgrade Plans")} <ArrowUpRight size={14} /></button>
            </div>
          </div>
        )}
        {accessLoading && <div className="send-access-status" role="status">{t("Checking Upgrade plan access...")}</div>}
        {accessError && !accessLoading && <div className="send-rtr-error" role="alert">{accessError}</div>}

        {receipt ? (
          <div className="send-rtr-receipt" aria-live="polite">
            {receipt.destinationType === "wallet" ? <Wallet size={42} aria-hidden="true" /> : <CheckCircle2 size={42} aria-hidden="true" />}
            <strong>{receipt.destinationType === "wallet" ? t("Withdrawal request submitted") : <>{receipt.amount} {t("RTR sent")}</>}</strong>
            {receipt.destinationType === "wallet"
              ? <span>{receipt.amount} {t("RTR reserved for")} {receipt.walletAddress}. {t("Your request is pending processing.")}</span>
              : <span>{t("Sent to")} {receipt.recipientName}</span>}
            <button className="auth-submit" type="button" onClick={onClose}>{t("Done")}</button>
          </div>
        ) : (
          <form className="send-rtr-form" onSubmit={requestTransfer}>
            {sendMode === "user" ? (
              <>
                <label>
                  {t("Recipient:")}
                  <input
                    type="text"
                    value={identifier}
                    onChange={(event) => {
                      lookupRequest.current += 1;
                      setRecipient(null);
                      setLookupMessage(null);
                      setIdentifier(event.target.value);
                    }}
                    placeholder={t("Email, Phone, or RTR Account Number")}
                    autoComplete="off"
                    required
                  />
                </label>
                {recipient ? (
                  <div className="recipient-confirmed" role="status">
                    <CheckCircle2 size={16} />
                    <span>
                      {t("Recipient:")}{" "}
                      {recipient.full_name?.trim()
                        ? <span data-no-translate>{recipient.full_name.trim()}</span>
                        : t("RTR member")}
                    </span>
                  </div>
                ) : lookupMessage ? (
                  <div className="send-rtr-error" role="alert">{lookupMessage}</div>
                ) : null}
              </>
            ) : (
              <>
                <label>
                  {t("Destination wallet address")}
                  <input
                    type="text"
                    value={walletAddress}
                    onChange={(event) => setWalletAddress(event.target.value.trim())}
                    placeholder="0x..."
                    autoComplete="off"
                    spellCheck={false}
                    required
                  />
                </label>
                <div className={`wallet-destination-status${isAddress(walletAddress) ? " valid" : ""}`} role="status">
                  <Wallet size={15} />
                  {isAddress(walletAddress)
                    ? "Valid EVM wallet · RTR withdrawal request"
                    : "EVM wallet on Base · withdrawal request is pending processing"}
                </div>
              </>
            )}

            <label>
              {t("Amount (RTR)")}
              <span className="send-rtr-available">
                {t("Available:")} {balance === null ? "—" : balance.toLocaleString(undefined, { maximumFractionDigits: 8 })} RTR
                <button type="button" onClick={() => setAmount(maxAmount.toString())} disabled={maxAmount <= 0}>{t("MAX")}</button>
              </span>
              <span className="send-rtr-minimum">{t("Minimum: 1 RTR")}</span>
              <input
                type="number"
                inputMode="decimal"
                min="1"
                max={maxAmount}
                step="any"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                placeholder="0.00"
                required
              />
            </label>
            {message && <div className="send-rtr-error" role="alert">{message}</div>}
            <button
              className="auth-submit send-rtr-submit"
              type="submit"
              disabled={
                busy ||
                hasPaidPlan !== true ||
                accessLoading ||
                (sendMode === "user" && !recipient) ||
                (sendMode === "wallet" && !isAddress(walletAddress)) ||
                !Number.isFinite(Number(amount)) ||
                Number(amount) < 1 ||
                Number(amount) > maxAmount
              }
            >
              {busy ? <><LoaderCircle size={17} className="animate-spin" /> {sendMode === "wallet" ? t("Submitting request...") : t("Sending RTR...")}</> : <><ArrowUpRight size={17} /> {t("Confirm & Send RTR")}</>}
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
