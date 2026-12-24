import { afterEach, describe, expect, it, vi } from 'vitest';

const dispatchPaymentWebhook = vi.fn().mockResolvedValue({ ok: true, deposit: 'dep-1' });
const dispatchFiatRailTreasuryWebhook = vi.fn().mockResolvedValue({ ok: true, awaitingTreasuryUsdc: true });
const enqueueFiatToUsdcConversion = vi.fn().mockResolvedValue({ queued: true });

vi.mock('./paymentWebhookDispatch', () => ({
  dispatchPaymentWebhook: (...args: unknown[]) => dispatchPaymentWebhook(...args)
}));

vi.mock('./fiatRailTreasurySettlement', () => ({
  dispatchFiatRailTreasuryWebhook: (...args: unknown[]) => dispatchFiatRailTreasuryWebhook(...args)
}));

vi.mock('./postPaymentSettlementOrchestrator', () => ({
  enqueueFiatToUsdcConversion: (...args: unknown[]) => enqueueFiatToUsdcConversion(...args)
}));

vi.mock('../investor/linkedFiatIdentityService', () => ({
  linkFiatIdentity: vi.fn()
}));

vi.mock('@sanova/database', () => ({
  prisma: {
    platformDeposit: {
      findUnique: vi.fn()
    },
    paymentIntent: {
      findFirst: vi.fn()
    },
    user: {
      findUnique: vi.fn()
    }
  }
}));

import { prisma } from '@sanova/database';
import { dispatchApprovedLocalWalletPayment } from './localWalletWebhookSettlement';

describe('dispatchApprovedLocalWalletPayment', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('credits Sanova platform deposits immediately for Mercado Pago QR', async () => {
    vi.mocked(prisma.platformDeposit.findUnique).mockResolvedValue({
      userId: 'user-1',
      amountUsd: { toNumber: () => 10 }
    } as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ email: 'a@b.com' } as never);

    await dispatchApprovedLocalWalletPayment({
      externalReference: 'dep-1',
      provider: 'mercado_pago_qr',
      providerPaymentId: 'PAY01',
      amountUsd: null,
      fiatCurrency: 'ARS',
      localAmount: 18355.72,
      payload: { status: 'processed' }
    });

    expect(dispatchPaymentWebhook).toHaveBeenCalledWith(
      expect.objectContaining({
        externalReference: 'dep-1',
        provider: 'mercado_pago_qr',
        paid: true
      })
    );
    expect(dispatchFiatRailTreasuryWebhook).not.toHaveBeenCalled();
    expect(enqueueFiatToUsdcConversion).toHaveBeenCalledWith(
      expect.objectContaining({
        externalReference: 'dep-1',
        amountUsd: 10,
        fiatCurrency: 'ARS',
        localAmount: 18355.72
      })
    );
  });

  it('keeps Macro deposits on treasury-first settlement', async () => {
    vi.mocked(prisma.platformDeposit.findUnique).mockResolvedValue({
      userId: 'user-1',
      amountUsd: { toNumber: () => 10 }
    } as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ email: 'a@b.com' } as never);

    await dispatchApprovedLocalWalletPayment({
      externalReference: 'dep-2',
      provider: 'macro_click',
      providerPaymentId: 'MAC01',
      amountUsd: 10,
      fiatCurrency: 'ARS',
      localAmount: 18000,
      payload: { status: 'approved' }
    });

    expect(dispatchFiatRailTreasuryWebhook).toHaveBeenCalled();
    expect(dispatchPaymentWebhook).not.toHaveBeenCalled();
  });
});
