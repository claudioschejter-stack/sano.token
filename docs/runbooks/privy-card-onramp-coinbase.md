# Privy card on-ramp — Coinbase (sin MoonPay)

En Argentina/LatAm el flujo de **tarjeta** pide Coinbase. Si MoonPay sigue
apareciendo, el problema no es el código: **falta configurar Coinbase en el
Privy Dashboard** (y conviene desactivar MoonPay).

## Por qué sale MoonPay

Privy, por defecto, habilita:

- **Stripe Crypto Onramp** → USD / EUR (poca cobertura de tarjetas AR)
- **MoonPay** → fallback cuando Stripe/Coinbase no dan quote

Sin keys de **Coinbase Developer Platform (CDP)** en Privy, el SDK no puede
abrir Coinbase y cae a MoonPay (login Google/Apple).

Stripe **no** muestra un formulario de tarjeta limpio para AR; no es
configurable solo con un flag en código.

## Qué configurar en Privy

1. Abrí [dashboard.privy.io](https://dashboard.privy.io) → app Sanova.
2. Andá a **Funding** / **Financial flows → Funding**.
3. **Coinbase / Exchange**
   - Enable **Exchange** funding (Coinbase).
   - Creá cuenta en [Coinbase Developer Platform](https://portal.cdp.coinbase.com).
   - Generá un **Secret API Key** (Onramp) + Project ID.
   - Pegá esas keys en Privy → Coinbase Onramp.
4. **Card onramps**
   - Dejá Stripe si querés cobertura US/EU.
   - **Desactivá MoonPay** si no querés esa pantalla de login.
5. Guardá y esperá unos minutos; reintentá “Comprar USDC” en Mi dinero.

## Código Sanova

Para países LatAm (`AR`, `MX`, `BR`, `CO`, `CL`) el cliente llama
`fundWallet` con:

- `defaultFundingMethod: 'exchange'`
- `card.preferredProvider: 'coinbase'`

y **no** cae a `depositFunds` / `useFiatOnramp` (esas rutas abren MoonPay).

Si Coinbase no está habilitado en el Dashboard, el usuario ve un error
`COINBASE_ONRAMP_UNAVAILABLE` en lugar del login de MoonPay.
