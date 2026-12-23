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
  results?: MpPos[];
  paging?: { total?: number };
};

async function mpRequest<T>(path: string, init?: RequestInit): Promise<T> {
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

  const text = await response.text();
  if (!response.ok) {
    throw new Error(`MP_POS_SETUP_${response.status}:${text.slice(0, 400)}`);
  }
  if (!text) {
    return {} as T;
  }
  return JSON.parse(text) as T;
}

async function resolveCollectorUserId(): Promise<string> {
  const me = await mpRequest<MpUserMe>('/users/me');
  if (me.id === undefined || me.id === null) {
    throw new Error('MP_USER_ID_UNAVAILABLE');
  }
  return String(me.id);
}

async function findPosByExternalId(externalPosId: string): Promise<MpPos | null> {
  const search = await mpRequest<MpPosSearch>(
    `/pos?external_id=${encodeURIComponent(externalPosId)}`
  );
  const match = search.results?.find((row) => row.external_id === externalPosId);
  return match ?? null;
}

async function ensureStore(userId: string): Promise<{ storeId: string; externalStoreId: string }> {
  const configuredStoreId = mercadoPagoQrStoreId();
  const externalStoreId = SANOVA_DEFAULT_EXTERNAL_STORE_ID;

  if (configuredStoreId) {
    return { storeId: configuredStoreId, externalStoreId };
  }

  // Create (or recreate) Sanova's default store. Duplicate external_id returns an error;
  // in that case we look up the store via the POS path later / rethrow for ops.
  try {
    const created = await mpRequest<MpStore>(`/users/${encodeURIComponent(userId)}/stores`, {
      method: 'POST',
      body: JSON.stringify({
        name: 'Sanova Wallet QR',
        external_id: externalStoreId,
        location: {
          // Sanova / Neuquén operational HQ — required by MP for tax coordinates.
          street_name: 'Avenida Argentina',
          street_number: '100',
          city_name: 'Neuquen',
          state_name: 'Neuquen',
          latitude: -38.9516,
          longitude: -68.0591,
          reference: 'Sanova Capital'
        }
      })
    });
    if (created.id === undefined) {
      throw new Error('MP_STORE_CREATE_FAILED');
    }
    return { storeId: String(created.id), externalStoreId };
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    // Store already exists with this external_id — POS create can use external_store_id.
    if (message.includes('MP_POS_SETUP_') && (message.includes('external_id') || message.includes('409'))) {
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
        operating_mode: 'pdv'
      }
    }
  };
  if (input.storeId) {
    body.store_id = input.storeId;
  } else {
    body.external_store_id = input.externalStoreId;
  }

  await mpRequest<MpPos>('/pos', {
    method: 'POST',
    headers: { 'X-Idempotency-Key': `sanova-pos-${input.externalPosId}` },
    body: JSON.stringify(body)
  });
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
