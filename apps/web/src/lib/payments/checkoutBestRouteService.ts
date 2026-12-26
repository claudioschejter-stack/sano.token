import { getStablecoinNetwork } from './stablecoinNetworks';
import { getBridgeApiKey } from './bridgeClient';
import { mercadoPagoAccessToken } from './mercadoPagoClient';
import { isMercadoPagoPixConfigured } from './mercadoPagoPix/config';
import { ripioConfigured } from './ripioClient';
import { isMacroClickConfigured } from './macroClick/config';
import { resolveFiatRail } from './fiatRailPolicy';
import { quoteBaseCryptoCheckoutGasUsd } from './baseUserPaysGasQuote';
import { isArsFxRateConfigured, resolveArsPerUsd } from './arsFxRate';
import { fetchLiveUsdArsRate } from './liveUsdArsRate';
import { investorGasCoverageUsd } from './investorGasCoverage';
import { isPrivyOnRampConfigured } from './privyOnRampPolicy';
import {
  CHECKOUT_QUOTE_TTL_SECONDS,
  checkoutQuoteExpiresAt
} from './checkoutQuoteTtl';
import { resolveArsChargeForUsdc } from './effectiveArsRate';
import { createRipioQuoteFetcher } from './ripioArsQuote';

// ---------------------------------------------------------------------------
// FX table (fallback rates; ARS prefers env + live mid-market over this table)
// ---------------------------------------------------------------------------

const FX_TABLE: Record<string, { currency: string; rate: number }> = {
  AR: { currency: 'ARS', rate: 1050 },
  BR: { currency: 'BRL', rate: 5.7 },
  MX: { currency: 'MXN', rate: 17.2 },
  CO: { currency: 'COP', rate: 4100 },
  CL: { currency: 'CLP', rate: 920 },
  PE: { currency: 'PEN', rate: 3.8 },
  EU: { currency: 'EUR', rate: 0.92 },
  GB: { currency: 'GBP', rate: 0.79 },
  CA: { currency: 'CAD', rate: 1.36 },
  AU: { currency: 'AUD', rate: 1.55 },
  IN: { currency: 'INR', rate: 83.5 }
};

/**
 * @deprecated Fixed estimate removed — crypto checkout uses live Base User-pays gas quotes.
 * Kept as a last-resort fallback only when RPC/price oracles fail.
 */
export const CRYPTO_BASE_GAS_USD = 0.02;

/**
 * Small FX buffer (bps) baked into local-currency methods so the displayed total
 * covers gateway FX + conversion to USDC on Base.
 */
const FX_BUFFER_BPS = 20;

/**
 * On-ramp / conversion to USDC on Base (buyer-paid). Applied on top of the
 * collector fee so treasury still receives the face USDC token price.
 */
const ONRAMP_BPS = 80;

/**
 * Buyer-paid fee table. Totals are grossed up so Sanova treasury receives the
 * cart face value (e.g. 20 USDC/token) and never less.
 */
const FEES = {
  mercado_pago_wallet: 280,
  pix_br: 25,
  ripio_onramp: 140,
  macro_card: 199,
  macro_wire: 80,
  bridge_wire: 80,
  /** Covers typical Stripe/Meld card + on-ramp haircut until live quote refines. */
  privy_card: 420
} as const;

export type CheckoutFeeLineKind =
  | 'investment'
  | 'wallet_fee'
  | 'card_fee'
  | 'wire_fee'
  | 'onramp_fee'
  | 'network_fee'
  | 'fx_buffer';

export type CheckoutFeeLine = {
  kind: CheckoutFeeLineKind;
  /** Amount in the lane display currency (or USDC for crypto). */
  amount: number;
  /** Parallel USD / USDC amount for sorting and cheapest comparison. */
  amountUsd: number;
  bps: number;
};

function round2(n: number): number {
  return Number(n.toFixed(2));
}

function round6(n: number): number {
  return Number(n.toFixed(6));
}

