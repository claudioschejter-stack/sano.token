import { isMacroClickConfigured } from './macroClick/config';
import { getBridgeApiKey } from './bridgeClient';
import { ripioConfigured } from './ripioAvailability';
import { normalizePaymentCountry, isPaymentCountrySanctioned } from './paymentCountry';

/**
 * One local rail per country, instead of one integration per wallet.
 *
 * Mercado Pago, Ualá, Lemon, Belo and Naranja X all read the same Argentine
 * interoperable QR. Nubank, PicPay and Inter all read the same Pix code. They
 * are not separate integrations: they are separate front doors to the same
 * national rail, and integrating them one by one is the wrong axis. Picking the
 * rail from the investor's country is what turns fourteen payment options into a
 * single button.
 *
 * The investor never chooses a provider here. They see the name of the thing
 * they already use to pay for coffee.
 */

export type LocalRailId =
  | 'pix'
  | 'spei'
  | 'bre_b'
  | 'ars_cvu'
  | 'ars_bank'
  | 'sepa'
  | 'ach'
  | 'fps';

export type LocalRailPresentation =
  /** A code the investor's wallet scans, or their phone opens directly. */
  | 'qr'
  /** Account details to copy into their banking app. */
  | 'account_details'
  /** The provider's own hosted page. */
  | 'hosted';

export type LocalWalletRail = {
  railId: LocalRailId;
  /** What the button says: the rail's own name where people know it. */
  label: string;
  /** Provider that actually collects the money. */
  provider: 'bridge' | 'macro_click' | 'ripio';
  presentation: LocalRailPresentation;
  /** Settles in seconds or minutes, as opposed to business days. */
  instant: boolean;
  settlementHint: string;
  /** False when the provider is not configured in this environment. */
  configured: boolean;
};

export type LocalWalletRailResolution =
  | { available: true; rail: LocalWalletRail }
  | { available: false; reason: 'SANCTIONED_COUNTRY' | 'NO_LOCAL_RAIL' | 'PROVIDER_NOT_CONFIGURED'; country: string; rail?: LocalWalletRail };

const EUR_COUNTRIES = new Set([
  'EU', 'DE', 'FR', 'ES', 'IT', 'NL', 'PT', 'IE', 'AT', 'BE', 'FI', 'GR', 'LU', 'SK', 'SI', 'EE', 'LV', 'LT', 'CY', 'MT'
]);

/**
 * The rail a country's wallets speak, before asking whether it is switched on.
 * Kept separate from availability so the UI can explain "coming soon" rather
 * than pretending the country has no rail at all.
 */
function railForCountry(country: string): Omit<LocalWalletRail, 'configured'> | null {
  if (country === 'BR') {
    return {
      railId: 'pix',
      label: 'Pix',
      provider: 'bridge',
      presentation: 'qr',
      instant: true,
      settlementHint: 'Llega en minutos'
    };
  }
  if (country === 'MX') {
    return {
      railId: 'spei',
      label: 'SPEI',
      provider: 'bridge',
      presentation: 'account_details',
      instant: true,
      settlementHint: 'Llega en segundos, las 24 horas'
    };
  }
  if (country === 'CO') {
    return {
      railId: 'bre_b',
      label: 'Bre-B',
      provider: 'bridge',
      presentation: 'account_details',
      instant: true,
      settlementHint: 'Llega en minutos'
    };
  }
  if (country === 'AR') {
    /**
     * Bridge issues no ARS virtual accounts, so Argentina runs on Ripio, which
     * hands back a CVU and alias per order and sends USDC straight to the Base
     * treasury. A CVU is the Argentine equivalent of a CLABE: every wallet in
     * the country — Mercado Pago, Ualá, Lemon, Belo — can transfer to one, which
     * is what makes a single instrument reach all of them.
     *
     * It also solves attribution for free: the CVU belongs to that order, so the
     * payer never has to type a reference somebody could get wrong.
     */
    return {
      railId: 'ars_cvu',
      label: 'CVU o alias',
      provider: 'ripio',
      presentation: 'account_details',
      instant: true,
      settlementHint: 'Llega en minutos y se convierte a USDC automáticamente'
    };
  }
  if (EUR_COUNTRIES.has(country)) {
    return {
      railId: 'sepa',
      label: 'SEPA',
      provider: 'bridge',
      presentation: 'account_details',
      instant: false,
      settlementHint: '1 a 2 días hábiles'
    };
  }
  if (country === 'GB') {
    return {
      railId: 'fps',
      label: 'Faster Payments',
      provider: 'bridge',
      presentation: 'account_details',
      instant: true,
      settlementHint: 'Llega en minutos'
    };
  }
  if (country === 'US') {
    return {
      railId: 'ach',
      label: 'Transferencia bancaria',
      provider: 'bridge',
      presentation: 'account_details',
      instant: false,
      settlementHint: '1 a 3 días hábiles'
    };
  }
  return null;
}

