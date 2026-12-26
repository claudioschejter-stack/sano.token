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
  pickCardOnRampQuote,
  privyProviderHintFromQuote,
  sizeCardFiatForFaceUsdc
} from '../../lib/payments/privyCardFiatForFace';
import {
  PRIVY_FIAT_ONRAMP_BASE_CHAIN,
  preferredPrivyCardProviderForCountry,
  resolvePrivyFiatOnRampSource
} from '../../lib/payments/privyOnRampPolicy';
import { DEFAULT_BASE_USDC_TOKEN_ADDRESS } from '../../lib/payments/stablecoinNetworks';
import type { VaultDepositLine } from '../../lib/web3/vaultDepositPayment';

export type PrivyOnRampFundPanelProps = {
  metadata: Record<string, unknown> | null | undefined;
  /** Legacy grossed fiat from checkout quote — used only as a probe seed. */
  amountUsd: number;
  /** Face USDC that must land in the wallet after provider fees. */
  faceUsdc?: number;
  stablecoinNetwork?: string;
  /**
   * `fund_wallet` — buy USDC into the Sanova Privy wallet and stop.
   * `pay` — buy USDC then send to treasury / vault (purchase).
   */
  intent?: 'fund_wallet' | 'pay';
  vaultDeposits?: VaultDepositLine[];
  onFunded?: (txHash: `0x${string}` | undefined) => void | Promise<void>;
  onError?: (message: string) => void;
  /** Notifies parent of the live fiat the buyer will pay for `faceUsdc`. */
  onFiatQuote?: (fiatUsd: number) => void;
};

