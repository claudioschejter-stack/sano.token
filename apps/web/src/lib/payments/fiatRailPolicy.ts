/**
 * Who collects the money for each fiat lane, in one place.
 *
 * Cards: Macro where Macro is licensed (AR); Bridge is not a card acquirer.
 * Bank transfers: Bridge virtual account first (USD ACH/wire for AR; local
 * rails elsewhere). Macro hosted form is only the AR fallback when Bridge is
 * not configured.
 *
 * The country questions live in `fiatRailCoverage` so client components can ask
 * them without importing anything that reads credentials.
 */

import { isMacroClickConfigured } from './macroClick/config';
import { bridgeCollectsIn, macroCollectsIn, type FiatRailProviderId } from './fiatRailCoverage';

export { bridgeCollectsIn, macroCollectsIn, wireLaneRenderer } from './fiatRailCoverage';
export type { FiatRailProviderId, WireLaneRenderer } from './fiatRailCoverage';

export type FiatRailKind = 'card' | 'transfer';

export type FiatRailUnavailableReason =
  /** Neither Macro nor Bridge reaches this country for this lane. */
  | 'no_collector_for_country'
  /** The country's collector exists but its credentials are missing. */
  | 'collector_not_configured'
  /** Cards need a card acquirer; Bridge only opens bank accounts. */
  | 'no_card_acquirer_for_country';

export type FiatRailDecision = {
  /** The provider the checkout will actually use, or null when the lane is closed. */
  provider: FiatRailProviderId | null;
  configured: boolean;
  reason: FiatRailUnavailableReason | null;
};

export function resolveFiatRail(input: {
  country: string;
  kind: FiatRailKind;
  macroConfigured?: boolean;
  bridgeConfigured: boolean;
}): FiatRailDecision {
  const country = input.country.trim().toUpperCase();
  const macroConfigured = input.macroConfigured ?? isMacroClickConfigured();

  /**
   * Bridge opens bank accounts; it cannot take a card number. Cards stay on
   * Macro in Argentina (Privy on-ramp is layered on top in the card panel).
   */
  if (input.kind === 'card') {
    if (macroCollectsIn(country)) {
      return macroConfigured
        ? { provider: 'macro_click', configured: true, reason: null }
        : { provider: 'macro_click', configured: false, reason: 'collector_not_configured' };
    }
    return { provider: null, configured: false, reason: 'no_card_acquirer_for_country' };
  }

  // Bank transfer: Bridge VA first, Macro AR fallback only if Bridge is off.
  if (bridgeCollectsIn(country) && input.bridgeConfigured) {
    return { provider: 'bridge', configured: true, reason: null };
  }

  if (macroCollectsIn(country)) {
    return macroConfigured
      ? { provider: 'macro_click', configured: true, reason: null }
      : { provider: 'macro_click', configured: false, reason: 'collector_not_configured' };
  }

  if (bridgeCollectsIn(country)) {
    return { provider: 'bridge', configured: false, reason: 'collector_not_configured' };
  }

  return { provider: null, configured: false, reason: 'no_collector_for_country' };
}
