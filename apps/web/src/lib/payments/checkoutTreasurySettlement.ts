import { prisma, type Prisma } from '@sanova/database';
import { confirmCartPurchaseBatch, loadCartBatchIntentsAnyStatus } from './cartCheckoutService';
import { confirmPlatformDeposit } from './platformWalletService';
import { confirmPaymentIntent } from './paymentService';
import type { ResolvedCheckoutReference } from './checkoutReferenceResolver';
import { verifyTreasuryUsdcReceipt } from './treasuryUsdcVerification';

export type OnRampSettlementInput = {
  reference: ResolvedCheckoutReference;
  provider: string;
  providerPaymentId: string;
  payload: Record<string, unknown>;
  treasuryTxnHash?: string | null;
  expectedAmountUsd: number;
};

/**
 * Fiat/crypto on-ramps: verify USDC on-chain before confirming.
 * Purchases expect Base treasury. Platform deposits that fund the Sanova wallet
 * verify the investor receive address instead.
 */
export async function settleOnRampCheckout(input: OnRampSettlementInput) {
  const txHash = input.treasuryTxnHash?.trim();
  if (!txHash) {
    throw new Error('TREASURY_TX_REQUIRED');
  }

  if (!input.reference) {
    throw new Error('CHECKOUT_REFERENCE_REQUIRED');
  }

  let expectedRecipient: string | null = null;
  let settlementMode: 'treasury_first' | 'investor_wallet' = 'treasury_first';

  if (input.reference.kind === 'deposit') {
    const deposit = await prisma.platformDeposit.findUnique({
      where: { id: input.reference.depositId },
      select: { payerWalletAddress: true, metadata: true }
    });
    const meta = (deposit?.metadata as Record<string, unknown> | null) ?? {};
    const providerMeta =
      meta.provider && typeof meta.provider === 'object'
        ? (meta.provider as Record<string, unknown>)
        : meta;
    const creditDestination =
      providerMeta.creditDestination === 'investor_wallet' || meta.creditDestination === 'investor_wallet'
        ? 'investor_wallet'
        : 'treasury';
    if (creditDestination === 'investor_wallet') {
      settlementMode = 'investor_wallet';
      expectedRecipient =
        (typeof providerMeta.depositAddress === 'string' && providerMeta.depositAddress) ||
        deposit?.payerWalletAddress ||
        null;
      if (!expectedRecipient) {
        throw new Error('INVESTOR_WALLET_REQUIRED');
      }
    }
  }

  const verification = await verifyTreasuryUsdcReceipt({
    txHash,
    expectedAmountUsd: input.expectedAmountUsd,
    expectedRecipient
  });

  if (verification.ok === false) {
    throw new Error(verification.error);
  }

  const enrichedPayload = {
    ...input.payload,
    settlement: settlementMode,
    treasuryTxnHash: txHash,
    treasuryAmountBaseUnits: verification.amountBaseUnits,
    provider: input.provider,
    morphoTreasury: settlementMode === 'treasury_first',
    ...(expectedRecipient ? { investorWallet: expectedRecipient } : {})
  } as Prisma.InputJsonValue;

  if (input.reference.kind === 'deposit') {
    const deposit = await confirmPlatformDeposit({
      depositId: input.reference.depositId,
      provider: input.provider,
      providerPaymentId: input.providerPaymentId,
      txHash,
      metadata: enrichedPayload
    });
    return { kind: 'deposit' as const, deposit };
  }

  // Direct marketplace payment intent (single-project checkout via SimplifiedCheckout)
  if (input.reference.kind === 'payment_intent') {
    const existing = await prisma.paymentIntent.findUnique({ where: { id: input.reference.intentId } });
    if (existing?.status === 'MANUAL_REVIEW') {
      await prisma.paymentIntent.update({
        where: { id: existing.id },
        data: { status: 'REQUIRES_PAYMENT' }
      });
    }

    const intent = await confirmPaymentIntent({
      paymentIntentId: input.reference.intentId,
      txHash,
      provider: input.provider,
      providerPaymentId: input.providerPaymentId,
      payload: enrichedPayload
    });
    return { kind: 'payment_intent' as const, intent };
  }

  const intents = await loadCartBatchIntentsAnyStatus(input.reference.userId, input.reference.batchId);
  if (!intents.length) throw new Error('CART_BATCH_NOT_FOUND');

  for (const intent of intents) {
    if (intent.status === 'MANUAL_REVIEW') {
      await prisma.paymentIntent.update({
        where: { id: intent.id },
        data: { status: 'REQUIRES_PAYMENT' }
      });
    }
  }

  const paymentIntents = await confirmCartPurchaseBatch({
    userId: input.reference.userId,
    batchId: input.reference.batchId,
    provider: input.provider,
    providerPaymentId: input.providerPaymentId,
    txHash,
    payload: enrichedPayload
  });

  return { kind: 'cart' as const, paymentIntents };
}
