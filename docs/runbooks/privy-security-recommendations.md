# Privy — corregir Security recommendations

Checklist para la app Sanova (`NEXT_PUBLIC_PRIVY_APP_ID` ≈ `cmqiztako002p0bjmjiqaebuw`).
Casi todo se hace en [dashboard.privy.io](https://dashboard.privy.io) → la app de producción.
No hay API pública fiable para origins / MFA de equipo / IP allowlist / `+` aliases.

## 1. Localhost en allowed origins (high) — hacerlo ya

1. **Configuration → App settings → Domains**
2. En **Allowed origins** (Web & mobile web), borrá cualquier
   `http://localhost:…` / `http://127.0.0.1:…`
3. Dejá solo orígenes de producción, por ejemplo:
   - `https://www.sanovacapital.com`
   - `https://sanovacapital.com`
   - (y los dominios alias que usen el mismo Privy app ID)
4. Save

Para desarrollo local usá un **Privy app ID de staging** separado, no el de prod.

## 2. Email `+` aliases (low) — hacerlo ya

1. **User management → Authentication** (o Login methods)
2. Desactivá **Allow `+` in email addresses** / “Email + aliases”
3. Save

## 3. Team MFA (high) — acción humana

1. **Settings → Team** (organización Privy)
2. El miembro marcado debe abrir su perfil y **enroll MFA** (authenticator / passkey)
3. Si la org lo permite, exigí MFA para todos los miembros

Esto no se puede hacer desde el repo ni con el app secret.

## 4. IP allowlist (high) — NO activar a ciegas

Hoy Sanova corre en **Vercel Functions** con IPs de egreso **dinámicas**.
Si llenás el IP allowlist sin IPs fijas, **todas** las llamadas server→Privy
(`PRIVY_APP_SECRET`) fallan con 403 (provisioning, settle, transfer, admin).

Para habilitarlo bien:

1. En Vercel (plan Pro+): **Project → Settings → Networking → Static IPs**
   (~USD 100/mes por proyecto) → elegí regiones (p. ej. `iad1`) → copiá las IPs
2. En Privy: **Configuration → App settings → IP allowlist** → pegá esas IPs → Save
3. Redeploy y smoke-test: login, Mi dinero, settle USDC

**No actives el allowlist hasta tener Static IPs en Vercel.**

## 5. Wallets sin owner (high) — 6 wallets

Son casi seguro **server wallets** (tesorería / operator / morpho / gas) creadas
sin `owner`. Las wallets de inversores nuevas ya van con
`owner: { user_id }` + `additional_signers` = quorum de authorization key.

### En Dashboard

1. **Wallet infrastructure → Wallets** (o Controls)
2. Abrí cada wallet sin owner
3. Assign **Owner** = el key quorum de authorization
   (`PRIVY_AUTHORIZATION_KEY_QUORUM_ID` / el que ya usamos como additional signer)
4. Save

### Por API (ops, con app secret + authorization signature)

`PATCH /v1/wallets/{wallet_id}` con `owner_id` = quorum id. Requiere
`privy-authorization-signature` firmada con la authorization private key.
Ver `apps/web/src/lib/privy/privyAuthorizationSignature.ts`.

## 6. Signers sin policy (high) + wallets sin policy (medium)

1. **Controls → Policies** → Create policy (ej. `sanova-server-spend`)
   - Restrictí chain a Base (`8453`)
   - Restrictí métodos a transfer / approve USDC conocidos si aplica
   - Owner de la policy = management key / quorum (no el signer de gasto diario, si podés separar)
2. En cada wallet afectada:
   - Asociá `policy_ids` a la wallet y/o al **additional signer**
3. Las 2 wallets con “signers with no corresponding policy” necesitan la policy
   en el signer, no solo en la wallet

Regla Sanova a futuro: server wallets = owner (quorum) + policy Base/USDC;
investor wallets = owner user + additional_signer quorum (ya en
`privyWalletProvisioning.ts`).

## Orden sugerido

| # | Ítem | Riesgo si se hace mal |
|---|------|------------------------|
| 1 | Quitar localhost | Bajo (solo rompe dev local con app de prod) |
| 2 | Bloquear `+` aliases | Bajo |
| 3 | MFA del teammate | Ninguno |
| 4 | Policies + owners en wallets server | Medio (mal policy puede bloquear settle) |
| 5 | IP allowlist | **Alto** sin Static IPs Vercel |

## Verificación

Tras cada cambio:

- [ ] Login Sanova + wallet embutida carga
- [ ] Mi dinero → saldo USDC
- [ ] Un settle / pay de prueba (si tocaste owners/policies)
- [ ] Security recommendations en Privy baja de severidad
