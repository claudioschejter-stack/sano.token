'use client';

import { useDepositFunds, useFiatOnramp, useFundWallet, useHeadlessFiatOnramp } from '@privy-io/react-auth';
import { Loader2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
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
  /** Face USDC that must land in the wallet after provider fees. */
  faceUsdc?: number;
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

type LiveQuotePreview = {
  provider: string;
  subProvider: string | null;
  paymentMethod: string;
  sourceAmount: number | null;
  /** Present when the provider returns how much crypto you get. */
  destinationAmount: number | null;
};

function resolveCountry(metadata: Record<string, unknown> | null | undefined): string {
  if (typeof metadata?.country === 'string' && metadata.country.trim()) {
    return metadata.country.trim().toUpperCase();
  }
  return 'US';
}

function resolveFaceUsdc(
  metadata: Record<string, unknown> | null | undefined,
  faceUsdc: number | undefined,
  amountUsd: number
): number {
  if (typeof faceUsdc === 'number' && Number.isFinite(faceUsdc) && faceUsdc > 0) {
    return faceUsdc;
  }
  if (typeof metadata?.faceUsdc === 'number' && Number.isFinite(metadata.faceUsdc) && metadata.faceUsdc > 0) {
    return metadata.faceUsdc;
  }
  return amountUsd;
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

function readDestinationAmount(quote: Record<string, unknown>): number | null {
  const raw =
    quote.destination_amount ??
    quote.destinationAmount ??
    quote.crypto_amount ??
    quote.cryptoAmount ??
    null;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string' && raw.trim()) {
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

export function PrivyOnRampFundPanel({
  metadata,
  amountUsd,
  faceUsdc: faceUsdcProp,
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
  const { getQuotes } = useHeadlessFiatOnramp();
  const { enabled, ready, authenticated, address, ensureReady } = usePrivyEmbeddedWallet();
  const { linkPrivyWallet, linking } = usePrivyWalletLink();
  const { payToTreasury } = usePrivyTreasuryPayment();
  const { depositToVaults } = usePrivyVaultDeposit();
  const [busy, setBusy] = useState(false);
  const [quoting, setQuoting] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [liveQuote, setLiveQuote] = useState<LiveQuotePreview | null>(null);
  const [step, setStep] = useState<'idle' | 'funding' | 'pending' | 'paying' | 'depositing' | 'done'>(
    'idle'
  );
  const fundWalletOnly = intent === 'fund_wallet';
  const usesVaultDeposit = !fundWalletOnly && Boolean(vaultDeposits?.length);
  const faceUsdc = useMemo(
    () => resolveFaceUsdc(metadata, faceUsdcProp, amountUsd),
    [amountUsd, faceUsdcProp, metadata]
  );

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

  const quoteUnderfunds =
    liveQuote?.destinationAmount != null && liveQuote.destinationAmount + 1e-6 < faceUsdc;

  const ensureWallet = useCallback(async () => {
    let walletAddress = address;
    if (!authenticated || !walletAddress) {
      const linked = await linkPrivyWallet();
      if (linked) walletAddress = linked;
    }
    if (!walletAddress) {
      walletAddress = await ensureReady();
      await linkPrivyWallet();
    }
    if (!walletAddress) throw new Error('PRIVY_WALLET_REQUIRED');
    return walletAddress;
  }, [address, authenticated, ensureReady, linkPrivyWallet]);

  const loadLiveQuote = useCallback(async () => {
    if (!enabled || !ready) return;
    setQuoting(true);
    setQuoteError(null);
    try {
      const walletAddress = await ensureWallet();
      const response = await getQuotes({
        environment: 'production',
        source: {
          amount: amountUsd.toFixed(2),
          asset: (fiatAsset || 'usd').toUpperCase() as 'USD'
        },
        destination: {
          address: walletAddress,
          chain: PRIVY_FIAT_ONRAMP_BASE_CHAIN,
          asset: DEFAULT_BASE_USDC_TOKEN_ADDRESS
        }
      });

      const quotes = Array.isArray(response.quotes) ? response.quotes : [];
      const preferred =
        quotes.find((q) => String(q.provider).toLowerCase() === preferredProvider) ??
        quotes.find((q) => String(q.payment_method).toUpperCase().includes('CARD')) ??
        quotes[0];

      if (!preferred) {
        setLiveQuote(null);
        setQuoteError(sc.cardOnRampQuoteUnavailable);
        return;
      }

      const raw = preferred as unknown as Record<string, unknown>;
      setLiveQuote({
        provider: String(preferred.provider),
        subProvider: preferred.sub_provider ? String(preferred.sub_provider) : null,
        paymentMethod: String(preferred.payment_method),
        sourceAmount:
          typeof preferred.source_amount === 'number' ? preferred.source_amount : amountUsd,
        destinationAmount: readDestinationAmount(raw)
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'QUOTE_FAILED';
      if (!isUserCancelled(message)) {
        setQuoteError(sc.cardOnRampQuoteUnavailable);
      }
      setLiveQuote(null);
    } finally {
      setQuoting(false);
    }
  }, [
    amountUsd,
    enabled,
    ensureWallet,
    fiatAsset,
    getQuotes,
    preferredProvider,
    ready,
    sc.cardOnRampQuoteUnavailable
  ]);

  useEffect(() => {
    void loadLiveQuote();
  }, [loadLiveQuote]);

  const runPrivyOnRamp = useCallback(async () => {
    if (!enabled || !ready) {
      onError?.('PRIVY_NOT_CONFIGURED');
      return;
    }
    if (quoteUnderfunds) {
      onError?.(sc.cardOnRampQuoteUnderfunds);
      return;
    }

    setBusy(true);
    setStep('funding');

    try {
      const walletAddress = await ensureWallet();
      const amount = amountUsd.toFixed(2);
      const sourceAssets = fiatSource.assets as Parameters<typeof fund>[0]['source']['assets'];
      const defaultAsset = fiatAsset as Parameters<typeof fund>[0]['source']['defaultAsset'];

      let fundStatus: string | null = null;

      if (forceCoinbaseCard) {
        let openedCoinbase = false;
        try {
          await fundWallet({
            address: walletAddress,
            options: {
              // fundWallet amount is USDC to receive when asset is USDC
              amount: faceUsdc.toFixed(2),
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
              amount: faceUsdc.toFixed(2),
              chain: base,
              asset: 'USDC',
              defaultFundingMethod: 'exchange',
              card: { preferredProvider: 'coinbase' }
            }
          });
        }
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
        if (isPrivyFundConfirmed(fundStatus)) {
          setStep('done');
        } else {
          setStep('pending');
        }
        await onFunded?.(undefined);
        return;
      }

      if (!isPrivyFundConfirmed(fundStatus)) {
        setStep('pending');
        await onFunded?.(undefined);
        return;
      }

      setStep(usesVaultDeposit ? 'depositing' : 'paying');
      const txHash = usesVaultDeposit
        ? await depositToVaults({ stablecoinNetwork, deposits: vaultDeposits! })
        : await payToTreasury({ amountUsd: faceUsdc, stablecoinNetwork });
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
    amountUsd,
    depositFunds,
    depositToVaults,
    enabled,
    ensureWallet,
    faceUsdc,
    fiatAsset,
    fiatSource.assets,
    forceCoinbaseCard,
    fund,
    fundWallet,
    fundWalletOnly,
    onError,
    onFunded,
    payToTreasury,
    preferredProvider,
    quoteUnderfunds,
    ready,
    sc.cardOnRampCoinbaseUnavailable,
    sc.cardOnRampIncomplete,
    sc.cardOnRampQuoteUnderfunds,
    stablecoinNetwork,
    usesVaultDeposit,
    vaultDeposits
  ]);

  if (!enabled) {
    return <p className="text-xs text-terminal-warning">{sc.cardOnRampNotConfigured}</p>;
  }

  const providerLabel = liveQuote
    ? liveQuote.subProvider || liveQuote.provider
    : preferredProvider;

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
        <>
          <div className="rounded-lg border border-terminal-border bg-terminal-bg px-3 py-3 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-terminal-muted">{sc.cardOnRampPayLabel}</span>
              <span className="font-semibold text-terminal-text">USD {amountUsd.toFixed(2)}</span>
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-2">
              <span className="text-terminal-muted">{sc.cardOnRampReceiveLabel}</span>
              <span className="font-semibold text-terminal-text">
                {liveQuote?.destinationAmount != null
                  ? `${liveQuote.destinationAmount.toFixed(4)} USDC`
                  : `${faceUsdc.toFixed(2)} USDC`}
              </span>
            </div>
            <p className="mt-2 text-[11px] text-terminal-muted">
              {quoting
                ? sc.cardOnRampQuoteLoading
                : sc.cardOnRampQuoteHint
                    .replace('{provider}', providerLabel)
                    .replace('{face}', faceUsdc.toFixed(2))}
            </p>
            {quoteUnderfunds ? (
              <p className="mt-2 text-[11px] font-medium text-terminal-warning">
                {sc.cardOnRampQuoteUnderfunds}
              </p>
            ) : null}
            {quoteError && !quoteUnderfunds ? (
              <p className="mt-2 text-[11px] text-terminal-warning">{quoteError}</p>
            ) : null}
          </div>

          <button
            type="button"
            disabled={busy || linking || !ready || quoting || quoteUnderfunds}
            onClick={() => void runPrivyOnRamp()}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-terminal-primary px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            {busy || linking || quoting ? (
              <Loader2 size={16} className="animate-spin" aria-hidden />
            ) : null}
            {step === 'depositing'
              ? sc.cardOnRampExchanging
              : step === 'paying'
                ? sc.cardOnRampSending
                : step === 'funding'
                  ? sc.cardOnRampOpening
                  : sc.cardOnRampConfirmCta}
          </button>
        </>
      )}
    </div>
  );
}
