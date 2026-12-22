'use client';

import { useEffect, useState } from 'react';
import { useCartStore } from '../store/useCartStore';

/**
 * Periodically drops browse-cart lines and abandoned checkout batches once
 * the 10-minute hold TTL elapses, so reserved UX does not linger forever.
 */
export function useCartHoldExpiry() {
  const purgeExpiredHolds = useCartStore((state) => state.purgeExpiredHolds);
  const nextExpiresAt = useCartStore((state) => state.nextHoldExpiresAt());
  const [expiredNotice, setExpiredNotice] = useState(false);

  useEffect(() => {
    const run = () => {
      const result = purgeExpiredHolds();
      if (result.removedItems > 0 || result.clearedBatch) {
        setExpiredNotice(true);
      }
    };

    run();
    const interval = window.setInterval(run, 15_000);
    return () => window.clearInterval(interval);
  }, [purgeExpiredHolds]);

  useEffect(() => {
    if (!nextExpiresAt) {
      return;
    }

    const delay = Math.max(0, nextExpiresAt - Date.now() + 250);
    const timer = window.setTimeout(() => {
      const result = purgeExpiredHolds();
      if (result.removedItems > 0 || result.clearedBatch) {
        setExpiredNotice(true);
      }
    }, delay);

    return () => window.clearTimeout(timer);
  }, [nextExpiresAt, purgeExpiredHolds]);

  return {
    expiredNotice,
    dismissExpiredNotice: () => setExpiredNotice(false)
  };
}
