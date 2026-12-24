import { prisma, Prisma } from '@sanova/database';
import { ethers } from 'ethers';
import { isAlchemyBaseRpc } from '../blockchain/baseRpc';
import { getLinkedWalletForUser } from '../investor/linkedWalletPolicy';
import { PENDING_INVESTOR_WALLET_PREFIX } from '../investor/provisionInvestorProfile';
import { ensureSanovaReceiveWalletForUser } from '../investor/sanovaReceiveWallet';
import { readWalletUsdcBalanceDetailed } from '../portfolio/onChainUsdcReader';
import { paymentMinimumConfirmations, paymentOrderTtlMinutes } from './paymentConfig';
import { getStablecoinNetwork } from './stablecoinNetworks';
import { serializeDeposit } from './platformWalletService';

const USDC_TRANSFER_TOPIC = ethers.id('Transfer(address,address,uint256)');
const ERC20_TRANSFER_ABI = ['event Transfer(address indexed from,address indexed to,uint256 value)'];

/** ~50 min lookback on Base (~2s blocks). */
const PRIVY_INBOUND_LOOKBACK_BLOCKS = 1500;

/**
 * Alchemy Free caps `eth_getLogs` at a 10-block window. Chunking keeps the
 * inbound watch working without PAYG; paid tiers still benefit from fewer
 * round-trips via `alchemy_getAssetTransfers` when available.
 */
const PRIVY_INBOUND_LOG_CHUNK_BLOCKS = 10;

export type PendingPrivyPurchase = {
  batchId: string;
  amountUsd: number;
  intentIds: string[];
};

export type PrivyInboundRecord = {
  txHash: string;
  amountUsd: number;
  from: string;
  to: string;
  depositId: string;
};

export type PrivyInboundScanResult = {
  address: string | null;
  balanceUsdc: number | null;
  balanceKnown: boolean;
  newInbounds: PrivyInboundRecord[];
  recentInbounds: PrivyInboundRecord[];
  pendingPurchase: PendingPrivyPurchase | null;
  readyToAutoSettle: boolean;
};

function providerTag() {
  return 'privy_inbound_watch';
}

type PrivyInboundCandidate = {
  transactionHash: string;
  value: bigint;
  from: string | null;
};

/**
 * Prefer Alchemy asset transfers (no Free-tier 10-block cap). Fall back to
 * chunked `eth_getLogs` so Free Alchemy / public RPCs still see recent deposits.
 */
async function collectPrivyInboundCandidates(input: {
  provider: ethers.JsonRpcProvider;
  rpcUrl: string;
  tokenAddress: string;
  expectedTo: string;
  fromBlock: number;
  toBlock: number;
}): Promise<PrivyInboundCandidate[]> {
  const viaAlchemy = await collectPrivyInboundViaAlchemy(input).catch(() => null);
  if (viaAlchemy) return viaAlchemy;
  return collectPrivyInboundViaLogs(input);
}

async function collectPrivyInboundViaAlchemy(input: {
  provider: ethers.JsonRpcProvider;
  rpcUrl: string;
  tokenAddress: string;
  expectedTo: string;
  fromBlock: number;
  toBlock: number;
}): Promise<PrivyInboundCandidate[] | null> {
  if (!isAlchemyBaseRpc(input.rpcUrl)) return null;

  const collected: PrivyInboundCandidate[] = [];
  let pageKey: string | undefined;

  for (let page = 0; page < 5; page += 1) {
    let response: unknown;
    try {
      response = await input.provider.send('alchemy_getAssetTransfers', [
        {
          fromBlock: ethers.toQuantity(input.fromBlock),
          toBlock: ethers.toQuantity(input.toBlock),
          toAddress: input.expectedTo,
          contractAddresses: [input.tokenAddress],
          category: ['erc20'],
          order: 'desc',
          excludeZeroValue: true,
          maxCount: ethers.toQuantity(1000),
          ...(pageKey ? { pageKey } : {})
        }
      ]);
    } catch {
      return collected.length > 0 ? collected : null;
    }

    const payload = (response ?? {}) as { transfers?: unknown; pageKey?: unknown };
    const transfers = Array.isArray(payload.transfers) ? payload.transfers : [];

    for (const entry of transfers) {
      if (!entry || typeof entry !== 'object') continue;
      const row = entry as {
        hash?: unknown;
        from?: unknown;
        rawContract?: { value?: unknown } | null;
      };
      const hash = row.hash;
      const rawValue = row.rawContract?.value;
      if (typeof hash !== 'string' || !hash.startsWith('0x')) continue;
      if (typeof rawValue !== 'string' || !rawValue.startsWith('0x')) continue;
      try {
        collected.push({
          transactionHash: hash,
          value: BigInt(rawValue),
          from: typeof row.from === 'string' ? row.from : null
        });
      } catch {
        continue;
      }
    }

    pageKey = typeof payload.pageKey === 'string' ? payload.pageKey : undefined;
    if (!pageKey) break;
  }

  return collected;
}

