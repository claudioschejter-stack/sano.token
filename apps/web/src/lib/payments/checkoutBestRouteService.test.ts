import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./baseUserPaysGasQuote', () => ({
  quoteBaseCryptoCheckoutGasUsd: vi.fn(async () => ({
    networkFeeUsd: 0.01,
    quotedAt: new Date().toISOString()
  }))
}));

vi.mock('./liveUsdArsRate', () => ({
  fetchLiveUsdArsRate: vi.fn(async () => 1600)
}));

vi.mock('./mercadoPagoClient', () => ({
  mercadoPagoAccessToken: () => 'mp-test'
}));

vi.mock('./ripioClient', () => ({
  ripioConfigured: () => true
}));

vi.mock('./macroClick/config', () => ({
  isMacroClickConfigured: () => false
}));

vi.mock('./bridgeClient', () => ({
  getBridgeApiKey: () => null
}));

vi.mock('./privyOnRampPolicy', () => ({
  isPrivyOnRampConfigured: () => true
}));

vi.mock('./stablecoinNetworks', () => ({
  getStablecoinNetwork: () => ({
    treasuryAddress: '0x1111111111111111111111111111111111111111'
  })
}));

import { buyerPaysFromFace, resolveCheckoutBestRoutes } from './checkoutBestRouteService';

beforeEach(() => {
  vi.stubEnv('RWA_INVESTOR_GAS_COVERAGE_USD', '0.032');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('buyerPaysFromFace', () => {
  it('grosses up so face USDC stays funded after fees', () => {
    const result = buyerPaysFromFace({
      faceUsdc: 20,
      collectorBps: 280,
      onrampBps: 80,
      fxBufferBps: 20
    });
    expect(result.feeBps).toBe(380);
    expect(result.totalUsd).toBeCloseTo(20 * 1.038, 6);
    expect(result.totalUsd).toBeGreaterThan(20);
  });

  it('keeps face when there are no fees', () => {
    const result = buyerPaysFromFace({ faceUsdc: 40 });
    expect(result.totalUsd).toBe(40);
    expect(result.feeBps).toBe(0);
  });
});

describe('resolveCheckoutBestRoutes', () => {
  it('returns 3-minute quote lock, face USDC, and buyer-paid fee lines', async () => {
    const routes = await resolveCheckoutBestRoutes({
      amountUsd: 40,
      country: 'AR',
      referenceId: 'test-ref'
    });

    expect(routes.faceUsdc).toBe(40);
    expect(routes.quoteTtlSeconds).toBe(180);
    expect(new Date(routes.quoteExpiresAt).getTime()).toBeGreaterThan(Date.now());
    expect(routes.cryptoWallet.totalUsd).toBeGreaterThanOrEqual(40);
    expect(routes.cryptoWallet.faceUsdc).toBe(40);
    expect(routes.card.displayCurrency).toBe('USD');
    expect(routes.card.configured).toBe(true);
    expect(routes.card.provider).toBe('privy');
    expect(routes.card.totalUsd).toBeGreaterThan(40);
    expect(routes.card.feeLines.some((line) => line.kind === 'card_fee')).toBe(true);
    expect(routes.card.feeLines.some((line) => line.kind === 'onramp_fee')).toBe(true);
    expect(routes.fiatWallet.configured).toBe(true);
    expect(routes.fiatWallet.feeLines.some((line) => line.kind === 'wallet_fee')).toBe(true);
    expect(routes.fiatWallet.feeLines.some((line) => line.kind === 'onramp_fee')).toBe(true);
    expect(routes.ripio.configured).toBe(true);
    expect(routes.wire.feeLines.some((line) => line.kind === 'onramp_fee')).toBe(true);
    expect(routes.cheapestLaneId).toBe('crypto_wallet');
  });
});
