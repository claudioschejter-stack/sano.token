/**
 * Which countries each fiat collector reaches, and what the transfer lane should
 * therefore render.
 *
 * This is kept apart from `fiatRailPolicy` because the checkout panels are client
 * components: the policy reads credentials from the environment and Bridge's
 * client pulls in `node:crypto`, neither of which belongs in a browser bundle.
 * What a panel needs is only the country question, which is pure data.
 */

export type FiatRailProviderId = 'macro_click' | 'bridge';

/** Macro's licence is Argentine; nothing else is claimed. */
const MACRO_COLLECTION_COUNTRIES = new Set(['AR']);

/**
 * Countries where Bridge opens a virtual account the investor can wire into.
 *
 * Most get a local-currency VA (SPEI, Pix, SEPA, …). Argentina is the exception:
 * Bridge does not issue ARS accounts, but it does open a USD ACH/wire VA for
 * Argentine KYC'd customers — that is the bank-transfer lane for AR, while Macro
 * stays on cards.
 */
const BRIDGE_VIRTUAL_ACCOUNT_COUNTRIES = new Set([
  'US',
  'EU',
  'GB',
  'CA',
  'AU',
  'MX',
  'BR',
  'CO',
  'AR',
  'DE',
  'FR',
  'ES',
  'IT',
  'NL',
  'PT',
  'IE'
]);

export function macroCollectsIn(country: string): boolean {
  return MACRO_COLLECTION_COUNTRIES.has(country.trim().toUpperCase());
}

export function bridgeCollectsIn(country: string): boolean {
  return BRIDGE_VIRTUAL_ACCOUNT_COUNTRIES.has(country.trim().toUpperCase());
}

export type WireLaneRenderer = 'bridge_virtual_account' | 'macro_hosted_form' | 'unavailable';

/**
 * What the transfer lane should put on screen.
 *
 * Bank wires prefer Bridge virtual-account instructions (USD ACH/wire for AR).
 * Macro's hosted form is only the fallback when the resolver picked Macro
 * because Bridge credentials are missing.
 */
export function wireLaneRenderer(input: {
  provider: FiatRailProviderId;
  country: string;
}): WireLaneRenderer {
  if (input.provider === 'macro_click') {
    return macroCollectsIn(input.country) ? 'macro_hosted_form' : 'unavailable';
  }
  return bridgeCollectsIn(input.country) ? 'bridge_virtual_account' : 'unavailable';
}
