import { afterEach, describe, expect, it, vi } from 'vitest';

const transferTreasuryUsdc = vi.fn();

vi.mock('../blockchain/treasuryUsdcTransfer', () => ({
  transferTreasuryUsdc: (...args: unknown[]) => transferTreasuryUsdc(...args)
}));

const queryRaw = vi.fn();
const findUniqueUser = vi.fn();
const updateDeposit = vi.fn();
const transaction = vi.fn();

vi.mock('@sanova/database', () => ({
  Prisma: {
    Decimal: class Decimal {
      private value: number;
      constructor(v: number | string) {
        this.value = Number(v);
      }
      minus(other: Decimal | number) {
        return new Decimal(this.value - Number(other instanceof Decimal ? other.value : other));
      }
      lessThan(other: Decimal | number) {
        return this.value < Number(other instanceof Decimal ? other.value : other);
      }
      lte(other: Decimal | number) {
        return this.value <= Number(other instanceof Decimal ? other.value : other);
      }
      negated() {
        return new Decimal(-this.value);
      }
      toString() {
        return String(this.value);
      }
    }
  },
  prisma: {
    platformDeposit: {
      findUnique: vi.fn(),
      update: (...args: unknown[]) => updateDeposit(...args),
      findMany: vi.fn()
    },
    user: {
      findUnique: (...args: unknown[]) => findUniqueUser(...args)
    },
    platformWalletAccount: {
      findUnique: vi.fn()
    },
    platformWalletLedgerEntry: {
      findUnique: vi.fn(),
      create: vi.fn()
    },
    $queryRaw: (...args: unknown[]) => queryRaw(...args),
    $transaction: (...args: unknown[]) => transaction(...args)
  }
}));

import { prisma } from '@sanova/database';
import { deliverLocalRailDepositUsdcToPrivy } from './localRailDepositPrivyFunding';

function mockSuccessfulClaim(deposit: Record<string, unknown>) {
  transaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) => {
    const tx = {
      $queryRaw: async () => [deposit],
      user: {
        findUnique: findUniqueUser
      },
      platformDeposit: {
        update: updateDeposit
      }
    };
    return fn(tx);
  });
}

describe('deliverLocalRailDepositUsdcToPrivy', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('skips when deposit is not confirmed', async () => {
    mockSuccessfulClaim({
      id: 'dep-1',
      userId: 'user-1',
      investorId: 'inv-1',
      status: 'PENDING',
      amountUsd: 10,
      provider: 'mercado_pago_qr',
      method: 'LOCAL_RAIL',
      txHash: null,
      metadata: {}
    });

    const result = await deliverLocalRailDepositUsdcToPrivy('dep-1');
    expect(result).toEqual({ ok: false, skipped: 'deposit_not_confirmed' });
    expect(transferTreasuryUsdc).not.toHaveBeenCalled();
  });

  it('skips when another worker already claimed funding', async () => {
    mockSuccessfulClaim({
      id: 'dep-1',
      userId: 'user-1',
      investorId: 'inv-1',
      status: 'CONFIRMED',
      amountUsd: 1,
      provider: 'mercado_pago_qr',
      method: 'LOCAL_RAIL',
      txHash: null,
      metadata: {
        privyFundingClaimedAt: new Date().toISOString(),
        privyFundingClaimId: 'claim:other'
      }
    });

    const result = await deliverLocalRailDepositUsdcToPrivy('dep-1');
    expect(result).toEqual({ ok: false, skipped: 'funding_in_progress' });
    expect(transferTreasuryUsdc).not.toHaveBeenCalled();
  });

  it('sends USDC from the treasury Safe to the investor Privy wallet', async () => {
    findUniqueUser.mockResolvedValue({
      walletAddress: '0x840aed84455c3a30ef23a34a4d961bc3e1d06b41',
      investorId: 'inv-1'
    });
    updateDeposit.mockResolvedValue({});
    mockSuccessfulClaim({
      id: 'dep-1',
      userId: 'user-1',
      investorId: 'inv-1',
      status: 'CONFIRMED',
      amountUsd: 10,
      provider: 'mercado_pago_qr',
      method: 'LOCAL_RAIL',
      txHash: null,
      metadata: {}
    });
    // Second $transaction is the ledger debit — no-op.
    transaction
      .mockImplementationOnce(async (fn: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          $queryRaw: async () => [
            {
              id: 'dep-1',
              userId: 'user-1',
              investorId: 'inv-1',
              status: 'CONFIRMED',
              amountUsd: 10,
              provider: 'mercado_pago_qr',
              method: 'LOCAL_RAIL',
              txHash: null,
              metadata: {}
            }
          ],
          user: { findUnique: findUniqueUser },
          platformDeposit: { update: updateDeposit }
        };
        return fn(tx);
      })
      .mockResolvedValueOnce(undefined);

    transferTreasuryUsdc.mockResolvedValue({
      ok: true,
      from: '0xa993743CFB85E8d6481Ef60bb3D397F49604A592',
      to: '0x840aed84455C3a30Ef23a34a4D961BC3e1D06B41',
      amountUsdc: '10.0',
      remainingUsdc: '1180.0',
      txHash: '0xabc123'
    });

    const result = await deliverLocalRailDepositUsdcToPrivy('dep-1');

    expect(transferTreasuryUsdc).toHaveBeenCalledWith(
      expect.objectContaining({
        to: '0x840aed84455C3a30Ef23a34a4D961BC3e1D06B41',
        amountUsdc: 10
      })
    );
    expect(result).toEqual({ ok: true, txHash: '0xabc123' });
    expect(updateDeposit).toHaveBeenCalled();
  });

  it('surfaces treasury transfer failure codes and releases the claim', async () => {
    findUniqueUser.mockResolvedValue({
      walletAddress: '0x840aed84455c3a30ef23a34a4d961bc3e1d06b41',
      investorId: 'inv-1'
    });
    updateDeposit.mockResolvedValue({});
    transaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        $queryRaw: async () => [
          {
            id: 'dep-1',
            userId: 'user-1',
            investorId: 'inv-1',
            status: 'CONFIRMED',
            amountUsd: 10,
            provider: 'mercado_pago_qr',
            method: 'LOCAL_RAIL',
            txHash: null,
            metadata: {}
          }
        ],
        user: { findUnique: findUniqueUser },
        platformDeposit: { update: updateDeposit }
      };
      return fn(tx);
    });
    vi.mocked(prisma.platformDeposit.findUnique).mockResolvedValue({
      metadata: { privyFundingClaimId: 'claim:dep-1:1' }
    } as never);
    transferTreasuryUsdc.mockResolvedValue({
      ok: false,
      code: 'INSUFFICIENT_TREASURY_USDC',
      detail: 'el treasury tiene 0.0 USDC'
    });

    const result = await deliverLocalRailDepositUsdcToPrivy('dep-1');
    expect(result.ok).toBe(false);
    expect(result.skipped).toContain('INSUFFICIENT_TREASURY_USDC');
  });
});