function resolveFxRate(country: string, arsPerUsd?: number): { currency: string; rate: number } {
  if (country === 'AR') {
    const rate =
      typeof arsPerUsd === 'number' && Number.isFinite(arsPerUsd) && arsPerUsd > 0
        ? arsPerUsd
        : resolveArsPerUsd('MERCADOPAGO_FX_ARS');
    return { currency: 'ARS', rate };
  }
  const fx = FX_TABLE[country.toUpperCase()];
  if (!fx) return { currency: 'USD', rate: 1 };
  return fx;
}

/**
 * Gross-up face USDC so after collector + onramp + FX buffer fees the buyer still
 * funds at least `faceUsdc` into treasury.
 *
 * Additive bps: face * (1 + sumBps/10_000). Simple, transparent, never underfunds.
 */
export function buyerPaysFromFace(input: {
  faceUsdc: number;
  collectorBps?: number;
  onrampBps?: number;
  fxBufferBps?: number;
  extraUsd?: number;
}): { totalUsd: number; feeBps: number } {
  const collectorBps = Math.max(0, input.collectorBps ?? 0);
  const onrampBps = Math.max(0, input.onrampBps ?? 0);
  const fxBufferBps = Math.max(0, input.fxBufferBps ?? 0);
  const feeBps = collectorBps + onrampBps + fxBufferBps;
  const totalUsd = input.faceUsdc * (1 + feeBps / 10_000) + Math.max(0, input.extraUsd ?? 0);
  return { totalUsd, feeBps };
}

function toLocal(totalUsd: number, country: string, arsPerUsd?: number): {
  totalLocal: number;
  displayCurrency: string;
} {
  const fx = resolveFxRate(country, arsPerUsd);
  return {
    totalLocal: round2(totalUsd * fx.rate),
    displayCurrency: fx.currency
  };
}

function feeLineUsd(kind: CheckoutFeeLineKind, amountUsd: number, bps: number): CheckoutFeeLine {
  return {
    kind,
    amount: round6(amountUsd),
    amountUsd: round6(amountUsd),
    bps
  };
}

function feeLineLocal(
  kind: CheckoutFeeLineKind,
  amountUsd: number,
  bps: number,
  country: string,
  arsPerUsd?: number
): CheckoutFeeLine {
  const local = toLocal(amountUsd, country, arsPerUsd);
  return {
    kind,
    amount: local.totalLocal,
    amountUsd: round6(amountUsd),
    bps
  };
}

export type CheckoutArsQuoteSource = 'ripio' | 'live' | 'env' | 'static';

/**
 * Fallback USD→ARS when Ripio's purchase quote is unavailable.
 * Prefer live mid-market over stale env/static (~1050) so the menu cannot
 * understate pesos by tens of percent.
 */
async function resolveCheckoutArsPerUsdFallback(): Promise<{
  rate: number;
  source: Exclude<CheckoutArsQuoteSource, 'ripio'>;
}> {
  const live = await fetchLiveUsdArsRate();
  if (live) {
    return { rate: live, source: 'live' };
  }
  if (isArsFxRateConfigured('MERCADOPAGO_FX_ARS') || isArsFxRateConfigured()) {
    return { rate: resolveArsPerUsd('MERCADOPAGO_FX_ARS'), source: 'env' };
  }
  return { rate: resolveArsPerUsd('MERCADOPAGO_FX_ARS'), source: 'static' };
}

/**
 * Pesos the buyer must pay so treasury receives `faceUsdc` after Ripio converts.
 * This is the same quote path Macro/Ripio checkout uses to charge — not a
 * mid-market FX table and not the stale 1050 default.
 */
