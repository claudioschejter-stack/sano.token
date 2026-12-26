'use client';

import { useDepositFunds, useFiatOnramp, useFundWallet } from '@privy-io/react-auth';
import { useCallback } from 'react';
import { base } from 'viem/chains';
import { usePrivyEmbeddedWallet } from './usePrivyEmbeddedWallet';
import { usePrivyWalletLink } from './usePrivyWalletLink';
import {
  PRIVY_FIAT_ONRAMP_BASE_CHAIN,
  preferredPrivyCardProviderForCountry,
  resolvePrivyFiatOnRampSource,
  type PrivyCardOnRampProvider
} from '../lib/payments/privyOnRampPolicy';
import { DEFAULT_BASE_USDC_TOKEN_ADDRESS } from '../lib/payments/stablecoinNetworks';

export type GlobalOnRampProvider = PrivyCardOnRampProvider;

export type StartGlobalRetailOnRampInput = {
  amountUsd: number;
  countryCode: string;
  /** Embedded wallet receives USDC on Base; treasury swap + mint happens server-side. */
  destinationAddress?: `0x${string}` | null;
  preferredProvider?: GlobalOnRampProvider;
};

function isFundSubmittedOrConfirmed(status: string): boolean {
  return status === 'submitted' || status === 'confirmed' || status === 'success';
}

function isUserCancelled(message: string): boolean {
  const lower = message.toLowerCase();
  return lower.includes('closed') || lower.includes('cancel') || lower.includes('exit');
}

export function useGlobalRetailOnRamp() {
  const { fundWallet } = useFundWallet();
  const { depositFunds } = useDepositFunds();
  const { fund: fiatOnRamp } = useFiatOnramp();
  const { enabled, ready, authenticated, address, ensureReady } = usePrivyEmbeddedWallet();
  const { linkPrivyWallet } = usePrivyWalletLink();

  const startOnRamp = useCallback(
    async (input: StartGlobalRetailOnRampInput) => {
      if (!enabled || !ready) {
        throw new Error('PRIVY_NOT_CONFIGURED');
      }

      let walletAddress = input.destinationAddress ?? address;
      if (!authenticated || !walletAddress) {
        const linked = await linkPrivyWallet();
        walletAddress = linked ?? walletAddress;
      }
      if (!walletAddress) {
        walletAddress = await ensureReady();
        await linkPrivyWallet();
      }
      if (!walletAddress) {
        throw new Error('PRIVY_WALLET_REQUIRED');
      }

      const preferredProvider =
        input.preferredProvider ?? preferredPrivyCardProviderForCountry(input.countryCode);
      const forceCoinbaseCard = preferredProvider === 'coinbase';
      const fiatSource = resolvePrivyFiatOnRampSource(input.countryCode);
      const amount = input.amountUsd.toFixed(2);

      // LatAm: try Coinbase card UI first; exchange funding forces Coinbase
      // account setup before any card form appears.
      if (forceCoinbaseCard) {
        try {
          await fundWallet({
            address: walletAddress,
            options: {
              amount,
              chain: base,
              asset: 'USDC',
              defaultFundingMethod: 'card',
              card: { preferredProvider: 'coinbase' }
            }
          });
          return { provider: 'useFundWallet', status: 'submitted' as const };
        } catch (cardPathError) {
          const message = cardPathError instanceof Error ? cardPathError.message : '';
          if (
            message.toLowerCase().includes('cancel') ||
            message.toLowerCase().includes('closed') ||
            message.toLowerCase().includes('exit')
          ) {
            throw cardPathError;
          }
        }
        await fundWallet({
          address: walletAddress,
          options: {
            amount,
            chain: base,
            asset: 'USDC',
            defaultFundingMethod: 'exchange',
            card: { preferredProvider: 'coinbase' }
          }
        });
        return { provider: 'useFundWallet', status: 'submitted' as const };
      }

      // Stripe → Meld (Blockchain.com). Do not open Coinbase for non-BR.
      const providerOrder = ['stripe', 'meld'] as const;
      for (const provider of providerOrder) {
        try {
          const depositResult = await depositFunds({
            destination: {
              wallet: walletAddress,
              chain: PRIVY_FIAT_ONRAMP_BASE_CHAIN,
              asset: DEFAULT_BASE_USDC_TOKEN_ADDRESS
            },
            fiat: {
              source: {
                assets: fiatSource.assets as Parameters<typeof fiatOnRamp>[0]['source']['assets'],
                defaultAsset: fiatSource.defaultAsset as Parameters<
                  typeof fiatOnRamp
                >[0]['source']['defaultAsset']
              },
              environment: 'production',
              defaultAmount: amount,
              preferredProvider: provider,
              preferredPaymentMethod: 'CREDIT_DEBIT_CARD'
            }
          });
          if (depositResult.method === 'fiat' && isFundSubmittedOrConfirmed(depositResult.status)) {
            return { provider: 'useDepositFunds', status: depositResult.status };
          }
        } catch (depositError) {
          const message = depositError instanceof Error ? depositError.message : '';
          if (isUserCancelled(message)) {
            throw depositError;
          }
        }
      }

      const fundResult = await fiatOnRamp({
        source: {
          assets: fiatSource.assets as Parameters<typeof fiatOnRamp>[0]['source']['assets'],
          defaultAsset: fiatSource.defaultAsset as Parameters<
            typeof fiatOnRamp
          >[0]['source']['defaultAsset']
        },
        destination: {
          asset: DEFAULT_BASE_USDC_TOKEN_ADDRESS,
          chain: PRIVY_FIAT_ONRAMP_BASE_CHAIN,
          address: walletAddress
        },
        defaultAmount: amount,
        environment: 'production',
        preferredProvider: 'stripe',
        preferredPaymentMethod: 'CREDIT_DEBIT_CARD'
      });

      if (!isFundSubmittedOrConfirmed(fundResult.status)) {
        throw new Error('PRIVY_FUND_INCOMPLETE');
      }

      return { provider: 'useFiatOnramp', status: fundResult.status };
    },
    [
      address,
      authenticated,
      depositFunds,
      ensureReady,
      fiatOnRamp,
      fundWallet,
      linkPrivyWallet,
      enabled,
      ready
    ]
  );

  return { startOnRamp, privyReady: enabled && ready };
}
