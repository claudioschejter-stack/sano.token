import { normalizePaymentCountry } from './paymentCountry';
export const PRIVY_ON_RAMP_OPTION_ID = 'privy_on_ramp';

/**
 * Fiat currencies available with Privy's default Stripe + MoonPay setup
 * (no Meld KYB). Asking for anything else — e.g. ARS — returns
 * "Unable to get quotes / Unsupported currency".
 *
 * See Privy docs: Stripe/MoonPay unlock USD, EUR, AUD, BRL by default;
 * the broader list needs Meld configured in the Privy Dashboard.
 */
const PRIVY_DEFAULT_PROVIDER_FIATS = new Set(['usd', 'eur', 'aud', 'brl']);

/**
 * Preferred fiat source by investor country. Values outside
 * PRIVY_DEFAULT_PROVIDER_FIATS are remapped to USD so the quote call succeeds.
 */
const PRIVY_FIAT_BY_COUNTRY: Record<string, string> = {
  AR: 'usd',
  MX: 'usd',
  BR: 'brl',
  IN: 'usd',
  US: 'usd',
  EU: 'eur',
  CN: 'usd',
  GB: 'eur',
  CA: 'usd',
  AU: 'aud',
  CO: 'usd',
  CL: 'usd',
  SG: 'usd'
};

export function isPrivyOnRampConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_PRIVY_APP_ID?.trim());
}

/** Privy on-ramp is available whenever Privy is configured (cards / Apple Pay). */
export function shouldOfferPrivyOnRampForCountry(_country: string): boolean {
  return isPrivyOnRampConfigured();
}

export function privyFiatAssetForCountry(country: string): string {
  const normalized = normalizePaymentCountry(country);
  const preferred = PRIVY_FIAT_BY_COUNTRY[normalized] ?? 'usd';
  return PRIVY_DEFAULT_PROVIDER_FIATS.has(preferred) ? preferred : 'usd';
}

/** Base mainnet CAIP-2 chain id for Privy fiat on-ramp destination. */
export const PRIVY_FIAT_ONRAMP_BASE_CHAIN = 'eip155:8453' as const;

const GLOBAL_FIAT_FALLBACKS = ['usd', 'eur'] as const;

/** Source currencies shown in Privy fiat on-ramp (country default + global fallbacks). */
export function resolvePrivyFiatOnRampSource(country: string): {
  assets: string[];
  defaultAsset: string;
} {
  const defaultAsset = privyFiatAssetForCountry(country);
  const assets = [...new Set([defaultAsset, ...GLOBAL_FIAT_FALLBACKS])].filter((asset) =>
    PRIVY_DEFAULT_PROVIDER_FIATS.has(asset)
  );
  return { assets, defaultAsset };
}

export type PrivyCardOnRampProvider = 'stripe' | 'coinbase' | 'moonpay';

/**
 * Prefer Stripe's card form for a direct debit/credit UX.
 *
 * Coinbase Onramp often forces account setup (“verify your information”) before
 * any card UI — that blocked AR investors. Brazil keeps Coinbase for BRL local
 * coverage; Privy still falls back if the preferred provider has no quote.
 */
const COINBASE_PREFERRED_COUNTRIES = new Set(['BR']);

export function preferredPrivyCardProviderForCountry(country: string): PrivyCardOnRampProvider {
  const normalized = normalizePaymentCountry(country);
  if (COINBASE_PREFERRED_COUNTRIES.has(normalized)) {
    return 'coinbase';
  }
  return 'stripe';
}
