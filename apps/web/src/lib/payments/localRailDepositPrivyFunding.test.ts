import { afterEach, describe, expect, it, vi } from 'vitest';

const sendUsdcRentToInvestorWallet = vi.fn();

vi.mock('../investor/rentPayoutService', () => ({
  sendUsdcRentToInvestorWallet: (...args: unknown[]) => sendUsdcRentToInvestorWallet(...args)
}));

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
      update: vi.fn(),
      findMany: vi.fn()
    },
    user: {
      findUnique: vi.fn()
    },
    platformWalletAccount: {
      findUnique: vi.fn()
    },
    platformWalletLedgerEntry: {
      findUnique: vi.fn(),
      create: vi.fn()
    },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        platformWalletAccount: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'acc-1',
            balance: { minus: () => ({ lessThan: () => false, value: 10 }), value: 10 }
          }),
          update: vi.fn()
        },
        platformWalletLedgerEntry: {
          findUnique: vi.fn().mockResolvedValue(null),
          create: vi.fn()
        }
      };
      // Simplify: skip complex Decimal mock in transaction for this unit test path.
      return fn(tx);
    })
  }
}));

import { prisma } from '@sanova/database';
import { deliverLocalRailDepositUsdcToPrivy } from './localRailDepositPrivyFunding';

describe('deliverLocalRailDepositUsdcToPrivy', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('skips when deposit is not confirmed', async () => {
    vi.mocked(prisma.platformDeposit.findUnique).mockResolvedValue({
      id: 'dep-1',
      status: 'PENDING',
      metadata: {}
    } as never);

    const result = await deliverLocalRailDepositUsdcToPrivy('dep-1');
    expect(result).toEqual({ ok: false, skipped: 'deposit_not_confirmed' });
    expect(sendUsdcRentToInvestorWallet).not.toHaveBeenCalled();
  });

  it('sends USDC from treasury to the investor Privy wallet', async () => {
    vi.mocked(prisma.platformDeposit.findUnique).mockResolvedValue({
      id: 'dep-1',
      userId: 'user-1',
      investorId: 'inv-1',
      status: 'CONFIRMED',
      amountUsd: 10,
      provider: 'mercado_pago_qr',
      method: 'LOCAL_RAIL',
      txHash: null,
      metadata: {}
    } as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      walletAddress: '0x840aed84455c3a30ef23a34a4d961bc3e1d06b41',
      investorId: 'inv-1'
    } as never);
    sendUsdcRentToInvestorWallet.mockResolvedValue({
      status: 'SUBMITTED',
      txHash: '0xabc123'
    });
    vi.mocked(prisma.platformDeposit.update).mockResolvedValue({} as never);
    // Avoid asserting ledger move internals — use a no-op transaction for this case.
    vi.mocked(prisma.$transaction).mockResolvedValue(undefined as never);

    const result = await deliverLocalRailDepositUsdcToPrivy('dep-1');

    expect(sendUsdcRentToInvestorWallet).toHaveBeenCalledWith({
      walletAddress: '0x840aed84455C3a30Ef23a34a4D961BC3e1D06B41',
      amountUsd: 10
    });
    expect(result).toEqual({ ok: true, txHash: '0xabc123' });
    expect(prisma.platformDeposit.update).toHaveBeenCalled();
  });
});
