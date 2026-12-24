import { prisma } from '@sanova/database';
import { dispatchFiatRailTreasuryWebhook } from './fiatRailTreasurySettlement';
import { dispatchPaymentWebhook } from './paymentWebhookDispatch';
import { enqueueFiatToUsdcConversion } from './postPaymentSettlementOrchestrator';
import { linkFiatIdentity } from '../investor/linkedFiatIdentityService';

export type LocalWalletSettlementInput = {
  externalReference?: string | null;
  provider: 'mercado_pago' | 'modo' | string;
  providerPaymentId?: string | null;
  amountUsd?: number | null;
  /** Local fiat currency charged by the collector (Macro ARS/USD). */
  fiatCurrency?: 'ARS' | 'USD' | null;
  /** Local major units charged (e.g. Macro Monto in pesos). */
  localAmount?: number | null;
  payload: Record<string, unknown>;
};

/**
 * Collectors where Sanova already received fiat in its merchant account.
 * Platform wallet deposits credit the Sanova ledger immediately; cart/RWA
 * purchases still wait for Base USDC (treasury-first via fiat rail).
 * Macro stays treasury-first — it depends on Ripio for ARS→USDC.
 */
function creditsPlatformDepositOnFiatPaid(provider: string): boolean {
  const normalized = provider.trim().toLowerCase().replace(/-/g, '_');
  return (
    normalized === 'mercado_pago' ||
    normalized === 'mercado_pago_qr' ||
    normalized === 'mercado_pago_pix' ||
    normalized === 'mercadopago' ||
    normalized === 'mercadopago_pix' ||
    normalized === 'modo' ||
    normalized.includes('mercado_pago') ||
    normalized.includes('mercadopago')
  );
}

function resolveReference(input: LocalWalletSettlementInput): string | null {
  const direct = input.externalReference?.trim();
  if (direct) return direct;

  const metadata = input.payload.metadata as Record<string, unknown> | undefined;
  const candidates = [
    input.payload.paymentIntentId,
    input.payload.depositId,
    input.payload.cartBatchId,
    input.payload.reference,
    input.payload.external_reference,
    metadata?.paymentIntentId,
    metadata?.depositId,
    metadata?.cartBatchId
  ];

  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.trim();
    }
  }

  return null;
}

/**
 * Mercado Pago / MODO: fiat settles at the wallet provider; queue treasury USDC delivery.
 */
export async function dispatchApprovedLocalWalletPayment(input: LocalWalletSettlementInput) {
  const reference = resolveReference(input);
  if (!reference) {
    return { ok: true, ignored: 'missing_reference' };
  }

  const amountUsd =
    typeof input.amountUsd === 'number' && Number.isFinite(input.amountUsd)
      ? input.amountUsd
      : typeof input.payload.amountUsd === 'number'
        ? input.payload.amountUsd
        : typeof input.payload.transaction_amount === 'number'
          ? input.payload.transaction_amount
          : typeof input.payload.amount === 'number'
            ? input.payload.amount
            : undefined;

  const settlementPayload = {
    ...input.payload,
    ...(amountUsd !== undefined ? { amountUsd } : {})
  };

  let userId: string | null = null;
  let userEmail: string | null = null;
  let conversionAmount = amountUsd ?? 0;

  const deposit = await prisma.platformDeposit.findUnique({
    where: { id: reference },
    select: { userId: true, amountUsd: true }
  });

  // Deposits via MP/MODO/Pix: credit Sanova wallet now (ARS already collected).
  // Cart/Macro: keep treasury-first until USDC is on Base.
  const result =
    deposit && creditsPlatformDepositOnFiatPaid(input.provider)
      ? await dispatchPaymentWebhook({
          externalReference: reference,
          provider: input.provider,
          providerPaymentId: input.providerPaymentId ?? reference,
          paid: true,
          failed: false,
          payload: settlementPayload
        })
      : await dispatchFiatRailTreasuryWebhook({
          externalReference: reference,
          provider: input.provider,
          providerPaymentId: input.providerPaymentId ?? reference,
          paid: true,
          failed: false,
          treasuryTxnHash: null,
          payload: settlementPayload
        });

  if (deposit) {
    userId = deposit.userId;
    conversionAmount = amountUsd ?? deposit.amountUsd.toNumber();
  } else {
    const intent = await prisma.paymentIntent.findFirst({
      where: {
        OR: [{ id: reference }, { metadata: { path: ['cartBatchId'], equals: reference } }]
      },
      select: { userId: true, amountUsd: true }
    });
    if (intent) {
      userId = intent.userId;
      conversionAmount = amountUsd ?? intent.amountUsd.toNumber();
    }
  }

  if (userId) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { email: true }
    });
    userEmail = user?.email ?? null;
  }

  const fiatCurrency =
    input.fiatCurrency === 'ARS' || input.fiatCurrency === 'USD'
      ? input.fiatCurrency
      : input.payload.fiatCurrency === 'ARS' || input.payload.fiatCurrency === 'USD'
        ? input.payload.fiatCurrency
        : null;
  const localAmount =
    typeof input.localAmount === 'number' && Number.isFinite(input.localAmount)
      ? input.localAmount
      : typeof input.payload.localAmount === 'number' && Number.isFinite(input.payload.localAmount)
        ? input.payload.localAmount
        : null;

  if (userId && conversionAmount > 0) {
    try {
      await enqueueFiatToUsdcConversion({
        externalReference: reference,
        provider: input.provider,
        amountUsd: conversionAmount,
        userId,
        userEmail,
        fiatCurrency,
        localAmount
      });
    } catch (error) {
      console.error('[dispatchApprovedLocalWalletPayment] conversion enqueue failed', error);
    }
  }

  // Platform ledger credit is not what the wallet KPI shows — deliver USDC on Base.
  if (deposit && creditsPlatformDepositOnFiatPaid(input.provider)) {
    try {
      const { deliverLocalRailDepositUsdcToPrivy } = await import('./localRailDepositPrivyFunding');
      const funded = await deliverLocalRailDepositUsdcToPrivy(reference);
      if (!funded.ok && funded.skipped) {
        console.warn('[dispatchApprovedLocalWalletPayment] privy funding', reference, funded.skipped);
      }
    } catch (error) {
      console.error('[dispatchApprovedLocalWalletPayment] privy funding failed', error);
    }
  }

  if (userId) {
    await recordFiatIdentityFromPayload(userId, input.provider, input.payload, reference);
  }

  return result;
}

/** Best-effort capture of the fiat "wallet" identity (e.g. MP payer) seen in an approved payment. */
async function recordFiatIdentityFromPayload(
  userId: string,
  provider: string,
  payload: Record<string, unknown>,
  capturedFrom: string
): Promise<void> {
  const payer = payload.payer as { id?: string | number; email?: string } | null | undefined;
  const identifier = payer?.email?.trim() || (payer?.id != null ? String(payer.id) : null);

  if (!identifier) {
    return;
  }

  try {
    await linkFiatIdentity({
      userId,
      provider,
      identifier,
      label: payer?.email ?? null,
      capturedFrom
    });
  } catch (error) {
    console.error('[dispatchApprovedLocalWalletPayment] linkFiatIdentity failed', error);
  }
}
