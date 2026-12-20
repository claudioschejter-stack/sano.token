/**
 * Shared constants for Sanova → Privy Custom JWT Auth.
 *
 * Privy verifies `/api/auth/privy-token` JWTs using either:
 * - JWKS at `/api/auth/privy-jwks` (must be reachable by Privy's servers), or
 * - an X.509 certificate / public key configured in the Privy Dashboard.
 *
 * kid `sanova-rwa-v3` rotated 2026-12-20 after production private key was unavailable
 * for sync; rotate PRIVY_JWT_PRIVATE_KEY + JWKS/public PEM together.
 */

import { privyAppId } from './config';

export const PRIVY_CUSTOM_AUTH_JWT_KID = 'sanova-rwa-v3';

/** Default issuer must match what is configured in Privy JWT-based auth (if set). */
export const PRIVY_CUSTOM_AUTH_JWT_ISSUER_DEFAULT = 'https://www.sanovacapital.com';

/**
 * Canonical JWKS URL that bypasses Cloudflare on the custom domain.
 * Prefer this in Privy Dashboard — not www.sanovacapital.com.
 */
export const PRIVY_CUSTOM_AUTH_JWKS_URL_VERCEL =
  'https://sano-token-web.vercel.app/api/auth/privy-jwks';

/** Public verification key matching kid `sanova-rwa-v3` (not a secret). */
export const PRIVY_CUSTOM_AUTH_PUBLIC_KEY_PEM = `-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAr19oNULi627bPXzFl5oV
EL+3ng5OlUTsU5NHBl9KvauHe8jzOtH7NvzCWB0JVgKpVTA5/LZxg+n/gYBXSw4I
9mp21CMMwX9UWKXLgq0KnbnSY/pgxhXjsYcSAAQV59HyIvdcBlzEkFL8V4w8Orkb
TPKuqtYtBgrNlv+rZkopL3UNcuqWBq2IW8f6kYaQnvOLbjBV9J49TNTU9yTifmI/
G9D0edWNFgR9qjOk3+W7m0eeT7/YfxLSf8r2XMpoHwcaDKVZxPAayEeXLwtoChiO
5uaXN4p9qHDs7ryPFQ9sd1sEsZrSVLJXB6tWPyfU/WtNhEkFMDXQ4dZzmfpnfEDu
CQIDAQAB
-----END PUBLIC KEY-----`;

export function resolvePrivyCustomAuthJwtIssuer(): string {
  const fromEnv = process.env.PRIVY_JWT_ISSUER?.trim();
  if (fromEnv) {
    return fromEnv.replace(/\/$/, '');
  }
  return PRIVY_CUSTOM_AUTH_JWT_ISSUER_DEFAULT;
}

export function resolvePrivyCustomAuthJwtAudience(): string {
  const fromEnv = process.env.PRIVY_JWT_AUDIENCE?.trim();
  if (fromEnv) {
    return fromEnv;
  }
  return privyAppId() || 'cmqiztako002p0bjmjiqaebuw';
}

export function resolvePrivyJwtPrivateKeyPem(): string | null {
  const raw = process.env.PRIVY_JWT_PRIVATE_KEY?.trim();
  if (!raw) return null;
  // Env var often stores \n as literal backslash-n; restore real newlines.
  return raw.replace(/\\n/g, '\n');
}
