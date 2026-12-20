import { prisma } from '@sanova/database';
import { setInvestorKycAllowlist } from './kycAllowlist';
import { isRwaOperatorConfigured } from './rwaOperatorSigner';
import { isPendingInvestorWallet } from '../investor/provisionInvestorProfile';
import { upsertInvestorAllowlist } from '../admin/investorsService';

/**
 * Automatically whitelists an investor's wallet on all active on-chain token contracts
 * after their KYC is approved. Called from:
 *  - Didit KYC webhook (APPROVED status) when a wallet is already linked
 *  - Investor wallet link API (POST/PATCH) when KYC is already APPROVED
 *
 * Non-blocking: logs errors but never throws — does not affect the caller's response.
 */
export async function autoAllowlistInvestorWallet(userId: string): Promise<void> {
  try {
    if (!isRwaOperatorConfigured()) {
      console.warn('[autoAllowlist] RWA operator not configured — skipping on-chain whitelist');
      return;
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        kycStatus: true,
        walletAddress: true,
        investor: {
          select: { walletAddress: true }
        }
      }
    });

    if (!user || user.kycStatus !== 'APPROVED') {
      return;
    }

    const candidates = [
      user.walletAddress?.trim(),
      user.investor?.walletAddress?.trim()
    ];

    const walletAddress = candidates.find(
      (addr) => addr && addr.length > 10 && !isPendingInvestorWallet(addr)
    );

    if (!walletAddress) {
      console.info('[autoAllowlist] No real wallet linked yet for userId', userId);
      return;
    }

    const projects = await prisma.project.findMany({
      where: { contractAddress: { not: null }, isActive: true },
      select: { id: true, title: true, contractAddress: true, vaultAddress: true }
    });

    if (!projects.length) {
      console.info('[autoAllowlist] No active token contracts to whitelist on');
      return;
    }

    const results: Array<{ project: string; success: boolean; txHash?: string; error?: string }> = [];

    for (const project of projects) {
      if (!project.contractAddress) continue;
      try {
        const result = await setInvestorKycAllowlist({
          tokenAddress: project.contractAddress,
          walletAddress,
          approved: true
        });

        /**
         * Timelock schedule/pending means the chain is not approved yet — only
         * sync the DB allowlist once KYC is actually on-chain, or the purchase
         * gate would open before shares can be delivered.
         */
        const onChain =
          result.via === 'already_set' ||
          result.via === 'safe_module' ||
          result.via === 'token_owner';

        if (onChain) {
          await upsertInvestorAllowlist({
            userId,
            projectId: project.id,
            walletAddress,
            approved: true,
            txHash: result.txHash ?? null
          });
        } else {
          const readyAt =
            'readyAt' in result && typeof result.readyAt === 'number' ? result.readyAt : null;
          console.info(
            `[autoAllowlist] ${project.title}: ${result.via}` +
              (readyAt ? ` (readyAt ${new Date(readyAt * 1000).toISOString()})` : '')
          );
        }

        results.push({ project: project.title, success: true, txHash: result.txHash ?? undefined });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        results.push({ project: project.title, success: false, error: message });
        console.error(`[autoAllowlist] Failed on ${project.title} (${project.contractAddress}):`, message);
      }
    }

    /**
     * Vaults deployed before the receiver check was narrowed also demand
     * `externalContractAllowed` for the investor, and that allowance is
     * timelocked. Starting it here is what keeps the wait inside onboarding
     * instead of turning an investor's first purchase into a 24-hour block.
     */
    const vaultProjects = projects.filter((project) => project.vaultAddress?.trim());
    if (vaultProjects.length) {
      const { allowVaultRecipientWithReport } = await import(
        '../payments/ensureInvestorAllowlist'
      );
      const vaultAttempts = await allowVaultRecipientWithReport({
        walletAddress,
        projectIds: vaultProjects.map((project) => project.id)
      }).catch((err) => {
        console.error('[autoAllowlist] vault recipient allowance failed', err);
        return [];
      });
      for (const attempt of vaultAttempts) {
        results.push({
          project: `${attempt.projectTitle} (vault)`,
          success: attempt.ok,
          txHash: attempt.txHash ?? undefined,
          error: attempt.error
        });
      }
    }

    const succeeded = results.filter((r) => r.success).length;
    const failed = results.filter((r) => !r.success).length;
    console.info(
      `[autoAllowlist] Whitelist complete for ${walletAddress}: ${succeeded} succeeded, ${failed} failed`,
      results.filter((r) => !r.success)
    );
  } catch (err) {
    console.error('[autoAllowlist] Unexpected error for userId', userId, err);
  }
}
