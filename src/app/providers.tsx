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
  type AppKitNetwork,
} from '@reown/appkit/networks';
import { WagmiAdapter } from '@reown/appkit-adapter-wagmi';
import { WagmiProvider, createStorage } from 'wagmi';

const projectId = process.env.NEXT_PUBLIC_REOWN_PROJECT_ID || '';

const metadata = {
  name: 'RTR Network',
  description: 'Cryptocurrency Mining Platform',
  url: 'https://rtrnetwork.com',
  icons: ['https://rtrnetwork.com/icon.png'],
};

// Solana is intentionally excluded: mixing SolanaAdapter with the embedded
// email/social wallet (smartAccount) hangs the auth iframe on mobile.
// Solana addresses are still supported for display/send via profile wallet.
const networks: [AppKitNetwork, ...AppKitNetwork[]] = [
  base,
  mainnet,
  bsc,
  polygon,
  arbitrum,
  optimism,
];

const wagmiAdapter = new WagmiAdapter({
  networks: [base, mainnet, bsc, polygon, arbitrum, optimism],
  projectId,
  ssr: true,
  storage: createStorage({
    storage: typeof window !== 'undefined' ? window.localStorage : undefined,
  }),
});

const appKit = createAppKit({
  adapters: [wagmiAdapter],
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
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </WagmiProvider>
  );
}