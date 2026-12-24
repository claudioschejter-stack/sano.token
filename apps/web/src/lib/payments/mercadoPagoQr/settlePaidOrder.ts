import type { MercadoPagoQrOrder } from '@sanova/database';
import { dispatchApprovedLocalWalletPayment } from '../localWalletWebhookSettlement';

export const PAID_QR_ORDER_STATUSES = new Set(['processed', 'paid']);

/**
 * When an Orders-API QR is paid, credit the linked Sanova deposit / cart reference.
 * Safe to call from webhook, status poll, and wallet summary — confirmPlatformDeposit
 * and conversion enqueue are idempotent.
 */
export async function settleMercadoPagoQrOrderIfPaid(order: MercadoPagoQrOrder) {
  if (!PAID_QR_ORDER_STATUSES.has(order.status)) {
    return null;
  }

  return dispatchApprovedLocalWalletPayment({
    externalReference: order.externalReference,
    provider: 'mercado_pago_qr',
    providerPaymentId: order.mpPaymentId,
    amountUsd: null,
    fiatCurrency: 'ARS',
    localAmount: Number(order.amountArs),
    payload: {
      mpOrderId: order.mpOrderId,
      mpPaymentId: order.mpPaymentId,
      externalReference: order.externalReference,
      amountArs: Number(order.amountArs),
      status: order.status,
      fiatCurrency: 'ARS',
      localAmount: Number(order.amountArs)
    }
  });
}
