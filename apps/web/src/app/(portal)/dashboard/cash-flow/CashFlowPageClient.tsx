'use client';

import { useEffect, useState } from 'react';
import { useTranslation } from '../../../../i18n/LocaleProvider';
import { DashboardSkeleton } from '../../../../components/dashboard/DashboardSkeleton';
import { InvestorPageHeader } from '../../../../components/dashboard/investor/InvestorPageHeader';
import { PlatformWalletView } from '../../../../components/wallet/PlatformWalletView';

import { useMobilePortal } from '../../../../hooks/useMobilePortal';
import { PwaCashFlowView } from '../../../../components/pwa/PwaCashFlowView';

export function CashFlowPageClient() {
  const isMobilePortal = useMobilePortal();
  const t = useTranslation();
  const c = t.cashFlow;

  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return <DashboardSkeleton />;
  }

  if (isMobilePortal) {
    return <PwaCashFlowView />;
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 bg-terminal-bg text-terminal-text md:space-y-8">
      <InvestorPageHeader eyebrow={c.eyebrow} title={c.title} subtitle={c.subtitle} />

      <article className="rounded-xl border border-terminal-border bg-terminal-card p-4 sm:p-6">
        <PlatformWalletView hideHeader embedded showMarketplaceCta />
      </article>
    </div>
  );
}
