'use client';

import { CreditCard } from 'lucide-react';
import { useTranslation } from '../../../i18n/LocaleProvider';
import type { SimplifiedCardMethod } from '../../../lib/payments/checkoutBestRouteService';
import { PaymentFeeBreakdown } from './PaymentFeeBreakdown';
import { MacroClickPayButton } from '../gateway/MacroClickPayButton';
import { PrivyOnRampFundPanel } from '../PrivyOnRampFundPanel';

type Props = {
  card: SimplifiedCardMethod;
  referenceId: string;
  country: string;
  amountUsd: number;
  /** Deposit = buy USDC into Sanova wallet; purchase = pay treasury for tokens. */
  mode?: 'deposit' | 'purchase';
  onFunded?: () => void;
  onError?: (message: string) => void;
};

/**
 * Debit / credit card lane.
 *
 * Prefers Macro hosted checkout when credentials are live (local ARS card rail +
 * Ripio on-ramp to treasury). Falls back to Privy card / Apple Pay on-ramp so the
 * lane stays available while Macro is being configured. Preview is always in USD
 * and includes card + on-ramp fees paid by the buyer; treasury still expects the
 * face token USDC.
 */
export function CardPaymentPanel({
  card,
  referenceId,
  country,
  amountUsd,
  mode = 'purchase',
  onFunded,
  onError
}: Props) {
  const t = useTranslation();
  const sc = t.simplifiedCheckout;
  const faceUsdc = card.faceUsdc || amountUsd;
  const fundWalletOnly = mode === 'deposit';

  if (!card.configured) {
    return (
      <section className="rounded-xl border border-terminal-border bg-terminal-card p-5">
        <p className="text-sm text-terminal-muted">{sc.notConfigured}</p>
      </section>
    );
  }

  return (
    <section className="space-y-4 rounded-xl border border-terminal-border bg-terminal-card p-5">
      <div className="flex items-center gap-3">
        <div className="rounded-xl bg-violet-400/10 p-2.5 text-violet-400">
          <CreditCard size={18} />
        </div>
        <div>
          <h3 className="text-sm font-semibold text-terminal-text">{sc.cardTitle}</h3>
          <p className="mt-0.5 text-xs text-terminal-muted">
            {card.provider === 'privy' ? sc.cardPrivyHint : 'Visa · Mastercard · Débito'}
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-terminal-border bg-terminal-bg px-4 py-3.5">
        <p className="text-[10px] font-semibold uppercase tracking-widest text-terminal-muted">
          {sc.totalToPayShort}
        </p>
        <p className="mt-1 text-2xl font-bold text-terminal-text">
          USD {card.totalUsd.toFixed(2)}
        </p>
        <p className="mt-0.5 text-[11px] text-terminal-muted">
          {fundWalletOnly
            ? sc.walletReceivesUsdc.replace('{amount}', faceUsdc.toFixed(2))
            : sc.treasuryReceivesFace.replace('{amount}', faceUsdc.toFixed(2))}
        </p>
      </div>

      <PaymentFeeBreakdown
        amountUsd={faceUsdc}
        totalUsd={card.totalUsd}
        feeLines={card.feeLines}
        displayCurrency="USD"
        defaultOpen
        gatewayChargedBy={card.provider === 'privy' ? 'Privy / Stripe / MoonPay' : 'Macro'}
        fxChargedBy={card.provider === 'privy' ? 'Privy on-ramp' : 'Ripio on-ramp'}
        mode={mode}
      />

      {card.provider === 'macro_click' ? (
        <div className="space-y-2">
          <p className="text-center text-[11px] text-terminal-muted">{sc.cardMacroHint}</p>
          <MacroClickPayButton
            referenceId={referenceId}
            referenceKind="cart"
            amountUsd={card.totalUsd}
            currency="USD"
            onError={onError}
          />
        </div>
      ) : (
        <PrivyOnRampFundPanel
          metadata={{ country, faceUsdc, buyerPaysUsd: card.totalUsd }}
          amountUsd={card.totalUsd}
          intent={fundWalletOnly ? 'fund_wallet' : 'pay'}
          onFunded={() => onFunded?.()}
          onError={onError}
        />
      )}
    </section>
  );
}
