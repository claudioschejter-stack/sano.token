'use client';

import { CheckCircle2, Loader2, QrCode, Smartphone } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from '../../../i18n/LocaleProvider';
import { useDeviceDetection } from '../../../hooks/useDeviceDetection';
import { useMobileWalletDetection } from '../../../hooks/useMobileWalletDetection';
import type { SimplifiedFiatWalletMethod } from '../../../lib/payments/checkoutBestRouteService';
import { MobileAppRow } from './MobileAppRow';
import { PaymentFeeBreakdown } from './PaymentFeeBreakdown';
import type { EnsureCheckoutReference } from './SimplifiedCheckout';

const QR_SIZE = 220;

const PAID_STATUSES = new Set(['processed', 'paid', 'approved']);
const DEAD_STATUSES = new Set(['canceled', 'cancelled', 'expired', 'rejected']);

type DynamicQrState = {
  orderId: string;
  qrData: string | null;
  status: string;
};

type PixPaymentState = {
  paymentId: string;
  qrCode: string | null;
  qrCodeBase64: string | null;
  status: string;
};

function formatLocalAmount(amount: number, currency: string): string {
  if (currency === 'ARS' || currency === 'BRL') {
    return `${currency} ${amount.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  if (currency === 'USD') return `USD ${amount.toFixed(2)}`;
  return `${currency} ${amount.toFixed(2)}`;
}

type Props = {
  fiatWallet: SimplifiedFiatWalletMethod;
  referenceId: string;
  country: string;
  amountUsd: number;
  mode?: 'deposit' | 'purchase';
  onFunded?: () => void;
  ensureReference?: EnsureCheckoutReference;
};

export function FiatWalletPanel({
  fiatWallet,
  referenceId,
  country,
  amountUsd,
  mode = 'purchase',
  onFunded,
  ensureReference
}: Props) {
  const t = useTranslation();
  const sc = t.simplifiedCheckout;
  const { isDesktop } = useDeviceDetection();
  const { fiatApps, isMobile, probing } = useMobileWalletDetection(country);

  const isAR = country === 'AR';
  const isBR = country === 'BR';
  const isMp = fiatWallet.provider === 'mercado_pago';

  const onFundedRef = useRef(onFunded);
  onFundedRef.current = onFunded;
  const ensureReferenceRef = useRef(ensureReference);
  ensureReferenceRef.current = ensureReference;

  /** Fiat rail paid (MP/Pix). Not the final deposit success. */
  const [confirmed, setConfirmed] = useState(false);
  /** USDC actually in the investor Privy wallet on Base. */
  const [usdcReceived, setUsdcReceived] = useState(false);
  const [depositRefId, setDepositRefId] = useState<string | null>(
    referenceId?.trim() ? referenceId.trim() : null
  );

  useEffect(() => {
    const next = referenceId?.trim() || null;
    if (next) setDepositRefId(next);
  }, [referenceId]);

  // ---- Argentina: dynamic Mercado Pago Orders-API QR (interoperable, amount pre-filled) ----
  const [qrOrder, setQrOrder] = useState<DynamicQrState | null>(null);
  const [qrLoading, setQrLoading] = useState(false);
  const [qrError, setQrError] = useState<string | null>(null);
  const [qrRetryKey, setQrRetryKey] = useState(0);

  // Round ARS so quote-timer refreshes (± cents) do not tear down a live QR.
  const qrAmountArs = Math.round(fiatWallet.totalLocal * 100) / 100;

  useEffect(() => {
    if (!isAR || !ensureReferenceRef.current) return;
    let cancelled = false;
    setQrLoading(true);
    setQrError(null);
    // Keep the previous QR visible while we refresh / reuse the deposit order.

    void (async () => {
      const ensure = ensureReferenceRef.current;
      if (!ensure) {
        if (!cancelled) {
          setQrError(sc.fiatWalletErrorPreparing);
          setQrLoading(false);
        }
        return;
      }
      try {
        const ref = await ensure('LOCAL_RAIL', 'mercadopago_qr');
        if (cancelled) return;
        if (!ref) {
          setQrError(sc.fiatWalletErrorPreparing);
          return;
        }
        if (ref.referenceId) setDepositRefId(ref.referenceId);
        const res = await fetch('/api/payments/qr', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Idempotency-Key': crypto.randomUUID() },
          body: JSON.stringify({
            amount: qrAmountArs,
            description: 'Fondeo Sanova',
            external_reference: ref.referenceId,
            mode: 'dynamic',
            items: [{ title: 'Fondeo Sanova', unit_price: qrAmountArs, quantity: 1 }]
          })
        });
        const data = (await res.json()) as {
          error?: string;
          order?: { orderId: string; qrData: string | null; status: string };
        };
        if (cancelled) return;
        if (!res.ok || !data.order) {
          setQrError(
            data.error === 'MP_EXTERNAL_POS_ID_NOT_CONFIGURED' || data.error === 'MP_QR_NOT_CONFIGURED'
              ? 'MP_QR_NOT_CONFIGURED'
              : (data.error ?? 'QR_CREATE_FAILED')
          );
          return;
        }
        if (!data.order.qrData) {
          setQrError('QR_CREATE_FAILED');
          return;
        }
        setQrOrder({ orderId: data.order.orderId, qrData: data.order.qrData, status: data.order.status });
        setQrError(null);
      } catch {
        if (!cancelled) setQrError('QR_CREATE_FAILED');
      } finally {
        if (!cancelled) setQrLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
    // Re-create when the rounded ARS total changes or the investor retries.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAR, qrAmountArs, qrRetryKey]);

  useEffect(() => {
    if (!qrOrder || confirmed) return;
    if (PAID_STATUSES.has(qrOrder.status)) {
      setConfirmed(true);
      onFundedRef.current?.();
      return;
    }
    if (DEAD_STATUSES.has(qrOrder.status)) return;

    const interval = window.setInterval(() => {
      void fetch(`/api/payments/qr/${encodeURIComponent(qrOrder.orderId)}`, { cache: 'no-store' })
        .then((res) => res.json())
        .then((data: { order?: { orderId: string; qrData: string | null; status: string } }) => {
          if (!data.order) return;
          setQrOrder({ orderId: data.order.orderId, qrData: data.order.qrData, status: data.order.status });
          if (PAID_STATUSES.has(data.order.status)) {
            setConfirmed(true);
            onFundedRef.current?.();
          }
        })
        .catch(() => undefined);
    }, 4000);

    return () => window.clearInterval(interval);
  }, [qrOrder, confirmed]);

  // ---- Brazil: Pix QR via Mercado Pago Payments API ----
  const [pixPayment, setPixPayment] = useState<PixPaymentState | null>(null);
  const [pixLoading, setPixLoading] = useState(false);
  const [pixError, setPixError] = useState<string | null>(null);
  const [copiedPix, setCopiedPix] = useState(false);

  useEffect(() => {
    if (!isBR || !ensureReferenceRef.current) return;
    let cancelled = false;
    setPixLoading(true);
    setPixError(null);
    setPixPayment(null);

    void (async () => {
      const ensure = ensureReferenceRef.current;
      if (!ensure) {
        if (!cancelled) {
          setPixError(sc.fiatWalletErrorPreparing);
          setPixLoading(false);
        }
        return;
      }
      try {
        const ref = await ensure('LOCAL_RAIL', 'pix');
        if (cancelled) return;
        if (!ref) {
          setPixError(sc.fiatWalletErrorPreparing);
          return;
        }
        if (ref.referenceId) setDepositRefId(ref.referenceId);
        const res = await fetch('/api/payments/pix', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Idempotency-Key': crypto.randomUUID() },
          body: JSON.stringify({
            amount: fiatWallet.totalLocal,
            description: 'Fondeo Sanova',
            external_reference: ref.referenceId
          })
        });
        const data = (await res.json()) as {
          error?: string;
          payment?: { paymentId: string; qrCode: string | null; qrCodeBase64: string | null; status: string };
        };
        if (cancelled) return;
        if (!res.ok || !data.payment) {
          setPixError(data.error ?? 'PIX_CREATE_FAILED');
          return;
        }
        setPixPayment(data.payment);
      } catch {
        if (!cancelled) setPixError('PIX_CREATE_FAILED');
      } finally {
        if (!cancelled) setPixLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isBR, fiatWallet.totalLocal]);

  useEffect(() => {
    if (!pixPayment || confirmed) return;
    if (PAID_STATUSES.has(pixPayment.status)) {
      setConfirmed(true);
      onFundedRef.current?.();
      return;
    }
    if (DEAD_STATUSES.has(pixPayment.status)) return;

    const interval = window.setInterval(() => {
      void fetch(`/api/payments/pix/${encodeURIComponent(pixPayment.paymentId)}`, { cache: 'no-store' })
        .then((res) => res.json())
        .then((data: { payment?: PixPaymentState }) => {
          if (!data.payment) return;
          setPixPayment(data.payment);
          if (PAID_STATUSES.has(data.payment.status)) {
            setConfirmed(true);
            onFundedRef.current?.();
          }
        })
        .catch(() => undefined);
    }, 4000);

    return () => window.clearInterval(interval);
  }, [pixPayment, confirmed]);

  // Deposit: after fiat is paid, poll until USDC is on-chain — then same success as crypto.
  useEffect(() => {
    if (mode !== 'deposit' || !confirmed || usdcReceived) return;
    const refId = depositRefId?.trim();
    if (!refId) return;
    let cancelled = false;
    let attempts = 0;

    const tick = async () => {
      attempts += 1;
      try {
        const params = new URLSearchParams({
          referenceId: refId,
          mode: 'deposit',
          sync: '1'
        });
        const res = await fetch(`/api/payments/checkout-settlement-status?${params}`, {
          cache: 'no-store'
        });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { phase?: string };
        if (data.phase === 'confirmed' || data.phase === 'rwa_delivered') {
          setUsdcReceived(true);
          onFundedRef.current?.();
        }
      } catch {
        /* keep polling */
      }
    };

    void tick();
    const id = window.setInterval(() => {
      if (cancelled || attempts >= 60) {
        window.clearInterval(id);
        return;
      }
      void tick();
    }, 4000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [mode, confirmed, usdcReceived, depositRefId]);

  const handleCopyPix = () => {
    if (!pixPayment?.qrCode) return;
    void navigator.clipboard.writeText(pixPayment.qrCode);
    setCopiedPix(true);
    setTimeout(() => setCopiedPix(false), 1500);
  };

  if (!fiatWallet.configured) {
    return (
      <section className="rounded-xl border border-terminal-border bg-terminal-card p-5">
        <p className="text-sm text-terminal-muted">{sc.notConfigured}</p>
      </section>
    );
  }

  const depositSuccessBanner = (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-terminal-success/40 bg-terminal-success/10 px-4 py-6 text-center">
      <CheckCircle2 size={28} className="text-terminal-success" />
      <p className="text-sm font-bold text-terminal-success">{sc.cryptoWalletDepositReceivedTitle}</p>
      <p className="text-xs text-terminal-muted">{sc.cryptoWalletDepositReceivedBody}</p>
    </div>
  );

  const confirmedBanner =
    mode === 'deposit' && usdcReceived ? (
      depositSuccessBanner
    ) : mode === 'deposit' ? (
      <div className="flex flex-col items-center gap-2 rounded-xl border border-terminal-primary/30 bg-terminal-primary/10 px-4 py-6 text-center">
        <Loader2 size={28} className="animate-spin text-terminal-primary" />
        <p className="text-sm font-bold text-terminal-primary">{sc.fiatWalletDepositFiatPaidTitle}</p>
        <p className="text-xs text-terminal-muted">{sc.fiatWalletDepositAwaitingUsdcBody}</p>
      </div>
    ) : (
      <div className="flex flex-col items-center gap-2 rounded-xl border border-terminal-success/40 bg-terminal-success/10 px-4 py-6 text-center">
        <CheckCircle2 size={28} className="text-terminal-success" />
        <p className="text-sm font-bold text-terminal-success">{sc.fiatWalletPaymentReceivedTitle}</p>
        <p className="text-xs text-terminal-muted">{sc.fiatWalletPaymentReceivedBody}</p>
      </div>
    );

  // -------------------------------------------------------------------------
  // Argentina: single dynamic Mercado Pago QR (MODO, Mercado Pago, and other
  // BCRA-interoperable wallets pre-fill the amount when scanning it).
  // -------------------------------------------------------------------------
  if (isMp && isAR) {
    const qrNotConfigured = qrError === 'MP_QR_NOT_CONFIGURED' || qrError === 'MP_ACCESS_TOKEN_NOT_CONFIGURED';

    return (
      <section className="space-y-4 rounded-xl border border-terminal-border bg-terminal-card p-5">
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-[#009EE3]/10 p-2 text-[#009EE3]">
            <QrCode size={18} />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-terminal-text">{sc.fiatWalletTitle}</h3>
            <p className="mt-0.5 text-xs text-terminal-muted">MODO · Mercado Pago · Billeteras argentinas</p>
          </div>
        </div>

        {confirmed ? (
          confirmedBanner
        ) : qrLoading ? (
          <div className="flex flex-col items-center gap-3 py-8">
            <Loader2 className="h-6 w-6 animate-spin text-terminal-primary" />
            <span className="text-sm text-terminal-muted">{sc.fiatWalletGeneratingQr}</span>
          </div>
        ) : qrOrder?.qrData ? (
          <div className="space-y-3">
            <div className="rounded-lg border border-terminal-primary/40 bg-terminal-primary/10 px-3 py-2.5">
              <p className="text-xs font-semibold text-terminal-primary">{sc.fiatWalletMpInteroperableBadge}</p>
              <p className="mt-0.5 text-[11px] text-terminal-muted">
                {sc.fiatWalletAmountPrefilledNote.replace(
                  '{amount}',
                  formatLocalAmount(fiatWallet.totalLocal, fiatWallet.displayCurrency)
                )}
              </p>
            </div>

            {isMobile ? (
              <div className="space-y-3">
                {(() => {
                  const primaryApp =
                    fiatApps.find((a) => a.installed === true) ??
                    fiatApps.find((a) => a.installed !== false) ??
                    null;
                  return primaryApp ? (
                    <button
                      type="button"
                      onClick={() => {
                        window.location.href = primaryApp.deepLink;
                      }}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-terminal-primary px-4 py-3.5 text-sm font-semibold text-white"
                    >
                      <Smartphone size={16} />
                      {sc.fiatWalletPayNowCta.replace(
                        '{amount}',
                        formatLocalAmount(fiatWallet.totalLocal, fiatWallet.displayCurrency)
                      )}
                    </button>
                  ) : null;
                })()}

                <div className="space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-widest text-terminal-muted">
                    {sc.fiatWalletAppsTitle}
                  </p>
                  {probing ? (
                    <p className="text-xs text-terminal-muted">{sc.probing}</p>
                  ) : (
                    fiatApps
                      .filter((a) => a.installed !== false)
                      .map((app) => <MobileAppRow key={app.id} app={app} />)
                  )}
                </div>

                <details className="rounded-xl border border-terminal-border bg-terminal-bg p-3">
                  <summary className="cursor-pointer text-xs font-semibold text-terminal-muted">
                    {sc.fiatWalletQrBackup}
                  </summary>
                  <div className="mt-3 flex flex-col items-center gap-3">
                    <div className="rounded-lg border-4 border-white bg-white p-1 shadow-lg">
                      <img
                        src={`https://api.qrserver.com/v1/create-qr-code/?size=${QR_SIZE}x${QR_SIZE}&margin=8&data=${encodeURIComponent(qrOrder.qrData)}`}
                        alt="QR Mercado Pago"
                        width={QR_SIZE}
                        height={QR_SIZE}
                        className="block rounded"
                      />
                    </div>
                  </div>
                </details>

                <div className="flex items-center justify-center gap-2 text-[11px] text-terminal-muted">
                  <Loader2 size={12} className="animate-spin text-terminal-primary" />
                  {sc.fiatWalletWaitingConfirmation}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-col items-center gap-3 rounded-xl border border-terminal-border bg-terminal-bg p-4">
                  <div className="rounded-lg border-4 border-white bg-white p-1 shadow-lg">
                    <img
                      src={`https://api.qrserver.com/v1/create-qr-code/?size=${QR_SIZE}x${QR_SIZE}&margin=8&data=${encodeURIComponent(qrOrder.qrData)}`}
                      alt="QR Mercado Pago"
                      width={QR_SIZE}
                      height={QR_SIZE}
                      className="block rounded"
                    />
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-terminal-muted">
                    <Loader2 size={12} className="animate-spin text-terminal-primary" />
                    {sc.fiatWalletWaitingConfirmation}
                  </div>
                </div>
                <p className="text-center text-[11px] text-terminal-muted">{sc.fiatWalletMpInstructions}</p>
              </div>
            )}
          </div>
        ) : qrNotConfigured ? (
          <div className="space-y-3">
            <div className="rounded-lg border border-amber-500/30 bg-amber-900/10 px-3 py-2.5">
              <p className="text-xs font-semibold text-amber-400">{sc.fiatWalletQrNotConfiguredTitle}</p>
              <p className="mt-0.5 text-[11px] text-terminal-muted">
                {sc.fiatWalletQrNotConfiguredBodyPrefix}
                <code className="rounded bg-terminal-border/40 px-1 font-mono text-[10px]">MP_EXTERNAL_POS_ID</code>
                {sc.fiatWalletQrNotConfiguredBodySuffix}
              </p>
            </div>
          </div>
        ) : qrError ? (
          <div className="space-y-2 rounded-lg border border-red-500/30 bg-red-900/20 px-3 py-2.5">
            <p className="text-xs font-medium text-red-400">
              {qrError === 'MP_POS_SETUP_FAILED' || qrError === 'MP_STORE_CREATE_FAILED'
                ? sc.fiatWalletQrPosFailed
                : qrError === 'QR_CREATE_FAILED' ||
                    qrError === 'MERCADOPAGO_QR_API_ERROR' ||
                    qrError === 'INTERNAL_ERROR'
                  ? sc.fiatWalletQrCreateFailed
                  : qrError}
            </p>
            <button
              type="button"
              onClick={() => setQrRetryKey((n) => n + 1)}
              className="text-xs font-semibold text-terminal-primary underline"
            >
              {t.error.retry}
            </button>
          </div>
        ) : null}

        {isMobile && !confirmed && !qrOrder?.qrData ? (
          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-terminal-muted">
              {sc.fiatWalletAppsTitle}
            </p>
            {probing ? (
              <p className="text-xs text-terminal-muted">{sc.probing}</p>
            ) : (
              fiatApps.filter((a) => a.installed !== false).map((app) => <MobileAppRow key={app.id} app={app} />)
            )}
          </div>
        ) : null}

        <PaymentFeeBreakdown
          amountUsd={fiatWallet.faceUsdc || amountUsd}
          totalUsd={fiatWallet.totalUsd}
          feeBps={fiatWallet.feeBps}
          feeLines={fiatWallet.feeLines}
          displayCurrency={fiatWallet.displayCurrency}
          defaultOpen={mode !== 'deposit'}
          providerLabel="Mercado Pago"
          gatewayChargedBy="Mercado Pago"
          fxChargedBy="On-ramp USDC Base"
          mode={mode}
        />
      </section>
    );
  }

  // -------------------------------------------------------------------------
  // Brazil: single Pix QR (Copia e Cola) via Mercado Pago Payments API.
  // -------------------------------------------------------------------------
  if (isBR) {
    const pixNotConfigured = pixError === 'MERCADOPAGO_BR_NOT_CONFIGURED';

    return (
      <section className="space-y-4 rounded-xl border border-terminal-border bg-terminal-card p-5">
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-emerald-500/10 p-2 text-emerald-500">
            <QrCode size={18} />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-terminal-text">{sc.fiatWalletTitle}</h3>
            <p className="mt-0.5 text-xs text-terminal-muted">Pix · Bancos e carteiras brasileiras</p>
          </div>
        </div>

        {confirmed ? (
          confirmedBanner
        ) : pixLoading ? (
          <div className="flex flex-col items-center gap-3 py-8">
            <Loader2 className="h-6 w-6 animate-spin text-emerald-500" />
            <span className="text-sm text-terminal-muted">{sc.fiatWalletGeneratingPix}</span>
          </div>
        ) : pixPayment?.qrCodeBase64 ? (
          <div className="space-y-3">
            <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2.5">
              <p className="text-xs font-semibold text-emerald-500">{sc.fiatWalletPixBadge}</p>
              <p className="mt-0.5 text-[11px] text-terminal-muted">
                {sc.fiatWalletPixAmountNote.replace(
                  '{amount}',
                  formatLocalAmount(fiatWallet.totalLocal, fiatWallet.displayCurrency)
                )}
              </p>
            </div>

            {isMobile && pixPayment.qrCode ? (
              <button
                type="button"
                onClick={handleCopyPix}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3.5 text-sm font-semibold text-white"
              >
                <Smartphone size={16} />
                {copiedPix
                  ? sc.fiatWalletPixCodeCopied
                  : sc.fiatWalletPayNowCta.replace(
                      '{amount}',
                      formatLocalAmount(fiatWallet.totalLocal, fiatWallet.displayCurrency)
                    )}
              </button>
            ) : null}

            {(isDesktop || !pixPayment.qrCode) && (
              <div className="flex flex-col items-center gap-3 rounded-xl border border-terminal-border bg-terminal-bg p-4">
                <div className="rounded-lg border-4 border-white bg-white p-1 shadow-lg">
                  <img
                    src={`data:image/png;base64,${pixPayment.qrCodeBase64}`}
                    alt="QR Pix"
                    width={QR_SIZE}
                    height={QR_SIZE}
                    className="block rounded"
                  />
                </div>
                <div className="flex items-center gap-2 text-[11px] text-terminal-muted">
                  <Loader2 size={12} className="animate-spin text-emerald-500" />
                  {sc.fiatWalletWaitingConfirmation}
                </div>
              </div>
            )}

            {isMobile && pixPayment.qrCodeBase64 ? (
              <details className="rounded-xl border border-terminal-border bg-terminal-bg p-3">
                <summary className="cursor-pointer text-xs font-semibold text-terminal-muted">
                  {sc.fiatWalletQrBackup}
                </summary>
                <div className="mt-3 flex flex-col items-center gap-3">
                  <div className="rounded-lg border-4 border-white bg-white p-1 shadow-lg">
                    <img
                      src={`data:image/png;base64,${pixPayment.qrCodeBase64}`}
                      alt="QR Pix"
                      width={QR_SIZE}
                      height={QR_SIZE}
                      className="block rounded"
                    />
                  </div>
                </div>
              </details>
            ) : null}

            {pixPayment.qrCode && (
              <button
                type="button"
                onClick={handleCopyPix}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-terminal-border bg-transparent py-2 text-[11px] text-terminal-muted transition-colors hover:border-emerald-500 hover:text-emerald-500"
              >
                {copiedPix ? (
                  <>
                    <CheckCircle2 size={12} className="text-green-500" /> {sc.fiatWalletPixCodeCopied}
                  </>
                ) : (
                  sc.fiatWalletPixCopyCode
                )}
              </button>
            )}

            {isMobile ? (
              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-widest text-terminal-muted">
                  {sc.fiatWalletAppsTitle}
                </p>
                {probing ? (
                  <p className="text-xs text-terminal-muted">{sc.probing}</p>
                ) : (
                  fiatApps
                    .filter((a) => a.installed !== false)
                    .map((app) => <MobileAppRow key={app.id} app={app} />)
                )}
                <div className="flex items-center justify-center gap-2 text-[11px] text-terminal-muted">
                  <Loader2 size={12} className="animate-spin text-emerald-500" />
                  {sc.fiatWalletWaitingConfirmation}
                </div>
              </div>
            ) : null}
          </div>
        ) : pixNotConfigured ? (
          <div className="space-y-3">
            <div className="rounded-lg border border-amber-500/30 bg-amber-900/10 px-3 py-2.5">
              <p className="text-xs font-semibold text-amber-400">{sc.fiatWalletPixNotConfiguredTitle}</p>
              <p className="mt-0.5 text-[11px] text-terminal-muted">
                {sc.fiatWalletPixNotConfiguredBody}
              </p>
            </div>
          </div>
        ) : pixError ? (
          <div className="rounded-lg border border-red-500/30 bg-red-900/20 px-3 py-2.5">
            <p className="text-xs font-medium text-red-400">{pixError}</p>
          </div>
        ) : null}

        <PaymentFeeBreakdown
          amountUsd={fiatWallet.faceUsdc || amountUsd}
          totalUsd={fiatWallet.totalUsd}
          feeBps={fiatWallet.feeBps}
          feeLines={fiatWallet.feeLines}
          displayCurrency={fiatWallet.displayCurrency}
          defaultOpen={mode !== 'deposit'}
          providerLabel="Pix · Mercado Pago"
          gatewayChargedBy="Mercado Pago Pix"
          fxChargedBy="On-ramp USDC Base"
          mode={mode}
        />
      </section>
    );
  }

  /**
   * Outside Argentina and Brazil no wallet rail collects for Sanova. Saying so
   * here is cheaper for the investor than a lane that opens and then cannot take
   * the money: the transfer lane (Bridge) and USDC are the paths that do work.
   */
  return (
    <section className="rounded-xl border border-terminal-border bg-terminal-card p-5">
      <p className="text-sm text-terminal-muted">{sc.notConfigured}</p>
    </section>
  );
}