async function collectPrivyInboundViaLogs(input: {
  provider: ethers.JsonRpcProvider;
  tokenAddress: string;
  expectedTo: string;
  fromBlock: number;
  toBlock: number;
}): Promise<PrivyInboundCandidate[]> {
  const iface = new ethers.Interface(ERC20_TRANSFER_ABI);
  const topics = [USDC_TRANSFER_TOPIC, null, ethers.zeroPadValue(input.expectedTo, 32)];
  const collected: PrivyInboundCandidate[] = [];

  let toBlock = input.toBlock;
  while (toBlock >= input.fromBlock) {
    const chunkFrom = Math.max(input.fromBlock, toBlock - PRIVY_INBOUND_LOG_CHUNK_BLOCKS + 1);
    const logs = await input.provider.getLogs({
      address: input.tokenAddress,
      topics,
      fromBlock: chunkFrom,
      toBlock
    });

    for (const log of [...logs].reverse()) {
      const parsed = iface.parseLog({ topics: log.topics as string[], data: log.data });
      if (!parsed) continue;
      collected.push({
        transactionHash: log.transactionHash,
        value: parsed.args.value as bigint,
        from: ethers.getAddress(parsed.args.from as string)
      });
    }

    if (chunkFrom === input.fromBlock) break;
    toBlock = chunkFrom - 1;
  }

  return collected;
}

async function txHashAlreadyRecorded(txHash: string): Promise<boolean> {
  const existing = await prisma.platformDeposit.findFirst({
    where: { txHash },
    select: { id: true }
  });
  if (existing) return true;

  const intent = await prisma.paymentIntent.findFirst({
    where: { txHash },
    select: { id: true }
  });
  return Boolean(intent);
}

/**
 * Finds the newest open USDC cart batch for the investor (if any).
 * Identity comes from the logged-in user + linked Privy address — not shared treasury matching.
 */
export async function findPendingUsdcCartPurchase(userId: string): Promise<PendingPrivyPurchase | null> {
  const intents = await prisma.paymentIntent.findMany({
    where: {
      userId,
      status: { in: ['REQUIRES_PAYMENT', 'PENDING'] },
      method: 'USDC_ONCHAIN',
      expiresAt: { gt: new Date() }
    },
    orderBy: { createdAt: 'desc' },
    take: 40,
    select: {
      id: true,
      amountUsd: true,
      metadata: true,
      createdAt: true
    }
  });

  const toAmount = (value: unknown) => {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (value && typeof value === 'object' && 'toString' in value) {
      const parsed = Number(String((value as { toString: () => string }).toString()));
      return Number.isFinite(parsed) ? parsed : 0;
    }
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  };

  const batches = new Map<string, { amountUsd: number; intentIds: string[]; createdAt: Date }>();

  for (const intent of intents) {
    const metadata = (intent.metadata as Record<string, unknown>) ?? {};
    const batchId =
      typeof metadata.cartBatchId === 'string' && metadata.cartBatchId.trim()
        ? metadata.cartBatchId.trim()
        : null;
    if (!batchId) continue;

    const current = batches.get(batchId) ?? {
      amountUsd: 0,
      intentIds: [],
      createdAt: intent.createdAt
    };
    current.amountUsd += toAmount(intent.amountUsd);
    current.intentIds.push(intent.id);
    if (intent.createdAt > current.createdAt) {
      current.createdAt = intent.createdAt;
    }
    batches.set(batchId, current);
  }

  const newest = [...batches.entries()].sort((a, b) => b[1].createdAt.getTime() - a[1].createdAt.getTime())[0];
  if (!newest) return null;

  return {
    batchId: newest[0],
    amountUsd: Number(newest[1].amountUsd.toFixed(6)),
    intentIds: newest[1].intentIds
  };
}

