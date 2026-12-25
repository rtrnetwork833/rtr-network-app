'use client';

import React, { ReactNode, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createAppKit } from '@reown/appkit/react';
import {
  base,
  mainnet,
  bsc,
  polygon,
  arbitrum,
  optimism,
  solana,
  type AppKitNetwork,
} from '@reown/appkit/networks';
import { WagmiAdapter } from '@reown/appkit-adapter-wagmi';
import { SolanaAdapter } from '@reown/appkit-adapter-solana';
import { WagmiProvider, createStorage } from 'wagmi';
import PaymentPinProvider from '@/components/PaymentPinProvider';
import { LanguageProvider } from '@/context/LanguageContext';

const projectId = process.env.NEXT_PUBLIC_REOWN_PROJECT_ID || '';

const metadata = {
  name: 'RTR Network',
  description: 'Cryptocurrency Mining Platform',
  url: 'https://rtrnetwork.com',
  icons: ['https://rtrnetwork.com/icon.png'],
};

// Solana ships as an external-wallet namespace: email/social login still
// provisions the EVM embedded wallet first (defaultNetwork: base), while
// Solana keys are provisioned on-demand via the Connect view.
const networks: [AppKitNetwork, ...AppKitNetwork[]] = [
  base,
  mainnet,
  bsc,
  polygon,
  arbitrum,
  optimism,
  solana,
];

const wagmiAdapter = new WagmiAdapter({
  networks: [base, mainnet, bsc, polygon, arbitrum, optimism],
  projectId,
  ssr: true,
  storage: createStorage({
    storage: typeof window !== 'undefined' ? window.localStorage : undefined,
  }),
});

const solanaWeb3JsAdapter = new SolanaAdapter();

const appKit = createAppKit({
  adapters: [wagmiAdapter, solanaWeb3JsAdapter],
  networks,
  metadata,
  projectId,
  defaultNetwork: base,
  defaultAccountTypes: {
    eip155: 'smartAccount',
  },
  features: {
    onramp: true,
    swaps: false, // Disabled native Reown swap in favor of fee-earning LI.FI swap
    email: true,
    socials: ['google', 'apple', 'github', 'facebook', 'x', 'discord', 'farcaster'],
  },
  themeMode: 'dark',
});

appKit.setConnectMethodsOrder(['email', 'social', 'wallet']);

export default function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());

  return (
    <WagmiProvider config={wagmiAdapter.wagmiConfig} reconnectOnMount>
      <QueryClientProvider client={queryClient}>
        <LanguageProvider>
          <PaymentPinProvider>{children}</PaymentPinProvider>
        </LanguageProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}