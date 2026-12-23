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
          data: [{ external_id: SANOVA_DEFAULT_EXTERNAL_POS_ID, status: 'active' }]
        }),
        { status: 200 }
      )
    );

    await expect(ensureMercadoPagoQrExternalPosId()).resolves.toBe(SANOVA_DEFAULT_EXTERNAL_POS_ID);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(String(vi.mocked(fetch).mock.calls[0]?.[0])).toContain('/v2/pos?');
  });

  it('creates store + POS via /v2/pos when none exists', async () => {
    vi.stubEnv('MP_ACCESS_TOKEN', 'APP_USR-test');
    vi.stubEnv('MP_EXTERNAL_POS_ID', '');
    vi.mocked(fetch)
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [] }), { status: 200 })) // search POS
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 42 }), { status: 200 })) // users/me
      .mockResolvedValueOnce(new Response(JSON.stringify({ results: [] }), { status: 200 })) // store search
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 99 }), { status: 201 })) // create store
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 7 }), { status: 201 })) // create POS
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ data: [{ external_id: SANOVA_DEFAULT_EXTERNAL_POS_ID }] }),
          { status: 200 }
        )
      );

    await expect(ensureMercadoPagoQrExternalPosId()).resolves.toBe(SANOVA_DEFAULT_EXTERNAL_POS_ID);
    const paths = vi.mocked(fetch).mock.calls.map((call) => String(call[0]));
    expect(paths.some((path) => path.includes('/v2/pos') && !path.includes('?'))).toBe(true);
  });
});
