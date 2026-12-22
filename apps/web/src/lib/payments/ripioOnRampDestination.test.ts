import { describe, expect, it, vi } from 'vitest';

vi.mock('./ripioClient', () => ({
  ripioConfigured: () => true,
  ripioSandbox: () => false,
  ripioApi: vi.fn(async (path: string) => {
    if (path.includes('quotes')) {
      return { quoteId: 'q1', finalToAmount: '20', rate: '1600' };
    }
    return {
      transaction: { transactionId: 'tx1', status: 'PENDING' },
      fiatPaymentInstructions: { cvu: '0000' }
    };
  }),
  ripioChainForNetwork: () => ({ chain: 'BASE', currency: 'USDC' }),
  ripioPaymentMethodType: () => 'bank_transfer',
  resolveRipioFiatAmount: () => ({ currency: 'ARS', amount: '32000' }),
  formatRipioFiatInstructions: () => 'pay',
  simulateRipioOnRampDeposit: vi.fn()
}));

vi.mock('./ripioCustomerService', () => ({
  resolveRipioCustomerId: vi.fn(async () => 'cust-1')
}));

vi.mock('./stablecoinNetworks', () => ({
  getStablecoinNetwork: () => ({
    id: 'BASE',
    treasuryAddress: '0x1111111111111111111111111111111111111111'
  })
}));

vi.mock('./paymentConfig', () => ({
  checkoutBaseUrl: () => 'https://example.com'
}));

import { createRipioOnRampCheckout } from './ripioOnRampAdapter';
import { ripioApi } from './ripioClient';

describe('createRipioOnRampCheckout credit destination', () => {
  it('sends USDC to the Sanova investor wallet when funding a deposit', async () => {
    const investor = '0x2222222222222222222222222222222222222222';
    const result = await createRipioOnRampCheckout({
      depositId: 'dep-1',
      amountUsd: 20,
      userId: 'u1',
      userEmail: 'a@b.com',
      walletAddress: investor,
      creditDestination: 'investor_wallet'
    });

    expect(result.metadata?.creditDestination).toBe('investor_wallet');
    expect(result.metadata?.depositAddress).toBe(investor);
    const onrampCall = vi.mocked(ripioApi).mock.calls.find((call) => String(call[0]).includes('onramp'));
    expect(onrampCall?.[1]).toMatchObject({
      body: expect.objectContaining({ depositAddress: investor })
    });
  });

  it('defaults purchases to the platform treasury', async () => {
    const result = await createRipioOnRampCheckout({
      depositId: 'batch-1',
      amountUsd: 20,
      userId: 'u1',
      userEmail: 'a@b.com',
      walletAddress: '0x2222222222222222222222222222222222222222'
    });

    expect(result.metadata?.creditDestination).toBe('treasury');
    expect(result.metadata?.depositAddress).toBe('0x1111111111111111111111111111111111111111');
  });
});
