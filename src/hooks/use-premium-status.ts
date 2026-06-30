'use client';

import { useEffect, useState } from 'react';

/** Re-syncs with `/api/premium/status` so UI matches entitlements after hydration (fixes stale SSR). */
export function usePremiumStatus(serverInitial: boolean): boolean {
  const [active, setActive] = useState(serverInitial);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/premium/status', { cache: 'no-store' });
        if (!res.ok) return;
        const json = (await res.json()) as { premium_active?: boolean };
        if (!cancelled) setActive(!!json.premium_active);
      } catch {
        /* keep current */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return active;
}
