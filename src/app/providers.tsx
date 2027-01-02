'use client';

import React, { ReactNode, useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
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
import GlobalTurnstile from '@/components/GlobalTurnstile';
import { LanguageProvider } from '@/context/LanguageContext';
import { clearUserBrowserSession } from '@/lib/auth/clear-browser-session';
import { createClient } from '@/lib/supabase/client';

const projectId = process.env.NEXT_PUBLIC_REOWN_PROJECT_ID || '';
const supabase = createClient();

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
    // Keep the post-login surface minimal: no analytics calls and no
    // "regular wallet" upsell list inside the email/social flow.
    analytics: false,
    emailShowWallets: false,
    socials: ['google', 'apple', 'github', 'facebook', 'x', 'discord', 'farcaster'],
  },
  themeMode: 'dark',
});

appKit.setConnectMethodsOrder(['email', 'social', 'wallet']);

export async function disconnectWalletSessions() {
  const results = await Promise.allSettled([
    appKit.disconnect('eip155'),
    appKit.disconnect('solana'),
  ]);
  const failures = results.filter(
    (result): result is PromiseRejectedResult => result.status === 'rejected',
  );
  if (failures.length) {
    console.error('Unable to disconnect every Reown wallet session:', failures.map(({ reason }) => reason));
    throw new Error('Unable to disconnect every connected wallet session.');
  }
}

// Reown's SDK emits transient internal handshake rejections (e.g. "Inactive
// Namespace Not Connected") while the Solana namespace finishes provisioning.
// They are harmless — swallow them so they never reach global error UI or
// toast surfaces.
function isTransientReownError(value: unknown): boolean {
  const text = (
    typeof value === "string"
      ? value
      : value instanceof Error
        ? value.message
        : ""
  ).toLowerCase();
  if (!text) return false;
  if (text.includes("inactive namespace not connected")) return true;
  // Any transient "namespace ... not connected" SDK handshake message.
  return text.includes("namespace") && text.includes("not connected");
}

function TransientReownErrorFilter() {
  useEffect(() => {
    const onRejection = (event: PromiseRejectionEvent) => {
      if (isTransientReownError(event.reason)) event.preventDefault();
    };
    const onError = (event: ErrorEvent) => {
      if (isTransientReownError(event.message) || isTransientReownError(event.error)) {
        event.preventDefault();
      }
    };
    window.addEventListener("unhandledrejection", onRejection);
    window.addEventListener("error", onError);
    return () => {
      window.removeEventListener("unhandledrejection", onRejection);
      window.removeEventListener("error", onError);
    };
  }, []);
  return null;
}

function AuthSessionCacheBoundary() {
  const queryClient = useQueryClient();

  useEffect(() => {
    let active = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;

      if (session && ['INITIAL_SESSION', 'SIGNED_IN', 'TOKEN_REFRESHED', 'USER_UPDATED'].includes(event)) {
        void fetch('/api/auth/session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ accessToken: session.access_token, event }),
          cache: 'no-store',
          credentials: 'same-origin',
        }).then((response) => {
          if (!response.ok) {
            if (response.status === 409 && event === 'INITIAL_SESSION') {
              return fetch('/api/auth/session', { cache: 'no-store', credentials: 'same-origin' })
                .then((activeResponse) => activeResponse.json())
                .then((payload: { user?: { id?: string } }) => {
                  if (payload.user?.id && payload.user.id !== session.user.id) {
                    return supabase.auth.signOut({ scope: 'local' });
                  }
                  throw new Error('Active session sync returned HTTP 409.');
                });
            }
            throw new Error(`Active session sync returned HTTP ${response.status}.`);
          }
          return undefined;
        }).catch((error: unknown) => {
          console.error('Unable to synchronize the active account session:', error);
        });
      }

      if (event === 'SIGNED_OUT') {
        queryClient.clear();
        window.dispatchEvent(new Event('rtr-auth-reset'));
        void disconnectWalletSessions()
          .catch((error: unknown) => {
            console.error('Wallet disconnect during session cleanup failed:', error);
          })
          .finally(() => {
            const failures = clearUserBrowserSession({ clearAll: true });
            if (failures.length) console.error('Some browser session keys could not be removed:', failures);
          });
        return;
      }

      if (event === 'SIGNED_IN' || event === 'USER_UPDATED') {
        queryClient.clear();
        const failures = clearUserBrowserSession({
          preserveAuth: true,
          preserveWallet: true,
          preserveUserId: session?.user.id,
        });
        if (failures.length) console.error('Some previous account keys could not be removed:', failures);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [queryClient]);

  return null;
}

export default function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());

  return (
    <WagmiProvider config={wagmiAdapter.wagmiConfig} reconnectOnMount>
      <QueryClientProvider client={queryClient}>
        <AuthSessionCacheBoundary />
        <TransientReownErrorFilter />
        <GlobalTurnstile />
        <LanguageProvider>
          <PaymentPinProvider>{children}</PaymentPinProvider>
        </LanguageProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}