'use client';

import Link from 'next/link';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Copy,
  Loader2,
  ShoppingBag,
  Wallet
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSession } from 'next-auth/react';
import { formatMessage } from '../../i18n';
import { createIntlFormatters } from '../../i18n/formatters';
import { useLocale, useTranslation } from '../../i18n/LocaleProvider';
import { useAccountStatus } from '../../hooks/useAccountStatus';
import { useCheckoutPaymentCountry } from '../../hooks/useCheckoutPaymentCountry';
import {
  SimplifiedCheckout,
  type EnsureCheckoutReference,
  type EnsureCheckoutReferenceOptions
} from '../payments/simplified';

type WalletSummary = {
  account: { balance: string; reserved: string; available: string; currency: string; status: string };
  ledger: Array<{ id: string; type: string; amount: string; balanceAfter: string; createdAt: string }>;
  deposits: Array<{
    id: string;
    status: string;
    amountUsd: string;
    method: string;
    stablecoinNetwork: string | null;
    payToAddress: string | null;
    txHash: string | null;
    createdAt?: string;
  }>;
  withdrawals: Array<{
    id: string;
    status: string;
    amountUsd: string;
    method: string;
    stablecoinNetwork: string | null;
    destinationAddress: string | null;
    providerCheckoutUrl: string | null;
    txHash: string | null;
    createdAt?: string;
  }>;
};

type WalletTab = 'deposit' | 'withdraw';

type LinkedCryptoWalletDto = {
  id: string;
  address: string;
  network: string;
  provider: string;
  label: string | null;
  isDefault: boolean;
};

type LinkedFiatIdentityDto = {
  id: string;
  provider: string;
  identifier: string;
  label: string | null;
};

type FiatPayoutRail = 'BANK_OR_WALLET' | 'OTHER';

type FiatWithdrawForm = {
  rail: FiatPayoutRail;
  accountHolderName: string;
  taxId: string;
  cbuOrCvu: string;
  alias: string;
  providerName: string;
  notes: string;
  bridgeExternalAccountId: string;
  bridgeCurrency: string;
};

const EMPTY_FIAT_FORM: FiatWithdrawForm = {
  rail: 'BANK_OR_WALLET',
  accountHolderName: '',
  taxId: '',
  cbuOrCvu: '',
  alias: '',
  providerName: '',
  notes: '',
  bridgeExternalAccountId: '',
  bridgeCurrency: ''
};

const QUICK_AMOUNTS = [50, 100, 250, 500] as const;

function currencyFromBridgeLabel(label: string | null): string {
  const match = label?.match(/\b(USD|EUR|MXN)\b/i);
  return match?.[1]?.toLowerCase() ?? '';
}

type PlatformWalletViewProps = {
  hideHeader?: boolean;
  embedded?: boolean;
  showMarketplaceCta?: boolean;
};

