import { prisma, Prisma } from '@sanova/database';
import { JsonRpcProvider, getAddress, isAddress } from 'ethers';
import { transferTreasuryUsdc } from '../blockchain/treasuryUsdcTransfer';

/** Stale claim TTL — if a worker dies mid-transfer, another may retry after this. */
const FUNDING_CLAIM_TTL_MS = 10 * 60 * 1000;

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
  const claimed = await claimLocalRailPrivyFunding(depositId);
  if (claimed.ok === false) {
    return {
      ok: claimed.alreadyFunded === true,
      skipped: claimed.skipped,
      txHash: claimed.txHash
    };
  }

  const { deposit, meta, walletAddress, amountUsd, claimId } = claimed;

  const rpcUrl =
    process.env.BASE_RPC_URL?.trim() ||
    process.env.LENDING_BASE_RPC_URL?.trim() ||
    'https://mainnet.base.org';
  const provider = new JsonRpcProvider(rpcUrl);
  let transfer;
  try {
    transfer = await transferTreasuryUsdc({
      provider,
      to: walletAddress,
      amountUsdc: amountUsd
    });
  } catch (error) {
    await releaseLocalRailPrivyFundingClaim(deposit.id, meta, claimId);
    throw error;
  } finally {
    provider.destroy();
  }

  if (!transfer.ok) {
    await releaseLocalRailPrivyFundingClaim(deposit.id, meta, claimId);
    return { ok: false, skipped: transfer.code + (transfer.detail ? `:${transfer.detail}` : '') };
  }

  const txHash = transfer.txHash;
  if (!txHash) {
    await releaseLocalRailPrivyFundingClaim(deposit.id, meta, claimId);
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
        privyFundedAddress: walletAddress,
        privyFundedFrom: transfer.from,
        privyFundingClaimId: claimId,
        privyFundingClaimedAt: meta.privyFundingClaimedAt,
        awaitingTreasuryUsdc: false
      } as Prisma.InputJsonObject
    }
  });

  // Ledger already held the USDC claim — move it off the platform balance now
  // that the same amount sits in the investor Privy wallet on Base.
  await moveLedgerClaimToPrivyWallet({
    userId: deposit.userId,
    investorId: deposit.investorId ?? null,
    amountUsd,
    depositId: deposit.id,
    txHash
  });

  return { ok: true, txHash };
}

type FundingClaimResult =
  | {
      ok: true;
      deposit: {
        id: string;
        userId: string;
        investorId: string | null;
      };
      meta: Record<string, unknown>;
      walletAddress: string;
      amountUsd: number;
      claimId: string;
    }
  | { ok: false; skipped: string; alreadyFunded?: boolean; txHash?: string };

/**
 * Atomically claim the right to send treasury USDC for this deposit.
 * Prevents webhook + poll + cron from each broadcasting a transfer.
 */
async function claimLocalRailPrivyFunding(depositId: string): Promise<FundingClaimResult> {
  return prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<
      Array<{
        id: string;
        userId: string;
        investorId: string | null;
        status: string;
        amountUsd: Prisma.Decimal;
        provider: string | null;
        method: string | null;
        txHash: string | null;
        metadata: unknown;
      }>
    >`SELECT id, "userId", "investorId", status::text AS status, "amountUsd", provider, method, "txHash", metadata
      FROM "PlatformDeposit"
      WHERE id = ${depositId}
      FOR UPDATE`;

    const deposit = rows[0];
    if (!deposit) {
      return { ok: false, skipped: 'deposit_not_found' };
    }
    if (deposit.status !== 'CONFIRMED') {
      return { ok: false, skipped: 'deposit_not_confirmed' };
    }

    const meta = (deposit.metadata as Record<string, unknown>) ?? {};
    if (typeof meta.privyFundedTxHash === 'string' && meta.privyFundedTxHash.startsWith('0x')) {
      return {
        ok: false,
        skipped: 'already_funded',
        alreadyFunded: true,
        txHash: meta.privyFundedTxHash
      };
    }
    if (deposit.txHash?.startsWith('0x') && meta.privyWalletFunded === true) {
      return { ok: false, skipped: 'already_funded', alreadyFunded: true, txHash: deposit.txHash };
    }

    const claimedAt =
      typeof meta.privyFundingClaimedAt === 'string' ? Date.parse(meta.privyFundingClaimedAt) : NaN;
    const claimFresh =
      Number.isFinite(claimedAt) && Date.now() - claimedAt < FUNDING_CLAIM_TTL_MS;
    if (claimFresh) {
      return { ok: false, skipped: 'funding_in_progress' };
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

    const user = await tx.user.findUnique({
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

    const claimId = `claim:${deposit.id}:${Date.now()}`;
    const claimedAtIso = new Date().toISOString();
    const nextMeta = {
      ...meta,
      privyFundingClaimedAt: claimedAtIso,
      privyFundingClaimId: claimId
    };

    await tx.platformDeposit.update({
      where: { id: deposit.id },
      data: { metadata: nextMeta as Prisma.InputJsonObject }
    });

    return {
      ok: true,
      deposit: {
        id: deposit.id,
        userId: deposit.userId,
        investorId: deposit.investorId ?? user?.investorId ?? null
      },
      meta: nextMeta,
      walletAddress: getAddress(walletAddress),
      amountUsd,
      claimId
    };
  });
}

async function releaseLocalRailPrivyFundingClaim(
  depositId: string,
  meta: Record<string, unknown>,
  claimId: string
) {
  const current = await prisma.platformDeposit.findUnique({
    where: { id: depositId },
    select: { metadata: true }
  });
  const currentMeta = (current?.metadata as Record<string, unknown>) ?? {};
  if (currentMeta.privyFundingClaimId !== claimId) {
    return;
  }
  if (currentMeta.privyWalletFunded === true) {
    return;
  }

  const { privyFundingClaimedAt: _a, privyFundingClaimId: _b, ...rest } = {
    ...meta,
    ...currentMeta
  };
  await prisma.platformDeposit.update({
    where: { id: depositId },
    data: {
      metadata: {
        ...rest,
        privyFundingClaimReleasedAt: new Date().toISOString()
      } as Prisma.InputJsonObject
    }
  });
}

async function moveLedgerClaimToPrivyWallet(input: {
  userId: string;
  investorId: string | null;
  amountUsd: number;
  depositId: string;
  txHash: string;
}) {
  const idempotencyKey = `privy-fund-debit:${input.depositId}`;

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
