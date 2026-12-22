import { describe, expect, it } from 'vitest';
import {
  CHECKOUT_QUOTE_TTL_MS,
  CHECKOUT_QUOTE_TTL_MINUTES,
  CHECKOUT_QUOTE_TTL_SECONDS,
  checkoutQuoteExpiresAt,
  isCheckoutQuoteExpired
} from './checkoutQuoteTtl';

describe('checkoutQuoteTtl', () => {
  it('locks quotes for 3 minutes', () => {
    expect(CHECKOUT_QUOTE_TTL_MINUTES).toBe(3);
    expect(CHECKOUT_QUOTE_TTL_SECONDS).toBe(180);
    expect(CHECKOUT_QUOTE_TTL_MS).toBe(180_000);
  });

  it('expires after the TTL', () => {
    const start = 1_000_000;
    expect(checkoutQuoteExpiresAt(start)).toBe(start + 180_000);
    expect(isCheckoutQuoteExpired(start, start + 179_999)).toBe(false);
    expect(isCheckoutQuoteExpired(start, start + 180_000)).toBe(true);
  });
});
