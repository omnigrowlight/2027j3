import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Image as ImageIcon,
  Link2,
  LogOut,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { sanitizeCanvaEmbedUrl, type WpThemeVibeConfig } from '../types/wpVibe';

interface CanvaStatus {
  configured: boolean;
  connected: boolean;
  profileName: string | null;
  redirectUri: string;
}

interface CanvaDesignItem {
  id: string;
  title: string;
  thumbnailUrl: string;
  viewUrl: string;
  updatedAt: number | null;
}

interface CanvaGraphicsPanelProps {
  vibe: WpThemeVibeConfig;
  recommendedQuery?: string;
  onChange: (next: WpThemeVibeConfig) => void;
  onNotify?: (msg: string) => void;
}

export function CanvaGraphicsPanel({
  vibe,
  recommendedQuery,
  onChange,
  onNotify,
}: CanvaGraphicsPanelProps) {
  const [mode, setMode] = useState<'embed' | 'account'>('embed');
  const [linkInput, setLinkInput] = useState(vibe.canvaEmbedUrl ?? '');
  const [linkError, setLinkError] = useState<string | null>(null);

  const [status, setStatus] = useState<CanvaStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [oauthError, setOauthError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [designs, setDesigns] = useState<CanvaDesignItem[]>([]);
  const [loadingDesigns, setLoadingDesigns] = useState(false);
  const [importingId, setImportingId] = useState<string | null>(null);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const loadStatus = useCallback(async () => {
    setLoadingStatus(true);
    try {
      const res = await fetch('/api/canva/status', { credentials: 'include' });
      if (res.ok) {
        const json = (await res.json()) as CanvaStatus;
        setStatus(json);
      }
    } catch {
      // Ignore transient check failure
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  const loadDesigns = useCallback(
    async (query?: string) => {
      setLoadingDesigns(true);
      setOauthError(null);
      try {
        const qs = query?.trim() ? `?query=${encodeURIComponent(query.trim())}` : '';
        const res = await fetch(`/api/canva/designs${qs}`, { credentials: 'include' });
        const json = (await res.json().catch(() => ({}))) as {
          items?: CanvaDesignItem[];
          error?: string;
        };
        if (!res.ok) {
          setOauthError(json.error || 'Could not load your Canva designs.');
          return;
        }
        setDesigns(json.items ?? []);
      } catch {
        setOauthError('Failed to reach Canva designs API.');
      } finally {
        setLoadingDesigns(false);
      }
    },
    []
  );

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    if (status?.connected && mode === 'account') {
      void loadDesigns(searchQuery);
    }
  }, [status?.connected, mode]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      // Exact same-origin check only
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;
      if (event.data?.provider !== 'canva') return;

      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setOauthError(null);
        onNotify?.('Canva account connected!');
        void loadStatus().then(() => loadDesigns());
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setOauthError(event.data?.error || 'Canva connection failed.');
      }
    };
    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [loadDesigns, loadStatus, onNotify, stopPolling]);

  const handleConnectCanva = async () => {
    setOauthError(null);
    setConnecting(true);
    try {
      const res = await fetch('/api/canva/auth/url', { credentials: 'include' });
      const json = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !json.url) {
        setConnecting(false);
        setOauthError(json.error || 'Could not start Canva sign-in.');
        return;
      }
      const popup = window.open(json.url, 'canva_oauth_popup', 'width=640,height=720');
      if (!popup) {
        setConnecting(false);
        setOauthError('Please allow popups for this site to connect Canva.');
        return;
      }
      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        try {
          const st = await fetch('/api/canva/status', { credentials: 'include' });
          if (st.ok) {
            const stJson = (await st.json()) as CanvaStatus;
            setStatus(stJson);
            if (stJson.connected) void loadDesigns();
          }
        } catch {
          // Ignore poll status error on manual close
        }
      }, 500);
    } catch {
      setConnecting(false);
      setOauthError('Could not connect to Canva right now.');
    }
  };

  const handleDisconnectCanva = async () => {
    try {
      await fetch('/api/canva/logout', { method: 'POST', credentials: 'include' });
    } catch {
      // Ignore
    }
    setDesigns([]);
    onNotify?.('Disconnected Canva account.');
    await loadStatus();
  };

  const handleApplyCanvaLink = () => {
    const raw = linkInput.trim();
    if (!raw) {
      onChange({ ...vibe, canvaEmbedUrl: '', showCanvaFlyerSection: false });
      setLinkError(null);
      return;
    }
    const clean = sanitizeCanvaEmbedUrl(raw);
    if (!clean) {
      setLinkError('Paste a valid https://www.canva.com/design/... share or view link.');
      return;
    }
    setLinkError(null);
    onChange({
      ...vibe,
      canvaEmbedUrl: clean,
      showCanvaFlyerSection: true,
    });
    onNotify?.('Canva flyer embed added to your one-page site.');
  };

  const handleImportDesign = async (design: CanvaDesignItem, target: 'hero' | 'about' | 'gallery') => {
    setImportingId(`${design.id}:${target}`);
    setOauthError(null);
    try {
      const res = await fetch('/api/canva/export', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ designId: design.id }),
      });
      const json = (await res.json().catch(() => ({}))) as { dataUrl?: string; error?: string };
      if (!res.ok || !json.dataUrl) {
        setOauthError(json.error || 'Could not export this Canva design.');
        return;
      }
      if (target === 'hero') {
        onChange({ ...vibe, heroImageUrl: json.dataUrl, canvaDesignTitle: design.title });
      } else if (target === 'about') {
        onChange({
          ...vibe,
          aboutImageUrl: json.dataUrl,
          showAboutSection: true,
          canvaDesignTitle: design.title,
        });
      } else {
        const nextGallery = [
          ...(vibe.galleryImages ?? []),
          { id: `canva-${design.id}-${Date.now()}`, url: json.dataUrl, caption: design.title },
        ];
        onChange({
          ...vibe,
          showGallerySection: true,
          galleryImages: nextGallery,
        });
      }
      onNotify?.(`Imported “${design.title}” from Canva into ${target}.`);
    } catch {
      setOauthError('Failed to import design from Canva.');
    } finally {
      setImportingId(null);
    }
  };

  const safeEmbed = sanitizeCanvaEmbedUrl(vibe.canvaEmbedUrl);
  const canvaSearchUrl = recommendedQuery
    ? `https://www.canva.com/templates/?query=${encodeURIComponent(recommendedQuery)}`
    : 'https://www.canva.com/';
  const runtimeCallbackUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/auth/canva/callback`
      : status?.redirectUri || '/auth/canva/callback';

  return (
    <div className="p-3 border border-[#E4E7EC] rounded-lg space-y-3 bg-[#FBFDFE]">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold text-[#0F172A] flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#0F5C4D]" />
            Canva flyer &amp; graphics
          </p>
          <p className="text-[10px] text-[#64748B]">
            Design your wedding, funeral obituary, or event flyer in Canva and drop it straight onto your one-page checkout.
          </p>
        </div>
        <a
          href={canvaSearchUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="px-2 py-1 text-[10px] font-semibold text-[#0F5C4D] bg-[#EAF3F1] hover:bg-[#DCECE8] rounded inline-flex items-center gap-1 shrink-0"
        >
          Open Canva
          <ExternalLink className="w-2.5 h-2.5" />
        </a>
      </div>

      {/* Mode Switcher */}
      <div className="grid grid-cols-2 gap-1 bg-white border border-[#E4E7EC] rounded-md p-0.5 text-[10px]">
        <button
          type="button"
          onClick={() => setMode('embed')}
          className={`py-1.5 px-2 rounded font-semibold inline-flex items-center justify-center gap-1 cursor-pointer ${
            mode === 'embed' ? 'bg-[#EAF3F1] text-[#0F5C4D]' : 'text-[#475569] hover:text-[#0F172A]'
          }`}
        >
          <Link2 className="w-3 h-3" />
          Canva link / embed
        </button>
        <button
          type="button"
          onClick={() => setMode('account')}
          className={`py-1.5 px-2 rounded font-semibold inline-flex items-center justify-center gap-1 cursor-pointer ${
            mode === 'account' ? 'bg-[#EAF3F1] text-[#0F5C4D]' : 'text-[#475569] hover:text-[#0F172A]'
          }`}
        >
          <ImageIcon className="w-3 h-3" />
          Connect Canva account
        </button>
      </div>

      {mode === 'embed' ? (
        <div className="space-y-2">
          <label className="block space-y-1">
            <span className="text-[10px] text-[#475569] font-medium">
              Paste Canva share or view link
            </span>
            <div className="flex items-center gap-1.5">
              <input
                type="url"
                value={linkInput}
                onChange={(e) => setLinkInput(e.target.value)}
                placeholder="https://www.canva.com/design/DAG.../view"
                className="flex-1 min-w-0 h-8 px-2.5 text-[11px] border border-[#E4E7EC] rounded-md bg-white focus:outline-none focus:border-[#0F5C4D]"
              />
              <button
                type="button"
                onClick={handleApplyCanvaLink}
                className="h-8 px-2.5 text-[11px] font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B4A3E] rounded-md cursor-pointer shrink-0"
              >
                Embed
              </button>
            </div>
          </label>
          {linkError && <p className="text-[10px] text-rose-700">{linkError}</p>}

          <p className="text-[10px] text-[#64748B]">
            In Canva: <strong>Share → Anyone with the link → Copy link</strong>. For full-bleed hero backgrounds, export as PNG (1920×1080) and upload below.
          </p>

          {safeEmbed && (
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between gap-2 text-[10px]">
                <label className="inline-flex items-center gap-1.5 text-[#0F172A] font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(vibe.showCanvaFlyerSection ?? true)}
                    onChange={(e) => onChange({ ...vibe, showCanvaFlyerSection: e.target.checked })}
                  />
                  Show embedded flyer section on site
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setLinkInput('');
                    onChange({ ...vibe, canvaEmbedUrl: '', showCanvaFlyerSection: false });
                  }}
                  className="text-rose-600 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                  Remove
                </button>
              </div>
              <div className="rounded-md overflow-hidden border border-[#E4E7EC] bg-white aspect-[16/9]">
                <iframe
                  src={safeEmbed}
                  title="Canva flyer preview"
                  loading="lazy"
                  sandbox="allow-scripts allow-same-origin allow-popups"
                  className="w-full h-full border-0"
                />
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-2.5">
          {oauthError && (
            <p className="p-2 text-[10px] bg-rose-50 border border-rose-200 text-rose-800 rounded-md">
              {oauthError}
            </p>
          )}

          {loadingStatus && !status ? (
            <p className="text-[10px] text-[#64748B]">Checking Canva API status…</p>
          ) : !status?.configured ? (
            <div className="p-2.5 bg-white border border-[#E4E7EC] rounded-md space-y-1.5 text-[10px] text-[#475569]">
              <p className="font-semibold text-[#0F172A]">Use your own Canva Connect API app</p>
              <p>
                Add <code className="font-mono-num text-[#0F172A]">CANVA_CLIENT_ID</code> and{' '}
                <code className="font-mono-num text-[#0F172A]">CANVA_CLIENT_SECRET</code> in{' '}
                <strong>Settings → Secrets</strong>, and register this callback URL in the Canva Developer Portal:
              </p>
              <code className="block px-2 py-1 rounded bg-[#F7F8FA] border border-[#E4E7EC] font-mono-num text-[10px] text-[#0F172A] break-all">
                {runtimeCallbackUrl}
              </code>
              <p className="text-[#64748B]">
                Meanwhile, you can paste any Canva share link in the <strong>Canva link / embed</strong> tab or upload a PNG directly.
              </p>
            </div>
          ) : !status.connected ? (
            <div className="space-y-2">
              <p className="text-[10px] text-[#475569]">
                Sign in with your Canva account to browse your flyers and import them straight into your hero background or gallery.
              </p>
              <button
                type="button"
                disabled={connecting}
                onClick={() => void handleConnectCanva()}
                className="w-full py-2 px-3 text-[11px] font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B4A3E] disabled:opacity-60 rounded-md inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {connecting ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                {connecting ? 'Waiting for Canva…' : 'Connect Canva Account'}
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-[10px]">
                <span className="inline-flex items-center gap-1 text-[#0F5C4D] font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Connected{status.profileName ? `: ${status.profileName}` : ''}
                </span>
                <button
                  type="button"
                  onClick={() => void handleDisconnectCanva()}
                  className="text-[#64748B] hover:text-rose-600 inline-flex items-center gap-1 cursor-pointer"
                >
                  <LogOut className="w-3 h-3" />
                  Disconnect
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-3 h-3 text-[#94A3B8] absolute left-2 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void loadDesigns(searchQuery);
                    }}
                    placeholder="Search your Canva designs…"
                    className="w-full h-7 pl-6 pr-2 text-[11px] border border-[#E4E7EC] rounded-md bg-white"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void loadDesigns(searchQuery)}
                  disabled={loadingDesigns}
                  className="h-7 px-2.5 text-[10px] font-semibold bg-white border border-[#E4E7EC] hover:border-[#0F5C4D] rounded-md cursor-pointer shrink-0"
                >
                  {loadingDesigns ? '…' : 'Search'}
                </button>
              </div>

              {designs.length === 0 ? (
                <p className="text-[10px] text-[#64748B] py-2 text-center">
                  {loadingDesigns ? 'Loading your Canva designs…' : 'No designs found. Try a different search or create one in Canva.'}
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-0.5">
                  {designs.map((d) => (
                    <div key={d.id} className="bg-white border border-[#E4E7EC] rounded-md overflow-hidden flex flex-col">
                      {d.thumbnailUrl ? (
                        <img src={d.thumbnailUrl} alt={d.title} className="w-full h-20 object-cover bg-[#F1F5F9]" />
                      ) : (
                        <div className="w-full h-20 bg-[#F1F5F9] flex items-center justify-center text-[#94A3B8]">
                          <ImageIcon className="w-5 h-5" />
                        </div>
                      )}
                      <div className="p-1.5 space-y-1">
                        <p className="text-[10px] font-semibold text-[#0F172A] truncate" title={d.title}>
                          {d.title}
                        </p>
                        <div className="flex flex-wrap gap-1">
                          {(['hero', 'about', 'gallery'] as const).map((slot) => (
                            <button
                              key={slot}
                              type="button"
                              disabled={Boolean(importingId)}
                              onClick={() => void handleImportDesign(d, slot)}
                              className="px-1.5 py-0.5 text-[9px] font-semibold bg-[#EAF3F1] text-[#0F5C4D] hover:bg-[#DCECE8] rounded capitalize cursor-pointer disabled:opacity-50"
                            >
                              {importingId === `${d.id}:${slot}` ? '…' : `→ ${slot}`}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
