'use client';

import { Building2, Copy, ExternalLink, Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from '../../../i18n/LocaleProvider';
import type { SimplifiedWireMethod } from '../../../lib/payments/checkoutBestRouteService';
import type {
  BridgeKycGate,
  BridgeVirtualAccountInstructions
} from '../../../lib/checkout/paymentRouteTypes';
import { PaymentFeeBreakdown } from './PaymentFeeBreakdown';
import { MacroClickPayButton } from '../gateway/MacroClickPayButton';
import { wireLaneRenderer } from '../../../lib/payments/fiatRailCoverage';
import type { EnsureCheckoutReference } from './SimplifiedCheckout';

const QR_SIZE = 200;

type Props = {
  wire: SimplifiedWireMethod;
  amountUsd: number;
  referenceId?: string;
  country?: string;
  investorName?: string;
  mode?: 'deposit' | 'purchase';
  ensureReference?: EnsureCheckoutReference;
  onPending?: () => void;
};

export function WireTransferPanel({
  wire,
  amountUsd,
  referenceId: referenceIdProp,
  country = 'US',
  mode = 'purchase',
  ensureReference,
  onPending
}: Props) {
  const t = useTranslation();
  const sc = t.simplifiedCheckout;
  const pg = t.paymentGateway;
  const fb = sc.feeBreakdown;
  const [instructions, setInstructions] = useState<BridgeVirtualAccountInstructions | null>(null);
  const [kyc, setKyc] = useState<BridgeKycGate | null>(null);
  const [vaError, setVaError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [resolvedReferenceId, setResolvedReferenceId] = useState<string | null>(
    referenceIdProp?.trim() ? referenceIdProp.trim() : null
  );
  const [resolvingRef, setResolvingRef] = useState(false);
  const renderer = wireLaneRenderer({ provider: wire.provider, country });
  const useBridgeVa = renderer === 'bridge_virtual_account';

  useEffect(() => {
    if (referenceIdProp?.trim()) {
      setResolvedReferenceId(referenceIdProp.trim());
      return;
    }
    if (!ensureReference || resolvingRef || resolvedReferenceId) return;
    let cancelled = false;
    setResolvingRef(true);
    void (async () => {
      const ref = await ensureReference(
        'LOCAL_RAIL',
        useBridgeVa ? 'bridge_wire' : 'macro_wire'
      );
      if (cancelled) return;
      if (ref?.referenceId) {
        setResolvedReferenceId(ref.referenceId);
      } else {
        setVaError(sc.notConfigured);
      }
      setResolvingRef(false);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [referenceIdProp, ensureReference, useBridgeVa]);

  const referenceId = resolvedReferenceId;

  useEffect(() => {
    if (!referenceId || !useBridgeVa) return;
    onPending?.();
    setVaError(null);
    setKyc(null);
    setInstructions(null);
    const params = new URLSearchParams({
      referenceId,
      amountUsd: String(wire.totalUsd),
      country
    });
    void fetch(`/api/payments/bridge-virtual-account?${params}`, { cache: 'no-store' })
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as {
          instructions?: BridgeVirtualAccountInstructions;
          kyc?: BridgeKycGate;
          error?: string;
          isSimulated?: boolean;
        } | null;
        if (!res.ok) {
          setVaError(data?.error ?? sc.notConfigured);
          return;
        }
        if (data?.kyc) setKyc(data.kyc);
        if (data?.instructions) setInstructions(data.instructions);
        if (data?.isSimulated) setVaError('SIMULATED_VA');
      })
      .catch(() => setVaError(sc.notConfigured));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [referenceId, wire.totalUsd, useBridgeVa, country]);

  const copyField = (key: string, value: string) => {
    void navigator.clipboard.writeText(value);
    setCopied(key);
    setTimeout(() => setCopied(null), 1500);
  };

  if (resolvingRef && !referenceId) {
    return (
      <section className="flex items-center gap-2 rounded-xl border border-terminal-border bg-terminal-card p-5 text-sm text-terminal-muted">
        <Loader2 size={16} className="animate-spin text-terminal-primary" />
        {sc.loadingRoutes}
      </section>
    );
  }

  if (!wire.configured && !instructions && !kyc) {
    return (
      <section className="rounded-xl border border-terminal-border bg-terminal-card p-5">
        <p className="text-sm text-terminal-muted">{sc.notConfigured}</p>
      </section>
    );
  }

  if (renderer === 'macro_hosted_form') {
    if (!referenceId) {
      return (
        <section className="rounded-xl border border-terminal-border bg-terminal-card p-5">
          <p className="text-sm text-terminal-muted">{vaError ?? sc.notConfigured}</p>
        </section>
      );
    }
    return (
      <MacroTransferSection
        wire={wire}
        amountUsd={amountUsd}
        referenceId={referenceId}
        mode={mode}
        onPending={onPending}
      />
    );
  }

  if (renderer === 'unavailable') {
    return (
      <section className="rounded-xl border border-terminal-border bg-terminal-card p-5">
        <p className="text-sm text-terminal-muted">{sc.notConfigured}</p>
      </section>
    );
  }

  const pixPayload = instructions?.brCode;
  const payCurrency = (instructions?.currency ?? 'USD').toUpperCase();
  const payAmount =
    payCurrency === 'USD'
      ? wire.totalUsd
      : instructions?.amountUsd && payCurrency === instructions.currency?.toUpperCase()
        ? instructions.amountUsd
        : wire.totalUsd;

  // Show ACH routing (domestic USD) and SWIFT/BIC (international) together.
  // Apps like Wise only have a single "Referencia" field — do not show a separate memo/rails list.
  const hasIbanOrClabe = Boolean(instructions?.iban || instructions?.clabe);
  const hasLocalRouting = Boolean(
    instructions?.routingNumber && instructions.routingNumber !== '—' && !instructions?.sortCode
  );
  const swiftCode =
    instructions?.swift && instructions.swift !== '—'
      ? instructions.swift
      : instructions?.bic && instructions.bic !== '—'
        ? instructions.bic
        : undefined;
  // Avoid a duplicate BIC row when it matches SWIFT.
  const showBic =
    Boolean(instructions?.bic && instructions.bic !== '—') &&
    instructions.bic !== swiftCode;
  const beneficiaryAddress =
    instructions?.beneficiaryAddress && instructions.beneficiaryAddress !== '—'
      ? instructions.beneficiaryAddress
      : undefined;

  const instructionRows: Array<[string, string | undefined]> = instructions
    ? [
        [pg.bridgeBankName, instructions.bankName],
        [pg.bridgeBankCountry, instructions.bankCountry],
        [pg.bridgeBankAddress, instructions.bankAddress],
        [pg.bridgeAccountName, instructions.accountName],
        [pg.bridgeBeneficiaryAddress, beneficiaryAddress],
        [pg.bridgeIban, instructions.iban],
        [pg.bridgeBic, showBic ? instructions.bic : undefined],
        [pg.bridgeClabe, instructions.clabe],
        [pg.bridgeSortCode, instructions.sortCode],
        [pg.bridgeAccountNumber, hasIbanOrClabe ? undefined : instructions.accountNumber],
        [pg.bridgeRoutingNumber, hasLocalRouting ? instructions.routingNumber : undefined],
        [pg.bridgeSwift, swiftCode],
        [pg.bridgeReference, instructions.reference]
      ]
    : [];
  const showUsBankNotice = payCurrency === 'USD';

  return (
    <section className="space-y-4 rounded-xl border border-terminal-border bg-terminal-card p-5">
      <div className="flex items-center gap-3">
        <div className="rounded-xl bg-amber-400/10 p-2.5 text-amber-400">
          <Building2 size={18} />
        </div>
        <div>
          <h3 className="text-sm font-semibold text-terminal-text">{sc.wireTitle}</h3>
          <p className="mt-0.5 text-xs text-terminal-muted">{sc.wireSubtitleUsd}</p>
        </div>
      </div>

      <div className="rounded-xl border border-terminal-border bg-terminal-bg px-4 py-3.5">
        <p className="text-[10px] font-semibold uppercase tracking-widest text-terminal-muted">
          {sc.wireTotalToPay}
        </p>
        <p className="mt-1 text-2xl font-bold text-terminal-text">
          USD {wire.totalUsd.toFixed(2)}
        </p>
        <p className="mt-0.5 text-[11px] text-terminal-muted">
          {mode === 'deposit'
            ? sc.walletReceivesUsdc.replace('{amount}', amountUsd.toFixed(2))
            : sc.wireReceiveNote.replace('{amount}', amountUsd.toFixed(2))}
        </p>
        {payCurrency !== 'USD' ? (
          <p className="mt-1 text-[11px] text-terminal-muted">
            {sc.wireLocalPayHint
              .replace('{currency}', payCurrency)
              .replace('{amount}', payAmount.toFixed(2))}
          </p>
        ) : null}
      </div>

      <PaymentFeeBreakdown
        amountUsd={wire.faceUsdc || amountUsd}
        totalUsd={wire.totalUsd}
        feeLines={wire.feeLines}
        displayCurrency="USD"
        defaultOpen={mode !== 'deposit'}
        gatewayChargedBy={fb.chargedByPaymentProcessor}
        fxChargedBy={fb.chargedByUsdcConversion}
        mode={mode}
      />

      {vaError && vaError !== 'SIMULATED_VA' ? (
        <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{vaError}</p>
      ) : null}

      {vaError === 'SIMULATED_VA' ? (
        <p className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
          {pg.bridgeSimulatedNotice}
        </p>
      ) : null}

      {kyc ? (
        <div className="space-y-3 rounded-xl border border-blue-200 bg-blue-50 p-4">
          <p className="text-sm font-semibold text-blue-900">{pg.bridgeKycTitle}</p>
          <p className="text-xs text-blue-800">{pg.bridgeKycDesc}</p>
          <p className="text-[11px] text-blue-700">
            KYC: {kyc.kycStatus} · ToS: {kyc.tosStatus}
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            {kyc.tosLink ? (
              <a
                href={kyc.tosLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1 rounded-xl border border-blue-300 bg-white px-4 py-2.5 text-xs font-semibold text-blue-900"
              >
                <ExternalLink size={12} />
                {pg.bridgeTosCta}
              </a>
            ) : null}
            {kyc.kycLink ? (
              <a
                href={kyc.kycLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1 rounded-xl bg-blue-700 px-4 py-2.5 text-xs font-semibold text-white"
              >
                <ExternalLink size={12} />
                {pg.bridgeKycCta}
              </a>
            ) : null}
          </div>
        </div>
      ) : null}

      {!instructions && !kyc && !vaError ? (
        <div className="flex items-center gap-2 rounded-xl border border-terminal-border bg-terminal-bg px-4 py-3 text-xs text-terminal-muted">
          <Loader2 size={14} className="animate-spin text-terminal-primary" />
          {sc.wireLoadingAccount}
        </div>
      ) : null}

      {instructions ? (
        <div className="space-y-2 rounded-xl border border-terminal-border bg-terminal-bg p-4">
          <p className="text-xs font-semibold text-terminal-text">{sc.wireBankInstructionsTitle}</p>
          {showUsBankNotice ? (
            <p className="rounded-lg border border-amber-300/60 bg-amber-50 px-3 py-2 text-[11px] font-semibold leading-relaxed text-amber-950">
              {sc.wireUsBankNotice}
            </p>
          ) : null}
          <p className="text-[11px] font-semibold text-red-600">{sc.wireBankInstructionsHint}</p>
          {instructionRows.map(([label, value]) =>
            value && value !== '—' ? (
              <div key={label} className="flex items-start justify-between gap-2 text-xs">
                <span className="shrink-0 text-terminal-muted">{label}</span>
                <button
                  type="button"
                  onClick={() => copyField(label, value)}
                  className="inline-flex max-w-[70%] items-start gap-1 break-all text-right font-mono text-terminal-text"
                >
                  {value}
                  <Copy size={12} className="mt-0.5 shrink-0" />
                  {copied === label ? <span className="text-terminal-success">{pg.copied}</span> : null}
                </button>
              </div>
            ) : null
          )}
          <p className="pt-1 text-[11px] text-terminal-muted">{instructions.estimatedSettlement}</p>
          <p className="text-[11px] text-terminal-muted">{sc.wireAwaitingSettlement}</p>
        </div>
      ) : null}

      {pixPayload ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-terminal-border bg-terminal-bg p-4">
          <img
            src={`https://api.qrserver.com/v1/create-qr-code/?size=${QR_SIZE}x${QR_SIZE}&margin=8&data=${encodeURIComponent(pixPayload)}`}
            alt={pg.bridgePixQrAlt}
            width={QR_SIZE}
            height={QR_SIZE}
            className="block rounded bg-white p-1"
          />
          <button
            type="button"
            onClick={() => copyField('pix', pixPayload)}
            className="text-xs font-semibold text-terminal-primary"
          >
            {copied === 'pix' ? pg.copied : pg.bridgeCopyPix}
          </button>
        </div>
      ) : null}
    </section>
  );
}

/**
 * Fallback when Bridge is not configured: Argentina pays through Macro's hosted
 * form (same Click de Pago integration as the card lane).
 */
function MacroTransferSection({
  wire,
  amountUsd,
  referenceId,
  mode = 'purchase',
  onPending
}: {
  wire: SimplifiedWireMethod;
  amountUsd: number;
  referenceId: string;
  mode?: 'deposit' | 'purchase';
  onPending?: () => void;
}) {
  const t = useTranslation();
  const sc = t.simplifiedCheckout;
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    onPending?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [referenceId]);

  return (
    <section className="space-y-4 rounded-xl border border-terminal-border bg-terminal-card p-5">
      <div className="flex items-center gap-3">
        <div className="rounded-xl bg-amber-400/10 p-2.5 text-amber-400">
          <Building2 size={18} />
        </div>
        <div>
          <h3 className="text-sm font-semibold text-terminal-text">{sc.wireTitle}</h3>
          <p className="mt-0.5 text-xs text-terminal-muted">{sc.wireMacroSubtitle}</p>
        </div>
      </div>

      <div className="rounded-xl border border-terminal-border bg-terminal-bg px-4 py-3.5">
        <p className="text-[10px] font-semibold uppercase tracking-widest text-terminal-muted">
          {sc.wireTotalToPay}
        </p>
        <p className="mt-1 text-2xl font-bold text-terminal-text">
          USD {wire.totalUsd.toFixed(2)}
        </p>
        <p className="mt-0.5 text-[11px] text-terminal-muted">
          {mode === 'deposit'
            ? sc.walletReceivesUsdc.replace('{amount}', amountUsd.toFixed(2))
            : sc.wireReceiveNote.replace('{amount}', amountUsd.toFixed(2))}
        </p>
        {wire.displayCurrency === 'USD' && wire.totalLocal > 0 && wire.totalLocal !== wire.totalUsd ? (
          <p className="mt-1 text-[11px] text-terminal-muted">
            {sc.wireLocalPayHint
              .replace('{currency}', 'ARS')
              .replace('{amount}', wire.totalLocal.toFixed(2))}
          </p>
        ) : null}
      </div>

      <PaymentFeeBreakdown
        amountUsd={wire.faceUsdc || amountUsd}
        totalUsd={wire.totalUsd}
        feeLines={wire.feeLines}
        displayCurrency="USD"
        defaultOpen={mode !== 'deposit'}
        gatewayChargedBy={sc.feeBreakdown.chargedByPaymentProcessor}
        fxChargedBy={sc.feeBreakdown.chargedByUsdcConversion}
        mode={mode}
      />

      {error ? (
        <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>
      ) : null}

      <MacroClickPayButton
        referenceId={referenceId}
        referenceKind="cart"
        amountUsd={wire.totalLocal > 0 ? wire.totalLocal : wire.totalUsd}
        currency={wire.totalLocal > 0 && wire.totalLocal !== wire.totalUsd ? 'ARS' : 'USD'}
        onError={setError}
      />
    </section>
  );
}
