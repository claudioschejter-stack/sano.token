import { NextResponse } from 'next/server';
import {
  investorSessionForbiddenResponse,
  requireMarketplacePurchaseSession
} from '../../../../../lib/onboarding/requireInvestorSession';
import { getCartBatchStatus } from '../../../../../lib/payments/cartCheckoutService';
import { runThrottledReservationSweep } from '../../../../../lib/payments/throttledReservationSweep';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
/**
 * This poll retries a share delivery the investor is still waiting for, which
 * means broadcasting a transfer and waiting for its receipt.
 */
export const maxDuration = 60;

export async function GET(request: Request) {
  const ctx = await requireMarketplacePurchaseSession();
  if (!ctx) {
    return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
  }
  if ('forbidden' in ctx) {
    return investorSessionForbiddenResponse(ctx);
  }

  const params = new URL(request.url).searchParams;
  // Accept legacy `batch=` from older cart clients as well as `batchId=`.
  const batchId = (params.get('batchId') ?? params.get('batch'))?.trim();
  if (!batchId) {
    return NextResponse.json({ error: 'BATCH_ID_REQUIRED' }, { status: 400 });
  }

  // Opportunistic release of expired reservations while the investor waits.
  void runThrottledReservationSweep().catch(() => undefined);

  const status = await getCartBatchStatus(ctx.userId, batchId, {
    sync: params.get('sync') === '1'
  });
  return NextResponse.json({ status });
}
