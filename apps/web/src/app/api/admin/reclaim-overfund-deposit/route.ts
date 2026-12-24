import { NextResponse } from 'next/server';
import { isCronRequestAllowed } from '../../../../lib/cron/authorizeCronRequest';
import { reclaimOverfundedLocalRailDeposit } from '../../../../lib/payments/reclaimOverfundedLocalRailDeposit';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * One-shot ops: return accidental extra Privy funding USDC to the treasury Safe.
 * Auth: cron bearer or admin session.
 */
export async function POST(request: Request) {
  if (!(await isCronRequestAllowed(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  let body: { depositId?: string; amountUsdc?: number };
  try {
    body = (await request.json()) as { depositId?: string; amountUsdc?: number };
  } catch {
    return NextResponse.json({ error: 'INVALID_JSON' }, { status: 400 });
  }

  const depositId = body.depositId?.trim();
  const amountUsdc = Number(body.amountUsdc);
  if (!depositId || !(amountUsdc > 0)) {
    return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });
  }

  const result = await reclaimOverfundedLocalRailDeposit({ depositId, amountUsdc });
  if (!result.ok) {
    return NextResponse.json(result, { status: 400 });
  }
  return NextResponse.json(result);
}
