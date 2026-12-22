/**
 * Live USD→ARS mid-market rate for checkout display and ARS charge estimates.
 *
 * The menu used a hardcoded ~1050 fallback that drifted far from market (≈1600+),
 * so "Billetera virtual" showed pesos that were wrong by tens of percent. Env
 * overrides (`FX_ARS`, `MERCADOPAGO_FX_ARS`, `RIPIO_FX_ARS`) still win when set;
 * this fetcher only fills the gap when nothing is configured.
 */

const CACHE_TTL_MS = 5 * 60_000;

type CachedRate = {
  rate: number;
  expiresAtMs: number;
};

let cached: CachedRate | null = null;
let inFlight: Promise<number | null> | null = null;

export function resetLiveUsdArsRateCache(): void {
  cached = null;
  inFlight = null;
}

export async function fetchLiveUsdArsRate(nowMs = Date.now()): Promise<number | null> {
  if (cached && cached.expiresAtMs > nowMs) {
    return cached.rate;
  }
  if (inFlight) {
    return inFlight;
  }

  inFlight = (async () => {
    try {
      const response = await fetch('https://open.er-api.com/v6/latest/USD', {
        signal: AbortSignal.timeout(4_000)
      });
      if (!response.ok) {
        return null;
      }
      const payload = (await response.json()) as { rates?: Record<string, number> };
      const rate = Number(payload.rates?.ARS);
      if (!Number.isFinite(rate) || rate <= 0) {
        return null;
      }
      cached = { rate, expiresAtMs: nowMs + CACHE_TTL_MS };
      return rate;
    } catch {
      return null;
    } finally {
      inFlight = null;
    }
  })();

  return inFlight;
}