type LiveQuotePreview = {
  provider: string;
  subProvider: string | null;
  paymentMethod: string;
  sourceAmount: number | null;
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
  onError,
  onFiatQuote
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
  const [fiatToPay, setFiatToPay] = useState<number>(amountUsd);
  /** Provider we sized fiat for — must match depositFunds preferredProvider. */
  const [openProvider, setOpenProvider] = useState<'stripe' | 'meld' | 'moonpay' | 'coinbase'>(
    'stripe'
  );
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
      const asset = (fiatAsset || 'usd').toUpperCase() as 'USD';

      // Probe with face as fiat to discover which provider Privy will use + haircut.
      const probe = await getQuotes({
        environment: 'production',
        source: { amount: faceUsdc.toFixed(2), asset },
        destination: {
          address: walletAddress,
          chain: PRIVY_FIAT_ONRAMP_BASE_CHAIN,
          asset: DEFAULT_BASE_USDC_TOKEN_ADDRESS
        }
      });

      const quotes = Array.isArray(probe.quotes) ? probe.quotes : [];
      const preferred = pickCardOnRampQuote(quotes, preferredProvider);

      if (!preferred) {
        // LatAm → size for Blockchain.com/Meld haircut (~11–12%), not Stripe.
        const sized = sizeCardFiatForFaceUsdc({
          faceUsdc,
          sourceAmount: null,
          destinationAmount: null,
          provider: preferredProvider === 'coinbase' ? 'coinbase' : 'meld',
          country
        });
        setLiveQuote(null);
        setOpenProvider(preferredProvider === 'coinbase' ? 'coinbase' : 'meld');
        setFiatToPay(sized.fiatUsd);
        onFiatQuote?.(sized.fiatUsd);
        setQuoteError(sc.cardOnRampQuoteUnavailable);
        return;
      }

      const raw = preferred as unknown as Record<string, unknown>;
      const providerLabel = preferred.sub_provider
        ? String(preferred.sub_provider)
        : String(preferred.provider);
      const hint = privyProviderHintFromQuote(providerLabel);
      const preview: LiveQuotePreview = {
        provider: String(preferred.provider),
        subProvider: preferred.sub_provider ? String(preferred.sub_provider) : null,
        paymentMethod: String(preferred.payment_method),
        sourceAmount:
          typeof preferred.source_amount === 'number' ? preferred.source_amount : faceUsdc,
        destinationAmount: readDestinationAmount(raw)
      };

      let sized = sizeCardFiatForFaceUsdc({
        faceUsdc,
        sourceAmount: preview.sourceAmount,
        destinationAmount: preview.destinationAmount,
        provider: providerLabel,
        country
      });

      // Confirm with a second quote at the sized fiat when we can read destination.
      try {
        const confirm = await getQuotes({
          environment: 'production',
          source: { amount: sized.fiatUsd.toFixed(2), asset },
          destination: {
            address: walletAddress,
            chain: PRIVY_FIAT_ONRAMP_BASE_CHAIN,
            asset: DEFAULT_BASE_USDC_TOKEN_ADDRESS
          }
        });
        const confirmQuotes = Array.isArray(confirm.quotes) ? confirm.quotes : [];
        const match =
          pickCardOnRampQuote(confirmQuotes, preferredProvider) ??
          confirmQuotes.find((q) => String(q.provider) === preview.provider) ??
          confirmQuotes[0];
        if (match) {
          const dest = readDestinationAmount(match as unknown as Record<string, unknown>);
          const src = typeof match.source_amount === 'number' ? match.source_amount : sized.fiatUsd;
          if (dest != null) {
            preview.destinationAmount = dest;
            preview.sourceAmount = src;
            sized = sizeCardFiatForFaceUsdc({
              faceUsdc,
              sourceAmount: src,
              destinationAmount: dest,
              provider: providerLabel,
              country
            });
          } else if (sized.estimatedUsdc + 1e-6 < faceUsdc) {
            // No dest in API — keep provider haircut sizing (already applied).
          }
        }
      } catch {
        /* keep first sizing */
      }

      setLiveQuote(preview);
      setOpenProvider(hint);
      setFiatToPay(sized.fiatUsd);
      onFiatQuote?.(sized.fiatUsd);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'QUOTE_FAILED';
      if (!isUserCancelled(message)) {
        setQuoteError(sc.cardOnRampQuoteUnavailable);
      }
      const sized = sizeCardFiatForFaceUsdc({
        faceUsdc,
        sourceAmount: null,
        destinationAmount: null,
        provider: preferredProvider === 'coinbase' ? 'coinbase' : 'meld',
        country
      });
      setLiveQuote(null);
      setOpenProvider(preferredProvider === 'coinbase' ? 'coinbase' : 'meld');
      setFiatToPay(sized.fiatUsd);
      onFiatQuote?.(sized.fiatUsd);
    } finally {
      setQuoting(false);
    }
  }, [
    country,
    enabled,
    ensureWallet,
    faceUsdc,
    fiatAsset,
    getQuotes,
    onFiatQuote,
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

    setBusy(true);
    setStep('funding');

    try {
      const walletAddress = await ensureWallet();
      const fiatAmount = fiatToPay.toFixed(2);
      const usdcAmount = faceUsdc.toFixed(2);
      const sourceAssets = fiatSource.assets as Parameters<typeof fund>[0]['source']['assets'];
      const defaultAsset = fiatAsset as Parameters<typeof fund>[0]['source']['defaultAsset'];

      let fundStatus: string | null = null;

      // Brazil only: Coinbase card via fundWallet. Everywhere else (incl. AR):
      // Stripe first, then Meld (Blockchain.com). Never open fundWallet first —
      // that routes LatAm users back to Coinbase Onramp account setup.
      if (forceCoinbaseCard) {
        try {
          await fundWallet({
            address: walletAddress,
            options: {
              amount: usdcAmount,
              chain: base,
              asset: 'USDC',
              defaultFundingMethod: 'card',
              card: { preferredProvider: 'coinbase' }
            }
          });
          setStep('pending');
          await onFunded?.(undefined);
          return;
        } catch (fundWalletError) {
          const message = fundWalletError instanceof Error ? fundWalletError.message : '';
          if (isUserCancelled(message)) {
            throw fundWalletError;
          }
        }
      }

      // Open with the same provider we sized fiat for (e.g. meld/Blockchain.com),
      // so the predicted card charge matches what the modal shows.
      const providerOrder = forceCoinbaseCard
        ? (['coinbase', 'stripe'] as const)
        : openProvider === 'meld'
          ? (['meld', 'stripe'] as const)
          : openProvider === 'moonpay'
            ? (['moonpay', 'stripe', 'meld'] as const)
            : (['stripe', 'meld'] as const);

      for (const provider of providerOrder) {
        if (fundStatus) break;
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
              defaultAmount: fiatAmount,
              preferredProvider: provider,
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
          defaultAmount: fiatAmount,
          environment: 'production',
          preferredProvider: openProvider,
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
    depositFunds,
    depositToVaults,
    enabled,
    ensureWallet,
    faceUsdc,
    fiatAsset,
    fiatSource.assets,
    fiatToPay,
    forceCoinbaseCard,
    fund,
    fundWallet,
    fundWalletOnly,
    onError,
    onFunded,
    openProvider,
    payToTreasury,
    ready,
    sc.cardOnRampCoinbaseUnavailable,
    sc.cardOnRampIncomplete,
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
              <span className="text-terminal-muted">{sc.cardOnRampReceiveLabel}</span>
              <span className="font-semibold text-terminal-text">{faceUsdc.toFixed(2)} USDC</span>
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-2">
              <span className="text-terminal-muted">{sc.cardOnRampPayLabel}</span>
              <span className="font-semibold text-terminal-text">
                {quoting ? '…' : `USD ${fiatToPay.toFixed(2)}`}
              </span>
            </div>
            <p className="mt-2 text-[11px] text-terminal-muted">
              {quoting
                ? sc.cardOnRampQuoteLoading
                : sc.cardOnRampExactHint
                    .replace('{provider}', providerLabel)
                    .replace('{face}', faceUsdc.toFixed(2))
                    .replace('{fiat}', fiatToPay.toFixed(2))}
            </p>
            {quoteError ? (
              <p className="mt-2 text-[11px] text-terminal-warning">{quoteError}</p>
            ) : null}
          </div>

          <button
            type="button"
            disabled={busy || linking || !ready || quoting || fiatToPay <= 0}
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
