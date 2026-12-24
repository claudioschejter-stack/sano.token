import { prisma, Prisma } from '@sanova/database';
import { getAddress, isAddress } from 'ethers';
import { treasuryUsdcSafeAddress } from '../blockchain/treasuryUsdcTransfer';
import { resolveInvestorPrivyWalletIdForUser } from '../privy/resolveInvestorPrivyWalletId';
import { privyTransferUsdc, privyWaitForTransferTxHash } from '../privy/walletTransferApi';
import { readWalletUsdcBalanceDetailed } from '../portfolio/onChainUsdcReader';

/**
 * Pull an accidental extra treasury→Privy funding transfer back to the Safe.
 * Used when concurrent settlement raced and paid the investor twice for one
 * Mercado Pago deposit.
 */
export async function reclaimOverfundedLocalRailDeposit(input: {
  depositId: string;
  /** How many USDC to return to the treasury Safe. */
  amountUsdc: number;
}): Promise<{ ok: true; txHash: string; remainingUsdc: number } | { ok: false; code: string; detail?: string }> {
  if (!(input.amountUsdc > 0) || !Number.isFinite(input.amountUsdc)) {
    return { ok: false, code: 'INVALID_AMOUNT' };
  }

  const safe = treasuryUsdcSafeAddress();
  if (!safe) {
    return { ok: false, code: 'TREASURY_NOT_CONFIGURED' };
  }

  const deposit = await prisma.platformDeposit.findUnique({ where: { id: input.depositId } });
  if (!deposit) {
    return { ok: false, code: 'DEPOSIT_NOT_FOUND' };
  }

  const meta = (deposit.metadata as Record<string, unknown>) ?? {};
  if (typeof meta.privyOverfundReclaimTxHash === 'string' && meta.privyOverfundReclaimTxHash.startsWith('0x')) {
    return {
      ok: true,
      txHash: meta.privyOverfundReclaimTxHash,
      remainingUsdc: Number(meta.privyOverfundReclaimRemainingUsdc ?? 0)
    };
  }

  const walletRef = await resolveInvestorPrivyWalletIdForUser(deposit.userId);
  if (!walletRef?.walletId || !walletRef.address || !isAddress(walletRef.address)) {
    return { ok: false, code: 'INVESTOR_WALLET_MISSING' };
  }

  const balance = await readWalletUsdcBalanceDetailed(getAddress(walletRef.address));
  const held = Number(balance.amountUsdc ?? 0);
  if (!(held >= input.amountUsdc)) {
    return {
      ok: false,
      code: 'INSUFFICIENT_INVESTOR_USDC',
      detail: `wallet holds ${held}`
    };
  }

  const transfer = await privyTransferUsdc({
    walletId: walletRef.walletId,
    amountUsdc: input.amountUsdc,
    destinationAddress: safe,
    idempotencyKey: `reclaim-overfund:${input.depositId}:${input.amountUsdc}`
  });

  const txHash =
    transfer.txHash ??
    (await privyWaitForTransferTxHash({
      walletId: walletRef.walletId,
      actionId: transfer.actionId
    }));

  const remaining = Math.round((held - input.amountUsdc) * 1e6) / 1e6;

  await prisma.platformDeposit.update({
    where: { id: deposit.id },
    data: {
      metadata: {
        ...meta,
        privyOverfundReclaimTxHash: txHash,
        privyOverfundReclaimAt: new Date().toISOString(),
        privyOverfundReclaimAmountUsdc: input.amountUsdc,
        privyOverfundReclaimRemainingUsdc: remaining,
        privyOverfundReclaimTo: safe,
        awaitingTreasuryUsdc: false
      } as Prisma.InputJsonObject
    }
  });

  return { ok: true, txHash, remainingUsdc: remaining };
}
