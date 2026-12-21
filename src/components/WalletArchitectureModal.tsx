"use client";

import { useEffect } from "react";
import { ArrowLeft, ShieldCheck } from "lucide-react";

interface WalletArchitectureModalProps {
  onClose: () => void;
}

const SECTIONS: { title: string; body: string[] }[] = [
  {
    title: "1. Non-Custodial Architecture (Zero Platform Custody)",
    body: [
      "Real Time Rewards Network (RTR Network) is strictly a non-custodial software interface. RTR Network never holds, pools, custodies, or has access to user funds, private keys, or seed phrases.",
      "Only the authenticated wallet owner can authorize on-chain transactions. Every transfer, swap, or signature is initiated and approved directly by your wallet — never by RTR Network servers.",
    ],
  },
  {
    title: "2. Wallet Address Generation & Key Infrastructure",
    body: [
      "Your EVM (0x…) and Solana wallet addresses are provisioned non-custodially through Reown AppKit (formerly WalletConnect) embedded wallet infrastructure.",
      "Key material is generated and managed inside hardware-isolated cryptographic enclaves tied to your authentication credentials. RTR Network only ever stores your public wallet addresses — never private keys or seed phrases.",
    ],
  },
  {
    title: "3. On-Chain Asset Storage & Supported Networks",
    body: [
      "Deposited cryptocurrencies are never held in RTR Network bank accounts or company wallets. All balances reside directly on public, verifiable decentralized blockchains.",
      "Supported networks: Base, Ethereum, BNB Smart Chain, Polygon, Arbitrum, Optimism, and Solana. You can independently verify every balance at any time on public block explorers.",
    ],
  },
  {
    title: "4. Data Indexing & Privacy (Supabase Infrastructure)",
    body: [
      "Supabase is used solely as a secure database layer to store your profile settings, public wallet addresses (wallet_address and solana_address), and interface activity logs — so you can view your unified portfolio in one place.",
      "Supabase never stores private keys, seed phrases, or any spendable funds. It is an indexing and display layer only.",
    ],
  },
  {
    title: "5. Liquidity Routing & Third-Party Services",
    body: [
      "Token conversions are executed peer-to-contract directly from your non-custodial wallet via LI.FI decentralized liquidity routing. A transparent 1.0% platform interface fee applies to swaps.",
      "Any fiat-to-crypto purchases are processed independently by licensed third-party on-ramp providers under their own terms and custody arrangements.",
    ],
  },
  {
    title: "6. User Responsibility & Regulatory Notice",
    body: [
      "Because RTR Network does not custody funds or hold private keys, you are solely responsible for securing your login credentials and recovery methods.",
      "You are responsible for complying with all applicable digital asset laws and tax regulations in your jurisdiction. RTR Network is a software interface and does not provide financial, legal, or tax advice.",
    ],
  },
];

export default function WalletArchitectureModal({ onClose }: WalletArchitectureModalProps) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto bg-[#0d1527]/95 p-0 backdrop-blur-md sm:px-6 sm:pb-6"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        aria-labelledby="wallet-architecture-title"
        aria-modal="true"
        className="wallet-arch-sheet relative min-h-dvh w-full max-w-lg border border-[#1e293b] bg-[#0d1527] p-5 pb-24 shadow-[0_24px_100px_rgba(0,0,0,0.55)] sm:min-h-0 sm:rounded-3xl sm:p-7"
        role="dialog"
      >
        <div className="mb-6 flex items-center gap-3">
          <button
            aria-label="Close disclosure"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#1e293b] bg-[#16223f] text-slate-300 transition-colors hover:border-[#3b82f6] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3b82f6]"
            onClick={onClose}
            type="button"
          >
            <ArrowLeft aria-hidden="true" size={19} />
          </button>
          <div className="min-w-0">
            <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.2em] text-blue-400">
              <ShieldCheck aria-hidden="true" size={13} />
              Non-custodial
            </p>
            <h2
              className="text-xl font-bold tracking-tight text-white sm:text-2xl"
              id="wallet-architecture-title"
            >
              Custody &amp; Wallet Infrastructure Disclosure
            </h2>
          </div>
        </div>

        <div className="space-y-5">
          <p className="rounded-2xl border border-[#1e293b] bg-[#16223f] p-4 text-sm leading-6 text-[#94a3b8]">
            Real Time Rewards Network (RTR Network) operates as a{" "}
            <span className="font-semibold text-white">100% non-custodial interface</span>. This
            disclosure explains how your assets, keys, and data are handled when you use RTR
            Network.
          </p>

          {SECTIONS.map((section) => (
            <section key={section.title}>
              <h3 className="text-sm font-bold text-white">{section.title}</h3>
              <div className="mt-2 space-y-2">
                {section.body.map((paragraph) => (
                  <p className="text-sm leading-6 text-[#94a3b8]" key={paragraph.slice(0, 48)}>
                    {paragraph}
                  </p>
                ))}
              </div>
            </section>
          ))}

          <p className="border-t border-[#1e293b] pt-4 text-xs leading-5 text-[#64748b]">
            Last updated for RTR Network interface operations. This document describes the
            technical custody model of the platform and is not financial, legal, or tax advice.
          </p>
        </div>
      </section>
    </div>
  );
}
