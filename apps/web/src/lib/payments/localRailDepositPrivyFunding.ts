import { prisma, Prisma } from '@sanova/database';
import { JsonRpcProvider, getAddress, isAddress } from 'ethers';
import { transferTreasuryUsdc } from '../blockchain/treasuryUsdcTransfer';

/**
 * MP/Pix/MODO deposits credit the platform ledger when fiat is collected, but the
 * wallet UI "Saldo disponible" is the investor's Privy USDC on Base. Deliver the
 * same amount from the Sanova treasury Safe (float against ARS in Mercado Pago)
 * via the Privy Safe-owner signer, then move the ledger claim into that on-chain balance.
 */
export async function deliverLocalRailDepositUsdcToPrivy(depositId: string): Promise<{
  ok: boolean;
  skipped?: string;
  txHash?: string;
}> {
  const deposit = await prisma.platformDeposit.findUnique({ where: { id: depositId } });
  if (!deposit) {
    return { ok: false, skipped: 'deposit_not_found' };
  }
  if (deposit.status !== 'CONFIRMED') {
    return { ok: false, skipped: 'deposit_not_confirmed' };
  }

  const meta = (deposit.metadata as Record<string, unknown>) ?? {};
  if (typeof meta.privyFundedTxHash === 'string' && meta.privyFundedTxHash.startsWith('0x')) {
    return { ok: true, skipped: 'already_funded', txHash: meta.privyFundedTxHash };
  }
  if (deposit.txHash?.startsWith('0x') && meta.privyWalletFunded === true) {
    return { ok: true, skipped: 'already_funded', txHash: deposit.txHash };
  }

  const providerName = (deposit.provider ?? '').toLowerCase();
  const isLocalCollector =
    providerName.includes('mercado_pago') ||
    providerName.includes('mercadopago') ||
    providerName === 'modo' ||
    deposit.method === 'LOCAL_RAIL' ||
    deposit.method === 'MERCADO_PAGO';
  if (!isLocalCollector) {
    return { ok: false, skipped: 'not_local_rail_deposit' };
  }

  const user = await prisma.user.findUnique({
    where: { id: deposit.userId },
    select: { walletAddress: true, investorId: true }
  });
  const walletAddress = user?.walletAddress?.trim() ?? null;
  if (!walletAddress || !isAddress(walletAddress)) {
    return { ok: false, skipped: 'investor_wallet_missing' };
  }

  const amountUsd = Number(deposit.amountUsd);
  if (!(amountUsd > 0)) {
    return { ok: false, skipped: 'invalid_amount' };
  }

  const rpcUrl =
    process.env.BASE_RPC_URL?.trim() ||
    process.env.LENDING_BASE_RPC_URL?.trim() ||
    'https://mainnet.base.org';
  const provider = new JsonRpcProvider(rpcUrl);
  let transfer;
  try {
    transfer = await transferTreasuryUsdc({
      provider,
      to: getAddress(walletAddress),
      amountUsdc: amountUsd
    });
  } finally {
    provider.destroy();
  }

  if (!transfer.ok) {
    return { ok: false, skipped: transfer.code + (transfer.detail ? `:${transfer.detail}` : '') };
  }

  const txHash = transfer.txHash;
  if (!txHash) {
    return { ok: false, skipped: 'transfer_missing_tx_hash' };
  }

  await prisma.platformDeposit.update({
    where: { id: deposit.id },
    data: {
      txHash,
      metadata: {
        ...meta,
        privyWalletFunded: true,
        privyFundedTxHash: txHash,
        privyFundedAt: new Date().toISOString(),
        privyFundedAddress: getAddress(walletAddress),
        privyFundedFrom: transfer.from
      } as Prisma.InputJsonObject
    }
  });

  // Ledger already held the USDC claim — move it off the platform balance now
  // that the same amount sits in the investor Privy wallet on Base.
  await moveLedgerClaimToPrivyWallet({
    userId: deposit.userId,
    investorId: deposit.investorId ?? user?.investorId ?? null,
    amountUsd,
    depositId: deposit.id,
    txHash
  });

  return { ok: true, txHash };
}

