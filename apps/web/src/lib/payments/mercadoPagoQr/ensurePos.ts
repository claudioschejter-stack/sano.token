import { mercadoPagoAccessToken } from '../mercadoPagoClient';
import { mercadoPagoQrExternalPosId, mercadoPagoQrStoreId } from './config';

/**
 * Fixed Sanova wallet QR cash-register id. Used when MP_EXTERNAL_POS_ID is not
 * set so the first deposit can provision (or reuse) a POS automatically.
 */
export const SANOVA_DEFAULT_EXTERNAL_POS_ID = 'SANOVA001POS001';
export const SANOVA_DEFAULT_EXTERNAL_STORE_ID = 'SANOVA001';

type MpUserMe = { id?: number | string };

type MpStore = {
  id?: number | string;
  external_id?: string;
};

type MpPos = {
  id?: number | string;
  external_id?: string;
  store_id?: string | number;
  status?: string;
};

type MpPosSearch = {
  data?: MpPos[];
  results?: MpPos[];
  paging?: { total?: number };
};

type MpStoreSearch = {
  results?: MpStore[];
  paging?: { total?: number };
};

async function mpRequest<T>(path: string, init?: RequestInit): Promise<{ status: number; body: T; raw: string }> {
  const accessToken = mercadoPagoAccessToken();
  if (!accessToken) {
    throw new Error('MP_ACCESS_TOKEN_NOT_CONFIGURED');
  }

  const response = await fetch(`https://api.mercadopago.com${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init?.headers ?? {})
    }
  });

  const raw = await response.text();
  let body = {} as T;
  if (raw) {
    try {
      body = JSON.parse(raw) as T;
    } catch {
      body = {} as T;
    }
  }

  if (!response.ok) {
    throw new Error(`MP_POS_SETUP_${response.status}:${raw.slice(0, 400)}`);
  }

  return { status: response.status, body, raw };
}

async function resolveCollectorUserId(): Promise<string> {
  const me = await mpRequest<MpUserMe>('/users/me');
  if (me.body.id === undefined || me.body.id === null) {
    throw new Error('MP_USER_ID_UNAVAILABLE');
  }
  return String(me.body.id);
}

async function findPosByExternalId(externalPosId: string): Promise<MpPos | null> {
  // Official search endpoint is GET /v2/pos (not /pos).
  const search = await mpRequest<MpPosSearch>(
    `/v2/pos?external_id=${encodeURIComponent(externalPosId)}&limit=30`
  );
  const rows = search.body.data ?? search.body.results ?? [];
  return rows.find((row) => row.external_id === externalPosId) ?? null;
}

async function findStoreByExternalId(userId: string, externalStoreId: string): Promise<MpStore | null> {
  try {
    const search = await mpRequest<MpStoreSearch>(
      `/users/${encodeURIComponent(userId)}/stores/search?external_id=${encodeURIComponent(externalStoreId)}`
    );
    const rows = search.body.results ?? [];
    return rows.find((row) => row.external_id === externalStoreId) ?? null;
  } catch {
    return null;
  }
}

async function ensureStore(userId: string): Promise<{ storeId: string; externalStoreId: string }> {
  const configuredStoreId = mercadoPagoQrStoreId();
  const externalStoreId = SANOVA_DEFAULT_EXTERNAL_STORE_ID;

  if (configuredStoreId) {
    return { storeId: configuredStoreId, externalStoreId };
  }

  const existing = await findStoreByExternalId(userId, externalStoreId);
  if (existing?.id !== undefined) {
    return { storeId: String(existing.id), externalStoreId };
  }

  try {
    const created = await mpRequest<MpStore>(`/users/${encodeURIComponent(userId)}/stores`, {
      method: 'POST',
      body: JSON.stringify({
        name: 'Sanova Wallet QR',
        external_id: externalStoreId,
        location: {
          // Mercado Pago validates state_name against a fixed list
          // ("Neuquen" without accent is rejected). Use Capital Federal.
          street_name: 'Avenida Cordoba',
          street_number: '100',
          city_name: 'Capital Federal',
          state_name: 'Capital Federal',
          latitude: -34.5997,
          longitude: -58.3816,
          reference: 'Sanova Capital'
        }
      })
    });
    if (created.body.id === undefined) {
      throw new Error('MP_STORE_CREATE_FAILED');
    }
    return { storeId: String(created.body.id), externalStoreId };
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    // Store already exists with this external_id — look it up again.
    if (message.includes('MP_POS_SETUP_') && (message.includes('external_id') || message.includes('409'))) {
      const again = await findStoreByExternalId(userId, externalStoreId);
      if (again?.id !== undefined) {
        return { storeId: String(again.id), externalStoreId };
      }
      // POS create can still use external_store_id alone.
      return { storeId: '', externalStoreId };
    }
    throw error;
  }
}

async function createPos(input: {
  storeId: string;
  externalStoreId: string;
  externalPosId: string;
}): Promise<void> {
  const body: Record<string, unknown> = {
    name: 'Sanova Wallet QR',
    external_id: input.externalPosId,
    config: {
      qr: {
        // pdv: attended / order-driven QR; url must be absent.
        operating_mode: 'pdv'
      }
    }
  };
  if (input.storeId) {
    body.store_id = input.storeId;
  } else {
    body.external_store_id = input.externalStoreId;
  }

  try {
    await mpRequest<MpPos>('/v2/pos', {
      method: 'POST',
      headers: { 'X-Idempotency-Key': `sanova-pos-${input.externalPosId}` },
      body: JSON.stringify(body)
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    // Already exists → treat as success; caller will re-search.
    if (message.includes('already exists') || message.includes('external_id') || message.includes('409')) {
      return;
    }
    throw error;
  }
}

/**
 * Resolve a usable Mercado Pago QR external_pos_id.
 * Prefers MP_EXTERNAL_POS_ID; otherwise provisions (or reuses) Sanova's default POS.
 */
export async function ensureMercadoPagoQrExternalPosId(): Promise<string> {
  const configured = mercadoPagoQrExternalPosId();
  if (configured) {
    return configured;
  }

  if (!mercadoPagoAccessToken()) {
    throw new Error('MP_ACCESS_TOKEN_NOT_CONFIGURED');
  }

  const externalPosId = SANOVA_DEFAULT_EXTERNAL_POS_ID;
  const existing = await findPosByExternalId(externalPosId);
  if (existing?.external_id) {
    return existing.external_id;
  }

  const userId = await resolveCollectorUserId();
  const store = await ensureStore(userId);
  await createPos({
    storeId: store.storeId,
    externalStoreId: store.externalStoreId,
    externalPosId
  });

  const created = await findPosByExternalId(externalPosId);
  if (!created?.external_id) {
    // Create may have succeeded even if search lags — still return the id we sent.
    return externalPosId;
  }
  return created.external_id;
}
