import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  Globe,
  History,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  UploadCloud,
  X,
  XCircle,
} from 'lucide-react';
import type { OmniGrowData } from '../types/omnigrow';
import type {
  StandaloneDeploymentSummary,
  StandaloneStatusResponse,
  StandaloneTargetMode,
} from '../types/onePageStandalone';
import type { WpThemeVibeConfig } from '../types/wpVibe';
import {
  downloadStandaloneOnePageZip,
  generateStandaloneOnePageBundle,
} from '../utils/standaloneOnePageGenerator';
import { saasApi } from '../utils/saasApi';
import type { PublicLiveModulesSnapshot } from '../utils/siteWidgets';

interface StandaloneOnePagePanelProps {
  data: OmniGrowData;
  vibe: WpThemeVibeConfig;
  liveModules?: PublicLiveModulesSnapshot;
  onNotify: (msg: string) => void;
}

function formatTs(iso?: string): string {
  if (!iso) return '';
  return iso.slice(0, 16).replace('T', ' ');
}

export function StandaloneOnePagePanel({
  data,
  vibe,
  liveModules,
  onNotify,
}: StandaloneOnePagePanelProps) {
  const { settings } = data;
  const siteCfg = data.siteLaunch;

  const [status, setStatus] = useState<StandaloneStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [authRequired, setAuthRequired] = useState(false);

  const [targetMode, setTargetMode] = useState<StandaloneTargetMode>('subdomain');
  const [subdomainLabel, setSubdomainLabel] = useState(
    (settings.slug || 'my-site').toLowerCase().replace(/[^a-z0-9-]+/g, '-')
  );
  const [customDomain, setCustomDomain] = useState(
    siteCfg?.domainMode === 'vanity_domain' && siteCfg.selectedDomain
      ? siteCfg.selectedDomain
      : ''
  );
  const [enhanceWebsiteId, setEnhanceWebsiteId] = useState(
    siteCfg?.enhanceWebsiteId &&
      !siteCfg.enhanceWebsiteId.startsWith('web_pending') &&
      !siteCfg.enhanceWebsiteId.startsWith('site_pending')
      ? siteCfg.enhanceWebsiteId
      : ''
  );
  const [releaseNote, setReleaseNote] = useState('');

  const [provisioning, setProvisioning] = useState(false);
  const [deploying, setDeploying] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [rollingBackId, setRollingBackId] = useState<string | null>(null);
  const [confirmRollbackId, setConfirmRollbackId] = useState<string | null>(null);
  const [lastOutcome, setLastOutcome] = useState<{
    ok: boolean;
    message: string;
    liveUrl?: string;
  } | null>(null);
  const [inspectTarget, setInspectTarget] = useState<{
    deployment: StandaloneDeploymentSummary;
    path: string;
    content: string;
  } | null>(null);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const res = await saasApi.getStandaloneStatus(settings.slug);
      setStatus(res);
      setAuthRequired(false);
    } catch (err) {
      const statusCode = (err as { status?: number })?.status;
      if (statusCode === 401) {
        setAuthRequired(true);
      } else {
        onNotify(err instanceof Error ? err.message : 'Could not load standalone deploy status.');
      }
    } finally {
      setLoading(false);
    }
  }, [settings.slug, onNotify]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const subdomainRoot = status?.defaultSubdomainRoot || 'omnigrow365.com';
  const resolvedDomain =
    targetMode === 'subdomain'
      ? `${subdomainLabel.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-') || settings.slug}.${subdomainRoot}`
      : customDomain.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');

  const matchedEnhanceSite = status?.enhanceSites.find(
    (s) => s.domain.toLowerCase() === resolvedDomain.toLowerCase()
  );

  const handleProvisionBlankSite = async () => {
    if (!resolvedDomain) {
      onNotify('Enter a subdomain or domain first.');
      return;
    }
    setProvisioning(true);
    setLastOutcome(null);
    try {
      const res = await saasApi.provisionEnhanceSite({
        tenantSlug: settings.slug,
        domain: resolvedDomain,
        sslEnabled: true,
      });
      setEnhanceWebsiteId(res.enhanceWebsiteId);
      const msg = `Blank Enhance website created for ${res.domain} (no WordPress installed). Now publish and extract the ZIP into public_html/.`;
      setLastOutcome({ ok: true, message: msg });
      onNotify(msg);
      await loadStatus();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not create Enhance blank website.';
      setLastOutcome({ ok: false, message: msg });
      onNotify(msg);
    } finally {
      setProvisioning(false);
    }
  };

  const handlePublishStandalone = async () => {
    setDeploying(true);
    setLastOutcome(null);
    try {
      const bundle = generateStandaloneOnePageBundle(data, vibe, window.location.origin, liveModules);
      const res = await saasApi.deployStandaloneSite({
        tenantSlug: settings.slug,
        businessName: settings.businessName,
        targetMode,
        targetDomain: resolvedDomain,
        enhanceWebsiteId: matchedEnhanceSite?.websiteId || enhanceWebsiteId.trim() || undefined,
        files: bundle.files.map((f) => ({ path: f.path, content: f.content })),
        assets: bundle.apiAssets,
        note: releaseNote.trim() || undefined,
      });
      setReleaseNote('');
      setLastOutcome({
        ok: true,
        message: res.message,
        liveUrl: res.livePreviewUrl,
      });
      onNotify(`Published standalone v${res.deployment.version} live!`);
      await loadStatus();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Standalone publish failed.';
      setLastOutcome({ ok: false, message: msg });
      onNotify(msg);
    } finally {
      setDeploying(false);
    }
  };

  const handleDownloadZip = async () => {
    setDownloading(true);
    try {
      const filename = await downloadStandaloneOnePageZip(data, vibe, window.location.origin, liveModules);
      onNotify(`Downloaded Enhance Blank Website bundle: ${filename}`);
    } catch {
      onNotify('Could not package standalone ZIP. Please try again.');
    } finally {
      setDownloading(false);
    }
  };

  const handleRollback = async (dep: StandaloneDeploymentSummary) => {
    setRollingBackId(dep.id);
    setLastOutcome(null);
    try {
      const res = await saasApi.rollbackStandaloneSite({
        deploymentId: dep.id,
        note: `Rolled back to v${dep.version}`,
      });
      setConfirmRollbackId(null);
      setLastOutcome({
        ok: true,
        message: res.message,
        liveUrl: res.livePreviewUrl,
      });
      onNotify(res.message);
      await loadStatus();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Rollback failed.';
      setLastOutcome({ ok: false, message: msg });
      onNotify(msg);
    } finally {
      setRollingBackId(null);
    }
  };

  const handleInspectFile = async (dep: StandaloneDeploymentSummary, filePath: string) => {
    try {
      const res = await saasApi.getStandaloneDeploymentFile(dep.id, filePath);
      setInspectTarget({ deployment: dep, path: res.path, content: res.content });
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not load snapshot file.');
    }
  };

  if (authRequired) {
    return (
      <div className="px-6 py-5 bg-[#F7F8FA] border-t border-[#E4E7EC] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#64748B]">
        <span>
          Sign in to your OmniGrow workspace to publish directly to a live standalone URL and
          provision an Enhance Blank website. You can still download the ready-to-upload ZIP right now.
        </span>
        <button
          type="button"
          onClick={() => void handleDownloadZip()}
          disabled={downloading}
          className="px-3.5 py-2 text-xs font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B4A3E] rounded-lg inline-flex items-center gap-1.5 cursor-pointer shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          {downloading ? 'Packaging…' : 'Download ZIP'}
        </button>
      </div>
    );
  }

  const livePath = status?.livePreviewPath || `/standalone/${encodeURIComponent(settings.slug)}/`;
  const hasLiveSite = Boolean(status?.activeVersion);

  return (
    <div className="border-t border-[#E4E7EC] bg-[#F7F8FA]/70 divide-y divide-[#E4E7EC]">
      {/* Target Setup & Publish Controls */}
      <div className="p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#0F172A] flex items-center gap-2">
              <Globe className="w-4 h-4 text-[#0F5C4D]" />
              Install directly on Enhance Blank website (no WordPress)
            </h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              Zero WordPress, zero PHP database, zero plugins. Publish to your live standalone URL and drop the static ZIP into <code className="font-mono-num text-[#0F172A]">public_html/</code> on any Enhance subdomain or custom domain.
            </p>
          </div>
          <div className="flex items-center gap-2 text-[11px] shrink-0">
            <span
              className={`font-semibold ${
                status?.configured && status.enabled ? 'text-[#0F5C4D]' : 'text-[#B45309]'
              }`}
            >
              {loading
                ? 'Checking Enhance…'
                : status?.configured && status.enabled
                  ? `Enhance connected (${status.baseUrlHost})`
                  : 'Local standalone hosting ready'}
            </span>
            <button
              type="button"
              onClick={() => void loadStatus()}
              className="p-1.5 bg-white border border-[#E4E7EC] rounded-lg text-[#64748B] hover:text-[#0F172A] cursor-pointer"
              title="Refresh Enhance status & history"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Subdomain vs Custom Domain Toggle */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-4 space-y-2">
            <label className="block text-[11px] font-medium text-[#475569]">
              Install destination
            </label>
            <div className="grid grid-cols-2 gap-1.5 bg-white border border-[#E4E7EC] rounded-lg p-1 text-xs">
              <button
                type="button"
                onClick={() => setTargetMode('subdomain')}
                className={`py-2 px-2.5 rounded-md font-medium cursor-pointer transition-colors ${
                  targetMode === 'subdomain'
                    ? 'bg-[#EAF3F1] text-[#0F5C4D] font-semibold'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                Free subdomain
              </button>
              <button
                type="button"
                onClick={() => setTargetMode('custom_domain')}
                className={`py-2 px-2.5 rounded-md font-medium cursor-pointer transition-colors ${
                  targetMode === 'custom_domain'
                    ? 'bg-[#EAF3F1] text-[#0F5C4D] font-semibold'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                Custom domain
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 space-y-1">
            <label className="block text-[11px] font-medium text-[#475569]">
              {targetMode === 'subdomain' ? 'Enhance subdomain' : 'Custom domain or subdomain'}
            </label>
            {targetMode === 'subdomain' ? (
              <div className="flex items-stretch rounded-lg border border-[#E4E7EC] bg-white overflow-hidden">
                <input
                  type="text"
                  value={subdomainLabel}
                  onChange={(e) =>
                    setSubdomainLabel(
                      e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, '-')
                    )
                  }
                  placeholder="your-business"
                  className="flex-1 min-w-0 px-3 py-2 text-xs font-mono-num focus:outline-none"
                />
                <span className="px-3 py-2 text-xs font-mono-num bg-[#F7F8FA] text-[#64748B] border-l border-[#E4E7EC] flex items-center">
                  .{subdomainRoot}
                </span>
              </div>
            ) : (
              <>
                <input
                  type="text"
                  list={status && status.enhanceSites.length > 0 ? 'enhance-blank-sites' : undefined}
                  value={customDomain}
                  onChange={(e) => setCustomDomain(e.target.value)}
                  placeholder="book.yourdomain.com or yourdomain.com"
                  className="w-full px-3 py-2 text-xs font-mono-num bg-white border border-[#E4E7EC] rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                />
                {status && status.enhanceSites.length > 0 && (
                  <datalist id="enhance-blank-sites">
                    {status.enhanceSites.map((s) => (
                      <option key={s.websiteId} value={s.domain} />
                    ))}
                  </datalist>
                )}
              </>
            )}
            <p className="text-[11px] text-[#64748B]">
              {matchedEnhanceSite
                ? `Found on Enhance (${matchedEnhanceSite.websiteId}).`
                : targetMode === 'custom_domain' && status?.defaultServerIp
                  ? `Point DNS A record to ${status.defaultServerIp} in Enhance.`
                  : 'Will be created as a lightweight Enhance Blank website.'}
            </p>
          </div>

          <div className="lg:col-span-3 flex flex-col justify-end">
            <button
              type="button"
              disabled={provisioning || !status?.enabled || Boolean(matchedEnhanceSite) || targetMode !== 'subdomain'}
              onClick={() => void handleProvisionBlankSite()}
              className="w-full py-2 px-3 text-xs font-semibold text-[#0F5C4D] bg-white border border-[#0F5C4D]/30 hover:bg-[#EAF3F1] disabled:opacity-50 rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
              title={
                targetMode !== 'subdomain'
                  ? 'Add custom domains inside Enhance, then link here'
                  : !status?.enabled
                    ? 'Configure Enhance API in Super Admin first'
                    : matchedEnhanceSite
                      ? 'Website already exists on Enhance'
                      : 'Create a Blank website on Enhance (no WordPress)'
              }
            >
              {provisioning ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <PlusCircle className="w-3.5 h-3.5" />
              )}
              {matchedEnhanceSite
                ? 'Blank site linked'
                : provisioning
                  ? 'Creating…'
                  : 'Create Blank site'}
            </button>
          </div>
        </div>

        {/* Release note + Primary Publish & Download */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <input
            type="text"
            value={releaseNote}
            onChange={(e) => setReleaseNote(e.target.value)}
            placeholder="Release note (e.g. Updated prices & hero photo)"
            className="flex-1 px-3 py-2 text-xs bg-white border border-[#E4E7EC] rounded-lg"
          />
          <button
            type="button"
            disabled={downloading}
            onClick={() => void handleDownloadZip()}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#0F172A] bg-white border border-[#E4E7EC] hover:border-[#0F5C4D] disabled:opacity-60 rounded-lg cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            {downloading ? 'Packaging…' : 'Download ZIP'}
          </button>
          <button
            type="button"
            disabled={deploying}
            onClick={() => void handlePublishStandalone()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B473C] disabled:opacity-60 rounded-lg cursor-pointer shrink-0 whitespace-nowrap"
          >
            {deploying ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <UploadCloud className="w-3.5 h-3.5" />
            )}
            {deploying ? 'Publishing…' : 'Publish standalone'}
          </button>
        </div>

        {/* Readiness Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#475569] pt-1">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-[#0F5C4D]" />
              No WordPress or MySQL required
            </span>
            <span>Pure HTML5 / CSS / JS</span>
            <span>Direct OmniGrow API + WhatsApp fallback</span>
          </div>
          {hasLiveSite && (
            <a
              href={livePath}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-[#0F5C4D] hover:underline"
            >
              Open live preview (v{status?.activeVersion})
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>

        {lastOutcome && (
          <div
            className={`px-3.5 py-2.5 rounded-lg border text-xs flex flex-wrap items-center justify-between gap-2 ${
              lastOutcome.ok
                ? 'bg-[#EAF3F1] border-[#0F5C4D]/25 text-[#0F5C4D]'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            <div className="flex items-start gap-2 min-w-0">
              {lastOutcome.ok ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{lastOutcome.message}</span>
            </div>
            {lastOutcome.liveUrl && (
              <a
                href={lastOutcome.liveUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold underline shrink-0"
              >
                Open site
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        )}

        {/* Quick 3-step Enhance Blank website install note */}
        <div className="bg-white border border-[#E4E7EC] rounded-lg px-4 py-3 text-[11px] text-[#475569] space-y-1">
          <p className="font-semibold text-[#0F172A]">Deploy on Enhance in 3 steps</p>
          <ol className="list-decimal list-inside space-y-0.5">
            <li>
              In Enhance, select <strong>New website → Blank website</strong> (skip WordPress).
            </li>
            <li>
              Assign <code className="font-mono-num text-[#0F172A]">{resolvedDomain || `${settings.slug}.${subdomainRoot}`}</code> with SSL enabled.
            </li>
            <li>
              Upload &amp; extract the downloaded ZIP directly inside <code className="font-mono-num text-[#0F172A]">public_html/</code>.
            </li>
          </ol>
        </div>
      </div>

      {/* Version History & Rollback */}
      <div className="p-5 sm:p-6 space-y-3 bg-white">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-xs font-semibold text-[#0F172A] flex items-center gap-1.5">
            <History className="w-3.5 h-3.5 text-[#0F5C4D]" />
            Standalone version history ({status?.deployments.length ?? 0})
          </h4>
          {status?.activeVersion && (
            <span className="text-[11px] font-mono-num text-[#64748B]">
              Live v{status.activeVersion}
            </span>
          )}
        </div>

        {!status || status.deployments.length === 0 ? (
          <p className="text-xs text-[#64748B] py-3">
            No standalone builds published yet. Click <strong>Publish standalone</strong> above to
            launch an instant WordPress-free site and save a rollback snapshot.
          </p>
        ) : (
          <div className="border border-[#E4E7EC] rounded-lg divide-y divide-[#F1F5F9] overflow-hidden">
            {status.deployments.slice(0, 12).map((dep) => (
              <div
                key={dep.id}
                className="p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-num font-semibold text-[#0F172A]">
                      v{dep.version}
                    </span>
                    <span className="px-2 py-0.5 rounded text-[11px] font-medium capitalize text-[#0F5C4D] bg-[#EAF3F1]">
                      {dep.status.replace('_', ' ')}
                    </span>
                    <span className="text-[11px] font-mono-num text-[#64748B]">
                      {dep.targetDomain} · sha256:{dep.checksum}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#64748B]">
                    {formatTs(dep.createdAt)} · {dep.fileCount} files
                    {dep.assetCount > 0 ? ` + ${dep.assetCount} images` : ''} (
                    {(dep.totalBytes / 1024).toFixed(1)} KB)
                    {dep.note ? ` · “${dep.note}”` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleInspectFile(dep, 'index.html')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-[#334155] bg-white border border-[#E4E7EC] hover:border-[#0F5C4D] rounded-md cursor-pointer"
                  >
                    <Eye className="w-3 h-3" />
                    Inspect
                  </button>
                  {confirmRollbackId === dep.id ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={rollingBackId === dep.id}
                        onClick={() => void handleRollback(dep)}
                        className="px-2.5 py-1.5 text-[11px] font-semibold text-white bg-[#0F5C4D] rounded-md cursor-pointer disabled:opacity-60"
                      >
                        {rollingBackId === dep.id ? 'Restoring…' : 'Confirm'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmRollbackId(null)}
                        className="p-1 text-[#64748B] cursor-pointer"
                        aria-label="Cancel rollback"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmRollbackId(dep.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-[#0F5C4D] bg-[#EAF3F1] hover:bg-[#DCECE8] rounded-md cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Rollback
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Snapshot Inspector Modal */}
      {inspectTarget && (
        <div
          className="fixed inset-0 z-50 bg-[#0F172A]/40 flex items-center justify-center p-4"
          onClick={() => setInspectTarget(null)}
        >
          <div
            className="bg-white border border-[#E4E7EC] rounded-xl w-full max-w-4xl max-h-[82vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-[#E4E7EC] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#0F172A]">
                  Standalone v{inspectTarget.deployment.version} · {inspectTarget.deployment.targetDomain}
                </p>
                <p className="text-[11px] font-mono-num text-[#64748B]">
                  sha256:{inspectTarget.deployment.checksum}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectTarget(null)}
                className="p-1.5 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="px-4 py-2 bg-[#F7F8FA] border-b border-[#E4E7EC] flex flex-wrap gap-1.5">
              {inspectTarget.deployment.filePaths
                .filter((p) => !p.startsWith('assets/images/'))
                .map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => void handleInspectFile(inspectTarget.deployment, p)}
                    className={`px-2 py-1 text-[11px] font-mono-num rounded border cursor-pointer ${
                      inspectTarget.path === p
                        ? 'bg-[#EAF3F1] border-[#0F5C4D] text-[#0F5C4D] font-semibold'
                        : 'bg-white border-[#E4E7EC] text-[#475569]'
                    }`}
                  >
                    {p}
                  </button>
                ))}
            </div>
            <pre className="p-4 text-[11px] leading-relaxed font-mono-num bg-[#0F172A] text-[#E2E8F0] overflow-auto flex-1">
              {inspectTarget.content}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
