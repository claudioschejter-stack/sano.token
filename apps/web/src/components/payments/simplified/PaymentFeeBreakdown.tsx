'use client';

import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from '../../../i18n/LocaleProvider';
import { formatUsdPrecise, roundUsdc } from '../../../lib/payments/formatUsdPrecise';
import type { CheckoutFeeLine } from '../../../lib/payments/checkoutBestRouteService';

type Props = {
  amountUsd: number;
  totalUsd: number;
  feeBps?: number;
  providerLabel?: string;
  networkFeeUsd?: number;
  networkFeeIncluded?: boolean;
  /** Explicit buyer-paid lines from the locked checkout quote. */
  feeLines?: CheckoutFeeLine[];
  /** Display currency for fee line amounts (defaults to USD). */
  displayCurrency?: string;
  /** Start expanded. Default is collapsed so Mi dinero stays simple. */
  defaultOpen?: boolean;
  /** Who charges the gateway fee (Mercado Pago, Banco Macro, Bridge, etc.) */
  gatewayChargedBy?: string;
  /** Who charges FX/conversion */
  fxChargedBy?: string;
  /** Who charges network gas */
  gasChargedBy?: string;
  /** Deposit = fund Sanova wallet; purchase = buy tokens. */
  mode?: 'deposit' | 'purchase';
};

function Row({
  label,
  value,
  chargedBy,
  muted,
  bold
}: {
  label: string;
  value: string;
  chargedBy?: string;
  muted?: boolean;
  bold?: boolean;
}) {
  return (
    <div className="space-y-0.5">
      <div className="flex items-center justify-between gap-2">
        <span className={`text-xs ${muted ? 'text-terminal-muted' : 'text-terminal-text'}`}>{label}</span>
        <span
          className={`text-xs ${bold ? 'font-bold text-terminal-text' : muted ? 'text-terminal-muted' : 'text-terminal-text'}`}
        >
          {value}
        </span>
      </div>
      {chargedBy ? <p className="text-[10px] text-terminal-muted">{chargedBy}</p> : null}
    </div>
  );
}

