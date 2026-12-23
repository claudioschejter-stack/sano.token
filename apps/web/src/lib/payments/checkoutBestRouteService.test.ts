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

vi.mock('./mercadoPagoQr/config', () => ({
  isMercadoPagoQrConfigured: () => true
}));

vi.mock('./mercadoPagoPix/config', () => ({
  isMercadoPagoPixConfigured: () => true
}));

vi.mock('./ripioClient', () => ({
  ripioConfigured: () => true
}));

vi.mock('./ripioAvailability', () => ({
  ripioConfigured: () => true
}));

let macroReady = false;
let bridgeApiKey: string | null = null;

vi.mock('./macroClick/config', () => ({
  isMacroClickConfigured: () => macroReady
}));

vi.mock('./bridgeClient', () => ({
  getBridgeApiKey: () => bridgeApiKey
}));

vi.mock('./privyOnRampPolicy', () => ({
  isPrivyOnRampConfigured: () => true
}));

vi.mock('./stablecoinNetworks', () => ({
  getStablecoinNetwork: () => ({
    treasuryAddress: '0x1111111111111111111111111111111111111111'
  })
}));

vi.mock('./effectiveArsRate', () => ({
  resolveArsChargeForUsdc: vi.fn(async ({ targetUsdc }: { targetUsdc: number }) => ({
    arsToCharge: Math.ceil(targetUsdc * 1650 * 1.015 * 100) / 100,
    effectiveArsPerUsdc: 1650 * 1.015,
    source: 'quote' as const,
    marginPercent: 1.5
  }))
}));

vi.mock('./ripioArsQuote', () => ({
  createRipioQuoteFetcher: vi.fn(() => async () => ({
    fromAmountArs: 50_000,
    finalToAmountUsdc: 50_000 / 1650
  }))
}));

import { buyerPaysFromFace, resolveCheckoutBestRoutes } from './checkoutBestRouteService';

beforeEach(() => {
  macroReady = false;
  bridgeApiKey = null;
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
  it('prices AR virtual wallet from the Ripio USDC purchase quote, not 1050 FX', async () => {
    const routes = await resolveCheckoutBestRoutes({
      amountUsd: 20,
      country: 'AR',
      referenceId: 'test-ref',
      userId: 'user-1',
      userEmail: 'claudio@example.com'
    });

    expect(routes.arsQuoteSource).toBe('ripio');
    expect(routes.arsPerUsdc).toBeGreaterThan(1500);
    // ~20 USDC * ~1675 effective ≈ 33_500 ARS — never the old ~21k at 1050.
    expect(routes.ripio.totalLocal).toBeGreaterThan(30_000);
    expect(routes.ripio.totalLocal).toBeLessThan(40_000);
    expect(routes.fiatWallet.totalLocal).toBeGreaterThan(routes.ripio.totalLocal);
    expect(routes.card.displayCurrency).toBe('USD');
    expect(routes.cheapestLaneId).toBe('crypto_wallet');
  });

  it('falls back to live mid-market ARS when Ripio session is missing', async () => {
    const routes = await resolveCheckoutBestRoutes({
      amountUsd: 20,
      country: 'AR',
      referenceId: 'test-ref'
    });

    expect(routes.arsQuoteSource).toBe('live');
    expect(routes.arsPerUsdc).toBeGreaterThan(1500);
    expect(routes.ripio.totalLocal).toBeGreaterThan(30_000);
  });

  it('quotes AR bank transfer on Bridge USD VA with developer fee only', async () => {
    bridgeApiKey = 'bridge-test-key';
    const routes = await resolveCheckoutBestRoutes({
      amountUsd: 100,
      country: 'AR',
      referenceId: 'test-ref',
      mode: 'deposit'
    });

    expect(routes.wire.provider).toBe('bridge');
    expect(routes.wire.configured).toBe(true);
    expect(routes.wire.displayCurrency).toBe('USD');
    expect(routes.wire.totalUsd).toBeCloseTo(100.8, 2);
    expect(routes.wire.onrampFeeBps).toBe(0);
  });
});
