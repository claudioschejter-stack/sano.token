/**
 * JWKS (JSON Web Key Set) endpoint for Privy Custom JWT Auth.
 *
 * Privy calls this URL to verify the JWTs our server issues via /api/auth/privy-token.
 * Configure in: Privy Dashboard → User Management → Authentication → JWT-based auth
 *
 * IMPORTANT — Cloudflare bot challenge currently blocks:
 *   https://www.sanovacapital.com/api/auth/privy-jwks  (403 "Just a moment…")
 * Prefer:
 *   JWKS URL: https://sano-token-web.vercel.app/api/auth/privy-jwks
 *
 * User ID claim: sub
 *
 * The public key is embedded directly here (it's not a secret).
 * Rotate by regenerating the RSA pair, updating PRIVY_JWT_PRIVATE_KEY in Vercel,
 * and deploying a new version of this file with the new public key JWK.
 */

import { NextResponse } from 'next/server';
import { PRIVY_CUSTOM_AUTH_JWT_KID } from '../../../../lib/privy/privyCustomAuthJwt';

const JWKS = {
  keys: [
    {
      kty: 'RSA',
      n: 'r19oNULi627bPXzFl5oVEL-3ng5OlUTsU5NHBl9KvauHe8jzOtH7NvzCWB0JVgKpVTA5_LZxg-n_gYBXSw4I9mp21CMMwX9UWKXLgq0KnbnSY_pgxhXjsYcSAAQV59HyIvdcBlzEkFL8V4w8OrkbTPKuqtYtBgrNlv-rZkopL3UNcuqWBq2IW8f6kYaQnvOLbjBV9J49TNTU9yTifmI_G9D0edWNFgR9qjOk3-W7m0eeT7_YfxLSf8r2XMpoHwcaDKVZxPAayEeXLwtoChiO5uaXN4p9qHDs7ryPFQ9sd1sEsZrSVLJXB6tWPyfU_WtNhEkFMDXQ4dZzmfpnfEDuCQ',
      e: 'AQAB',
      kid: PRIVY_CUSTOM_AUTH_JWT_KID,
      use: 'sig',
      alg: 'RS256'
    }
  ]
} as const;

export async function GET() {
  return NextResponse.json(JWKS, {
    headers: {
      'Cache-Control': 'public, max-age=3600',
      'Access-Control-Allow-Origin': '*'
    }
  });
}
