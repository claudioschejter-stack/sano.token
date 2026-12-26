import { describe, expect, it } from 'vitest';
import { receiveRatioForProvider, sizeCardFiatForFaceUsdc } from './privyCardFiatForFace';

describe('sizeCardFiatForFaceUsdc', () => {
  it('sizes fiat from a live Stripe-like quote so face USDC is covered', () => {
    // Observed: pay 102.80 → get 98.57. For face 100 we need more fiat.
    const sized = sizeCardFiatForFaceUsdc({
      faceUsdc: 100,
      sourceAmount: 102.8,
      destinationAmount: 98.568216,
      provider: 'stripe',
      bufferBps: 50
    });
    expect(sized.source).toBe('live_quote');
    expect(sized.fiatUsd).toBeGreaterThan(102.8);
    // 100 / (98.568216/102.8) * 1.005 ≈ 104.35
    expect(sized.fiatUsd).toBeGreaterThanOrEqual(104);
    expect(sized.fiatUsd).toBeLessThan(106);
    expect(sized.estimatedUsdc).toBeGreaterThanOrEqual(100);
  });

  it('sizes Blockchain.com / Meld from observed ratio when destination missing', () => {
    const sized = sizeCardFiatForFaceUsdc({
      faceUsdc: 10,
      sourceAmount: null,
      destinationAmount: null,
      provider: 'meld',
      bufferBps: 50
    });
    expect(sized.source).toBe('provider_fallback');
    // 10 / 0.884 * 1.005 ≈ 11.37
    expect(sized.fiatUsd).toBeGreaterThan(11);
    expect(sized.fiatUsd).toBeLessThan(12);
  });

  it('maps blockchain sub-provider name to meld haircut', () => {
    expect(receiveRatioForProvider('Blockchain.com')).toBeCloseTo(0.884);
  });
});
