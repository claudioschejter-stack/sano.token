/**
 * Size the fiat amount so an on-ramp delivers ~`faceUsdc` after provider fees.
 *
 * Privy `depositFunds` / `useFiatOnramp` take a fiat `defaultAmount` (source).
 * Providers (Stripe, Blockchain.com via Meld) deduct fees from the crypto side —
 * so a small Sanova gross-up underfunds. We invert a live receive ratio, or fall
 * back to calibrated haircuts observed in production.
 */

export type CardFiatSizingInput = {
  faceUsdc: number;
  /** Fiat the provider said you pay (source). */
  sourceAmount: number | null;
  /** USDC the provider said you receive (destination), when available. */
  destinationAmount: number | null;
  provider?: string | null;
  /** Investor country — LatAm defaults to Blockchain.com/Meld haircut. */
  country?: string | null;
  /** Small buffer so quote drift still clears the face (bps). Default 100 = 1%. */
  bufferBps?: number;
};

export type CardFiatSizingResult = {
  /** Fiat USD to pass as defaultAmount / show as “you pay”. */
  fiatUsd: number;
  /** Implied USDC receive at that fiat (best estimate). */
  estimatedUsdc: number;
  /** Receive ratio used (USDC per $1 fiat). */
  receiveRatio: number;
  source: 'live_quote' | 'provider_fallback' | 'static_fallback';
};

/**
 * Observed USDC received per $1 fiat paid (card).
 * Blockchain.com (Meld) takes ~11–12%; Stripe ~4%.
 */
const PROVIDER_RECEIVE_RATIO: Record<string, number> = {
  stripe: 0.9588, // 102.80 → 98.57
  'stripe-sandbox': 0.9588,
  meld: 0.888, // 10.69 → 9.495 (Blockchain.com, Dec 2026)
  'meld-sandbox': 0.888,
  blockchain: 0.888,
  moonpay: 0.95,
  'moonpay-sandbox': 0.95,
  coinbase: 0.96,
  'coinbase-sandbox': 0.96
};

/** LatAm usually lands on Meld/Blockchain — use that haircut when provider unknown. */
const LATAM_COUNTRIES = new Set(['AR', 'MX', 'CO', 'CL', 'PE', 'UY', 'EC']);
const LATAM_RECEIVE_RATIO = 0.888;
const STATIC_RECEIVE_RATIO = 0.94;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function normalizeProvider(provider: string | null | undefined): string {
  return (provider ?? '').trim().toLowerCase();
}

export function receiveRatioForProvider(provider: string | null | undefined): number {
  const key = normalizeProvider(provider);
  if (key && PROVIDER_RECEIVE_RATIO[key] != null) return PROVIDER_RECEIVE_RATIO[key];
  for (const [name, ratio] of Object.entries(PROVIDER_RECEIVE_RATIO)) {
    if (key.includes(name)) return ratio;
  }
  return STATIC_RECEIVE_RATIO;
}

export function defaultReceiveRatioForCountry(country: string | null | undefined): number {
  const c = (country ?? '').trim().toUpperCase();
  if (LATAM_COUNTRIES.has(c)) return LATAM_RECEIVE_RATIO;
  return STATIC_RECEIVE_RATIO;
}

/**
 * Compute fiat so that faceUsdc ≈ fiat * receiveRatio (after a small buffer).
 */
export function sizeCardFiatForFaceUsdc(input: CardFiatSizingInput): CardFiatSizingResult {
  const face = Math.max(0, input.faceUsdc);
  const buffer = 1 + Math.max(0, input.bufferBps ?? 100) / 10_000;

  if (face <= 0) {
    return { fiatUsd: 0, estimatedUsdc: 0, receiveRatio: 1, source: 'static_fallback' };
  }

  const src = input.sourceAmount != null && input.sourceAmount > 0 ? input.sourceAmount : null;
  const dest =
    input.destinationAmount != null && input.destinationAmount > 0
      ? input.destinationAmount
      : null;

  if (src != null && dest != null && dest / src > 0.05 && dest / src < 1.05) {
    const ratio = dest / src;
    const fiatUsd = round2((face / ratio) * buffer);
    return {
      fiatUsd,
      estimatedUsdc: round2(fiatUsd * ratio),
      receiveRatio: ratio,
      source: 'live_quote'
    };
  }

  if (input.provider) {
    const providerRatio = receiveRatioForProvider(input.provider);
    const fiatUsd = round2((face / providerRatio) * buffer);
    return {
      fiatUsd,
      estimatedUsdc: round2(fiatUsd * providerRatio),
      receiveRatio: providerRatio,
      source: 'provider_fallback'
    };
  }

  const fallbackRatio = defaultReceiveRatioForCountry(input.country);
  const fiatUsd = round2((face / fallbackRatio) * buffer);
  return {
    fiatUsd,
    estimatedUsdc: round2(fiatUsd * fallbackRatio),
    receiveRatio: fallbackRatio,
    source: 'static_fallback'
  };
}

/** Prefer Stripe, else Meld/Blockchain card quote from a Privy getQuotes list. */
export function pickCardOnRampQuote<T extends { provider: string; payment_method: string }>(
  quotes: T[],
  prefer: 'stripe' | 'coinbase' | 'moonpay' = 'stripe'
): T | null {
  if (!quotes.length) return null;
  const cardish = (q: T) => {
    const m = String(q.payment_method).toUpperCase();
    return m.includes('CARD') || m.includes('DEBIT') || m.includes('CREDIT') || m.includes('APPLE');
  };
  const byProvider = (name: string) =>
    quotes.find((q) => String(q.provider).toLowerCase().includes(name) && cardish(q)) ??
    quotes.find((q) => String(q.provider).toLowerCase().includes(name));

  if (prefer === 'coinbase') {
    return byProvider('coinbase') ?? quotes.find(cardish) ?? quotes[0];
  }

  return (
    byProvider(prefer) ??
    byProvider('stripe') ??
    byProvider('meld') ??
    byProvider('blockchain') ??
    quotes.find(cardish) ??
    quotes[0]
  );
}

export function privyProviderHintFromQuote(provider: string): 'stripe' | 'meld' | 'moonpay' | 'coinbase' {
  const key = normalizeProvider(provider);
  if (key.includes('coinbase')) return 'coinbase';
  if (key.includes('moonpay')) return 'moonpay';
  if (key.includes('meld') || key.includes('blockchain')) return 'meld';
  return 'stripe';
}