async function resolveArUsdcPurchaseQuote(input: {
  faceUsdc: number;
  userId?: string | null;
  userEmail?: string | null;
  paymentOptionRail?: string | null;
}): Promise<{
  arsToCharge: number;
  effectiveArsPerUsdc: number;
  source: CheckoutArsQuoteSource;
  marginPercent: number;
}> {
  const email = input.userEmail?.trim();
  const userId = input.userId?.trim();

  if (ripioConfigured() && email && userId) {
    try {
      const decision = await resolveArsChargeForUsdc({
        targetUsdc: input.faceUsdc,
        fetchQuote: createRipioQuoteFetcher({
          userId,
          userEmail: email,
          paymentOptionRail: input.paymentOptionRail
        })
      });
      if (decision.source === 'quote' && decision.effectiveArsPerUsdc && decision.arsToCharge > 0) {
        return {
          arsToCharge: decision.arsToCharge,
          effectiveArsPerUsdc: decision.effectiveArsPerUsdc,
          source: 'ripio',
          marginPercent: decision.marginPercent
        };
      }
    } catch (error) {
      console.warn('[checkout-methods] Ripio ARS purchase quote failed; falling back', error);
    }
  }

  const fallback = await resolveCheckoutArsPerUsdFallback();
  const marginPercent = 1.5;
  const arsToCharge = Math.ceil(input.faceUsdc * fallback.rate * (1 + marginPercent / 100) * 100) / 100;
  return {
    arsToCharge,
    effectiveArsPerUsdc: fallback.rate * (1 + marginPercent / 100),
    source: fallback.source,
    marginPercent
  };
}

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export type SimplifiedFiatWalletMethod = {
  provider: 'mercado_pago' | null;
  configured: boolean;
  /** Face token value that must land in treasury (never less). */
  faceUsdc: number;
  totalUsd: number;
  totalLocal: number;
  displayCurrency: string;
  feeBps: number;
  /** Wallet / collector commission (bps). */
  walletFeeBps: number;
  /** On-ramp / conversion to USDC Base (bps). */
  onrampFeeBps: number;
  feeLines: CheckoutFeeLine[];
  widgetUrl: string | null;
  mpPreferenceId: string | null;
  staticQrData: string | null;
};

export type SimplifiedCryptoWalletMethod = {
  configured: boolean;
  faceUsdc: number;
  totalUsd: number;
  displayCurrency: 'USDC';
  feeBps: number;
  /** Live User-pays gas quote (USDC) already included in totalUsd. */
  networkFeeUsd: number;
  /** Platform delivery / whitelist coverage included in totalUsd. */
  coverageUsd: number;
  feeLines: CheckoutFeeLine[];
  /** ISO timestamp of the gas quote (null when fallback constant was used). */
  networkFeeQuotedAt: string | null;
  /** Quote validity window in seconds for the crypto panel countdown. */
  networkFeeQuoteTtlSec: number;
  stablecoinNetwork: string;
};

export type SimplifiedCardMethod = {
  provider: 'privy' | 'macro_click';
  configured: boolean;
  faceUsdc: number;
  /** All-in buyer cost in USD (card + on-ramp). Card lane always previews in USD. */
  totalUsd: number;
  totalLocal: number;
  displayCurrency: 'USD';
  feeBps: number;
  cardFeeBps: number;
  onrampFeeBps: number;
  feeLines: CheckoutFeeLine[];
  widgetUrl: string | null;
  mpPublicKey: string | null;
  mpSandbox: boolean;
};

export type SimplifiedWireMethod = {
  provider: 'macro_click' | 'bridge';
  configured: boolean;
  faceUsdc: number;
  totalUsd: number;
  totalLocal: number;
  displayCurrency: string;
  feeBps: number;
  wireFeeBps: number;
  onrampFeeBps: number;
  feeLines: CheckoutFeeLine[];
  widgetUrl: string | null;
};

export type SimplifiedRipioMethod = {
  configured: boolean;
  faceUsdc: number;
  totalUsd: number;
  displayCurrency: 'ARS' | 'USD';
  totalLocal: number;
  feeBps: number;
  walletFeeBps: number;
  onrampFeeBps: number;
  feeLines: CheckoutFeeLine[];
};

