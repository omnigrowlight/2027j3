import React, { useEffect, useState } from 'react';
import { FormBuilder } from './FormBuilder';
import { PublicForm } from './PublicForm';
import { getAuthToken } from '../utils/saasApi';
import { buildPrefilledFormUrl, type CrmPrefillRecord } from '../utils/crmPrefill';

const TABS = [
  ['forms', 'Intake & custom forms'],
  ['submissions', 'Submissions'],
  ['booking', 'Booking intake view'],
] as const;

export function FormsHub({
  tenantId,
  localWorkspaceKey = 'demo',
  businessName = 'Workspace',
  currency = 'ZAR',
  catalog,
  services = [],
  resources = [],
  crmRecords = [],
  newBookingTarget = 'engine',
  onChangeNewBookingTarget,
  membershipTiers = [],
  packages = [],
  onOpenMemberships,
  onOpenReservationEngine,
  onOpenCatalog,
  onSendFileToOcr,
  children,
}: {
  tenantId?: string;
  localWorkspaceKey?: string;
  businessName?: string;
  currency?: string;
  catalog: { name: string; price: number }[];
  services?: { id: string; name: string }[];
  resources?: { id: string; name: string }[];
  crmRecords?: CrmPrefillRecord[];
  newBookingTarget?: 'engine' | string;
  onChangeNewBookingTarget?: (target: string) => void;
  membershipTiers?: Array<{
    id: string;
    name: string;
    billingInterval: string;
    monthlyFee: number;
    annualFee: number;
    active: boolean;
  }>;
  packages?: Array<{ id: string; slug: string; title: string; active: boolean }>;
  onOpenMemberships?: () => void;
  onOpenReservationEngine?: () => void;
  onOpenCatalog?: () => void;
  onSendFileToOcr?: (payload: {
    name: string;
    mimeType: string;
    size: number;
    dataUrl: string;
    linkedName?: string;
    linkedPhone?: string;
  }) => void;
  children: React.ReactNode;
}) {
  // Open the forms library first since intake forms are standalone or attached to products, services, and packages.
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('forms');
  const [formsMeta, setFormsMeta] = useState<{
    slug: string;
    business: string;
    currency: string;
    forms: Array<{ id: string; title: string; attachToBooking?: boolean } & Record<string, any>>;
  } | null>(null);
  const [overrideEngine, setOverrideEngine] = useState(false);
  const [selectedCrmId, setSelectedCrmId] = useState('');
  const [prefillNote, setPrefillNote] = useState('');
  const selectedCrm = crmRecords.find((r) => r.id === selectedCrmId) ?? null;

  const loadForms = () => {
    if (!tenantId) {
      try {
        const raw = localStorage.getItem(`omnigrow_local_forms_${localWorkspaceKey}`);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.forms)) {
            setFormsMeta({
              slug: String(parsed.slug || localWorkspaceKey),
              business: String(parsed.business || businessName),
              currency: String(parsed.currency || currency),
              forms: parsed.forms,
            });
            return;
          }
        }
      } catch {
        // Ignore storage errors
      }
      setFormsMeta({ slug: localWorkspaceKey, business: businessName, currency, forms: [] });
      return;
    }
    const token = getAuthToken();
    if (!token) return;
    fetch(`/api/forms/${tenantId}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && Array.isArray(d.forms)) {
          setFormsMeta({
            slug: String(d.slug ?? ''),
            business: String(d.business ?? ''),
            currency: String(d.currency ?? currency),
            forms: d.forms,
          });
        }
      })
      .catch(() => {
        // Non-blocking
      });
  };

  useEffect(() => {
    setOverrideEngine(false);
    loadForms();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId, localWorkspaceKey]);

  const targetForm =
    newBookingTarget && newBookingTarget !== 'engine'
      ? formsMeta?.forms.find((f) => f.id === newBookingTarget)
      : undefined;
  const showingCustomForm = Boolean(targetForm && !overrideEngine);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" className="flex gap-1 p-1 bg-[#F2F4F7] rounded-lg w-fit">
          {TABS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => {
                setTab(key);
                if (key === 'booking') loadForms();
              }}
              className={`px-4 py-2 text-xs font-semibold rounded-md cursor-pointer ${
                tab === key ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#475569]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {onChangeNewBookingTarget && (
          <label
            className="flex items-center gap-2 text-xs text-[#475569]"
            title="Controls which form opens first for staff on this tab. Your public link always opens the unified booking form."
          >
            <span className="font-medium whitespace-nowrap">Default view:</span>
            <select
              value={targetForm ? newBookingTarget : 'engine'}
              onChange={(e) => {
                setOverrideEngine(false);
                onChangeNewBookingTarget(e.target.value);
              }}
              aria-label="Choose what the Unified booking form tab opens by default"
              className="h-8 px-2.5 rounded-lg border border-[#D0D5DD] bg-white text-xs font-medium text-[#0F172A]"
            >
              <option value="engine">Unified booking form (live slots &amp; price)</option>
              {(formsMeta?.forms ?? []).map((f) => (
                <option key={f.id} value={f.id}>
                  Custom form: {f.title}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {tab === 'forms' && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-[#F7F8FA] border border-[#E4E7EC] text-xs text-[#475569]">
          <span>
            Collect extra details anywhere — share a form standalone or attach it to specific products, services, packages, or memberships.
          </span>
          <div className="flex items-center gap-3 shrink-0">
            {onOpenCatalog && (
              <button
                type="button"
                onClick={onOpenCatalog}
                className="font-semibold text-[#0F5C4D] hover:underline whitespace-nowrap cursor-pointer"
              >
                Products &amp; services →
              </button>
            )}
            {onOpenReservationEngine && (
              <button
                type="button"
                onClick={onOpenReservationEngine}
                className="font-medium text-[#475569] hover:text-[#0F5C4D] hover:underline whitespace-nowrap cursor-pointer"
              >
                Reservation engine →
              </button>
            )}
          </div>
        </div>
      )}

      {tab === 'booking' && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-[#F7F8FA] border border-[#E4E7EC] text-xs text-[#475569]">
          <span>
            Preview of the client booking intake view with any attached form questions included automatically.
          </span>
          {onOpenReservationEngine && (
            <button
              type="button"
              onClick={onOpenReservationEngine}
              className="font-semibold text-[#0F5C4D] hover:underline whitespace-nowrap cursor-pointer"
            >
              Open reservation engine →
            </button>
          )}
        </div>
      )}

      {/* Hidden, not removed, so typed details and unsaved edits survive a tab change. */}
      <div className={tab === 'booking' ? '' : 'hidden'}>
        {showingCustomForm && targetForm && formsMeta ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-lg bg-[#EAF3F1]/60 border border-[#C6DDD7] text-xs text-[#0F172A]">
              <span>
                Showing your default custom form: <strong>{targetForm.title}</strong>
              </span>
              <button
                type="button"
                onClick={() => setOverrideEngine(true)}
                className="font-semibold text-[#0F5C4D] hover:underline cursor-pointer"
              >
                Use unified booking form instead
              </button>
            </div>
            {crmRecords.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 px-3.5 py-2.5 rounded-lg bg-[#F7F8FA] border border-[#E4E7EC] text-xs">
                <span className="font-semibold text-[#0F172A]">Pre-fill from CRM:</span>
                <span className="text-[11px] font-medium text-[#0F5C4D] bg-[#EAF3F1] px-2 py-0.5 rounded">
                  Staff only · hidden on shared links
                </span>
                <select
                  value={selectedCrmId}
                  onChange={(e) => {
                    setSelectedCrmId(e.target.value);
                    setPrefillNote('');
                  }}
                  aria-label="Pre-fill form from CRM contact"
                  className="h-8 px-2.5 rounded-lg border border-[#D0D5DD] bg-white text-xs text-[#0F172A] min-w-[200px]"
                >
                  <option value="">Choose a contact…</option>
                  {crmRecords.map((rec) => (
                    <option key={rec.id} value={rec.id}>
                      {rec.fullName} ({rec.kind}) — {rec.subtitle}
                    </option>
                  ))}
                </select>
                {selectedCrm && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const base = `${window.location.origin}/#/form/${formsMeta.slug}/${targetForm.id}`;
                        const url = buildPrefilledFormUrl(base, selectedCrm, targetForm.fields ?? []);
                        navigator.clipboard?.writeText(url).then(
                          () => setPrefillNote(`Copied pre-filled link for ${selectedCrm.fullName}`),
                          () => setPrefillNote('Could not copy link')
                        );
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-[#0F5C4D] text-[#0F5C4D] font-semibold bg-white cursor-pointer"
                    >
                      Copy pre-filled link
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCrmId('');
                        setPrefillNote('');
                      }}
                      className="text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                    >
                      Clear
                    </button>
                  </>
                )}
                {prefillNote && <span className="text-[#0F5C4D] font-medium">{prefillNote}</span>}
              </div>
            )}
            {tenantId ? (
              <PublicForm path={`${formsMeta.slug}/${targetForm.id}`} prefill={selectedCrm} />
            ) : (
              <PublicForm
                key={`${targetForm.id}:${selectedCrmId}`}
                prefill={selectedCrm}
                preview={{
                  business: formsMeta.business,
                  currency: formsMeta.currency,
                  form: targetForm,
                }}
              />
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {targetForm && overrideEngine && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 rounded-lg bg-[#F7F8FA] border border-[#E4E7EC] text-xs text-[#475569]">
                <span>Showing the unified booking form instead of your default custom form ({targetForm.title}).</span>
                <button
                  type="button"
                  onClick={() => setOverrideEngine(false)}
                  className="font-semibold text-[#0F5C4D] hover:underline cursor-pointer"
                >
                  Back to {targetForm.title}
                </button>
              </div>
            )}
            {children}
          </div>
        )}
      </div>
      <div className={tab === 'booking' ? 'hidden' : ''}>
        <FormBuilder
          tenantId={tenantId}
          localKey={localWorkspaceKey}
          businessName={businessName}
          currency={currency}
          catalog={catalog}
          services={services}
          resources={resources}
          crmRecords={crmRecords}
          newBookingTarget={newBookingTarget}
          membershipTiers={membershipTiers}
          packages={packages}
          onOpenMemberships={onOpenMemberships}
          onSendFileToOcr={onSendFileToOcr}
          onFormsChanged={loadForms}
          view={tab === 'submissions' ? 'submissions' : 'forms'}
        />
      </div>
    </div>
  );
}