export function PlatformWalletView({
  hideHeader = false,
  embedded = false,
  showMarketplaceCta = false
}: PlatformWalletViewProps) {
  const t = useTranslation();
  const w = t.platformWallet;
  const tw = t.wallet;
  const sc = t.simplifiedCheckout;
  const cart = t.cartCheckout;
  const { intlLocale } = useLocale();
  const { formatUsd } = useMemo(() => createIntlFormatters(intlLocale), [intlLocale]);
  const { checklist } = useAccountStatus();
  const { data: session } = useSession();
  const country = useCheckoutPaymentCountry('ARS');
  const investorName =
    session?.user?.name?.trim() || session?.user?.email?.split('@')[0] || 'Inversor';

  const [wallet, setWallet] = useState<WalletSummary | null>(null);
  const [onChainUsdc, setOnChainUsdc] = useState<number | null>(null);
  const [receiveAddress, setReceiveAddress] = useState<string | null>(null);
  const [isLoadingWallet, setIsLoadingWallet] = useState(true);
  const [activeTab, setActiveTab] = useState<WalletTab>('deposit');
  const [status, setStatus] = useState<'idle' | 'withdrawing'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [depositAmount, setDepositAmount] = useState('100');
  const [copied, setCopied] = useState(false);
  const [refCache, setRefCache] = useState<
    Record<string, { referenceId: string; payToAddress: string | null; providerCheckoutUrl?: string | null }>
  >({});

  const [withdrawMode, setWithdrawMode] = useState<'crypto' | 'fiat'>('crypto');
  const [linkedWallets, setLinkedWallets] = useState<LinkedCryptoWalletDto[]>([]);
  const [fiatIdentities, setFiatIdentities] = useState<LinkedFiatIdentityDto[]>([]);
  const [loadingLinked, setLoadingLinked] = useState(false);
  const [selectedWalletAddress, setSelectedWalletAddress] = useState<string | null>(null);
  const [fiatForm, setFiatForm] = useState<FiatWithdrawForm>(EMPTY_FIAT_FORM);

  const amountUsd = useMemo(() => {
    const n = Number(depositAmount.replace(',', '.'));
    return Number.isFinite(n) && n > 0 ? n : 0;
  }, [depositAmount]);

  const available = Number(wallet?.account.available ?? 0);
  const reserved = Number(wallet?.account.reserved ?? 0);
  const ledgerTotal = Number(wallet?.account.balance ?? 0);

  const loadWallet = useCallback(async () => {
    setIsLoadingWallet(true);
    setError(null);
    try {
      const response = await fetch('/api/wallet', { cache: 'no-store' });
      const data = (await response.json()) as { wallet?: WalletSummary; error?: string };
      if (!response.ok) {
        setWallet(null);
        setError(data.error ?? w.loadError);
        return;
      }
      setWallet(data.wallet ?? null);
    } catch {
      setWallet(null);
      setError(w.loadError);
    } finally {
      setIsLoadingWallet(false);
    }
  }, [w.loadError]);

  const loadOnChain = useCallback(async () => {
    try {
      await fetch('/api/investor/wallet/provision', {
        method: 'POST',
        credentials: 'same-origin'
      }).catch(() => undefined);

      const res = await fetch('/api/wallet/privy-inbound/watch', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as { address?: string | null; balanceUsdc?: number };
      if (typeof data.address === 'string' && data.address.trim()) {
        setReceiveAddress(data.address.trim());
      }
      if (typeof data.balanceUsdc === 'number') {
        setOnChainUsdc(data.balanceUsdc);
      }
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void loadWallet();
    void loadOnChain();
  }, [loadWallet, loadOnChain]);

  useEffect(() => {
    if (activeTab !== 'deposit') return;
    const id = window.setInterval(() => {
      void loadOnChain();
    }, 8000);
    return () => window.clearInterval(id);
  }, [activeTab, loadOnChain]);

  const ensureReference = useCallback<EnsureCheckoutReference>(
    async (method, rail, options?: EnsureCheckoutReferenceOptions) => {
      if (!Number.isFinite(amountUsd) || amountUsd <= 0) {
        return null;
      }
      const paymentOptionId = options?.paymentOptionId?.trim() || undefined;
      const cacheKey = `${method}:${rail ?? ''}:${paymentOptionId ?? 'default'}:${amountUsd.toFixed(2)}`;
      const cached = options?.forceRefresh ? null : refCache[cacheKey];
      if (cached) {
        return cached;
      }

      const response = await fetch('/api/wallet/deposit-intents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amountUsd,
          method,
          auto: false,
          stablecoinNetwork: method === 'USDC_ONCHAIN' || method === 'RIPIO' ? 'BASE' : undefined,
          walletAddress: checklist?.walletAddress ?? undefined,
          paymentOptionRail: rail,
          paymentOptionId
        })
      });
      const data = (await response.json()) as {
        error?: string;
        deposit?: {
          id: string;
          payToAddress?: string | null;
          providerCheckoutUrl?: string | null;
          checkoutUrl?: string | null;
        };
      };
      if (!response.ok || !data.deposit) {
        setError(data.error ?? w.errorDepositCreate);
        return null;
      }
      const resolved = {
        referenceId: data.deposit.id,
        payToAddress: data.deposit.payToAddress ?? null,
        providerCheckoutUrl: data.deposit.providerCheckoutUrl ?? data.deposit.checkoutUrl ?? null
      };
      setRefCache((prev) => ({ ...prev, [cacheKey]: resolved }));
      return resolved;
    },
    [amountUsd, checklist?.walletAddress, refCache, w.errorDepositCreate]
  );

  useEffect(() => {
    setRefCache({});
  }, [amountUsd]);

  const submitWithdrawal = async (body: Record<string, unknown>) => {
    setStatus('withdrawing');
    setError(null);
    setSuccess(null);

    const response = await fetch('/api/wallet/withdraw-intents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });

    const data = (await response.json()) as {
      error?: string;
      withdrawal?: { id: string; status: string; providerCheckoutUrl: string | null };
    };

    if (!response.ok || !data.withdrawal) {
      setError(data.error ?? w.errorWithdrawal);
      setStatus('idle');
      return;
    }

    if (data.withdrawal.providerCheckoutUrl) {
      window.location.href = data.withdrawal.providerCheckoutUrl;
      return;
    }

    setStatus('idle');
    setFiatForm(EMPTY_FIAT_FORM);
    setSuccess(
      formatMessage(w.withdrawalCreated, {
        id: data.withdrawal.id.slice(0, 8),
        status: data.withdrawal.status
      })
    );
    await loadWallet();
  };

  const submitCryptoWithdrawal = async () => {
    if (!wallet) return;
    const destinationAddress = selectedWalletAddress ?? checklist?.walletAddress?.trim();
    if (!destinationAddress) {
      setError(tw.walletNotLinked);
      return;
    }
    if (available <= 0) {
      setError(w.errorNoBalance);
      return;
    }
    await submitWithdrawal({
      amountUsd: available,
      method: 'STABLECOIN',
      destinationAddress,
      stablecoinNetwork: 'BASE'
    });
  };

  const submitFiatWithdrawal = async () => {
    if (!wallet) return;
    if (available <= 0) {
      setError(w.errorNoBalance);
      return;
    }
    const hasBridge = Boolean(fiatForm.bridgeExternalAccountId.trim());
    if (!fiatForm.accountHolderName.trim() || (!hasBridge && !fiatForm.taxId.trim())) {
      setError(w.fiatFormIncomplete);
      return;
    }
    if (
      fiatForm.rail === 'BANK_OR_WALLET' &&
      !hasBridge &&
      !fiatForm.cbuOrCvu.trim() &&
      !fiatForm.alias.trim()
    ) {
      setError(w.fiatFormIncomplete);
      return;
    }
    if (fiatForm.rail === 'OTHER' && !fiatForm.notes.trim()) {
      setError(w.fiatFormIncomplete);
      return;
    }
    await submitWithdrawal({
      amountUsd: available,
      method: 'FIAT',
      payoutDetails: fiatForm
    });
  };

  const loadLinkedWallets = async () => {
    setLoadingLinked(true);
    try {
      const response = await fetch('/api/wallet/linked-wallets', { cache: 'no-store' });
      if (!response.ok) return;
      const data = (await response.json()) as {
        cryptoWallets?: LinkedCryptoWalletDto[];
        fiatIdentities?: LinkedFiatIdentityDto[];
      };
      const wallets = data.cryptoWallets ?? [];
      setLinkedWallets(wallets);
      setFiatIdentities(data.fiatIdentities ?? []);
      setSelectedWalletAddress(
        wallets.find((row) => row.isDefault)?.address ??
          wallets[0]?.address ??
          checklist?.walletAddress ??
          null
      );
    } finally {
      setLoadingLinked(false);
    }
  };

  useEffect(() => {
    if (activeTab !== 'withdraw') return;
    void loadLinkedWallets();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  function applyFiatIdentityChip(identity: LinkedFiatIdentityDto) {
    if (identity.provider === 'bridge') {
      setFiatForm((prev) => ({
        ...prev,
        rail: 'BANK_OR_WALLET',
        providerName: 'bridge',
        bridgeExternalAccountId: identity.identifier,
        bridgeCurrency: currencyFromBridgeLabel(identity.label),
        notes:
          prev.notes ||
          formatMessage(w.fiatChipNoteTemplate, { identifier: identity.label ?? identity.identifier })
      }));
      return;
    }
    setFiatForm((prev) => ({
      ...prev,
      bridgeExternalAccountId: '',
      bridgeCurrency: '',
      providerName: identity.provider === 'mercado_pago' ? 'Mercado Pago' : identity.provider,
      notes:
        prev.notes ||
        formatMessage(w.fiatChipNoteTemplate, { identifier: identity.label ?? identity.identifier })
    }));
  }

  const handleCopyAddress = () => {
    if (!receiveAddress) return;
    void navigator.clipboard.writeText(receiveAddress);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  if (isLoadingWallet && !wallet) {
    return (
      <div className="animate-pulse space-y-4">
        <div className="h-36 rounded-2xl border border-terminal-border bg-terminal-card" />
        <div className="h-12 rounded-xl border border-terminal-border bg-terminal-card" />
        <div className="h-64 rounded-2xl border border-terminal-border bg-terminal-card" />
      </div>
    );
  }

  return (
    <div
      className={`mx-auto space-y-5 text-terminal-text ${embedded ? '' : 'bg-terminal-bg'} ${
        hideHeader || embedded ? 'max-w-none' : 'max-w-3xl'
      }`}
    >
      {!hideHeader ? (
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-terminal-text">{w.title}</h1>
          <p className="mt-1 text-sm text-terminal-muted">{w.subtitleCompact}</p>
        </div>
      ) : (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-lg font-bold text-terminal-text sm:text-xl">{w.title}</h2>
            <p className="mt-1 text-sm text-terminal-muted">{w.subtitleCompact}</p>
          </div>
          {showMarketplaceCta ? (
            <Link
              href="/marketplace"
              className="inline-flex w-fit items-center gap-2 rounded-xl border border-terminal-primary/30 bg-terminal-primary/10 px-4 py-2 text-sm font-semibold text-terminal-primary transition hover:bg-terminal-primary/20"
            >
              <ShoppingBag size={16} />
              {w.buyTokens}
            </Link>
          ) : null}
        </div>
      )}

      {/* Saldo contable */}
      <section className="overflow-hidden rounded-2xl border border-terminal-border bg-gradient-to-br from-terminal-card via-terminal-card to-terminal-primary/10 p-5 sm:p-6">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-terminal-muted">
          {w.kpiAvailable}
        </p>
        <p className="mt-2 font-mono text-4xl font-bold tracking-tight text-terminal-primary sm:text-5xl">
          {formatUsd(available)}
        </p>
        <p className="mt-2 text-sm text-terminal-muted">{w.kpiAvailableHint}</p>

        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-terminal-border/70 bg-terminal-bg/60 px-3 py-3">
            <p className="text-[11px] font-medium uppercase tracking-wide text-terminal-muted">
              {w.kpiTotal}
            </p>
            <p className="mt-1 font-mono text-base font-semibold text-terminal-text">
              {formatUsd(ledgerTotal)}
            </p>
          </div>
          <div className="rounded-xl border border-terminal-border/70 bg-terminal-bg/60 px-3 py-3">
            <p className="text-[11px] font-medium uppercase tracking-wide text-terminal-muted">
              {w.kpiReserved}
            </p>
            <p className="mt-1 font-mono text-base font-semibold text-terminal-text">
              {formatUsd(reserved)}
            </p>
          </div>
          <div className="rounded-xl border border-terminal-border/70 bg-terminal-bg/60 px-3 py-3">
            <p className="text-[11px] font-medium uppercase tracking-wide text-terminal-muted">
              {w.receiveUsdcBalanceLabel}
            </p>
            <p className="mt-1 font-mono text-base font-semibold text-terminal-text">
              {onChainUsdc == null ? '—' : formatUsd(onChainUsdc)}
            </p>
          </div>
        </div>
      </section>

      {/* Tabs */}
      <div className="grid grid-cols-2 gap-2 rounded-2xl border border-terminal-border bg-terminal-card p-1.5">
        <button
          type="button"
          onClick={() => {
            setError(null);
            setSuccess(null);
            setActiveTab('deposit');
          }}
          className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
            activeTab === 'deposit'
              ? 'bg-terminal-primary text-white shadow-sm'
              : 'text-terminal-muted hover:bg-terminal-bg hover:text-terminal-text'
          }`}
        >
          <ArrowDownToLine size={16} />
          {w.tabDeposit}
        </button>
        <button
          type="button"
          onClick={() => {
            setError(null);
            setSuccess(null);
            setActiveTab('withdraw');
          }}
          className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
            activeTab === 'withdraw'
              ? 'bg-terminal-primary text-white shadow-sm'
              : 'text-terminal-muted hover:bg-terminal-bg hover:text-terminal-text'
          }`}
        >
          {status === 'withdrawing' ? <Loader2 size={16} className="animate-spin" /> : <ArrowUpFromLine size={16} />}
          {w.tabWithdraw}
        </button>
      </div>

      {error ? (
        <p className="rounded-xl border border-terminal-warning/40 bg-terminal-warning/10 px-4 py-3 text-sm text-terminal-warning">
          {error}
        </p>
      ) : null}
      {success ? (
        <p className="rounded-xl border border-terminal-success/30 bg-terminal-success/10 px-4 py-3 text-sm text-terminal-success">
          {success}
        </p>
      ) : null}

      {activeTab === 'deposit' ? (
        <section className="space-y-5 rounded-2xl border border-terminal-border bg-terminal-card p-4 sm:p-6">
          <div>
            <h3 className="text-base font-semibold text-terminal-text">{w.depositTitle}</h3>
            <p className="mt-1 text-sm text-terminal-muted">{sc.fundWalletBanner}</p>
          </div>

          <div>
            <label className="text-xs font-semibold uppercase tracking-wide text-terminal-muted">
              {cart.creditAmountUsdc}
            </label>
            <div className="mt-2 flex items-center gap-2">
              <input
                type="text"
                inputMode="decimal"
                value={depositAmount}
                onChange={(e) => setDepositAmount(e.target.value.replace(/[^\d.,]/g, ''))}
                className="w-full rounded-xl border border-terminal-border bg-terminal-bg px-4 py-3 font-mono text-lg font-semibold text-terminal-text outline-none ring-terminal-primary/40 focus:ring-2"
                placeholder="100"
                aria-label={cart.creditAmountUsdc}
              />
              <span className="shrink-0 text-sm font-semibold text-terminal-muted">USDC</span>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {QUICK_AMOUNTS.map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setDepositAmount(String(value))}
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                    amountUsd === value
                      ? 'bg-terminal-primary text-white'
                      : 'border border-terminal-border text-terminal-muted hover:border-terminal-primary hover:text-terminal-primary'
                  }`}
                >
                  {value}
                </button>
              ))}
            </div>
          </div>

          {amountUsd > 0 ? (
            <SimplifiedCheckout
              amountUsd={amountUsd}
              referenceId=""
              investorName={investorName}
              country={country}
              mode="deposit"
              ensureReference={ensureReference}
              onFunded={() => {
                void loadWallet();
                void loadOnChain();
                setSuccess(w.depositFundedSuccess);
              }}
              onError={(message) => setError(message)}
            />
          ) : (
            <p className="rounded-xl border border-dashed border-terminal-border px-4 py-6 text-center text-sm text-terminal-muted">
              {w.depositAmountHint}
            </p>
          )}

          <div className="border-t border-terminal-border pt-5">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-terminal-bg text-terminal-primary">
                <Wallet size={18} />
              </div>
              <div className="min-w-0 flex-1">
                <h4 className="text-sm font-semibold text-terminal-text">{w.receiveUsdcTitle}</h4>
                <p className="mt-1 text-xs text-terminal-muted">{w.receiveUsdcNetwork}</p>
                {receiveAddress ? (
                  <div className="mt-3 flex items-center gap-2">
                    <code className="min-w-0 flex-1 truncate rounded-lg border border-terminal-border bg-terminal-bg px-3 py-2 font-mono text-xs text-terminal-text">
                      {receiveAddress}
                    </code>
                    <button
                      type="button"
                      onClick={handleCopyAddress}
                      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-terminal-border text-terminal-muted transition hover:border-terminal-primary hover:text-terminal-primary"
                      aria-label={w.receiveUsdcCopy}
                    >
                      <Copy size={16} />
                    </button>
                  </div>
                ) : (
                  <p className="mt-3 text-xs text-terminal-muted">{w.receiveUsdcNoWallet}</p>
                )}
                {copied ? (
                  <p className="mt-2 text-xs font-medium text-terminal-success">{w.receiveUsdcCopied}</p>
                ) : null}
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {activeTab === 'withdraw' ? (
        <section className="space-y-5 rounded-2xl border border-terminal-border bg-terminal-card p-4 sm:p-6">
          <div>
            <h3 className="text-base font-semibold text-terminal-text">{w.withdrawTitle}</h3>
            <p className="mt-1 text-sm text-terminal-muted">{w.withdrawAutoSubtitle}</p>
            <p className="mt-3 font-mono text-sm text-terminal-muted">
              {w.kpiAvailable}:{' '}
              <span className="font-semibold text-terminal-text">{formatUsd(available)}</span>
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setWithdrawMode('crypto')}
              className={`rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
                withdrawMode === 'crypto'
                  ? 'bg-terminal-primary text-white'
                  : 'border border-terminal-border text-terminal-muted hover:text-terminal-text'
              }`}
            >
              {w.withdrawModeCrypto}
            </button>
            <button
              type="button"
              onClick={() => setWithdrawMode('fiat')}
              className={`rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
                withdrawMode === 'fiat'
                  ? 'bg-terminal-primary text-white'
                  : 'border border-terminal-border text-terminal-muted hover:text-terminal-text'
              }`}
            >
              {w.withdrawModeFiat}
            </button>
          </div>

          {withdrawMode === 'crypto' ? (
            <div className="space-y-3">
              {loadingLinked ? (
                <div className="h-16 animate-pulse rounded-xl bg-terminal-bg" />
              ) : linkedWallets.length > 0 ? (
                <div className="space-y-2">
                  {linkedWallets.map((row) => (
                    <label
                      key={row.id}
                      className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-sm transition ${
                        selectedWalletAddress === row.address
                          ? 'border-terminal-primary bg-terminal-primary/10'
                          : 'border-terminal-border hover:bg-terminal-bg'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <input
                          type="radio"
                          name="withdraw-wallet"
                          checked={selectedWalletAddress === row.address}
                          onChange={() => setSelectedWalletAddress(row.address)}
                        />
                        <span className="font-mono text-xs text-terminal-text">
                          {row.address.slice(0, 6)}…{row.address.slice(-4)}
                        </span>
                      </span>
                      <span className="text-xs text-terminal-muted">{row.provider}</span>
                    </label>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-terminal-warning">{tw.walletNotLinked}</p>
              )}

              <button
                type="button"
                disabled={status === 'withdrawing' || !selectedWalletAddress || available <= 0}
                onClick={() => void submitCryptoWithdrawal()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-terminal-primary px-4 py-3 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:opacity-60"
              >
                {status === 'withdrawing' ? <Loader2 size={16} className="animate-spin" /> : null}
                {w.withdrawSubmitCrypto}
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {fiatIdentities.length > 0 ? (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-terminal-muted">
                    {w.fiatChipsLabel}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {fiatIdentities.map((identity) => {
                      const selected =
                        identity.provider === 'bridge' &&
                        fiatForm.bridgeExternalAccountId === identity.identifier;
                      return (
                        <button
                          key={identity.id}
                          type="button"
                          onClick={() => applyFiatIdentityChip(identity)}
                          className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                            selected
                              ? 'border-terminal-primary bg-terminal-primary/10 text-terminal-primary'
                              : 'border-terminal-border text-terminal-text hover:border-terminal-primary hover:text-terminal-primary'
                          }`}
                        >
                          {identity.label ?? identity.identifier}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setFiatForm((prev) => ({ ...prev, rail: 'BANK_OR_WALLET' }))}
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                    fiatForm.rail === 'BANK_OR_WALLET'
                      ? 'bg-terminal-primary text-white'
                      : 'border border-terminal-border text-terminal-muted'
                  }`}
                >
                  {w.fiatRailBank}
                </button>
                <button
                  type="button"
                  onClick={() => setFiatForm((prev) => ({ ...prev, rail: 'OTHER' }))}
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                    fiatForm.rail === 'OTHER'
                      ? 'bg-terminal-primary text-white'
                      : 'border border-terminal-border text-terminal-muted'
                  }`}
                >
                  {w.fiatRailOther}
                </button>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-xs text-terminal-muted">
                  {w.fiatAccountHolder}
                  <input
                    type="text"
                    value={fiatForm.accountHolderName}
                    onChange={(e) =>
                      setFiatForm((prev) => ({ ...prev, accountHolderName: e.target.value }))
                    }
                    className="mt-1 w-full rounded-xl border border-terminal-border bg-terminal-bg px-3 py-2 text-sm text-terminal-text"
                  />
                </label>
                <label className="text-xs text-terminal-muted">
                  {w.fiatTaxId}
                  <input
                    type="text"
                    value={fiatForm.taxId}
                    onChange={(e) => setFiatForm((prev) => ({ ...prev, taxId: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-terminal-border bg-terminal-bg px-3 py-2 text-sm text-terminal-text"
                  />
                </label>

                {fiatForm.rail === 'BANK_OR_WALLET' ? (
                  <>
                    <label className="text-xs text-terminal-muted">
                      {w.fiatCbuCvu}
                      <input
                        type="text"
                        value={fiatForm.cbuOrCvu}
                        onChange={(e) =>
                          setFiatForm((prev) => ({ ...prev, cbuOrCvu: e.target.value }))
                        }
                        className="mt-1 w-full rounded-xl border border-terminal-border bg-terminal-bg px-3 py-2 text-sm text-terminal-text"
                      />
                    </label>
                    <label className="text-xs text-terminal-muted">
                      {w.fiatAlias}
                      <input
                        type="text"
                        value={fiatForm.alias}
                        onChange={(e) => setFiatForm((prev) => ({ ...prev, alias: e.target.value }))}
                        className="mt-1 w-full rounded-xl border border-terminal-border bg-terminal-bg px-3 py-2 text-sm text-terminal-text"
                      />
                    </label>
                  </>
                ) : (
                  <label className="text-xs text-terminal-muted sm:col-span-2">
                    {w.fiatNotes}
                    <textarea
                      value={fiatForm.notes}
                      onChange={(e) => setFiatForm((prev) => ({ ...prev, notes: e.target.value }))}
                      rows={3}
                      className="mt-1 w-full rounded-xl border border-terminal-border bg-terminal-bg px-3 py-2 text-sm text-terminal-text"
                    />
                  </label>
                )}
              </div>

              <p className="text-xs text-terminal-muted">{w.fiatManualHint}</p>

              <button
                type="button"
                disabled={status === 'withdrawing' || available <= 0}
                onClick={() => void submitFiatWithdrawal()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-terminal-primary px-4 py-3 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:opacity-60"
              >
                {status === 'withdrawing' ? <Loader2 size={16} className="animate-spin" /> : null}
                {w.withdrawSubmitFiat}
              </button>
            </div>
          )}
        </section>
      ) : null}
    </div>
  );
}
