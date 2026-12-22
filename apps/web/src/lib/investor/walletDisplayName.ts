const MAX_WALLET_PROVIDER_LENGTH = 64;

export function sanitizeWalletProvider(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed) {
    return null;
  }
  return trimmed.slice(0, MAX_WALLET_PROVIDER_LENGTH);
}

function isPrivyProviderName(value: string | null | undefined): boolean {
  return Boolean(value?.toLowerCase().includes('privy'));
}

/** Human-readable wallet app name for UI. Sanova platform wallets are Privy. */
export function normalizeWalletDisplayName(
  connectorName?: string | null,
  preferredProvider?: string | null
): string | null {
  const preferred = preferredProvider?.trim() || null;
  if (isPrivyProviderName(preferred) || isPrivyProviderName(connectorName)) {
    return 'Privy Wallet';
  }
  if (connectorName?.toLowerCase().includes('coinbase')) {
    return 'Coinbase Wallet';
  }
  if (preferred) {
    return preferred.slice(0, MAX_WALLET_PROVIDER_LENGTH);
  }
  const trimmed = connectorName?.trim();
  return trimmed ? trimmed.slice(0, MAX_WALLET_PROVIDER_LENGTH) : null;
}

export function resolveWalletProviderForLink(input: {
  connectorName?: string;
  activeFlow?: 'coinbase' | 'privy' | null;
  explicitProvider?: string | null;
}): string | null {
  if (input.explicitProvider?.trim()) {
    return sanitizeWalletProvider(input.explicitProvider);
  }
  if (input.activeFlow === 'privy' || isPrivyProviderName(input.connectorName)) {
    return 'Privy Wallet';
  }
  if (input.activeFlow === 'coinbase' || input.connectorName?.toLowerCase().includes('coinbase')) {
    return 'Coinbase Wallet';
  }
  return sanitizeWalletProvider(input.connectorName ?? null);
}