export type CheckoutBestRoutes = {
  /** Cart face value in USDC — what treasury must receive for the tokens. */
  faceUsdc: number;
  fiatWallet: SimplifiedFiatWalletMethod;
  cryptoWallet: SimplifiedCryptoWalletMethod;
  card: SimplifiedCardMethod;
  wire: SimplifiedWireMethod;
  ripio: SimplifiedRipioMethod;
  treasuryAddress: string | null;
  country: string;
  /** ISO timestamp when this quote was computed. */
  quotedAt: string;
  /** ISO timestamp when this quote expires (3 minutes). */
  quoteExpiresAt: string;
  quoteTtlSeconds: number;
  /** Where ARS totals came from — prefer `ripio` (live purchase quote). */
  arsQuoteSource: CheckoutArsQuoteSource | null;
  /** Effective ARS per USDC used for local lanes (Ripio all-in when available). */
  arsPerUsdc: number | null;
  /** Cheapest configured lane id for the selector badge. */
  cheapestLaneId: 'crypto_wallet' | 'fiat_wallet' | 'ripio' | 'card' | 'wire' | null;
};

function bridgeApiConfigured(): boolean {
  return Boolean(getBridgeApiKey());
}

function fiatConfiguredForCountry(country: string): boolean {
  // Show the virtual-wallet lane when Mercado Pago credentials exist.
  // QR creation still requires MP_EXTERNAL_POS_ID and surfaces a clear error
  // inside FiatWalletPanel if the POS is missing — do not hide the lane.
  if (country === 'AR') return Boolean(mercadoPagoAccessToken());
  if (country === 'BR') return isMercadoPagoPixConfigured();
  return false;
}

function fiatProviderForCountry(country: string): 'mercado_pago' | null {
  if (country === 'AR' || country === 'BR') return 'mercado_pago';
  return null;
}

function pickCheapestLane(routes: Omit<CheckoutBestRoutes, 'cheapestLaneId'>): CheckoutBestRoutes['cheapestLaneId'] {
  const candidates: Array<{ id: NonNullable<CheckoutBestRoutes['cheapestLaneId']>; total: number; ok: boolean }> = [
    { id: 'crypto_wallet', total: routes.cryptoWallet.totalUsd, ok: routes.cryptoWallet.configured },
    { id: 'ripio', total: routes.ripio.totalUsd, ok: routes.ripio.configured },
    { id: 'fiat_wallet', total: routes.fiatWallet.totalUsd, ok: routes.fiatWallet.configured },
    { id: 'wire', total: routes.wire.totalUsd, ok: routes.wire.configured },
    { id: 'card', total: routes.card.totalUsd, ok: routes.card.configured }
  ];
  const usable = candidates.filter((row) => row.ok && Number.isFinite(row.total));
  if (usable.length === 0) return null;
  return usable.reduce((best, row) => (row.total < best.total ? row : best)).id;
}

// ---------------------------------------------------------------------------
// Main resolver
// ---------------------------------------------------------------------------