async function markPendingCartInboundReady(input: {
  userId: string;
  batchId: string;
  txHash?: string | null;
  balanceUsdc: number;
}) {
  const intents = await prisma.paymentIntent.findMany({
    where: {
      userId: input.userId,
      status: { in: ['REQUIRES_PAYMENT', 'PENDING'] }
    },
    select: { id: true, metadata: true }
  });

  for (const intent of intents) {
    const metadata = (intent.metadata as Record<string, unknown>) ?? {};
    if (metadata.cartBatchId !== input.batchId) continue;

    await prisma.paymentIntent.update({
      where: { id: intent.id },
      data: {
        metadata: {
          ...metadata,
          privyInboundReady: true,
          privyInboundReadyAt: new Date().toISOString(),
          privyInboundTxHash: input.txHash ?? metadata.privyInboundTxHash ?? null,
          privyWalletBalanceUsdc: input.balanceUsdc
        } as Prisma.InputJsonObject
      }
    });
  }
}

/**
 * Records a Transfer *to* the investor Privy wallet as a confirmed deposit history row.
 * Does NOT credit PlatformWalletAccount (funds remain in the user-controlled Privy wallet —
 * spending happens via Privy → treasury, then share delivery).
 */
async function recordPrivyInboundDeposit(input: {
  userId: string;
  amountUsd: number;
  from: string;
  to: string;
  txHash: string;
  blockNumber: number;
}) {
  if (await txHashAlreadyRecorded(input.txHash)) {
    return null;
  }

  const user = await prisma.user.findUnique({
    where: { id: input.userId },
    select: { investorId: true }
  });

  const expiresAt = new Date(Date.now() + paymentOrderTtlMinutes() * 60_000);
  const deposit = await prisma.platformDeposit.create({
    data: {
      userId: input.userId,
      investorId: user?.investorId ?? null,
      status: 'CONFIRMED',
      amountUsd: new Prisma.Decimal(input.amountUsd.toFixed(6)),
      method: 'USDC_ONCHAIN',
      stablecoinNetwork: 'BASE',
      stablecoinSymbol: 'USDC',
      payerWalletAddress: input.from,
      payToAddress: input.to,
      txHash: input.txHash,
      provider: providerTag(),
      providerPaymentId: input.txHash,
      idempotencyKey: `privy-inbound:${input.txHash}`,
      expiresAt,
      confirmedAt: new Date(),
      metadata: {
        custody: 'privy_wallet',
        skipLedgerCredit: true,
        autoDetected: true,
        blockNumber: input.blockNumber,
        note: 'USDC received in investor Privy wallet (available balance is on-chain)'
      } as Prisma.InputJsonObject
    }
  });

  return serializeDeposit(deposit);
}

async function listRecentPrivyInbounds(userId: string): Promise<PrivyInboundRecord[]> {
  const rows = await prisma.platformDeposit.findMany({
    where: {
      userId,
      provider: providerTag(),
      status: 'CONFIRMED',
      txHash: { not: null }
    },
    orderBy: { confirmedAt: 'desc' },
    take: 10
  });

  return rows
    .filter((row) => row.txHash && row.payToAddress && row.payerWalletAddress)
    .map((row) => ({
      txHash: row.txHash as string,
      amountUsd: Number(row.amountUsd),
      from: row.payerWalletAddress as string,
      to: row.payToAddress as string,
      depositId: row.id
    }));
}

