import Link from "next/link";
import { ChevronRight } from "lucide-react";

export const metadata = {
  title: "RTR Network Protocol Specification",
  description: "The RTR Network Protocol Specification & Decentralized Node Incentive Framework.",
};

export default function BenefitsPage() {
  return (
    <main className="app-shell benefits-shell">
      <header className="topbar">
        <Link className="settings-back" href="/" aria-label="Back to dashboard">
          <ChevronRight size={20} />
        </Link>
        <strong className="settings-top-title">Protocol Specification</strong>
        <div className="avatar-button" aria-hidden="true" />
      </header>
      <section className="content-scroll benefits-content">
        <article className="benefits-document">
          <span className="eyebrow">RTR NETWORK ECOSYSTEM</span>
          <h1>THE RTR NETWORK PROTOCOL SPECIFICATION &amp; DECENTRALIZED NODE INCENTIVE FRAMEWORK</h1>
          <h2>SECURE HIGH-PERFORMANCE BLOCKCHAIN SCALING SECURED BY THE BASE LAYER-2 NETWORK</h2>

          <h3>1. Executive Summary &amp; Core Infrastructure Alignment</h3>
          <p>The RTR Network (rtrnetwork.com) represents a high-throughput, enterprise-grade cryptographic mining and computation network engineered specifically for decentralized data distribution. Built upon and explicitly secured by the Base Layer-2 network ecosystem, the RTR protocol leverages cutting-edge optimistic rollups to deliver low-latency transaction validation, institutional security parameters, and unparalleled throughput scaling.</p>
          <p>To expand global node density and achieve distributed network resilience, the protocol utilizes an automated, cryptographically secured Node Affiliate Incentive Engine. This mechanism rewards active ecosystem participants for anchoring new node allocations, thereby accelerating infrastructure scaling while maintaining compliance and computational integrity across the Base consensus layer.</p>

          <h3>2. The Mechanics of the Automated Smart-Contract Affiliate Engine</h3>
          <p>Unlike traditional speculative referral systems, the RTR Network employs an immutable, server-side ledger framework governed directly by Cloud-RPC execution layers. Every cryptographic linkage between an introducing node operator and a newly activated account profile is recorded permanently inside the public ledger, eliminating client-side vulnerability and protecting the liquidity layer from manipulation, Sybil attacks, or data drops.</p>
          <p>When an invited entity registers an account and deploys capital to provision active hardware infrastructure, the event is immediately processed by the network’s master calculation engine. The system evaluates the unique cryptographic signature of the activation row, matches it against the verified registration linkage, and automatically credits fixed token incentives directly into the introducing operator's wallet balance. This operation runs seamlessly on the server side, ensuring absolute transparency, regulatory audibility, and instant settlement.</p>

          <h3>3. Institutional Tiered Allocation Matrix</h3>
          <p>The RTR protocol features a strict 10-tier hardware deployment framework designed to scale network processing capabilities. Incentives are dynamically adjusted relative to the computational yield weight of the deployed node contract.</p>
          <p>Upon the successful integration and initialization of any active premium node tier within an operator's linked network, the core protocol automatically executes an instant fixed coin drop to the upstream referrer according to the master tier specification matrix:</p>
          <ul className="benefits-tier-list">
            <li>Starter Utility Boost Infrastructure Lease ──&gt; Allocation: 1.00 RTR</li>
            <li>Silver Protocol License Infrastructure Lease ──&gt; Allocation: 3.00 RTR</li>
            <li>Gold Protocol License Infrastructure Lease ──&gt; Allocation: 6.00 RTR</li>
            <li>Premium Platform Booster Infrastructure Lease ──&gt; Allocation: 12.00 RTR</li>
            <li>Advanced Network Tier Infrastructure Lease ──&gt; Allocation: 30.00 RTR</li>
            <li>Master Infrastructure Pass Lease ──&gt; Allocation: 45.00 RTR</li>
            <li>Regional Allocation Access Lease ──&gt; Allocation: 90.00 RTR</li>
            <li>Continental System License Lease ──&gt; Allocation: 210.00 RTR</li>
            <li>Global System Core Lease ──&gt; Allocation: 300.00 RTR</li>
            <li>Sovereign Genesis License Lease ──&gt; Allocation: 500.00 RTR</li>
          </ul>

          <h3>4. Continuous Multi-Lease Validation &amp; Perpetual Tracking</h3>
          <p>The RTR Network Incentive Engine tracks nodes at a granular, contractual level rather than a singular user level. Because multiple node booster packages can run simultaneously on an individual account profile to compound daily hashing performance, the network treats every singular activation as an independent infrastructure provisioning event.</p>
          <p>Consequently, whenever a linked user provisions a new premium node booster contract to scale up their computation arrays, the smart-contract affiliate logic re-triggers instantly. The exact fixed token bonus corresponding to that newly initialized tier is calculated and securely committed back to the referrer's master table profile balance. This structure provides a continuous, highly secure pipeline of passive cryptographic rewards directly correlated to real network expansion.</p>

          <h3>5. Technical Security, Compliance, and Sybil Defenses</h3>
          <p>Ecosystem integrity is maintained through multi-layered defensive engineering. To prevent automated manipulation and exploitative multi-account setups, the platform relies on strict Conversion Guardrails. While free accounts can fully provision trial configurations to observe system monitoring tools, all wallet conversion privileges, liquidity transformations, and token withdrawals are strictly locked behind an account activation verification step requiring the activation of a premium node license.</p>
          <p>Furthermore, because all data settlement actions are decoupled from frontend JavaScript environments and bound directly to Supabase RPC security modules protected by Row Level Security (RLS) under a SECURITY DEFINER authority status, the protocol completely shields wallet states from malicious injections, unauthorized state writes, and transaction spoofing. The result is a regulatory-compliant, high-performance, and perfectly predictable financial ecosystem tailored for permanent decentralized operations.</p>
        </article>
      </section>
    </main>
  );
}
