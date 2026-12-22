import { describe, expect, it } from 'vitest';
import { CART_HOLD_TTL_MS, CART_HOLD_TTL_MINUTES, isCartHoldExpired } from './cartHoldTtl';

describe('cartHoldTtl', () => {
  it('holds for ten minutes', () => {
    expect(CART_HOLD_TTL_MINUTES).toBe(10);
    expect(CART_HOLD_TTL_MS).toBe(10 * 60_000);
  });

  it('expires at the TTL boundary', () => {
    const heldAt = 1_000_000;
    expect(isCartHoldExpired(heldAt, heldAt + CART_HOLD_TTL_MS - 1)).toBe(false);
    expect(isCartHoldExpired(heldAt, heldAt + CART_HOLD_TTL_MS)).toBe(true);
  });
});
