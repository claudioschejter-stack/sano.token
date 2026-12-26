import { describe, expect, it } from 'vitest';
import {
  defaultReceiveRatioForCountry,
  pickCardOnRampQuote,
  receiveRatioForProvider,
  sizeCardFiatForFaceUsdc
} from './privyCardFiatForFace';

describe('sizeCardFiatForFaceUsdc', () => {
  it('sizes fiat from a live Stripe-like quote so face USDC is covered', () => {
    const sized = sizeCardFiatForFaceUsdc({
      faceUsdc: 100,
      sourceAmount: 102.8,
      destinationAmount: 98.568216,
      provider: 'stripe',
      bufferBps: 100
    });
    expect(sized.source).toBe('live_quote');
    expect(sized.fiatUsd).toBeGreaterThan(102.8);
    expect(sized.fiatUsd).toBeGreaterThanOrEqual(104);
    expect(sized.fiatUsd).toBeLessThan(107);
    expect(sized.estimatedUsdc).toBeGreaterThanOrEqual(100);
  });

  it('sizes Blockchain.com for AR using Meld haircut (~11%)', () => {
    const sized = sizeCardFiatForFaceUsdc({
      faceUsdc: 10,
      sourceAmount: null,
      destinationAmount: null,
      country: 'AR',
      bufferBps: 100
    });
    expect(sized.source).toBe('static_fallback');
    // 10 / 0.888 * 1.01 ≈ 11.37
    expect(sized.fiatUsd).toBeGreaterThan(11.2);
    expect(sized.fiatUsd).toBeLessThan(11.6);
  });

  it('sizes from observed Blockchain ratio 10.69 → 9.495', () => {
    const sized = sizeCardFiatForFaceUsdc({
      faceUsdc: 10,
      sourceAmount: 10.69,
      destinationAmount: 9.494954,
      provider: 'Blockchain.com',
      bufferBps: 100
    });
    expect(sized.source).toBe('live_quote');
    expect(sized.fiatUsd).toBeGreaterThan(11.2);
    expect(sized.estimatedUsdc).toBeGreaterThanOrEqual(10);
  });

  it('maps blockchain sub-provider name to meld haircut', () => {
    expect(receiveRatioForProvider('Blockchain.com')).toBeCloseTo(0.888);
    expect(defaultReceiveRatioForCountry('AR')).toBeCloseTo(0.888);
  });

  it('picks meld card quote when stripe is absent', () => {
    const q = pickCardOnRampQuote(
      [
        { provider: 'meld', payment_method: 'CREDIT_DEBIT_CARD', sub_provider: 'Blockchain.com' },
        { provider: 'moonpay', payment_method: 'BANK' }
      ],
      'stripe'
    );
    expect(q?.provider).toBe('meld');
  });
});
