import { isRtlEmailLocale } from './emailMessages';
import { LEGAL_SITE_URL } from '../legal/legalConfig';
import { emailContactAddress } from './emailSender';

function siteHost(): string {
  return LEGAL_SITE_URL.replace(/\/$/, '').replace(/^https?:\/\//, '');
}

/**
 * Plain-text footer shared with the HTML shell so MIME parts stay aligned.
 * For OTPs (`omitLinks`) the site is written as bare text — no URLs/anchors —
 * because verification mail with clickable links is a strong Hotmail junk signal.
 */
export function emailFooterText(input?: { omitLinks?: boolean }): string {
  const contact = emailContactAddress();
  const host = siteHost();
  if (input?.omitLinks) {
    return [`Sanova Global · ${host}`, contact].join('\n');
  }
  return [`Sanova Global · ${LEGAL_SITE_URL.replace(/\/$/, '')}`, contact].join('\n');
}

/**
 * Shared HTML shell for every transactional email. Centralizing this improves
 * sender reputation (consistent, non-spammy markup) and lets every email
 * carry a real contact footer, which mailbox providers weigh when scoring
 * "trustworthiness" of a sender.
 */
export function renderEmailShell(input: {
  locale?: string | null;
  bodyHtml: string;
  /** OTP / auth mail: no <a href>, site shown as plain text only. */
  omitLinks?: boolean;
}): string {
  const dir = isRtlEmailLocale(input.locale) ? 'rtl' : 'ltr';
  const align = dir === 'rtl' ? 'right' : 'left';
  const siteUrl = LEGAL_SITE_URL.replace(/\/$/, '');
  const host = siteHost();
  // On the sending domain, so nothing in the message points somewhere else.
  const contact = emailContactAddress();

  const footer = input.omitLinks
    ? `
      <p style="color:#94a3b8;font-size:12px;margin:0 0 4px">
        Sanova Global · ${host}
      </p>
      <p style="color:#94a3b8;font-size:12px;margin:0">${contact}</p>
    `
    : `
      <p style="color:#94a3b8;font-size:12px;margin:0 0 4px">
        Sanova Global · <a href="${siteUrl}" style="color:#94a3b8;text-decoration:underline">${host}</a>
      </p>
      <p style="color:#94a3b8;font-size:12px;margin:0">
        <a href="mailto:${contact}" style="color:#94a3b8;text-decoration:underline">${contact}</a>
      </p>
    `;

  return `
    <div dir="${dir}" style="font-family:Arial,sans-serif;color:#0f172a;line-height:1.5;text-align:${align};max-width:560px;margin:0 auto">
      ${input.bodyHtml}
      <hr style="border:none;border-top:1px solid #e2e8f0;margin:28px 0 16px" />
      ${footer}
    </div>
  `;
}

export function renderEmailButton(url: string, label: string): string {
  return `
    <p style="margin:24px 0">
      <a href="${url}" style="display:inline-block;background:#2563eb;color:#fff;padding:14px 24px;border-radius:10px;text-decoration:none;font-weight:700">
        ${label}
      </a>
    </p>
  `;
}
