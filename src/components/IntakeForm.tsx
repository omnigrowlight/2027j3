import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileText,
  KeyRound,
  Loader2,
  Mail,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Upload,
  Users,
  X,
  Bookmark,
  RotateCcw,
} from 'lucide-react';
import {
  COUNTRY_PROFILES,
  buildWhatsAppUrl,
  formatMoney,
  normalizePhone,
  resolveWorkspaceCurrency,
} from '../data/countryConfig';
import {
  dateRangesOverlap,
  diffDaysInclusive,
  getBookingModeLabels,
  getSectorCopy,
} from '../data/sectorCopy';
import { createDefaultDocs, downloadTextFile, nextInvoiceNumber, todayIso, uid } from '../store/storage';
import {
  ONLINE_HOLD_MINUTES,
  bookingBlocksCalendar,
  doesFieldApplyToSelection,
  formatFriendlyDate,
  isHolidayClosed,
} from '../utils/availability';
import {
  buildPortalLoginUrl,
  buildPortalWelcomeMailtoUrl,
  buildPortalWelcomeWhatsAppUrl,
  formatDurationLabel,
  generatePortalAccessCode,
} from '../utils/portalAccess';
import { getAuthToken } from '../utils/saasApi';
import {
  deleteDraft,
  formatDraftTime,
  loadDraftById,
  loadLatestDraft,
  readHashQueryParam,
  saveUniqueDraft,
} from '../utils/draftLinks';
import {
  buildCrmPrefillRecords,
  matchFieldValue,
  type CrmPrefillRecord,
} from '../utils/crmPrefill';
import { formatBytes, isAssetAllowedForTenant } from '../data/educationTemplates';
import { IntakeFormDesigner } from './IntakeFormDesigner';
import type { OcrDocumentKind, OcrExtractionResult } from '../types/ocr';
import type {
  BookingCustomAnswer,
  DigitisedDocRecord,
  Enrolment,
  Guardian,
  IntakeCustomField,
  Invoice,
  Learner,
  OmniGrowData,
  SalonBooking,
  SalonClient,
  WorkspaceTab,
} from '../types/omnigrow';

interface IntakeFormProps {
  data: OmniGrowData;
  tenantId?: string;
  isPublicPreview?: boolean;
  embedded?: boolean;
  onUpdateData: (updater: (prev: OmniGrowData) => OmniGrowData) => void;
  onNavigate?: (tab: WorkspaceTab) => void;
  onOpenPortal?: (target: {
    portalKind: 'parent' | 'customer';
    learnerId?: string;
    clientId?: string;
  }) => void;
  onExitPreview?: () => void;
  onNotify: (msg: string) => void;
}

const TIME_SLOTS = [
  '08:30',
  '09:00',
  '09:30',
  '10:00',
  '10:30',
  '11:00',
  '11:30',
  '12:00',
  '13:00',
  '13:30',
  '14:00',
  '14:30',
  '15:00',
  '15:30',
  '16:00',
  '16:30',
];

const ANY_STYLIST_ID = '__any__';
const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function slotToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map((n) => Number(n) || 0);
  return h * 60 + m;
}

