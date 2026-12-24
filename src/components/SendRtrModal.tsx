"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, CheckCircle2, LoaderCircle, X } from "lucide-react";

type Recipient = {
  id: string;
  full_name: string | null;
  rtr_account_number: string | null;
};

type TransferReceipt = { amount: string; recipientName: string };

type SendRtrModalProps = {
  balance: number | null;
  senderId: string;
  onBalanceUpdated: (balance: number) => void;
  onClose: () => void;
};

export default function SendRtrModal({
  balance,
  senderId,
  onBalanceUpdated,
  onClose,
}: SendRtrModalProps) {
  const [identifier, setIdentifier] = useState("");
  const [recipient, setRecipient] = useState<Recipient | null>(null);
  const [lookupMessage, setLookupMessage] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<TransferReceipt | null>(null);
  const lookupRequest = useRef(0);

  useEffect(() => {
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
  }, [identifier, senderId]);

  async function sendTransfer(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !recipient || !amount || !/^\d{6}$/.test(pin)) return;
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch("/api/transfer/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recipientId: recipient.id, amount, pin }),
      });
      const body = await response.json() as {
        amount?: number | string;
        balance?: number;
        error?: string;
        retryAfterSeconds?: number;
        transferCompleted?: boolean;
      };
      if (typeof body.balance === "number" && Number.isFinite(body.balance)) {
        onBalanceUpdated(body.balance);
      }
      if (
        body.transferCompleted &&
        (typeof body.amount === "number" || typeof body.amount === "string") &&
        Number.isFinite(Number(body.amount))
      ) {
        setReceipt({
          amount: String(body.amount),
          recipientName: recipient.full_name?.trim() || "RTR member",
        });
        return;
      }
      if (!response.ok) {
        if (response.status === 429 && typeof body.retryAfterSeconds === "number") {
          const minutes = String(Math.floor(body.retryAfterSeconds / 60)).padStart(2, "0");
          const seconds = String(body.retryAfterSeconds % 60).padStart(2, "0");
          setMessage(`Too many incorrect PIN attempts. Try again in ${minutes}:${seconds}.`);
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
        recipientName: recipient.full_name?.trim() || "RTR member",
      });
    } catch {
      setMessage("Unable to complete the transfer. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const maxAmount = Math.max(0, balance ?? 0);

  return (
    <div className="send-rtr-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !busy) onClose();
    }}>
      <section className="send-rtr-modal" role="dialog" aria-modal="true" aria-labelledby="send-rtr-title">
        <header className="send-rtr-header">
          <div>
            <span className="eyebrow">PEER-TO-PEER</span>
            <h2 id="send-rtr-title">{receipt ? "Transfer sent" : "Send RTR"}</h2>
          </div>
          <button className="send-rtr-close" type="button" onClick={onClose} disabled={busy} aria-label="Close send RTR">
            <X size={19} />
          </button>
        </header>

        {receipt ? (
          <div className="send-rtr-receipt" aria-live="polite">
            <CheckCircle2 size={42} aria-hidden="true" />
            <strong>{receipt.amount} RTR sent</strong>
            <span>Sent to {receipt.recipientName}</span>
            <button className="auth-submit" type="button" onClick={onClose}>Done</button>
          </div>
        ) : (
          <form className="send-rtr-form" onSubmit={sendTransfer}>
            <label>
              Recipient
              <input
                type="text"
                value={identifier}
                onChange={(event) => {
                  lookupRequest.current += 1;
                  setRecipient(null);
                  setLookupMessage(null);
                  setIdentifier(event.target.value);
                }}
                placeholder="Email, Phone, or RTR Account Number"
                autoComplete="off"
                required
              />
            </label>
            {recipient ? (
              <div className="recipient-confirmed" role="status">
                <CheckCircle2 size={16} />
                <span>Recipient: {recipient.full_name?.trim() || "RTR member"}</span>
              </div>
            ) : lookupMessage ? (
              <div className="send-rtr-error" role="alert">{lookupMessage}</div>
            ) : null}

            <label>
              Amount (RTR)
              <span className="send-rtr-available">
                Available: {balance === null ? "—" : balance.toLocaleString(undefined, { maximumFractionDigits: 8 })} RTR
                <button type="button" onClick={() => setAmount(maxAmount.toString())} disabled={maxAmount <= 0}>MAX</button>
              </span>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                max={maxAmount}
                step="any"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                placeholder="0.00"
                required
              />
            </label>
            <label>
              Confirm with 6-digit PIN
              <input
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                maxLength={6}
                pattern="[0-9]{6}"
                value={pin}
                onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, 6))}
                required
              />
            </label>
            {message && <div className="send-rtr-error" role="alert">{message}</div>}
            <button
              className="auth-submit"
              type="submit"
              disabled={
                busy ||
                !recipient ||
                !/^\d{6}$/.test(pin) ||
                !Number.isFinite(Number(amount)) ||
                Number(amount) <= 0 ||
                Number(amount) > maxAmount
              }
            >
              {busy ? <><LoaderCircle size={17} className="animate-spin" /> Sending RTR...</> : <><ArrowUpRight size={17} /> Confirm & Send RTR</>}
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