export async function resolveCheckoutBestRoutes(input: {
  amountUsd: number;
  country: string;
  referenceId: string;
  investorName?: string;
  /** Optional Sanova wallet — improves eth_estimateGas accuracy. */
  payerAddress?: string | null;
  /** Logged-in investor — required for Ripio purchase quotes. */
  userId?: string | null;
  userEmail?: string | null;
  /** Deposit funds the Privy wallet; purchase buys tokens (includes settlement gas). */
  mode?: 'deposit' | 'purchase';
}): Promise<CheckoutBestRoutes> {
  const faceUsdc = Math.max(0, Number(input.amountUsd) || 0);
  const c = input.country.toUpperCase();
  const treasuryAddress = getStablecoinNetwork('BASE').treasuryAddress;
  const quotedAtMs = Date.now();
  const quotedAt = new Date(quotedAtMs).toISOString();
  const quoteExpiresAt = new Date(checkoutQuoteExpiresAt(quotedAtMs)).toISOString();

  /**
   * AR pesos come from Ripio's live USDC purchase quote (same path as charge).
   * That is the only rate that matches what the buyer will actually pay to land
   * `faceUsdc` in treasury after Ripio fees.
   */
  let arsQuoteSource: CheckoutArsQuoteSource | null = null;
  let arsPerUsdc: number | null = null;
  let ripioArsToCharge: number | null = null;
  /** Mid-market ARS for converting local totals into comparable USD (cheapest badge). */
  let arsMidMarket: number | null = null;
  if (c === 'AR') {
    const [purchase, liveMid] = await Promise.all([
      resolveArUsdcPurchaseQuote({
        faceUsdc,
        userId: input.userId,
        userEmail: input.userEmail,
        paymentOptionRail: 'bank_transfer'
      }),
      fetchLiveUsdArsRate()
    ]);
    arsQuoteSource = purchase.source;
    arsPerUsdc = purchase.effectiveArsPerUsdc;
    ripioArsToCharge = purchase.arsToCharge;
    arsMidMarket = liveMid ?? purchase.effectiveArsPerUsdc;
  }

  const arsPerUsd = arsPerUsdc ?? undefined;
  const arsToComparableUsd = (arsAmount: number): number =>
    round2(arsAmount / (arsMidMarket && arsMidMarket > 0 ? arsMidMarket : arsPerUsdc || 1));

  // --- Fiat wallet (AR = Mercado Pago + Ripio on-ramp ARS, BR = Pix + on-ramp) ---
  const walletFeeBps = c === 'BR' ? FEES.pix_br : FEES.mercado_pago_wallet;
  let fiatWallet: SimplifiedFiatWalletMethod;
  if (c === 'AR' && ripioArsToCharge != null && arsPerUsdc != null) {
    /**
     * Ripio ARS already covers on-ramp fees to land face USDC. Gross up for the
     * Mercado Pago collector fee so after MP takes its cut we still fund Ripio.
     */
    const mpGrossArs = Math.ceil(ripioArsToCharge * (1 + walletFeeBps / 10_000) * 100) / 100;
    const investmentArs = round2(faceUsdc * arsPerUsdc);
    const onrampArs = round2(Math.max(0, ripioArsToCharge - investmentArs));
    const walletFeeArs = round2(Math.max(0, mpGrossArs - ripioArsToCharge));
    fiatWallet = {
      provider: fiatProviderForCountry(c),
      configured: fiatConfiguredForCountry(c),
      faceUsdc,
      totalUsd: arsToComparableUsd(mpGrossArs),
      totalLocal: mpGrossArs,
      displayCurrency: 'ARS',
      feeBps: walletFeeBps,
      walletFeeBps,
      onrampFeeBps: 0,
      feeLines: [
        { kind: 'investment', amount: investmentArs, amountUsd: faceUsdc, bps: 0 },
        { kind: 'onramp_fee', amount: onrampArs, amountUsd: round6(onrampArs / arsPerUsdc), bps: 0 },
        {
          kind: 'wallet_fee',
          amount: walletFeeArs,
          amountUsd: round6(walletFeeArs / arsPerUsdc),
          bps: walletFeeBps
        }
      ],
      widgetUrl: null,
      mpPreferenceId: null,
      staticQrData: process.env.FIAT_STATIC_QR_DATA?.trim() || null
    };
  } else {
    const fiatOnrampBps = ONRAMP_BPS;
    const fiatGross = buyerPaysFromFace({
      faceUsdc,
      collectorBps: walletFeeBps,
      onrampBps: fiatOnrampBps,
      fxBufferBps: FX_BUFFER_BPS
    });
    const fiatLocal = toLocal(fiatGross.totalUsd, c, arsPerUsd);
    const fiatWalletFeeUsd = faceUsdc * (walletFeeBps / 10_000);
    const fiatOnrampUsd = faceUsdc * (fiatOnrampBps / 10_000);
    const fiatFxUsd = faceUsdc * (FX_BUFFER_BPS / 10_000);
    fiatWallet = {
      provider: fiatProviderForCountry(c),
      configured: fiatConfiguredForCountry(c),
      faceUsdc,
      totalUsd: round2(fiatGross.totalUsd),
      totalLocal: fiatLocal.totalLocal,
      displayCurrency: fiatLocal.displayCurrency,
      feeBps: fiatGross.feeBps,
      walletFeeBps,
      onrampFeeBps: fiatOnrampBps,
      feeLines: [
        feeLineLocal('investment', faceUsdc, 0, c, arsPerUsd),
        feeLineLocal('wallet_fee', fiatWalletFeeUsd, walletFeeBps, c, arsPerUsd),
        feeLineLocal('onramp_fee', fiatOnrampUsd, fiatOnrampBps, c, arsPerUsd),
        feeLineLocal('fx_buffer', fiatFxUsd, FX_BUFFER_BPS, c, arsPerUsd)
      ],
      widgetUrl: null,
      mpPreferenceId: null,
      staticQrData: process.env.FIAT_STATIC_QR_DATA?.trim() || null
    };
  }

  // --- Crypto wallet: face + live User-pays gas + delivery coverage ---
  // Deposit = receive USDC into Privy (sender pays external gas). No Sanova settlement gas.
  const isDeposit = input.mode === 'deposit';
  let networkFeeUsd = isDeposit ? 0 : CRYPTO_BASE_GAS_USD;
  let networkFeeQuotedAt: string | null = null;
  if (!isDeposit) {
    try {
      const [transferQuote, vaultQuote] = await Promise.all([
        quoteBaseCryptoCheckoutGasUsd({
          amountUsd: faceUsdc,
          fromAddress: input.payerAddress,
          path: 'transfer'
        }),
        quoteBaseCryptoCheckoutGasUsd({
          amountUsd: faceUsdc,
          fromAddress: input.payerAddress,
          path: 'vault'
        })
      ]);
      const gasQuote =
        vaultQuote.networkFeeUsd >= transferQuote.networkFeeUsd ? vaultQuote : transferQuote;
      networkFeeUsd = gasQuote.networkFeeUsd;
      networkFeeQuotedAt = gasQuote.quotedAt;
    } catch (error) {
      console.warn('[checkout-methods] live gas quote failed; using fallback', error);
    }
  }
  const coverageUsd = isDeposit ? 0 : investorGasCoverageUsd();
  const cryptoTotalUsd = round6(faceUsdc + networkFeeUsd + coverageUsd);
  const cryptoWallet: SimplifiedCryptoWalletMethod = {
    configured: Boolean(treasuryAddress),
    faceUsdc,
    totalUsd: cryptoTotalUsd,
    displayCurrency: 'USDC',
    feeBps: 0,
    networkFeeUsd,
    coverageUsd,
    feeLines: [
      feeLineUsd('investment', faceUsdc, 0),
      ...(networkFeeUsd + coverageUsd > 0
        ? [feeLineUsd('network_fee', networkFeeUsd + coverageUsd, 0)]
        : [])
    ],
    networkFeeQuotedAt,
    networkFeeQuoteTtlSec: CHECKOUT_QUOTE_TTL_SECONDS,
    stablecoinNetwork: 'BASE'
  };

  // --- Card: Privy on-ramp first (card → USDC Base); Macro only as fallback ---
  const macroReady = isMacroClickConfigured();
  const cardRail = resolveFiatRail({
    country: c,
    kind: 'card',
    macroConfigured: macroReady,
    bridgeConfigured: bridgeApiConfigured()
  });
  const privyCardReady = isPrivyOnRampConfigured();
  const usePrivyCard = privyCardReady;
  const useMacroCard =
    !usePrivyCard && cardRail.provider === 'macro_click' && cardRail.configured;
  const cardFeeBps = usePrivyCard ? FEES.privy_card : FEES.macro_card;
  const cardOnrampBps = ONRAMP_BPS;
  const cardGross = buyerPaysFromFace({
    faceUsdc,
    collectorBps: cardFeeBps,
    onrampBps: cardOnrampBps,
    fxBufferBps: FX_BUFFER_BPS
  });
  const card: SimplifiedCardMethod = {
    provider: usePrivyCard ? 'privy' : 'macro_click',
    configured: usePrivyCard || useMacroCard,
    faceUsdc,
    totalUsd: round2(cardGross.totalUsd),
    totalLocal: round2(cardGross.totalUsd),
    displayCurrency: 'USD',
    feeBps: cardGross.feeBps,
    cardFeeBps,
    onrampFeeBps: cardOnrampBps,
    feeLines: [
      feeLineUsd('investment', faceUsdc, 0),
      feeLineUsd('card_fee', faceUsdc * (cardFeeBps / 10_000), cardFeeBps),
      feeLineUsd('onramp_fee', faceUsdc * (cardOnrampBps / 10_000), cardOnrampBps),
      feeLineUsd('fx_buffer', faceUsdc * (FX_BUFFER_BPS / 10_000), FX_BUFFER_BPS)
    ],
    widgetUrl: null,
    mpPublicKey: null,
    mpSandbox: false
  };

  // --- Transfer: Bridge VA (USD ACH/wire for AR) first; Macro AR only as fallback ---
  const wireRail = resolveFiatRail({
    country: c,
    kind: 'transfer',
    macroConfigured: macroReady,
    bridgeConfigured: bridgeApiConfigured()
  });
  const useBridgeWire = wireRail.provider === 'bridge';
  const wireFeeBps = useBridgeWire ? FEES.bridge_wire : FEES.macro_wire;
  let wire: SimplifiedWireMethod;
  if (c === 'AR' && !useBridgeWire && ripioArsToCharge != null && arsPerUsdc != null) {
    // Macro fallback only when Bridge is not configured. Still quote in USD.
    const wireGrossArs = Math.ceil(ripioArsToCharge * (1 + wireFeeBps / 10_000) * 100) / 100;
    const totalUsd = arsToComparableUsd(wireGrossArs);
    const onrampUsd = round6(Math.max(0, arsToComparableUsd(ripioArsToCharge) - faceUsdc));
    const wireFeeUsd = round6(Math.max(0, totalUsd - arsToComparableUsd(ripioArsToCharge)));
    wire = {
      provider: 'macro_click',
      configured: wireRail.configured,
      faceUsdc,
      totalUsd: round2(totalUsd),
      totalLocal: wireGrossArs,
      displayCurrency: 'USD',
      feeBps: wireFeeBps,
      wireFeeBps,
      onrampFeeBps: 0,
      feeLines: [
        feeLineUsd('investment', faceUsdc, 0),
        feeLineUsd('onramp_fee', onrampUsd, 0),
        feeLineUsd('wire_fee', wireFeeUsd, wireFeeBps)
      ],
      widgetUrl: null
    };
  } else if (useBridgeWire) {
    // Bridge VA: investor wires USD (or local fiat) to a virtual account.
    // Quote only the Bridge developer fee, always in USD — never invent ARS
    // lines or brand the processor in the buyer-facing breakdown.
    const bridgeFeeBps = FEES.bridge_wire;
    const bridgeGross = buyerPaysFromFace({
      faceUsdc,
      collectorBps: bridgeFeeBps,
      onrampBps: 0,
      fxBufferBps: 0
    });
    wire = {
      provider: 'bridge',
      configured: wireRail.configured,
      faceUsdc,
      totalUsd: round2(bridgeGross.totalUsd),
      totalLocal: round2(bridgeGross.totalUsd),
      displayCurrency: 'USD',
      feeBps: bridgeGross.feeBps,
      wireFeeBps: bridgeFeeBps,
      onrampFeeBps: 0,
      feeLines: [
        feeLineUsd('investment', faceUsdc, 0),
        feeLineUsd('wire_fee', faceUsdc * (bridgeFeeBps / 10_000), bridgeFeeBps)
      ],
      widgetUrl: null
    };
  } else {
    const wireOnrampBps = ONRAMP_BPS;
    const wireGross = buyerPaysFromFace({
      faceUsdc,
      collectorBps: wireFeeBps,
      onrampBps: wireOnrampBps,
      fxBufferBps: FX_BUFFER_BPS
    });
    wire = {
      provider: 'macro_click',
      configured: wireRail.configured,
      faceUsdc,
      totalUsd: round2(wireGross.totalUsd),
      totalLocal: round2(wireGross.totalUsd),
      displayCurrency: 'USD',
      feeBps: wireGross.feeBps,
      wireFeeBps,
      onrampFeeBps: wireOnrampBps,
      feeLines: [
        feeLineUsd('investment', faceUsdc, 0),
        feeLineUsd('wire_fee', faceUsdc * (wireFeeBps / 10_000), wireFeeBps),
        feeLineUsd('onramp_fee', faceUsdc * (wireOnrampBps / 10_000), wireOnrampBps),
        feeLineUsd('fx_buffer', faceUsdc * (FX_BUFFER_BPS / 10_000), FX_BUFFER_BPS)
      ],
      widgetUrl: null
    };
  }

  // --- Ripio: AR e-wallet that on-ramps straight to treasury (live Ripio ARS) ---
  // Deposits use Mercado Pago QR (Modo / MP) for virtual wallets; Ripio checkout
  // often cannot mint a deposit URL, so keep it purchase-only.
  const ripioEnabled = c === 'AR' && ripioConfigured() && !isDeposit;
  let ripio: SimplifiedRipioMethod;
  if (c === 'AR' && ripioArsToCharge != null && arsPerUsdc != null) {
    const investmentArs = round2(faceUsdc * arsPerUsdc);
    const onrampArs = round2(Math.max(0, ripioArsToCharge - investmentArs));
    ripio = {
      configured: ripioEnabled,
      faceUsdc,
      totalUsd: arsToComparableUsd(ripioArsToCharge),
      totalLocal: ripioArsToCharge,
      displayCurrency: 'ARS',
      feeBps: 0,
      walletFeeBps: 0,
      onrampFeeBps: 0,
      feeLines: [
        { kind: 'investment', amount: investmentArs, amountUsd: faceUsdc, bps: 0 },
        { kind: 'onramp_fee', amount: onrampArs, amountUsd: round6(onrampArs / arsPerUsdc), bps: 0 }
      ]
    };
  } else {
    const ripioWalletBps = 60;
    const ripioOnrampBps = FEES.ripio_onramp - ripioWalletBps;
    const ripioGross = buyerPaysFromFace({
      faceUsdc,
      collectorBps: ripioWalletBps,
      onrampBps: ripioOnrampBps,
      fxBufferBps: 0
    });
    const ripioLocal = toLocal(ripioGross.totalUsd, 'AR', arsPerUsd);
    ripio = {
      configured: ripioEnabled,
      faceUsdc,
      totalUsd: round2(ripioGross.totalUsd),
      totalLocal: c === 'AR' ? ripioLocal.totalLocal : round2(ripioGross.totalUsd),
      displayCurrency: c === 'AR' ? 'ARS' : 'USD',
      feeBps: ripioGross.feeBps,
      walletFeeBps: ripioWalletBps,
      onrampFeeBps: ripioOnrampBps,
      feeLines: [
        feeLineLocal('investment', faceUsdc, 0, 'AR', arsPerUsd),
        feeLineLocal('wallet_fee', faceUsdc * (ripioWalletBps / 10_000), ripioWalletBps, 'AR', arsPerUsd),
        feeLineLocal('onramp_fee', faceUsdc * (ripioOnrampBps / 10_000), ripioOnrampBps, 'AR', arsPerUsd)
      ]
    };
  }

  const partial = {
    faceUsdc,
    fiatWallet,
    cryptoWallet,
    card,
    wire,
    ripio,
    treasuryAddress,
    country: c,
    quotedAt,
    quoteExpiresAt,
    quoteTtlSeconds: CHECKOUT_QUOTE_TTL_SECONDS,
    arsQuoteSource,
    arsPerUsdc
  };

  return {
    ...partial,
    cheapestLaneId: pickCheapestLane(partial)
  };
}
