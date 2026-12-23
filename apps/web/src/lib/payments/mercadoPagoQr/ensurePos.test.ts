import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SANOVA_DEFAULT_EXTERNAL_POS_ID,
  ensureMercadoPagoQrExternalPosId
} from './ensurePos';

describe('ensureMercadoPagoQrExternalPosId', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('returns configured MP_EXTERNAL_POS_ID without calling Mercado Pago', async () => {
    vi.stubEnv('MP_ACCESS_TOKEN', 'APP_USR-test');
    vi.stubEnv('MP_EXTERNAL_POS_ID', 'EXISTING_POS');
    await expect(ensureMercadoPagoQrExternalPosId()).resolves.toBe('EXISTING_POS');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('reuses an existing default POS when env is empty', async () => {
    vi.stubEnv('MP_ACCESS_TOKEN', 'APP_USR-test');
    vi.stubEnv('MP_EXTERNAL_POS_ID', '');
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          results: [{ external_id: SANOVA_DEFAULT_EXTERNAL_POS_ID, status: 'active' }]
        }),
        { status: 200 }
      )
    );

    await expect(ensureMercadoPagoQrExternalPosId()).resolves.toBe(SANOVA_DEFAULT_EXTERNAL_POS_ID);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