/**
 * Scans Base USDC Transfer logs where `to` is the investor's linked Privy wallet.
 * Attribution is unambiguous: each investor has their own receive address.
 */
/**
 * Record a transfer somebody told us about, instead of one we went looking for.
 *
 * The scan reads a window of recent blocks, so a deposit older than the window
 * is invisible until an admin goes hunting: if the cron did not run and the
 * investor did not have the page open, their money arrived and the platform
 * never noticed. A notification carries the transfer itself, which removes both
 * the window and most of the RPC reads.
 *
 * Idempotent on the transaction hash, because a provider that guarantees
 * delivery guarantees it more than once.
 */
export async function ingestInboundUsdcTransfer(input: {
  toAddress: string;
  fromAddress: string;
  amountUsd: number;
  txHash: string;
  blockNumber: number;
}): Promise<{ recorded: boolean; userId: string | null; reason?: string }> {
  const to = input.toAddress.trim().toLowerCase();
  if (!to || !(input.amountUsd > 0)) {
    return { recorded: false, userId: null, reason: 'INVALID_TRANSFER' };
  }

  const user = await prisma.user.findFirst({
    where: { walletAddress: { equals: to, mode: 'insensitive' } },
    select: { id: true }
  });

  if (!user) {
    // Not an investor wallet: treasury and operator inflows have their own indexer.
    return { recorded: false, userId: null, reason: 'ADDRESS_NOT_AN_INVESTOR' };
  }

  const deposit = await recordPrivyInboundDeposit({
    userId: user.id,
    amountUsd: input.amountUsd,
    from: input.fromAddress,
    to: input.toAddress,
    txHash: input.txHash,
    blockNumber: input.blockNumber
  });

  return { recorded: Boolean(deposit), userId: user.id, reason: deposit ? undefined : 'ALREADY_RECORDED' };
}

export async function scanPrivyInboundForUser(userId: string): Promise<PrivyInboundScanResult> {
  // Reconcile canonical receive address before scanning so checkout copy/paste
  // and balance/watch never diverge across Privy client vs server wallets.
  try {
    await ensureSanovaReceiveWalletForUser(userId);
  } catch (error) {
    console.error('[privyInboundUsdcService] receive wallet reconcile failed', error);
  }

  const address = await getLinkedWalletForUser(userId);
  const pendingPurchase = await findPendingUsdcCartPurchase(userId);

  if (!address) {
    return {
      address: null,
      balanceUsdc: 0,
      balanceKnown: true,
      newInbounds: [],
      recentInbounds: await listRecentPrivyInbounds(userId),
      pendingPurchase,
      readyToAutoSettle: false
    };
  }

  const balanceRead = await readWalletUsdcBalanceDetailed(address, ['BASE']);
  const balanceKnown = balanceRead.ok;
  const balanceUsdc = balanceRead.ok ? balanceRead.amountUsdc : null;

  const network = getStablecoinNetwork('BASE');
  const newInbounds: PrivyInboundRecord[] = [];

  if (network.rpcUrl && network.tokenAddress && network.kind === 'EVM') {
    try {
      const provider = new ethers.JsonRpcProvider(network.rpcUrl);
      const expectedTo = ethers.getAddress(address);
      const latestBlock = await provider.getBlockNumber();
      const fromBlock = Math.max(0, latestBlock - PRIVY_INBOUND_LOOKBACK_BLOCKS);
      const tokenAddress = network.tokenAddress;

      const candidates = await collectPrivyInboundCandidates({
        provider,
        rpcUrl: network.rpcUrl,
        tokenAddress,
        expectedTo,
        fromBlock,
        toBlock: latestBlock
      });

      for (const candidate of candidates) {
        const value = candidate.value;
        if (value <= 0n) continue;

        const receipt = await provider.getTransactionReceipt(candidate.transactionHash);
        const confirmations = receipt ? latestBlock - receipt.blockNumber + 1 : 0;
        if (!receipt || receipt.status !== 1 || confirmations < paymentMinimumConfirmations()) {
          continue;
        }

        if (await txHashAlreadyRecorded(candidate.transactionHash)) {
          continue;
        }

        const from = candidate.from
          ? ethers.getAddress(candidate.from)
          : ethers.getAddress(
              (await provider.getTransaction(candidate.transactionHash))?.from ?? ethers.ZeroAddress
            );
        // Platform treasury → Privy funding (MP/Pix float) is not an investor
        // crypto deposit — recording it as inbound confused the deposit UI.
        const treasuryRaw =
          process.env.BASE_STABLECOIN_TREASURY_ADDRESS?.trim() ||
          process.env.STABLECOIN_TREASURY_ADDRESS?.trim() ||
          '';
        if (treasuryRaw && ethers.isAddress(treasuryRaw)) {
          if (from.toLowerCase() === ethers.getAddress(treasuryRaw).toLowerCase()) {
            continue;
          }
        }
        const to = expectedTo;
        const amountUsd = Number(ethers.formatUnits(value, network.decimals));
        const recorded = await recordPrivyInboundDeposit({
          userId,
          amountUsd,
          from,
          to,
          txHash: candidate.transactionHash,
          blockNumber: receipt.blockNumber
        });

        if (recorded) {
          newInbounds.push({
            txHash: candidate.transactionHash,
            amountUsd,
            from,
            to,
            depositId: recorded.id
          });
        }
      }

      provider.destroy();
    } catch (error) {
      console.error('[scanPrivyInboundForUser]', userId, error);
    }
  }

  const readyToAutoSettle = Boolean(
    pendingPurchase &&
      balanceKnown &&
      balanceUsdc != null &&
      balanceUsdc + 1e-9 >= pendingPurchase.amountUsd
  );

  if (readyToAutoSettle && pendingPurchase && balanceUsdc != null) {
    await markPendingCartInboundReady({
      userId,
      batchId: pendingPurchase.batchId,
      txHash: newInbounds[0]?.txHash ?? null,
      balanceUsdc
    });
  }

  return {
    address,
    balanceUsdc,
    balanceKnown,
    newInbounds,
    recentInbounds: await listRecentPrivyInbounds(userId),
    pendingPurchase,
    readyToAutoSettle
  };
}

