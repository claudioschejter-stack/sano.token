import { emailFromAddress, emailReplyToAddress } from './emailSender';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

type TransactionalEmailInput = {
  to: string;
  subject: string;
  text: string;
  html: string;
  /**
   * Marks the message as transactional rather than bulk.
   *
   * The cost of a filter's wrong guess is asymmetric: a promotional message in
   * spam is a lost impression, a second factor in spam is a locked account.
   */
  category?: 'auth' | 'notification';
};

type SendResult = { ok: boolean; error?: string };

export async function sendTransactionalEmail(input: TransactionalEmailInput): Promise<SendResult> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.warn('[email] RESEND_API_KEY missing — skipping send to', input.to);
    return { ok: false, error: 'RESEND_NOT_CONFIGURED' };
  }

  const from = emailFromAddress();
  /**
   * Reply-To stays on the same domain as From. Cross-domain replies (e.g. From
   * mail.sanovacapital.com / Reply-To info@sanovacapital.com) look forged to
   * Hotmail; aligning both to acceso@sanovacapital.com keeps one reputation.
   */
  const replyTo = emailReplyToAddress(from);

  try {
    const payload: Record<string, unknown> = {
      from,
      to: [input.to],
      reply_to: replyTo,
      subject: input.subject,
      text: input.text,
      html: input.html.includes('<') ? input.html : `<p>${escapeHtml(input.html)}</p>`,
      tags: [
        { name: 'category', value: input.category ?? 'notification' },
        { name: 'app', value: 'sanova' }
      ]
    };

    /**
     * Auth OTPs: no Auto-Submitted. It is optional for verification mail and
     * some strict filters (Hotmail) treat it as bulk/machine-generated weight.
     * Keep X-Entity-Ref-ID only so Gmail does not thread successive codes.
     *
     * Also omit List-Unsubscribe (bulk marker) and X-Priority (spammy).
     */
    if (input.category === 'auth') {
      payload.headers = { 'X-Entity-Ref-ID': `sanova-auth-${Date.now()}` };
    }

    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      const body = await response.text().catch(() => '');
      console.error('[email] Resend error', response.status, body);
      return { ok: false, error: `RESEND_${response.status}` };
    }

    return { ok: true };
  } catch (error) {
    console.error('[email] Resend fetch failed', error);
    return { ok: false, error: 'RESEND_NETWORK_ERROR' };
  }
}
