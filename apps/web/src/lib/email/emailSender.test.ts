import { afterEach, describe, expect, it } from 'vitest';
import { bareEmailAddress, emailContactAddress, emailSenderDomain } from './emailSender';

const saved = { ...process.env };

afterEach(() => {
  process.env = { ...saved };
});

describe('el correo habla de un solo dominio', () => {
  it('saca la dirección del formato con nombre visible', () => {
    expect(bareEmailAddress('Sanova Global <no-reply@sanovacapital.com>')).toBe(
      'no-reply@sanovacapital.com'
    );
    expect(bareEmailAddress('no-reply@sanovacapital.com')).toBe('no-reply@sanovacapital.com');
  });

  it('el dominio se normaliza, porque el DNS no distingue mayúsculas', () => {
    expect(emailSenderDomain('Sanova <no-reply@SanovaCapital.COM>')).toBe('sanovacapital.com');
  });

  it('el contacto del pie vive en el dominio que firma el correo', () => {
    // The footer used to link legales@sanova.global while the message was signed
    // by sanovacapital.com: a cross-domain contact in a message that is otherwise
    // just a six digit number.
    delete process.env.EMAIL_CONTACT_ADDRESS;
    delete process.env.CONTACT_FROM_EMAIL;
    process.env.ONBOARDING_FROM_EMAIL = 'Sanova Global <acceso@otp.sanovacapital.com>';

    expect(emailContactAddress()).toBe('acceso@otp.sanovacapital.com');
  });

  it('sigue al remitente si cambia de dominio, en vez de quedar fijo', () => {
    delete process.env.EMAIL_CONTACT_ADDRESS;
    process.env.ONBOARDING_FROM_EMAIL = 'Sanova <acceso@notify.sanovacapital.com>';

    expect(emailContactAddress()).toBe('acceso@notify.sanovacapital.com');
  });

  it('una dirección explícita gana sobre la derivada', () => {
    process.env.ONBOARDING_FROM_EMAIL = 'Sanova <acceso@otp.sanovacapital.com>';
    process.env.EMAIL_CONTACT_ADDRESS = 'soporte@otp.sanovacapital.com';

    expect(emailContactAddress()).toBe('soporte@otp.sanovacapital.com');
  });

  it('sin arroba no hay dominio', () => {
    expect(emailSenderDomain('Sanova Global')).toBeNull();
  });
});
