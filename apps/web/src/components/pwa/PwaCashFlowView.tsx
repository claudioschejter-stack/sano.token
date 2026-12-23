'use client';

import { useEffect, useState } from 'react';
import { DashboardSkeleton } from '../dashboard/DashboardSkeleton';
import { PlatformWalletView } from '../wallet/PlatformWalletView';

export function PwaCashFlowView() {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return <DashboardSkeleton />;
  }

  return (
    <div className="-mx-4 px-4 pb-2 font-sans">
      <PlatformWalletView embedded showMarketplaceCta />
    </div>
  );
}
