export type OfficialDocumentKey = "whitepaper" | "roadmap" | "privacy" | "about" | "terms" | "risk";

type OfficialDocumentSection = {
  heading: string;
  paragraphs?: string[];
  items?: string[];
  trailingParagraphs?: string[];
};

type OfficialDocument = {
  title: string;
  subtitle?: string;
  effectiveDate?: string;
  sections: OfficialDocumentSection[];
};

export const OFFICIAL_DOCUMENTS: Record<OfficialDocumentKey, OfficialDocument> = {
  whitepaper: {
    title: "RTR Network Protocol Whitepaper",
    subtitle: "Decentralized Computation Infrastructure & Deterministic Layer-2 Rewards on Base",
    sections: [
      {
        heading: "Section 1 — Executive Summary & Vision:",
        paragraphs: [
          "Real-Time Rewards Network (RTR Network, accessible at rtrnetwork.com) is an enterprise-grade decentralized computation and digital asset protocol built natively on the Base Layer-2 Mainnet. Engineered for transparent infrastructure scaling, RTR Network replaces speculative, high-variance reward models with deterministic 30-day runtime node agreements governed by server-enforced cryptographic accounting.",
        ],
      },
      {
        heading: "Section 2 — Base Layer-2 Architecture & Non-Custodial Security:",
        paragraphs: [
          "Operating on Base—a high-throughput Layer-2 scaling network secured by Ethereum's baseline consensus layer—all token emissions, smart-contract allocations, and on-chain transfers are publicly verifiable via Base block explorers. RTR Network operates strictly as a 100% non-custodial software interface. User EVM (0x...) and Solana wallet addresses are provisioned inside hardware-isolated cryptographic enclaves via Reown AppKit, ensuring users retain sole custody of their private keys and seed phrases at all times.",
        ],
      },
      {
        heading: "Section 3 — Deterministic 10-Tier Node Infrastructure & Yield Matrix:",
        paragraphs: [
          "Operators provision dedicated processing allocations across 10 standardized infrastructure tiers over fixed, immutable 30-day runtime cycles. Every node contract generates a deterministic fixed allocation per 24-hour execution cycle:",
        ],
        items: [
          "Starter Utility Boost License ──> 0.66 RTR / 24-Hour Cycle",
          "Silver Protocol License ──> 1.66 RTR / 24-Hour Cycle",
          "Gold Protocol License ──> 3.33 RTR / 24-Hour Cycle",
          "Premium Platform Booster License ──> 6.66 RTR / 24-Hour Cycle",
          "Advanced Network Tier License ──> 16.66 RTR / 24-Hour Cycle",
          "Master Infrastructure Pass ──> 25.00 RTR / 24-Hour Cycle",
          "Regional Allocation Access License ──> 50.00 RTR / 24-Hour Cycle",
          "Continental System License ──> 116.66 RTR / 24-Hour Cycle",
          "Global System Core License ──> 166.66 RTR / 24-Hour Cycle",
          "Sovereign Genesis License ──> 333.33 RTR / 24-Hour Cycle",
        ],
      },
      {
        heading: "Section 4 — Automated Node Affiliate Engine & Sybil Guardrails:",
        paragraphs: [
          "To expand global node density while preventing Sybil abuse, verified operators receive fixed protocol referral allocations whenever an invited operator activates a paid infrastructure tier:",
        ],
        items: [
          "Starter Utility Boost Lease ──> 1.00 RTR",
          "Silver Protocol Lease ──> 3.00 RTR",
          "Gold Protocol Lease ──> 6.00 RTR",
          "Premium Platform Booster Lease ──> 12.00 RTR",
          "Advanced Network Tier Lease ──> 30.00 RTR",
          "Master Infrastructure Pass Lease ──> 45.00 RTR",
          "Regional Allocation Access License ──> 90.00 RTR",
          "Continental System Lease ──> 210.00 RTR",
          "Global System Core Lease ──> 300.00 RTR",
          "Sovereign Genesis Lease ──> 500.00 RTR",
        ],
        trailingParagraphs: [
          "While free trial nodes allow operators to observe system telemetry, external withdrawals and liquidity conversions require at least one active paid infrastructure license.",
        ],
      },
      {
        heading: "Section 5 — Server-Locked Accounting & Multi-Layer Protection:",
        paragraphs: [
          "All accrued reward calculations execute exclusively inside sandboxed PostgreSQL RPC environments (SECURITY DEFINER) using atomic server timestamps down to eight decimal places, completely preventing client-side script tampering. User accounts are further protected by 6-digit Login PINs, universal 6-digit Payment PINs, TOTP Two-Factor Authentication (2FA), and WebAuthn biometric verification.",
        ],
      },
    ],
  },
  roadmap: {
    title: "RTR Network Strategic Roadmap",
    subtitle: "Phased Protocol Engineering & Global Ecosystem Expansion",
    sections: [
      {
        heading: "Phase 1 — Core Infrastructure & Non-Custodial Foundation [Completed]:",
        items: [
          "Deployment of the RTR Network web platform (rtrnetwork.com) and Base Layer-2 token architecture.",
          "Integration of Reown AppKit non-custodial EVM and Solana wallet provisioning inside hardware-isolated enclaves.",
          "Launch of server-locked atomic balance calculation engines and 10-tier 30-day node licensing.",
        ],
      },
      {
        heading: "Phase 2 — Multi-Chain Liquidity & Institutional Security [Current Phase]:",
        items: [
          "Integration of LI.FI decentralized cross-chain routing across Base, Ethereum, BNB Smart Chain, Polygon, Arbitrum, Optimism, and Solana.",
          "Rollout of universal 6-digit Payment PIN transaction locks, TOTP Authenticator 2FA, WebAuthn Fingerprint / Face ID verification, and instant peer-to-peer RTR transfers.",
          "Global localization supporting 240+ languages for worldwide accessibility.",
        ],
      },
      {
        heading: "Phase 3 — Automated On-Chain Settlement & Public Telemetry [Upcoming]:",
        items: [
          "Automated on-chain withdrawal batching and real-time public treasury reserve verification dashboards.",
          "Advanced node performance analytics, historical yield reporting, and enhanced offline PWA caching.",
        ],
      },
      {
        heading: "Phase 4 — Ecosystem Governance & Decentralized Compute Marketplace [Future]:",
        items: [
          "Onboarding third-party decentralized applications utilizing RTR compute credits.",
          "Community governance proposals for protocol parameters and decentralized liquidity incentives.",
        ],
      },
    ],
  },
  privacy: {
    title: "RTR Network Privacy Policy",
    effectiveDate: "Effective Date: December 29, 2026",
    sections: [
      {
        heading: "1. Introduction & Scope:",
        paragraphs: [
          "Real-Time Rewards Network (\"RTR Network\", \"we\", \"us\", or \"our\") is committed to protecting your privacy and personal information. This Privacy Policy explains how we collect, use, store, and safeguard data when you access rtrnetwork.com or use our software interface.",
        ],
      },
      {
        heading: "2. Information We Collect:",
        items: [
          "Account & Identity Data: Full name, email address, phone / RTR account number, date of birth, and preferred language setting.",
          "Public Blockchain Identifiers: Public EVM (0x...) and Solana wallet addresses, along with public transaction hashes.",
          "Security & Authentication Metadata: One-way cryptographic PIN hashes, TOTP 2FA enrollment status, WebAuthn device credential identifiers, and anti-abuse rate-limiting logs.",
          "Optional Profile Media: Profile avatar images voluntarily uploaded by you to personalize your account.",
        ],
      },
      {
        heading: "3. Strictly Non-Custodial Key Policy (What We Never Collect):",
        paragraphs: [
          "RTR Network operates strictly as a 100% non-custodial software interface. We never collect, store, transmit, view, or have access to your private keys, seed phrases, or unencrypted PINs. Cryptographic key material is generated and isolated within Reown AppKit hardware enclaves under your exclusive control.",
        ],
      },
      {
        heading: "4. How We Use Your Information:",
        items: [
          "To operate your account profile, deterministic node license tracking, and instant peer-to-peer RTR transfers.",
          "To enforce anti-bot (Cloudflare Turnstile), anti-fraud, and Sybil-resistance security protections.",
          "To index and display your unified multi-chain balances across supported public networks.",
        ],
      },
      {
        heading: "5. Infrastructure Providers & Zero Data Selling:",
        paragraphs: [
          "Profile records and interface logs are stored securely using Supabase with Row-Level Security (RLS) and server-enforced SECURITY DEFINER policies. Decentralized token swaps are executed peer-to-contract via LI.FI, and optional fiat-to-crypto purchases are processed independently by licensed third-party on-ramp providers under their own terms and privacy policies. RTR Network never sells, rents, or trades your personal data to third parties.",
        ],
      },
      {
        heading: "6. Public Blockchain Transparency:",
        paragraphs: [
          "Transactions broadcast to Base, Ethereum, Solana, or other supported blockchains are permanently recorded on public, immutable ledgers. RTR Network cannot modify or delete public on-chain records.",
        ],
      },
      {
        heading: "7. Data Retention, Your Rights & Contact:",
        paragraphs: [
          "You may review or update your profile settings and security credentials at any time within Account Settings, or contact our privacy & compliance team at support@rtrnetwork.com.",
        ],
      },
    ],
  },
  about: {
    title: "About RTR Network",
    subtitle: "Transparent Decentralized Infrastructure on Base Layer-2",
    sections: [
      {
        heading: "Our Mission:",
        paragraphs: [
          "Real-Time Rewards Network (RTR Network) is a decentralized infrastructure and digital asset interface built on the Base Layer-2 ecosystem. Our mission is to make decentralized node participation, multi-chain portfolio management, and instant peer-to-peer digital transfers transparent, accessible, and secure for users worldwide.",
        ],
      },
      {
        heading: "100% Non-Custodial by Design:",
        paragraphs: [
          "Unlike centralized platforms that pool user funds inside corporate wallets, RTR Network is engineered as a strictly non-custodial interface. Powered by Reown AppKit embedded wallet infrastructure and LI.FI decentralized liquidity routing across Base, Ethereum, BNB Smart Chain, Polygon, Arbitrum, Optimism, and Solana, users retain sole ownership and control of their private keys and digital assets at all times.",
        ],
      },
      {
        heading: "Deterministic Transparency & Bank-Grade Security:",
        paragraphs: [
          "Every 30-day node license and protocol allocation is governed by server-locked PostgreSQL RPC accounting and verifiable Base Network smart contracts. Combined with 6-digit Login PINs, universal 6-digit Payment PINs, Authenticator 2FA, and Biometric Face ID / Fingerprint verification, RTR Network delivers institutional reliability in a clean mobile experience.",
        ],
      },
      {
        heading: "Official Verified Channels:",
        paragraphs: [
          "Website: https://rtrnetwork.com | Support: support@rtrnetwork.com | X: https://x.com/RTR_Network | Telegram: https://t.me/RTR_Network_Official.",
        ],
      },
    ],
  },
  terms: {
    title: "Terms of Service",
    effectiveDate: "Effective Date: December 29, 2026",
    sections: [
      {
        heading: "1. Acceptance & Eligibility:",
        paragraphs: [
          "By creating an account or accessing rtrnetwork.com, you confirm that you are at least 18 years old and legally permitted to use digital asset software in your jurisdiction.",
        ],
      },
      {
        heading: "2. Non-Custodial Interface:",
        paragraphs: [
          "RTR Network provides a non-custodial interface for interacting with decentralized blockchains. You are solely responsible for safeguarding your Login PIN, Payment PIN, 2FA backup keys, and wallet recovery credentials.",
        ],
      },
      {
        heading: "3. Node Licenses & Transfer Rules:",
        paragraphs: [
          "Paid infrastructure licenses run for fixed 30-day cycles with deterministic 24-hour RTR allocations. At least one active paid infrastructure license is required to unlock external transfers and liquidity conversions.",
        ],
      },
      {
        heading: "4. Fees:",
        paragraphs: [
          "Internal peer-to-peer RTR transfers carry zero platform fee. Decentralized token swaps executed via LI.FI incur a transparent 1.0% platform interface fee, plus standard blockchain network gas fees.",
        ],
      },
      {
        heading: "5. Prohibited Activities:",
        paragraphs: [
          "Automated botting, Sybil multi-account farming, exploit attempts, or unlawful use are strictly prohibited and will result in account restriction.",
        ],
      },
    ],
  },
  risk: {
    title: "Risk Disclosure",
    effectiveDate: "Effective Date: December 29, 2026",
    sections: [
      {
        heading: "1. Market & Technical Risk:",
        paragraphs: [
          "Digital assets and decentralized protocols involve significant price volatility, smart-contract risk, and network latency.",
        ],
      },
      {
        heading: "2. Irreversible Transactions:",
        paragraphs: [
          "Blockchain transactions are final and irreversible once broadcast and confirmed on-chain. Always double-check recipient details and wallet addresses before authorizing any transfer.",
        ],
      },
      {
        heading: "3. Regulatory Compliance:",
        paragraphs: [
          "You are solely responsible for complying with all local laws, reporting obligations, and tax regulations applicable to digital assets in your jurisdiction.",
        ],
      },
      {
        heading: "4. No Financial or Legal Advice:",
        paragraphs: [
          "RTR Network is a technical software interface and does not provide financial, investment, legal, or tax advice.",
        ],
      },
    ],
  },
};

export function getOfficialDocumentTitle(documentKey: OfficialDocumentKey) {
  return OFFICIAL_DOCUMENTS[documentKey].title;
}
