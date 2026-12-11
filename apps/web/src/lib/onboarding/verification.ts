import { createHash, randomInt } from 'crypto';
import { prisma, VerificationChannel } from '@sanova/database';
import { sendTransactionalEmail } from '../email/sendTransactionalEmail';
import { emailFooterText, renderEmailShell } from '../email/emailTemplate';
import { getEmailMessages } from '../email/emailMessages';
import { normalizePhoneE164 } from '../auth/contactValidation';
import { checkTwilioVerifyCode, sendTwilioVerifyCode, twilioVerifyConfigured } from '../twilio/twilioVerify';

export { normalizePhoneE164 };

const CODE_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS_WINDOW_MS = 60 * 60 * 1000;
const MAX_CODES_PER_HOUR = 5;

function hashCode(code: string): string {
  return createHash('sha256').update(code).digest('hex');
}

function generateCode(): string {
  return String(randomInt(100000, 999999));
}

async function assertRateLimit(userId: string, channel: VerificationChannel) {
  const since = new Date(Date.now() - MAX_ATTEMPTS_WINDOW_MS);
  const count = await prisma.verificationCode.count({
    where: { userId, channel, createdAt: { gte: since } }
  });

  if (count >= MAX_CODES_PER_HOUR) {
    throw new Error('RATE_LIMIT');
  }
}

export async function issueVerificationCode(
  userId: string,
  channel: VerificationChannel,
  target: string
): Promise<{ devCode?: string; delivered: boolean; deliveryError?: string }> {
  if (channel === 'PHONE') {
    await assertRateLimit(userId, channel);
    const phone = normalizePhoneE164(target);
    if (!phone) {
      throw new Error('INVALID_PHONE');
    }

    if (!twilioVerifyConfigured()) {
      throw new Error('TWILIO_WHATSAPP_NOT_CONFIGURED');
    }

    const result = await sendTwilioVerifyCode(phone);
    if (!result.ok) {
      return {
        delivered: false,
        deliveryError: result.ok === false ? result.error : 'WHATSAPP_DELIVERY_FAILED'
      };
    }

    await prisma.verificationCode.create({
      data: {
        userId,
        channel,
        target: phone,
        codeHash: 'twilio-verify',
        expiresAt: new Date(Date.now() + CODE_TTL_MS)
      }
    });

    return { delivered: true };
  }

  if (channel !== 'EMAIL') {
    throw new Error('PHONE_VERIFICATION_DISABLED');
  }

  await assertRateLimit(userId, channel);

  const code = generateCode();
  const expiresAt = new Date(Date.now() + CODE_TTL_MS);

  await prisma.verificationCode.updateMany({
    where: { userId, channel, consumedAt: null },
    data: { consumedAt: new Date() }
  });

  await prisma.verificationCode.create({
    data: {
      userId,
      channel,
      target,
      codeHash: hashCode(code),
      expiresAt
    }
  });

  const user = await prisma.user.findUnique({ where: { id: userId }, select: { preferredLocale: true } });
  const m = getEmailMessages(user?.preferredLocale);

  const result = await sendTransactionalEmail({
    category: 'auth',
    to: target,
    subject: m.verificationCode.subject,
    text: [
      `${m.verificationCode.label} ${code}`,
      '',
      m.verificationCode.expiry,
      m.verificationCode.ignore,
      '',
      m.common.brand,
      '',
      emailFooterText({ omitLinks: true })
    ].join('\n'),
    html: renderEmailShell({
      locale: user?.preferredLocale,
      omitLinks: true,
      bodyHtml: `
        <p>${m.verificationCode.label}</p>
        <p style="font-size:28px;font-weight:700;letter-spacing:4px;margin:16px 0">${code}</p>
        <p>${m.verificationCode.expiry}</p>
        <p style="color:#475569;font-size:14px">${m.verificationCode.ignore}</p>
      `
    })
  });

  if (!result.ok) {
    console.warn('[verification] email delivery failed for', target, result.error);
  }

  const exposeDevCode =
    process.env.ONBOARDING_DEV_EXPOSE_CODE === 'true' || process.env.NODE_ENV !== 'production';

  return {
    delivered: result.ok,
    deliveryError: result.error,
    ...(exposeDevCode ? { devCode: code } : {})
  };
}

export async function consumeVerificationCode(
  userId: string,
  channel: VerificationChannel,
  code: string
): Promise<boolean> {
  if (channel === 'PHONE') {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { phone: true }
    });
    const phone = normalizePhoneE164(user?.phone ?? '');
    if (!phone) {
      return false;
    }

    if (!twilioVerifyConfigured()) {
      return false;
    }

    const result = await checkTwilioVerifyCode(phone, code);
    if (!result.ok) {
      return false;
    }

    await prisma.verificationCode.updateMany({
      where: { userId, channel, consumedAt: null },
      data: { consumedAt: new Date() }
    });

    return true;
  }

  if (channel !== 'EMAIL') {
    return false;
  }

  const record = await prisma.verificationCode.findFirst({
    where: {
      userId,
      channel,
      consumedAt: null,
      expiresAt: { gt: new Date() }
    },
    orderBy: { createdAt: 'desc' }
  });

  if (!record || record.codeHash !== hashCode(code.trim())) {
    return false;
  }

  await prisma.verificationCode.update({
    where: { id: record.id },
    data: { consumedAt: new Date() }
  });

  return true;
}
