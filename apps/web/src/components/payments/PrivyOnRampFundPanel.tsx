'use client';

import { useDepositFunds, useFiatOnramp, useFundWallet } from '@privy-io/react-auth';
import { Loader2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { base } from 'viem/chains';
import { usePrivyEmbeddedWallet } from '../../hooks/usePrivyEmbeddedWallet';
import { usePrivyWalletLink } from '../../hooks/usePrivyWalletLink';
import { usePrivyTreasuryPayment } from '../../hooks/usePrivyTreasuryPayment';
import { usePrivyVaultDeposit } from '../../hooks/usePrivyVaultDeposit';
import { useTranslation } from '../../i18n/LocaleProvider';
import {
  PRIVY_FIAT_ONRAMP_BASE_CHAIN,
  preferredPrivyCardProviderForCountry,
  resolvePrivyFiatOnRampSource
} from '../../lib/payments/privyOnRampPolicy';
import { DEFAULT_BASE_USDC_TOKEN_ADDRESS } from '../../lib/payments/stablecoinNetworks';
import type { VaultDepositLine } from '../../lib/web3/vaultDepositPayment';

export type PrivyOnRampFundPanelProps = {
  metadata: Record<string, unknown> | null | undefined;
  amountUsd: number;
  stablecoinNetwork?: string;
  /**
   * `fund_wallet` — buy USDC into the Sanova Privy wallet and stop.
   * `pay` — buy USDC then send to treasury / vault (purchase).
   */
  intent?: 'fund_wallet' | 'pay';
  /** When set, USDC is deposited into ERC-4626 vault(s) instead of treasury transfer. */
  vaultDeposits?: VaultDepositLine[];
  onFunded?: (txHash: `0x${string}` | undefined) => void | Promise<void>;
  onError?: (message: string) => void;
};

function resolveCountry(metadata: Record<string, unknown> | null | undefined): string {
  if (typeof metadata?.country === 'string' && metadata.country.trim()) {
    return metadata.country.trim().toUpperCase();
  }
  return 'US';
}

/** Privy only means money moved when the provider confirmed — not "submitted". */
function isPrivyFundConfirmed(status: string): boolean {
  return status === 'confirmed' || status === 'success';
}

function isPrivyFundSubmittedOrConfirmed(status: string): boolean {
  return status === 'submitted' || isPrivyFundConfirmed(status);
}

function isUserCancelled(message: string): boolean {
  const lower = message.toLowerCase();
  return lower.includes('closed') || lower.includes('cancel') || lower.includes('exit');
}

export function PrivyOnRampFundPanel({
  metadata,
  amountUsd,
  stablecoinNetwork = 'BASE',
  intent = 'pay',
  vaultDeposits,
  onFunded,
  onError
}: PrivyOnRampFundPanelProps) {
  const t = useTranslation();
  const sc = t.simplifiedCheckout;
  const { fundWallet } = useFundWallet();
  const { depositFunds } = useDepositFunds();
  const { fund } = useFiatOnramp();
  const { enabled, ready, authenticated, address, ensureReady } = usePrivyEmbeddedWallet();
  const { linkPrivyWallet, linking } = usePrivyWalletLink();
  const { payToTreasury } = usePrivyTreasuryPayment();
  const { depositToVaults } = usePrivyVaultDeposit();
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<'idle' | 'funding' | 'pending' | 'paying' | 'depositing' | 'done'>(
    'idle'
  );
  const autoStartedRef = useRef(false);
  const fundWalletOnly = intent === 'fund_wallet';
  const usesVaultDeposit = !fundWalletOnly && Boolean(vaultDeposits?.length);

  const country = useMemo(() => resolveCountry(metadata), [metadata]);
  const fiatSource = useMemo(() => resolvePrivyFiatOnRampSource(country), [country]);
  const preferredProvider = useMemo(
    () => preferredPrivyCardProviderForCountry(country),
    [country]
  );
  const forceCoinbaseCard = preferredProvider === 'coinbase';
  const fiatAsset = useMemo(() => {
    if (typeof metadata?.fiatAsset === 'string' && metadata.fiatAsset.trim()) {
      return metadata.fiatAsset.trim().toLowerCase();
    }
    return fiatSource.defaultAsset;
  }, [fiatSource.defaultAsset, metadata?.fiatAsset]);

  const runPrivyOnRamp = useCallback(async () => {
    if (!enabled || !ready) {
      onError?.('PRIVY_NOT_CONFIGURED');
      return;
    }

    setBusy(true);
    setStep('funding');

    try {
      let walletAddress = address;
      if (!authenticated || !walletAddress) {
        const linked = await linkPrivyWallet();
        if (linked) {
          walletAddress = linked;
        }
      }
      if (!walletAddress) {
        walletAddress = await ensureReady();
        await linkPrivyWallet();
      }
      if (!walletAddress) {
        throw new Error('PRIVY_WALLET_REQUIRED');
      }

      const amount = amountUsd.toFixed(2);
      const sourceAssets = fiatSource.assets as Parameters<typeof fund>[0]['source']['assets'];
      const defaultAsset = fiatAsset as Parameters<typeof fund>[0]['source']['defaultAsset'];

      let fundStatus: string | null = null;

      // Brazil: Coinbase card path. Never invent "submitted" — fundWallet resolves
      // when the modal closes, including cancel / abandon.
      if (forceCoinbaseCard) {
        let openedCoinbase = false;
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
          openedCoinbase = true;
        } catch (cardPathError) {
          const message = cardPathError instanceof Error ? cardPathError.message : '';
          if (isUserCancelled(message)) {
            throw cardPathError;
          }
        }
        if (!openedCoinbase) {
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
        }
        // Modal closed without a confirmed status — wait for on-chain credit, do not claim success.
        setStep('pending');
        await onFunded?.(undefined);
        return;
      }

      try {
        const depositResult = await depositFunds({
          destination: {
            wallet: walletAddress,
            chain: PRIVY_FIAT_ONRAMP_BASE_CHAIN,
            asset: DEFAULT_BASE_USDC_TOKEN_ADDRESS
          },
          fiat: {
            source: {
              assets: sourceAssets,
              defaultAsset
            },
            environment: 'production',
            defaultAmount: amount,
            preferredProvider,
            preferredPaymentMethod: 'CREDIT_DEBIT_CARD'
          }
        });
        if (depositResult.method === 'fiat') {
          fundStatus = depositResult.status;
        }
      } catch (depositError) {
        const message = depositError instanceof Error ? depositError.message : '';
        if (isUserCancelled(message)) {
          throw depositError;
        }
      }

      if (!fundStatus) {
        const fundResult = await fund({
          source: {
            assets: sourceAssets,
            defaultAsset
          },
          destination: {
            asset: DEFAULT_BASE_USDC_TOKEN_ADDRESS,
            chain: PRIVY_FIAT_ONRAMP_BASE_CHAIN,
            address: walletAddress
          },
          defaultAmount: amount,
          environment: 'production',
          preferredProvider,
          preferredPaymentMethod: 'CREDIT_DEBIT_CARD'
        });
        fundStatus = fundResult.status;
      }

      if (!fundStatus || !isPrivyFundSubmittedOrConfirmed(fundStatus)) {
        throw new Error('PRIVY_FUND_INCOMPLETE');
      }

      if (fundWalletOnly) {
        // Only "confirmed" means USDC landed. "submitted" = provider flow done, still settling.
        if (isPrivyFundConfirmed(fundStatus)) {
          setStep('done');
        } else {
          setStep('pending');
        }
        await onFunded?.(undefined);
        return;
      }

      // Purchase path: wait for confirmed funds before sending to treasury/vault.
      if (!isPrivyFundConfirmed(fundStatus)) {
        setStep('pending');
        await onFunded?.(undefined);
        return;
      }

      setStep(usesVaultDeposit ? 'depositing' : 'paying');
      const txHash = usesVaultDeposit
        ? await depositToVaults({ stablecoinNetwork, deposits: vaultDeposits! })
        : await payToTreasury({ amountUsd, stablecoinNetwork });
      setStep('done');
      await onFunded?.(txHash);
    } catch (fundError) {
      const message = fundError instanceof Error ? fundError.message : 'PRIVY_FUND_FAILED';
      if (!isUserCancelled(message)) {
        const friendly =
          message === 'COINBASE_ONRAMP_UNAVAILABLE'
            ? sc.cardOnRampCoinbaseUnavailable
            : message === 'PRIVY_FUND_INCOMPLETE' || message === 'PRIVY_FUND_FAILED'
              ? sc.cardOnRampIncomplete
              : message;
        onError?.(friendly);
      }
      setStep('idle');
    } finally {
      setBusy(false);
    }
  }, [
    address,
    amountUsd,
    authenticated,
    depositFunds,
    depositToVaults,
    enabled,
    ensureReady,
    fiatAsset,
    fiatSource.assets,
    forceCoinbaseCard,
    fund,
    fundWallet,
    fundWalletOnly,
    linkPrivyWallet,
    onError,
    onFunded,
    payToTreasury,
    preferredProvider,
    ready,
    sc.cardOnRampCoinbaseUnavailable,
    sc.cardOnRampIncomplete,
    stablecoinNetwork,
    usesVaultDeposit,
    vaultDeposits
  ]);

  // Open the card form as soon as Privy is ready — no copy wall.
  useEffect(() => {
    if (autoStartedRef.current) return;
    if (!enabled || !ready || busy || linking) return;
    if (step !== 'idle') return;
    autoStartedRef.current = true;
    void runPrivyOnRamp();
  }, [busy, enabled, linking, ready, runPrivyOnRamp, step]);

  if (!enabled) {
    return <p className="text-xs text-terminal-warning">{sc.cardOnRampNotConfigured}</p>;
  }

  return (
    <div className="space-y-3">
      {step === 'done' ? (
        <p className="text-sm font-medium text-emerald-700">{sc.cardOnRampFundDone}</p>
      ) : step === 'pending' ? (
        <div className="flex items-center justify-center gap-2 rounded-lg border border-terminal-primary/30 bg-terminal-primary/10 px-4 py-3 text-sm text-terminal-text">
          <Loader2 size={16} className="animate-spin text-terminal-primary" aria-hidden />
          <span>{sc.cardOnRampPending}</span>
        </div>
      ) : (
        <button
          type="button"
          disabled={busy || linking || !ready}
          onClick={() => {
            autoStartedRef.current = true;
            void runPrivyOnRamp();
          }}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-terminal-primary px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
        >
          {busy || linking ? <Loader2 size={16} className="animate-spin" aria-hidden /> : null}
          {step === 'depositing'
            ? sc.cardOnRampExchanging
            : step === 'paying'
              ? sc.cardOnRampSending
              : step === 'funding'
                ? sc.cardOnRampOpening
                : fundWalletOnly
                  ? sc.cardOnRampFundCta.replace('{amount}', amountUsd.toFixed(2))
                  : sc.cardOnRampPayCta.replace('{amount}', amountUsd.toFixed(2))}
        </button>
      )}
    </div>
  );
}
