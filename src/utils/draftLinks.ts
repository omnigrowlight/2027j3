/**
 * Shared client-side draft storage & unique resume-link helper
 * for public intake, booking, and application forms.
 * Uses localStorage with automatic sessionStorage fallback.
 */

export interface StoredDraftEnvelope<T = Record<string, unknown>> {
  id: string;
  scope: string;
  savedAt: string;
  data: T;
}

const REGISTRY_PREFIX = 'omnigrow_draft_v2:';
const LATEST_PREFIX = 'omnigrow_draft_latest:';

function generateDraftId(): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 10)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  return `drf_${rand}`;
}

function getStores(): Storage[] {
  const stores: Storage[] = [];
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      stores.push(window.localStorage);
    }
  } catch {
    // ignore storage access errors
  }
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      stores.push(window.sessionStorage);
    }
  } catch {
    // ignore storage access errors
  }
  return stores;
}

function buildItemKey(scope: string, draftId: string): string {
  return `${REGISTRY_PREFIX}${scope}:${draftId}`;
}

function buildLatestKey(scope: string): string {
  return `${LATEST_PREFIX}${scope}`;
}

export function readHashQueryParam(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const hash = window.location.hash || '';
    const qi = hash.indexOf('?');
    if (qi >= 0) {
      const v = new URLSearchParams(hash.slice(qi + 1)).get(key);
      if (v) return v;
    }
    return new URLSearchParams(window.location.search).get(key);
  } catch {
    return null;
  }
}

export function setHashQueryParam(key: string, value: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    const hash = window.location.hash || '';
    if (!hash.startsWith('#/')) return;
    const [pathPart, queryPart = ''] = hash.split('?');
    const params = new URLSearchParams(queryPart);
    if (value === null || value === '') {
      params.delete(key);
    } else {
      params.set(key, value);
    }
    const qs = params.toString();
    const nextHash = `${pathPart}${qs ? `?${qs}` : ''}`;
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${nextHash}`);
  } catch {
    // ignore history errors
  }
}

export function buildResumeUrl(draftId: string, extraParams?: Record<string, string>): string {
  if (typeof window === 'undefined') return `?draftId=${encodeURIComponent(draftId)}`;
  const hash = window.location.hash || '';
  const [pathPart, queryPart = ''] = hash.split('?');
  const params = new URLSearchParams(queryPart);
  // Drop bulky legacy encoded token when issuing a clean unique draftId link
  params.delete('draft');
  if (extraParams) {
    for (const [k, v] of Object.entries(extraParams)) {
      if (v) params.set(k, v);
    }
  }
  params.set('draftId', draftId);
  const nextHash = `${pathPart || '#/'}` + `?${params.toString()}`;
  return `${window.location.origin}${window.location.pathname}${window.location.search}${nextHash}`;
}

export function saveUniqueDraft<T extends Record<string, unknown>>(
  scope: string,
  data: T,
  existingDraftId?: string | null,
  extraParams?: Record<string, string>
): { draftId: string; resumeUrl: string; savedAt: string; storageKind: 'local' | 'session' | 'memory' } {
  const draftId = existingDraftId && /^drf_[a-z0-9]+$/i.test(existingDraftId) ? existingDraftId : generateDraftId();
  const savedAt = new Date().toISOString();
  const envelope: StoredDraftEnvelope<T> = { id: draftId, scope, savedAt, data };
  const serialized = JSON.stringify(envelope);
  const itemKey = buildItemKey(scope, draftId);
  const latestKey = buildLatestKey(scope);

  let storageKind: 'local' | 'session' | 'memory' = 'memory';
  const stores = getStores();
  for (let i = 0; i < stores.length; i += 1) {
    try {
      stores[i].setItem(itemKey, serialized);
      stores[i].setItem(latestKey, draftId);
      storageKind = i === 0 ? 'local' : 'session';
      break;
    } catch {
      // Fall through to sessionStorage if localStorage quota is full
    }
  }

  setHashQueryParam('draftId', draftId);
  const resumeUrl = buildResumeUrl(draftId, extraParams);
  return { draftId, resumeUrl, savedAt, storageKind };
}

export function loadDraftById<T = Record<string, unknown>>(
  scope: string,
  draftId: string
): StoredDraftEnvelope<T> | null {
  if (!draftId) return null;
  const itemKey = buildItemKey(scope, draftId);
  for (const store of getStores()) {
    try {
      const raw = store.getItem(itemKey);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as StoredDraftEnvelope<T>;
      if (parsed && typeof parsed === 'object' && parsed.data) {
        return parsed;
      }
    } catch {
      // ignore corrupted entries
    }
  }
  return null;
}

export function loadLatestDraft<T = Record<string, unknown>>(
  scope: string
): StoredDraftEnvelope<T> | null {
  const latestKey = buildLatestKey(scope);
  for (const store of getStores()) {
    try {
      const latestId = store.getItem(latestKey);
      if (!latestId) continue;
      const found = loadDraftById<T>(scope, latestId);
      if (found) return found;
    } catch {
      // ignore
    }
  }
  return null;
}

export function deleteDraft(scope: string, draftId?: string | null): void {
  const latestKey = buildLatestKey(scope);
  for (const store of getStores()) {
    try {
      const targetId = draftId || store.getItem(latestKey);
      if (targetId) {
        store.removeItem(buildItemKey(scope, targetId));
      }
      store.removeItem(latestKey);
    } catch {
      // ignore
    }
  }
  if (readHashQueryParam('draftId')) {
    setHashQueryParam('draftId', null);
  }
}

export function formatDraftTime(iso?: string): string {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}
