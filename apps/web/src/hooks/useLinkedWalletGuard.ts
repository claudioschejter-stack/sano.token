'use client';

import { useMemo } from 'react';
import { useAccount } from 'wagmi';
import { useAccountStatus } from './useAccountStatus';
import { usePrivyEmbeddedWallet } from './usePrivyEmbeddedWallet';
import { BASE_CHAIN_ID } from '../lib/web3/config';

export type LinkedWalletGuard = {
  linkedWallet: string | null;
  linkedWalletProvider: string | null;
  connectedWallet: string | null;
  isConnected: boolean;
  isWrongNetwork: boolean;
  isWalletLinked: boolean;
  isWalletMismatch: boolean;
  canSignOnChain: boolean;
  isPrivyLinked: boolean;
};

export function useLinkedWalletGuard(): LinkedWalletGuard {
  const { address, isConnected, chainId } = useAccount();
  const { checklist } = useAccountStatus();
  const { address: privyAddress, authenticated: privyAuthenticated } = usePrivyEmbeddedWallet();

  const linkedWallet = checklist?.walletLinked ? checklist.walletAddress : null;
  const linkedWalletProvider = checklist?.walletProvider?.trim() || null;

  return useMemo(() => {
    const wagmiConnected = address?.trim().toLowerCase() ?? null;
    const privyConnected = privyAddress?.trim().toLowerCase() ?? null;
    const linked = linkedWallet?.trim().toLowerCase() ?? null;

    // Platform policy: investor accounts use the Privy embedded wallet only.
    // Treat as Privy-linked when the provider says so OR the linked address is
    // the current Privy address (covers legacy rows still labeled Coinbase).
    const providerSaysPrivy = linkedWalletProvider?.toLowerCase().includes('privy') ?? false;
    const addressIsPrivy = Boolean(linked && privyConnected && linked === privyConnected);
    const isPrivyLinked = providerSaysPrivy || addressIsPrivy;

    const connected = isPrivyLinked
      ? privyConnected ?? linked
      : wagmiConnected ?? (privyAuthenticated ? privyConnected : null);

    const isWalletLinked = Boolean(linked);
    const effectiveConnected = isPrivyLinked
      ? Boolean(linked || privyConnected)
      : Boolean(wagmiConnected || (privyAuthenticated && privyConnected));

    const isWrongNetwork =
      effectiveConnected && !isPrivyLinked && chainId != null && chainId !== BASE_CHAIN_ID;

    // Never flag mismatch for Privy platform wallets — browser extensions must not
    // override the Sanova/Privy address.
    const isWalletMismatch = isPrivyLinked
      ? false
      : Boolean(linked && connected && linked !== connected);

    return {
      linkedWallet: linked,
      linkedWalletProvider: isPrivyLinked ? 'Privy Wallet' : linkedWalletProvider,
      connectedWallet: connected,
      isConnected: effectiveConnected,
      isWrongNetwork,
      isWalletLinked,
      isWalletMismatch,
      canSignOnChain: isWalletLinked && effectiveConnected && !isWrongNetwork && !isWalletMismatch,
      isPrivyLinked
    };
  }, [
    address,
    chainId,
    isConnected,
    linkedWallet,
    linkedWalletProvider,
    privyAddress,
    privyAuthenticated
  ]);
}