function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(d.getTime())) return isoDate;
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const IntakeForm: React.FC<IntakeFormProps> = ({
  data,
  tenantId,
  isPublicPreview = false,
  embedded = false,
  onUpdateData,
  onNavigate,
  onOpenPortal,
  onExitPreview,
  onNotify,
}) => {
  const redirectToPortal = (target: {
    portalKind: 'parent' | 'customer';
    learnerId?: string;
    clientId?: string;
  }) => {
    if (onOpenPortal) {
      onOpenPortal(target);
      return;
    }
    const qs = new URLSearchParams();
    if (target.learnerId) qs.set('learner', target.learnerId);
    if (target.clientId) qs.set('client', target.clientId);
    window.location.hash = `#/portal/${target.portalKind}${qs.toString() ? `?${qs.toString()}` : ''}`;
  };
  const { settings } = data;
  const copy = useMemo(() => getSectorCopy(settings), [settings]);
  const modeLabels = useMemo(() => getBookingModeLabels(copy), [copy]);
  const isSchool = copy.isSchool;
  const profile = COUNTRY_PROFILES[settings.country];
  const activeCurrency = resolveWorkspaceCurrency(
    settings,
    data.billingEngine?.config?.defaultCurrency
  );
  const [showFieldToggles, setShowFieldToggles] = useState(false);
  const copyPortalText = (value: string, label: string) => {
    if (!value) return;
    navigator.clipboard?.writeText(value).catch(() => {});
    onNotify(`Copied ${label}.`);
  };
  const isPropertyRental = copy.categoryKey === 'property_rental';
  const optFields = {
    ...(settings.intakeOptionalFields ?? {
      dob: true,
      externalId: true,
      notes: true,
      preferredTime: true,
      email: isPropertyRental,
      address: false,
      emergencyContact: false,
      documentUpload: true,
    }),
    ...(isPropertyRental ? { email: true } : {}),
  };
  const showEmailField = isPropertyRental || Boolean(optFields.email);
  const formConfig = settings.intakeFormConfig ?? {};
  const holdPolicy = settings.calendarHoldPolicy ?? 'approved_or_paid';
  const [attachedTenantForms, setAttachedTenantForms] = useState<
    Array<{
      id: string;
      title: string;
      attachToBooking?: boolean;
      serviceIds?: string[];
      staffIds?: string[];
      fields: Array<{
        id: string;
        label: string;
        type: IntakeCustomField['type'];
        required: boolean;
        sensitive?: boolean;
        options?: string[];
      }>;
    }>
  >([]);

  const workspaceSlug =
    String((data as any)?.slug || '') ||
    (settings.businessName || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') ||
    'demo';

  useEffect(() => {
    let active = true;
    if (!tenantId) {
      // In local demo mode, load forms saved in this browser so attached intake/consent forms preview during booking.
      try {
        const candidates = Array.from(new Set([workspaceSlug, 'demo']));
        for (const key of candidates) {
          const raw = localStorage.getItem(`omnigrow_local_forms_${key}`);
          if (!raw) continue;
          const parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.forms)) {
            setAttachedTenantForms(parsed.forms.filter((f: { attachToBooking?: boolean }) => f.attachToBooking));
            return () => {
              active = false;
            };
          }
        }
      } catch {
        // ignore storage errors
      }
      return () => {
        active = false;
      };
    }
    const token = getAuthToken();
    if (isPublicPreview || !token) {
      if (!workspaceSlug) return () => { active = false; };
      fetch(`/api/public/attached-forms/${encodeURIComponent(workspaceSlug)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((payload) => {
          if (!active || !Array.isArray(payload?.forms)) return;
          setAttachedTenantForms(payload.forms.filter((f: { attachToBooking?: boolean }) => f.attachToBooking));
        })
        .catch(() => {
          // Non-blocking
        });
      return () => {
        active = false;
      };
    }
    fetch(`/api/forms/${tenantId}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((payload) => {
        if (!active || !Array.isArray(payload?.forms)) return;
        setAttachedTenantForms(payload.forms.filter((f: { attachToBooking?: boolean }) => f.attachToBooking));
      })
      .catch(() => {
        // Non-blocking: fall back to workspace custom fields only
      });
    return () => {
      active = false;
    };
  }, [tenantId, isPublicPreview, workspaceSlug]);

  const allConfiguredFields: (IntakeCustomField & { sourceFormId?: string; sourceFormTitle?: string })[] = useMemo(() => {
    const base = (settings.intakeCustomFields ?? []).map((f) => ({ ...f }));
    const fromForms = attachedTenantForms.flatMap((tf) =>
      (tf.fields ?? []).map((f) => ({
        id: `tf_${tf.id}_${f.id}`,
        label: f.label,
        type: f.type,
        required: f.required,
        options: f.options,
        sensitive: f.sensitive,
        serviceIds: tf.serviceIds,
        staffIds: tf.staffIds,
        docCategory: f.type === 'file' ? copy.docCategories[0] || 'Other' : undefined,
        sourceFormId: tf.id,
        sourceFormTitle: tf.title,
      }))
    );
    return [...base, ...fromForms];
  }, [settings.intakeCustomFields, attachedTenantForms, copy.docCategories]);

  const customFields: IntakeCustomField[] = settings.intakeCustomFields ?? [];
  const showAiUploadBox =
    optFields.documentUpload !== false && formConfig.enableAiUpload !== false;

  const [mode, setMode] = useState<'form' | 'designer'>('form');

  const toggleOptionalField = (key: keyof typeof optFields) => {
    onUpdateData((prev) => {
      const current = prev.settings.intakeOptionalFields ?? optFields;
      const curVal = key === 'documentUpload' ? current[key] !== false : Boolean(current[key]);
      return {
        ...prev,
        settings: {
          ...prev.settings,
          intakeOptionalFields: {
            ...current,
            [key]: !curVal,
          },
        },
      };
    });
  };

  const currentCount = isSchool ? data.learners.length : data.clients.length;
  const atFreeCap = settings.plan === 'free' && currentCount >= settings.freeCap;

  // Shared extra optional & custom field state
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [customValues, setCustomValues] = useState<Record<string, string>>({});
  const [prefillCrmId, setPrefillCrmId] = useState('');
  const crmPrefillRecords = useMemo(
    () => (isPublicPreview ? [] : buildCrmPrefillRecords(data)),
    [data, isPublicPreview]
  );

  type PendingUpload = {
    uploadId: string;
    fieldId: string; // 'ai_primary' or custom field id
    label: string;
    docCategory: string;
    fileName: string;
    mimeType: string;
    fileSizeBytes: number;
    dataUrl: string;
    aiSummary?: string;
    aiScanned?: boolean;
  };
  const [pendingUploads, setPendingUploads] = useState<PendingUpload[]>([]);
  const [aiScanningKey, setAiScanningKey] = useState<string | null>(null);
  const [aiBanner, setAiBanner] = useState<{
    summary: string;
    filledFields: string[];
    warnings: string[];
  } | null>(null);
  const [aiError, setAiError] = useState('');
  const [healthConsentChecked, setHealthConsentChecked] = useState(false);

  const isSalonSector = copy.categoryKey === 'salon';
  const readHashParam = (key: string): string | null => {
    try {
      const hash = window.location.hash || '';
      const qi = hash.indexOf('?');
      if (qi >= 0) {
        const val = new URLSearchParams(hash.slice(qi + 1)).get(key);
        if (val) return val;
      }
      return new URLSearchParams(window.location.search).get(key);
    } catch {
      return null;
    }
  };
  const [rentalPath, setRentalPath] = useState<'apply' | 'viewing'>(() => {
    const mode = (readHashParam('mode') || '').toLowerCase();
    return mode === 'viewing' ? 'viewing' : 'apply';
  });
  const handleSwitchRentalPath = (next: 'apply' | 'viewing') => {
    setRentalPath(next);
    try {
      const hash = window.location.hash || '';
      if (hash.startsWith('#/intake/')) {
        const [pathPart, queryPart = ''] = hash.split('?');
        const params = new URLSearchParams(queryPart);
        params.set('mode', next);
        const nextHash = `${pathPart}?${params.toString()}`;
        window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${nextHash}`);
      }
    } catch {
      // ignore
    }
  };
  const [selectedProperty, setSelectedProperty] = useState('');
  const rentalPolicy = useMemo(() => {
    const p = settings.rentalPolicy;
    return {
      screeningFeeAmount: p?.screeningFeeAmount ?? (settings.country === 'UG' ? 60000 : 250),
      screeningFeePayer: p?.screeningFeePayer ?? 'applicant',
      reusableReportDays: p?.reusableReportDays ?? 30,
      minIncomeMultiple: p?.minIncomeMultiple ?? 3,
      defaultDepositInterestRatePercent: p?.defaultDepositInterestRatePercent ?? 6.5,
      defaultTrustBankLabel: p?.defaultTrustBankLabel || `${settings.businessName} Trust Account`,
      documentRetentionMonths: p?.documentRetentionMonths ?? 12,
      qualifyingCriteria: p?.qualifyingCriteria?.length
        ? p.qualifyingCriteria
        : [
            'Valid government-issued ID or passport',
            'Verifiable income of at least 3× monthly rent (combined co-applicants welcome)',
            'Most recent payslip(s) or 3 months bank statements',
            'Clean credit check or written explanation of resolved accounts',
            'Previous landlord reference check',
          ],
    };
  }, [settings.rentalPolicy, settings.country, settings.businessName]);
  const [monthlyGrossIncome, setMonthlyGrossIncome] = useState('');
  const [employerName, setEmployerName] = useState('');
  const [occupantsCount, setOccupantsCount] = useState('1');
  const [creditCheckConsent, setCreditCheckConsent] = useState(false);
  const [draftStatus, setDraftStatus] = useState<string>('');
  const [savedDraftAvailable, setSavedDraftAvailable] = useState(false);
  const [activeDraftId, setActiveDraftId] = useState<string | null>(null);
  const [draftResumeUrl, setDraftResumeUrl] = useState('');
  const draftStorageKey = `omnigrow_intake_draft_${settings.slug || settings.businessName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
  const draftScope = `intake:${settings.slug || settings.businessName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;

  // School state
  const [learnerName, setLearnerName] = useState('');
  const [gradeClassId, setGradeClassId] = useState(data.grades[0]?.id ?? '');
  const [feePlanId, setFeePlanId] = useState(data.feePlans[0]?.id ?? '');
  const [guardianName, setGuardianName] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('');
  const [relationship, setRelationship] = useState('Mother');
  const [payerIsDifferent, setPayerIsDifferent] = useState(false);
  const [payerName, setPayerName] = useState('');
  const [payerPhone, setPayerPhone] = useState('');
  const [hasSecondGuardian, setHasSecondGuardian] = useState(false);
  const [guardian2Name, setGuardian2Name] = useState('');
  const [guardian2Phone, setGuardian2Phone] = useState('');
  const [guardian2Relationship, setGuardian2Relationship] = useState('Father');
  const [showOptional, setShowOptional] = useState(true);
  const [externalId, setExternalId] = useState('');
  const [dob, setDob] = useState('');
  const [notes, setNotes] = useState('');
  const [consentChecked, setConsentChecked] = useState(false);
  const [guardianMatchChoice, setGuardianMatchChoice] = useState<'link' | 'separate'>('link');
  const [schoolReceipt, setSchoolReceipt] = useState<{
    learner: Learner;
    guardian: Guardian;
    invoice: Invoice;
    linkedExisting: boolean;
    docRefs: string[];
  } | null>(null);

  // Booking state (single-slot, multi-day, or group)
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const effectiveServices = useMemo<OmniGrowData['services']>(() => {
    if (data.services.length > 0) return data.services;
    const rawOfferings = (data.reservationEngine as { config?: { offerings?: Array<Record<string, unknown>> } } | undefined)
      ?.config?.offerings;
    if (!Array.isArray(rawOfferings)) return [];
    return rawOfferings
      .filter((o) => o && o.active !== false)
      .map((o) => {
        const price = Number(o.price ?? 0) || 0;
        const depType = String(o.depositType ?? 'none');
        const depVal = Number(o.depositValue ?? 0) || 0;
        const depositAmount =
          depType === 'percent' ? Math.round((price * depVal) / 100) : depType === 'fixed' ? depVal : 0;
        return {
          id: String(o.id ?? ''),
          name: String(o.name ?? ''),
          durationMinutes: Number(o.durationMinutes ?? 45) || 45,
          price,
          depositAmount,
        };
      })
      .filter((s) => s.id && s.name);
  }, [data.services, data.reservationEngine]);

  const effectiveStaff = useMemo(() => {
    if (data.staff.length > 0) return data.staff;
    const rawResources = (data.reservationEngine as { config?: { resources?: Array<Record<string, unknown>> } } | undefined)
      ?.config?.resources;
    if (!Array.isArray(rawResources)) return [];
    return rawResources
      .filter((r) => r && r.active !== false)
      .map((r) => ({
        id: String(r.id ?? ''),
        name: String(r.name ?? ''),
        role: String(r.kind ?? 'Unit'),
        chairLabel: typeof r.location === 'string' && r.location.trim() ? r.location.trim() : 'Main Property',
        commissionRate: 0,
        arrangement: 'commission' as const,
        workingDays: Array.isArray(r.workingDays) && r.workingDays.length > 0
          ? r.workingDays.map(String)
          : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
        startHour: typeof r.startHour === 'string' ? r.startHour : settings.openHour || '08:00',
        endHour: typeof r.endHour === 'string' ? r.endHour : settings.closeHour || '18:00',
        clientOwner: 'salon' as const,
      }))
      .filter((st) => st.id && st.name);
  }, [data.staff, data.reservationEngine, settings.openHour, settings.closeHour]);

  const rentalUnitMeta = useMemo(() => {
    const normalizePrefix = (name: string) => name.split(/[—–-]/)[0].trim().toLowerCase();
    return effectiveServices.map((svc, idx) => {
      const prefix = normalizePrefix(svc.name);
      const matchedResource =
        effectiveStaff.find((st) => normalizePrefix(st.name) === prefix) ??
        effectiveStaff.find(
          (st) =>
            st.name.toLowerCase().includes(prefix) ||
            svc.name.toLowerCase().includes(normalizePrefix(st.name))
        ) ??
        (effectiveStaff.length === effectiveServices.length ? effectiveStaff[idx] : effectiveStaff[0]);
      const propertyName =
        (matchedResource?.chairLabel || matchedResource?.role || settings.businessName || 'Main Property').trim();
      return { service: svc, resource: matchedResource, propertyName };
    });
  }, [effectiveServices, effectiveStaff, settings.businessName]);

  const rentalPropertyOptions = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const item of rentalUnitMeta) {
      if (!seen.has(item.propertyName)) {
        seen.add(item.propertyName);
        list.push(item.propertyName);
      }
    }
    return list;
  }, [rentalUnitMeta]);

  const filteredRentalUnits = useMemo(() => {
    if (!selectedProperty) return [];
    return rentalUnitMeta.filter((item) => item.propertyName === selectedProperty);
  }, [rentalUnitMeta, selectedProperty]);

  const [serviceId, setServiceId] = useState(
    isPropertyRental ? '' : data.services[0]?.id ?? ''
  );
  const [staffId, setStaffId] = useState(
    isPropertyRental ? '' : data.staff[0]?.id ?? ''
  );
  const [bookingMode, setBookingMode] = useState<'single' | 'multi_day' | 'group'>(
    copy.isMultiDayDefault ? 'multi_day' : 'single'
  );
  const [bookingDate, setBookingDate] = useState(todayIso(1));
  const [endDate, setEndDate] = useState(todayIso(copy.isMultiDayDefault ? 2 : 1));
  const [bookingTime, setBookingTime] = useState(copy.isMultiDayDefault ? '14:00' : '10:00');
  const [partySize, setPartySize] = useState(copy.isMultiDayDefault ? 2 : 1);
  const [groupName, setGroupName] = useState('');
  const [guestNames, setGuestNames] = useState('');
  const [pricingBasis, setPricingBasis] = useState<
    'per_booking' | 'per_day' | 'per_person' | 'per_person_per_day'
  >(copy.isMultiDayDefault ? 'per_day' : 'per_booking');
  const [salonNotes, setSalonNotes] = useState('');
  const [clientMatchChoice, setClientMatchChoice] = useState<'link' | 'separate'>('link');
  const [salonReceipt, setSalonReceipt] = useState<{
    client: SalonClient;
    booking: SalonBooking;
    linkedExisting: boolean;
    docRefs: string[];
  } | null>(null);

  const [formError, setFormError] = useState('');

  const restoreAnyDraftFields = (decoded: Record<string, unknown>) => {
    // Booking / rental fields
    if (decoded.rentalPath === 'viewing' || decoded.rentalPath === 'apply') setRentalPath(decoded.rentalPath);
    if (typeof decoded.selectedProperty === 'string') setSelectedProperty(decoded.selectedProperty);
    if (typeof decoded.serviceId === 'string' && decoded.serviceId) setServiceId(decoded.serviceId);
    if (typeof decoded.bookingDate === 'string' && decoded.bookingDate) setBookingDate(decoded.bookingDate);
    if (typeof decoded.bookingTime === 'string' && decoded.bookingTime) setBookingTime(decoded.bookingTime);
    if (typeof decoded.endDate === 'string' && decoded.endDate) setEndDate(decoded.endDate);
    if (typeof decoded.partySize === 'number' && decoded.partySize >= 1) setPartySize(decoded.partySize);
    if (typeof decoded.groupName === 'string') setGroupName(decoded.groupName);
    if (typeof decoded.guestNames === 'string') setGuestNames(decoded.guestNames);
    if (typeof decoded.clientName === 'string') setClientName(decoded.clientName);
    if (typeof decoded.clientPhone === 'string') setClientPhone(decoded.clientPhone);
    if (typeof decoded.email === 'string') setEmail(decoded.email);
    if (typeof decoded.address === 'string') setAddress(decoded.address);
    if (typeof decoded.emergencyContact === 'string') setEmergencyContact(decoded.emergencyContact);
    if (typeof decoded.salonNotes === 'string') setSalonNotes(decoded.salonNotes);
    if (typeof decoded.monthlyGrossIncome === 'string') setMonthlyGrossIncome(decoded.monthlyGrossIncome);
    if (typeof decoded.employerName === 'string') setEmployerName(decoded.employerName);
    if (typeof decoded.occupantsCount === 'string') setOccupantsCount(decoded.occupantsCount);
    // School / roster fields
    if (typeof decoded.learnerName === 'string') setLearnerName(decoded.learnerName);
    if (typeof decoded.gradeClassId === 'string' && decoded.gradeClassId) setGradeClassId(decoded.gradeClassId);
    if (typeof decoded.feePlanId === 'string' && decoded.feePlanId) setFeePlanId(decoded.feePlanId);
    if (typeof decoded.guardianName === 'string') setGuardianName(decoded.guardianName);
    if (typeof decoded.guardianPhone === 'string') setGuardianPhone(decoded.guardianPhone);
    if (typeof decoded.relationship === 'string' && decoded.relationship) setRelationship(decoded.relationship);
    if (typeof decoded.externalId === 'string') setExternalId(decoded.externalId);
    if (typeof decoded.dob === 'string') setDob(decoded.dob);
    if (typeof decoded.notes === 'string') setNotes(decoded.notes);
    if (decoded.customValues && typeof decoded.customValues === 'object') {
      setCustomValues(decoded.customValues as Record<string, string>);
    }
  };

  useEffect(() => {
    const syncFromHash = () => {
      const mode = (readHashQueryParam('mode') || '').toLowerCase();
      if (mode === 'viewing' || mode === 'apply') {
        setRentalPath(mode);
      }
    };
    window.addEventListener('hashchange', syncFromHash);

    const urlDraftId = readHashQueryParam('draftId');
    if (urlDraftId) {
      const found = loadDraftById<Record<string, unknown>>(draftScope, urlDraftId);
      if (found) {
        restoreAnyDraftFields(found.data);
        setActiveDraftId(found.id);
        setDraftStatus(`Draft resumed (${found.id}${found.savedAt ? ` · ${formatDraftTime(found.savedAt)}` : ''}).`);
      }
    } else {
      const draftParam = readHashParam('draft');
      if (draftParam) {
        try {
          const normalized = draftParam.replace(/-/g, '+').replace(/_/g, '/');
          const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
          const decoded = JSON.parse(decodeURIComponent(escape(atob(padded)))) as Record<string, unknown>;
          restoreAnyDraftFields(decoded);
          setDraftStatus('Draft restored from your resume link.');
        } catch {
          // Invalid draft token — ignore safely
        }
      } else {
        const latest = loadLatestDraft<Record<string, unknown>>(draftScope);
        if (latest) {
          setActiveDraftId(latest.id);
          setSavedDraftAvailable(true);
        } else {
          try {
            if (localStorage.getItem(draftStorageKey)) {
              setSavedDraftAvailable(true);
            }
          } catch {
            // ignore
          }
        }
      }
    }
    return () => window.removeEventListener('hashchange', syncFromHash);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftScope, draftStorageKey]);

  const handleSaveUniqueIntakeDraft = () => {
    const payload = {
      v: 2,
      rentalPath,
      selectedProperty,
      serviceId,
      bookingDate,
      bookingTime,
      endDate,
      partySize,
      groupName,
      guestNames,
      clientName,
      clientPhone,
      email,
      address,
      emergencyContact,
      salonNotes,
      monthlyGrossIncome,
      employerName,
      occupantsCount,
      learnerName,
      gradeClassId,
      feePlanId,
      guardianName,
      guardianPhone,
      relationship,
      externalId,
      dob,
      notes,
      customValues,
    };
    const saved = saveUniqueDraft(
      draftScope,
      payload,
      activeDraftId,
      isPropertyRental ? { mode: rentalPath } : undefined
    );
    setActiveDraftId(saved.draftId);
    setDraftResumeUrl(saved.resumeUrl);
    setSavedDraftAvailable(false);
    navigator.clipboard?.writeText(saved.resumeUrl).catch(() => {});
    setDraftStatus(
      `Draft saved (${saved.draftId})${saved.storageKind === 'session' ? ' in session state' : ' on this device'}.`
    );
    onNotify('Draft saved. Unique resume link copied to clipboard.');
  };

  const handleResumeLocalIntakeDraft = () => {
    if (activeDraftId) {
      const found = loadDraftById<Record<string, unknown>>(draftScope, activeDraftId);
      if (found) {
        restoreAnyDraftFields(found.data);
        setDraftStatus(`Draft resumed (${found.id} · ${formatDraftTime(found.savedAt)}).`);
        setSavedDraftAvailable(false);
        return;
      }
    }
    try {
      const raw = localStorage.getItem(draftStorageKey);
      if (!raw) return;
      restoreAnyDraftFields(JSON.parse(raw) as Record<string, unknown>);
      setDraftStatus('Draft restored.');
      setSavedDraftAvailable(false);
    } catch {
      setDraftStatus('Could not restore draft.');
    }
  };

  const handleClearIntakeDraft = () => {
    deleteDraft(draftScope, activeDraftId);
    try {
      localStorage.removeItem(draftStorageKey);
    } catch {
      // ignore
    }
    setActiveDraftId(null);
    setDraftResumeUrl('');
    setSavedDraftAvailable(false);
    setDraftStatus('');
  };

  const applyCrmPrefill = (recordId: string) => {
    setPrefillCrmId(recordId);
    if (!recordId) return;
    const rec: CrmPrefillRecord | undefined = crmPrefillRecords.find((r) => r.id === recordId);
    if (!rec) return;
    if (isSchool) {
      if (rec.kind === 'learner') {
        setLearnerName(rec.fullName);
        if (rec.dateOfBirth) setDob(rec.dateOfBirth);
        if (rec.externalId) setExternalId(rec.externalId);
        if (rec.phone) setGuardianPhone(rec.phone);
        if (rec.notes) setNotes(rec.notes);
        if (rec.relationship) setRelationship(rec.relationship);
      } else {
        setGuardianName(rec.fullName);
        if (rec.phone) setGuardianPhone(rec.phone);
        if (rec.relationship) setRelationship(rec.relationship);
        if (rec.notes) setNotes(rec.notes);
      }
    } else {
      setClientName(rec.fullName);
      if (rec.phone) setClientPhone(rec.phone);
      if (rec.notes) setSalonNotes(rec.notes);
    }
    if (rec.email) setEmail(rec.email);
    if (rec.address) setAddress(rec.address);
    if (rec.emergencyContact) setEmergencyContact(rec.emergencyContact);
    const nextCustom: Record<string, string> = {};
    for (const f of allConfiguredFields) {
      if (f.type === 'file') continue;
      const matched = matchFieldValue(f.label, f.type, rec);
      if (matched) nextCustom[f.id] = matched;
    }
    if (Object.keys(nextCustom).length > 0) {
      setCustomValues((prev) => ({ ...prev, ...nextCustom }));
    }
    onNotify(`Pre-filled details for ${rec.fullName}. Review before submitting.`);
  };

  const renderCrmPrefillBar = () => {
    if (isPublicPreview || crmPrefillRecords.length === 0) return null;
    return (
      <div className="flex flex-wrap items-center gap-2 px-3.5 py-2.5 rounded-lg bg-[#F7F8FA] border border-[#E4E7EC] text-xs">
        <span className="font-semibold text-[#0F172A]">Pre-fill from CRM:</span>
        <select
          value={prefillCrmId}
          onChange={(e) => applyCrmPrefill(e.target.value)}
          aria-label="Pre-fill form from CRM record"
          className="h-8 px-2.5 rounded-lg border border-[#D0D5DD] bg-white text-xs text-[#0F172A] min-w-[210px] max-w-full"
        >
          <option value="">Choose a contact…</option>
          {crmPrefillRecords.map((rec) => (
            <option key={rec.id} value={rec.id}>
              {rec.fullName} ({rec.kind}) — {rec.subtitle}
            </option>
          ))}
        </select>
        {prefillCrmId && (
          <button
            type="button"
            onClick={() => setPrefillCrmId('')}
            className="text-[#64748B] hover:text-[#0F172A] cursor-pointer"
          >
            Clear selection
          </button>
        )}
      </div>
    );
  };

  const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
  const ALLOWED_UPLOAD_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);

  const MAX_MULTI_UPLOADS = 10;

  const inferDocCategory = (fileName: string, fallback: string): string => {
    if (!isPropertyRental) return fallback;
    const low = fileName.toLowerCase();
    if (/payslip|salary|payroll|irp5/.test(low)) return 'Payslip';
    if (/bank|statement|fnb|capitec|absa|nedbank|standard|stanbic/.test(low)) return 'Bank Statement';
    if (/address|utility|water|electric|rates|municipal/.test(low)) return 'Proof of Address';
    if (/ref|landlord/.test(low)) return 'Landlord Reference';
    if (/lease|agreement|contract/.test(low)) return 'Lease Agreement';
    if (/inspect|snag|meter|photo/.test(low)) return 'Inspection Photo';
    if (/id|passport|license|licence|permit/.test(low)) return 'ID / Passport';
    return fallback;
  };

  const readFileUpload = (
    file: File | undefined,
    fieldId: string,
    label: string,
    docCategory: string,
    autoScan: boolean
  ) => {
    if (!file) return;
    setAiError('');
    if (!ALLOWED_UPLOAD_TYPES.has(file.type)) {
      setAiError('Upload a JPG, PNG, WebP image, or PDF document.');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setAiError('File exceeds the 10 MB upload limit.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result ?? '');
      const isMultiSlot = fieldId === 'ai_primary' || fieldId.startsWith('rental_slot_');
      const uploadId = isMultiSlot ? uid('up') : fieldId;
      const next: PendingUpload = {
        uploadId,
        fieldId,
        label,
        docCategory: fieldId.startsWith('rental_slot_') ? docCategory : inferDocCategory(file.name, docCategory),
        fileName: file.name,
        mimeType: file.type,
        fileSizeBytes: file.size,
        dataUrl,
      };
      setPendingUploads((prev) => {
        if (isMultiSlot) {
          const totalMultiCount = prev.filter(
            (u) => u.fieldId === 'ai_primary' || u.fieldId.startsWith('rental_slot_')
          ).length;
          if (totalMultiCount >= MAX_MULTI_UPLOADS) {
            setAiError(`You can upload up to ${MAX_MULTI_UPLOADS} documents per submission.`);
            return prev;
          }
          return [...prev, next];
        }
        return [...prev.filter((u) => u.fieldId !== fieldId), next];
      });
      if (!isMultiSlot) {
        setCustomValues((prev) => ({ ...prev, [fieldId]: file.name }));
      }
      if (autoScan && healthConsentChecked) {
        void runAiScanOnUpload(next, true);
      }
    };
    reader.readAsDataURL(file);
  };

  const readMultipleUploads = (
    fileList: FileList | null,
    fieldId: string,
    label: string,
    docCategory: string,
    autoScanFirst: boolean
  ) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    const isMultiSlot = fieldId === 'ai_primary' || fieldId.startsWith('rental_slot_');
    const currentCount = isMultiSlot
      ? pendingUploads.filter((u) => u.fieldId === 'ai_primary' || u.fieldId.startsWith('rental_slot_')).length
      : pendingUploads.filter((u) => u.fieldId === fieldId).length;
    const remaining = MAX_MULTI_UPLOADS - currentCount;
    if (remaining <= 0) {
      setAiError(`Maximum of ${MAX_MULTI_UPLOADS} documents reached. Remove a file to add another.`);
      return;
    }
    if (files.length > remaining) {
      setAiError(`Only the first ${remaining} file(s) were added (max ${MAX_MULTI_UPLOADS} documents).`);
    }
    files.slice(0, remaining).forEach((f, idx) => {
      readFileUpload(f, fieldId, label, docCategory, autoScanFirst && idx === 0);
    });
  };

  const runAiScanOnUpload = async (upload: PendingUpload, consentGiven = healthConsentChecked) => {
    if (!consentGiven) {
      setAiError('Please tick the document consent box before scanning with AI.');
      return;
    }
    setAiScanningKey(upload.uploadId);
    setAiError('');
    try {
      const base64Data = upload.dataUrl.split(',')[1] ?? '';
      const hint: OcrDocumentKind = isSchool
        ? upload.docCategory.toLowerCase().includes('report')
          ? 'report_card'
          : upload.docCategory.toLowerCase().includes('id')
          ? 'id_document'
          : 'auto'
        : copy.aiUploadHint;

      const authToken = getAuthToken();
      const resp = await fetch('/api/ocr-scan', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({
          mimeType: upload.mimeType,
          base64Data,
          documentHint: hint,
          sector: settings.sector,
          country: settings.country,
          aiConsent: true,
        }),
      });
      const payload = (await resp.json().catch(() => ({}))) as {
        result?: OcrExtractionResult;
        error?: string;
      };
      if (!resp.ok || !payload.result) {
        setAiError(payload.error || 'Could not extract fields from this document.');
        return;
      }
      const r = payload.result;
      const filled: string[] = [];

      if (isSchool) {
        if (r.personName && !learnerName) {
          setLearnerName(r.personName);
          filled.push('Learner name');
        }
        if (r.guardianOrEmergencyName && !guardianName) {
          setGuardianName(r.guardianOrEmergencyName);
          filled.push('Guardian name');
        }
        if (r.phone && !guardianPhone) {
          setGuardianPhone(r.phone);
          filled.push('Phone');
        }
        if (r.dateOfBirth && !dob) {
          setDob(r.dateOfBirth);
          filled.push('Date of birth');
        }
        if (r.idOrRefNumber && !externalId) {
          setExternalId(r.idOrRefNumber);
          filled.push('ID / Ref');
        }
        const extraParts = [
          r.gradeOrClass ? `Prev class: ${r.gradeOrClass}` : '',
          r.allergiesOrNotes ? r.allergiesOrNotes : '',
        ].filter(Boolean);
        if (extraParts.length > 0) {
          setNotes((prev) => (prev ? `${prev} | ${extraParts.join(' · ')}` : extraParts.join(' · ')));
          filled.push('Notes');
        }
      } else {
        if (r.personName && !clientName) {
          setClientName(r.personName);
          filled.push(`${copy.customerLabel} name`);
        }
        if (r.phone && !clientPhone) {
          setClientPhone(r.phone);
          filled.push('Phone');
        }
        if (r.idOrRefNumber) {
          setSalonNotes((prev) =>
            prev ? `${prev} | ID/Ref: ${r.idOrRefNumber}` : `ID/Ref: ${r.idOrRefNumber}`
          );
          filled.push('ID / Ref');
        }
        const extraParts = [
          r.serviceOrTreatment ? `Requested: ${r.serviceOrTreatment}` : '',
          r.allergiesOrNotes ? `Notes: ${r.allergiesOrNotes}` : '',
          r.consentSigned ? 'Consent signed' : '',
        ].filter(Boolean);
        if (extraParts.length > 0) {
          setSalonNotes((prev) => (prev ? `${prev} | ${extraParts.join(' · ')}` : extraParts.join(' · ')));
          filled.push('Notes');
        }
      }

      setPendingUploads((prev) =>
        prev.map((u) =>
          u.uploadId === upload.uploadId
            ? { ...u, aiScanned: true, aiSummary: r.summary }
            : u
        )
      );
      setAiBanner({
        summary: r.summary || 'Document scanned successfully.',
        filledFields: filled,
        warnings: r.warnings ?? [],
      });
      onNotify(
        filled.length > 0
          ? `AI auto-filled ${filled.join(', ')}. Verify before submitting.`
          : 'Document scanned and ready to archive with this submission.'
      );
    } catch {
      setAiError('Could not reach the AI scanner. Your file is still attached for submission.');
    } finally {
      setAiScanningKey(null);
    }
  };

  const buildDocRecordsFromUploads = (
    existingDocs: DigitisedDocRecord[],
    linkedName: string,
    linkedPhone: string
  ): DigitisedDocRecord[] => {
    const startNum = 100 + existingDocs.length;
    return pendingUploads.map((up, idx) => {
      const canPreview = up.mimeType.startsWith('image/') && up.dataUrl.length <= 280_000;
      const isWaiver = up.docCategory.toLowerCase().includes('waiver') || up.docCategory.toLowerCase().includes('consent');
      const isMedia = up.docCategory.toLowerCase().includes('photo');
      return {
        id: uid('doc'),
        referenceCode: `DOC-${startNum + idx + 1}`,
        title: `${up.label} — ${linkedName}`,
        category: up.docCategory,
        linkedName,
        linkedPhone,
        sourceFormat: up.mimeType.startsWith('image/') ? 'Phone photo' : 'PDF upload',
        recommendedTool: isWaiver ? 'DocuSeal' : isMedia ? 'Pydio Cells' : 'Papermerge',
        status: up.aiScanned ? 'ocr_indexed' : 'to_scan',
        retentionNote: `Uploaded via intake form (${profile.privacyLaw}). Restricted access: authorized staff only.`,
        accessScope: 'staff_restricted',
        fileName: up.fileName,
        mimeType: up.mimeType,
        fileSizeBytes: up.fileSizeBytes,
        previewDataUrl: canPreview ? up.dataUrl : undefined,
        extractedSummary: up.aiSummary,
        createdAt: todayIso(0),
      };
    });
  };

  const selectedServiceForScope = data.services.find((s) => s.id === serviceId) ?? data.services[0];
  const selectedStaffForScope = data.staff.find((st) => st.id === staffId) ?? data.staff[0];
  const activeBookingExtraFields = useMemo(
    () =>
      isSchool
        ? allConfiguredFields
        : allConfiguredFields.filter((f) =>
            doesFieldApplyToSelection(f, selectedServiceForScope?.id, selectedStaffForScope?.id)
          ),
    [isSchool, allConfiguredFields, selectedServiceForScope?.id, selectedStaffForScope?.id]
  );

  const formatCustomAnswersText = (): string => {
    const parts: string[] = [];
    if (optFields.email && email.trim()) parts.push(`Email: ${email.trim()}`);
    if (optFields.address && address.trim()) parts.push(`Address: ${address.trim()}`);
    if (optFields.emergencyContact && emergencyContact.trim()) {
      parts.push(`Emergency: ${emergencyContact.trim()}`);
    }
    for (const f of activeBookingExtraFields) {
      const val = customValues[f.id];
      if (val && val.trim() && !f.sensitive) {
        parts.push(`${f.label}: ${val.trim()}`);
      }
    }
    return parts.join(' | ');
  };

  const validateRequiredCustomFields = (): string | null => {
    for (const f of activeBookingExtraFields) {
      if (!f.required) continue;
      if (f.type === 'checkbox' && customValues[f.id] !== 'Yes') {
        return `Please tick "${f.label}".`;
      }
      if (f.type === 'file' && !pendingUploads.some((u) => u.fieldId === f.id)) {
        return `Please upload a file for "${f.label}".`;
      }
      if (f.type !== 'checkbox' && f.type !== 'file' && !(customValues[f.id] ?? '').trim()) {
        return `Please complete "${f.label}".`;
      }
    }
    return null;
  };

  // Duplicate detection on normalized phone (never silent merge!)
  const matchingGuardians = useMemo(() => {
    if (isPublicPreview) return [];
    const norm = normalizePhone(guardianPhone, profile.phoneCountryCode);
    if (!norm || norm.length < 8) return [];
    return data.guardians.filter((g) => g.normalizedPhone === norm);
  }, [isPublicPreview, guardianPhone, data.guardians, profile.phoneCountryCode]);

  const matchingClients = useMemo(() => {
    if (isPublicPreview) return [];
    const norm = normalizePhone(clientPhone, profile.phoneCountryCode);
    if (!norm || norm.length < 8) return [];
    return data.clients.filter((c) => c.normalizedPhone === norm);
  }, [isPublicPreview, clientPhone, data.clients, profile.phoneCountryCode]);

  const selectedService = isPropertyRental
    ? effectiveServices.find((s) => s.id === serviceId)
    : data.services.find((s) => s.id === serviceId) ?? data.services[0];
  const isAnyStylist = !isSchool && !isPropertyRental && staffId === ANY_STYLIST_ID && effectiveStaff.length > 0;
  const selectedStaff = isPropertyRental
    ? rentalUnitMeta.find((m) => m.service.id === serviceId)?.resource ??
      effectiveStaff.find((st) => st.id === staffId) ??
      effectiveStaff[0]
    : isAnyStylist
    ? undefined
    : data.staff.find((st) => st.id === staffId) ?? data.staff[0];
  const isOnlinePaymentActive = Boolean(
    settings.payments?.gatewayStatus?.yoco ||
      settings.payments?.gatewayStatus?.payfast ||
      settings.payments?.gatewayStatus?.pawapay
  );
  const selectedGrade = data.grades.find((g) => g.id === gradeClassId) ?? data.grades[0];
  const selectedPlan = data.feePlans.find((fp) => fp.id === feePlanId) ?? data.feePlans[0];

  const getDaySlotAvailability = useMemo(() => {
    const serviceDurById = new Map<string, number>();
    for (const s of data.services) {
      serviceDurById.set(s.id, s.durationMinutes || 60);
    }
    const defaultOpenMin = slotToMinutes(settings.openHour || '08:30');
    const defaultCloseMin = slotToMinutes(settings.closeHour || '17:30');

    const computeForStaff = (
      targetDate: string,
      member: (typeof data.staff)[number],
      durationMin: number
    ) => {
      const d = new Date(`${targetDate}T00:00:00`);
      const dayShort = Number.isNaN(d.getTime()) ? '' : WEEKDAY_SHORT[d.getDay()];
      const working = member.workingDays ?? [];
      const isOffDay = Boolean(dayShort && working.length > 0 && !working.includes(dayShort));
      const openMin = member.startHour ? slotToMinutes(member.startHour) : defaultOpenMin;
      const closeMin = member.endHour ? slotToMinutes(member.endHour) : defaultCloseMin;
      const dayBookings = data.bookings.filter(
        (b) =>
          b.staffId === member.id &&
          dateRangesOverlap(b.date, b.endDate, targetDate, targetDate) &&
          bookingBlocksCalendar(b, holdPolicy)
      );
      const dur = Math.max(30, durationMin);
      const fittingTimes = TIME_SLOTS.filter((time) => {
        const start = slotToMinutes(time);
        return start >= openMin && start + dur <= closeMin;
      });
      const slots = fittingTimes.map((time) => {
        const start = slotToMinutes(time);
        const end = start + dur;
        const exact = dayBookings.find((b) => b.time === time);
        if (exact) {
          return {
            time,
            available: false,
            reason: 'booked' as const,
            conflictLabel: exact.serviceName,
            staffId: member.id,
          };
        }
        const overlap = dayBookings.find((b) => {
          const bStart = slotToMinutes(b.time);
          const bDur = serviceDurById.get(b.serviceId) ?? 60;
          const bEnd = bStart + bDur;
          return start < bEnd && end > bStart;
        });
        if (overlap) {
          return {
            time,
            available: false,
            reason: 'overlap' as const,
            conflictLabel: `${overlap.time} booking`,
            staffId: member.id,
          };
        }
        return {
          time,
          available: !isOffDay,
          reason: isOffDay ? ('off_day' as const) : null,
          conflictLabel: undefined as string | undefined,
          staffId: member.id,
        };
      });
      return { isOffDay, dayShort, slots };
    };

    return (
      targetDate: string,
      staffMember: (typeof data.staff)[number] | undefined,
      durationMin: number,
      anyMode = false
    ) => {
      const d = new Date(`${targetDate}T00:00:00`);
      const dayShort = Number.isNaN(d.getTime()) ? '' : WEEKDAY_SHORT[d.getDay()];
      const holiday = isHolidayClosed(settings, targetDate);
      if (holiday.closed) {
        return {
          isOffDay: true,
          isHoliday: true,
          holidayName: holiday.holidayName,
          dayShort,
          slots: [] as Array<{
            time: string;
            available: boolean;
            reason: 'booked' | 'overlap' | 'off_day' | null;
            conflictLabel?: string;
            staffId?: string;
          }>,
        };
      }

      if (anyMode && data.staff.length > 0) {
        const perStaff = data.staff.map((m) => computeForStaff(targetDate, m, durationMin));
        const allTimes = TIME_SLOTS.filter((t) => perStaff.some((ps) => ps.slots.some((s) => s.time === t)));
        const merged = allTimes.map((time) => {
          const openMatch = perStaff
            .map((ps) => ps.slots.find((s) => s.time === time))
            .find((s) => s?.available);
          if (openMatch) return openMatch;
          return {
            time,
            available: false,
            reason: 'booked' as const,
            conflictLabel: 'All staff booked',
            staffId: undefined,
          };
        });
        const allOff = perStaff.every((ps) => ps.isOffDay);
        return {
          isOffDay: allOff,
          isHoliday: false,
          holidayName: holiday.holidayName,
          dayShort,
          slots: merged,
        };
      }

      if (!staffMember || !targetDate) {
        const dur = Math.max(30, durationMin);
        const fittingTimes = TIME_SLOTS.filter((time) => {
          const start = slotToMinutes(time);
          return start >= defaultOpenMin && start + dur <= defaultCloseMin;
        });
        return {
          isOffDay: false,
          isHoliday: false,
          holidayName: holiday.holidayName,
          dayShort,
          slots: fittingTimes.map((time) => ({
            time,
            available: true,
            reason: null as 'booked' | 'overlap' | 'off_day' | null,
            conflictLabel: undefined as string | undefined,
            staffId: undefined as string | undefined,
          })),
        };
      }

      const res = computeForStaff(targetDate, staffMember, durationMin);
      return { ...res, isHoliday: false, holidayName: holiday.holidayName };
    };
  }, [data.bookings, data.services, data.staff, holdPolicy, settings]);

  const activeDuration = selectedService?.durationMinutes ?? 60;

  const dayAvailability = useMemo(
    () => getDaySlotAvailability(bookingDate, selectedStaff, activeDuration, isAnyStylist),
    [getDaySlotAvailability, bookingDate, selectedStaff, activeDuration, isAnyStylist]
  );

  const openSlots = useMemo(
    () => dayAvailability.slots.filter((s) => s.available),
    [dayAvailability]
  );

  const nextOpenDay = useMemo(() => {
    if (isSchool || (!selectedStaff && !isAnyStylist) || !bookingDate) return null;
    if (!dayAvailability.isOffDay && openSlots.length > 0) return null;
    for (let offset = 1; offset <= 21; offset += 1) {
      const candidate = addDaysIso(bookingDate, offset);
      const info = getDaySlotAvailability(candidate, selectedStaff, activeDuration, isAnyStylist);
      const free = info.slots.filter((s) => s.available);
      if (!info.isOffDay && free.length > 0) {
        return { date: candidate, dayShort: info.dayShort, count: free.length, firstTime: free[0].time };
      }
    }
    return null;
  }, [isSchool, selectedStaff, isAnyStylist, bookingDate, dayAvailability.isOffDay, openSlots.length, getDaySlotAvailability, activeDuration]);

  // Auto-advance initial closed/holiday date to the next open date so customers land on bookable slots
  const userPickedDateRef = useRef(false);
  useEffect(() => {
    if (isSchool || bookingMode === 'multi_day' || userPickedDateRef.current) return;
    if ((dayAvailability.isOffDay || openSlots.length === 0) && nextOpenDay) {
      setBookingDate(nextOpenDay.date);
      setBookingTime(nextOpenDay.firstTime);
    }
  }, [isSchool, bookingMode, dayAvailability.isOffDay, openSlots.length, nextOpenDay]);

  // Keep bookingTime aligned with available slots on open days
  useEffect(() => {
    if (isSchool || bookingMode === 'multi_day') return;
    if (dayAvailability.isOffDay || openSlots.length === 0) return;
    if (!openSlots.some((s) => s.time === bookingTime)) {
      setBookingTime(openSlots[0].time);
    }
  }, [isSchool, bookingMode, dayAvailability.isOffDay, openSlots, bookingTime]);

  const supportsMultiDayOrGroup = useMemo(() => {
    if (copy.isMultiDayDefault) return true;
    if (!selectedService) return false;
    return (
      selectedService.fulfillmentKind === 'event' ||
      Boolean(selectedService.defaultBoardBasis || selectedService.defaultItinerary)
    );
  }, [copy.isMultiDayDefault, selectedService]);

  useEffect(() => {
    if (!supportsMultiDayOrGroup && bookingMode !== 'single') {
      setBookingMode('single');
    }
  }, [supportsMultiDayOrGroup, bookingMode]);

  // Keep endDate valid when bookingDate moves forward
  const effectiveEndDate =
    bookingMode === 'multi_day'
      ? endDate >= bookingDate
        ? endDate
        : bookingDate
      : bookingDate;
  const durationDays =
    bookingMode === 'multi_day' ? diffDaysInclusive(bookingDate, effectiveEndDate) : 1;
  const effectivePartySize = Math.max(1, partySize);

  const unitPrice = selectedService?.price ?? 0;
  const computedTotalPrice = useMemo(() => {
    if (!selectedService) return 0;
    const days = bookingMode === 'multi_day' ? durationDays : 1;
    const pax = effectivePartySize;
    switch (pricingBasis) {
      case 'per_day':
        return Math.round(unitPrice * days * 100) / 100;
      case 'per_person':
        return Math.round(unitPrice * pax * 100) / 100;
      case 'per_person_per_day':
        return Math.round(unitPrice * pax * days * 100) / 100;
      default:
        return Math.round(unitPrice * 100) / 100;
    }
  }, [selectedService, unitPrice, bookingMode, durationDays, effectivePartySize, pricingBasis]);

  const computedDepositAmount = useMemo(() => {
    if (!settings.requireDeposit || !selectedService) return 0;
    if (selectedService.price <= 0) return selectedService.depositAmount;
    const ratio = selectedService.depositAmount / selectedService.price;
    if (ratio > 0 && ratio <= 1) {
      return Math.round(computedTotalPrice * ratio);
    }
    return selectedService.depositAmount;
  }, [settings.requireDeposit, selectedService, computedTotalPrice]);

  const multiDayConflict = useMemo(() => {
    if (isSchool || bookingMode !== 'multi_day' || !selectedStaff) return null;
    return (
      data.bookings.find(
        (b) =>
          b.staffId === selectedStaff.id &&
          bookingBlocksCalendar(b, holdPolicy) &&
          dateRangesOverlap(b.date, b.endDate, bookingDate, effectiveEndDate)
      ) ?? null
    );
  }, [isSchool, bookingMode, selectedStaff, data.bookings, bookingDate, effectiveEndDate, holdPolicy]);

  // Automatically pick the first open slot instead of showing a conflict error on load
  useEffect(() => {
    if (isSchool || bookingMode === 'multi_day') return;
    if (openSlots.length === 0) return;
    if (!openSlots.some((s) => s.time === bookingTime)) {
      setBookingTime(openSlots[0].time);
    }
  }, [isSchool, bookingMode, openSlots, bookingTime]);

  const slotConflict = useMemo(() => {
    if (isSchool || bookingMode === 'multi_day' || !selectedStaff) return null;
    const match = dayAvailability.slots.find((s) => s.time === bookingTime);
    if (match && !match.available && match.reason !== 'off_day') {
      return (
        data.bookings.find(
          (b) =>
            b.staffId === selectedStaff.id &&
            dateRangesOverlap(b.date, b.endDate, bookingDate, bookingDate) &&
            bookingBlocksCalendar(b, holdPolicy)
        ) ?? null
      );
    }
    return null;
  }, [isSchool, bookingMode, selectedStaff, dayAvailability, bookingTime, data.bookings, bookingDate, holdPolicy]);

  const handleSchoolSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (atFreeCap) {
      setFormError(`You have reached the Free plan cap of ${settings.freeCap} learners. Upgrade or activate a 3-month pilot to enrol more.`);
      return;
    }
    if (!learnerName.trim()) {
      setFormError('Enter the learner’s full name.');
      return;
    }
    if (!guardianName.trim()) {
      setFormError('Enter the guardian’s full name.');
      return;
    }
    const normPhone = normalizePhone(guardianPhone, profile.phoneCountryCode);
    if (normPhone.length < 8) {
      setFormError('Enter a valid guardian WhatsApp or phone number.');
      return;
    }
    if (!selectedGrade || !selectedPlan) {
      setFormError('Configure at least one grade/class and fee plan in Setup first.');
      return;
    }
    if (payerIsDifferent && !payerName.trim()) {
      setFormError('Enter the name of the person paying fees, or mark same as guardian.');
      return;
    }
    if (!consentChecked) {
      setFormError(`Please confirm ${profile.privacyLaw} guardian consent before submitting.`);
      return;
    }
    const customErr = validateRequiredCustomFields();
    if (customErr) {
      setFormError(customErr);
      return;
    }

    setFormError('');
    const existingGuardian = matchingGuardians[0];
    const linkExisting = Boolean(existingGuardian && guardianMatchChoice === 'link');

    const nowIso = new Date().toISOString();
    const effectiveGuardianEmail = optFields.email ? email.trim() || undefined : undefined;
    const guardian: Guardian = linkExisting
      ? {
          ...existingGuardian,
          email: effectiveGuardianEmail || existingGuardian.email,
          portalAccessCode: existingGuardian.portalAccessCode || generatePortalAccessCode(),
          portalInviteSentAt: nowIso,
          portalInviteChannel: (effectiveGuardianEmail || existingGuardian.email) ? 'email' : 'whatsapp',
        }
      : {
          id: uid('grd'),
          fullName: guardianName.trim(),
          phone: guardianPhone.trim(),
          normalizedPhone: normPhone,
          relationship,
          email: effectiveGuardianEmail,
          portalAccessCode: generatePortalAccessCode(),
          portalInviteSentAt: nowIso,
          portalInviteChannel: effectiveGuardianEmail ? 'email' : 'whatsapp',
          createdAt: todayIso(0),
        };

    const effectivePayerName = payerIsDifferent ? payerName.trim() : guardian.fullName;
    const effectivePayerPhone = payerIsDifferent
      ? payerPhone.trim() || guardian.phone
      : guardian.phone;

    const existingDocs = data.docs ?? createDefaultDocs(settings.sector, settings.country);
    const newDocs = buildDocRecordsFromUploads(existingDocs, learnerName.trim(), guardian.phone);
    const docRefs = newDocs.map((d) => d.referenceCode);
    const extraNotes = formatCustomAnswersText();
    const combinedNotes = [optFields.notes ? notes.trim() : '', extraNotes]
      .filter(Boolean)
      .join(' | ');

    const secondGuardian: Guardian | null =
      hasSecondGuardian && guardian2Name.trim() && guardian2Phone.trim()
        ? {
            id: uid('grd'),
            fullName: guardian2Name.trim(),
            phone: guardian2Phone.trim(),
            normalizedPhone: normalizePhone(guardian2Phone, profile.phoneCountryCode),
            relationship: guardian2Relationship,
            portalAccessCode: generatePortalAccessCode(),
            createdAt: todayIso(0),
          }
        : null;

    const learner: Learner = {
      id: uid('lrn'),
      fullName: learnerName.trim(),
      externalId: optFields.externalId ? externalId.trim() || undefined : undefined,
      dateOfBirth: optFields.dob ? dob.trim() || undefined : undefined,
      stage: 'applied',
      guardianIds: secondGuardian ? [guardian.id, secondGuardian.id] : [guardian.id],
      payerGuardianId: payerIsDifferent ? undefined : guardian.id,
      payerName: effectivePayerName,
      payerPhone: effectivePayerPhone,
      consentCaptured: true,
      consentLaw: profile.privacyLaw,
      consentTimestamp: new Date().toISOString(),
      email: optFields.email ? email.trim() || undefined : undefined,
      address: optFields.address ? address.trim() || undefined : undefined,
      emergencyContact: optFields.emergencyContact ? emergencyContact.trim() || undefined : undefined,
      customFields: Object.keys(customValues).length > 0 ? { ...customValues } : undefined,
      attachedDocRefs: docRefs.length > 0 ? docRefs : undefined,
      notes: combinedNotes || undefined,
      schoolMeta: {
        admissions: {
          step: newDocs.length > 0 ? 'application_docs' : 'enquiry',
          applicationFeeStatus: 'not_due',
          decision: 'pending',
          depositPaid: false,
          updatedAt: nowIso,
        },
        feePolicy: {
          preferredMethod: 'eft',
          allowAutoBlockReports: false,
          allowAutoBlockClasses: false,
        },
      },
      createdAt: todayIso(0),
    };

    const enrolment: Enrolment = {
      id: uid('enr'),
      learnerId: learner.id,
      year: settings.currentYear,
      term: settings.currentTerm,
      gradeClassId: selectedGrade.id,
      gradeLabel: selectedGrade.className,
      feePlanId: selectedPlan.id,
      feePlanName: selectedPlan.name,
      feeAmount: selectedPlan.amount,
      status: 'pending',
      createdAt: todayIso(0),
    };

    const planCadence = selectedPlan.cadence ?? 'term';
    const invoice: Invoice = {
      id: uid('inv'),
      invoiceNumber: nextInvoiceNumber(data.invoices, settings.currentYear),
      learnerId: learner.id,
      enrolmentId: enrolment.id,
      payerName: effectivePayerName,
      payerPhone: effectivePayerPhone,
      description: `${settings.currentTerm} ${planCadence === 'month' ? 'monthly fee' : 'fees'} — ${selectedGrade.className} (${selectedPlan.name})`,
      term: settings.currentTerm,
      cadence: planCadence,
      year: settings.currentYear,
      amountDue: selectedPlan.amount,
      dueDate: todayIso(14),
      status: 'draft',
      payments: [],
      createdAt: todayIso(0),
    };

    onUpdateData((prev) => ({
      ...prev,
      guardians: (() => {
        const base = linkExisting
          ? prev.guardians.map((g) => (g.id === guardian.id ? guardian : g))
          : [guardian, ...prev.guardians];
        return secondGuardian ? [secondGuardian, ...base] : base;
      })(),
      learners: [learner, ...prev.learners],
      enrolments: [enrolment, ...prev.enrolments],
      invoices: [invoice, ...prev.invoices],
      docs:
        newDocs.length > 0
          ? [...newDocs, ...(prev.docs ?? createDefaultDocs(prev.settings.sector, prev.settings.country))]
          : prev.docs,
    }));

    setSchoolReceipt({ learner, guardian, invoice, linkedExisting: linkExisting, docRefs });
    handleClearIntakeDraft();
    onNotify(
      isPublicPreview
        ? `Enrolment received for ${learner.fullName}. Your ${copy.portalName.toLowerCase()} login details are ready below.`
        : `Enrolment saved: ${learner.fullName}, draft ${invoice.invoiceNumber}. Portal login code ready${
            docRefs.length > 0 ? `, + ${docRefs.length} linked doc(s)` : ''
          }.`
    );
  };

  const handleSalonSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const existingClient = matchingClients[0];
    const linkExisting = Boolean(existingClient && clientMatchChoice === 'link');

    if (!linkExisting && atFreeCap) {
      setFormError(`You have reached the Free plan cap of ${settings.freeCap} ${copy.customerLabelPlural.toLowerCase()}. Upgrade or activate a 3-month pilot to add more.`);
      return;
    }
    if (!clientName.trim()) {
      setFormError(`Enter the ${copy.customerLabel.toLowerCase()}’s name.`);
      return;
    }
    const normPhone = normalizePhone(clientPhone, profile.phoneCountryCode);
    const trimmedEmail = email.trim();
    const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail);
    if (isPropertyRental) {
      if (effectiveServices.length === 0) {
        setFormError('No vacant units are currently available.');
        return;
      }
      if (!selectedService) {
        setFormError('Select a property and vacant unit to continue.');
        return;
      }
      if (trimmedEmail && !emailValid) {
        setFormError('Enter a valid email address so we can send receipts and decisions.');
        return;
      }
      if (!emailValid && normPhone.length < 8) {
        setFormError('Enter a valid email address or mobile number so we can send receipts and decisions.');
        return;
      }
    } else if (normPhone.length < 8) {
      setFormError(`Enter a valid ${copy.customerLabel.toLowerCase()} WhatsApp or phone number.`);
      return;
    }
    const assignedStaff = isAnyStylist
      ? (() => {
          const match = dayAvailability.slots.find((s) => s.time === bookingTime && s.available);
          if (match?.staffId) {
            return effectiveStaff.find((st) => st.id === match.staffId) ?? effectiveStaff[0];
          }
          return effectiveStaff[0];
        })()
      : selectedStaff;
    if (!selectedService || !assignedStaff) {
      setFormError(
        isPropertyRental
          ? 'No vacant units are currently available. Add units in Setup first.'
          : `Add at least one ${copy.offeringLabel.toLowerCase()} and ${copy.resourceLabel.toLowerCase()} in Setup first.`
      );
      return;
    }
    const isRentalApplyMode = isPropertyRental && rentalPath === 'apply';
    const isRentalViewingMode = isPropertyRental && rentalPath === 'viewing';
    const holidayCheck = isHolidayClosed(settings, bookingDate);
    if (!isRentalApplyMode && holidayCheck.closed) {
      setFormError(
        `Closed on ${bookingDate} for ${holidayCheck.holidayName || 'a public holiday'}. Please choose another date.`
      );
      return;
    }
    if (bookingMode === 'multi_day' && effectiveEndDate < bookingDate) {
      setFormError(`${copy.endDateLabel} must be on or after ${copy.startDateLabel.toLowerCase()}.`);
      return;
    }
    if (bookingMode === 'multi_day' && multiDayConflict) {
      setFormError(
        `${assignedStaff.name} already has a booking overlapping ${bookingDate} to ${effectiveEndDate} (${multiDayConflict.date}${
          multiDayConflict.endDate ? ` to ${multiDayConflict.endDate}` : ''
        }). Pick different dates or another ${copy.resourceLabel.toLowerCase()}.`
      );
      return;
    }
    if (
      !isRentalApplyMode &&
      bookingMode !== 'multi_day' &&
      (slotConflict || (isAnyStylist && !openSlots.some((s) => s.time === bookingTime)))
    ) {
      setFormError(
        `${isAnyStylist ? `No ${copy.resourceLabel.toLowerCase()} is` : `${assignedStaff.name} is already booked`} available on ${bookingDate} at ${bookingTime}. Pick another slot.`
      );
      return;
    }
    if (isRentalApplyMode && !creditCheckConsent) {
      setFormError(`Please confirm ${profile.privacyLaw} consent for document review and credit/reference checks before submitting.`);
      return;
    }
    const hasUploadedMultiDoc = pendingUploads.some(
      (u) => u.fieldId === 'ai_primary' || u.fieldId.startsWith('rental_slot_')
    );
    if (isRentalApplyMode && hasUploadedMultiDoc && !healthConsentChecked && !creditCheckConsent) {
      setFormError(`Please confirm ${profile.privacyLaw} consent for your uploaded documents before submitting.`);
      return;
    }
    if (!isPropertyRental && pendingUploads.some((u) => u.fieldId === 'ai_primary') && !healthConsentChecked) {
      setFormError(
        isSalonSector
          ? 'Please confirm consent to share your uploaded document or health/patch-test details before submitting.'
          : `Please confirm ${profile.privacyLaw} consent for your uploaded documents before submitting.`
      );
      return;
    }
    const customErr = validateRequiredCustomFields();
    if (customErr) {
      setFormError(customErr);
      return;
    }

    setFormError('');

    const existingDocs = data.docs ?? createDefaultDocs(settings.sector, settings.country);
    const newDocs = buildDocRecordsFromUploads(existingDocs, clientName.trim(), clientPhone.trim() || trimmedEmail);
    const docRefs = newDocs.map((d) => d.referenceCode);
    const extraNotes = formatCustomAnswersText();
    const viewingPrefix = isRentalViewingMode ? `[Viewing request${selectedProperty ? ` · ${selectedProperty}` : ''}]` : '';
    const combinedNotes = [viewingPrefix, optFields.notes ? salonNotes.trim() : '', extraNotes]
      .filter(Boolean)
      .join(' | ');

    const nowIso = new Date().toISOString();
    const effectiveClientEmail = showEmailField ? trimmedEmail || undefined : undefined;
    const client: SalonClient = linkExisting
      ? {
          ...existingClient,
          fullName: existingClient.fullName,
          phone: existingClient.phone,
          email: effectiveClientEmail || existingClient.email,
          address: optFields.address ? address.trim() || existingClient.address : existingClient.address,
          emergencyContact: optFields.emergencyContact
            ? emergencyContact.trim() || existingClient.emergencyContact
            : existingClient.emergencyContact,
          customFields:
            Object.keys(customValues).length > 0
              ? { ...(existingClient.customFields ?? {}), ...customValues }
              : existingClient.customFields,
          attachedDocRefs:
            docRefs.length > 0
              ? [...docRefs, ...(existingClient.attachedDocRefs ?? [])]
              : existingClient.attachedDocRefs,
          notes: combinedNotes || existingClient.notes,
          portalAccessCode: existingClient.portalAccessCode || generatePortalAccessCode(),
          portalInviteSentAt: nowIso,
          portalInviteChannel: (effectiveClientEmail || existingClient.email) ? 'email' : 'whatsapp',
        }
      : {
          id: uid('cli'),
          fullName: clientName.trim(),
          phone: clientPhone.trim(),
          normalizedPhone: normPhone,
          email: effectiveClientEmail,
          address: optFields.address ? address.trim() || undefined : undefined,
          emergencyContact: optFields.emergencyContact ? emergencyContact.trim() || undefined : undefined,
          customFields: Object.keys(customValues).length > 0 ? { ...customValues } : undefined,
          attachedDocRefs: docRefs.length > 0 ? docRefs : undefined,
          notes: combinedNotes || undefined,
          portalAccessCode: generatePortalAccessCode(),
          portalInviteSentAt: nowIso,
          portalInviteChannel: effectiveClientEmail ? 'email' : 'whatsapp',
          createdAt: todayIso(0),
        };

    const parsedGuests = guestNames
      .split(',')
      .map((n) => n.trim())
      .filter(Boolean);

    const bookingCustomAnswers: BookingCustomAnswer[] = activeBookingExtraFields
      .map((f) => {
        const up = f.type === 'file' ? pendingUploads.find((u) => u.fieldId === f.id) : undefined;
        const val = up ? up.fileName : (customValues[f.id] ?? '').trim();
        if (!val) return null;
        const upIdx = up ? pendingUploads.findIndex((u) => u.fieldId === f.id) : -1;
        return {
          fieldId: f.id,
          label: f.label,
          value: val,
          sensitive: Boolean(f.sensitive || f.type === 'file'),
          ...(upIdx >= 0 && docRefs[upIdx] ? { docRef: docRefs[upIdx] } : {}),
          ...(f.sourceFormId ? { sourceFormId: f.sourceFormId } : {}),
        } as BookingCustomAnswer;
      })
      .filter((x): x is BookingCustomAnswer => Boolean(x));

    const useOnlineHold = isOnlinePaymentActive && computedDepositAmount > 0;
    const holdExpiresAt = useOnlineHold
      ? new Date(Date.now() + ONLINE_HOLD_MINUTES * 60_000).toISOString()
      : undefined;

    const booking: SalonBooking = {
      id: uid('bk'),
      clientId: client.id,
      serviceId: selectedService.id,
      serviceName: selectedService.name,
      staffId: assignedStaff.id,
      staffName: assignedStaff.name,
      date: bookingDate,
      endDate: bookingMode === 'multi_day' ? effectiveEndDate : undefined,
      durationDays: bookingMode === 'multi_day' ? durationDays : 1,
      bookingMode,
      partySize: effectivePartySize,
      groupName: groupName.trim() || undefined,
      guestNames: parsedGuests.length > 0 ? parsedGuests : undefined,
      unitPrice,
      pricingBasis,
      time: bookingTime,
      price: computedTotalPrice,
      depositRequired: computedDepositAmount,
      depositStatus: computedDepositAmount > 0 ? 'requested' : 'none',
      stage: 'booked',
      notes: combinedNotes || undefined,
      customAnswers: bookingCustomAnswers.length > 0 ? bookingCustomAnswers : undefined,
      attachedDocRefs: docRefs.length > 0 ? docRefs : undefined,
      source: isPublicPreview ? 'web_intake' : 'staff',
      holdStatus: useOnlineHold
        ? 'held'
        : isPublicPreview && holdPolicy === 'approved_or_paid'
        ? 'pending_request'
        : 'held',
      ...(holdExpiresAt ? { holdExpiresAt } : {}),
      ...(isPropertyRental && rentalPath === 'apply'
        ? {
            rentalMeta: {
              monthlyGrossIncome: Number(monthlyGrossIncome) > 0 ? Number(monthlyGrossIncome) : undefined,
              employerName: employerName.trim() || undefined,
              occupantsCount: Math.max(1, Number(occupantsCount) || 1),
              screeningFee: {
                amount: rentalPolicy.screeningFeeAmount,
                payer: rentalPolicy.screeningFeePayer,
                reusable30Days: true,
                status: pendingUploads.length > 0 ? 'not_charged' : 'pending_docs',
                unitAvailableConfirmed: false,
                docsCompleteConfirmed: [
                  'rental_slot_id',
                  'rental_slot_payslips',
                  'rental_slot_bank',
                  'rental_slot_address',
                ].every((slotId) => pendingUploads.some((u) => u.fieldId === slotId)),
              },
              checks: {
                idCheck: 'pending' as const,
                creditReport: 'pending' as const,
                affordability:
                  Number(monthlyGrossIncome) > 0 && computedTotalPrice > 0
                    ? Number(monthlyGrossIncome) >= computedTotalPrice * rentalPolicy.minIncomeMultiple
                      ? ('pass' as const)
                      : ('fail' as const)
                    : ('pending' as const),
                landlordReference: 'pending' as const,
              },
              qualifyingCriteriaUsed: rentalPolicy.qualifyingCriteria,
              decision: {
                status: 'pending' as const,
              },
              moveIn: {
                leaseSigned: false,
                depositPaid: false,
                firstRentPaid: false,
                inspectionPhotosCount: pendingUploads.filter((u) => u.docCategory === 'Inspection Photo').length,
                moveInDate: bookingDate,
              },
              trustDeposit: {
                principalAmount: computedDepositAmount > 0 ? computedDepositAmount : computedTotalPrice,
                trustAccountLabel: rentalPolicy.defaultTrustBankLabel,
                annualInterestRatePercent: rentalPolicy.defaultDepositInterestRatePercent,
                refundCase: 'none' as const,
                refundStatus: 'held' as const,
              },
              popia: {
                consentGiven: Boolean(healthConsentChecked || creditCheckConsent),
                creditCheckConsent: Boolean(creditCheckConsent),
                consentTimestamp: nowIso,
                retentionMonths: rentalPolicy.documentRetentionMonths,
                deleteAfterDate: (() => {
                  const d = new Date();
                  d.setMonth(d.getMonth() + rentalPolicy.documentRetentionMonths);
                  return d.toISOString().slice(0, 10);
                })(),
              },
            },
          }
        : {}),
      payments: [],
      createdAt: todayIso(0),
    };

    onUpdateData((prev) => ({
      ...prev,
      clients: linkExisting
        ? prev.clients.map((c) => (c.id === client.id ? client : c))
        : [client, ...prev.clients],
      bookings: [booking, ...prev.bookings],
      docs:
        newDocs.length > 0
          ? [...newDocs, ...(prev.docs ?? createDefaultDocs(prev.settings.sector, prev.settings.country))]
          : prev.docs,
    }));

    setSalonReceipt({ client, booking, linkedExisting: linkExisting, docRefs });
    handleClearIntakeDraft();
    const rangeLabel =
      bookingMode === 'multi_day'
        ? `${booking.date} to ${effectiveEndDate} (${durationDays} ${
            durationDays === 1 ? copy.durationUnitSingular : copy.durationUnitPlural
          })`
        : `${booking.date} at ${booking.time}`;
    onNotify(
      isPublicPreview
        ? `${copy.recordLabel} received for ${client.fullName}. Your ${copy.portalName.toLowerCase()} login details are ready below.`
        : `${copy.recordLabel} saved: ${rangeLabel} for ${client.fullName}${
            effectivePartySize > 1 ? ` · ${effectivePartySize} ${copy.customerLabelPlural.toLowerCase()}` : ''
          }. Portal login code ready${docRefs.length > 0 ? ` (+ ${docRefs.length} doc(s))` : ''}.`
    );
  };

  const resetSchoolForm = () => {
    setLearnerName('');
    setExternalId('');
    setDob('');
    setNotes('');
    setEmail('');
    setAddress('');
    setEmergencyContact('');
    setCustomValues({});
    setPendingUploads([]);
    setAiBanner(null);
    setAiError('');
    setConsentChecked(false);
    setSchoolReceipt(null);
    setFormError('');
  };

  const resetSalonForm = () => {
    setClientName('');
    setClientPhone('');
    setGroupName('');
    setGuestNames('');
    setPartySize(copy.isMultiDayDefault ? 2 : 1);
    setSalonNotes('');
    setEmail('');
    setAddress('');
    setEmergencyContact('');
    setCustomValues({});
    setPendingUploads([]);
    setAiBanner(null);
    setAiError('');
    setSalonReceipt(null);
    setFormError('');
  };

  return (
    <div className={isPublicPreview ? 'min-h-screen bg-[#F7F8FA] pt-6 pb-24 sm:py-10 px-4' : 'space-y-6'}>
      {isPublicPreview && (
        <div className="max-w-2xl mx-auto mb-6 flex items-center justify-between gap-4">
          <div>
            <p className="font-display text-lg font-bold text-[#0F172A]">{settings.businessName}</p>
            <p className="text-xs text-[#64748B]">
              {isSchool ? `${profile.label} · ${copy.publicFormSubtitle}` : copy.publicFormSubtitle}
            </p>
          </div>
          {onExitPreview && (
            <button
              type="button"
              onClick={onExitPreview}
              className="px-3.5 py-2 text-xs font-medium text-[#0F172A] bg-white border border-[#E4E7EC] rounded-lg hover:border-[#D0D5DD] cursor-pointer whitespace-nowrap shrink-0"
            >
              Back to workspace
            </button>
          )}
        </div>
      )}

      {!isPublicPreview && !embedded && (
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs text-[#64748B]">
              {copy.formHeaderEyebrow} · {profile.label} ({activeCurrency})
            </p>
            <h1 className="font-display text-2xl md:text-3xl font-semibold tracking-tight text-[#0F172A]">
              {formConfig.title || copy.formTitle}
            </h1>
            <p className="text-sm text-[#475569]">
              {formConfig.subtitle || copy.formSubtitle}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <div className="inline-flex bg-[#F2F4F7] p-1 rounded-lg border border-[#E4E7EC]">
              <button
                type="button"
                onClick={() => setMode('form')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                  mode === 'form' ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#64748B]'
                }`}
              >
                Live form
              </button>
              <button
                type="button"
                onClick={() => setMode('designer')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer inline-flex items-center gap-1.5 transition-colors ${
                  mode === 'designer' ? 'bg-white text-[#0F5C4D] shadow-xs' : 'text-[#64748B]'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Form designer
              </button>
            </div>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('share')}
                className="px-3.5 py-2 text-xs font-medium text-[#0F172A] bg-white border border-[#E4E7EC] hover:border-[#D0D5DD] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                Share link
              </button>
            )}
          </div>
        </div>
      )}

      {/* FORM DESIGNER VIEW */}
      {!isPublicPreview && !embedded && mode === 'designer' ? (
        <IntakeFormDesigner
          data={data}
          onUpdateData={onUpdateData}
          onNavigate={onNavigate}
          onSwitchToForm={() => setMode('form')}
          onNotify={onNotify}
        />
      ) : (
        <>
          {/* Compact staff booking toolbar with collapsible field toggles */}
          {!isPublicPreview && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[#64748B]">
                  {embedded
                    ? 'Staff booking form — saves directly to calendar, pipeline & checkout.'
                    : 'Unified booking form for staff & clients — edit fields without leaving the screen.'}
                </span>
                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowFieldToggles((v) => !v)}
                    aria-expanded={showFieldToggles}
                    className={`px-2.5 py-1 rounded-md border cursor-pointer transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                      showFieldToggles
                        ? 'bg-[#EAF3F1] border-[#0F5C4D] text-[#0F5C4D] font-medium'
                        : 'bg-white border-[#E4E7EC] text-[#475569] hover:border-[#D0D5DD]'
                    }`}
                  >
                    <SlidersHorizontal className="w-3 h-3" />
                    {showFieldToggles ? 'Hide field options' : 'Customize fields'}
                  </button>
                  {!embedded && (
                    <button
                      type="button"
                      onClick={() => setMode('designer')}
                      className="text-[#0F5C4D] font-semibold hover:underline cursor-pointer whitespace-nowrap"
                    >
                      {customFields.length > 0
                        ? `Custom fields (${customFields.length})`
                        : '+ Custom fields'}
                    </button>
                  )}
                </div>
              </div>

              {showFieldToggles && (
                <div className="flex flex-wrap items-center gap-2 p-3 rounded-lg bg-[#F7F8FA] border border-[#E4E7EC] text-xs">
                  <span className="text-[#64748B] font-medium mr-1">Optional fields:</span>
                  {isSchool ? (
                    <>
                      {(
                        [
                          ['documentUpload', 'AI doc upload'],
                          ['dob', 'Date of birth'],
                          ['externalId', settings.country === 'UG' ? 'LIN' : 'Learner No.'],
                          ['email', 'Email'],
                          ['address', 'Address'],
                          ['emergencyContact', 'Emergency'],
                          ['notes', 'Notes'],
                        ] as [keyof typeof optFields, string][]
                      ).map(([key, label]) => {
                        const active =
                          key === 'documentUpload'
                            ? optFields[key] !== false
                            : Boolean(optFields[key]);
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => toggleOptionalField(key)}
                            className={`px-2.5 py-1 rounded-md border cursor-pointer transition-colors ${
                              active
                                ? 'bg-[#EAF3F1] border-[#0F5C4D] text-[#0F5C4D] font-medium'
                                : 'bg-white border-[#E4E7EC] text-[#64748B]'
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </>
                  ) : (
                    <>
                      {(
                        [
                          ['documentUpload', 'AI doc / photo upload'],
                          ['preferredTime', 'Preferred time'],
                          ['email', 'Email'],
                          ['address', 'Suburb'],
                          ['emergencyContact', 'Emergency'],
                          ['notes', 'Notes'],
                        ] as [keyof typeof optFields, string][]
                      ).map(([key, label]) => {
                        const active =
                          key === 'documentUpload'
                            ? optFields[key] !== false
                            : Boolean(optFields[key]);
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => toggleOptionalField(key)}
                            className={`px-2.5 py-1 rounded-md border cursor-pointer transition-colors ${
                              active
                                ? 'bg-[#EAF3F1] border-[#0F5C4D] text-[#0F5C4D] font-medium'
                                : 'bg-white border-[#E4E7EC] text-[#64748B]'
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </>
                  )}
                </div>
              )}
            </div>
          )}

      {/* Confirmation Receipt (School) */}
      {isSchool && schoolReceipt && (
        <div className="max-w-2xl bg-white border border-[#E4E7EC] rounded-xl p-6 md:p-8 space-y-6 mx-auto lg:mx-0">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-6 h-6 text-[#15803D] shrink-0 mt-0.5" />
            <div>
              <h2 className="font-display text-xl font-semibold text-[#0F172A]">
                Enrolment captured &amp; invoice drafted
              </h2>
              <p className="text-sm text-[#475569] mt-1">
                No double typing required — the CRM record and bursar draft are already linked.
              </p>
            </div>
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-[#E4E7EC] text-sm">
            <div>
              <dt className="text-xs text-[#64748B]">Learner</dt>
              <dd className="font-medium text-[#0F172A] mt-0.5">{schoolReceipt.learner.fullName}</dd>
            </div>
            <div>
              <dt className="text-xs text-[#64748B]">Guardian contact</dt>
              <dd className="font-medium text-[#0F172A] mt-0.5">
                {schoolReceipt.guardian.fullName}
                <span className="text-xs text-[#64748B] font-normal ml-1.5">
                  ({schoolReceipt.linkedExisting ? 'linked existing' : 'new contact'})
                </span>
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#64748B]">Draft invoice</dt>
              <dd className="font-mono-num font-medium text-[#0F172A] mt-0.5">
                {schoolReceipt.invoice.invoiceNumber} · {formatMoney(schoolReceipt.invoice.amountDue, settings.country)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#64748B]">Consent recorded</dt>
              <dd className="text-[#0F172A] mt-0.5">{schoolReceipt.learner.consentLaw}</dd>
            </div>
            {schoolReceipt.docRefs.length > 0 && (
              <div className="sm:col-span-2">
                <dt className="text-xs text-[#64748B]">Linked documents archived</dt>
                <dd className="font-mono-num text-[#0F5C4D] font-medium mt-0.5">
                  {schoolReceipt.docRefs.join(', ')}
                </dd>
              </div>
            )}
          </dl>

          {/* Portal Login Details Card */}
          {(() => {
            const accessCode = schoolReceipt.guardian.portalAccessCode ?? '';
            const portalUrl = buildPortalLoginUrl('parent', tenantId || settings.slug, {
              learnerId: schoolReceipt.learner.id,
              accessCode,
            });
            const loginId = schoolReceipt.guardian.email || schoolReceipt.guardian.phone;
            const welcomePayload = {
              businessName: settings.businessName,
              portalName: copy.portalName,
              recipientName: schoolReceipt.guardian.fullName,
              loginId,
              accessCode,
              portalUrl,
              summaryLine: `${schoolReceipt.learner.fullName}'s enrolment has been received. Invoice ${schoolReceipt.invoice.invoiceNumber} (${formatMoney(schoolReceipt.invoice.amountDue, settings.country)}).`,
            };
            return (
              <div className="p-4 rounded-xl bg-[#EAF3F1]/60 border border-[#0F5C4D]/25 space-y-3 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-[#0F172A] inline-flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5 text-[#0F5C4D]" />
                      {copy.portalName} login details
                    </p>
                    <p className="text-[#475569] mt-0.5">
                      Share these details so the family can check attendance, fees, invoices, and documents anytime.
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="bg-white border border-[#E4E7EC] rounded-lg px-3 py-2">
                    <span className="text-[10px] uppercase tracking-wider text-[#64748B] block">Login ID</span>
                    <span className="font-mono-num font-medium text-[#0F172A] break-all">{loginId}</span>
                  </div>
                  <div className="bg-white border border-[#E4E7EC] rounded-lg px-3 py-2 flex items-center justify-between gap-2">
                    <div>
                      <span className="text-[10px] uppercase tracking-wider text-[#64748B] block">6-digit access code</span>
                      <span className="font-mono-num font-bold text-sm text-[#0F5C4D] tracking-widest">{accessCode}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyPortalText(accessCode, 'access code')}
                      className="px-2 py-1 text-[11px] font-medium text-[#0F5C4D] bg-[#EAF3F1] hover:bg-[#DCECE8] rounded inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Copy className="w-3 h-3" />
                      Copy
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 pt-0.5">
                  <a
                    href={buildPortalWelcomeWhatsAppUrl(
                      schoolReceipt.guardian.phone,
                      profile.phoneCountryCode,
                      welcomePayload
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B4A3E] rounded-lg inline-flex items-center gap-1.5"
                  >
                    Send login on WhatsApp
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  {schoolReceipt.guardian.email && (
                    <a
                      href={buildPortalWelcomeMailtoUrl(schoolReceipt.guardian.email, welcomePayload)}
                      className="px-3 py-1.5 font-medium text-[#0F172A] bg-white border border-[#D0D5DD] hover:border-[#0F5C4D] rounded-lg inline-flex items-center gap-1.5"
                    >
                      <Mail className="w-3 h-3 text-[#64748B]" />
                      Email login details
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => copyPortalText(portalUrl, 'portal login link')}
                    className="px-3 py-1.5 font-medium text-[#0F172A] bg-white border border-[#D0D5DD] hover:border-[#0F5C4D] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Copy className="w-3 h-3 text-[#64748B]" />
                    Copy direct link
                  </button>
                </div>
              </div>
            );
          })()}

          <div className="flex flex-wrap gap-2 pt-2">
            <button
              type="button"
              onClick={() =>
                redirectToPortal({ portalKind: 'parent', learnerId: schoolReceipt.learner.id })
              }
              className="px-4 py-2 text-sm font-medium text-white bg-[#0F5C4D] hover:bg-[#0B4A3E] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              Open {copy.portalName}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            {!isPublicPreview && onNavigate && (
              <>
                <button
                  type="button"
                  onClick={() => onNavigate('invoices')}
                  className="px-4 py-2 text-sm font-medium text-[#0F172A] bg-white border border-[#E4E7EC] hover:border-[#D0D5DD] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  Open draft invoice
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('crm')}
                  className="px-4 py-2 text-sm font-medium text-[#0F172A] bg-white border border-[#E4E7EC] hover:border-[#D0D5DD] rounded-lg cursor-pointer"
                >
                  View in CRM
                </button>
                {schoolReceipt.docRefs.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onNavigate('docs')}
                    className="px-4 py-2 text-sm font-medium text-[#0F5C4D] bg-[#EAF3F1] hover:bg-[#DCECE8] rounded-lg cursor-pointer"
                  >
                    Open Docs &amp; signing
                  </button>
                )}
              </>
            )}
            <button
              type="button"
              onClick={resetSchoolForm}
              className="px-4 py-2 text-sm font-medium text-[#0F5C4D] hover:underline cursor-pointer"
            >
              Enrol another learner
            </button>
          </div>
        </div>
      )}

      {/* Confirmation Receipt (Non-School: Single / Multi-day / Group) */}
      {!isSchool && salonReceipt && (
        <div className="max-w-2xl bg-white border border-[#E4E7EC] rounded-xl p-6 md:p-8 space-y-6 mx-auto lg:mx-0">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-6 h-6 text-[#15803D] shrink-0 mt-0.5" />
            <div>
              <h2 className="font-display text-xl font-semibold text-[#0F172A]">
                {copy.confirmHeadingPrefix} {salonReceipt.client.fullName}
              </h2>
              <p className="text-sm text-[#475569] mt-1">
                {salonReceipt.booking.depositRequired > 0
                  ? `Deposit of ${formatMoney(salonReceipt.booking.depositRequired, settings.country)} requested straight to your account.`
                  : `${copy.recordLabel} recorded with no deposit required.`}
              </p>
            </div>
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-[#E4E7EC] text-sm">
            <div>
              <dt className="text-xs text-[#64748B]">{copy.receiptOfferingResourceLabel}</dt>
              <dd className="font-medium text-[#0F172A] mt-0.5">
                {salonReceipt.booking.serviceName} · {salonReceipt.booking.staffName}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#64748B]">
                {salonReceipt.booking.endDate ? 'Dates' : 'Date & time'}
              </dt>
              <dd className="font-mono-num font-medium text-[#0F172A] mt-0.5">
                {salonReceipt.booking.endDate
                  ? `${formatFriendlyDate(salonReceipt.booking.date)} → ${formatFriendlyDate(salonReceipt.booking.endDate)} (${
                      salonReceipt.booking.durationDays ?? 1
                    } ${
                      (salonReceipt.booking.durationDays ?? 1) === 1
                        ? copy.durationUnitSingular
                        : copy.durationUnitPlural
                    })`
                  : `${formatFriendlyDate(salonReceipt.booking.date)} · ${salonReceipt.booking.time}`}
              </dd>
            </div>
            {(salonReceipt.booking.partySize ?? 1) > 1 || salonReceipt.booking.groupName ? (
              <div className="sm:col-span-2">
                <dt className="text-xs text-[#64748B]">Group details</dt>
                <dd className="text-[#0F172A] mt-0.5">
                  <span className="font-medium">
                    {salonReceipt.booking.groupName ? `${salonReceipt.booking.groupName} · ` : ''}
                    {salonReceipt.booking.partySize ?? 1} {copy.customerLabelPlural.toLowerCase()}
                  </span>
                  {salonReceipt.booking.guestNames && salonReceipt.booking.guestNames.length > 0 && (
                    <span className="text-xs text-[#64748B] block mt-0.5">
                      Names: {salonReceipt.booking.guestNames.join(', ')}
                    </span>
                  )}
                </dd>
              </div>
            ) : null}
            <div>
              <dt className="text-xs text-[#64748B]">Total</dt>
              <dd className="font-mono-num font-medium text-[#0F172A] mt-0.5">
                {formatMoney(salonReceipt.booking.price, settings.country)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#64748B]">{copy.customerLabel} record</dt>
              <dd className="text-[#0F172A] mt-0.5">
                {salonReceipt.linkedExisting
                  ? `Updated existing ${copy.customerLabel.toLowerCase()}`
                  : `Created new ${copy.customerLabel.toLowerCase()}`}
              </dd>
            </div>
            {salonReceipt.docRefs.length > 0 && (
              <div className="sm:col-span-2">
                <dt className="text-xs text-[#64748B]">Linked documents archived (staff-restricted)</dt>
                <dd className="font-mono-num text-[#0F5C4D] font-medium mt-0.5">
                  {salonReceipt.docRefs.join(', ')}
                </dd>
              </div>
            )}
          </dl>

          {salonReceipt.booking.depositRequired > 0 && (
            <div className="p-4 rounded-xl bg-[#F7F8FA] border border-[#E4E7EC] space-y-2 text-xs text-[#334155]">
              <p className="font-semibold text-[#0F172A]">What happens next</p>
              <ol className="list-decimal list-inside space-y-1.5 leading-relaxed">
                <li>
                  <strong>How to pay {formatMoney(salonReceipt.booking.depositRequired, settings.country)}:</strong>{' '}
                  {settings.payments?.bankName || settings.payments?.accountNumber
                    ? `EFT to ${settings.payments.bankName || 'our bank account'}${
                        settings.payments.accountName ? ` (${settings.payments.accountName})` : ''
                      }${
                        settings.payments.accountNumber ? `, acc ${settings.payments.accountNumber}` : ''
                      }, reference: ${salonReceipt.client.fullName}.`
                    : settings.payments?.mobileMoneyNumber
                    ? `Mobile Money (${settings.payments.mobileMoneyProvider || 'MoMo'}) to ${settings.payments.mobileMoneyNumber}, reference: ${salonReceipt.client.fullName}.`
                    : `${settings.businessName} will message you payment instructions on WhatsApp.`}
                </li>
                <li>
                  <strong>By when:</strong>{' '}
                  {isOnlinePaymentActive
                    ? `Complete online payment within ${ONLINE_HOLD_MINUTES} minutes so your held slot is not released.`
                    : 'Please pay within 2 hours so we can hold your requested time.'}
                </li>
                <li>
                  <strong>How confirmation arrives:</strong> Once your deposit is verified, you&apos;ll receive confirmation via WhatsApp on{' '}
                  <span className="font-mono-num">{salonReceipt.client.phone}</span>.
                </li>
              </ol>
            </div>
          )}

          {/* Portal Login Details Card */}
          {(() => {
            const accessCode = salonReceipt.client.portalAccessCode ?? '';
            const portalUrl = buildPortalLoginUrl('customer', tenantId || settings.slug, {
              clientId: salonReceipt.client.id,
              accessCode,
            });
            const loginId = salonReceipt.client.email || salonReceipt.client.phone;
            const datePart = salonReceipt.booking.endDate
              ? `${salonReceipt.booking.date} to ${salonReceipt.booking.endDate} (${
                  salonReceipt.booking.durationDays ?? 1
                } ${
                  (salonReceipt.booking.durationDays ?? 1) === 1
                    ? copy.durationUnitSingular
                    : copy.durationUnitPlural
                })`
              : `${salonReceipt.booking.date} at ${salonReceipt.booking.time}`;
            const partyPart =
              (salonReceipt.booking.partySize ?? 1) > 1
                ? ` for ${salonReceipt.booking.partySize} ${copy.customerLabelPlural.toLowerCase()}`
                : '';
            const depPart =
              salonReceipt.booking.depositRequired > 0
                ? ` Deposit due: ${formatMoney(salonReceipt.booking.depositRequired, settings.country)}.`
                : '';
            const welcomePayload = {
              businessName: settings.businessName,
              portalName: copy.portalName,
              recipientName: salonReceipt.client.fullName,
              loginId,
              accessCode,
              portalUrl,
              summaryLine: `Your ${salonReceipt.booking.serviceName} ${copy.whatsAppBookingWord} with ${salonReceipt.booking.staffName} is reserved for ${datePart}${partyPart}.${depPart}`,
            };
            return (
              <div className="p-4 rounded-xl bg-[#EAF3F1]/60 border border-[#0F5C4D]/25 space-y-3 text-xs">
                <div>
                  <p className="font-semibold text-[#0F172A] inline-flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-[#0F5C4D]" />
                    {copy.portalName} login details
                  </p>
                  <p className="text-[#475569] mt-0.5">
                    Use this link and 6-digit access code anytime to view your {copy.recordLabel.toLowerCase()}, receipts, invoices, and documents.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="bg-white border border-[#E4E7EC] rounded-lg px-3 py-2">
                    <span className="text-[10px] uppercase tracking-wider text-[#64748B] block">Login ID</span>
                    <span className="font-mono-num font-medium text-[#0F172A] break-all">{loginId}</span>
                  </div>
                  <div className="bg-white border border-[#E4E7EC] rounded-lg px-3 py-2 flex items-center justify-between gap-2">
                    <div>
                      <span className="text-[10px] uppercase tracking-wider text-[#64748B] block">6-digit access code</span>
                      <span className="font-mono-num font-bold text-sm text-[#0F5C4D] tracking-widest">{accessCode}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyPortalText(accessCode, 'access code')}
                      className="px-2 py-1 text-[11px] font-medium text-[#0F5C4D] bg-[#EAF3F1] hover:bg-[#DCECE8] rounded inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Copy className="w-3 h-3" />
                      Copy
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 pt-0.5">
                  <a
                    href={buildPortalWelcomeWhatsAppUrl(
                      salonReceipt.client.phone,
                      profile.phoneCountryCode,
                      welcomePayload
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B4A3E] rounded-lg inline-flex items-center gap-1.5"
                  >
                    Send login on WhatsApp
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  {salonReceipt.client.email && (
                    <a
                      href={buildPortalWelcomeMailtoUrl(salonReceipt.client.email, welcomePayload)}
                      className="px-3 py-1.5 font-medium text-[#0F172A] bg-white border border-[#D0D5DD] hover:border-[#0F5C4D] rounded-lg inline-flex items-center gap-1.5"
                    >
                      <Mail className="w-3 h-3 text-[#64748B]" />
                      Email login details
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => copyPortalText(portalUrl, 'portal login link')}
                    className="px-3 py-1.5 font-medium text-[#0F172A] bg-white border border-[#D0D5DD] hover:border-[#0F5C4D] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Copy className="w-3 h-3 text-[#64748B]" />
                    Copy direct link
                  </button>
                </div>
              </div>
            );
          })()}

          <div className="flex flex-wrap gap-2 pt-2">
            <button
              type="button"
              onClick={() =>
                redirectToPortal({ portalKind: 'customer', clientId: salonReceipt.client.id })
              }
              className="px-4 py-2 text-sm font-medium text-white bg-[#0F5C4D] hover:bg-[#0B4A3E] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              Open {copy.portalName}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            {!isPublicPreview && onNavigate && (
              <>
                <button
                  type="button"
                  onClick={() => onNavigate('crm')}
                  className="px-4 py-2 text-sm font-medium text-[#0F172A] bg-white border border-[#E4E7EC] hover:border-[#D0D5DD] rounded-lg cursor-pointer"
                >
                  View in CRM
                </button>
                {salonReceipt.docRefs.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onNavigate('docs')}
                    className="px-4 py-2 text-sm font-medium text-[#0F5C4D] bg-[#EAF3F1] hover:bg-[#DCECE8] rounded-lg cursor-pointer"
                  >
                    Open Docs &amp; signing
                  </button>
                )}
              </>
            )}
            <button
              type="button"
              onClick={resetSalonForm}
              className="px-4 py-2 text-sm font-medium text-[#0F5C4D] hover:underline cursor-pointer"
            >
              {copy.anotherBookingLabel}
            </button>
          </div>
        </div>
      )}

      {/* SCHOOL FORM */}
      {isSchool && !schoolReceipt && (
        <div className={`grid grid-cols-1 ${isPublicPreview ? 'max-w-2xl mx-auto' : 'lg:grid-cols-12'} gap-8 items-start`}>
          <form
            onSubmit={handleSchoolSubmit}
            className={`${isPublicPreview ? '' : 'lg:col-span-8'} bg-white border border-[#E4E7EC] rounded-xl p-6 md:p-8 space-y-6`}
          >
            {atFreeCap && (
              <div className="p-3.5 rounded-lg bg-[#FEF3C7] text-[#92400E] text-sm flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Free plan cap reached ({settings.freeCap} learners). Open Plans to switch tiers or start a 3-month pilot.
                </span>
              </div>
            )}

            {renderCrmPrefillBar()}

            {(draftStatus || savedDraftAvailable || draftResumeUrl) && (
              <div className="p-3 rounded-lg bg-[#F7F8FA] border border-[#E4E7EC] space-y-2 text-[11px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[#334155]">
                    <Bookmark className="w-3.5 h-3.5 text-[#0F5C4D]" />
                    <span className={draftStatus ? 'font-medium text-[#0F5C4D]' : ''}>
                      {draftStatus || 'You have a saved draft on this device.'}
                    </span>
                  </span>
                  <div className="flex items-center gap-2">
                    {savedDraftAvailable && (
                      <button
                        type="button"
                        onClick={handleResumeLocalIntakeDraft}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white border border-[#0F5C4D]/40 text-[#0F5C4D] font-semibold cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Resume
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleClearIntakeDraft}
                      className="text-[#64748B] hover:text-[#B91C1C] cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                </div>
                {draftResumeUrl && (
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={draftResumeUrl}
                      aria-label="Unique draft resume link"
                      className="flex-1 h-8 px-2.5 rounded-md border border-[#D0D5DD] bg-white font-mono text-[11px] min-w-0"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(draftResumeUrl).catch(() => {});
                        setDraftStatus('Unique resume link copied.');
                      }}
                      className="h-8 px-2.5 rounded-md bg-white border border-[#0F5C4D]/40 text-[#0F5C4D] font-semibold cursor-pointer shrink-0"
                    >
                      Copy
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* AI Upload & Auto-Fill Box */}
            {showAiUploadBox && (
              <div className="p-4 rounded-xl bg-[#EAF3F1]/45 border border-[#0F5C4D]/25 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <p className="text-xs font-semibold text-[#0F5C4D] inline-flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" />
                      Upload document &amp; auto-fill with AI (optional)
                    </p>
                    <p className="text-[11px] text-[#475569]">
                      Snap or upload a birth certificate, ID, or report card (JPG, PNG, WebP, PDF) — also filed automatically in Docs &amp; signing.
                    </p>
                  </div>
                  <label className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B4A3E] rounded-lg inline-flex items-center gap-1.5 cursor-pointer shrink-0">
                    <Upload className="w-3.5 h-3.5" />
                    Add files
                    <input
                      type="file"
                      multiple
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      className="hidden"
                      onChange={(e) => {
                        readMultipleUploads(
                          e.target.files,
                          'ai_primary',
                          isSchool ? 'Admissions upload' : 'Supporting document',
                          isSchool ? 'ID / Birth Cert' : copy.aiUploadDocCategory,
                          true
                        );
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>

                {pendingUploads
                  .filter((u) => u.fieldId === 'ai_primary')
                  .map((u) => (
                    <div
                      key={u.uploadId}
                      className="flex flex-wrap items-center justify-between gap-2 bg-white border border-[#E4E7EC] rounded-lg px-3 py-2 text-xs"
                    >
                      <span className="inline-flex items-center gap-2 min-w-0 flex-1">
                        <FileText className="w-4 h-4 text-[#0F5C4D] shrink-0" />
                        <span className="truncate font-medium text-[#0F172A]">{u.fileName}</span>
                        {aiScanningKey === u.uploadId && (
                          <span className="inline-flex items-center gap-1 text-[#0F5C4D]">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            Reading...
                          </span>
                        )}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <select
                          value={u.docCategory}
                          onChange={(e) =>
                            setPendingUploads((prev) =>
                              prev.map((x) =>
                                x.uploadId === u.uploadId ? { ...x, docCategory: e.target.value } : x
                              )
                            )
                          }
                          aria-label="Document type"
                          className="h-7 px-2 text-[11px] border border-[#E4E7EC] rounded-md bg-white text-[#334155]"
                        >
                          {copy.docCategories.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                        {!aiScanningKey && (
                          <button
                            type="button"
                            onClick={() => void runAiScanOnUpload(u)}
                            className="text-[11px] font-semibold text-[#0F5C4D] hover:underline cursor-pointer"
                          >
                            {u.aiScanned ? 'Re-scan' : 'Scan'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setPendingUploads((prev) => prev.filter((x) => x.uploadId !== u.uploadId))
                          }
                          className="p-1 text-[#94A3B8] hover:text-[#B91C1C] cursor-pointer"
                          aria-label="Remove file"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}

                {aiBanner && (
                  <div className="p-2.5 rounded-lg bg-white border border-[#C6DDD7] text-xs space-y-1">
                    <p className="text-[#0F172A] font-medium">{aiBanner.summary}</p>
                    {aiBanner.filledFields.length > 0 && (
                      <p className="text-[#0F5C4D]">
                        Auto-filled: {aiBanner.filledFields.join(', ')}. Please verify before submitting.
                      </p>
                    )}
                    {aiBanner.warnings.length > 0 && (
                      <p className="text-[#B45309]">{aiBanner.warnings[0]}</p>
                    )}
                  </div>
                )}
                {aiError && <p className="text-xs text-[#B91C1C]">{aiError}</p>}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5 sm:col-span-2">
                <label htmlFor="learner-name" className="block text-sm font-medium text-[#0F172A]">
                  Learner full name
                </label>
                <input
                  id="learner-name"
                  type="text"
                  value={learnerName}
                  onChange={(e) => setLearnerName(e.target.value)}
                  placeholder={copy.customerNamePlaceholder || 'Enter full name'}
                  className="w-full h-10 px-3.5 rounded-lg border border-[#D0D5DD] text-sm text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]/25 focus:border-[#0F5C4D]"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="grade-class" className="block text-sm font-medium text-[#0F172A]">
                  Grade / class ({settings.currentYear})
                </label>
                <select
                  id="grade-class"
                  value={gradeClassId}
                  onChange={(e) => setGradeClassId(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-[#D0D5DD] bg-white text-sm text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]/25 focus:border-[#0F5C4D]"
                >
                  {data.grades.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.className}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="fee-plan" className="block text-sm font-medium text-[#0F172A]">
                  {settings.country === 'UG' ? 'Day or boarding fee plan' : 'Fee plan'}
                </label>
                <select
                  id="fee-plan"
                  value={feePlanId}
                  onChange={(e) => setFeePlanId(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-[#D0D5DD] bg-white text-sm text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]/25 focus:border-[#0F5C4D]"
                >
                  {data.feePlans.map((fp) => (
                    <option key={fp.id} value={fp.id}>
                      {fp.name} — {formatMoney(fp.amount, settings.country)} / {(fp.cadence ?? 'term') === 'month' ? 'month' : 'term'}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="pt-5 border-t border-[#E4E7EC] space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="guardian-phone" className="block text-sm font-medium text-[#0F172A]">
                    Guardian WhatsApp / phone
                  </label>
                  <input
                    id="guardian-phone"
                    type="tel"
                    value={guardianPhone}
                    onChange={(e) => setGuardianPhone(e.target.value)}
                    placeholder={profile.phonePlaceholder}
                    className="w-full h-10 px-3.5 rounded-lg border border-[#D0D5DD] font-mono-num text-sm text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]/25 focus:border-[#0F5C4D]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="relationship" className="block text-sm font-medium text-[#0F172A]">
                    Relationship
                  </label>
                  <select
                    id="relationship"
                    value={relationship}
                    onChange={(e) => setRelationship(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-[#D0D5DD] bg-white text-sm text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]/25 focus:border-[#0F5C4D]"
                  >
                    <option>Mother</option>
                    <option>Father</option>
                    <option>Guardian</option>
                    <option>Sponsor</option>
                    <option>Grandparent</option>
                  </select>
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <label htmlFor="guardian-name" className="block text-sm font-medium text-[#0F172A]">
                    Guardian full name
                  </label>
                  <input
                    id="guardian-name"
                    type="text"
                    value={guardianName}
                    onChange={(e) => setGuardianName(e.target.value)}
                    placeholder="Enter primary contact full name"
                    className="w-full h-10 px-3.5 rounded-lg border border-[#D0D5DD] text-sm text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]/25 focus:border-[#0F5C4D]"
                  />
                </div>
              </div>

              {/* Duplicate match banner — never silently merges */}
              {matchingGuardians.length > 0 && (
                <div className="p-4 rounded-lg bg-[#EAF3F1] border border-[#C6DDD7] space-y-2.5 text-sm">
                  <p className="font-medium text-[#0F172A]">
                    Phone number matches existing guardian: {matchingGuardians[0].fullName}
                  </p>
                  <p className="text-xs text-[#475569]">
                    OmniGrow never silently merges contacts sharing a number. Choose how to save this record:
                  </p>
                  <div className="flex flex-col sm:flex-row gap-3 pt-1">
                    <label className="flex items-center gap-2 text-xs text-[#0F172A] cursor-pointer">
                      <input
                        type="radio"
                        name="guardian-match"
                        checked={guardianMatchChoice === 'link'}
                        onChange={() => setGuardianMatchChoice('link')}
                        className="accent-[#0F5C4D]"
                      />
                      Link sibling learner to {matchingGuardians[0].fullName}
                    </label>
                    <label className="flex items-center gap-2 text-xs text-[#0F172A] cursor-pointer">
                      <input
                        type="radio"
                        name="guardian-match"
                        checked={guardianMatchChoice === 'separate'}
                        onChange={() => setGuardianMatchChoice('separate')}
                        className="accent-[#0F5C4D]"
                      />
                      Keep as separate guardian
                    </label>
                  </div>
                </div>
              )}

              <label className="flex items-center gap-2 text-sm text-[#475569] cursor-pointer select-none pt-1">
                <input
                  type="checkbox"
                  checked={hasSecondGuardian}
                  onChange={(e) => setHasSecondGuardian(e.target.checked)}
                  className="rounded border-[#D0D5DD] accent-[#0F5C4D]"
                />
                Add a second parent / guardian
              </label>

              {hasSecondGuardian && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#0F172A]">
                      Guardian 2 full name
                    </label>
                    <input
                      type="text"
                      value={guardian2Name}
                      onChange={(e) => setGuardian2Name(e.target.value)}
                      placeholder="Enter secondary contact name"
                      className="w-full h-10 px-3 rounded-lg border border-[#D0D5DD] text-sm"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#0F172A]">
                      Guardian 2 phone / WhatsApp
                    </label>
                    <input
                      type="tel"
                      value={guardian2Phone}
                      onChange={(e) => setGuardian2Phone(e.target.value)}
                      placeholder={profile.phonePlaceholder}
                      className="w-full h-10 px-3 rounded-lg border border-[#D0D5DD] font-mono-num text-sm"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#0F172A]">
                      Relationship
                    </label>
                    <select
                      value={guardian2Relationship}
                      onChange={(e) => setGuardian2Relationship(e.target.value)}
                      className="w-full h-10 px-3 rounded-lg border border-[#D0D5DD] bg-white text-sm"
                    >
                      <option>Mother</option>
                      <option>Father</option>
                      <option>Guardian</option>
                      <option>Sponsor</option>
                    </select>
                  </div>
                </div>
              )}

              <label className="flex items-center gap-2 text-sm text-[#475569] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={payerIsDifferent}
                  onChange={(e) => setPayerIsDifferent(e.target.checked)}
                  className="rounded border-[#D0D5DD] accent-[#0F5C4D]"
                />
                Someone else pays school fees (different from Guardian 1)
              </label>

              {payerIsDifferent && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  <div className="space-y-1.5">
                    <label htmlFor="payer-name" className="block text-xs font-medium text-[#0F172A]">
                      Fee payer full name
                    </label>
                    <input
                      id="payer-name"
                      type="text"
                      value={payerName}
                      onChange={(e) => setPayerName(e.target.value)}
                      placeholder="Enter fee payer full name"
                      className="w-full h-10 px-3 rounded-lg border border-[#D0D5DD] text-sm"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="payer-phone" className="block text-xs font-medium text-[#0F172A]">
                      Fee payer phone / WhatsApp
                    </label>
                    <input
                      id="payer-phone"
                      type="tel"
                      value={payerPhone}
                      onChange={(e) => setPayerPhone(e.target.value)}
                      placeholder={profile.phonePlaceholder}
                      className="w-full h-10 px-3 rounded-lg border border-[#D0D5DD] font-mono-num text-sm"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Optional details controlled by the toggles above */}
            {(optFields.externalId || optFields.dob || optFields.notes) && (
              <div className="pt-4 border-t border-[#E4E7EC]">
                <button
                  type="button"
                  onClick={() => setShowOptional((v) => !v)}
                  className="flex items-center gap-1.5 text-xs font-medium text-[#475569] hover:text-[#0F172A] cursor-pointer"
                >
                  {showOptional ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  Optional details (add later if you prefer)
                </button>
                {showOptional && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
                    {optFields.externalId && (
                      <div className="space-y-1.5">
                        <label htmlFor="external-id" className="block text-xs font-medium text-[#0F172A]">
                          {profile.learnerIdLabel}
                        </label>
                        <input
                          id="external-id"
                          type="text"
                          value={externalId}
                          onChange={(e) => setExternalId(e.target.value)}
                          placeholder="Optional"
                          className="w-full h-10 px-3 rounded-lg border border-[#D0D5DD] font-mono-num text-sm"
                        />
                        <p className="text-[11px] text-[#64748B]">{profile.learnerIdHint}</p>
                      </div>
                    )}
                    {optFields.dob && (
                      <div className="space-y-1.5">
                        <label htmlFor="dob" className="block text-xs font-medium text-[#0F172A]">
                          Date of birth (optional)
                        </label>
                        <input
                          id="dob"
                          type="date"
                          value={dob}
                          onChange={(e) => setDob(e.target.value)}
                          className="w-full h-10 px-3 rounded-lg border border-[#D0D5DD] font-mono-num text-sm"
                        />
                      </div>
                    )}
                    {optFields.notes && (
                      <div className="space-y-1.5 sm:col-span-2">
                        <label htmlFor="school-notes" className="block text-xs font-medium text-[#0F172A]">
                          Notes (optional)
                        </label>
                        <input
                          id="school-notes"
                          type="text"
                          value={notes}
                          onChange={(e) => setNotes(e.target.value)}
                          placeholder={copy.notesPlaceholder || 'Preferred call time or extra details'}
                          className="w-full h-10 px-3 rounded-lg border border-[#D0D5DD] text-sm"
                        />
                      </div>
                    )}
                    {optFields.email && (
                      <div className="space-y-1.5">
                        <label htmlFor="school-email" className="block text-xs font-medium text-[#0F172A]">
                          {isSchool ? 'Primary contact email (optional)' : 'Email address (optional)'}
                        </label>
                        <input
                          id="school-email"
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="contact@example.com"
                          className="w-full h-10 px-3 rounded-lg border border-[#D0D5DD] text-sm"
                        />
                      </div>
                    )}
                    {optFields.emergencyContact && (
                      <div className="space-y-1.5">
                        <label htmlFor="school-emergency" className="block text-xs font-medium text-[#0F172A]">
                          Emergency contact (optional)
                        </label>
                        <input
                          id="school-emergency"
                          type="tel"
                          value={emergencyContact}
                          onChange={(e) => setEmergencyContact(e.target.value)}
                          placeholder={profile.phonePlaceholder}
                          className="w-full h-10 px-3 rounded-lg border border-[#D0D5DD] font-mono-num text-sm"
                        />
                      </div>
                    )}
                    {optFields.address && (
                      <div className="space-y-1.5 sm:col-span-2">
                        <label htmlFor="school-address" className="block text-xs font-medium text-[#0F172A]">
                          Address / area (optional)
                        </label>
                        <input
                          id="school-address"
                          type="text"
                          value={address}
                          onChange={(e) => setAddress(e.target.value)}
                          placeholder="Street, suburb, or city"
                          className="w-full h-10 px-3 rounded-lg border border-[#D0D5DD] text-sm"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Custom Form Designer Fields (School) */}
            {customFields.length > 0 && (
              <div className="pt-4 border-t border-[#E4E7EC] grid grid-cols-1 sm:grid-cols-2 gap-4">
                {customFields.map((fld) => {
                  const uploaded = pendingUploads.find((u) => u.fieldId === fld.id);
                  return (
                    <div
                      key={fld.id}
                      className={`space-y-1.5 ${
                        fld.type === 'textarea' || fld.type === 'file' ? 'sm:col-span-2' : ''
                      }`}
                    >
                      {fld.type !== 'checkbox' && (
                        <label className="block text-xs font-medium text-[#0F172A]">
                          {fld.label}
                          {fld.required && <span className="text-[#B91C1C] ml-0.5">*</span>}
                        </label>
                      )}
                      {fld.type === 'text' && (
                        <input
                          type="text"
                          value={customValues[fld.id] ?? ''}
                          onChange={(e) =>
                            setCustomValues((prev) => ({ ...prev, [fld.id]: e.target.value }))
                          }
                          placeholder={fld.placeholder}
                          className="w-full h-10 px-3 rounded-lg border border-[#D0D5DD] text-sm"
                        />
                      )}
                      {fld.type === 'number' && (
                        <input
                          type="number"
                          value={customValues[fld.id] ?? ''}
                          onChange={(e) =>
                            setCustomValues((prev) => ({ ...prev, [fld.id]: e.target.value }))
                          }
                          placeholder={fld.placeholder}
                          className="w-full h-10 px-3 rounded-lg border border-[#D0D5DD] font-mono-num text-sm"
                        />
                      )}
                      {fld.type === 'date' && (
                        <input
                          type="date"
                          value={customValues[fld.id] ?? ''}
                          onChange={(e) =>
                            setCustomValues((prev) => ({ ...prev, [fld.id]: e.target.value }))
                          }
                          className="w-full h-10 px-3 rounded-lg border border-[#D0D5DD] font-mono-num text-sm"
                        />
                      )}
                      {fld.type === 'textarea' && (
                        <textarea
                          rows={2}
                          value={customValues[fld.id] ?? ''}
                          onChange={(e) =>
                            setCustomValues((prev) => ({ ...prev, [fld.id]: e.target.value }))
                          }
                          placeholder={fld.placeholder}
                          className="w-full p-3 rounded-lg border border-[#D0D5DD] text-sm"
                        />
                      )}
                      {fld.type === 'select' && (
                        <select
                          value={customValues[fld.id] ?? ''}
                          onChange={(e) =>
                            setCustomValues((prev) => ({ ...prev, [fld.id]: e.target.value }))
                          }
                          className="w-full h-10 px-3 rounded-lg border border-[#D0D5DD] bg-white text-sm"
                        >
                          <option value="">Select an option...</option>
                          {(fld.options ?? []).map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      )}
                      {fld.type === 'checkbox' && (
                        <label className="flex items-center gap-2 text-xs text-[#0F172A] pt-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={customValues[fld.id] === 'Yes'}
                            onChange={(e) =>
                              setCustomValues((prev) => ({
                                ...prev,
                                [fld.id]: e.target.checked ? 'Yes' : '',
                              }))
                            }
                            className="accent-[#0F5C4D]"
                          />
                          <span>
                            {fld.label}
                            {fld.required && <span className="text-[#B91C1C] ml-0.5">*</span>}
                          </span>
                        </label>
                      )}
                      {fld.type === 'file' && (
                        <div className="p-3 rounded-lg border border-dashed border-[#D0D5DD] bg-[#F7F8FA] flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs text-[#475569] truncate">
                            {uploaded ? uploaded.fileName : `Attach file (auto-filed under ${fld.docCategory || 'Other'})`}
                          </span>
                          <div className="flex items-center gap-2">
                            {uploaded && fld.aiScanEnabled && (
                              <button
                                type="button"
                                onClick={() => void runAiScanOnUpload(uploaded)}
                                className="text-xs font-semibold text-[#0F5C4D] hover:underline cursor-pointer"
                              >
                                {aiScanningKey === fld.id ? 'Scanning...' : 'Scan with AI'}
                              </button>
                            )}
                            <label className="px-3 py-1.5 text-xs font-medium text-[#0F172A] bg-white border border-[#E4E7EC] rounded-lg cursor-pointer">
                              {uploaded ? 'Replace' : 'Upload'}
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp,application/pdf"
                                className="hidden"
                                onChange={(e) => {
                                  readFileUpload(
                                    e.target.files?.[0],
                                    fld.id,
                                    fld.label,
                                    fld.docCategory || 'Other',
                                    Boolean(fld.aiScanEnabled)
                                  );
                                  e.target.value = '';
                                }}
                              />
                            </label>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Attached DAM documents & packs */}
            {(() => {
              const attached = (data.damAssets ?? []).filter(
                (a) => a.showOnIntakeForm && isAssetAllowedForTenant(a, settings.sector, settings.country)
              );
              if (attached.length === 0) return null;
              return (
                <div className="p-4 rounded-lg bg-white border border-[#E4E7EC] space-y-2.5">
                  <p className="text-xs font-semibold text-[#0F172A]">
                    Attached school documents &amp; packs ({attached.length})
                  </p>
                  <div className="divide-y divide-[#F1F5F9]">
                    {attached.map((a) => (
                      <div key={a.id} className="py-2 flex items-center justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <p className="font-medium text-[#0F172A] truncate">{a.title}</p>
                          <p className="text-[11px] text-[#64748B] font-mono tabular-nums">
                            {a.fileName} · {formatBytes(a.sizeBytes)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            if (a.previewDataUrl) {
                              const link = document.createElement('a');
                              link.href = a.previewDataUrl;
                              link.download = a.fileName;
                              link.click();
                            } else {
                              downloadTextFile(a.fileName, a.csvSampleText || `${a.title} (${a.code})`, a.mimeType || 'text/plain');
                            }
                          }}
                          className="px-2.5 py-1 text-[11px] font-medium text-[#0F5C4D] bg-[#EAF3F1] hover:bg-[#DCECE8] rounded-md inline-flex items-center gap-1 shrink-0 cursor-pointer"
                        >
                          <Download className="w-3 h-3" />
                          Download
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}

            {/* Privacy notice & explicit consent */}
            <div className="p-4 rounded-lg bg-[#F7F8FA] border border-[#E4E7EC] space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A]">
                <ShieldCheck className="w-4 h-4 text-[#0F5C4D] shrink-0" />
                Privacy notice ({profile.privacyLaw})
              </div>
              <p className="text-xs text-[#475569] leading-relaxed">{profile.privacyNotice}</p>
              <label className="flex items-start gap-2.5 text-xs text-[#0F172A] cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={consentChecked}
                  onChange={(e) => setConsentChecked(e.target.checked)}
                  className="mt-0.5 accent-[#0F5C4D]"
                />
                <span>
                  I am the learner’s guardian (or authorised representative) and consent to{' '}
                  {settings.businessName} storing these details for enrolment and fee administration.
                </span>
              </label>
            </div>

            {formError && (
              <p className="text-sm text-[#B91C1C]" role="alert">
                {formError}
              </p>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="submit"
                className="px-6 py-2.5 rounded-lg bg-[#0F5C4D] hover:bg-[#0B4A3E] text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                {formConfig.submitLabel || 'Submit enrolment & draft invoice'}
              </button>
              <button
                type="button"
                onClick={handleSaveUniqueIntakeDraft}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg border border-[#D0D5DD] bg-white hover:border-[#0F5C4D] text-[#0F172A] text-sm font-medium cursor-pointer whitespace-nowrap"
              >
                <Bookmark className="w-4 h-4 text-[#0F5C4D]" />
                Save draft
              </button>
            </div>
            {isPublicPreview && (
              <div className="pt-4 border-t border-[#E4E7EC] space-y-2 text-xs text-[#475569]">
                <p className="font-semibold text-[#0F172A]">What happens next</p>
                <ol className="space-y-1 list-decimal list-inside">
                  <li>Your {copy.recordLabel.toLowerCase()} is saved and assigned a reference number.</li>
                  <li>We review your details and send your confirmation and invoice summary.</li>
                  <li>You receive a portal access code to track status and receipts anytime.</li>
                </ol>
              </div>
            )}
          </form>

          {!isPublicPreview && (
            <aside className="lg:col-span-4 space-y-4">
              <div className="bg-white border border-[#E4E7EC] rounded-xl p-5 space-y-3">
                <h3 className="text-sm font-semibold text-[#0F172A]">What this submission creates</h3>
                <ol className="space-y-2.5 text-sm text-[#475569]">
                  <li>1. Guardian contact (phone-matched, never silently merged)</li>
                  <li>2. Learner record linked to the guardian</li>
                  <li>3. {settings.currentTerm} {settings.currentYear} enrolment in {selectedGrade?.className || 'selected class'}</li>
                  <li>
                    4. Draft invoice for{' '}
                    <span className="font-mono-num text-[#0F172A] font-medium">
                      {formatMoney(selectedPlan?.amount ?? 0, settings.country)}
                    </span>{' '}
                    awaiting bursar approval
                  </li>
                </ol>
              </div>
              <p className="text-xs text-[#64748B] leading-relaxed">
                ID numbers, medical records, attendance, and marks are intentionally deferred so
                day-one onboarding stays fast and compliant.
              </p>
            </aside>
          )}
        </div>
      )}

      {/* SALON FORM */}
      {!isSchool && !salonReceipt && (
        <div className={`grid grid-cols-1 ${isPublicPreview ? 'max-w-2xl mx-auto' : 'lg:grid-cols-12'} gap-8 items-start`}>
          <form
            onSubmit={handleSalonSubmit}
            className={`${isPublicPreview ? '' : 'lg:col-span-8'} bg-white border border-[#E4E7EC] rounded-xl p-6 md:p-8 space-y-6`}
          >
            {atFreeCap && (
              <div className="p-3.5 rounded-lg bg-[#FEF3C7] text-[#92400E] text-sm flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Free plan cap reached ({settings.freeCap} {copy.customerLabelPlural.toLowerCase()}). Existing {copy.customerLabelPlural.toLowerCase()} can still book, or upgrade in Plans.
                </span>
              </div>
            )}

            {renderCrmPrefillBar()}

            {/* Save & Resume Draft + Mobile Progress Stepper */}
            {(() => {
              const stepSelectionDone = Boolean(selectedService);
              const stepDetailsDone =
                clientName.trim().length >= 2 &&
                (clientPhone.replace(/\D+/g, '').length >= 7 || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()));
              const stepConsentDone = !isPropertyRental || rentalPath === 'viewing' || creditCheckConsent;
              const jumpTo = (elId: string) => {
                const el = document.getElementById(elId);
                if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
              };
              return (
                <div className="space-y-3">
                  {/* Compact mobile step progress bar */}
                  <div className="md:hidden grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#F7F8FA] border border-[#E4E7EC]" aria-label="Form progress">
                    {[
                      { id: 'intake-step-selection', label: isPropertyRental ? '1. Unit' : '1. Pick', done: stepSelectionDone },
                      { id: 'intake-step-details', label: '2. Details', done: stepDetailsDone },
                      { id: 'intake-step-docs', label: isPropertyRental && rentalPath === 'viewing' ? '3. Time' : '3. Docs', done: stepConsentDone },
                      { id: 'intake-step-review', label: '4. Fees', done: stepSelectionDone && stepDetailsDone && stepConsentDone },
                    ].map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => jumpTo(st.id)}
                        className={`py-1.5 px-1 rounded-lg text-[11px] font-semibold truncate cursor-pointer transition-colors ${
                          st.done
                            ? 'bg-[#EAF3F1] text-[#0F5C4D]'
                            : 'bg-white text-[#64748B] border border-[#E4E7EC]'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>

                  {/* Save & Resume Draft Bar */}
                  <div className="px-3 py-2.5 rounded-lg bg-[#F7F8FA] border border-[#E4E7EC] space-y-2 text-[11px]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-[#475569]">
                        <Bookmark className="w-3.5 h-3.5 text-[#0F5C4D] shrink-0" />
                        {draftStatus ? (
                          <span className="font-medium text-[#0F5C4D]">{draftStatus}</span>
                        ) : savedDraftAvailable ? (
                          <span>You have a saved draft on this device.</span>
                        ) : (
                          <span>Need to finish later? Save a draft for a unique resume link.</span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {savedDraftAvailable && (
                          <>
                            <button
                              type="button"
                              onClick={handleResumeLocalIntakeDraft}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white border border-[#0F5C4D]/40 text-[#0F5C4D] font-semibold hover:bg-[#EAF3F1] cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" />
                              Resume
                            </button>
                            <button
                              type="button"
                              onClick={handleClearIntakeDraft}
                              className="text-[#64748B] hover:text-[#B91C1C] cursor-pointer"
                            >
                              Clear
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={handleSaveUniqueIntakeDraft}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-[#D0D5DD] hover:border-[#0F5C4D] text-[#0F172A] font-semibold cursor-pointer"
                        >
                          <Bookmark className="w-3 h-3 text-[#0F5C4D]" />
                          Save draft
                        </button>
                      </div>
                    </div>
                    {draftResumeUrl && (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          readOnly
                          value={draftResumeUrl}
                          aria-label="Unique draft resume link"
                          className="flex-1 h-8 px-2.5 rounded-md border border-[#C6DDD7] bg-white font-mono text-[11px] text-[#0F172A] min-w-0"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(draftResumeUrl).catch(() => {});
                            setDraftStatus('Unique resume link copied.');
                            onNotify('Resume link copied to clipboard.');
                          }}
                          className="h-8 px-2.5 rounded-md bg-white border border-[#0F5C4D]/40 text-[#0F5C4D] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <Copy className="w-3 h-3" />
                          Copy
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            {isPropertyRental && (
              <div id="intake-step-selection" className="space-y-4">
                {/* Separate Apply vs Viewing paths (synced with ?mode= URL param) */}
                <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#F2F4F7] rounded-xl border border-[#E4E7EC]" role="tablist" aria-label="Application or viewing">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={rentalPath === 'apply'}
                    onClick={() => handleSwitchRentalPath('apply')}
                    className={`h-9 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      rentalPath === 'apply'
                        ? 'bg-white text-[#0F5C4D] shadow-xs'
                        : 'text-[#64748B] hover:text-[#0F172A]'
                    }`}
                  >
                    Apply now
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={rentalPath === 'viewing'}
                    onClick={() => handleSwitchRentalPath('viewing')}
                    className={`h-9 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      rentalPath === 'viewing'
                        ? 'bg-white text-[#0F5C4D] shadow-xs'
                        : 'text-[#64748B] hover:text-[#0F172A]'
                    }`}
                  >
                    Book a viewing
                  </button>
                </div>

                {/* Unit card ABOVE the form: rent, deposit, screening fee & qualifying criteria up front */}
                <div className="p-4 rounded-xl bg-[#EAF3F1]/55 border border-[#0F5C4D]/25 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-[#0F172A]">
                        {selectedService
                          ? `${selectedProperty ? `${selectedProperty} · ` : ''}${selectedService.name}`
                          : effectiveServices.length === 0
                          ? 'No vacant units available'
                          : 'Unit terms & qualifying criteria'}
                      </p>
                      <p className="text-[11px] text-[#475569] mt-0.5">
                        {selectedService
                          ? rentalPath === 'viewing'
                            ? 'Book a free viewing first — no credit check, documents, or screening fee needed to view.'
                            : 'Same written criteria apply to every applicant. No screening fee is charged until availability and documents are confirmed.'
                          : effectiveServices.length === 0
                          ? 'There are no vacant units listed in this workspace right now. Add units in Setup to open applications.'
                          : 'Choose a property and unit below to see exact monthly rent and deposit.'}
                      </p>
                    </div>
                    <span className="text-[11px] font-semibold text-[#0F5C4D] bg-white border border-[#C6DDD7] px-2.5 py-1 rounded-lg whitespace-nowrap">
                      {rentalPath === 'viewing'
                        ? 'Viewing: Free'
                        : rentalPolicy.screeningFeePayer === 'landlord'
                        ? 'Screening: Landlord pays'
                        : `Screening fee: ${formatMoney(rentalPolicy.screeningFeeAmount, settings.country)}`}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[11px]">
                    <div className="p-2.5 rounded-lg bg-white border border-[#E4E7EC]">
                      <p className="text-[#64748B]">Monthly rent</p>
                      <p className="font-mono-num font-semibold text-[#0F172A] mt-0.5">
                        {selectedService ? formatMoney(computedTotalPrice, settings.country) : 'Select a unit'}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-lg bg-white border border-[#E4E7EC]">
                      <p className="text-[#64748B]">Refundable deposit</p>
                      <p className="font-mono-num font-semibold text-[#0F172A] mt-0.5">
                        {selectedService
                          ? formatMoney(computedDepositAmount || computedTotalPrice, settings.country)
                          : 'Select a unit'}
                      </p>
                      <p className="text-[10px] text-[#64748B] mt-0.5">
                        Held in trust · earns interest · 7/14/21-day refund
                      </p>
                    </div>
                    <div className="p-2.5 rounded-lg bg-white border border-[#E4E7EC]">
                      <p className="text-[#64748B]">Screening report</p>
                      <p className="font-semibold text-[#0F172A] mt-0.5">
                        {rentalPolicy.screeningFeePayer === 'landlord'
                          ? 'No fee to applicant'
                          : `${formatMoney(rentalPolicy.screeningFeeAmount, settings.country)} · reusable ${rentalPolicy.reusableReportDays} days`}
                      </p>
                      <p className="text-[10px] text-[#64748B] mt-0.5">
                        Refunded if no credit check is run
                      </p>
                    </div>
                  </div>

                  {rentalPath === 'apply' && (
                    <div className="pt-1">
                      <p className="text-[11px] font-semibold text-[#0F172A] mb-1">Written qualifying criteria</p>
                      <ul className="space-y-1 text-[11px] text-[#334155] list-disc list-inside">
                        {rentalPolicy.qualifyingCriteria.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {isPropertyRental ? (
                <>
                  <div className="space-y-1.5">
                    <label htmlFor="property-select" className="block text-sm font-medium text-[#0F172A]">
                      Property
                    </label>
                    <select
                      id="property-select"
                      value={selectedProperty}
                      disabled={rentalPropertyOptions.length === 0}
                      onChange={(e) => {
                        const nextProp = e.target.value;
                        setSelectedProperty(nextProp);
                        setServiceId('');
                        setStaffId('');
                      }}
                      className="w-full h-10 pl-3 pr-8 rounded-lg border border-[#D0D5DD] bg-white disabled:bg-[#F7F8FA] disabled:text-[#94A3B8] text-sm"
                    >
                      <option value="">
                        {rentalPropertyOptions.length === 0 ? 'No vacant units' : 'Select a property'}
                      </option>
                      {rentalPropertyOptions.map((prop) => (
                        <option key={prop} value={prop}>
                          {prop}
                        </option>
                      ))}
                    </select>
                    <p className="text-[11px] text-[#64748B]">
                      {rentalPropertyOptions.length === 0
                        ? 'No vacant properties listed right now.'
                        : 'Filter available units by property.'}
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="service-select" className="block text-sm font-medium text-[#0F172A]">
                      Unit
                    </label>
                    <select
                      id="service-select"
                      value={serviceId}
                      disabled={effectiveServices.length === 0 || (Boolean(selectedProperty) && filteredRentalUnits.length === 0)}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setServiceId(nextId);
                        const matched = rentalUnitMeta.find((m) => m.service.id === nextId);
                        if (matched?.resource) {
                          setStaffId(matched.resource.id);
                          if (!selectedProperty) setSelectedProperty(matched.propertyName);
                        }
                      }}
                      className="w-full h-10 pl-3 pr-8 rounded-lg border border-[#D0D5DD] bg-white disabled:bg-[#F7F8FA] disabled:text-[#94A3B8] text-sm"
                    >
                      <option value="">
                        {effectiveServices.length === 0 || (selectedProperty && filteredRentalUnits.length === 0)
                          ? 'No vacant units'
                          : 'Select a unit'}
                      </option>
                      {(selectedProperty ? filteredRentalUnits : rentalUnitMeta).map((item) => (
                        <option key={item.service.id} value={item.service.id}>
                          {item.service.name}
                        </option>
                      ))}
                    </select>
                    {selectedService ? (
                      <p className="text-[11px] text-[#475569] font-mono-num">
                        Rent: {formatMoney(computedTotalPrice, settings.country)}/mo · Deposit:{' '}
                        {formatMoney(computedDepositAmount || computedTotalPrice, settings.country)} · Screening fee:{' '}
                        {rentalPolicy.screeningFeePayer === 'landlord'
                          ? 'Landlord pays'
                          : formatMoney(rentalPolicy.screeningFeeAmount, settings.country)}
                      </p>
                    ) : (
                      <p className="text-[11px] text-[#64748B]">
                        {effectiveServices.length === 0
                          ? 'No vacant units available — submission disabled.'
                          : 'Rent, deposit, and screening fee appear here (read-only).'}
                      </p>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <div className="space-y-1.5">
                    <label htmlFor="service-select" className="block text-sm font-medium text-[#0F172A]">
                      {copy.offeringLabel}
                    </label>
                    <select
                      id="service-select"
                      value={serviceId}
                      onChange={(e) => setServiceId(e.target.value)}
                      className="w-full h-10 pl-3 pr-8 rounded-lg border border-[#D0D5DD] bg-white text-sm"
                    >
                      {data.services.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} — {formatMoney(s.price, settings.country)}
                          {copy.isMultiDayDefault ? ` / ${copy.durationUnitSingular}` : ''}
                        </option>
                      ))}
                    </select>
                    {selectedService && (
                      <p className="text-[11px] text-[#64748B] font-mono-num">
                        {!copy.isMultiDayDefault && selectedService.durationMinutes
                          ? `Duration: ${formatDurationLabel(selectedService.durationMinutes)}`
                          : `Rate per ${copy.durationUnitSingular}`}
                        {settings.requireDeposit && computedDepositAmount > 0
                          ? ` · Deposit: ${formatMoney(computedDepositAmount, settings.country)}`
                          : ''}
                      </p>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="staff-select" className="block text-sm font-medium text-[#0F172A]">
                      {copy.resourceLabel}
                    </label>
                    <select
                      id="staff-select"
                      value={staffId}
                      onChange={(e) => setStaffId(e.target.value)}
                      className="w-full h-10 px-3 rounded-lg border border-[#D0D5DD] bg-white text-sm"
                    >
                      {data.staff.length > 0 && (
                        <option value={ANY_STYLIST_ID}>
                          Any available {copy.resourceLabel.toLowerCase()}
                        </option>
                      )}
                      {data.staff.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.name}
                          {st.chairLabel || st.role ? ` · ${st.chairLabel || st.role}` : ''}
                          {st.arrangement === 'chair_renter' ? ' (independent)' : ''}
                        </option>
                      ))}
                    </select>
                    {isAnyStylist ? (
                      <p className="text-[11px] text-[#64748B]">
                        We&apos;ll assign the first free {copy.resourceLabel.toLowerCase()} for your chosen time.
                      </p>
                    ) : selectedStaff?.workingDays && selectedStaff.workingDays.length > 0 ? (
                      <p className="text-[11px] text-[#64748B] font-mono-num">
                        Available: {selectedStaff.workingDays.join(', ')}
                        {` · ${selectedStaff.startHour || settings.openHour || '08:30'}–${selectedStaff.endHour || settings.closeHour || '17:30'}`}
                      </p>
                    ) : null}
                  </div>
                </>
              )}

              {/* Booking Mode Selector: Single / Multi-day / Group (only when service supports it) */}
              {supportsMultiDayOrGroup && (
                <div className="sm:col-span-2 space-y-2 pt-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-medium text-[#0F172A]">Booking type</span>
                    <div className="inline-flex flex-wrap bg-[#F2F4F7] p-1 rounded-lg border border-[#E4E7EC]">
                      {(
                        [
                          { id: 'single', label: modeLabels.single },
                          { id: 'multi_day', label: modeLabels.multi_day },
                          { id: 'group', label: modeLabels.group },
                        ] as { id: 'single' | 'multi_day' | 'group'; label: string }[]
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setBookingMode(m.id);
                            if (m.id === 'multi_day' && endDate <= bookingDate) {
                              setEndDate(addDaysIso(bookingDate, 1));
                            }
                            if (m.id === 'multi_day' && pricingBasis === 'per_booking') {
                              setPricingBasis('per_day');
                            }
                            if (m.id === 'group') {
                              setPartySize((p) => (p < 2 ? 2 : p));
                              if (pricingBasis === 'per_booking') {
                                setPricingBasis('per_person');
                              }
                            }
                          }}
                          className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer transition-colors whitespace-nowrap ${
                            bookingMode === m.id
                              ? 'bg-white text-[#0F5C4D] shadow-xs'
                              : 'text-[#64748B] hover:text-[#0F172A]'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Dates */}
              <div className="space-y-1.5">
                <label htmlFor="booking-date" className="block text-sm font-medium text-[#0F172A]">
                  {isPropertyRental
                    ? rentalPath === 'apply'
                      ? 'Preferred move-in date'
                      : 'Viewing date'
                    : bookingMode === 'multi_day'
                    ? copy.startDateLabel
                    : 'Date'}
                </label>
                <input
                  id="booking-date"
                  type="date"
                  value={bookingDate}
                  onChange={(e) => {
                    userPickedDateRef.current = true;
                    const nextStart = e.target.value;
                    setBookingDate(nextStart);
                    if (bookingMode === 'multi_day' && endDate < nextStart) {
                      setEndDate(addDaysIso(nextStart, 1));
                    }
                  }}
                  className="w-full h-10 px-3 rounded-lg border border-[#D0D5DD] font-mono-num text-sm"
                />
                {isPropertyRental && rentalPath === 'apply' && (
                  <p className="text-[11px] text-[#64748B]">
                    Target date only — lease start is confirmed after approval.
                  </p>
                )}
              </div>

              {bookingMode === 'multi_day' ? (
                <div className="space-y-1.5">
                  <label htmlFor="booking-end-date" className="block text-sm font-medium text-[#0F172A]">
                    {copy.endDateLabel}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="booking-end-date"
                      type="date"
                      min={bookingDate}
                      value={effectiveEndDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full h-10 px-3 rounded-lg border border-[#D0D5DD] font-mono-num text-sm"
                    />
                    <span className="px-2.5 h-10 inline-flex items-center rounded-lg bg-[#EAF3F1] text-[#0F5C4D] text-xs font-mono-num font-semibold whitespace-nowrap shrink-0">
                      {durationDays}{' '}
                      {durationDays === 1 ? copy.durationUnitSingular : copy.durationUnitPlural}
                    </span>
                  </div>
                </div>
              ) : isPropertyRental && rentalPath === 'apply' ? (
                <div className="space-y-1.5">
                  <label htmlFor="rental-occupants" className="block text-sm font-medium text-[#0F172A]">
                    Occupants
                  </label>
                  <input
                    id="rental-occupants"
                    type="number"
                    min="1"
                    max="20"
                    value={occupantsCount}
                    onChange={(e) => setOccupantsCount(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-[#D0D5DD] font-mono-num text-sm"
                  />
                </div>
              ) : (
                optFields.preferredTime && (
                  <div className="space-y-1.5">
                    <label className="block text-sm font-medium text-[#0F172A]">
                      {isPropertyRental ? 'Viewing time' : copy.timeFieldLabel || 'Selected slot'}
                    </label>
                    {!copy.preferSlotGrid || activeDuration >= 180 ? (
                      <select
                        value={bookingTime}
                        onChange={(e) => setBookingTime(e.target.value)}
                        className="w-full h-10 px-3 rounded-lg border border-[#D0D5DD] bg-white font-mono-num text-sm"
                      >
                        {dayAvailability.slots.map((slot) => (
                          <option key={slot.time} value={slot.time} disabled={!slot.available}>
                            {slot.time}
                            {slot.available
                              ? activeDuration >= 60
                                ? ` · ${formatDurationLabel(activeDuration)}`
                                : ' · Open'
                              : slot.reason === 'booked'
                              ? ' (Booked)'
                              : slot.reason === 'off_day'
                              ? ' (Unavailable)'
                              : ' (Overlap)'}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <div className="h-10 px-3 rounded-lg border border-[#E4E7EC] bg-[#F7F8FA] flex items-center justify-between text-sm">
                        <span className="font-mono-num font-medium text-[#0F172A] inline-flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-[#0F5C4D]" />
                          {openSlots.length > 0 ? bookingTime : 'No open slots'}
                        </span>
                        <span className="text-[11px] text-[#64748B]">
                          {dayAvailability.isHoliday
                            ? 'Closed: public holiday'
                            : dayAvailability.isOffDay
                            ? 'Day off'
                            : `${openSlots.length} of ${TIME_SLOTS.length} open`}
                        </span>
                      </div>
                    )}
                  </div>
                )
              )}

              {/* Group / Party size + Arrival time */}
              {(bookingMode === 'multi_day' || bookingMode === 'group') && (
                <div className="sm:col-span-2 p-4 rounded-xl bg-[#F7F8FA] border border-[#E4E7EC] space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[#0F172A] inline-flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-[#0F5C4D]" />
                      {bookingMode === 'group'
                        ? `Group & ${copy.customerLabelPlural.toLowerCase()} details`
                        : `${copy.customerLabelPlural} & rate basis`}
                    </p>
                    <span className="text-xs font-mono-num font-semibold text-[#0F5C4D]">
                      Est. total: {formatMoney(computedTotalPrice, settings.country)}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <label htmlFor="party-size" className="block text-xs font-medium text-[#475569]">
                        Number of {copy.customerLabelPlural.toLowerCase()}
                      </label>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPartySize((p) => Math.max(1, p - 1))}
                          className="w-9 h-9 rounded-lg border border-[#D0D5DD] bg-white text-sm font-semibold text-[#0F172A] hover:border-[#0F5C4D] cursor-pointer"
                          aria-label="Decrease count"
                        >
                          −
                        </button>
                        <input
                          id="party-size"
                          type="number"
                          min={1}
                          max={50}
                          value={partySize}
                          onChange={(e) => setPartySize(Math.min(50, Math.max(1, Number(e.target.value) || 1)))}
                          className="w-full h-9 px-2 text-center rounded-lg border border-[#D0D5DD] bg-white font-mono-num text-sm"
                        />
                        <button
                          type="button"
                          onClick={() => setPartySize((p) => Math.min(50, p + 1))}
                          className="w-9 h-9 rounded-lg border border-[#D0D5DD] bg-white text-sm font-semibold text-[#0F172A] hover:border-[#0F5C4D] cursor-pointer"
                          aria-label="Increase count"
                        >
                          +
                        </button>
                      </div>
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="pricing-basis" className="block text-xs font-medium text-[#475569]">
                        Rate calculation
                      </label>
                      <select
                        id="pricing-basis"
                        value={pricingBasis}
                        onChange={(e) =>
                          setPricingBasis(
                            e.target.value as 'per_booking' | 'per_day' | 'per_person' | 'per_person_per_day'
                          )
                        }
                        className="w-full h-9 px-2.5 rounded-lg border border-[#D0D5DD] bg-white text-xs"
                      >
                        <option value="per_booking">Flat rate per booking</option>
                        <option value="per_day">Per {copy.durationUnitSingular}</option>
                        <option value="per_person">Per {copy.customerLabel.toLowerCase()}</option>
                        <option value="per_person_per_day">
                          Per {copy.customerLabel.toLowerCase()} / {copy.durationUnitSingular}
                        </option>
                      </select>
                    </div>
                    {bookingMode === 'multi_day' && (
                      <div className="space-y-1">
                        <label htmlFor="arrival-time" className="block text-xs font-medium text-[#475569]">
                          Arrival / check-in time
                        </label>
                        <select
                          id="arrival-time"
                          value={bookingTime}
                          onChange={(e) => setBookingTime(e.target.value)}
                          className="w-full h-9 px-2.5 rounded-lg border border-[#D0D5DD] bg-white font-mono-num text-xs"
                        >
                          {TIME_SLOTS.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    {(bookingMode === 'group' || partySize > 1) && (
                      <div className="space-y-1 sm:col-span-2">
                        <label htmlFor="group-name" className="block text-xs font-medium text-[#475569]">
                          Group / party name (optional)
                        </label>
                        <input
                          id="group-name"
                          type="text"
                          value={groupName}
                          onChange={(e) => setGroupName(e.target.value)}
                          placeholder="e.g. Group, team, or organisation name"
                          className="w-full h-9 px-3 rounded-lg border border-[#D0D5DD] bg-white text-xs"
                        />
                      </div>
                    )}
                    {(bookingMode === 'group' || partySize > 1) && (
                      <div className="space-y-1 sm:col-span-3">
                        <label htmlFor="guest-names" className="block text-xs font-medium text-[#475569]">
                          Additional {copy.customerLabel.toLowerCase()} names (optional, comma-separated)
                        </label>
                        <input
                          id="guest-names"
                          type="text"
                          value={guestNames}
                          onChange={(e) => setGuestNames(e.target.value)}
                          placeholder="e.g. First Last, First Last"
                          className="w-full h-9 px-3 rounded-lg border border-[#D0D5DD] bg-white text-xs"
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}

              {bookingMode === 'multi_day' && multiDayConflict && (
                <div className="sm:col-span-2 p-3.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C]">
                  {selectedStaff?.name} already has a {copy.recordLabel.toLowerCase()} overlapping{' '}
                  <span className="font-mono-num font-semibold">{multiDayConflict.date}</span>
                  {multiDayConflict.endDate ? ` to ${multiDayConflict.endDate}` : ''}. Pick different dates or another {copy.resourceLabel.toLowerCase()}.
                </div>
              )}

              {bookingMode !== 'multi_day' &&
                !(isPropertyRental && rentalPath === 'apply') &&
                optFields.preferredTime &&
                (copy.preferSlotGrid && activeDuration < 180 ? (
                <div className="sm:col-span-2 space-y-2.5 pt-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-medium text-[#0F172A]">
                      Available time slots for{' '}
                      <span className="text-[#0F5C4D]">
                        {isAnyStylist
                          ? `any available ${copy.resourceLabel.toLowerCase()}`
                          : selectedStaff?.name || `selected ${copy.resourceLabel.toLowerCase()}`}
                      </span>
                      {bookingDate ? (
                        <>
                          {' '}on <span className="font-medium text-[#0F172A]">{formatFriendlyDate(bookingDate)}</span>
                        </>
                      ) : null}
                    </p>
                    <span className="text-[11px] text-[#64748B]">
                      Duration: {formatDurationLabel(activeDuration)}
                      {!dayAvailability.isOffDay && openSlots.length > 0 ? ' · Click an open time' : ''}
                    </span>
                  </div>

                  {dayAvailability.isOffDay ? (
                    <div className="p-3.5 rounded-lg bg-[#FEF3C7]/60 border border-[#FDE68A] flex flex-wrap items-center justify-between gap-3 text-xs text-[#92400E]">
                      <span>
                        {dayAvailability.isHoliday
                          ? `Closed on ${formatFriendlyDate(bookingDate)} for ${dayAvailability.holidayName || 'a public holiday'}.`
                          : isAnyStylist
                          ? `All ${copy.resourcePlural.toLowerCase()} are off on ${dayAvailability.dayShort}.`
                          : `${selectedStaff?.name} isn't available on ${dayAvailability.dayShort} (available ${(selectedStaff?.workingDays ?? []).join(', ')}).`}
                      </span>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {dayAvailability.isHoliday && !isPublicPreview && (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateData((prev) => {
                                const cur = prev.settings.holidayOverrides ?? [];
                                if (cur.includes(bookingDate)) return prev;
                                return {
                                  ...prev,
                                  settings: {
                                    ...prev.settings,
                                    holidayOverrides: [...cur, bookingDate],
                                  },
                                };
                              })
                            }
                            className="px-3 py-1.5 bg-[#0F5C4D] text-white hover:bg-[#0B4A3E] font-semibold rounded-md cursor-pointer"
                          >
                            Open on this holiday
                          </button>
                        )}
                        {nextOpenDay && (
                          <button
                            type="button"
                            onClick={() => {
                              setBookingDate(nextOpenDay.date);
                              setBookingTime(nextOpenDay.firstTime);
                            }}
                            className="px-3 py-1.5 bg-white border border-[#F59E0B]/50 text-[#92400E] hover:bg-[#FFFBEB] font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <CalendarDays className="w-3.5 h-3.5" />
                            Next open: {formatFriendlyDate(nextOpenDay.date)}
                          </button>
                        )}
                      </div>
                    </div>
                  ) : openSlots.length === 0 ? (
                    <div className="p-3.5 rounded-lg bg-[#F7F8FA] border border-[#E4E7EC] flex flex-wrap items-center justify-between gap-3 text-xs text-[#475569]">
                      <span>
                        All slots are booked for {isAnyStylist ? `all ${copy.resourcePlural.toLowerCase()}` : selectedStaff?.name} on{' '}
                        <span className="font-medium text-[#0F172A]">{formatFriendlyDate(bookingDate)}</span>.
                      </span>
                      {nextOpenDay && (
                        <button
                          type="button"
                          onClick={() => {
                            setBookingDate(nextOpenDay.date);
                            setBookingTime(nextOpenDay.firstTime);
                          }}
                          className="px-3 py-1.5 bg-[#0F5C4D] text-white hover:bg-[#0B4A3E] font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                        >
                          <CalendarDays className="w-3.5 h-3.5" />
                          Jump to {nextOpenDay.dayShort} {nextOpenDay.date} ({nextOpenDay.count} open)
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-8 gap-2">
                      {dayAvailability.slots.map((slot) => {
                        const isSelected = slot.available && bookingTime === slot.time;
                        return (
                          <button
                            key={slot.time}
                            type="button"
                            disabled={!slot.available}
                            aria-pressed={isSelected}
                            onClick={() => setBookingTime(slot.time)}
                            title={
                              slot.available
                                ? `Book ${slot.time} with ${selectedStaff?.name || copy.resourceLabel.toLowerCase()}`
                                : slot.reason === 'booked'
                                ? `Booked (${slot.conflictLabel || 'reserved'})`
                                : `Unavailable — overlaps ${slot.conflictLabel || 'another booking'}`
                            }
                            className={`px-2 py-2 rounded-lg border text-center transition-colors ${
                              isSelected
                                ? 'bg-[#0F5C4D] border-[#0F5C4D] text-white cursor-pointer'
                                : slot.available
                                ? 'bg-white border-[#D0D5DD] text-[#0F172A] hover:border-[#0F5C4D] hover:bg-[#EAF3F1]/40 cursor-pointer'
                                : 'bg-[#F7F8FA] border-[#E4E7EC] text-[#94A3B8] cursor-not-allowed'
                            }`}
                          >
                            <span
                              className={`block font-mono-num text-xs font-semibold ${
                                !slot.available ? 'line-through' : ''
                              }`}
                            >
                              {slot.time}
                            </span>
                            <span
                              className={`block text-[10px] mt-0.5 ${
                                isSelected
                                  ? 'text-white/85'
                                  : slot.available
                                  ? 'text-[#0F5C4D]'
                                  : 'text-[#94A3B8]'
                              }`}
                            >
                              {slot.available
                                ? isSelected
                                  ? 'Selected'
                                  : 'Open'
                                : slot.reason === 'booked'
                                ? 'Booked'
                                : 'Overlap'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
                ) : (
                  (dayAvailability.isOffDay || openSlots.length === 0 || slotConflict) && (
                    <div className="sm:col-span-2 p-3.5 rounded-lg bg-[#FEF3C7]/60 border border-[#FDE68A] flex flex-wrap items-center justify-between gap-3 text-xs text-[#92400E]">
                      <span>
                        {dayAvailability.isOffDay
                          ? dayAvailability.isHoliday
                            ? `Closed on ${formatFriendlyDate(bookingDate)} for ${dayAvailability.holidayName || 'a public holiday'}.`
                            : `${selectedStaff?.name} isn't available on ${dayAvailability.dayShort} (available ${(selectedStaff?.workingDays ?? []).join(', ')}).`
                          : openSlots.length === 0
                          ? `All start times are unavailable for ${selectedStaff?.name} on ${formatFriendlyDate(bookingDate)}.`
                          : `${selectedStaff?.name} already has a ${copy.recordLabel.toLowerCase()} at ${bookingTime} on ${formatFriendlyDate(bookingDate)}. Choose another time or ${copy.resourceLabel.toLowerCase()}.`}
                      </span>
                      {nextOpenDay && (
                        <button
                          type="button"
                          onClick={() => {
                            setBookingDate(nextOpenDay.date);
                            setBookingTime(nextOpenDay.firstTime);
                          }}
                          className="px-3 py-1.5 bg-white border border-[#F59E0B]/50 text-[#92400E] hover:bg-[#FFFBEB] font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                        >
                          <CalendarDays className="w-3.5 h-3.5" />
                          Next open: {formatFriendlyDate(nextOpenDay.date)}
                        </button>
                      )}
                    </div>
                  )
                ))}
              <div id="intake-step-details" className="sm:col-span-2 pt-4 mt-2 border-t border-[#E4E7EC]">
                <p className="text-xs font-semibold text-[#0F172A] mb-3">Your details</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label htmlFor="client-name" className="block text-sm font-medium text-[#0F172A]">
                      {isPublicPreview ? 'Your name' : `${copy.customerLabel} name`}
                    </label>
                    <input
                      id="client-name"
                      type="text"
                      value={clientName}
                      onChange={(e) => setClientName(e.target.value)}
                      placeholder={copy.customerNamePlaceholder}
                      className="w-full h-10 px-3.5 rounded-lg border border-[#D0D5DD] text-sm focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]/25 focus:border-[#0F5C4D]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="client-phone" className="block text-sm font-medium text-[#0F172A]">
                      {isPublicPreview ? 'Your WhatsApp number' : `${copy.customerLabel} WhatsApp / phone`}
                    </label>
                    <input
                      id="client-phone"
                      type="tel"
                      value={clientPhone}
                      onChange={(e) => setClientPhone(e.target.value)}
                      placeholder={profile.phonePlaceholder}
                      className="w-full h-10 px-3.5 rounded-lg border border-[#D0D5DD] font-mono-num text-sm focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]/25 focus:border-[#0F5C4D]"
                    />
                  </div>
                </div>
                {!isPublicPreview && matchingClients.length > 0 && (
                  <div className="mt-3 p-4 rounded-lg bg-[#EAF3F1] border border-[#C6DDD7] space-y-2.5 text-sm">
                    <p className="font-medium text-[#0F172A]">
                      Existing {copy.customerLabel.toLowerCase()} shares this number: {matchingClients[0].fullName}
                    </p>
                    <div className="flex flex-col sm:flex-row gap-3">
                      <label className="flex items-center gap-2 text-xs text-[#0F172A] cursor-pointer">
                        <input
                          type="radio"
                          name="client-match"
                          checked={clientMatchChoice === 'link'}
                          onChange={() => setClientMatchChoice('link')}
                          className="accent-[#0F5C4D]"
                        />
                        Book under {matchingClients[0].fullName}
                      </label>
                      <label className="flex items-center gap-2 text-xs text-[#0F172A] cursor-pointer">
                        <input
                          type="radio"
                          name="client-match"
                          checked={clientMatchChoice === 'separate'}
                          onChange={() => setClientMatchChoice('separate')}
                          className="accent-[#0F5C4D]"
                        />
                        Create separate {copy.customerLabel.toLowerCase()}
                      </label>
                    </div>
                  </div>
                )}
              </div>
              {optFields.notes && (
                <div className="space-y-1.5 sm:col-span-2">
                  <label htmlFor="salon-notes" className="block text-sm font-medium text-[#0F172A]">
                    Notes (optional)
                  </label>
                  <input
                    id="salon-notes"
                    type="text"
                    value={salonNotes}
                    onChange={(e) => setSalonNotes(e.target.value)}
                    placeholder={copy.notesPlaceholder}
                    className="w-full h-10 px-3 rounded-lg border border-[#D0D5DD] text-sm"
                  />
                </div>
              )}
              {showEmailField && (
                <div className="space-y-1.5">
                  <label htmlFor="salon-email" className="block text-sm font-medium text-[#0F172A]">
                    {isPropertyRental ? 'Email (recommended for receipts & decisions)' : 'Email (optional)'}
                  </label>
                  <input
                    id="salon-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="applicant@example.com"
                    className="w-full h-10 px-3 rounded-lg border border-[#D0D5DD] text-sm"
                  />
                  {isPropertyRental && (
                    <p className="text-[11px] text-[#64748B]">
                      Provide a valid email or mobile number so we can send receipts and decisions.
                    </p>
                  )}
                </div>
              )}
              {optFields.emergencyContact && (
                <div className="space-y-1.5">
                  <label htmlFor="salon-emergency" className="block text-sm font-medium text-[#0F172A]">
                    Emergency contact
                  </label>
                  <input
                    id="salon-emergency"
                    type="tel"
                    value={emergencyContact}
                    onChange={(e) => setEmergencyContact(e.target.value)}
                    placeholder={profile.phonePlaceholder}
                    className="w-full h-10 px-3 rounded-lg border border-[#D0D5DD] font-mono-num text-sm"
                  />
                </div>
              )}
              {optFields.address && (
                <div className="space-y-1.5 sm:col-span-2">
                  <label htmlFor="salon-address" className="block text-sm font-medium text-[#0F172A]">
                    Suburb / area (optional)
                  </label>
                  <input
                    id="salon-address"
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Area or address details"
                    className="w-full h-10 px-3 rounded-lg border border-[#D0D5DD] text-sm"
                  />
                </div>
              )}
            </div>

            {/* Extra booking questions (workspace custom fields + attached TenantForms scoped to this offering/resource) */}
            {activeBookingExtraFields.length > 0 && (
              <div className="pt-4 border-t border-[#E4E7EC] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[#0F172A]">
                    Extra booking questions ({activeBookingExtraFields.length})
                  </p>
                  <span className="text-[11px] text-[#64748B]">
                    Saved directly on this {copy.recordLabel.toLowerCase()} record
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {activeBookingExtraFields.map((fld) => {
                  const uploaded = pendingUploads.find((u) => u.fieldId === fld.id);
                  return (
                    <div
                      key={fld.id}
                      className={`space-y-1.5 ${
                        fld.type === 'textarea' || fld.type === 'file' ? 'sm:col-span-2' : ''
                      }`}
                    >
                      {fld.type !== 'checkbox' && (
                        <label className="block text-xs font-medium text-[#0F172A]">
                          {fld.label}
                          {fld.required && <span className="text-[#B91C1C] ml-0.5">*</span>}
                          {fld.sensitive && (
                            <span className="ml-1.5 text-[10px] font-normal text-[#64748B]">(private)</span>
                          )}
                        </label>
                      )}
                      {fld.type === 'text' && (
                        <input
                          type="text"
                          value={customValues[fld.id] ?? ''}
                          onChange={(e) =>
                            setCustomValues((prev) => ({ ...prev, [fld.id]: e.target.value }))
                          }
                          placeholder={fld.placeholder}
                          className="w-full h-10 px-3 rounded-lg border border-[#D0D5DD] text-sm"
                        />
                      )}
                      {fld.type === 'number' && (
                        <input
                          type="number"
                          value={customValues[fld.id] ?? ''}
                          onChange={(e) =>
                            setCustomValues((prev) => ({ ...prev, [fld.id]: e.target.value }))
                          }
                          placeholder={fld.placeholder}
                          className="w-full h-10 px-3 rounded-lg border border-[#D0D5DD] font-mono-num text-sm"
                        />
                      )}
                      {fld.type === 'date' && (
                        <input
                          type="date"
                          value={customValues[fld.id] ?? ''}
                          onChange={(e) =>
                            setCustomValues((prev) => ({ ...prev, [fld.id]: e.target.value }))
                          }
                          className="w-full h-10 px-3 rounded-lg border border-[#D0D5DD] font-mono-num text-sm"
                        />
                      )}
                      {fld.type === 'textarea' && (
                        <textarea
                          rows={2}
                          value={customValues[fld.id] ?? ''}
                          onChange={(e) =>
                            setCustomValues((prev) => ({ ...prev, [fld.id]: e.target.value }))
                          }
                          placeholder={fld.placeholder}
                          className="w-full p-3 rounded-lg border border-[#D0D5DD] text-sm"
                        />
                      )}
                      {fld.type === 'select' && (
                        <select
                          value={customValues[fld.id] ?? ''}
                          onChange={(e) =>
                            setCustomValues((prev) => ({ ...prev, [fld.id]: e.target.value }))
                          }
                          className="w-full h-10 px-3 rounded-lg border border-[#D0D5DD] bg-white text-sm"
                        >
                          <option value="">Select an option...</option>
                          {(fld.options ?? []).map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      )}
                      {fld.type === 'checkbox' && (
                        <label className="flex items-center gap-2 text-xs text-[#0F172A] pt-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={customValues[fld.id] === 'Yes'}
                            onChange={(e) =>
                              setCustomValues((prev) => ({
                                ...prev,
                                [fld.id]: e.target.checked ? 'Yes' : '',
                              }))
                            }
                            className="accent-[#0F5C4D]"
                          />
                          <span>
                            {fld.label}
                            {fld.required && <span className="text-[#B91C1C] ml-0.5">*</span>}
                          </span>
                        </label>
                      )}
                      {fld.type === 'file' && (
                        <div className="p-3 rounded-lg border border-dashed border-[#D0D5DD] bg-[#F7F8FA] flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs text-[#475569] truncate">
                            {uploaded ? uploaded.fileName : `Attach file (auto-filed under ${fld.docCategory || 'Other'})`}
                          </span>
                          <div className="flex items-center gap-2">
                            {uploaded && fld.aiScanEnabled && (
                              <button
                                type="button"
                                onClick={() => void runAiScanOnUpload(uploaded)}
                                className="text-xs font-semibold text-[#0F5C4D] hover:underline cursor-pointer"
                              >
                                {aiScanningKey === fld.id ? 'Scanning...' : 'Scan with AI'}
                              </button>
                            )}
                            <label className="px-3 py-1.5 text-xs font-medium text-[#0F172A] bg-white border border-[#E4E7EC] rounded-lg cursor-pointer">
                              {uploaded ? 'Replace' : 'Upload'}
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp,application/pdf"
                                className="hidden"
                                onChange={(e) => {
                                  readFileUpload(
                                    e.target.files?.[0],
                                    fld.id,
                                    fld.label,
                                    fld.docCategory || 'Other',
                                    Boolean(fld.aiScanEnabled)
                                  );
                                  e.target.value = '';
                                }}
                              />
                            </label>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
                </div>
              </div>
            )}

            {isPropertyRental && rentalPath === 'apply' && (
              <div className="p-4 rounded-xl bg-[#F7F8FA] border border-[#E4E7EC] space-y-4">
                <div>
                  <p className="text-xs font-semibold text-[#0F172A]">Affordability &amp; employment details</p>
                  <p className="text-[11px] text-[#64748B] mt-0.5">
                    Checked consistently against the {rentalPolicy.minIncomeMultiple}× monthly rent guideline.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1 text-xs">
                    <span className="font-medium text-[#334155]">Monthly gross income</span>
                    <input
                      type="number"
                      min="0"
                      value={monthlyGrossIncome}
                      onChange={(e) => setMonthlyGrossIncome(e.target.value)}
                      placeholder="e.g. 28500"
                      className="w-full h-9 px-3 rounded-lg border border-[#D0D5DD] bg-white text-sm font-mono-num"
                    />
                  </label>
                  <label className="block space-y-1 text-xs">
                    <span className="font-medium text-[#334155]">Employer / income source</span>
                    <input
                      type="text"
                      value={employerName}
                      onChange={(e) => setEmployerName(e.target.value)}
                      placeholder="e.g. Acme Corp"
                      className="w-full h-9 px-3 rounded-lg border border-[#D0D5DD] bg-white text-sm"
                    />
                  </label>
                </div>

                {Number(monthlyGrossIncome) > 0 && selectedService && computedTotalPrice > 0 && (
                  <p
                    className={`text-[11px] font-medium ${
                      Number(monthlyGrossIncome) >= computedTotalPrice * rentalPolicy.minIncomeMultiple
                        ? 'text-[#0F5C4D]'
                        : 'text-[#B45309]'
                    }`}
                  >
                    Affordability ratio:{' '}
                    <span className="font-mono-num">
                      {(Number(monthlyGrossIncome) / computedTotalPrice).toFixed(1)}×
                    </span>{' '}
                    monthly rent (guideline: {rentalPolicy.minIncomeMultiple}× or more — co-applicants may combine income).
                  </p>
                )}

                {/* Named document slots for Property Rental */}
                <div className="space-y-2.5 pt-2 border-t border-[#E4E7EC]">
                  <div>
                    <p className="text-xs font-semibold text-[#0F172A]">Required application documents</p>
                    <p className="text-[11px] text-[#64748B]">
                      Upload JPG, PNG, WebP, or PDF (multiple files allowed per slot, up to 10 files total · 10 MB each).
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {(
                      [
                        { fieldId: 'rental_slot_id', title: 'ID / Passport', hint: 'Clear copy of ID book, smart card, or passport', cat: 'ID / Passport' },
                        { fieldId: 'rental_slot_payslips', title: 'Payslips', hint: 'Latest 3 months payslips (or proof of income)', cat: 'Payslip' },
                        { fieldId: 'rental_slot_bank', title: 'Bank statements', hint: 'Latest 3 months stamped bank statements', cat: 'Bank Statement' },
                        { fieldId: 'rental_slot_address', title: 'Proof of address', hint: 'Utility bill or statement (under 3 months old)', cat: 'Proof of Address' },
                      ] as const
                    ).map((slot) => {
                      const slotFiles = pendingUploads.filter((u) => u.fieldId === slot.fieldId);
                      return (
                        <div
                          key={slot.fieldId}
                          className="p-3 rounded-lg bg-white border border-[#E4E7EC] space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-[#0F172A]">{slot.title}</p>
                              <p className="text-[10px] text-[#64748B]">{slot.hint}</p>
                            </div>
                            <label className="px-2.5 py-1 text-[11px] font-semibold text-[#0F5C4D] bg-[#EAF3F1] hover:bg-[#DCECE8] rounded-md cursor-pointer shrink-0">
                              {slotFiles.length > 0 ? 'Add more' : 'Upload'}
                              <input
                                type="file"
                                multiple
                                accept="image/jpeg,image/png,image/webp,application/pdf"
                                className="hidden"
                                onChange={(e) => {
                                  readMultipleUploads(e.target.files, slot.fieldId, slot.title, slot.cat, false);
                                  e.target.value = '';
                                }}
                              />
                            </label>
                          </div>
                          {slotFiles.length > 0 && (
                            <div className="space-y-1">
                              {slotFiles.map((f) => (
                                <div
                                  key={f.uploadId}
                                  className="flex items-center justify-between gap-2 text-[11px] bg-[#F7F8FA] rounded px-2 py-1"
                                >
                                  <span className="truncate text-[#0F172A]">{f.fileName}</span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPendingUploads((prev) => prev.filter((x) => x.uploadId !== f.uploadId))
                                    }
                                    className="text-[#94A3B8] hover:text-[#B91C1C] cursor-pointer shrink-0"
                                    aria-label={`Remove ${f.fileName}`}
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Explicit credit-check & POPIA consent */}
                <label
                  id="intake-step-docs"
                  className="flex items-start gap-2 text-[11px] text-[#334155] bg-white border border-[#0F5C4D]/25 rounded-lg px-3 py-2.5 cursor-pointer"
                >
                  <input
                    id="credit-check-consent"
                    type="checkbox"
                    checked={creditCheckConsent}
                    onChange={(e) => {
                      setCreditCheckConsent(e.target.checked);
                      if (e.target.checked) setHealthConsentChecked(true);
                    }}
                    className="accent-[#0F5C4D] mt-0.5 shrink-0"
                  />
                  <span>
                    I give explicit consent under <strong className="text-[#0F172A]">{profile.privacyLaw}</strong> for {settings.businessName} to verify my ID, run a credit check, check affordability, and contact my landlord reference. Documents are restricted to authorized staff and deleted after {rentalPolicy.documentRetentionMonths} months if not required.
                  </span>
                </label>
              </div>
            )}

            {showAiUploadBox && !(isPropertyRental && rentalPath === 'viewing') && (
              <div className="p-4 rounded-xl bg-[#F7F8FA] border border-[#E4E7EC] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5 max-w-lg">
                    <p className="text-xs font-semibold text-[#0F172A] inline-flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-[#0F5C4D]" />
                      {isPropertyRental ? 'Other supporting documents / AI auto-fill (optional)' : copy.aiUploadTitle}
                    </p>
                    <p className="text-[11px] text-[#475569]">
                      {isPropertyRental
                        ? 'Attach landlord references, co-applicant docs, or any extra proof (JPG, PNG, WebP, or PDF). Up to 10 files total across all slots, 10 MB each.'
                        : `${copy.aiUploadDescription}${
                            isSalonSector
                              ? ' Only upload consent, allergy, or patch-test documents if needed for your treatment.'
                              : ' Select one or multiple files (up to 10 files, 10 MB each).'
                          }`}
                    </p>
                    <p className="text-[11px] text-[#64748B]">
                      Restricted access: only authorized {isSalonSector ? 'studio' : isPropertyRental ? 'agency / landlord' : 'workspace'} staff and your assigned {copy.resourceLabel.toLowerCase()} can view uploaded files.
                    </p>
                  </div>
                  <label className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B4A3E] rounded-lg inline-flex items-center gap-1.5 cursor-pointer shrink-0">
                    <Upload className="w-3.5 h-3.5" />
                    Choose files
                    <input
                      type="file"
                      multiple
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      className="hidden"
                      onChange={(e) => {
                        readMultipleUploads(
                          e.target.files,
                          'ai_primary',
                          copy.aiUploadDocLabel,
                          copy.aiUploadDocCategory,
                          true
                        );
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>

                <label className="flex items-start gap-2 text-[11px] text-[#334155] bg-white border border-[#E4E7EC] rounded-lg px-3 py-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={healthConsentChecked}
                    onChange={(e) => setHealthConsentChecked(e.target.checked)}
                    className="accent-[#0F5C4D] mt-0.5 shrink-0"
                  />
                  <span>
                    {isSalonSector
                      ? `I consent to AI scanning my uploaded files (which may include health or patch-test info) to suggest form fields for my review, with access restricted to authorized staff and my assigned ${copy.resourceLabel.toLowerCase()} under ${profile.privacyLaw}.`
                      : `I consent to storing and optionally AI-scanning my uploaded documents to pre-fill this ${copy.recordLabel.toLowerCase()}, with access restricted to authorized staff and my assigned ${copy.resourceLabel.toLowerCase()} under ${profile.privacyLaw}.`}
                  </span>
                </label>

                {pendingUploads.filter((u) => u.fieldId === 'ai_primary').length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[11px] font-medium text-[#475569]">
                      {pendingUploads.filter((u) => u.fieldId === 'ai_primary').length} document(s) attached
                    </p>
                    {pendingUploads
                      .filter((u) => u.fieldId === 'ai_primary')
                      .map((u) => (
                        <div
                          key={u.uploadId}
                          className="flex flex-wrap items-center justify-between gap-2 bg-white border border-[#E4E7EC] rounded-lg px-3 py-2 text-xs"
                        >
                          <span className="inline-flex items-center gap-2 min-w-0 flex-1">
                            <FileText className="w-4 h-4 text-[#0F5C4D] shrink-0" />
                            <span className="truncate font-medium text-[#0F172A]">{u.fileName}</span>
                            <span className="text-[10px] text-[#64748B] shrink-0">
                              {(u.fileSizeBytes / 1024).toFixed(0)} KB
                            </span>
                            {aiScanningKey === u.uploadId && (
                              <span className="inline-flex items-center gap-1 text-[#0F5C4D] shrink-0">
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                Reading...
                              </span>
                            )}
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <select
                              value={u.docCategory}
                              onChange={(e) =>
                                setPendingUploads((prev) =>
                                  prev.map((x) =>
                                    x.uploadId === u.uploadId ? { ...x, docCategory: e.target.value } : x
                                  )
                                )
                              }
                              aria-label="Document type"
                              className="h-7 px-2 text-[11px] border border-[#E4E7EC] rounded-md bg-white text-[#334155]"
                            >
                              {copy.docCategories.map((cat) => (
                                <option key={cat} value={cat}>
                                  {cat}
                                </option>
                              ))}
                            </select>
                            {!u.aiScanned && aiScanningKey !== u.uploadId && (
                              <button
                                type="button"
                                disabled={!healthConsentChecked}
                                onClick={() => void runAiScanOnUpload(u, healthConsentChecked)}
                                className="px-2.5 py-1 text-[11px] font-semibold text-[#0F5C4D] bg-[#EAF3F1] hover:bg-[#DCECE8] disabled:opacity-40 disabled:cursor-not-allowed rounded-md cursor-pointer"
                              >
                                Scan with AI
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setPendingUploads((prev) => prev.filter((x) => x.uploadId !== u.uploadId));
                              }}
                              className="p-1 text-[#94A3B8] hover:text-[#B91C1C] cursor-pointer"
                              aria-label="Remove file"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                  </div>
                )}

                {aiBanner && (
                  <div className="p-2.5 rounded-lg bg-white border border-[#C6DDD7] text-xs space-y-1">
                    <p className="text-[#0F172A] font-medium">{aiBanner.summary}</p>
                    {aiBanner.filledFields.length > 0 && (
                      <p className="text-[#0F5C4D]">
                        Auto-filled: {aiBanner.filledFields.join(', ')}. Please review and confirm all details before submitting.
                      </p>
                    )}
                  </div>
                )}
                {aiError && <p className="text-xs text-[#B91C1C]">{aiError}</p>}
              </div>
            )}

            {bookingMode !== 'multi_day' && openSlots.length === 0 && !dayAvailability.isOffDay && (
              <p className="text-sm text-[#B45309]">
                {copy.emptySlotHint} {isAnyStylist ? `No ${copy.resourcePlural.toLowerCase()} have` : `${selectedStaff?.name} has no`} open {activeDuration}-minute slots left on {formatFriendlyDate(bookingDate)}.
              </p>
            )}

            {selectedService && (
              <div id="intake-step-review" className="p-4 rounded-xl bg-[#F7F8FA] border border-[#E4E7EC] space-y-3">
                <p className="text-xs font-semibold text-[#0F172A]">
                  {isPropertyRental
                    ? rentalPath === 'viewing'
                      ? 'Live viewing summary'
                      : 'Live fee breakdown before submit'
                    : `${copy.recordLabel} & fee summary`}
                </p>
                {isPropertyRental ? (
                  rentalPath === 'viewing' ? (
                    <div className="space-y-2.5 text-xs">
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        <div>
                          <p className="text-[#64748B]">Unit</p>
                          <p className="font-medium text-[#0F172A]">
                            {selectedProperty ? `${selectedProperty} · ` : ''}{selectedService.name}
                          </p>
                        </div>
                        <div>
                          <p className="text-[#64748B]">Preferred date</p>
                          <p className="font-medium text-[#0F172A]">{formatFriendlyDate(bookingDate)}</p>
                        </div>
                        <div>
                          <p className="text-[#64748B]">Viewing time</p>
                          <p className="font-mono-num font-medium text-[#0F172A]">
                            {openSlots.length > 0 && bookingTime ? bookingTime : '—'}
                          </p>
                        </div>
                      </div>
                      <div className="pt-2.5 border-t border-[#E4E7EC] flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[#475569]">Viewing fee · Deposit · Screening</span>
                        <strong className="font-mono-num text-[#0F5C4D]">
                          {formatMoney(0, settings.country)} due today
                        </strong>
                      </div>
                    </div>
                  ) : (
                    (() => {
                      const rentAmount = computedTotalPrice;
                      const depositAmount = computedDepositAmount || computedTotalPrice;
                      const screeningDue =
                        rentalPolicy.screeningFeePayer === 'landlord' ? 0 : rentalPolicy.screeningFeeAmount;
                      const totalMoveIn = rentAmount + depositAmount + screeningDue;
                      return (
                        <div className="space-y-2.5 text-xs">
                          <div className="space-y-1.5 divide-y divide-[#E4E7EC]/70">
                            <div className="flex items-center justify-between py-1">
                              <span className="text-[#475569]">
                                Unit ({selectedProperty ? `${selectedProperty} · ` : ''}{selectedService.name})
                              </span>
                              <span className="font-medium text-[#0F172A]">
                                Move-in: {formatFriendlyDate(bookingDate)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between py-1">
                              <span className="text-[#475569]">First month&apos;s rent (at lease signing)</span>
                              <span className="font-mono-num font-medium text-[#0F172A]">
                                {formatMoney(rentAmount, settings.country)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between py-1">
                              <span className="text-[#475569]">Refundable security deposit (held in trust)</span>
                              <span className="font-mono-num font-medium text-[#0F172A]">
                                {formatMoney(depositAmount, settings.country)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between py-1">
                              <span className="text-[#475569]">
                                Screening fee {screeningDue === 0 ? '(landlord pays)' : '(only after docs confirmed)'}
                              </span>
                              <span className="font-mono-num font-semibold text-[#0F5C4D]">
                                {formatMoney(screeningDue, settings.country)}
                              </span>
                            </div>
                          </div>
                          <div className="pt-2 border-t border-[#E4E7EC] flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-[#0F172A]">Estimated total move-in cost</span>
                            <strong className="font-mono-num text-sm text-[#0F172A]">
                              {formatMoney(totalMoveIn, settings.country)}
                            </strong>
                          </div>
                          <p className="text-[11px] text-[#64748B]">
                            Nothing is charged when you click submit. Screening fee ({formatMoney(screeningDue, settings.country)}) is requested only once availability and documents are confirmed.
                          </p>
                        </div>
                      );
                    })()
                  )
                ) : (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div>
                        <p className="text-[#64748B]">{copy.offeringLabel}</p>
                        <p className="font-medium text-[#0F172A]">{selectedService.name}</p>
                      </div>
                      <div>
                        <p className="text-[#64748B]">{copy.resourceLabel}</p>
                        <p className="font-medium text-[#0F172A]">
                          {isAnyStylist ? `Any available ${copy.resourceLabel.toLowerCase()}` : selectedStaff?.name || '—'}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#64748B]">Date</p>
                        <p className="font-medium text-[#0F172A]">{formatFriendlyDate(bookingDate)}</p>
                      </div>
                      <div>
                        <p className="text-[#64748B]">Time</p>
                        <p className="font-mono-num font-medium text-[#0F172A]">
                          {bookingMode === 'multi_day'
                            ? `to ${formatFriendlyDate(effectiveEndDate)}`
                            : openSlots.length > 0 && bookingTime
                            ? bookingTime
                            : '—'}
                        </p>
                      </div>
                    </div>
                    <div className="pt-2.5 border-t border-[#E4E7EC] flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-[#475569]">
                        Total:{' '}
                        <strong className="font-mono-num text-[#0F172A]">
                          {formatMoney(computedTotalPrice, settings.country)}
                        </strong>
                      </span>
                      {settings.requireDeposit && computedDepositAmount > 0 ? (
                        <span className="text-[#0F5C4D] font-medium">
                          Deposit now:{' '}
                          <strong className="font-mono-num">
                            {formatMoney(computedDepositAmount, settings.country)}
                          </strong>{' '}
                          · Balance later:{' '}
                          <strong className="font-mono-num text-[#0F172A]">
                            {formatMoney(Math.max(0, computedTotalPrice - computedDepositAmount), settings.country)}
                          </strong>
                        </span>
                      ) : (
                        <span className="text-[#64748B]">No upfront deposit required</span>
                      )}
                    </div>
                    {settings.requireDeposit && computedDepositAmount > 0 && (
                      <div className="space-y-1.5 text-xs text-[#475569] leading-relaxed">
                        <p>
                          A {formatMoney(computedDepositAmount, settings.country)} deposit secures your booking. Balance:{' '}
                          {formatMoney(Math.max(0, computedTotalPrice - computedDepositAmount), settings.country)}.{' '}
                          {selectedStaff?.arrangement === 'chair_renter' ? (
                            <>
                              Split payment routes {selectedStaff.name}&apos;s share to their connected payout account
                              {selectedStaff.paymentHandle ? ` (${selectedStaff.paymentHandle})` : ''} and the studio&apos;s share to {settings.businessName}.
                            </>
                          ) : (
                            <>
                              Paid securely via {settings.businessName}&apos;s chosen payment options.
                            </>
                          )}
                        </p>
                        <p className="text-[11px] text-[#64748B]">
                          {isOnlinePaymentActive
                            ? `Pay online within ${ONLINE_HOLD_MINUTES} minutes to confirm automatically. Confirmation arrives via WhatsApp.`
                            : `After requesting: we'll show payment details (${
                                settings.payments?.bankName
                                  ? `EFT to ${settings.payments.bankName}`
                                  : settings.payments?.mobileMoneyNumber
                                  ? `Mobile Money ${settings.payments.mobileMoneyNumber}`
                                  : 'sent on WhatsApp'
                              }). Pay within 2 hours to hold your slot — confirmation arrives on WhatsApp once verified.`}
                        </p>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* Attached DAM documents & policies */}
            {(() => {
              const attached = (data.damAssets ?? []).filter(
                (a) => a.showOnIntakeForm && isAssetAllowedForTenant(a, settings.sector, settings.country)
              );
              if (attached.length === 0) return null;
              return (
                <div className="p-4 rounded-lg bg-white border border-[#E4E7EC] space-y-2.5">
                  <p className="text-xs font-semibold text-[#0F172A]">
                    Helpful guides &amp; policies ({attached.length})
                  </p>
                  <div className="divide-y divide-[#F1F5F9]">
                    {attached.map((a) => (
                      <div key={a.id} className="py-2 flex items-center justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <p className="font-medium text-[#0F172A] truncate">{a.title}</p>
                          <p className="text-[11px] text-[#64748B] font-mono tabular-nums">
                            {a.fileName} · {formatBytes(a.sizeBytes)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            if (a.previewDataUrl) {
                              const link = document.createElement('a');
                              link.href = a.previewDataUrl;
                              link.download = a.fileName;
                              link.click();
                            } else {
                              downloadTextFile(a.fileName, a.csvSampleText || `${a.title} (${a.code})`, a.mimeType || 'text/plain');
                            }
                          }}
                          className="px-2.5 py-1 text-[11px] font-medium text-[#0F5C4D] bg-[#EAF3F1] hover:bg-[#DCECE8] rounded-md inline-flex items-center gap-1 shrink-0 cursor-pointer"
                        >
                          <Download className="w-3 h-3" />
                          Download
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}

            {formError && (
              <p className="text-sm text-[#B91C1C]" role="alert">
                {formError}
              </p>
            )}

            {(() => {
              const missingItems: Array<{ label: string; targetId?: string }> = [];
              const isRentalApplyMode = isPropertyRental && rentalPath === 'apply';
              const trimmedEmail = email.trim();
              const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail);
              const phoneValid = clientPhone.replace(/\D+/g, '').length >= 7;

              if (isPropertyRental) {
                if (effectiveServices.length === 0) {
                  missingItems.push({ label: 'a vacant unit (none currently listed)' });
                } else if (!selectedService) {
                  missingItems.push({ label: 'select a unit', targetId: 'service-select' });
                }
              }
              if (bookingMode !== 'multi_day' && !isRentalApplyMode) {
                if (dayAvailability.isHoliday) {
                  missingItems.push({ label: `open date (closed for ${dayAvailability.holidayName || 'holiday'})`, targetId: 'intake-step-selection' });
                } else if (dayAvailability.isOffDay || openSlots.length === 0) {
                  missingItems.push({ label: 'open date with times', targetId: 'intake-step-selection' });
                } else if (!bookingTime || !openSlots.some((s) => s.time === bookingTime)) {
                  missingItems.push({ label: 'a time slot', targetId: 'intake-step-selection' });
                }
              }
              if (clientName.trim().length < 2) missingItems.push({ label: 'your name', targetId: 'client-name' });
              if (isPropertyRental) {
                if (!emailValid && !phoneValid) {
                  missingItems.push({ label: 'email or mobile number', targetId: 'client-phone' });
                } else if (trimmedEmail && !emailValid) {
                  missingItems.push({ label: 'valid email address', targetId: 'salon-email' });
                }
              } else if (!phoneValid) {
                missingItems.push({ label: 'WhatsApp / phone number', targetId: 'client-phone' });
              }
              if (isRentalApplyMode && !creditCheckConsent) {
                missingItems.push({ label: `${profile.privacyLaw} & credit consent`, targetId: 'credit-check-consent' });
              }
              if (!isPropertyRental && pendingUploads.some((u) => u.fieldId === 'ai_primary') && !healthConsentChecked) {
                missingItems.push({ label: 'file upload consent', targetId: 'intake-step-docs' });
              }
              const isSubmitBlocked = missingItems.length > 0;
              const focusMissing = (targetId?: string) => {
                if (!targetId) return;
                const el = document.getElementById(targetId);
                if (!el) return;
                el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) {
                  el.focus({ preventScroll: true });
                }
              };
              return (
                <div className="space-y-3">
                  {isRentalApplyMode && (
                    <div className="p-3 rounded-lg bg-[#F7F8FA] border border-[#E4E7EC] flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-[#334155]">
                        {rentalPolicy.screeningFeePayer === 'landlord'
                          ? `Screening fee: paid by the landlord (${formatMoney(0, settings.country)} due from you).`
                          : `Screening fee: ${formatMoney(rentalPolicy.screeningFeeAmount, settings.country)} — charged only once unit availability & documents are complete.`}
                      </span>
                      <span className="text-[11px] font-medium text-[#0F5C4D]">
                        Refunded if no check is run · Reusable {rentalPolicy.reusableReportDays} days
                      </span>
                    </div>
                  )}
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <button
                      type="submit"
                      disabled={isSubmitBlocked}
                      className="w-full sm:w-auto min-h-[44px] px-6 py-2.5 rounded-lg bg-[#0F5C4D] hover:bg-[#0B4A3E] disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold transition-colors cursor-pointer"
                    >
                      {isPropertyRental
                        ? rentalPath === 'viewing'
                          ? 'Book free viewing'
                          : formConfig.submitLabel || copy.submitLabel
                        : formConfig.submitLabel ||
                          (settings.requireDeposit && computedDepositAmount > 0
                            ? isOnlinePaymentActive
                              ? `Pay ${formatMoney(computedDepositAmount, settings.country)} deposit`
                              : `Request ${copy.recordLabel.toLowerCase()}`
                            : copy.submitLabel)}
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveUniqueIntakeDraft}
                      className="w-full sm:w-auto min-h-[44px] px-4 py-2.5 rounded-lg border border-[#D0D5DD] bg-white hover:border-[#0F5C4D] text-[#0F172A] text-sm font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Bookmark className="w-4 h-4 text-[#0F5C4D]" />
                      Save draft
                    </button>
                  </div>
                  {isPublicPreview && (
                    <div className="pt-3 border-t border-[#E4E7EC] space-y-1.5 text-xs text-[#475569]">
                      <p className="font-semibold text-[#0F172A]">What happens next</p>
                      <ol className="space-y-1 list-decimal list-inside">
                        <li>
                          {isPropertyRental && rentalPath === 'viewing'
                            ? 'We confirm your free viewing slot by email or WhatsApp.'
                            : `Your ${copy.recordLabel.toLowerCase()} is saved and assigned a confirmation reference.`}
                        </li>
                        <li>
                          {isPropertyRental && rentalPath === 'apply'
                            ? 'We check unit availability and uploaded documents before requesting any screening fee.'
                            : 'You receive clear payment or next-step instructions once reviewed.'}
                        </li>
                        <li>You get a personal portal access code to track updates and receipts.</li>
                      </ol>
                    </div>
                  )}
                  {isSubmitBlocked ? (
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#92400E]" role="status">
                      <span>Tap to complete:</span>
                      {missingItems.map((item) =>
                        item.targetId ? (
                          <button
                            key={item.label}
                            type="button"
                            onClick={() => focusMissing(item.targetId)}
                            className="px-2 py-0.5 rounded-md bg-[#FEF3C7] hover:bg-[#FDE68A] text-[#92400E] font-medium underline underline-offset-2 cursor-pointer"
                          >
                            {item.label}
                          </button>
                        ) : (
                          <span key={item.label} className="px-2 py-0.5 rounded-md bg-[#FEF3C7] font-medium">
                            {item.label}
                          </span>
                        )
                      )}
                    </div>
                  ) : !isPropertyRental && settings.requireDeposit && computedDepositAmount > 0 ? (
                    <p className="text-xs text-[#64748B]">
                      {isOnlinePaymentActive
                        ? `Your slot is held for ${ONLINE_HOLD_MINUTES} minutes while you complete online payment so no one else can book it.`
                        : "Your slot isn't confirmed until the deposit is verified."}
                    </p>
                  ) : null}
                </div>
              );
            })()}
          </form>

          {!isPublicPreview && (
            <aside className="lg:col-span-4 space-y-4">
              <div className="bg-white border border-[#E4E7EC] rounded-xl p-5 space-y-3">
                <h3 className="text-sm font-semibold text-[#0F172A]">What this submission creates</h3>
                <ol className="space-y-2.5 text-sm text-[#475569]">
                  <li>1. {copy.submissionSummaryItems[0]}</li>
                  <li>2. {copy.submissionSummaryItems[1]}</li>
                  <li>
                    3.{' '}
                    {settings.requireDeposit && computedDepositAmount > 0
                      ? `Deposit request of ${formatMoney(computedDepositAmount, settings.country)}`
                      : `Total estimate: ${formatMoney(computedTotalPrice, settings.country)}`}
                  </li>
                  <li>4. {copy.submissionSummaryItems[2]}</li>
                  <li>5. {copy.portalName} login &amp; 6-digit access code</li>
                </ol>
                {(() => {
                  const activeExtras = [
                    optFields.documentUpload !== false ? 'AI doc upload' : null,
                    optFields.preferredTime ? copy.timeFieldLabel || 'Time' : null,
                    optFields.email ? 'Email' : null,
                    optFields.address ? 'Suburb' : null,
                    optFields.emergencyContact ? 'Emergency' : null,
                    optFields.notes ? 'Notes' : null,
                    activeBookingExtraFields.length > 0
                      ? `${activeBookingExtraFields.length} custom question${
                          activeBookingExtraFields.length === 1 ? '' : 's'
                        }`
                      : null,
                  ].filter(Boolean) as string[];
                  if (activeExtras.length === 0) return null;
                  return (
                    <div className="pt-3 border-t border-[#F1F5F9] space-y-1.5">
                      <p className="text-[11px] font-medium text-[#64748B]">
                        Active form fields ({activeExtras.length})
                      </p>
                      <p className="text-xs text-[#0F5C4D] leading-relaxed">
                        {activeExtras.join(' · ')}
                      </p>
                    </div>
                  );
                })()}
              </div>
            </aside>
          )}
        </div>
      )}
        </>
      )}
    </div>
  );
};
