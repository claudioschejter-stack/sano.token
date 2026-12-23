import { describe, expect, it } from 'vitest';
import {
  PRIVY_FIAT_ONRAMP_BASE_CHAIN,
  privyFiatAssetForCountry,
  resolvePrivyFiatOnRampSource,
  shouldOfferPrivyOnRampForCountry
} from './privyOnRampPolicy';

describe('privyOnRampPolicy', () => {
  it('maps Argentina to USD (ARS needs Meld KYB Privy does not have yet)', () => {
    expect(privyFiatAssetForCountry('AR')).toBe('usd');
  });

  it('builds source assets with country default and global fallbacks, never ARS', () => {
    expect(resolvePrivyFiatOnRampSource('AR')).toEqual({
      assets: ['usd', 'eur'],
      defaultAsset: 'usd'
    });
    expect(resolvePrivyFiatOnRampSource('GB')).toEqual({
      assets: ['eur', 'usd'],
      defaultAsset: 'eur'
    });
    expect(resolvePrivyFiatOnRampSource('BR')).toEqual({
      assets: ['brl', 'usd', 'eur'],
      defaultAsset: 'brl'
    });
  });

  it('uses Base CAIP-2 chain id', () => {
    expect(PRIVY_FIAT_ONRAMP_BASE_CHAIN).toBe('eip155:8453');
  });

  it('offers Privy on-ramp in Argentina when Privy is configured', () => {
    process.env.EBANX_API_KEY = 'test';
    process.env.NEXT_PUBLIC_PRIVY_APP_ID = 'privy-test';
    expect(shouldOfferPrivyOnRampForCountry('AR')).toBe(true);
    delete process.env.EBANX_API_KEY;
  });
});
