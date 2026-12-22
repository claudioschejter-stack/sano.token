/**
 * How long a checkout cost quote stays locked before FX / fee totals refresh.
 * Independent of the 10-minute cart hold: refreshing the quote does not extend
 * the reservation window.
 */
export const CHECKOUT_QUOTE_TTL_MINUTES = 3;

export const CHECKOUT_QUOTE_TTL_SECONDS = CHECKOUT_QUOTE_TTL_MINUTES * 60;

export const CHECKOUT_QUOTE_TTL_MS = CHECKOUT_QUOTE_TTL_SECONDS * 1_000;

export function checkoutQuoteExpiresAt(fromMs: number = Date.now()): number {
  return fromMs + CHECKOUT_QUOTE_TTL_MS;
}

export function isCheckoutQuoteExpired(quotedAtMs: number, nowMs: number = Date.now()): boolean {
  return nowMs - quotedAtMs >= CHECKOUT_QUOTE_TTL_MS;
}