async function moveLedgerClaimToPrivyWallet(input: {
  userId: string;
  investorId: string | null;
  amountUsd: number;
  depositId: string;
  txHash: string;
}) {
  const idempotencyKey = `privy-fund-debit:${input.depositId}:${input.txHash}`;

  await prisma.$transaction(async (tx) => {
    const existing = await tx.platformWalletLedgerEntry.findUnique({
      where: { idempotencyKey }
    });
    if (existing) {
      return;
    }

    const account = await tx.platformWalletAccount.findUnique({
      where: { userId_currency: { userId: input.userId, currency: 'USD' } }
    });
    if (!account) {
      return;
    }

    const amount = new Prisma.Decimal(input.amountUsd);
    const available = account.balance.minus(account.reserved);
    if (available.lessThan(amount)) {
      // Partial or zero ledger (already spent / never credited) — still record the move.
      console.warn(
        '[deliverLocalRailDepositUsdcToPrivy] ledger shortfall',
        input.depositId,
        available.toString(),
        amount.toString()
      );
    }

    const debitAmount = available.lessThan(amount) ? available : amount;
    if (debitAmount.lte(0)) {
      return;
    }

    const nextBalance = account.balance.minus(debitAmount);
    await tx.platformWalletAccount.update({
      where: { id: account.id },
      data: { balance: nextBalance }
    });

    await tx.platformWalletLedgerEntry.create({
      data: {
        accountId: account.id,
        userId: input.userId,
        investorId: input.investorId,
        type: 'MANUAL_ADJUSTMENT',
        amount: debitAmount.negated(),
        currency: 'USD',
        balanceAfter: nextBalance,
        idempotencyKey,
        depositId: input.depositId,
        txHash: input.txHash,
        metadata: {
          reason: 'local_rail_privy_wallet_funding',
          movedToPrivyWallet: true
        }
      }
    });
  });
}

async function deliverConfirmedLocalRailDeposits(
  deposits: Array<{ id: string; metadata: unknown }>,
  logLabel: string
): Promise<number> {
  let delivered = 0;
  for (const deposit of deposits) {
    const meta = (deposit.metadata as Record<string, unknown>) ?? {};
    if (meta.privyWalletFunded === true) continue;
    try {
      const result = await deliverLocalRailDepositUsdcToPrivy(deposit.id);
      if (result.ok && result.txHash) {
        delivered += 1;
      } else if (result.skipped) {
        console.info(`[${logLabel}]`, deposit.id, result.skipped);
      }
    } catch (error) {
      console.error(`[${logLabel}]`, deposit.id, error);
    }
  }
  return delivered;
}

/** Remediations: confirmed local-rail deposits that never reached the Privy wallet. */
export async function deliverPendingLocalRailDepositsForUser(userId: string): Promise<number> {
  const deposits = await prisma.platformDeposit.findMany({
    where: {
      userId,
      status: 'CONFIRMED',
      OR: [
        { provider: { contains: 'mercado_pago' } },
        { provider: { contains: 'mercadopago' } },
        { provider: 'modo' },
        { method: { in: ['LOCAL_RAIL', 'MERCADO_PAGO'] } }
      ]
    },
    orderBy: { confirmedAt: 'desc' },
    take: 10,
    select: { id: true, metadata: true }
  });

  return deliverConfirmedLocalRailDeposits(deposits, 'deliverPendingLocalRailDepositsForUser');
}

/** Cron sweep: any confirmed local-rail deposit still missing Privy Base funding. */
export async function deliverAllPendingLocalRailDeposits(): Promise<{ scanned: number; delivered: number }> {
  const deposits = await prisma.platformDeposit.findMany({
    where: {
      status: 'CONFIRMED',
      OR: [
        { provider: { contains: 'mercado_pago' } },
        { provider: { contains: 'mercadopago' } },
        { provider: 'modo' },
        { method: { in: ['LOCAL_RAIL', 'MERCADO_PAGO'] } }
      ]
    },
    orderBy: { confirmedAt: 'desc' },
    take: 25,
    select: { id: true, metadata: true }
  });

  const pending = deposits.filter((row) => {
    const meta = (row.metadata as Record<string, unknown>) ?? {};
    return meta.privyWalletFunded !== true;
  });

  const delivered = await deliverConfirmedLocalRailDeposits(
    pending,
    'deliverAllPendingLocalRailDeposits'
  );
  return { scanned: pending.length, delivered };
}
