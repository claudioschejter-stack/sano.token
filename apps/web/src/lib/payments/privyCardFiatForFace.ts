/**
 * Size the fiat amount so an on-ramp delivers ~`faceUsdc` after provider fees.
 *
 * Privy `depositFunds` / `useFiatOnramp` take a fiat `defaultAmount` (source).
 * Providers (Stripe, Blockchain.com via Meld) then deduct fees from the crypto
 * side — so passing face*1.028 underfunds. We invert a live receive ratio, or
 * fall back to calibrated haircuts observed in production.
 */

export type CardFiatSizingInput = {
  faceUsdc: number;
  /** Fiat the provider said you pay (source). */
  sourceAmount: number | null;
  /** USDC the provider said you receive (destination), when available. */
  destinationAmount: number | null;
  provider?: string | null;
  /** Small buffer so quote drift still clears the face (bps). Default 50 = 0.5%. */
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

/** Observed USDC-per-USD ratios when Sanova’s 2.8% gross-up was used as fiat. */
const PROVIDER_RECEIVE_RATIO: Record<string, number> = {
  stripe: 0.9588, // 102.80 → 98.57
  'stripe-sandbox': 0.9588,
  meld: 0.884, // 10.28 → 9.09 (Blockchain.com)
  'meld-sandbox': 0.884,
  blockchain: 0.884,
  moonpay: 0.95,
  'moonpay-sandbox': 0.95,
  coinbase: 0.96,
  'coinbase-sandbox': 0.96
};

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

/**
 * Compute fiat so that faceUsdc ≈ fiat * receiveRatio (after a small buffer).
 */
export function sizeCardFiatForFaceUsdc(input: CardFiatSizingInput): CardFiatSizingResult {
  const face = Math.max(0, input.faceUsdc);
  const buffer = 1 + Math.max(0, input.bufferBps ?? 50) / 10_000;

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

  const providerRatio = receiveRatioForProvider(input.provider);
  if (input.provider) {
    const fiatUsd = round2((face / providerRatio) * buffer);
    return {
      fiatUsd,
      estimatedUsdc: round2(fiatUsd * providerRatio),
      receiveRatio: providerRatio,
      source: 'provider_fallback'
    };
  }

  const fiatUsd = round2((face / STATIC_RECEIVE_RATIO) * buffer);
  return {
    fiatUsd,
    estimatedUsdc: round2(fiatUsd * STATIC_RECEIVE_RATIO),
    receiveRatio: STATIC_RECEIVE_RATIO,
    source: 'static_fallback'
  };
}
