import React, { useState } from 'react';
import { Check, CheckCircle2, Copy, ExternalLink, ShieldCheck } from 'lucide-react';
import { KYC_CHECK_CATALOG, type KycCheckType, type KycConfigMode } from '../../types/kyc';
import type { OmniGrowData, WorkspaceTab } from '../../types/omnigrow';
import { WizardFrame, type WizardStepDef } from './WizardFrame';
import { INPUT_CLS, LABEL_CLS } from './wizardUtils';

interface KycSetupWizardProps {
  data: OmniGrowData;
  onUpdateData?: (updater: (prev: OmniGrowData) => OmniGrowData) => void;
  onBackToHub: () => void;
  onNavigate?: (tab: WorkspaceTab) => void;
  onNotify: (msg: string) => void;
  initialMode?: KycConfigMode;
  onSaveConfigDraft?: (draft: {
    mode: KycConfigMode;
    enabled: boolean;
    sandbox: boolean;
    defaultLivenessMode: 'passive' | 'hybrid' | 'active';
    enabledChecks: KycCheckType[];
  }) => void;
}

export const KycSetupWizard: React.FC<KycSetupWizardProps> = ({
  data,
  onBackToHub,
  onNavigate,
  onNotify,
  initialMode = 'platform',
  onSaveConfigDraft,
}) => {
  const { settings } = data;
  const isSchool = settings.sector === 'school';
  const [step, setStep] = useState(0);

  const [mode, setMode] = useState<KycConfigMode>(initialMode);
  const [enabled, setEnabled] = useState(true);
  const [sandbox, setSandbox] = useState(true);
  const [enabledChecks, setEnabledChecks] = useState<KycCheckType[]>([
    'home_affairs_id',
    'liveness_session',
  ]);
  const [livenessMode, setLivenessMode] = useState<'passive' | 'hybrid' | 'active'>('hybrid');
  const [requireFor, setRequireFor] = useState<string[]>(
    isSchool ? ['guardian'] : ['client', 'staff']
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const portalUrl = `${origin}/#/kyc-demo/${encodeURIComponent(settings.slug)}`;
  const embedSnippet = `<iframe src="${portalUrl}" width="100%" height="680" style="border:0;border-radius:12px;" allow="camera;microphone"></iframe>`;
  const webhookUrl = `${origin}/api/kyc/${settings.slug}/webhook`;

  const toggleCheck = (type: KycCheckType) => {
    setEnabledChecks((prev) =>
      prev.includes(type) ? prev.filter((x) => x !== type) : [...prev, type]
    );
  };

  const toggleRequire = (role: string) => {
    setRequireFor((prev) =>
      prev.includes(role) ? prev.filter((x) => x !== role) : [...prev, role]
    );
  };

  const copyText = (key: string, text: string, label: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    onNotify(`Copied ${label}.`);
    window.setTimeout(() => setCopiedKey(null), 1800);
  };

  const steps: WizardStepDef[] = [
    {
      id: 'provider',
      label: 'Provider & mode',
      title: 'Choose how KYC verification runs',
      description: 'Use OmniGrow’s managed verification rails or bring your own API keys.',
      complete: enabled,
    },
    {
      id: 'checks',
      label: 'Checks & rules',
      title: 'Select ID checks & who must verify',
      description: 'Turn on only the checks you need so customers finish fast without friction.',
      complete: enabledChecks.length > 0,
    },
    {
      id: 'embed',
      label: 'Portal & embed',
      title: 'Copy your verification link & webhook',
      description: 'Send hosted links via WhatsApp, embed on your website, or trigger from workflows.',
      complete: true,
    },
    {
      id: 'launch',
      label: 'Review & go live',
      title: 'Confirm readiness & start verifying',
      description: 'Double-check your settings and save to start running ID checks.',
      complete: enabled && enabledChecks.length > 0,
    },
  ];

  const handleFinish = () => {
    onSaveConfigDraft?.({
      mode,
      enabled,
      sandbox,
      defaultLivenessMode: livenessMode,
      enabledChecks,
    });
    onNotify('KYC setup wizard saved. Ready to send verification links.');
    if (onNavigate) {
      onNavigate('kyc');
    } else {
      onBackToHub();
    }
  };

  return (
    <WizardFrame
      groupLabel="Trust & compliance · KYC"
      title="KYC & ID verification setup wizard"
      steps={steps}
      activeStep={step}
      onSelectStep={setStep}
      onBackToHub={onBackToHub}
      onFinish={handleFinish}
      finishLabel="Save & open KYC desk"
    >
      {step === 0 && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(
              [
                {
                  id: 'platform' as KycConfigMode,
                  title: 'OmniGrow Managed (Recommended)',
                  desc: 'Instant setup with metered pay-per-check pricing. No vendor contract needed.',
                },
                {
                  id: 'byok' as KycConfigMode,
                  title: 'Bring Your Own Keys (BYOK)',
                  desc: 'Connect your own provider API key and webhook secret under Provider & Pricing.',
                },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMode(opt.id)}
                className={`text-left p-4 rounded-xl border transition-colors cursor-pointer space-y-1 ${
                  mode === opt.id
                    ? 'border-[#0F5C4D] bg-[#EAF3F1]/60'
                    : 'border-[#E4E7EC] bg-white hover:border-[#0F5C4D]/50'
                }`}
              >
                <p className="text-sm font-semibold text-[#0F172A]">{opt.title}</p>
                <p className="text-xs text-[#64748B]">{opt.desc}</p>
              </button>
            ))}
          </div>

          <div className="p-4 rounded-xl border border-[#E4E7EC] bg-[#F7F8FA] flex flex-wrap items-center justify-between gap-4">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#0F172A] cursor-pointer">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                className="w-4 h-4 accent-[#0F5C4D]"
              />
              Enable KYC &amp; ID verification for {settings.businessName}
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#0F172A] cursor-pointer">
              <input
                type="checkbox"
                checked={sandbox}
                onChange={(e) => setSandbox(e.target.checked)}
                className="w-4 h-4 accent-[#0F5C4D]"
              />
              Start in Sandbox / Test mode (no live charges)
            </label>
          </div>
        </div>
      )}

      {step === 1 && (
        <div className="space-y-5">
          <div>
            <p className="text-xs font-semibold text-[#0F172A] mb-2">Verification check types</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {KYC_CHECK_CATALOG.map((check) => {
                const checked = enabledChecks.includes(check.type);
                return (
                  <label
                    key={check.type}
                    className={`p-3 rounded-xl border flex items-start gap-2.5 cursor-pointer ${
                      checked ? 'border-[#0F5C4D] bg-[#EAF3F1]/50' : 'border-[#E4E7EC] bg-white'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleCheck(check.type)}
                      className="mt-0.5 w-4 h-4 accent-[#0F5C4D]"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#0F172A]">{check.label}</p>
                      <p className="text-[11px] text-[#64748B]">{check.description}</p>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={LABEL_CLS}>Default biometric / liveness mode</label>
              <select
                value={livenessMode}
                onChange={(e) => setLivenessMode(e.target.value as 'passive' | 'hybrid' | 'active')}
                className={INPUT_CLS}
              >
                <option value="passive">Passive (fastest selfie check)</option>
                <option value="hybrid">Hybrid (recommended balance)</option>
                <option value="active">Active (head-turn challenge, highest assurance)</option>
              </select>
            </div>
            <div>
              <p className={LABEL_CLS}>Require verification for</p>
              <div className="flex flex-wrap gap-2">
                {(isSchool
                  ? ['guardian', 'staff', 'supplier']
                  : ['client', 'rental_guest', 'member', 'staff', 'supplier']
                ).map((role) => (
                  <button
                    key={role}
                    type="button"
                    onClick={() => toggleRequire(role)}
                    className={`h-8 px-2.5 rounded-lg text-[11px] font-medium border cursor-pointer capitalize ${
                      requireFor.includes(role)
                        ? 'bg-[#0F5C4D] text-white border-[#0F5C4D]'
                        : 'bg-white text-[#475569] border-[#D0D5DD]'
                    }`}
                  >
                    {role.replace('_', ' ')}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <div className="p-4 rounded-xl border border-[#E4E7EC] bg-[#F7F8FA] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#0F172A]">Hosted verification link</p>
              <button
                type="button"
                onClick={() => copyText('portal', portalUrl, 'KYC portal link')}
                className="text-xs font-semibold text-[#0F5C4D] inline-flex items-center gap-1 cursor-pointer"
              >
                {copiedKey === 'portal' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                Copy
              </button>
            </div>
            <p className="font-mono text-[11px] text-[#334155] break-all">{portalUrl}</p>
          </div>

          <div className="p-4 rounded-xl border border-[#E4E7EC] bg-[#F7F8FA] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#0F172A]">Website / WordPress embed code</p>
              <button
                type="button"
                onClick={() => copyText('embed', embedSnippet, 'iframe snippet')}
                className="text-xs font-semibold text-[#0F5C4D] inline-flex items-center gap-1 cursor-pointer"
              >
                {copiedKey === 'embed' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                Copy
              </button>
            </div>
            <pre className="font-mono text-[11px] text-[#334155] bg-white p-2.5 rounded-lg border border-[#E4E7EC] overflow-x-auto">
              {embedSnippet}
            </pre>
          </div>

          <div className="p-4 rounded-xl border border-[#E4E7EC] bg-[#F7F8FA] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#0F172A]">Webhook callback URL</p>
              <button
                type="button"
                onClick={() => copyText('webhook', webhookUrl, 'webhook URL')}
                className="text-xs font-semibold text-[#0F5C4D] inline-flex items-center gap-1 cursor-pointer"
              >
                {copiedKey === 'webhook' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                Copy
              </button>
            </div>
            <p className="font-mono text-[11px] text-[#334155] break-all">{webhookUrl}</p>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-[#EAF3F1]/60 border border-[#0F5C4D]/25 space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#0F172A]">
              <ShieldCheck className="w-4 h-4 text-[#0F5C4D]" />
              KYC readiness summary
            </div>
            <ul className="space-y-1.5 text-xs text-[#334155]">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#0F5C4D]" />
                Mode: <strong>{mode === 'platform' ? 'OmniGrow Managed' : 'BYOK API keys'}</strong>{' '}
                ({sandbox ? 'Sandbox' : 'Live'})
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#0F5C4D]" />
                Active checks: <strong>{enabledChecks.length}</strong> selected · Liveness:{' '}
                <strong className="capitalize">{livenessMode}</strong>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#0F5C4D]" />
                Required for: <strong>{requireFor.length > 0 ? requireFor.join(', ') : 'Manual only'}</strong>
              </li>
            </ul>
          </div>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('workflows')}
              className="text-xs font-semibold text-[#0F5C4D] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              Link KYC checks into an automatic Workflow →
              <ExternalLink className="w-3 h-3" />
            </button>
          )}
        </div>
      )}
    </WizardFrame>
  );
};
