import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Check,
  ChevronDown,
  Globe,
  Lock,
  ShieldCheck,
  Store,
} from 'lucide-react';
import type { CountryCode, OmniGrowData, Sector } from '../types/omnigrow';
import type { SaasAuthSession, SaasStatus, TenantSummary } from '../types/saas';
import type { SectorTemplate } from '../types/sectorTemplates';
import {
  DOMAIN_SETUP_FEE,
  HOSTING_FEES,
  SALON_PRICING,
  SCHOOL_PRICE_BANDS,
  SETUP_PACK_PRICES,
} from '../data/plansConfig';
import { TLD_OPTIONS } from '../data/siteThemes';
import { formatMoney } from '../data/countryConfig';
import {
  AFTER_CLICK_STEPS,
  DOMAIN_HOSTING_OPTIONS,
  EXPENSE_WALLET_FLOW_STEPS,
  LANDING_SHOWCASE_MODES,
  SELLING_NICHES,
  SYSTEM_JOBS_OVERVIEW,
  type LandingShowcaseItem,
} from '../data/sellingPageConfig';
import { OnePageTemplatePreviewModal } from './OnePageTemplatePreviewModal';
import { saasApi } from '../utils/saasApi';
import { DEMO_PRESET_CARDS, type SamplePreset } from '../store/demoPresets';

interface SaasAuthGateProps {
  adminRoute?: boolean;
  onExitAdmin?: () => void;
  onAuthenticated: (
    session: SaasAuthSession,
    initialTenant?: TenantSummary,
    initialWorkspace?: OmniGrowData
  ) => void;
  onStartLocalDemo: (preset: SamplePreset) => void;
  onOpenClassicOnboarding: () => void;
}

type AuthTab = 'signin' | 'signup';
type DisplayCurrency = 'USD' | 'ZAR' | 'UGX';

