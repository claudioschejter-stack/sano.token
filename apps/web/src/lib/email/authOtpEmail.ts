import { isRtlEmailLocale } from './emailMessages';
import { emailContactAddress } from './emailSender';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** OTP footer as plain text only — no URLs, no mailto. */
export function authOtpFooterLines(): string[] {
  return ['Sanova Global · www.sanovacapital.com', emailContactAddress()];
}

/**
 * Build matching text + HTML for verification codes.
 *
 * Hotmail scores OTP mail harder when the plain-text and HTML parts diverge,
 * or when the HTML carries clickable links. Both parts are generated from the
 * same line list, with zero `<a href>` tags.
 */
export function renderAuthOtpEmail(input: {
  locale?: string | null;
  lines: string[];
}): { text: string; html: string } {
  const lines = input.lines;
  const text = lines.join('\n');
  const dir = isRtlEmailLocale(input.locale) ? 'rtl' : 'ltr';
  const align = dir === 'rtl' ? 'right' : 'left';

  const body = lines
    .map((line) => {
      if (line === '') {
        return '<p style="margin:0;line-height:8px">&nbsp;</p>';
      }
      return `<p style="margin:0 0 8px;font-family:Arial,sans-serif;color:#0f172a;font-size:14px;line-height:1.5">${escapeHtml(line)}</p>`;
    })
    .join('');

  const html = `<div dir="${dir}" style="font-family:Arial,sans-serif;color:#0f172a;line-height:1.5;text-align:${align};max-width:560px;margin:0 auto">${body}</div>`;

  return { text, html };
}
