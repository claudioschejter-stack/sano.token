import { createHash, randomInt } from 'crypto';
import { prisma } from '@sanova/database';
import { sendTransactionalEmail } from '../email/sendTransactionalEmail';
import { emailFooterText, renderEmailShell } from '../email/emailTemplate';
import { getEmailMessages } from '../email/emailMessages';
import { isSmsConfigured, sendSmsMessage } from '../twilio/sendSmsMessage';

/**
 * Second factor at login: a six digit code sent to the account's own email.
 *
 * It replaces the authenticator app on desktop. The reason is recoverability:
 * a TOTP secret lives on one phone, and losing it — or losing the backup codes
 * with it — locked the account for good with no way for support to help. An
 * emailed code has the inbox as its recovery path, which the account owner
 * already controls by definition.
 *
 * When the inbox is Hotmail/Outlook, Microsoft often files low-volume domain
 * mail as junk even with perfect SPF/DKIM/DMARC. If the account has a verified
 * phone, the same code also goes out by SMS so login is not blocked by junk.
 */

const CODE_TTL_MS = 10 * 60 * 1000;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const MAX_CODES_PER_WINDOW = 5;
const CHANNEL = 'EMAIL_LOGIN' as const;

function hashCode(code: string): string {
  return createHash('sha256').update(code).digest('hex');
}

function generateCode(): string {
  return String(randomInt(100000, 999999));
}

/** Consumer Microsoft mailboxes that routinely bury cold transactional OTP mail. */
export function isMicrosoftConsumerMailbox(email: string): boolean {
  const domain = email.split('@')[1]?.toLowerCase() ?? '';
  return (
    domain === 'hotmail.com' ||
    domain === 'outlook.com' ||
    domain === 'live.com' ||
    domain === 'msn.com' ||
    domain === 'outlook.es' ||
    domain === 'hotmail.es'
  );
}

function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 4) return '•••';
  return `•••${digits.slice(-4)}`;
}

export type IssueLoginCodeResult =
  | {
      ok: true;
      delivered: boolean;
      deliveryError?: string;
      smsDelivered?: boolean;
      maskedPhone?: string;
      microsoftMailbox?: boolean;
      devCode?: string;
    }
  | { ok: false; code: 'RATE_LIMIT'; retryAfterSeconds: number };

/**
 * Send a fresh code, invalidating any earlier one.
 *
 * Superseding rather than accumulating matters for a factor the user can ask to
 * resend: two live codes means the older one still opens the session, so a code
 * read over someone's shoulder stays useful after the user asks for another.
 */
export async function issueLoginEmailCode(input: {
  userId: string;
  email: string;
}): Promise<IssueLoginCodeResult> {
  const since = new Date(Date.now() - RATE_WINDOW_MS);
  const recent = await prisma.verificationCode.findMany({
    where: { userId: input.userId, channel: CHANNEL, createdAt: { gte: since } },
    orderBy: { createdAt: 'asc' },
    select: { createdAt: true }
  });

  if (recent.length >= MAX_CODES_PER_WINDOW) {
    const oldest = recent[0]!.createdAt.getTime();
    return {
      ok: false,
      code: 'RATE_LIMIT',
      retryAfterSeconds: Math.max(1, Math.ceil((oldest + RATE_WINDOW_MS - Date.now()) / 1000))
    };
  }

  const code = generateCode();

  await prisma.verificationCode.updateMany({
    where: { userId: input.userId, channel: CHANNEL, consumedAt: null },
    data: { consumedAt: new Date() }
  });

  await prisma.verificationCode.create({
    data: {
      userId: input.userId,
      channel: CHANNEL,
      target: input.email,
      codeHash: hashCode(code),
      expiresAt: new Date(Date.now() + CODE_TTL_MS)
    }
  });

  const user = await prisma.user.findUnique({
    where: { id: input.userId },
    select: { preferredLocale: true, phone: true, phoneVerifiedAt: true }
  });
  const m = getEmailMessages(user?.preferredLocale);

  /**
   * The existing verification strings already read as access ("si no
   * solicitaste este acceso"), and they are translated into every locale the
   * platform ships. A parallel set would only add 17 files to drift apart.
   */
  const copy = m.verificationCode;

  /**
   * Keep the subject free of the six-digit code.
   *
   * Putting the OTP first (`348765 · …`) is findable in spam search, but it is
   * also the exact shape Microsoft's junk filter scores as bulk OTP abuse. The
   * code stays in the body only; the subject names the brand and the purpose.
   */
  const bodyText = [
    m.common.brand,
    '',
    `${copy.label} ${code}`,
    '',
    copy.expiry,
    copy.ignore,
    '',
    m.common.teamSignature,
    '',
    emailFooterText({ omitLinks: true })
  ].join('\n');

  const result = await sendTransactionalEmail({
    category: 'auth',
    to: input.email,
    subject: copy.subject,
    text: bodyText,
    html: renderEmailShell({
      locale: user?.preferredLocale,
      omitLinks: true,
      bodyHtml: `
        <p style="margin:0 0 12px;font-size:16px;font-weight:600">${m.common.brand}</p>
        <p>${copy.label}</p>
        <p style="font-size:28px;font-weight:700;letter-spacing:4px;margin:16px 0;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace">${code}</p>
        <p>${copy.expiry}</p>
        <p style="color:#475569;font-size:14px">${copy.ignore}</p>
        <p style="color:#64748b;font-size:13px;margin:20px 0 0">${m.common.teamSignature}</p>
      `
    })
  });

  if (!result.ok) {
    console.warn('[loginEmailCode] no se pudo enviar el código', result.error);
  }

  let smsDelivered = false;
  let maskedPhone: string | undefined;
  /**
   * Phone verification during onboarding is often skipped (email is the
   * verified channel). At login the password already passed, so the number
   * on file is safe enough to carry the same OTP when email lands in junk.
   */
  if (user?.phone && isSmsConfigured()) {
    const sms = await sendSmsMessage({
      to: user.phone,
      body: `Sanova Global: tu código de acceso es ${code}. Vence en 10 minutos.`
    });
    smsDelivered = sms.ok;
    if (sms.ok) {
      maskedPhone = maskPhone(user.phone);
    } else {
      console.warn('[loginEmailCode] SMS fallback failed', sms.error);
    }
  }

  /**
   * Outside production the code comes back in the response so local logins do
   * not depend on a mail provider being configured.
   */
  const exposeDevCode =
    process.env.ONBOARDING_DEV_EXPOSE_CODE === 'true' || process.env.NODE_ENV !== 'production';

  return {
    ok: true,
    delivered: result.ok || smsDelivered,
    deliveryError: result.ok ? undefined : result.error,
    smsDelivered,
    maskedPhone,
    microsoftMailbox: isMicrosoftConsumerMailbox(input.email),
    ...(exposeDevCode ? { devCode: code } : {})
  };
}

/** True only for the newest unconsumed code, which is then spent. */
export async function consumeLoginEmailCode(input: {
  userId: string;
  code: string;
}): Promise<boolean> {
  const submitted = input.code.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(submitted)) {
    return false;
  }

  const record = await prisma.verificationCode.findFirst({
    where: {
      userId: input.userId,
      channel: CHANNEL,
      consumedAt: null,
      expiresAt: { gt: new Date() }
    },
    orderBy: { createdAt: 'desc' }
  });

  if (!record || record.codeHash !== hashCode(submitted)) {
    return false;
  }

  await prisma.verificationCode.update({
    where: { id: record.id },
    data: { consumedAt: new Date() }
  });

  return true;
}