/** Cron safety net: scan linked wallets with recent open carts or any linked investor wallet. */
export async function scanAllPrivyInboundWallets() {
  const openIntents = await prisma.paymentIntent.findMany({
    where: {
      status: { in: ['REQUIRES_PAYMENT', 'PENDING'] },
      method: 'USDC_ONCHAIN',
      expiresAt: { gt: new Date() }
    },
    select: { userId: true },
    distinct: ['userId'],
    take: 100
  });

  const linkedUsers = await prisma.user.findMany({
    where: {
      OR: [
        { walletAddress: { not: null } },
        /**
         * `Investor.walletAddress` is not nullable, so `not: null` is not a valid
         * filter on it — Prisma rejected the whole query with "Argument `not`
         * must not be null", and this scan threw on every cron run instead of
         * scanning anything. It is the safety net for USDC landing in an
         * investor's wallet when the Alchemy webhook misses it, so it failing
         * silently meant nobody was watching the fallback.
         *
         * The column holds a `pending:<userId>` placeholder until the wallet
         * exists, so "has a wallet" means "is not a placeholder".
         */
        {
          investor: {
            walletAddress: { not: { startsWith: PENDING_INVESTOR_WALLET_PREFIX } }
          }
        }
      ]
    },
    select: { id: true },
    take: 200,
    orderBy: { updatedAt: 'desc' }
  });

  const userIds = [...new Set([...openIntents.map((row) => row.userId), ...linkedUsers.map((row) => row.id)])];

  let newInboundCount = 0;
  let readyCount = 0;

  for (const userId of userIds) {
    try {
      const result = await scanPrivyInboundForUser(userId);
      newInboundCount += result.newInbounds.length;
      if (result.readyToAutoSettle) readyCount += 1;
    } catch (error) {
      console.error('[scanAllPrivyInboundWallets]', userId, error);
    }
  }

  return {
    scanned: userIds.length,
    newInbounds: newInboundCount,
    readyToAutoSettle: readyCount
  };
}
