/**
 * How long a cart may hold items (browse cart) or reserved supply (checkout
 * batch) before tokens return to the marketplace and the cart is emptied.
 */
export const CART_HOLD_TTL_MINUTES = 10;

export const CART_HOLD_TTL_MS = CART_HOLD_TTL_MINUTES * 60_000;

export function cartHoldExpiresAt(fromMs: number = Date.now()): number {
  return fromMs + CART_HOLD_TTL_MS;
}

export function isCartHoldExpired(heldAtMs: number, nowMs: number = Date.now()): boolean {
  return nowMs - heldAtMs >= CART_HOLD_TTL_MS;
}