function providerConfigured(provider: LocalWalletRail['provider']): boolean {
  if (provider === 'macro_click') return isMacroClickConfigured();
  if (provider === 'ripio') return ripioConfigured();
  return Boolean(getBridgeApiKey());
}

/**
 * The rail for a bank transfer, which is not always the wallet rail.
 *
 * In most countries one instrument serves both: a CLABE is paid from a banking
 * app or from Nu, indistinguishably. Argentina is the exception — virtual wallets
 * still use Ripio's CVU / Mercado Pago QR, while bank transfer uses a Bridge USD
 * virtual account (ACH/wire). Macro's hosted form is only the fallback when
 * Bridge credentials are missing.
 */
function bankRailForCountry(country: string): Omit<LocalWalletRail, 'configured'> | null {
  if (country === 'AR') {
    if (providerConfigured('bridge')) {
      return {
        railId: 'ars_bank',
        label: 'Transferencia bancaria',
        provider: 'bridge',
        presentation: 'account_details',
        instant: false,
        settlementHint: '1 a 3 días hábiles (ACH/Wire USD → USDC Base)'
      };
    }
    return {
      railId: 'ars_bank',
      label: 'Transferencia bancaria',
      provider: 'macro_click',
      presentation: 'hosted',
      instant: false,
      settlementHint: 'Los tokens se acreditan cuando Sanova convierte el pago a USDC'
    };
  }
  return railForCountry(country);
}

/** The bank-transfer option for a country, resolved like the wallet one. */
export function resolveLocalBankRail(countryInput?: string | null): LocalWalletRailResolution {
  const country = normalizePaymentCountry(countryInput);

  if (isPaymentCountrySanctioned(country)) {
    return { available: false, reason: 'SANCTIONED_COUNTRY', country };
  }

  const base = bankRailForCountry(country);
  if (!base) {
    return { available: false, reason: 'NO_LOCAL_RAIL', country };
  }

  const configured = providerConfigured(base.provider);
  const rail: LocalWalletRail = { ...base, configured };
  return configured
    ? { available: true, rail }
    : { available: false, reason: 'PROVIDER_NOT_CONFIGURED', country, rail };
}

/** The single local option to offer this investor, or why there is none. */
export function resolveLocalWalletRail(countryInput?: string | null): LocalWalletRailResolution {
  const country = normalizePaymentCountry(countryInput);

  if (isPaymentCountrySanctioned(country)) {
    return { available: false, reason: 'SANCTIONED_COUNTRY', country };
  }

  const base = railForCountry(country);
  if (!base) {
    return { available: false, reason: 'NO_LOCAL_RAIL', country };
  }

  const configured = providerConfigured(base.provider);
  const rail: LocalWalletRail = { ...base, configured };

  if (!configured) {
    return { available: false, reason: 'PROVIDER_NOT_CONFIGURED', country, rail };
  }

  return { available: true, rail };
}

/** Every country with a rail, for admin visibility into real coverage. */
export function localWalletRailCoverage(): Array<{ country: string; rail: LocalWalletRail }> {
  const countries = ['AR', 'BR', 'MX', 'CO', 'US', 'GB', ...EUR_COUNTRIES];
  const seen = new Set<string>();
  const rows: Array<{ country: string; rail: LocalWalletRail }> = [];

  for (const country of countries) {
    if (seen.has(country)) continue;
    seen.add(country);
    const base = railForCountry(country);
    if (!base) continue;
    rows.push({ country, rail: { ...base, configured: providerConfigured(base.provider) } });
  }

  return rows;
}
