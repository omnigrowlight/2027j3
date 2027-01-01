import React, { useEffect, useState } from 'react';
import {
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  MessageCircle,
  RefreshCw,
  ShieldBan,
  ShieldCheck,
  Unlock,
} from 'lucide-react';
import { COUNTRY_PROFILES, buildWhatsAppUrl } from '../data/countryConfig';
import type { CountryCode, SalonClient } from '../types/omnigrow';
import { buildPortalLoginUrl } from '../utils/portalAccess';
import { saasApi, type CustomerPortalAccountSummary } from '../utils/saasApi';

interface CustomerAccountAccessCardProps {
  tenantId?: string;
  clientId?: string;
  learnerId?: string;
  contactName: string;
  contactPhone: string;
  contactEmail?: string;
  businessName: string;
  slug: string;
  country: CountryCode;
  portalKind?: 'customer' | 'parent';
  onClientLinked?: (client: SalonClient) => void;
  onNotify: (msg: string) => void;
}

function randomDigits(length: number): string {
  const buf = new Uint32Array(length);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(buf);
    return Array.from(buf, (n) => String(n % 10)).join('');
  }
  return Array.from({ length }, () => String(Math.floor(Math.random() * 10))).join('');
}

function formatShortTime(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const CustomerAccountAccessCard: React.FC<CustomerAccountAccessCardProps> = ({
  tenantId,
  clientId,
  learnerId,
  contactName,
  contactPhone,
  contactEmail,
  businessName,
  slug,
  country,
  portalKind = 'customer',
  onClientLinked,
  onNotify,
}) => {
  const profile = COUNTRY_PROFILES[country];
  const [resolvedClientId, setResolvedClientId] = useState<string>(clientId || '');
  const [account, setAccount] = useState<CustomerPortalAccountSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<string>('');
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  // One-time code returned once by server for staff hand-off
  const [issuedCode, setIssuedCode] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [confirmDisable, setConfirmDisable] = useState(false);
  const [openSection, setOpenSection] = useState<'none' | 'pin' | 'password'>('none');

  useEffect(() => {
    setResolvedClientId(clientId || '');
    setAccount(null);
    setError('');
    setFeedback('');
    setIssuedCode('');
    setPinInput('');
    setPasswordInput('');
    setConfirmDisable(false);
    setOpenSection('none');
  }, [clientId, learnerId, tenantId]);

  useEffect(() => {
    if (!tenantId || !resolvedClientId) return;
    let cancelled = false;
    setLoading(true);
    setError('');
    saasApi
      .getCustomerAccount(tenantId, resolvedClientId)
      .then((res) => {
        if (!cancelled) setAccount(res.account);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const status = typeof err === 'object' && err !== null && 'status' in err ? Number((err as { status?: number }).status) : 0;
        const msg = err instanceof Error ? err.message : 'Could not load portal account status.';
        if (status === 404) {
          setError('Sync this workspace to manage portal credentials for newly added contacts.');
        } else {
          setError(msg);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tenantId, resolvedClientId]);

  const portalUrl = buildPortalLoginUrl(portalKind, slug);

  const handleEnableForLearner = async () => {
    if (!tenantId || !learnerId) return;
    setBusyAction('enable');
    setError('');
    setFeedback('');
    try {
      const res = await saasApi.ensurePortalClientForLearner(tenantId, learnerId, {
        fullName: contactName,
        phone: contactPhone,
        email: contactEmail,
      });
      setResolvedClientId(res.account.clientId);
      setAccount(res.account);
      setFeedback('Portal account enabled. You can now issue a code or set a PIN/password.');
      if (onClientLinked && res.client && typeof res.client.id === 'string') {
        onClientLinked(res.client as unknown as SalonClient);
      }
      onNotify('Customer portal account enabled.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not enable portal account.');
    } finally {
      setBusyAction('');
    }
  };

  const runAction = async (
    key: string,
    payload: Parameters<typeof saasApi.manageCustomerAccount>[2]
  ) => {
    if (!tenantId || !resolvedClientId) return;
    setBusyAction(key);
    setError('');
    setFeedback('');
    try {
      const res = await saasApi.manageCustomerAccount(tenantId, resolvedClientId, payload);
      setAccount(res.account);
      setFeedback(res.message);
      if (res.code) {
        setIssuedCode(res.code);
      }
      if (payload.action === 'set_pin') {
        setPinInput('');
        setOpenSection('none');
      }
      if (payload.action === 'set_password') {
        setPasswordInput('');
        setOpenSection('none');
      }
      if (payload.action === 'set_disabled') {
        setConfirmDisable(false);
        if (payload.disabled) setIssuedCode('');
      }
      onNotify(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed. Please try again.');
    } finally {
      setBusyAction('');
    }
  };

  const copyText = (text: string, label: string) => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    onNotify(`${label} copied.`);
  };

  const otpWhatsAppUrl =
    issuedCode && contactPhone
      ? buildWhatsAppUrl(
          contactPhone,
          `Hello ${contactName || 'there'}, here is your one-time ${businessName} portal sign-in code: ${issuedCode}\n\nSign in here: ${portalUrl}\nThis code expires in 10 minutes and works once.`,
          profile.phoneCountryCode
        )
      : '';

  if (!tenantId) {
    return (
      <div className="p-3.5 rounded-xl bg-[#F7F8FA] border border-[#E4E7EC] space-y-1.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A]">
          <KeyRound className="w-3.5 h-3.5 text-[#0F5C4D]" />
          Customer portal account
        </div>
        <p className="text-[11px] text-[#64748B]">
          Sign in to a live workspace to reset customer PINs, passwords, or issue one-time sign-in codes.
        </p>
      </div>
    );
  }

  return (
    <div className="p-3.5 rounded-xl bg-[#F7F8FA] border border-[#E4E7EC] space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <KeyRound className="w-3.5 h-3.5 text-[#0F5C4D]" />
          <p className="text-xs font-semibold text-[#0F172A]">Customer portal account</p>
        </div>
        {account && (
          <span
            className={`text-[11px] font-medium ${
              account.disabled
                ? 'text-[#B91C1C]'
                : account.locked
                ? 'text-[#B45309]'
                : 'text-[#0F5C4D]'
            }`}
          >
            {account.disabled ? 'Disabled' : account.locked ? 'Locked' : 'Active'}
          </span>
        )}
      </div>

      {!resolvedClientId ? (
        <div className="space-y-2.5">
          <p className="text-[11px] text-[#64748B]">
            No portal login is linked for {contactName || 'this contact'} yet. Enable it to issue one-time codes, reset a PIN, or set a password.
          </p>
          <button
            type="button"
            disabled={busyAction === 'enable' || (!contactPhone && !contactEmail)}
            onClick={handleEnableForLearner}
            className="px-3 py-1.5 rounded-lg bg-[#0F5C4D] hover:bg-[#0B4A3E] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5"
          >
            {busyAction === 'enable' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Enable portal account
          </button>
          {!contactPhone && !contactEmail && (
            <p className="text-[11px] text-[#B45309]">Add a phone number or email first.</p>
          )}
        </div>
      ) : loading ? (
        <div className="flex items-center gap-2 text-[11px] text-[#64748B] py-1">
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          Loading portal account status…
        </div>
      ) : (
        <>
          {error && (
            <p className="px-2.5 py-2 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[11px] text-[#991B1B]">
              {error}
            </p>
          )}

          {feedback && (
            <p className="px-2.5 py-2 rounded-lg bg-[#EAF3F1] border border-[#C6DDD7] text-[11px] text-[#0F5C4D]">
              {feedback}
            </p>
          )}

          {account && (
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11px] border-t border-b border-[#E4E7EC] py-2.5">
              <div>
                <span className="text-[#64748B]">Sign-in ID</span>
                <p className="font-medium text-[#0F172A] truncate">
                  {account.phone || account.email || 'Not set'}
                </p>
              </div>
              <div>
                <span className="text-[#64748B]">One-time code</span>
                <p className="font-medium text-[#0F172A]">
                  {account.otpActive && account.otpExpiresAt
                    ? `Active until ${formatShortTime(account.otpExpiresAt)}`
                    : 'None active'}
                </p>
              </div>
              <div>
                <span className="text-[#64748B]">Portal PIN</span>
                <p className="font-medium text-[#0F172A]">
                  {account.hasPin
                    ? `Set${account.pinUpdatedAt ? ` · ${formatShortTime(account.pinUpdatedAt)}` : ''}`
                    : 'Not set'}
                </p>
              </div>
              <div>
                <span className="text-[#64748B]">Password</span>
                <p className="font-medium text-[#0F172A]">
                  {account.hasPassword
                    ? `Set${account.passwordUpdatedAt ? ` · ${formatShortTime(account.passwordUpdatedAt)}` : ''}`
                    : 'Not set'}
                </p>
              </div>
            </div>
          )}

          {issuedCode && (
            <div className="p-3 rounded-lg bg-white border border-[#0F5C4D]/40 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[#0F5C4D]">
                  One-time code (shown once)
                </span>
                <span className="text-[11px] text-[#64748B]">Expires in 10 min</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xl font-bold tracking-[0.22em] text-[#0F172A] tabular-nums">
                  {issuedCode}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => copyText(issuedCode, 'Sign-in code')}
                    className="px-2.5 py-1.5 rounded-lg border border-[#E4E7EC] bg-white hover:border-[#0F5C4D] text-[11px] font-medium text-[#0F172A] cursor-pointer inline-flex items-center gap-1"
                  >
                    <Copy className="w-3 h-3" />
                    Copy
                  </button>
                  {otpWhatsAppUrl && (
                    <a
                      href={otpWhatsAppUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1.5 rounded-lg bg-[#0F5C4D] hover:bg-[#0B4A3E] text-white text-[11px] font-medium inline-flex items-center gap-1"
                    >
                      <MessageCircle className="w-3 h-3" />
                      WhatsApp
                    </a>
                  )}
                </div>
              </div>
            </div>
          )}

          {account && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={Boolean(busyAction) || account.disabled}
                onClick={() => runAction('otp', { action: 'issue_otp' })}
                className="px-2.5 py-1.5 rounded-lg bg-[#0F5C4D] hover:bg-[#0B4A3E] disabled:opacity-50 text-white text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1.5"
              >
                {busyAction === 'otp' ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <RefreshCw className="w-3 h-3" />
                )}
                Generate 6-digit code
              </button>

              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => setOpenSection((s) => (s === 'pin' ? 'none' : 'pin'))}
                className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer inline-flex items-center gap-1.5 ${
                  openSection === 'pin'
                    ? 'border-[#0F5C4D] bg-[#EAF3F1] text-[#0F5C4D]'
                    : 'border-[#E4E7EC] bg-white text-[#0F172A] hover:border-[#0F5C4D]'
                }`}
              >
                <KeyRound className="w-3 h-3" />
                {account.hasPin ? 'Reset PIN' : 'Set PIN'}
              </button>

              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => setOpenSection((s) => (s === 'password' ? 'none' : 'password'))}
                className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer inline-flex items-center gap-1.5 ${
                  openSection === 'password'
                    ? 'border-[#0F5C4D] bg-[#EAF3F1] text-[#0F5C4D]'
                    : 'border-[#E4E7EC] bg-white text-[#0F172A] hover:border-[#0F5C4D]'
                }`}
              >
                <Lock className="w-3 h-3" />
                {account.hasPassword ? 'Reset password' : 'Set password'}
              </button>

              {(account.locked || account.failedAttempts > 0) && (
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => runAction('unlock', { action: 'unlock' })}
                  className="px-2.5 py-1.5 rounded-lg border border-[#F59E0B]/50 bg-[#FEF3C7] text-[#92400E] hover:bg-[#FDE68A] text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1.5"
                >
                  {busyAction === 'unlock' ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Unlock className="w-3 h-3" />
                  )}
                  Unlock
                </button>
              )}
            </div>
          )}

          {openSection === 'pin' && account && (
            <div className="p-3 rounded-lg bg-white border border-[#E4E7EC] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-semibold text-[#0F172A]">
                  New 4–6 digit portal PIN
                </label>
                <button
                  type="button"
                  onClick={() => setPinInput(randomDigits(4))}
                  className="text-[11px] font-medium text-[#0F5C4D] hover:underline cursor-pointer"
                >
                  Auto-generate
                </button>
              </div>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="e.g. 4829"
                className="w-full px-3 py-1.5 text-sm font-mono tabular-nums tracking-widest border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#0F5C4D]"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!/^\d{4,6}$/.test(pinInput) || Boolean(busyAction)}
                    onClick={() => runAction('set_pin', { action: 'set_pin', pin: pinInput })}
                    className="px-3 py-1.5 rounded-lg bg-[#0F5C4D] hover:bg-[#0B4A3E] disabled:opacity-50 text-white text-[11px] font-semibold cursor-pointer"
                  >
                    {busyAction === 'set_pin' ? 'Saving…' : 'Save PIN'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPinInput('');
                      setOpenSection('none');
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-[11px] text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
                {account.hasPin && (
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => runAction('clear_pin', { action: 'clear_pin' })}
                    className="text-[11px] font-medium text-[#B91C1C] hover:underline cursor-pointer"
                  >
                    Remove PIN
                  </button>
                )}
              </div>
            </div>
          )}

          {openSection === 'password' && account && (
            <div className="p-3 rounded-lg bg-white border border-[#E4E7EC] space-y-2.5">
              <label className="block text-[11px] font-semibold text-[#0F172A]">
                New portal password (8+ characters)
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value.slice(0, 128))}
                  placeholder="Enter new password"
                  className="w-full pl-3 pr-9 py-1.5 text-sm border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={passwordInput.length < 8 || Boolean(busyAction)}
                    onClick={() =>
                      runAction('set_password', { action: 'set_password', password: passwordInput })
                    }
                    className="px-3 py-1.5 rounded-lg bg-[#0F5C4D] hover:bg-[#0B4A3E] disabled:opacity-50 text-white text-[11px] font-semibold cursor-pointer"
                  >
                    {busyAction === 'set_password' ? 'Saving…' : 'Save password'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPasswordInput('');
                      setOpenSection('none');
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-[11px] text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
                {account.hasPassword && (
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => runAction('clear_password', { action: 'clear_password' })}
                    className="text-[11px] font-medium text-[#B91C1C] hover:underline cursor-pointer"
                  >
                    Remove password
                  </button>
                )}
              </div>
            </div>
          )}

          {account && (
            <div className="pt-1 border-t border-[#E4E7EC] flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <button
                type="button"
                onClick={() => copyText(portalUrl, 'Portal link')}
                className="text-[#475569] hover:text-[#0F5C4D] inline-flex items-center gap-1 cursor-pointer"
              >
                <Copy className="w-3 h-3" />
                Copy portal link
              </button>

              {account.disabled ? (
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => runAction('enable_access', { action: 'set_disabled', disabled: false })}
                  className="text-[#0F5C4D] hover:underline font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Re-enable access
                </button>
              ) : confirmDisable ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => runAction('disable_access', { action: 'set_disabled', disabled: true })}
                    className="text-[#B91C1C] hover:underline font-semibold cursor-pointer"
                  >
                    Confirm disable
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDisable(false)}
                    className="text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDisable(true)}
                  className="text-[#64748B] hover:text-[#B91C1C] inline-flex items-center gap-1 cursor-pointer"
                >
                  <ShieldBan className="w-3.5 h-3.5" />
                  Disable access
                </button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};
