const explicitUserStorageKeys = new Set([
  "active_tab",
  "last_logged_in_email",
  "rtr-balance-visible",
  "rtr-deposit-modal-open",
  "rtr-deposit-modal-step",
  "rtr-email-visible",
  "rtr-referral-hidden",
  "rtr_preferred_language",
  "rtr-email",
  "saved_wallet_address",
  "user_email",
]);

const walletStoragePattern = /^(?:wagmi\.|wc@2:|@?w3m|@?reown|appkit|walletconnect|web3modal)/i;

function isWalletStorageKey(key: string) {
  return key === "wagmi.store" || key.startsWith("wagmi.") || walletStoragePattern.test(key);
}

function isAuthStorageKey(key: string) {
  return key.startsWith("sb-") || /^supabase.*auth/i.test(key);
}

function isUserStorageKey(key: string) {
  if (key === "rtr_last_login_hint") return false;
  const isMarketCache = key.startsWith("rtr-market-") || key.startsWith("rtr-base-token-quotes-");
  return explicitUserStorageKeys.has(key) ||
    key.startsWith("rtr-webauthn-credential:") ||
    (key.startsWith("rtr-") && !isMarketCache) ||
    isAuthStorageKey(key) ||
    isWalletStorageKey(key);
}

export function clearUserBrowserSession(options: {
  preserveAuth?: boolean;
  preserveWallet?: boolean;
  preserveUserId?: string;
  clearAll?: boolean;
} = {}): string[] {
  const failures: string[] = [];

  if (typeof window === "undefined") return failures;

  try {
    for (let index = window.localStorage.length - 1; index >= 0; index -= 1) {
      const key = window.localStorage.key(index);
      if (!key || key === "rtr_last_login_hint") continue;
      if (!options.clearAll && !isUserStorageKey(key)) continue;
      if (options.preserveAuth && isAuthStorageKey(key)) continue;
      if (options.preserveWallet && isWalletStorageKey(key)) continue;
      if (options.preserveUserId && key === `rtr-webauthn-credential:${options.preserveUserId}`) continue;
      try {
        window.localStorage.removeItem(key);
      } catch {
        failures.push(`localStorage:${key}`);
      }
    }
  } catch {
    failures.push("localStorage");
  }

  try {
    window.sessionStorage.clear();
  } catch {
    failures.push("sessionStorage");
  }

  return failures;
}
