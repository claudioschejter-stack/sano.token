'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { AppSidebar } from './AppSidebar';
import { PortalMobileNav } from './PortalMobileNav';
import { PortalAccountStatusBar } from '../account/PortalAccountStatusBar';
import { PortalShell } from './PortalShell';
import { PwaShell } from '../pwa/PwaShell';
import { MobileAppDownloadModal } from '../pwa/MobileAppDownloadModal';
import { LandingHeader } from '../landing/LandingHeader';
import { useMobilePortal } from '../../hooks/useMobilePortal';
import { usePortalInstallGate } from '../../hooks/usePortalInstallGate';
import { allowsMarketplaceBrowse } from '../../lib/auth/middlewarePolicy';

export function PortalLayoutClient({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? '';
  const { status } = useSession();
  const isMobilePortal = useMobilePortal();
  const { shouldGate, markSeenThisSession, acceptInstall } = usePortalInstallGate();

  /**
   * Guests may browse marketplace listings. They must not see portal chrome
   * (sidebar / PWA shell / Sign Out) — that belongs to authenticated sessions.
   */
  const guestMarketplaceBrowse =
    status !== 'authenticated' && allowsMarketplaceBrowse(pathname);

  if (guestMarketplaceBrowse) {
    return (
      <div className="min-h-screen bg-terminal-bg text-terminal-text">
        <LandingHeader />
        <main className="safe-x mx-auto w-full max-w-7xl px-4 py-6 md:px-6 md:py-8">{children}</main>
      </div>
    );
  }

  if (isMobilePortal) {
    return (
      <>
        <MobileAppDownloadModal
          open={shouldGate}
          onClose={markSeenThisSession}
          onContinueWeb={markSeenThisSession}
          onInstallAccepted={acceptInstall}
        />
        <PwaShell>
          <PortalAccountStatusBar />
          <PortalShell>{children}</PortalShell>
        </PwaShell>
      </>
    );
  }

  return (
    <div className="portal-shell flex min-h-dvh min-h-0 flex-col overflow-hidden bg-terminal-bg md:flex-row">
      <AppSidebar />
      <main className="safe-x min-h-0 flex-1 overflow-y-auto bg-terminal-bg px-4 pb-nav-safe pt-[4.5rem] text-terminal-text md:p-8 md:pb-8 md:pt-8">
        <PortalAccountStatusBar />
        <PortalShell>{children}</PortalShell>
      </main>
      <PortalMobileNav />
    </div>
  );
}
