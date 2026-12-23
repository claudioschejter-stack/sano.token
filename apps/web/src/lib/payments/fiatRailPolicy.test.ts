import { describe, expect, it } from 'vitest';
import { resolveFiatRail } from './fiatRailPolicy';
import { wireLaneRenderer } from './fiatRailCoverage';

/**
 * Cards stay on Macro in AR. Bank transfers prefer Bridge (USD VA for AR).
 */
describe('resolveFiatRail', () => {
  const configured = { macroConfigured: true, bridgeConfigured: true };

  it('cobra la tarjeta argentina por Macro', () => {
    expect(resolveFiatRail({ country: 'AR', kind: 'card', ...configured })).toEqual({
      provider: 'macro_click',
      configured: true,
      reason: null
    });
  });

  it('cobra la transferencia argentina por Bridge (VA USD), no por Macro', () => {
    expect(resolveFiatRail({ country: 'AR', kind: 'transfer', ...configured })).toEqual({
      provider: 'bridge',
      configured: true,
      reason: null
    });
  });

  it('sin Bridge, Argentina cae a Macro para transferencia', () => {
    expect(
      resolveFiatRail({
        country: 'AR',
        kind: 'transfer',
        macroConfigured: true,
        bridgeConfigured: false
      })
    ).toEqual({
      provider: 'macro_click',
      configured: true,
      reason: null
    });
  });

  it('sin credenciales de Macro, Argentina no ofrece la tarjeta', () => {
    const decision = resolveFiatRail({
      country: 'AR',
      kind: 'card',
      macroConfigured: false,
      bridgeConfigured: true
    });
    expect(decision.configured).toBe(false);
    expect(decision.reason).toBe('collector_not_configured');
  });

  it('usa Bridge para la transferencia donde Macro no cobra', () => {
    for (const country of ['US', 'DE', 'MX', 'BR', 'GB']) {
      expect(resolveFiatRail({ country, kind: 'transfer', ...configured })).toEqual({
        provider: 'bridge',
        configured: true,
        reason: null
      });
    }
  });

  it('en un país de Bridge sin credenciales no ofrece nada', () => {
    const decision = resolveFiatRail({
      country: 'DE',
      kind: 'transfer',
      macroConfigured: true,
      bridgeConfigured: false
    });
    expect(decision.configured).toBe(false);
    expect(decision.reason).toBe('collector_not_configured');
  });

  /** Bridge opens bank accounts; it cannot take a card number. */
  it('no ofrece tarjeta fuera de donde cobra Macro', () => {
    const decision = resolveFiatRail({ country: 'US', kind: 'card', ...configured });
    expect(decision.provider).toBeNull();
    expect(decision.reason).toBe('no_card_acquirer_for_country');
  });

  it('declara sin cobrador los países que ninguno alcanza', () => {
    const decision = resolveFiatRail({ country: 'JP', kind: 'transfer', ...configured });
    expect(decision.provider).toBeNull();
    expect(decision.reason).toBe('no_collector_for_country');
  });
});

describe('wireLaneRenderer', () => {
  it('en Argentina con Bridge muestra la cuenta virtual USD', () => {
    expect(wireLaneRenderer({ provider: 'bridge', country: 'AR' })).toBe('bridge_virtual_account');
  });

  it('en Argentina con Macro muestra el formulario hospedado (fallback)', () => {
    expect(wireLaneRenderer({ provider: 'macro_click', country: 'AR' })).toBe('macro_hosted_form');
  });

  it('nunca pide una cuenta virtual en un país que Bridge no abre', () => {
    for (const country of ['JP', 'CN']) {
      expect(wireLaneRenderer({ provider: 'bridge', country })).not.toBe('bridge_virtual_account');
    }
  });

  it('muestra la cuenta virtual donde Bridge sí la abre', () => {
    for (const country of ['US', 'DE', 'MX', 'BR', 'GB', 'CO', 'AR']) {
      expect(wireLaneRenderer({ provider: 'bridge', country })).toBe('bridge_virtual_account');
    }
  });

  it('cierra el carril cuando el cobrador y el país se contradicen', () => {
    expect(wireLaneRenderer({ provider: 'macro_click', country: 'US' })).toBe('unavailable');
  });
});