function PreviewPhoto({
  src,
  alt,
  label,
  className = 'w-full h-full object-cover',
}: {
  src: string;
  alt: string;
  label: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div className="w-full h-full bg-gradient-to-br from-[#EAF3F1] to-[#E4E7EC] flex flex-col items-center justify-center p-4 text-center">
        <Globe className="w-6 h-6 text-[#0F5C4D]/70 mb-1.5" />
        <span className="text-xs font-medium text-[#334155]">{label}</span>
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export function SaasAuthGate({
  adminRoute = false,
  onExitAdmin,
  onAuthenticated,
  onStartLocalDemo,
  onOpenClassicOnboarding,
}: SaasAuthGateProps) {
  const [status, setStatus] = useState<SaasStatus | null>(null);
  const [tab, setTab] = useState<AuthTab>('signup');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Interactive multi-sector preview & global display currency
  const [activeShowcaseId, setActiveShowcaseId] = useState<LandingShowcaseItem['id']>(() => {
    try {
      const searchParam = new URLSearchParams(window.location.search).get('sector');
      const qi = window.location.hash.indexOf('?');
      const hashParam = qi >= 0 ? new URLSearchParams(window.location.hash.slice(qi + 1)).get('sector') : null;
      const requested = (hashParam || searchParam || '').toLowerCase();
      const matched = LANDING_SHOWCASE_MODES.find(
        (m) => m.id === requested || m.templateId.toLowerCase().includes(requested) && requested.length > 2
      );
      if (matched) return matched.id;
    } catch {
      // ignore
    }
    return LANDING_SHOWCASE_MODES[0].id;
  });
  const [displayCurrency, setDisplayCurrency] = useState<DisplayCurrency>('USD');
  const [previewModeId, setPreviewModeId] = useState<LandingShowcaseItem['id'] | null>(null);
  const [templateFilter, setTemplateFilter] = useState<'all' | 'bookings' | 'recurring'>('all');

  // Interactive domain, subdomain & hosting estimator state
  const [domainTab, setDomainTab] = useState<'register' | 'connect' | 'subdomain'>('register');
  const [domainInput, setDomainInput] = useState('');
  const [domainTld, setDomainTld] = useState('.com');
  const [hostingCycle, setHostingCycle] = useState<'annual' | 'monthly'>('annual');
  const [selectedDomainLabel, setSelectedDomainLabel] = useState<string | null>(null);
  const [pricingBundle, setPricingBundle] = useState<'app_only' | 'with_hosting'>('app_only');
  const [showAllTools, setShowAllTools] = useState(false);
  const [showExpenseFlow, setShowExpenseFlow] = useState(false);
  const [showPricingCompare, setShowPricingCompare] = useState(false);
  const [selectedPlanLabel, setSelectedPlanLabel] = useState<string | null>(null);

  // Sign-in form
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Super Admin bootstrap / sign-in form (private #/admin route only)
  const [adminEmail, setAdminEmail] = useState('admedia24@gmail.com');
  const [adminName, setAdminName] = useState('Platform Super Admin');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminConfirmPassword, setAdminConfirmPassword] = useState('');
  const [showOptionalLockForm, setShowOptionalLockForm] = useState(false);

  // Self-serve signup form — initialized to the selected showcase sector
  const initialShowcase =
    LANDING_SHOWCASE_MODES.find((m) => m.id === activeShowcaseId) ?? LANDING_SHOWCASE_MODES[0];
  const [sector, setSector] = useState<Sector>(initialShowcase.baseSector);
  const [regionPreset, setRegionPreset] = useState<'GLOBAL' | 'ZA' | 'UG'>('GLOBAL');
  const [businessName, setBusinessName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [whatsappNumber, setWhatsappNumber] = useState('+');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [seedSample, setSeedSample] = useState(true);
  const [sectorTemplates, setSectorTemplates] = useState<SectorTemplate[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState(initialShowcase.templateId);

  const country: CountryCode = regionPreset === 'UG' ? 'UG' : 'ZA';
  const selfSignupAllowed = status ? status.allowSelfSignup !== false : true;

  useEffect(() => {
    let alive = true;
    const timeoutId = { id: 0 as number };

    Promise.race([
      saasApi.getStatus(),
      new Promise<never>((_, reject) => {
        timeoutId.id = window.setTimeout(() => reject(new Error('timeout')), 4000);
      }),
    ])
      .then((res) => {
        if (!alive) return;
        setStatus(res);
        setAdminEmail(res.defaultSuperAdminEmail || 'admedia24@gmail.com');
      })
      .catch(() => {
        // Keep public sign-in and signup forms open even if status check fails or times out.
      })
      .finally(() => {
        window.clearTimeout(timeoutId.id);
      });

    saasApi
      .listPublicSectorTemplates()
      .then((res) => {
        if (!alive) return;
        setSectorTemplates(res.templates.filter((t) => t.enabled));
      })
      .catch(() => {
        // Optional enhancement; falls back to core workspace selector
      });
    return () => {
      alive = false;
      window.clearTimeout(timeoutId.id);
    };
  }, []);

  const scrollTo = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const openAccessTab = (
    nextTab: AuthTab,
    presetSector?: Sector,
    presetTemplateId?: string
  ) => {
    setTab(nextTab);
    setError(null);
    if (presetSector) setSector(presetSector);
    if (presetTemplateId !== undefined) {
      setSelectedTemplateId(presetTemplateId);
      const matched = sectorTemplates.find((t) => t.id === presetTemplateId);
      if (matched) setSector(matched.baseSector);
    }
    scrollTo('access-panel');
  };

  const activeShowcase =
    LANDING_SHOWCASE_MODES.find((m) => m.id === activeShowcaseId) ?? LANDING_SHOWCASE_MODES[0];

  const handleSelectShowcase = (nextId: LandingShowcaseItem['id']) => {
    setActiveShowcaseId(nextId);
    const next = LANDING_SHOWCASE_MODES.find((m) => m.id === nextId);
    if (next) {
      setSector(next.baseSector);
      setSelectedTemplateId(next.templateId);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const session = await saasApi.login({
        email: loginEmail.trim(),
        password: loginPassword,
        mode: 'any',
      });
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEnterPreviewSuperAdmin = async () => {
    setError(null);
    setSubmitting(true);
    try {
      const session = await saasApi.enterPreviewSuperAdmin({
        email: adminEmail.trim() || undefined,
        name: adminName.trim() || undefined,
      });
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open Super Admin console.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSuperAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (status?.setupRequired) {
      if (adminPassword.length < 8) {
        setError('Password must be at least 8 characters.');
        return;
      }
      if (adminPassword !== adminConfirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      setSubmitting(true);
      try {
        const session = await saasApi.bootstrapSuperAdmin({
          email: adminEmail.trim(),
          name: adminName.trim(),
          password: adminPassword,
        });
        onAuthenticated(session);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not set up Super Admin account.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    setSubmitting(true);
    try {
      const session = await saasApi.login({
        email: adminEmail.trim(),
        password: adminPassword,
        mode: 'super_admin',
      });
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid Super Admin credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (ownerPassword.length < 8) {
      setError('Please choose a password of at least 8 characters.');
      return;
    }
    setSubmitting(true);
    try {
      const matchedTpl = sectorTemplates.find((t) => t.id === selectedTemplateId);
      const res = await saasApi.signup({
        businessName: businessName.trim(),
        sector: matchedTpl ? matchedTpl.baseSector : sector,
        sectorTemplateId: matchedTpl ? matchedTpl.id : undefined,
        country,
        ownerName: ownerName.trim(),
        ownerEmail: ownerEmail.trim(),
        ownerPassword,
        whatsappNumber: whatsappNumber.trim(),
        plan: 'pilot',
        status: 'trial',
        seedSample:
          matchedTpl && matchedTpl.id !== 'tpl_school_default' && matchedTpl.id !== 'tpl_salon_default'
            ? false
            : seedSample,
      });
      onAuthenticated(res.session, res.tenant, res.workspace);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create workspace.');
    } finally {
      setSubmitting(false);
    }
  };

  // Price formatting across global USD reference plus live ZAR/UGX rates from plansConfig
  const pricingCountry: CountryCode = displayCurrency === 'UGX' ? 'UG' : 'ZA';
  const monthlyHostingAmount =
    displayCurrency === 'USD' ? 9 : HOSTING_FEES.monthly[pricingCountry];
  const appStarterAmount = 0;
  const appTeamAmount =
    displayCurrency === 'USD' ? 12 : SALON_PRICING.baseMonthly[pricingCountry];
  const appOrgAmount =
    displayCurrency === 'USD' ? 29 : SCHOOL_PRICE_BANDS[1].monthly[pricingCountry];
  const addHosting = pricingBundle === 'with_hosting';
  const fmtRate = (amount: number) =>
    displayCurrency === 'USD' ? `$${amount}` : formatMoney(amount, pricingCountry);
  const pricingText = {
    starter: fmtRate(appStarterAmount + (addHosting ? monthlyHostingAmount : 0)),
    team: fmtRate(appTeamAmount + (addHosting ? monthlyHostingAmount : 0)),
    org: fmtRate(appOrgAmount + (addHosting ? monthlyHostingAmount : 0)),
    appStarter: fmtRate(appStarterAmount),
    appTeam: fmtRate(appTeamAmount),
    appOrg: fmtRate(appOrgAmount),
    hostingMonthly: fmtRate(monthlyHostingAmount),
    hostingAnnual: fmtRate(
      displayCurrency === 'USD' ? 89 : HOSTING_FEES.annual[pricingCountry]
    ),
    setup:
      displayCurrency === 'USD'
        ? '$69'
        : formatMoney(SETUP_PACK_PRICES.salon[pricingCountry], pricingCountry),
  };

  // Domain & hosting estimate helper (uses live TLD_OPTIONS / plansConfig rates)
  const rawDomainSlug = domainInput
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/^www\./, '');
  const cleanSubSlug =
    (rawDomainSlug.includes('.') ? rawDomainSlug.split('.')[0] : rawDomainSlug)
      .replace(/[^a-z0-9-]/g, '')
      .replace(/^-+|-+$/g, '') || 'yourbrand';
  const cleanConnectHost = rawDomainSlug.replace(/[^a-z0-9.-]/g, '').replace(/^\.+|\.+$/g, '') || 'events.yourbrand.com';
  const activeTldOption = TLD_OPTIONS.find((t) => t.tld === domainTld) ?? TLD_OPTIONS[TLD_OPTIONS.length - 1];
  const usdTldRates: Record<string, number> = {
    '.co.za': 6,
    '.org.za': 6,
    '.ac.ug': 22,
    '.co.ug': 22,
    '.com': 14,
  };
  const domainPriceAmount =
    displayCurrency === 'USD'
      ? usdTldRates[activeTldOption.tld] ?? 14
      : activeTldOption.price[pricingCountry];
  const setupFeeAmount = displayCurrency === 'USD' ? 19 : DOMAIN_SETUP_FEE[pricingCountry];
  const hostingAmount =
    displayCurrency === 'USD'
      ? hostingCycle === 'annual'
        ? 89
        : 9
      : hostingCycle === 'annual'
      ? HOSTING_FEES.annual[pricingCountry]
      : HOSTING_FEES.monthly[pricingCountry];
  const domainTotalAmount = domainPriceAmount + setupFeeAmount + hostingAmount;
  const formatDisplayPrice = (val: number) =>
    displayCurrency === 'USD' ? `$${val}` : formatMoney(val, pricingCountry);
  const resolvedDomainPreview =
    domainTab === 'subdomain'
      ? `${cleanSubSlug}.omnigrow365.com`
      : domainTab === 'connect'
      ? cleanConnectHost
      : `${cleanSubSlug}${activeTldOption.tld}`;

  const visibleNiches =
    templateFilter === 'all'
      ? SELLING_NICHES
      : SELLING_NICHES.filter((n) => n.group === templateFilter);

  const handleDomainAction = (e: React.FormEvent) => {
    e.preventDefault();
    const label =
      domainTab === 'subdomain'
        ? `Free subdomain: ${resolvedDomainPreview}`
        : domainTab === 'connect'
        ? `Connect domain: ${resolvedDomainPreview}`
        : `Register domain + ${hostingCycle} hosting: ${resolvedDomainPreview}`;
    setSelectedDomainLabel(label);
    if (!businessName.trim() && cleanSubSlug !== 'yourbrand') {
      const guessed = cleanSubSlug
        .split('-')
        .filter(Boolean)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
      if (guessed) setBusinessName(guessed);
    }
    openAccessTab('signup', activeShowcase.baseSector, activeShowcase.templateId);
  };

  // Private Super Admin sign-in route (#/admin)
  if (adminRoute) {
    return (
      <div className="min-h-screen bg-[#F7F8FA] text-[#0F172A] flex flex-col">
        <header className="bg-white border-b border-[#E4E7EC]">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
            <span className="font-display text-lg font-bold tracking-tight text-[#0F172A]">
              OmniGrow Admin
            </span>
            <button
              type="button"
              onClick={() => {
                if (onExitAdmin) onExitAdmin();
                else window.location.hash = '';
              }}
              className="text-sm font-medium text-[#475569] hover:text-[#0F172A] cursor-pointer whitespace-nowrap"
            >
              Back to OmniGrow
            </button>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
          <div className="w-full max-w-md bg-white border border-[#E4E7EC] rounded-2xl p-6 sm:p-8 space-y-5">
            {error && (
              <div className="p-3 bg-[#FEF2F2] border border-[#FECACA] rounded-lg text-xs text-[#991B1B]">
                {error}
              </div>
            )}

            {status?.previewOpenAccess && !showOptionalLockForm ? (
              <div className="space-y-5">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#0F5C4D]" />
                    <h1 className="font-display text-xl font-semibold text-[#0F172A]">
                      Super Admin Console
                    </h1>
                  </div>
                  <p className="text-xs text-[#64748B] leading-relaxed">
                    Password protection is paused for preview. Open the console directly to manage workspaces, templates, and billing.
                  </p>
                </div>

                <div className="p-4 bg-[#F7F8FA] border border-[#E4E7EC] rounded-xl space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[#64748B]">Access mode</span>
                    <span className="font-medium text-[#0F5C4D]">Open preview</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#64748B]">Workspaces</span>
                    <span className="font-mono tabular-nums font-medium text-[#0F172A]">
                      {status.tenantCount}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleEnterPreviewSuperAdmin}
                  className="w-full min-h-[44px] flex items-center justify-center gap-2 py-2.5 px-4 bg-[#0F5C4D] hover:bg-[#0B473C] disabled:opacity-60 text-white text-sm font-semibold rounded-lg cursor-pointer transition-colors"
                >
                  {submitting ? 'Opening console…' : 'Open Super Admin Console'}
                  <ArrowRight className="w-4 h-4" />
                </button>

                <div className="pt-2 border-t border-[#F1F5F9] flex items-center justify-between gap-2 text-[11px] text-[#64748B]">
                  <span>Lock this later in Platform Settings or Secrets.</span>
                  <button
                    type="button"
                    onClick={() => {
                      setShowOptionalLockForm(true);
                      setError(null);
                    }}
                    className="text-[#0F5C4D] font-medium hover:underline cursor-pointer shrink-0"
                  >
                    Set password now
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSuperAdminSubmit} className="space-y-4">
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Lock className="w-4 h-4 text-[#0F5C4D]" />
                      <h1 className="font-display text-xl font-semibold text-[#0F172A]">
                        {status?.setupRequired
                          ? 'Set Super Admin password'
                          : 'Super Admin sign in'}
                      </h1>
                    </div>
                    {status?.previewOpenAccess && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowOptionalLockForm(false);
                          setError(null);
                        }}
                        className="text-xs text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                      >
                        Back
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-[#64748B] leading-relaxed">
                    {status?.setupRequired
                      ? 'Create a password to lock operator access on this server.'
                      : status?.envPasscodeConfigured
                      ? 'Sign in with your configured operator email and passcode secret.'
                      : `Sign in with ${status?.defaultSuperAdminEmail || 'your operator email'} and password.`}
                  </p>
                  {status?.envPasscodeConfigured && !status?.setupRequired && (
                    <div className="mt-2 p-3 bg-[#FFFBEB] border border-[#FDE68A] rounded-lg text-[11px] text-[#92400E] leading-relaxed">
                      {status.defaultSuperAdminEmail.includes('@') ? (
                        <>
                          Use <strong className="font-mono">{status.defaultSuperAdminEmail}</strong> and your{' '}
                          <code className="font-mono">SUPER_ADMIN_PASSCODE</code> secret.
                        </>
                      ) : (
                        <>
                          Check <code className="font-mono">SUPER_ADMIN_EMAIL</code> and{' '}
                          <code className="font-mono">SUPER_ADMIN_PASSCODE</code> in Settings → Secrets.
                        </>
                      )}
                    </div>
                  )}
                </div>

                {status?.setupRequired && (
                  <div>
                    <label className="block text-xs font-medium text-[#334155] mb-1">
                      Full name
                    </label>
                    <input
                      type="text"
                      required
                      value={adminName}
                      onChange={(e) => setAdminName(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-[#334155] mb-1">
                    {status?.setupRequired ? 'Admin email' : 'Email or login ID'}
                  </label>
                  <input
                    type={status?.setupRequired ? 'email' : 'text'}
                    required
                    autoComplete="username"
                    value={adminEmail}
                    onChange={(e) => setAdminEmail(e.target.value)}
                    placeholder={status?.defaultSuperAdminEmail || 'admedia24@gmail.com'}
                    className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#334155] mb-1">
                    {status?.setupRequired ? 'Choose password (min 8 chars)' : 'Password'}
                  </label>
                  <input
                    type="password"
                    required
                    autoComplete={status?.setupRequired ? 'new-password' : 'current-password'}
                    minLength={status?.setupRequired ? 8 : 1}
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                  />
                </div>

                {status?.setupRequired && (
                  <div>
                    <label className="block text-xs font-medium text-[#334155] mb-1">
                      Confirm password
                    </label>
                    <input
                      type="password"
                      required
                      autoComplete="new-password"
                      minLength={8}
                      value={adminConfirmPassword}
                      onChange={(e) => setAdminConfirmPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[44px] flex items-center justify-center gap-2 py-2.5 px-4 bg-[#0F5C4D] hover:bg-[#0B473C] disabled:opacity-60 text-white text-sm font-semibold rounded-lg cursor-pointer transition-colors"
                >
                  {submitting
                    ? 'Please wait…'
                    : status?.setupRequired
                    ? 'Save password & open console'
                    : 'Sign in'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            )}
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#0F172A] flex flex-col">
      {status?.maintenanceBanner && (
        <div className="bg-[#FFFBEB] border-b border-[#FDE68A] px-4 py-2 text-center text-xs font-medium text-[#92400E]">
          {status.maintenanceBanner}
        </div>
      )}

      {/* Top Bar Contract: 1-line wordmark — 5 concise nav links — 1 primary CTA */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-[#E4E7EC]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="font-display text-lg font-bold tracking-tight text-[#0F172A] whitespace-nowrap shrink-0"
          >
            OmniGrow
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#475569]">
            <button
              type="button"
              onClick={() => scrollTo('sectors')}
              className="hover:text-[#0F172A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Templates
            </button>
            <button
              type="button"
              onClick={() => scrollTo('integrations')}
              className="hover:text-[#0F172A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Integrations
            </button>
            <button
              type="button"
              onClick={() => scrollTo('domains')}
              className="hover:text-[#0F172A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Domains
            </button>
            <button
              type="button"
              onClick={() => scrollTo('pricing')}
              className="hover:text-[#0F172A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Pricing
            </button>
            <button
              type="button"
              onClick={() => openAccessTab('signin')}
              className="hover:text-[#0F172A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign in
            </button>
          </nav>

          <button
            type="button"
            onClick={() => openAccessTab('signup')}
            className="min-h-[40px] px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B4A3E] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Start 90-day pilot
          </button>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero — Multi-Sector Operations Platform with Live Template Switcher */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16 lg:py-20">
          <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
              <div className="space-y-4">
                <p className="text-sm font-medium text-[#0F5C4D]">
                  {activeShowcase.heroEyebrow}
                </p>
                <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-[#0F172A] leading-[1.06] text-balance">
                  {activeShowcase.heroTitle}
                </h1>
                <p className="text-sm sm:text-base text-[#475569] leading-relaxed max-w-xl">
                  {activeShowcase.heroSubtitle}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-1">
                <button
                  type="button"
                  onClick={() => openAccessTab('signup', activeShowcase.baseSector, activeShowcase.templateId)}
                  className="min-h-[48px] px-6 py-3 text-sm sm:text-base font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B4A3E] rounded-lg inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {activeShowcase.ctaLabel}
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollTo('sectors')}
                  className="text-sm font-medium text-[#0F172A] hover:text-[#0F5C4D] underline underline-offset-4 cursor-pointer whitespace-nowrap"
                >
                  Switch sector template
                </button>
              </div>

              <div className="pt-3 border-t border-[#E4E7EC] flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#64748B]">
                {activeShowcase.highlights.map((item, idx) => (
                  <span key={item} className="inline-flex items-center gap-4">
                    {idx > 0 && <span aria-hidden="true">·</span>}
                    <span>{item}</span>
                  </span>
                ))}
              </div>
            </div>

            {/* Interactive Multi-Sector Preview Card */}
            <div className="lg:col-span-6 flex flex-col">
              <div className="bg-white border border-[#E4E7EC] rounded-2xl overflow-hidden flex-1 flex flex-col">
                <div className="px-3 py-2.5 border-b border-[#E4E7EC] flex flex-wrap items-center justify-between gap-2 bg-[#FBFDFE]">
                  <div
                    className="flex flex-wrap items-center gap-1 p-1 bg-[#EDF0F4] rounded-lg"
                    role="tablist"
                    aria-label="Preview sector template"
                  >
                    {LANDING_SHOWCASE_MODES.map((mode) => (
                      <button
                        key={mode.id}
                        type="button"
                        role="tab"
                        aria-selected={activeShowcaseId === mode.id}
                        onClick={() => handleSelectShowcase(mode.id)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          activeShowcaseId === mode.id
                            ? 'bg-white text-[#0F172A] shadow-xs'
                            : 'text-[#475569] hover:text-[#0F172A]'
                        }`}
                      >
                        {mode.tabLabel}
                      </button>
                    ))}
                  </div>
                  <span className="hidden xl:inline font-mono text-[11px] text-[#64748B] truncate">
                    {activeShowcase.url}
                  </span>
                </div>

                <div className="aspect-[16/9] bg-[#F2F4F7] overflow-hidden">
                  <PreviewPhoto
                    src={activeShowcase.image}
                    alt={activeShowcase.imageAlt}
                    label={activeShowcase.imageFallbackLabel}
                  />
                </div>

                <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between gap-4">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-xs text-[#64748B]">{activeShowcase.categoryMeta}</p>
                      <h2 className="font-display text-xl font-semibold text-[#0F172A] mt-0.5 leading-snug">
                        {activeShowcase.headline}
                      </h2>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-[11px] text-[#64748B]">{activeShowcase.startingLabel}</p>
                      <p className="font-mono tabular-nums text-lg font-semibold text-[#0F5C4D]">
                        {activeShowcase.startingPrices[displayCurrency]}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3 border-t border-[#F1F5F9] pt-4">
                    {activeShowcase.offerings.map((item) => (
                      <div key={item.name} className="space-y-0.5 min-w-0">
                        <p className="text-xs font-semibold text-[#0F172A] truncate">{item.name}</p>
                        <p className="text-[11px] text-[#64748B] truncate">{item.detail}</p>
                        <p className="text-xs font-mono tabular-nums font-medium text-[#0F5C4D]">
                          {item.price[displayCurrency]}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="pt-3 border-t border-[#E4E7EC] flex flex-wrap items-center justify-between gap-3">
                    <p className="text-[11px] text-[#64748B] leading-relaxed max-w-xs">
                      {activeShowcase.workflowSummary}
                    </p>
                    <div className="flex items-center gap-3 shrink-0">
                      <button
                        type="button"
                        onClick={() => setPreviewModeId(activeShowcase.id)}
                        className="text-xs font-medium text-[#0F172A] hover:text-[#0F5C4D] underline underline-offset-4 whitespace-nowrap cursor-pointer"
                      >
                        Preview page
                      </button>
                      <button
                        type="button"
                        onClick={() => openAccessTab('signup', activeShowcase.baseSector, activeShowcase.templateId)}
                        className="text-xs font-semibold text-[#0F5C4D] hover:underline whitespace-nowrap cursor-pointer inline-flex items-center gap-1"
                      >
                        Use template
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* How it works: Merged, simple 4-step workflow */}
        <section id="how-it-works" className="scroll-mt-20 bg-white border-y border-[#E4E7EC]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-14 sm:py-18 space-y-10">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="max-w-2xl space-y-2">
                <p className="text-sm font-medium text-[#0F5C4D]">As simple as Canva on Shopify</p>
                <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[#0F172A] text-balance">
                  Plug it in once. Everything after the click runs together.
                </h2>
              </div>
              <p className="text-sm text-[#475569] max-w-sm leading-relaxed">
                No rebuilding your website or learning complex software—design, embed, and track every booking, invoice, and portal in one place.
              </p>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-8">
              {AFTER_CLICK_STEPS.map((step) => (
                <div key={step.index} className="pt-5 border-t border-[#E4E7EC] space-y-2">
                  <p className="font-mono tabular-nums text-xs font-medium text-[#0F5C4D]">
                    {step.index}
                  </p>
                  <h3 className="font-display text-lg font-semibold text-[#0F172A]">
                    {step.title}
                  </h3>
                  <p className="text-sm text-[#475569] leading-relaxed">
                    {step.detail}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Ready-Made Sector Templates */}
        <section id="sectors" className="scroll-mt-20 max-w-6xl mx-auto px-4 sm:px-6 py-14 sm:py-18 space-y-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-5">
            <div className="max-w-2xl space-y-2">
              <p className="text-sm font-medium text-[#0F5C4D]">Ready-made templates &amp; workflows</p>
              <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[#0F172A] text-balance">
                Pick a template. Your forms, modules, and roles load automatically.
              </h2>
            </div>

            <div
              className="inline-flex p-1 bg-[#EDF0F4] rounded-lg self-start md:self-auto"
              role="tablist"
              aria-label="Filter sector templates"
            >
              {(
                [
                  ['all', 'All templates'],
                  ['bookings', 'Bookings & events'],
                  ['recurring', 'Recurring & rosters'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={templateFilter === key}
                  onClick={() => setTemplateFilter(key)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap transition-colors ${
                    templateFilter === key
                      ? 'bg-white text-[#0F172A] shadow-xs'
                      : 'text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 border-t border-l border-[#E4E7EC] bg-white">
            {visibleNiches.map((niche) => (
              <div
                key={niche.id}
                className="p-6 border-r border-b border-[#E4E7EC] flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <p className={`text-xs font-medium ${niche.featured ? 'text-[#0F5C4D]' : 'text-[#64748B]'}`}>
                    {niche.status}
                  </p>
                  <h3 className="font-display text-xl font-semibold text-[#0F172A]">
                    {niche.name}
                  </h3>
                  <p className="text-sm text-[#475569] leading-relaxed">
                    {niche.summary}
                  </p>
                </div>
                <div className="pt-3 border-t border-[#F1F5F9] text-xs flex items-center justify-between gap-3">
                  <span className="text-[#64748B] truncate">{niche.exampleOffer}</span>
                  <div className="flex items-center gap-3 shrink-0">
                    {(() => {
                      const match = LANDING_SHOWCASE_MODES.find((m) => m.templateId === niche.templateId);
                      return match ? (
                        <button
                          type="button"
                          onClick={() => setPreviewModeId(match.id)}
                          className="font-medium text-[#475569] hover:text-[#0F172A] cursor-pointer whitespace-nowrap"
                        >
                          Preview
                        </button>
                      ) : null;
                    })()}
                    <button
                      type="button"
                      onClick={() => openAccessTab('signup', niche.baseSector, niche.templateId)}
                      className="font-semibold text-[#0F5C4D] hover:underline whitespace-nowrap cursor-pointer"
                    >
                      Use template
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Integrations & events — Compact summary + expandable details */}
        <section id="integrations" className="scroll-mt-20 bg-white border-y border-[#E4E7EC]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-14 sm:py-16 space-y-6">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
              <div className="max-w-2xl space-y-2">
                <p className="text-sm font-medium text-[#0F5C4D]">Integrations &amp; events</p>
                <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[#0F172A] text-balance">
                  One job per system, so WordPress and WooCommerce never compete with OmniGrow’s books.
                </h2>
              </div>
              <p className="text-sm text-[#475569] max-w-sm leading-relaxed">
                Keep Canva, WordPress, Shopify, or Moodle. OmniGrow handles CRM, bookings, billing, and signed events.
              </p>
            </div>

            {/* Scannable 1-line summary */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 py-4 border-y border-[#E4E7EC] text-sm font-medium text-[#0F172A]">
              <span>Canva <span className="font-normal text-[#64748B]">flyers</span></span>
              <span aria-hidden="true" className="text-[#CBD5E1]">·</span>
              <span>WordPress <span className="font-normal text-[#64748B]">pages</span></span>
              <span aria-hidden="true" className="text-[#CBD5E1]">·</span>
              <span>WooCommerce / Shopify / Wix <span className="font-normal text-[#64748B]">checkout</span></span>
              <span aria-hidden="true" className="text-[#CBD5E1]">·</span>
              <span>OmniGrow <span className="font-normal text-[#64748B]">books &amp; ops</span></span>
              <span aria-hidden="true" className="text-[#CBD5E1]">·</span>
              <span>Moodle <span className="font-normal text-[#64748B]">courses</span></span>
              <span aria-hidden="true" className="text-[#CBD5E1]">·</span>
              <span>n8n / Zapier <span className="font-normal text-[#64748B]">events</span></span>
            </div>

            {/* Expandable toggles: zero wall-of-text */}
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-6">
                <button
                  type="button"
                  onClick={() => setShowAllTools((v) => !v)}
                  aria-expanded={showAllTools}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0F5C4D] hover:underline cursor-pointer"
                >
                  {showAllTools ? 'Hide tool breakdown' : 'See what each tool does'}
                  <ChevronDown className={`w-4 h-4 transition-transform ${showAllTools ? 'rotate-180' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => setShowExpenseFlow((v) => !v)}
                  aria-expanded={showExpenseFlow}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0F172A] hover:text-[#0F5C4D] hover:underline cursor-pointer"
                >
                  {showExpenseFlow
                    ? 'Hide expense card & slip scan example'
                    : 'Expenses (Bills & AP) + Verto staff card example'}
                  <ChevronDown className={`w-4 h-4 transition-transform ${showExpenseFlow ? 'rotate-180' : ''}`} />
                </button>
              </div>

              {showAllTools && (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 border-t border-[#E4E7EC]">
                  {SYSTEM_JOBS_OVERVIEW.map((item) => (
                    <div
                      key={item.id}
                      className="py-5 sm:pr-8 border-b border-[#E4E7EC] flex flex-col gap-1"
                    >
                      <div className="flex items-baseline justify-between gap-3">
                        <h3 className="font-display text-base font-semibold text-[#0F172A]">
                          {item.system}
                        </h3>
                        <span className="text-xs font-medium text-[#0F5C4D] shrink-0">
                          {item.role}
                        </span>
                      </div>
                      <p className="text-sm text-[#475569] leading-relaxed">
                        {item.description}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {showExpenseFlow && (
                <div className="pt-5 border-t border-[#E4E7EC] space-y-4">
                  <p className="text-sm text-[#475569]">
                    Give a driver or buyer a capped Verto virtual card, scan fuel or till slips, and keep every receipt linked inside <strong className="font-semibold text-[#0F172A]">Expenses (Bills &amp; AP)</strong>.
                  </p>
                  <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
                    {EXPENSE_WALLET_FLOW_STEPS.map((step) => (
                      <div key={step.index} className="pt-3 border-t border-[#E4E7EC] space-y-1">
                        <p className="font-mono tabular-nums text-xs font-medium text-[#0F5C4D]">
                          {step.index}
                        </p>
                        <h4 className="font-display text-sm font-semibold text-[#0F172A]">
                          {step.title}
                        </h4>
                        <p className="text-xs text-[#475569] leading-relaxed">
                          {step.detail}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Domains, Subdomains & Hosting — Clear options + Registration / Connect Form */}
        <section id="domains" className="scroll-mt-20 max-w-6xl mx-auto px-4 sm:px-6 py-14 sm:py-18 space-y-10">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="max-w-2xl space-y-2">
              <p className="text-sm font-medium text-[#0F5C4D]">Domains, subdomains &amp; hosting</p>
              <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[#0F172A] text-balance">
                Launch free today, connect your domain, or register one with managed hosting.
              </h2>
            </div>

            <div className="inline-flex p-1 bg-[#EDF0F4] rounded-lg self-start sm:self-auto" role="tablist" aria-label="Domain pricing currency">
              {(['USD', 'ZAR', 'UGX'] as DisplayCurrency[]).map((curr) => (
                <button
                  key={curr}
                  type="button"
                  role="tab"
                  aria-selected={displayCurrency === curr}
                  onClick={() => setDisplayCurrency(curr)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                    displayCurrency === curr ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  {curr}
                </button>
              ))}
            </div>
          </div>

          <div className="grid md:grid-cols-3 gap-8">
            {DOMAIN_HOSTING_OPTIONS.map((opt) => (
              <div key={opt.id} className="pt-4 border-t border-[#E4E7EC] space-y-1.5">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="font-display text-lg font-semibold text-[#0F172A]">
                    {opt.title}
                  </h3>
                  <span className="text-xs font-medium text-[#0F5C4D] shrink-0">
                    {opt.priceLabel}
                  </span>
                </div>
                <p className="text-sm text-[#475569] leading-relaxed">
                  {opt.summary}
                </p>
              </div>
            ))}
          </div>

          {/* Interactive Domain Registration / Connection / Subdomain Form */}
          <div className="bg-white border border-[#E4E7EC] rounded-2xl overflow-hidden">
            <div className="flex flex-wrap border-b border-[#E4E7EC]" role="tablist" aria-label="Choose domain setup">
              {(
                [
                  ['register', 'Register new domain & hosting'],
                  ['connect', 'Connect existing domain / subdomain'],
                  ['subdomain', 'Claim free subdomain'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={domainTab === key}
                  onClick={() => setDomainTab(key)}
                  className={`flex-1 min-w-[180px] py-3 px-4 text-xs font-semibold border-b-2 -mb-px cursor-pointer transition-colors whitespace-nowrap ${
                    domainTab === key
                      ? 'border-[#0F5C4D] text-[#0F5C4D] bg-[#F7FBF9]'
                      : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <form onSubmit={handleDomainAction} className="p-6 sm:p-8 grid lg:grid-cols-12 gap-6 items-end">
              <div className="lg:col-span-7 space-y-3">
                <label htmlFor="landing-domain-input" className="block text-xs font-medium text-[#334155]">
                  {domainTab === 'subdomain'
                    ? 'Pick your free OmniGrow address'
                    : domainTab === 'connect'
                    ? 'Enter your existing domain or subdomain'
                    : 'Search a domain name to register'}
                </label>

                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    id="landing-domain-input"
                    type="text"
                    value={domainInput}
                    onChange={(e) => setDomainInput(e.target.value)}
                    placeholder={
                      domainTab === 'subdomain'
                        ? 'yourbrand'
                        : domainTab === 'connect'
                        ? 'events.yourbrand.org'
                        : 'yourbrand'
                    }
                    className="flex-1 min-h-[44px] px-3.5 py-2 text-sm border border-[#E4E7EC] rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                  />

                  {domainTab === 'register' && (
                    <select
                      aria-label="Domain extension"
                      value={domainTld}
                      onChange={(e) => setDomainTld(e.target.value)}
                      className="min-h-[44px] px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg bg-white focus:outline-none focus:border-[#0F5C4D] sm:w-44"
                    >
                      {TLD_OPTIONS.map((opt) => (
                        <option key={opt.tld} value={opt.tld}>
                          {opt.tld} · {opt.label}
                        </option>
                      ))}
                    </select>
                  )}

                  {domainTab === 'register' && (
                    <div className="inline-flex p-1 bg-[#EDF0F4] rounded-lg self-start sm:self-auto min-h-[44px] items-center">
                      {(['annual', 'monthly'] as const).map((cycle) => (
                        <button
                          key={cycle}
                          type="button"
                          onClick={() => setHostingCycle(cycle)}
                          className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer capitalize ${
                            hostingCycle === cycle ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#475569]'
                          }`}
                        >
                          {cycle}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <p className="text-xs text-[#64748B]">
                  Live address preview:{' '}
                  <span className="font-mono font-medium text-[#0F172A]">
                    https://{resolvedDomainPreview}
                  </span>
                  {domainTab === 'register'
                    ? ' · Estimated rate shown. Live registrar availability checks and checkout complete inside Website, Domain & Hosting after signup.'
                    : domainTab === 'connect'
                    ? ' · Generates Shopify-style CNAME / A DNS instructions inside your workspace while leaving your current email and host untouched.'
                    : ' · Included free with SSL—upgrade to a custom domain whenever you are ready.'}
                </p>
              </div>

              <div className="lg:col-span-5 flex flex-col sm:flex-row lg:flex-col xl:flex-row items-start sm:items-center lg:items-stretch xl:items-center justify-between gap-4 pt-4 lg:pt-0 lg:pl-6 border-t lg:border-t-0 lg:border-l border-[#E4E7EC]">
                <div className="space-y-0.5">
                  <p className="text-xs text-[#64748B]">
                    {domainTab === 'register'
                      ? `Est. domain + setup + ${hostingCycle} hosting`
                      : domainTab === 'connect'
                      ? 'DNS connection & SSL'
                      : 'Subdomain & managed SSL'}
                  </p>
                  <p className="font-mono tabular-nums text-2xl font-semibold text-[#0F172A]">
                    {domainTab === 'register' ? formatDisplayPrice(domainTotalAmount) : formatDisplayPrice(0)}
                  </p>
                  {domainTab === 'register' && (
                    <p className="text-[11px] text-[#64748B] font-mono tabular-nums">
                      {formatDisplayPrice(domainPriceAmount)} domain · {formatDisplayPrice(setupFeeAmount)} setup · {formatDisplayPrice(hostingAmount)} hosting
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  className="min-h-[44px] px-5 py-2.5 text-sm font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B4A3E] rounded-lg inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
                >
                  {domainTab === 'register'
                    ? 'Continue with domain'
                    : domainTab === 'connect'
                    ? 'Connect after signup'
                    : 'Claim free link'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </form>
          </div>
        </section>

        {/* Clear Packaging & Pricing: App Subscription vs Enhance Hosting */}
        <section id="pricing" className="scroll-mt-20 max-w-6xl mx-auto px-4 sm:px-6 py-14 sm:py-18 space-y-8">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
            <div className="space-y-2 max-w-xl">
              <p className="text-sm font-medium text-[#0F5C4D]">Clear, separate pricing</p>
              <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[#0F172A] text-balance">
                Pay for the app only—or bundle Enhance hosting.
              </h2>
              <p className="text-sm text-[#475569]">
                Already have WordPress, Shopify, or Wix? Choose <strong className="font-medium text-[#0F172A]">App only</strong>. Want us to host your site too? Toggle <strong className="font-medium text-[#0F172A]">+ Enhance hosting</strong>.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 self-start lg:self-auto">
              <div
                className="inline-flex p-1 bg-[#EDF0F4] rounded-lg"
                role="tablist"
                aria-label="Hosting option"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={pricingBundle === 'app_only'}
                  onClick={() => setPricingBundle('app_only')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                    pricingBundle === 'app_only'
                      ? 'bg-white text-[#0F172A] shadow-xs'
                      : 'text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  App only
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={pricingBundle === 'with_hosting'}
                  onClick={() => setPricingBundle('with_hosting')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                    pricingBundle === 'with_hosting'
                      ? 'bg-white text-[#0F172A] shadow-xs'
                      : 'text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  App + Enhance hosting
                </button>
              </div>

              <div className="inline-flex p-1 bg-[#EDF0F4] rounded-lg" role="tablist" aria-label="Display currency">
                {(['USD', 'ZAR', 'UGX'] as DisplayCurrency[]).map((curr) => (
                  <button
                    key={curr}
                    type="button"
                    role="tab"
                    aria-selected={displayCurrency === curr}
                    onClick={() => setDisplayCurrency(curr)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                      displayCurrency === curr ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#475569] hover:text-[#0F172A]'
                    }`}
                  >
                    {curr}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {/* Tier 1: Starter */}
            <div className="bg-white border border-[#E4E7EC] rounded-2xl p-6 flex flex-col justify-between gap-6">
              <div className="space-y-4">
                <div>
                  <h3 className="font-display text-xl font-semibold text-[#0F172A]">Starter</h3>
                  <p className="text-xs text-[#64748B] mt-0.5">Solo or pilot · free subdomain</p>
                </div>
                <div>
                  <p className="font-mono tabular-nums text-3xl font-semibold text-[#0F172A]">
                    {pricingText.starter}
                    <span className="text-sm font-sans font-normal text-[#64748B]"> / mo</span>
                  </p>
                  <p className="text-xs text-[#64748B] mt-1">
                    {addHosting
                      ? `${pricingText.appStarter} app + ${pricingText.hostingMonthly} Enhance hosting`
                      : 'Free slug.omnigrow365.com included'}
                  </p>
                </div>
                <ul className="space-y-2 text-sm text-[#475569]">
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-[#0F5C4D] shrink-0 mt-0.5" />
                    <span>Up to 30 customer or learner records</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-[#0F5C4D] shrink-0 mt-0.5" />
                    <span>Booking link, CRM &amp; 0% fee logging</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-[#0F5C4D] shrink-0 mt-0.5" />
                    <span>Basic expenses &amp; slip capture</span>
                  </li>
                </ul>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedPlanLabel(
                    addHosting
                      ? `Starter + Enhance hosting (${pricingText.starter}/mo)`
                      : `Starter — App only (${pricingText.starter}/mo)`
                  );
                  openAccessTab('signup');
                }}
                className="w-full min-h-[42px] px-4 py-2 text-sm font-semibold text-[#0F172A] bg-white border border-[#E4E7EC] hover:border-[#0F5C4D] rounded-lg cursor-pointer"
              >
                Start free
              </button>
            </div>

            {/* Tier 2: Growth & Operations */}
            <div className="bg-white border border-[#0F5C4D] rounded-2xl p-6 flex flex-col justify-between gap-6">
              <div className="space-y-4">
                <div>
                  <h3 className="font-display text-xl font-semibold text-[#0F172A]">Growth &amp; operations</h3>
                  <p className="text-xs text-[#0F5C4D] font-medium mt-0.5">Salons, rentals, stays &amp; events</p>
                </div>
                <div>
                  <p className="font-mono tabular-nums text-3xl font-semibold text-[#0F172A]">
                    {pricingText.team}
                    <span className="text-sm font-sans font-normal text-[#64748B]"> / mo</span>
                  </p>
                  <p className="text-xs text-[#64748B] mt-1">
                    {addHosting
                      ? `${pricingText.appTeam} app + ${pricingText.hostingMonthly} Enhance hosting`
                      : `Hosting optional: +${pricingText.hostingMonthly}/mo`}
                  </p>
                </div>
                <ul className="space-y-2 text-sm text-[#475569]">
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-[#0F5C4D] shrink-0 mt-0.5" />
                    <span>Deposits, recurring billing &amp; portals</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-[#0F5C4D] shrink-0 mt-0.5" />
                    <span>Expenses (Bills &amp; AP), OCR slips &amp; Verto cards</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-[#0F5C4D] shrink-0 mt-0.5" />
                    <span>KYC, e-sign, QR passes &amp; custom DNS</span>
                  </li>
                </ul>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedPlanLabel(
                    addHosting
                      ? `Growth + Enhance hosting (${pricingText.team}/mo)`
                      : `Growth — App only (${pricingText.team}/mo)`
                  );
                  openAccessTab('signup');
                }}
                className="w-full min-h-[42px] px-4 py-2 text-sm font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B4A3E] rounded-lg cursor-pointer"
              >
                Start 90-day pilot
              </button>
            </div>

            {/* Tier 3: Schools & Larger Teams */}
            <div className="bg-white border border-[#E4E7EC] rounded-2xl p-6 flex flex-col justify-between gap-6">
              <div className="space-y-4">
                <div>
                  <h3 className="font-display text-xl font-semibold text-[#0F172A]">Schools &amp; teams</h3>
                  <p className="text-xs text-[#64748B] mt-0.5">31–150+ learners, units or delegates</p>
                </div>
                <div>
                  <p className="font-mono tabular-nums text-3xl font-semibold text-[#0F172A]">
                    {pricingText.org}
                    <span className="text-sm font-sans font-normal text-[#64748B]"> / mo</span>
                  </p>
                  <p className="text-xs text-[#64748B] mt-1">
                    {addHosting
                      ? `${pricingText.appOrg} app + ${pricingText.hostingMonthly} Enhance hosting`
                      : `Hosting optional: +${pricingText.hostingMonthly}/mo`}
                  </p>
                </div>
                <ul className="space-y-2 text-sm text-[#475569]">
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-[#0F5C4D] shrink-0 mt-0.5" />
                    <span>All 4 team roles &amp; attendance/rosters</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-[#0F5C4D] shrink-0 mt-0.5" />
                    <span>Bills &amp; AP with approval separation</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-[#0F5C4D] shrink-0 mt-0.5" />
                    <span>Moodle, WooCommerce &amp; n8n webhooks</span>
                  </li>
                </ul>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedPlanLabel(
                    addHosting
                      ? `Schools & Teams + Enhance hosting (${pricingText.org}/mo)`
                      : `Schools & Teams — App only (${pricingText.org}/mo)`
                  );
                  openAccessTab('signup');
                }}
                className="w-full min-h-[42px] px-4 py-2 text-sm font-semibold text-[#0F172A] bg-white border border-[#E4E7EC] hover:border-[#0F5C4D] rounded-lg cursor-pointer"
              >
                Start 90-day pilot
              </button>
            </div>
          </div>

          {/* Concise add-on footnote + expandable pricing clarity */}
          <div className="pt-4 border-t border-[#E4E7EC] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#64748B]">
              <span>
                Optional extras billed separately: <strong className="font-medium text-[#0F172A]">Enhance hosting</strong> ({pricingText.hostingMonthly}/mo or {pricingText.hostingAnnual}/yr) · <strong className="font-medium text-[#0F172A]">New domain</strong> (annual) · <strong className="font-medium text-[#0F172A]">Assisted setup</strong> (from {pricingText.setup} once-off).
              </span>
              <button
                type="button"
                onClick={() => setShowPricingCompare((v) => !v)}
                aria-expanded={showPricingCompare}
                className="inline-flex items-center gap-1 font-semibold text-[#0F5C4D] hover:underline cursor-pointer whitespace-nowrap shrink-0"
              >
                {showPricingCompare ? 'Hide breakdown' : 'Why separate app & hosting?'}
                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showPricingCompare ? 'rotate-180' : ''}`} />
              </button>
            </div>

            {showPricingCompare && (
              <div className="grid sm:grid-cols-2 gap-6 pt-3 border-t border-[#F1F5F9] text-sm text-[#475569]">
                <div className="space-y-1">
                  <p className="font-semibold text-[#0F172A]">App subscription only</p>
                  <p className="leading-relaxed">
                    Best if you already have WordPress, Shopify, or Wix—or want to use your free <span className="font-mono text-xs">omnigrow365.com</span> subdomain. You pay only for CRM, bookings, billing, Expenses (Bills &amp; AP), portals, and events.
                  </p>
                </div>
                <div className="space-y-1">
                  <p className="font-semibold text-[#0F172A]">App + Enhance managed hosting</p>
                  <p className="leading-relaxed">
                    Best for a turnkey launch on your own domain. Adds managed WordPress hosting, SSL certificates, DNS routing, and optional business email on one clear invoice (save on annual hosting at {pricingText.hostingAnnual}/yr).
                  </p>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Account & Pilot Access Panel */}
        <section id="access-panel" className="scroll-mt-20 bg-white border-t border-[#E4E7EC]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16 sm:py-20">
            <div className="grid lg:grid-cols-12 gap-8 lg:gap-10 items-start">
              <div className="lg:col-span-5 space-y-5">
                <div className="space-y-2">
                  <p className="text-sm font-medium text-[#0F5C4D]">Get started</p>
                  <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#0F172A]">
                    Launch your workspace or sign in.
                  </h2>
                  <p className="text-sm text-[#475569] leading-relaxed">
                    Launching with <strong className="font-semibold text-[#0F172A]">{activeShowcase.tabLabel}</strong>—or switch to any sector template anytime inside your workspace.
                  </p>
                </div>

                <div className="pt-4 border-t border-[#E4E7EC] space-y-3">
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-[#0F172A]">
                      Demo tenant wizard — explore with direct payments (0% middleman)
                    </p>
                    <p className="text-[11px] text-[#64748B] leading-relaxed">
                      Pick a sector to open a pre-loaded workspace where guests, members, and delegates pay your own bank, card, or Mobile Money account directly.
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {DEMO_PRESET_CARDS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onStartLocalDemo(preset.id)}
                        className="text-left px-3 py-2 rounded-lg border border-[#E4E7EC] bg-[#FBFDFE] hover:border-[#0F5C4D] hover:bg-[#EAF3F1]/50 transition-colors cursor-pointer"
                      >
                        <span className="block text-xs font-semibold text-[#0F172A]">
                          {preset.shortLabel}
                        </span>
                        <span className="block text-[10px] font-medium text-[#0F5C4D]">
                          {preset.badge}
                        </span>
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        const mapped: SamplePreset =
                          activeShowcase.id === 'hospitality' || activeShowcase.id === 'rentals'
                            ? 'BNB'
                            : activeShowcase.id === 'conventions'
                              ? 'CONVENTIONS'
                              : activeShowcase.baseSector === 'school'
                                ? 'ZA_SCHOOL'
                                : 'SALON';
                        onStartLocalDemo(mapped);
                      }}
                      className="px-3.5 py-2 text-xs font-semibold text-[#0F5C4D] bg-[#EAF3F1] hover:bg-[#DCECE8] rounded-lg cursor-pointer whitespace-nowrap"
                    >
                      Try live {activeShowcase.tabLabel} demo
                    </button>
                    <button
                      type="button"
                      onClick={onOpenClassicOnboarding}
                      className="text-xs font-medium text-[#475569] hover:text-[#0F172A] underline underline-offset-4 cursor-pointer whitespace-nowrap"
                    >
                      Guided setup wizard
                    </button>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-7 bg-white border border-[#E4E7EC] rounded-2xl overflow-hidden">
                <div className="flex border-b border-[#E4E7EC]" role="tablist" aria-label="Account access">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'signup'}
                    onClick={() => {
                      setTab('signup');
                      setError(null);
                    }}
                    className={`flex-1 py-3.5 px-3 text-xs font-semibold border-b-2 -mb-px cursor-pointer transition-colors whitespace-nowrap ${
                      tab === 'signup'
                        ? 'border-[#0F5C4D] text-[#0F5C4D] bg-[#F7FBF9]'
                        : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
                    }`}
                  >
                    Start your 90-day pilot
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'signin'}
                    onClick={() => {
                      setTab('signin');
                      setError(null);
                    }}
                    className={`flex-1 py-3.5 px-3 text-xs font-semibold border-b-2 -mb-px cursor-pointer transition-colors whitespace-nowrap ${
                      tab === 'signin'
                        ? 'border-[#0F5C4D] text-[#0F5C4D] bg-[#F7FBF9]'
                        : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
                    }`}
                  >
                    Sign in
                  </button>
                </div>

                <div className="p-6 sm:p-8">
                  {error && (
                    <div className="mb-5 p-3 bg-[#FEF2F2] border border-[#FECACA] rounded-lg text-xs text-[#991B1B]">
                      {error}
                    </div>
                  )}

                  {tab === 'signin' ? (
                    <form onSubmit={handleLogin} className="space-y-4">
                      <div className="space-y-1">
                        <h3 className="font-display text-xl font-semibold text-[#0F172A]">
                          Sign in to your workspace
                        </h3>
                        <p className="text-xs text-[#64748B]">
                          Owners, managers, agents, clerks, and team members — enter your email and password.
                        </p>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-[#334155] mb-1">
                          Email address
                        </label>
                        <input
                          type="email"
                          required
                          value={loginEmail}
                          onChange={(e) => setLoginEmail(e.target.value)}
                          placeholder="you@organisation.com"
                          className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-[#334155] mb-1">
                          Password
                        </label>
                        <input
                          type="password"
                          required
                          value={loginPassword}
                          onChange={(e) => setLoginPassword(e.target.value)}
                          placeholder="••••••••"
                          className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={submitting}
                        className="w-full min-h-[44px] flex items-center justify-center gap-2 py-2.5 px-4 bg-[#0F5C4D] hover:bg-[#0B473C] disabled:opacity-60 text-white text-sm font-semibold rounded-lg cursor-pointer transition-colors"
                      >
                        {submitting ? 'Signing in…' : 'Sign in'}
                        <ArrowRight className="w-4 h-4" />
                      </button>

                      <p className="text-[11px] text-[#64748B]">
                        New to OmniGrow?{' '}
                        <button
                          type="button"
                          onClick={() => setTab('signup')}
                          className="text-[#0F5C4D] font-medium hover:underline cursor-pointer"
                        >
                          Start your 90-day pilot
                        </button>
                        .
                      </p>
                    </form>
                  ) : (
                    <form onSubmit={handleSignup} className="space-y-4">
                      <div className="space-y-1">
                        <h3 className="font-display text-xl font-semibold text-[#0F172A]">
                          Create your OmniGrow workspace
                        </h3>
                        <p className="text-xs text-[#64748B]">
                          {selfSignupAllowed
                            ? 'Launch with a ready-made sector template, free subdomain, and switch currencies or modules anytime.'
                            : 'New signups are temporarily paused.'}
                        </p>
                      </div>

                      {(selectedPlanLabel || selectedDomainLabel) && selfSignupAllowed && (
                        <div className="p-3 bg-[#EAF3F1] border border-[#CBE0DB] rounded-lg space-y-1 text-xs text-[#0F5C4D]">
                          {selectedPlanLabel && (
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-medium truncate">{selectedPlanLabel}</span>
                              <button
                                type="button"
                                onClick={() => setSelectedPlanLabel(null)}
                                className="underline shrink-0 cursor-pointer"
                              >
                                Clear
                              </button>
                            </div>
                          )}
                          {selectedDomainLabel && (
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-medium truncate">{selectedDomainLabel}</span>
                              <button
                                type="button"
                                onClick={() => setSelectedDomainLabel(null)}
                                className="underline shrink-0 cursor-pointer"
                              >
                                Clear
                              </button>
                            </div>
                          )}
                        </div>
                      )}

                      {!selfSignupAllowed ? (
                        <div className="p-4 bg-[#F7F8FA] border border-[#E4E7EC] rounded-lg text-xs text-[#475569]">
                          Contact <span className="font-medium text-[#0F172A]">{status?.supportEmail || 'support'}</span>{' '}
                          to request access for your organisation.
                        </div>
                      ) : (
                        <>
                          <div className="grid grid-cols-2 gap-3">
                            <button
                              type="button"
                              onClick={() => {
                                setSector('salon');
                                const cur = sectorTemplates.find((t) => t.id === selectedTemplateId);
                                if (cur && cur.baseSector !== 'salon') setSelectedTemplateId('');
                              }}
                              className={`flex items-center gap-2.5 p-3 border rounded-lg text-left cursor-pointer ${
                                sector === 'salon'
                                  ? 'border-[#0F5C4D] bg-[#EAF3F1] text-[#0F5C4D]'
                                  : 'border-[#E4E7EC] text-[#334155]'
                              }`}
                            >
                              <Store className="w-4 h-4 shrink-0" />
                              <div>
                                <p className="text-xs font-semibold">Services &amp; Events</p>
                                <p className="text-[11px] opacity-80">Salons, conventions, stays, tours</p>
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSector('school');
                                const cur = sectorTemplates.find((t) => t.id === selectedTemplateId);
                                if (cur && cur.baseSector !== 'school') setSelectedTemplateId('');
                              }}
                              className={`flex items-center gap-2.5 p-3 border rounded-lg text-left cursor-pointer ${
                                sector === 'school'
                                  ? 'border-[#0F5C4D] bg-[#EAF3F1] text-[#0F5C4D]'
                                  : 'border-[#E4E7EC] text-[#334155]'
                              }`}
                            >
                              <Building2 className="w-4 h-4 shrink-0" />
                              <div>
                                <p className="text-xs font-semibold">Recurring &amp; Rosters</p>
                                <p className="text-[11px] opacity-80">Rentals, schools, NGOs, members</p>
                              </div>
                            </button>
                          </div>

                          {sectorTemplates.length > 0 && (
                            <div>
                              <label className="block text-xs font-medium text-[#334155] mb-1">
                                Sector template
                              </label>
                              <select
                                value={selectedTemplateId}
                                onChange={(e) => {
                                  const tid = e.target.value;
                                  setSelectedTemplateId(tid);
                                  const matched = sectorTemplates.find((t) => t.id === tid);
                                  if (matched) setSector(matched.baseSector);
                                }}
                                className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg bg-white focus:outline-none focus:border-[#0F5C4D]"
                              >
                                <option value="">
                                  {sector === 'school'
                                    ? 'Choose template (or default recurring & roster setup)'
                                    : 'Choose template (or default booking & event setup)'}
                                </option>
                                {sectorTemplates.map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.name} — {t.tagline}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}

                          <div className="grid sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-xs font-medium text-[#334155] mb-1">
                                Business / organisation name
                              </label>
                              <input
                                type="text"
                                required
                                value={businessName}
                                onChange={(e) => setBusinessName(e.target.value)}
                                placeholder="e.g. Oakridge Rentals / Global Summit"
                                className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-[#334155] mb-1">
                                Default billing preset
                              </label>
                              <select
                                value={regionPreset}
                                onChange={(e) => {
                                  const next = e.target.value as 'GLOBAL' | 'ZA' | 'UG';
                                  setRegionPreset(next);
                                  if (next === 'UG' && whatsappNumber === '+') setWhatsappNumber('+256 ');
                                  if (next === 'ZA' && whatsappNumber === '+') setWhatsappNumber('+27 ');
                                }}
                                className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg bg-white focus:outline-none focus:border-[#0F5C4D]"
                              >
                                <option value="GLOBAL">Global / International (multi-currency)</option>
                                <option value="ZA">South Africa preset (ZAR · POPIA)</option>
                                <option value="UG">Uganda preset (UGX · DPPA)</option>
                              </select>
                            </div>
                          </div>

                          <div className="grid sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-xs font-medium text-[#334155] mb-1">
                                Owner full name
                              </label>
                              <input
                                type="text"
                                required
                                value={ownerName}
                                onChange={(e) => setOwnerName(e.target.value)}
                                placeholder="Your full name"
                                className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-[#334155] mb-1">
                                Phone / WhatsApp (international format)
                              </label>
                              <input
                                type="tel"
                                required
                                value={whatsappNumber}
                                onChange={(e) => setWhatsappNumber(e.target.value)}
                                placeholder="+1 / +44 / +27 / +256 ..."
                                className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                              />
                            </div>
                          </div>

                          <div className="grid sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-xs font-medium text-[#334155] mb-1">
                                Owner email
                              </label>
                              <input
                                type="email"
                                required
                                value={ownerEmail}
                                onChange={(e) => setOwnerEmail(e.target.value)}
                                placeholder="you@organisation.com"
                                className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-[#334155] mb-1">
                                Password (min 8 chars)
                              </label>
                              <input
                                type="password"
                                required
                                minLength={8}
                                value={ownerPassword}
                                onChange={(e) => setOwnerPassword(e.target.value)}
                                placeholder="••••••••"
                                className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                              />
                            </div>
                          </div>

                          <label className="flex items-center gap-2 text-xs text-[#475569] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={seedSample}
                              onChange={(e) => setSeedSample(e.target.checked)}
                              className="accent-[#0F5C4D]"
                            />
                            Pre-load sample items so my workspace is ready to explore
                          </label>

                          <button
                            type="submit"
                            disabled={submitting}
                            className="w-full min-h-[44px] flex items-center justify-center gap-2 py-2.5 px-4 bg-[#0F5C4D] hover:bg-[#0B473C] disabled:opacity-60 text-white text-sm font-semibold rounded-lg cursor-pointer transition-colors"
                          >
                            {submitting ? 'Creating your workspace…' : 'Start your 90-day pilot'}
                            <ArrowRight className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </form>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#E4E7EC] bg-white py-6 px-4 sm:px-6">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#64748B]">
          <span>OmniGrow — One link for bookings, applications, registrations, billing, and portals.</span>
          <span>Global multi-currency workspaces · Direct payments supported</span>
        </div>
      </footer>

      {previewModeId && (
        <OnePageTemplatePreviewModal
          initialModeId={previewModeId}
          displayCurrency={displayCurrency}
          onCurrencyChange={setDisplayCurrency}
          onClose={() => setPreviewModeId(null)}
          onUseTemplate={(mode) => openAccessTab('signup', mode.baseSector, mode.templateId)}
        />
      )}
    </div>
  );
}