function formatAmount(amount: number, currency: string): string {
  if (currency === 'USDC') return `${formatUsdPrecise(amount)} USDC`;
  if (currency === 'USD') return `USD ${formatUsdPrecise(amount)}`;
  try {
    return new Intl.NumberFormat(currency === 'ARS' || currency === 'BRL' ? 'es-AR' : 'en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: 2
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

export function PaymentFeeBreakdown({
  amountUsd,
  totalUsd,
  networkFeeUsd = 0,
  networkFeeIncluded = false,
  feeLines,
  displayCurrency = 'USD',
  defaultOpen = false,
  gatewayChargedBy,
  fxChargedBy,
  gasChargedBy,
  mode = 'purchase'
}: Props) {
  const t = useTranslation();
  const fb = t.simplifiedCheckout.feeBreakdown;
  const isDeposit = mode === 'deposit';
  // Stay collapsed unless the caller opts in — fee lines must not force-open.
  const [open, setOpen] = useState(defaultOpen);

  const investment = roundUsdc(amountUsd);
  const networkFee = roundUsdc(Math.max(0, networkFeeUsd));
  const impliedProvider = networkFeeIncluded
    ? roundUsdc(Math.max(0, roundUsdc(totalUsd) - investment - networkFee))
    : roundUsdc(Math.max(0, roundUsdc(totalUsd) - investment));
  const providerFeeUsd = impliedProvider;
  const grandTotal = feeLines?.length
    ? roundUsdc(Math.max(totalUsd, feeLines.reduce((sum, line) => sum + line.amountUsd, 0)))
    : networkFeeIncluded
      ? roundUsdc(investment + providerFeeUsd + networkFee)
      : roundUsdc(roundUsdc(totalUsd) + networkFee);

  const lineLabel = (kind: CheckoutFeeLine['kind']): string => {
    switch (kind) {
      case 'investment':
        return isDeposit ? fb.depositAmount : fb.investment;
      case 'wallet_fee':
        return fb.walletFee;
      case 'card_fee':
        return fb.cardFee;
      case 'wire_fee':
        return fb.wireFee;
      case 'onramp_fee':
        return fb.onrampFee;
      case 'network_fee':
        return isDeposit ? fb.networkFeeDeposit : fb.networkFee;
      case 'fx_buffer':
        return fb.fxBuffer;
      default:
        return fb.providerFee;
    }
  };

  const lineChargedBy = (kind: CheckoutFeeLine['kind']): string | undefined => {
    switch (kind) {
      case 'investment':
        return `${fb.chargedByPrefix} ${isDeposit ? fb.chargedBySanovaWallet : fb.chargedBySanova}`;
      case 'wallet_fee':
      case 'card_fee':
      case 'wire_fee':
        return gatewayChargedBy
          ? `${fb.chargedByPrefix} ${gatewayChargedBy}`
          : `${fb.chargedByPrefix} ${fb.chargedByGateway}`;
      case 'onramp_fee':
      case 'fx_buffer':
        return fxChargedBy
          ? `${fb.chargedByPrefix} ${fxChargedBy}`
          : `${fb.chargedByPrefix} ${fb.chargedByFx}`;
      case 'network_fee':
        return gasChargedBy
          ? `${fb.chargedByPrefix} ${gasChargedBy}`
          : `${fb.chargedByPrefix} ${fb.chargedByBase}`;
      default:
        return undefined;
    }
  };

  return (
    <div className="rounded-xl border border-terminal-border bg-terminal-bg overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between px-4 py-3 hover:bg-terminal-card/50 transition-colors"
      >
        <span className="text-xs font-semibold text-terminal-text">{fb.title}</span>
        <span className="flex items-center gap-2">
          <span className="text-xs font-bold text-terminal-text">
            {displayCurrency === 'USDC' || displayCurrency === 'USD'
              ? formatAmount(grandTotal, displayCurrency === 'USDC' ? 'USDC' : 'USD')
              : formatAmount(
                  feeLines?.reduce((sum, line) => sum + line.amount, 0) ?? grandTotal,
                  displayCurrency
                )}
          </span>
          <ChevronDown
            className={`h-3.5 w-3.5 text-terminal-muted transition-transform ${open ? 'rotate-180' : ''}`}
          />
        </span>
      </button>

      {open && (
        <div className="border-t border-terminal-border px-4 pb-4 pt-3 space-y-2.5">
          {feeLines?.length ? (
            feeLines.map((line, index) => (
              <Row
                key={`${line.kind}-${index}`}
                label={lineLabel(line.kind)}
                value={
                  line.kind === 'investment'
                    ? formatAmount(line.amount, displayCurrency)
                    : `+ ${formatAmount(line.amount, displayCurrency)}`
                }
                chargedBy={lineChargedBy(line.kind)}
                muted={line.kind !== 'investment'}
              />
            ))
          ) : (
            <>
              <Row
                label={isDeposit ? fb.depositAmount : fb.investment}
                value={`USD ${formatUsdPrecise(investment)}`}
                chargedBy={`${fb.chargedByPrefix} ${isDeposit ? fb.chargedBySanovaWallet : fb.chargedBySanova}`}
              />
              <Row
                label={fb.providerFee}
                value={providerFeeUsd > 0.0000005 ? `+ USD ${formatUsdPrecise(providerFeeUsd)}` : fb.included}
                chargedBy={
                  gatewayChargedBy
                    ? `${fb.chargedByPrefix} ${gatewayChargedBy}`
                    : `${fb.chargedByPrefix} ${fb.chargedByGateway}`
                }
                muted
              />
              {networkFee > 0 && (
                <Row
                  label={isDeposit ? fb.networkFeeDeposit : fb.networkFee}
                  value={`USD ${formatUsdPrecise(networkFee)}`}
                  chargedBy={
                    gasChargedBy
                      ? `${fb.chargedByPrefix} ${gasChargedBy}`
                      : `${fb.chargedByPrefix} ${fb.chargedByBase}`
                  }
                  muted
                />
              )}
              <Row
                label={fb.conversionNote}
                value={fb.conversionValue}
                chargedBy={
                  fxChargedBy
                    ? `${fb.chargedByPrefix} ${fxChargedBy}`
                    : `${fb.chargedByPrefix} ${fb.chargedByFx}`
                }
                muted
              />
            </>
          )}
          <p className="text-[10px] text-terminal-muted">
            {isDeposit ? fb.paidByBuyerDeposit : fb.paidByBuyer}
          </p>
          <p className="text-[10px] text-terminal-muted">
            {isDeposit ? fb.walletCreditNote : fb.treasuryNetNote}
          </p>
          <div className="border-t border-terminal-border pt-2.5">
            <Row
              label={isDeposit ? fb.totalDeposit : fb.total}
              value={
                displayCurrency === 'USDC' || displayCurrency === 'USD'
                  ? formatAmount(grandTotal, displayCurrency === 'USDC' ? 'USDC' : 'USD')
                  : formatAmount(
                      feeLines?.reduce((sum, line) => sum + line.amount, 0) ?? grandTotal,
                      displayCurrency
                    )
              }
              bold
            />
          </div>
        </div>
      )}
    </div>
  );
}
