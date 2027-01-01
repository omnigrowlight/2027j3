import { useEffect, useState } from 'react';
import type { PublicLiveModulesSnapshot } from '../utils/siteWidgets';

export function usePublicLiveModules(slug: string): PublicLiveModulesSnapshot | undefined {
  const [snapshot, setSnapshot] = useState<PublicLiveModulesSnapshot | undefined>(undefined);

  useEffect(() => {
    const clean = (slug || '').trim().toLowerCase();
    if (!clean) {
      setSnapshot(undefined);
      return;
    }
    let cancelled = false;
    fetch(`/api/public/site/${encodeURIComponent(clean)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((payload) => {
        if (cancelled || !payload || typeof payload !== 'object') return;
        setSnapshot({
          services: Array.isArray(payload.services) ? payload.services : undefined,
          billingCatalog: Array.isArray(payload.billingCatalog) ? payload.billingCatalog : undefined,
          membershipTiers: Array.isArray(payload.membershipTiers) ? payload.membershipTiers : undefined,
          events: Array.isArray(payload.events) ? payload.events : undefined,
          publicForms: Array.isArray(payload.publicForms) ? payload.publicForms : undefined,
        });
      })
      .catch(() => {
        // Offline / local-only workspace gracefully falls back to in-memory data + localStorage
      });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  return snapshot;
}
