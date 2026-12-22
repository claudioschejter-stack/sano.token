import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchLiveUsdArsRate, resetLiveUsdArsRateCache } from './liveUsdArsRate';

afterEach(() => {
  resetLiveUsdArsRateCache();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('fetchLiveUsdArsRate', () => {
  it('returns and caches a positive ARS rate', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ rates: { ARS: 1625.5 } })
      })
    );

    const first = await fetchLiveUsdArsRate(1_000);
    const second = await fetchLiveUsdArsRate(1_000);

    expect(first).toBe(1625.5);
    expect(second).toBe(1625.5);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('returns null when the feed is unusable', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ rates: { ARS: 0 } })
      })
    );

    await expect(fetchLiveUsdArsRate()).resolves.toBeNull();
  });
});
