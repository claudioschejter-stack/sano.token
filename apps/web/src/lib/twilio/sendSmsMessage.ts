import { normalizePhoneE164 } from '../auth/contactValidation';

export type SendSmsResult = {
  ok: boolean;
  error?: string;
  sid?: string;
};

function getTwilioSmsFrom(): string | null {
  const raw = process.env.TWILIO_PHONE_NUMBER?.trim();
  if (!raw) {
    return null;
  }

  if (raw.startsWith('+')) {
    return raw;
  }

  const digits = raw.replace(/\D/g, '');
  return digits ? `+${digits}` : null;
}

/**
 * Plain SMS via Twilio Messages API (not Verify).
 *
 * Used for the login second factor when Hotmail/Outlook buries the Resend
 * email: the same six-digit code goes out on a channel Microsoft cannot junk.
 */
export async function sendSmsMessage(input: {
  to: string;
  body: string;
}): Promise<SendSmsResult> {
  const accountSid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const authToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  const from = getTwilioSmsFrom();

  if (!accountSid || !authToken || !from) {
    return { ok: false, error: 'TWILIO_SMS_NOT_CONFIGURED' };
  }

  const to = normalizePhoneE164(input.to);
  if (!to) {
    return { ok: false, error: 'INVALID_PHONE' };
  }

  const response = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`,
    {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: new URLSearchParams({
        From: from,
        To: to,
        Body: input.body
      }).toString()
    }
  );

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    console.error('[sms] Twilio error', response.status, body);
    return { ok: false, error: `TWILIO_${response.status}` };
  }

  const data = (await response.json()) as { sid?: string };
  return { ok: true, sid: data.sid };
}

export function isSmsConfigured(): boolean {
  return Boolean(
    process.env.TWILIO_ACCOUNT_SID?.trim() &&
      process.env.TWILIO_AUTH_TOKEN?.trim() &&
      getTwilioSmsFrom()
  );
}
