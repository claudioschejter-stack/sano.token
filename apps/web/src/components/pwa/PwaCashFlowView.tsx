'use client';

import { useEffect, useState } from 'react';
import { useTranslation } from '../../i18n/LocaleProvider';
import { DashboardSkeleton } from '../dashboard/DashboardSkeleton';
import { PlatformWalletView } from '../wallet/PlatformWalletView';

export function PwaCashFlowView() {
  const t = useTranslation();
  const c = t.cashFlow;
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return <DashboardSkeleton />;
  }

  return (
    <div className="-mx-4 space-y-5 pb-2 font-sans">
      <div className="px-4">
        <h1 className="text-xl font-bold text-slate-900">{c.title}</h1>
        <p className="mt-1 text-sm text-slate-500">{c.subtitle}</p>
      </div>

      <div className="px-4">
        <PlatformWalletView hideHeader embedded showMarketplaceCta />
      </div>
    </div>
  );
}
