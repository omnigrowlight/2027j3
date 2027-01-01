import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  ExternalLink,
  MessageCircle,
  Phone,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';
import { formatMoney } from '../data/countryConfig';
import { todayIso, uid } from '../store/storage';
import type {
  CleaningBooking,
  CleaningCrmStage,
  CleaningDepositMethod,
  CleaningJobRecord,
  CleaningJobStatus,
  CleaningOpsState,
  CleaningPaymentStatus,
} from '../types/cleaningOps';
import {
  CLEANING_CRM_STAGES,
  CLEANING_HOME_SIZES,
  CLEANING_JOB_STATUSES,
  CLEANING_WEEKDAYS,
} from '../types/cleaningOps';
import type { OmniGrowData } from '../types/omnigrow';
import {
  buildCleaningChecklistSteps,
  buildCleaningClientRollups,
  buildVisitDates,
  calculateCleaningQuote,
  enforceChecklistOnJobStatus,
  getCleaningOps,
  getOpenTimesForDates,
  getStartTimesForSettings,
  isBookingConfirmed,
  parseCleaningExtras,
  parseCleaningServices,
  parseCleaningWindows,
  parseVisitsPerWeek,
  toCents,
  toWhatsAppDigits,
} from '../utils/cleaningOps';

interface CleaningOpsPanelProps {
  data: OmniGrowData;
  onUpdateData: (updater: (prev: OmniGrowData) => OmniGrowData) => void;
  onNotify: (msg: string) => void;
}

type CleaningTab = 'book' | 'jobs' | 'crm' | 'settings';

const PAYMENT_STATUS_LABEL: Record<CleaningPaymentStatus, string> = {
  pending_deposit: 'Awaiting deposit',
  deposit_paid: 'Deposit paid',
  check_payment: 'Check payment',
  cancelled: 'Cancelled',
  refunded: 'Refunded',
};

const PAYMENT_STATUS_STYLE: Record<CleaningPaymentStatus, string> = {
  pending_deposit: 'bg-amber-50 text-amber-800 border-amber-200',
  deposit_paid: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  check_payment: 'bg-sky-50 text-sky-800 border-sky-200',
  cancelled: 'bg-slate-100 text-slate-600 border-slate-200',
  refunded: 'bg-rose-50 text-rose-700 border-rose-200',
};

export const CleaningOpsPanel: React.FC<CleaningOpsPanelProps> = ({
  data,
  onUpdateData,
  onNotify,
}) => {
  const { settings } = data;
  const ops = useMemo(() => getCleaningOps(data), [data]);
  const fmtCents = (cents: number) => formatMoney(cents / 100, settings.country);

  const [tab, setTab] = useState<CleaningTab>('book');

  // Parsed pricing tables
  const services = useMemo(() => parseCleaningServices(ops.settings.services), [ops.settings.services]);
  const extras = useMemo(() => parseCleaningExtras(ops.settings.extras), [ops.settings.extras]);
  const windowsRow = useMemo(() => parseCleaningWindows(ops.settings.windows), [ops.settings.windows]);
  const checklistSteps = useMemo(() => buildCleaningChecklistSteps(ops.settings), [ops.settings]);
  const clientRollups = useMemo(() => buildCleaningClientRollups(ops), [ops]);
  const configuredStartTimes = useMemo(() => getStartTimesForSettings(ops.settings), [ops.settings]);

  // Booking form state
  const [staffMode, setStaffMode] = useState(true);
  const [selectedClientKey, setSelectedClientKey] = useState('');
  const [serviceIdx, setServiceIdx] = useState(0);
  const [sizeIdx, setSizeIdx] = useState(2); // 2 bedrooms default
  const [selectedExtrasIdx, setSelectedExtrasIdx] = useState<number[]>([]);
  const [includeWindows, setIncludeWindows] = useState(false);
  const [ownSupplies, setOwnSupplies] = useState(false);
  const [weeklyDays, setWeeklyDays] = useState<number[]>([]);
  const [visitDate, setVisitDate] = useState<string>(() => todayIso(1));
  const [selectedTime, setSelectedTime] = useState<string>('');
  const [productQty, setProductQty] = useState<Record<string, number>>({});
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [clientAddress, setClientAddress] = useState('');
  const [consent, setConsent] = useState(true);
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  const [depositMethod, setDepositMethod] = useState<CleaningDepositMethod>('link');
  const [formError, setFormError] = useState<string | null>(null);

  // Jobs tab filters
  const [cleanerView, setCleanerView] = useState(false);
  const [cleanerFilterId, setCleanerFilterId] = useState<string>('');
  const [showUnconfirmedJobs, setShowUnconfirmedJobs] = useState(false);

  // CRM search
  const [crmSearch, setCrmSearch] = useState('');

  // Product editor state (settings tab)
  const [newProdName, setNewProdName] = useState('');
  const [newProdPrice, setNewProdPrice] = useState('');
  const [newProdStock, setNewProdStock] = useState('20');

  const safeServiceIdx = serviceIdx < services.length ? serviceIdx : 0;
  const activeService = services[safeServiceIdx];
  const visitsPerWeek = activeService ? parseVisitsPerWeek(activeService.name) : 0;

  // Ensure selected home size has a valid price for the active service
  const effectiveSizeIdx = useMemo(() => {
    if (!activeService) return 0;
    if (activeService.pricesCents[sizeIdx] !== null) return sizeIdx;
    const firstValid = activeService.pricesCents.findIndex((p) => p !== null);
    return firstValid >= 0 ? firstValid : 0;
  }, [activeService, sizeIdx]);

  const windowsPriceForSize = windowsRow?.pricesCents[effectiveSizeIdx] ?? null;
  const effectiveIncludeWindows = includeWindows && windowsPriceForSize !== null;

  const computedVisitDates = useMemo(() => {
    if (!visitDate) return [];
    if (visitsPerWeek > 0) {
      if (weeklyDays.length !== visitsPerWeek) return [];
      return buildVisitDates(visitDate, weeklyDays, ops.settings);
    }
    return [visitDate];
  }, [visitDate, visitsPerWeek, weeklyDays, ops.settings]);

  const openTimes = useMemo(() => {
    return getOpenTimesForDates(computedVisitDates, ops.settings, ops.bookings, {
      allowTodayPastFilter: !staffMode || visitDate === todayIso(0),
    });
  }, [computedVisitDates, ops.settings, ops.bookings, staffMode, visitDate]);

  const effectiveTime = openTimes.includes(selectedTime) ? selectedTime : (openTimes[0] ?? '');

  const productLinesInput = useMemo(() => {
    return ops.settings.products
      .map((p) => ({
        product: p,
        qty: Math.min(20, Math.max(0, Math.floor(productQty[p.id] || 0))),
      }))
      .filter((line) => line.qty > 0);
  }, [ops.settings.products, productQty]);

  const quote = useMemo(
    () =>
      calculateCleaningQuote({
        service: activeService,
        sizeIndex: effectiveSizeIdx,
        selectedExtraIndexes: selectedExtrasIdx,
        extras,
        windowsRow,
        includeWindows: effectiveIncludeWindows,
        ownSupplies,
        productLines: productLinesInput.map((l) => ({
          priceCents: l.product.priceCents,
          qty: l.qty,
        })),
      }),
    [
      activeService,
      effectiveSizeIdx,
      selectedExtrasIdx,
      extras,
      windowsRow,
      effectiveIncludeWindows,
      ownSupplies,
      productLinesInput,
    ]
  );

  const mutateCleaning = (updater: (prev: CleaningOpsState) => CleaningOpsState) => {
    onUpdateData((prev) => ({
      ...prev,
      cleaningOps: updater(getCleaningOps(prev)),
    }));
  };

  const handleSelectExistingClient = (key: string) => {
    setSelectedClientKey(key);
    const match = clientRollups.find((c) => c.key === key);
    if (!match) {
      setClientName('');
      setClientPhone('');
      setClientEmail('');
      setClientAddress('');
      return;
    }
    setClientName(match.name);
    setClientPhone(match.phone);
    setClientEmail(match.email);
    setClientAddress(match.address);
  };

  const handleServiceChange = (nextIdx: number) => {
    setServiceIdx(nextIdx);
    const nextSvc = services[nextIdx];
    const nextPerWeek = nextSvc ? parseVisitsPerWeek(nextSvc.name) : 0;
    if (nextPerWeek === 0) {
      setWeeklyDays([]);
    } else if (weeklyDays.length > nextPerWeek) {
      setWeeklyDays((prev) => prev.slice(0, nextPerWeek));
    }
    setFormError(null);
  };

  const toggleWeeklyDay = (isoDay: number) => {
    setWeeklyDays((prev) => {
      if (prev.includes(isoDay)) return prev.filter((d) => d !== isoDay);
      if (visitsPerWeek > 0 && prev.length >= visitsPerWeek) return prev;
      return [...prev, isoDay].sort((a, b) => a - b);
    });
  };

  const toggleExtra = (idx: number) => {
    setSelectedExtrasIdx((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]
    );
  };

  const handleCreateBooking = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!activeService || !quote.available) {
      setFormError('Selected service is not available for that home size.');
      return;
    }
    if (!clientName.trim() || !clientPhone.trim() || !clientEmail.includes('@') || !clientAddress.trim()) {
      setFormError('Please enter the client name, phone, valid email, and service address.');
      return;
    }
    if (!consent) {
      setFormError('Please confirm consent before saving this booking.');
      return;
    }
    const minDate = staffMode ? todayIso(0) : todayIso(1);
    if (!visitDate || visitDate < minDate) {
      setFormError(staffMode ? 'Choose today or a future date.' : 'Online bookings start from tomorrow.');
      return;
    }
    if (visitsPerWeek > 0 && weeklyDays.length !== visitsPerWeek) {
      setFormError(`Choose exactly ${visitsPerWeek} weekly day(s) for this monthly plan.`);
      return;
    }
    if (computedVisitDates.length === 0 || !effectiveTime) {
      setFormError('No team slots are available on that date. Please pick another date.');
      return;
    }
    for (const line of productLinesInput) {
      if (line.qty > line.product.stock) {
        setFormError(`Not enough stock for ${line.product.name} (${line.product.stock} left).`);
        return;
      }
    }

    const chosenExtras = selectedExtrasIdx
      .map((idx) => extras[idx]?.name)
      .filter((name): name is string => Boolean(name));
    if (effectiveIncludeWindows && windowsRow) {
      chosenExtras.push(windowsRow.name);
    }

    const nowIso = new Date().toISOString();
    const initialJobs: Record<string, CleaningJobRecord> = {};
    for (const date of computedVisitDates) {
      const slot = `${date} ${effectiveTime}`;
      initialJobs[slot] = {
        slot,
        date,
        time: effectiveTime,
        staffId: '',
        status: 'To assign',
        completedStepIndexes: [],
        note: '',
        balanceReceived: false,
        updatedAt: nowIso,
      };
    }

    const isPaidNow = staffMode && (depositMethod === 'cash' || depositMethod === 'eft');
    const booking: CleaningBooking = {
      id: uid('clnb'),
      reference: `CLN-${String(ops.bookings.length + 1001)}`,
      serviceName: activeService.name,
      sizeIndex: effectiveSizeIdx,
      sizeLabel: CLEANING_HOME_SIZES[effectiveSizeIdx] ?? '2 bedrooms',
      visitsPerWeek,
      weeklyDays: [...weeklyDays],
      visitDates: computedVisitDates,
      time: effectiveTime,
      selectedExtras: chosenExtras,
      includeWindows: effectiveIncludeWindows,
      ownSuppliesDiscount: ownSupplies,
      products: productLinesInput.map((l) => ({
        productId: l.product.id,
        name: l.product.name,
        qty: l.qty,
        unitPriceCents: l.product.priceCents,
        totalCents: l.product.priceCents * l.qty,
      })),
      estimateCents: quote.estimateCents,
      depositCents: quote.depositCents,
      balanceCents: quote.balanceCents,
      productsCents: quote.productsCents,
      payTodayCents: quote.payTodayCents,
      clientName: clientName.trim(),
      clientPhone: clientPhone.trim(),
      clientEmail: clientEmail.trim(),
      clientAddress: clientAddress.trim(),
      consentGiven: true,
      marketingOptIn,
      bookedByStaff: staffMode,
      bookedByName: staffMode ? settings.businessName : undefined,
      depositMethod: staffMode ? depositMethod : 'link',
      holdHours: staffMode ? 24 : 2,
      paymentStatus: isPaidNow ? 'deposit_paid' : 'pending_deposit',
      createdAt: nowIso,
      jobs: initialJobs,
    };

    mutateCleaning((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        products: prev.settings.products.map((p) => {
          const used = productLinesInput.find((l) => l.product.id === p.id);
          return used ? { ...p, stock: Math.max(0, p.stock - used.qty) } : p;
        }),
      },
      bookings: [booking, ...prev.bookings],
    }));

    setSelectedClientKey('');
    setSelectedExtrasIdx([]);
    setIncludeWindows(false);
    setOwnSupplies(false);
    setProductQty({});
    setClientName('');
    setClientPhone('');
    setClientEmail('');
    setClientAddress('');
    setMarketingOptIn(false);
    onNotify(
      isPaidNow
        ? `Confirmed ${booking.reference} (${depositMethod.toUpperCase()} deposit recorded).`
        : `Saved ${booking.reference}. Slot held for ${booking.holdHours}h pending deposit.`
    );
  };

  const handleBookingPaymentStatus = (bookingId: string, status: CleaningPaymentStatus) => {
    mutateCleaning((prev) => ({
      ...prev,
      bookings: prev.bookings.map((b) => (b.id === bookingId ? { ...b, paymentStatus: status } : b)),
    }));
    onNotify(`Booking marked as ${PAYMENT_STATUS_LABEL[status]}.`);
  };

  const handleUpdateJob = (
    bookingId: string,
    slot: string,
    patch: Partial<Pick<CleaningJobRecord, 'staffId' | 'status' | 'completedStepIndexes' | 'note' | 'balanceReceived'>>
  ) => {
    let downgradedToQualityCheck = false;
    mutateCleaning((prev) => ({
      ...prev,
      bookings: prev.bookings.map((b) => {
        if (b.id !== bookingId) return b;
        const current: CleaningJobRecord = b.jobs[slot] ?? {
          slot,
          date: slot.split(' ')[0] ?? '',
          time: slot.split(' ')[1] ?? b.time,
          staffId: '',
          status: 'To assign',
          completedStepIndexes: [],
          note: '',
          balanceReceived: false,
          updatedAt: new Date().toISOString(),
        };
        const nextDone = patch.completedStepIndexes ?? current.completedStepIndexes;
        const nextStaffId = patch.staffId !== undefined ? patch.staffId : current.staffId;
        let requestedStatus: CleaningJobStatus = patch.status ?? current.status;
        if (nextStaffId && requestedStatus === 'To assign') {
          requestedStatus = 'Assigned';
        }
        const checked = enforceChecklistOnJobStatus(requestedStatus, nextDone, checklistSteps.length);
        if (checked.downgraded) downgradedToQualityCheck = true;
        return {
          ...b,
          jobs: {
            ...b.jobs,
            [slot]: {
              ...current,
              ...patch,
              staffId: nextStaffId,
              status: checked.status,
              completedStepIndexes: nextDone,
              updatedAt: new Date().toISOString(),
            },
          },
        };
      }),
    }));
    if (downgradedToQualityCheck) {
      onNotify('Saved as Quality check: tick every checklist item before marking the job Done.');
    }
  };

  const handleUpdateCrmMeta = (
    key: string,
    patch: { stage?: CleaningCrmStage; followUpDate?: string; notes?: string }
  ) => {
    mutateCleaning((prev) => {
      const existing = prev.crmMeta[key] ?? {
        stage: 'New' as CleaningCrmStage,
        followUpDate: '',
        notes: '',
        updatedAt: new Date().toISOString(),
      };
      return {
        ...prev,
        crmMeta: {
          ...prev.crmMeta,
          [key]: {
            ...existing,
            ...patch,
            updatedAt: new Date().toISOString(),
          },
        },
      };
    });
  };

  const handleAddProduct = () => {
    const priceVal = Number(newProdPrice);
    if (!newProdName.trim() || !Number.isFinite(priceVal) || priceVal < 0) return;
    const item = {
      id: uid('clnp'),
      name: newProdName.trim(),
      priceCents: toCents(priceVal),
      stock: Math.max(0, Math.floor(Number(newProdStock) || 0)),
    };
    mutateCleaning((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        products: [...prev.settings.products, item],
      },
    }));
    setNewProdName('');
    setNewProdPrice('');
    setNewProdStock('20');
    onNotify(`Added product: ${item.name}`);
  };

  // Flatten visit jobs
  const jobRows = useMemo(() => {
    const rows: Array<{ booking: CleaningBooking; job: CleaningJobRecord }> = [];
    for (const b of ops.bookings) {
      if (b.paymentStatus === 'cancelled' || b.paymentStatus === 'refunded') continue;
      if (!showUnconfirmedJobs && !isBookingConfirmed(b)) continue;
      for (const date of b.visitDates) {
        const slot = `${date} ${b.time}`;
        const job: CleaningJobRecord = b.jobs[slot] ?? {
          slot,
          date,
          time: b.time,
          staffId: '',
          status: 'To assign',
          completedStepIndexes: [],
          note: '',
          balanceReceived: false,
          updatedAt: b.createdAt,
        };
        if (cleanerView && cleanerFilterId && job.staffId !== cleanerFilterId) continue;
        rows.push({ booking: b, job });
      }
    }
    return rows.sort((a, b) => a.job.slot.localeCompare(b.job.slot));
  }, [ops.bookings, showUnconfirmedJobs, cleanerView, cleanerFilterId]);

  // KPIs
  const confirmedBookings = ops.bookings.filter(isBookingConfirmed);
  const totalConfirmedValueCents = confirmedBookings.reduce(
    (sum, b) => sum + b.estimateCents + b.productsCents,
    0
  );
  const pendingHoldCount = ops.bookings.filter((b) => b.paymentStatus === 'pending_deposit').length;
  const openJobsCount = jobRows.filter((r) => r.job.status !== 'Done').length;

  const filteredClients = useMemo(() => {
    const q = crmSearch.trim().toLowerCase();
    if (!q) return clientRollups;
    return clientRollups.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.address.toLowerCase().includes(q)
    );
  }, [clientRollups, crmSearch]);

  const copyShortcode = () => {
    navigator.clipboard?.writeText('[cleaning_booking]').catch(() => {});
    onNotify('Copied [cleaning_booking] WordPress shortcode.');
  };

  return (
    <div className="space-y-5">
      {/* Header strip */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white border border-[#E4E7EC] rounded-xl p-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#0F5C4D]">
            Cleaning Bookings Plugin · v2.3.0
          </p>
          <h2 className="font-display text-lg font-bold text-[#0F172A] mt-0.5">
            Home-size pricing, 50% deposits, recurring visits &amp; job checklists
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Runs live inside OmniGrow or export the matching WordPress plugin for <code className="font-mono-num">[cleaning_booking]</code>.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={copyShortcode}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#334155] bg-[#F8FAFC] hover:bg-[#F1F5F9] border border-[#E4E7EC] rounded-lg cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            Copy shortcode
          </button>
          <a
            href="/assets/aistudio/omnigrow-cleaning_b9ca8fcc.php"
            download="omnigrow-cleaning.php"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B473C] rounded-lg"
          >
            <Download className="w-3.5 h-3.5" />
            Download WP plugin (.php)
          </a>
        </div>
      </div>

      {/* KPI summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 bg-white border border-[#E4E7EC] rounded-xl">
          <p className="text-xs text-[#64748B]">Confirmed bookings</p>
          <p className="font-display text-2xl font-bold font-mono-num text-[#0F172A] mt-1">
            {confirmedBookings.length}
          </p>
        </div>
        <div className="p-4 bg-white border border-[#E4E7EC] rounded-xl">
          <p className="text-xs text-[#64748B]">Awaiting deposit</p>
          <p className="font-display text-2xl font-bold font-mono-num text-amber-700 mt-1">
            {pendingHoldCount}
          </p>
        </div>
        <div className="p-4 bg-white border border-[#E4E7EC] rounded-xl">
          <p className="text-xs text-[#64748B]">Open visit jobs</p>
          <p className="font-display text-2xl font-bold font-mono-num text-[#0F5C4D] mt-1">
            {openJobsCount}
          </p>
        </div>
        <div className="p-4 bg-white border border-[#E4E7EC] rounded-xl">
          <p className="text-xs text-[#64748B]">Confirmed value</p>
          <p className="font-display text-2xl font-bold font-mono-num text-[#0F172A] mt-1">
            {fmtCents(totalConfirmedValueCents)}
          </p>
        </div>
      </div>

      {/* Internal tabs */}
      <div className="flex border-b border-[#E4E7EC] gap-1 overflow-x-auto">
        {(
          [
            { id: 'book', label: 'Booking form & quotes', icon: Calendar },
            { id: 'jobs', label: `Jobs & checklist (${jobRows.length})`, icon: ClipboardCheck },
            { id: 'crm', label: `Clients CRM (${clientRollups.length})`, icon: Users },
            { id: 'settings', label: 'Pricing, hours & plugin', icon: Settings },
          ] as Array<{ id: CleaningTab; label: string; icon: React.ComponentType<{ className?: string }> }>
        ).map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold border-b-2 -mb-px whitespace-nowrap cursor-pointer ${
                tab === item.id
                  ? 'border-[#0F5C4D] text-[#0F5C4D]'
                  : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: BOOKING FORM & QUOTES */}
      {tab === 'book' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <form onSubmit={handleCreateBooking} className="lg:col-span-7 space-y-4">
            {/* Staff vs Customer mode */}
            <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-[#E4E7EC] rounded-xl p-3.5">
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setStaffMode(true)}
                  className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                    staffMode
                      ? 'bg-[#0F5C4D] text-white'
                      : 'bg-[#F1F5F9] text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  Office / staff booking (24h hold)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStaffMode(false);
                    if (visitDate <= todayIso(0)) setVisitDate(todayIso(1));
                  }}
                  className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                    !staffMode
                      ? 'bg-[#0F5C4D] text-white'
                      : 'bg-[#F1F5F9] text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  Customer online view (2h hold)
                </button>
              </div>
              {staffMode && clientRollups.length > 0 && (
                <select
                  aria-label="Pick existing client"
                  value={selectedClientKey}
                  onChange={(e) => handleSelectExistingClient(e.target.value)}
                  className="text-xs px-2.5 py-1.5 border border-[#E4E7EC] rounded-lg bg-white"
                >
                  <option value="">New client</option>
                  {clientRollups.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.name} — {c.phone}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Collapsible full price matrix */}
            <details className="bg-white border border-[#E4E7EC] rounded-xl p-3.5">
              <summary className="text-xs font-semibold text-[#0F5C4D] cursor-pointer">
                See all prices (Bachelor to 5+ bedrooms)
              </summary>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#E4E7EC] text-left text-[#64748B]">
                      <th className="py-1.5 pr-3">Service</th>
                      {CLEANING_HOME_SIZES.map((sz) => (
                        <th key={sz} className="py-1.5 px-2 whitespace-nowrap">
                          {sz}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {[...services, ...(windowsRow ? [windowsRow] : [])].map((row) => (
                      <tr key={row.name}>
                        <td className="py-1.5 pr-3 font-medium text-[#0F172A] whitespace-nowrap">
                          {row.name}
                        </td>
                        {row.pricesCents.map((p, idx) => (
                          <td key={idx} className="py-1.5 px-2 font-mono-num text-[#334155]">
                            {p === null ? '—' : fmtCents(p)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>

            {/* Step 1: Service & Home size */}
            <div className="bg-white border border-[#E4E7EC] rounded-xl p-4 space-y-3">
              <h3 className="text-sm font-semibold text-[#0F172A]">1. Your clean</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block text-xs font-medium text-[#475569]">
                  Service
                  <select
                    value={safeServiceIdx}
                    onChange={(e) => handleServiceChange(Number(e.target.value))}
                    className="mt-1 w-full px-3 py-2 text-xs border border-[#D0D5DD] rounded-lg bg-white text-[#0F172A]"
                  >
                    {services.map((svc, idx) => {
                      const valid = svc.pricesCents.filter((p): p is number => p !== null);
                      const minPrice = valid.length ? Math.min(...valid) : null;
                      return (
                        <option key={svc.name} value={idx}>
                          {svc.name}
                          {minPrice !== null ? ` (from ${fmtCents(minPrice)})` : ''}
                        </option>
                      );
                    })}
                  </select>
                </label>
                <label className="block text-xs font-medium text-[#475569]">
                  Home size
                  <select
                    value={effectiveSizeIdx}
                    onChange={(e) => setSizeIdx(Number(e.target.value))}
                    className="mt-1 w-full px-3 py-2 text-xs border border-[#D0D5DD] rounded-lg bg-white text-[#0F172A]"
                  >
                    {CLEANING_HOME_SIZES.map((sz, idx) => {
                      const p = activeService?.pricesCents[idx] ?? null;
                      const perVisit =
                        p !== null && visitsPerWeek > 0
                          ? ` · ${visitsPerWeek * 4} visits, ${fmtCents(Math.round(p / (visitsPerWeek * 4)))} each`
                          : '';
                      return (
                        <option key={sz} value={idx} disabled={p === null}>
                          {sz}
                          {p === null ? ' (not offered)' : ` — ${fmtCents(p)}${perVisit}`}
                        </option>
                      );
                    })}
                  </select>
                </label>
              </div>
            </div>

            {/* Step 2: Extras */}
            <div className="bg-white border border-[#E4E7EC] rounded-xl p-4 space-y-2.5">
              <h3 className="text-sm font-semibold text-[#0F172A]">2. Extras &amp; supplies</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {extras.map((ex, idx) => (
                  <label
                    key={ex.name}
                    className="flex items-center gap-2 text-xs text-[#334155] cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selectedExtrasIdx.includes(idx)}
                      onChange={() => toggleExtra(idx)}
                      className="accent-[#0F5C4D] w-4 h-4"
                    />
                    <span>
                      {ex.name} <span className="font-mono-num text-[#64748B]">({fmtCents(ex.priceCents)})</span>
                    </span>
                  </label>
                ))}
                {windowsRow && (
                  <label
                    className={`flex items-center gap-2 text-xs ${
                      windowsPriceForSize === null ? 'text-[#94A3B8] cursor-not-allowed' : 'text-[#334155] cursor-pointer'
                    }`}
                  >
                    <input
                      type="checkbox"
                      disabled={windowsPriceForSize === null}
                      checked={effectiveIncludeWindows}
                      onChange={(e) => setIncludeWindows(e.target.checked)}
                      className="accent-[#0F5C4D] w-4 h-4"
                    />
                    <span>
                      {windowsRow.name}{' '}
                      <span className="font-mono-num text-[#64748B]">
                        {windowsPriceForSize === null ? '(not offered)' : `(${fmtCents(windowsPriceForSize)})`}
                      </span>
                    </span>
                  </label>
                )}
              </div>
              <div className="pt-2 border-t border-[#F1F5F9]">
                <label className="flex items-center gap-2 text-xs font-medium text-[#0F5C4D] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ownSupplies}
                    onChange={(e) => setOwnSupplies(e.target.checked)}
                    className="accent-[#0F5C4D] w-4 h-4"
                  />
                  I will provide the cleaning supplies (10% off)
                </label>
              </div>
            </div>

            {/* Step 3: When */}
            <div className="bg-white border border-[#E4E7EC] rounded-xl p-4 space-y-3">
              <h3 className="text-sm font-semibold text-[#0F172A]">3. When</h3>
              {visitsPerWeek > 0 && (
                <fieldset className="border border-[#E4E7EC] rounded-lg p-3 space-y-2">
                  <legend className="text-xs font-semibold text-[#334155] px-1">
                    Choose your weekly day(s): pick {visitsPerWeek}
                  </legend>
                  <div className="flex flex-wrap gap-2">
                    {CLEANING_WEEKDAYS.filter((d) => ops.settings.workDays.includes(d.iso)).map((d) => {
                      const checked = weeklyDays.includes(d.iso);
                      const disabled = !checked && weeklyDays.length >= visitsPerWeek;
                      return (
                        <label
                          key={d.iso}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs ${
                            checked
                              ? 'bg-[#EAF3F1] border-[#0F5C4D] text-[#0F5C4D] font-semibold'
                              : disabled
                                ? 'bg-[#F8FAFC] border-[#E4E7EC] text-[#94A3B8]'
                                : 'bg-white border-[#D0D5DD] text-[#334155] cursor-pointer'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={disabled}
                            onChange={() => toggleWeeklyDay(d.iso)}
                            className="accent-[#0F5C4D]"
                          />
                          {d.label}
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block text-xs font-medium text-[#475569]">
                  {visitsPerWeek > 0 ? 'Start date (monthly plan)' : 'Visit date'}
                  <input
                    type="date"
                    min={staffMode ? todayIso(0) : todayIso(1)}
                    value={visitDate}
                    onChange={(e) => setVisitDate(e.target.value)}
                    required
                    className="mt-1 w-full px-3 py-2 text-xs border border-[#D0D5DD] rounded-lg bg-white text-[#0F172A]"
                  />
                </label>
                <label className="block text-xs font-medium text-[#475569]">
                  Available start times ({ops.settings.perSlot} team{ops.settings.perSlot === 1 ? '' : 's'}/slot)
                  <select
                    value={effectiveTime}
                    onChange={(e) => setSelectedTime(e.target.value)}
                    disabled={openTimes.length === 0}
                    className="mt-1 w-full px-3 py-2 text-xs border border-[#D0D5DD] rounded-lg bg-white text-[#0F172A]"
                  >
                    {openTimes.length === 0 ? (
                      <option value="">No slots available</option>
                    ) : (
                      openTimes.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))
                    )}
                  </select>
                </label>
              </div>
              {visitsPerWeek > 0 && computedVisitDates.length > 0 && (
                <p className="text-[11px] text-[#475569] bg-[#F8FAFC] border border-[#E4E7EC] rounded-lg p-2.5">
                  <strong>{computedVisitDates.length} visits generated:</strong>{' '}
                  <span className="font-mono-num">{computedVisitDates.join(', ')}</span>
                </p>
              )}
              {computedVisitDates.length > 0 && openTimes.length === 0 && (
                <p className="text-xs font-medium text-amber-700">
                  No open team times on that date (closed day or fully booked). Pick another date.
                </p>
              )}
            </div>

            {/* Optional Cleaning Products */}
            {ops.settings.products.length > 0 && (
              <details className="bg-white border border-[#E4E7EC] rounded-xl p-4">
                <summary className="text-sm font-semibold text-[#0F172A] cursor-pointer">
                  Add cleaning products (optional)
                </summary>
                <p className="text-xs text-[#64748B] mt-1 mb-3">
                  Paid in full today with the deposit. Delivered on your first visit.
                </p>
                <div className="space-y-2">
                  {ops.settings.products.map((prod) => (
                    <div
                      key={prod.id}
                      className="flex items-center justify-between gap-3 py-2 border-t border-[#F1F5F9]"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-[#0F172A] truncate">{prod.name}</p>
                        <p className="text-[11px] text-[#64748B] font-mono-num">
                          {fmtCents(prod.priceCents)} · {prod.stock} in stock
                        </p>
                      </div>
                      <input
                        type="number"
                        min={0}
                        max={Math.min(20, prod.stock)}
                        value={productQty[prod.id] ?? 0}
                        onChange={(e) =>
                          setProductQty((prev) => ({
                            ...prev,
                            [prod.id]: Math.max(0, Math.min(20, Number(e.target.value) || 0)),
                          }))
                        }
                        aria-label={`Quantity of ${prod.name}`}
                        className="w-20 px-2.5 py-1.5 text-xs font-mono-num border border-[#D0D5DD] rounded-lg"
                      />
                    </div>
                  ))}
                </div>
              </details>
            )}

            {/* Step 4: Details */}
            <div className="bg-white border border-[#E4E7EC] rounded-xl p-4 space-y-3">
              <h3 className="text-sm font-semibold text-[#0F172A]">4. Client details</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block text-xs font-medium text-[#475569]">
                  Name
                  <input
                    required
                    maxLength={80}
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    placeholder="e.g. Nomsa Dlamini"
                    className="mt-1 w-full px-3 py-2 text-xs border border-[#D0D5DD] rounded-lg"
                  />
                </label>
                <label className="block text-xs font-medium text-[#475569]">
                  Phone
                  <input
                    required
                    type="tel"
                    maxLength={20}
                    value={clientPhone}
                    onChange={(e) => setClientPhone(e.target.value)}
                    placeholder="082 555 0101"
                    className="mt-1 w-full px-3 py-2 text-xs border border-[#D0D5DD] rounded-lg"
                  />
                </label>
                <label className="block text-xs font-medium text-[#475569]">
                  Email
                  <input
                    required
                    type="email"
                    value={clientEmail}
                    onChange={(e) => setClientEmail(e.target.value)}
                    placeholder="client@example.com"
                    className="mt-1 w-full px-3 py-2 text-xs border border-[#D0D5DD] rounded-lg"
                  />
                </label>
              </div>
              <label className="block text-xs font-medium text-[#475569]">
                Property address
                <textarea
                  required
                  rows={2}
                  maxLength={300}
                  value={clientAddress}
                  onChange={(e) => setClientAddress(e.target.value)}
                  placeholder="Street address, complex/estate name, unit number & gate instructions"
                  className="mt-1 w-full px-3 py-2 text-xs border border-[#D0D5DD] rounded-lg"
                />
              </label>
              {staffMode && (
                <label className="block text-xs font-medium text-[#475569]">
                  Deposit collection
                  <select
                    value={depositMethod}
                    onChange={(e) => setDepositMethod(e.target.value as CleaningDepositMethod)}
                    className="mt-1 w-full sm:w-80 px-3 py-2 text-xs border border-[#D0D5DD] rounded-lg bg-white"
                  >
                    <option value="link">Payment link (holds slot for 24 hours)</option>
                    <option value="cash">Received in cash (confirm immediately)</option>
                    <option value="eft">Received by EFT (confirm immediately)</option>
                  </select>
                </label>
              )}
              <div className="space-y-1.5 pt-1">
                <label className="flex items-center gap-2 text-xs text-[#334155] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={(e) => setConsent(e.target.checked)}
                    className="accent-[#0F5C4D]"
                  />
                  {staffMode
                    ? 'The client agreed that their details may be used for this booking.'
                    : 'I agree that my details may be used to arrange this booking.'}
                </label>
                <label className="flex items-center gap-2 text-xs text-[#64748B] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={marketingOptIn}
                    onChange={(e) => setMarketingOptIn(e.target.checked)}
                    className="accent-[#0F5C4D]"
                  />
                  Send me offers and reminders (optional)
                </label>
              </div>
            </div>

            {/* Summary & submit */}
            <div className="bg-[#EAF3F1] border border-[#B8D7CE] rounded-xl p-4 space-y-3">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 className="text-sm font-bold text-[#0F172A]">Your total</h3>
                  <p className="text-[11px] text-[#334155] whitespace-pre-line mt-1">
                    {ops.settings.policy}
                  </p>
                </div>
                <div className="text-right font-mono-num shrink-0 space-y-0.5">
                  <p className="text-xs text-[#475569]">Estimate</p>
                  <p className="text-lg font-bold text-[#0F172A]">
                    {quote.available ? fmtCents(quote.estimateCents) : 'On request'}
                  </p>
                  <p className="text-xs text-[#0F5C4D] font-semibold">
                    Deposit (50%): {quote.available ? fmtCents(quote.depositCents) : '—'}
                  </p>
                  <p className="text-[11px] text-[#475569]">
                    Balance: {quote.available ? fmtCents(quote.balanceCents) : '—'}
                  </p>
                  {quote.productsCents > 0 && (
                    <p className="text-[11px] font-semibold text-[#0F172A]">
                      Products: {fmtCents(quote.productsCents)} · Pay today: {fmtCents(quote.payTodayCents)}
                    </p>
                  )}
                </div>
              </div>
              {formError && (
                <p className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  {formError}
                </p>
              )}
              <button
                type="submit"
                className="w-full py-2.5 px-4 text-sm font-bold text-white bg-[#0F5C4D] hover:bg-[#0B473C] rounded-lg cursor-pointer"
              >
                {staffMode ? 'Save booking' : 'Request booking (50% deposit hold)'}
              </button>
            </div>
          </form>

          {/* Right column: Recent bookings list */}
          <div className="lg:col-span-5 space-y-3">
            <div className="bg-white border border-[#E4E7EC] rounded-xl p-4">
              <h3 className="text-sm font-semibold text-[#0F172A]">
                Recent cleaning bookings ({ops.bookings.length})
              </h3>
              <p className="text-xs text-[#64748B] mt-0.5">
                Confirm deposit payments or cancel to release team slots immediately.
              </p>
              {ops.bookings.length === 0 ? (
                <p className="text-xs text-[#64748B] py-8 text-center">
                  No cleaning bookings yet. Use the quote form to save your first booking.
                </p>
              ) : (
                <div className="mt-3 space-y-3 max-h-[680px] overflow-y-auto pr-1">
                  {ops.bookings.map((b) => (
                    <div
                      key={b.id}
                      className="border border-[#E4E7EC] rounded-lg p-3 space-y-2 bg-[#FCFDFE]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#0F172A] truncate">
                            {b.reference} · {b.clientName}
                          </p>
                          <p className="text-[11px] text-[#475569]">
                            {b.serviceName} ({b.sizeLabel})
                          </p>
                          <p className="text-[11px] text-[#64748B] font-mono-num">
                            {b.visitDates[0]} at {b.time}
                            {b.visitDates.length > 1 ? ` (+${b.visitDates.length - 1} visits)` : ''}
                          </p>
                        </div>
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded border whitespace-nowrap ${PAYMENT_STATUS_STYLE[b.paymentStatus]}`}
                        >
                          {PAYMENT_STATUS_LABEL[b.paymentStatus]}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#475569] font-mono-num pt-1 border-t border-[#F1F5F9]">
                        <span>
                          Est: {fmtCents(b.estimateCents)} · Dep: {fmtCents(b.depositCents)}
                        </span>
                        <select
                          aria-label={`Payment status for ${b.reference}`}
                          value={b.paymentStatus}
                          onChange={(e) =>
                            handleBookingPaymentStatus(b.id, e.target.value as CleaningPaymentStatus)
                          }
                          className="text-[11px] px-2 py-1 border border-[#D0D5DD] rounded bg-white text-[#0F172A]"
                        >
                          {Object.entries(PAYMENT_STATUS_LABEL).map(([val, label]) => (
                            <option key={val} value={val}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: JOBS & MANDATORY CHECKLIST */}
      {tab === 'jobs' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-[#E4E7EC] rounded-xl p-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setCleanerView(false)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                  !cleanerView ? 'bg-[#0F5C4D] text-white' : 'bg-[#F1F5F9] text-[#475569]'
                }`}
              >
                Admin dispatch view
              </button>
              <button
                type="button"
                onClick={() => setCleanerView(true)}
                className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                  cleanerView ? 'bg-[#0F5C4D] text-white' : 'bg-[#F1F5F9] text-[#475569]'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Cleaner view (hides pricing &amp; email)
              </button>
              {cleanerView && (
                <select
                  aria-label="Filter jobs by cleaner"
                  value={cleanerFilterId}
                  onChange={(e) => setCleanerFilterId(e.target.value)}
                  className="text-xs px-2.5 py-1.5 border border-[#D0D5DD] rounded-lg bg-white"
                >
                  <option value="">All cleaners</option>
                  {data.staff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <label className="flex items-center gap-2 text-xs text-[#475569] cursor-pointer">
              <input
                type="checkbox"
                checked={showUnconfirmedJobs}
                onChange={(e) => setShowUnconfirmedJobs(e.target.checked)}
                className="accent-[#0F5C4D]"
              />
              Show awaiting-deposit jobs
            </label>
          </div>

          {jobRows.length === 0 ? (
            <div className="bg-white border border-[#E4E7EC] rounded-xl p-10 text-center">
              <p className="text-sm font-medium text-[#0F172A]">No cleaning jobs to show</p>
              <p className="text-xs text-[#64748B] mt-1">
                Confirm a booking deposit in the Booking form tab to generate visit jobs here.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {jobRows.map(({ booking: b, job }) => {
                const doneCount = job.completedStepIndexes.length;
                const allDone = doneCount >= checklistSteps.length;
                return (
                  <div
                    key={`${b.id}:${job.slot}`}
                    className="bg-white border border-[#E4E7EC] rounded-xl p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono-num text-xs font-bold text-[#0F5C4D]">
                          {job.slot}
                        </p>
                        <h4 className="text-sm font-bold text-[#0F172A]">
                          {b.serviceName} · {b.sizeLabel}
                        </h4>
                        <p className="text-xs text-[#475569]">
                          {b.clientName} · {b.clientPhone}
                        </p>
                        <p className="text-xs text-[#64748B]">{b.clientAddress}</p>
                        {!cleanerView && (
                          <p className="text-[11px] font-mono-num text-[#64748B] mt-1">
                            {b.clientEmail} · Est {fmtCents(b.estimateCents)} · Bal {fmtCents(b.balanceCents)}
                          </p>
                        )}
                      </div>
                      <span
                        className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg border whitespace-nowrap ${
                          job.status === 'Done'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : job.status === 'Quality check'
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-[#F1F5F9] text-[#334155] border-[#E4E7EC]'
                        }`}
                      >
                        {job.status}
                      </span>
                    </div>

                    {b.selectedExtras.length > 0 && (
                      <p className="text-[11px] text-[#475569] bg-[#F8FAFC] border border-[#E4E7EC] rounded-lg px-2.5 py-1.5">
                        <strong>Extras:</strong> {b.selectedExtras.join(', ')}
                        {b.ownSuppliesDiscount ? ' · Client supplies (10% off)' : ''}
                      </p>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {!cleanerView && (
                        <label className="block text-xs font-medium text-[#475569]">
                          Assigned cleaner / team
                          <select
                            value={job.staffId}
                            onChange={(e) =>
                              handleUpdateJob(b.id, job.slot, { staffId: e.target.value })
                            }
                            className="mt-1 w-full px-2.5 py-1.5 text-xs border border-[#D0D5DD] rounded-lg bg-white"
                          >
                            <option value="">Not assigned</option>
                            {data.staff.map((st) => (
                              <option key={st.id} value={st.id}>
                                {st.name}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      <label className="block text-xs font-medium text-[#475569]">
                        Job status
                        <select
                          value={job.status}
                          onChange={(e) =>
                            handleUpdateJob(b.id, job.slot, {
                              status: e.target.value as CleaningJobStatus,
                            })
                          }
                          className="mt-1 w-full px-2.5 py-1.5 text-xs border border-[#D0D5DD] rounded-lg bg-white"
                        >
                          {CLEANING_JOB_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    {!cleanerView && (
                      <label className="inline-flex items-center gap-2 text-xs font-medium text-[#0F172A] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={job.balanceReceived}
                          onChange={(e) =>
                            handleUpdateJob(b.id, job.slot, { balanceReceived: e.target.checked })
                          }
                          className="accent-[#0F5C4D] w-4 h-4"
                        />
                        Balance received ({fmtCents(b.balanceCents)})
                      </label>
                    )}

                    {/* Room checklist */}
                    <div className="border-t border-[#F1F5F9] pt-2.5 space-y-1.5">
                      <p className="text-[11px] font-semibold text-[#334155] flex items-center justify-between">
                        <span>Mandatory checklist before Done</span>
                        <span className={`font-mono-num ${allDone ? 'text-emerald-700' : 'text-amber-700'}`}>
                          {doneCount}/{checklistSteps.length}
                        </span>
                      </p>
                      {checklistSteps.map((step, idx) => {
                        const checked = job.completedStepIndexes.includes(idx);
                        return (
                          <label
                            key={`${b.id}:${job.slot}:${idx}`}
                            className="flex items-start gap-2 text-xs text-[#334155] cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {
                                const next = checked
                                  ? job.completedStepIndexes.filter((i) => i !== idx)
                                  : [...job.completedStepIndexes, idx];
                                handleUpdateJob(b.id, job.slot, { completedStepIndexes: next });
                              }}
                              className="accent-[#0F5C4D] mt-0.5"
                            />
                            <span className={checked ? 'line-through text-[#64748B]' : ''}>
                              {step}
                            </span>
                          </label>
                        );
                      })}
                    </div>

                    <textarea
                      rows={2}
                      value={job.note}
                      onChange={(e) => handleUpdateJob(b.id, job.slot, { note: e.target.value })}
                      placeholder="Notes: damage, missing supplies, follow-up"
                      className="w-full px-2.5 py-1.5 text-xs border border-[#D0D5DD] rounded-lg"
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: CLIENTS (CRM) */}
      {tab === 'crm' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full sm:w-80">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={crmSearch}
                onChange={(e) => setCrmSearch(e.target.value)}
                placeholder="Search client name, phone, email..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-[#D0D5DD] rounded-lg"
              />
            </div>
            <p className="text-xs text-[#64748B]">
              {filteredClients.length} client{filteredClients.length === 1 ? '' : 's'} deduplicated by email
            </p>
          </div>

          {filteredClients.length === 0 ? (
            <div className="bg-white border border-[#E4E7EC] rounded-xl p-10 text-center text-xs text-[#64748B]">
              No cleaning clients recorded yet.
            </div>
          ) : (
            <div className="bg-white border border-[#E4E7EC] rounded-xl overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F8FAFC] border-b border-[#E4E7EC] text-[#64748B]">
                  <tr>
                    <th className="py-2.5 px-4">Client</th>
                    <th className="py-2.5 px-4">Bookings &amp; Value</th>
                    <th className="py-2.5 px-4">Stage &amp; Follow-up</th>
                    <th className="py-2.5 px-4">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {filteredClients.map((c) => {
                    const waDigits = toWhatsAppDigits(c.phone, settings.country);
                    const isDue = Boolean(c.crm.followUpDate && c.crm.followUpDate <= todayIso(0));
                    return (
                      <tr key={c.key} className="align-top">
                        <td className="py-3 px-4 space-y-1">
                          <p className="font-bold text-[#0F172A]">{c.name}</p>
                          <p className="text-[#475569]">{c.email}</p>
                          <p className="text-[#64748B] max-w-xs">{c.address}</p>
                          <div className="flex items-center gap-3 pt-1">
                            <a
                              href={`tel:${c.phone}`}
                              className="inline-flex items-center gap-1 text-[#0F5C4D] hover:underline"
                            >
                              <Phone className="w-3 h-3" />
                              {c.phone}
                            </a>
                            {waDigits && (
                              <a
                                href={`https://wa.me/${waDigits}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-emerald-700 hover:underline"
                              >
                                <MessageCircle className="w-3 h-3" />
                                WhatsApp
                              </a>
                            )}
                          </div>
                          <p className="text-[11px] text-[#64748B]">
                            Offers opt-in: {c.marketingOptIn ? 'Yes' : 'No'}
                          </p>
                        </td>
                        <td className="py-3 px-4 font-mono-num space-y-0.5 whitespace-nowrap">
                          <p className="font-semibold text-[#0F172A]">
                            {c.confirmedBookings} confirmed
                          </p>
                          <p className="text-[#0F5C4D]">{fmtCents(c.totalValueCents)}</p>
                          <p className="text-[11px] text-[#64748B]">Latest: {c.latestSlot}</p>
                        </td>
                        <td className="py-3 px-4 space-y-2">
                          <select
                            aria-label={`CRM stage for ${c.name}`}
                            value={c.crm.stage}
                            onChange={(e) =>
                              handleUpdateCrmMeta(c.key, {
                                stage: e.target.value as CleaningCrmStage,
                              })
                            }
                            className="w-36 px-2.5 py-1.5 border border-[#D0D5DD] rounded-lg bg-white"
                          >
                            {CLEANING_CRM_STAGES.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="date"
                              aria-label={`Follow-up date for ${c.name}`}
                              value={c.crm.followUpDate}
                              onChange={(e) =>
                                handleUpdateCrmMeta(c.key, { followUpDate: e.target.value })
                              }
                              className="px-2 py-1 border border-[#D0D5DD] rounded-lg"
                            />
                            {isDue && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200">
                                Due
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <textarea
                            rows={3}
                            value={c.crm.notes}
                            onChange={(e) => handleUpdateCrmMeta(c.key, { notes: e.target.value })}
                            placeholder="Follow-up notes, preferred cleaner, gate code..."
                            className="w-full min-w-[200px] px-2.5 py-1.5 border border-[#D0D5DD] rounded-lg"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: SETTINGS, PRICING MATRIX & WP PLUGIN */}
      {tab === 'settings' && (
        <div className="space-y-4">
          <div className="bg-white border border-[#E4E7EC] rounded-xl p-4 space-y-4">
            <h3 className="text-sm font-bold text-[#0F172A]">Availability &amp; team slots</h3>
            <div className="flex flex-wrap gap-3">
              {CLEANING_WEEKDAYS.map((d) => {
                const active = ops.settings.workDays.includes(d.iso);
                return (
                  <label key={d.iso} className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={active}
                      onChange={() =>
                        mutateCleaning((prev) => {
                          const exists = prev.settings.workDays.includes(d.iso);
                          const next = exists
                            ? prev.settings.workDays.filter((x) => x !== d.iso)
                            : [...prev.settings.workDays, d.iso].sort((a, b) => a - b);
                          return {
                            ...prev,
                            settings: {
                              ...prev.settings,
                              workDays: next.length ? next : [1, 2, 3, 4, 5],
                            },
                          };
                        })
                      }
                      className="accent-[#0F5C4D]"
                    />
                    {d.label}
                  </label>
                );
              })}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <label className="block text-xs font-medium text-[#475569]">
                Opens
                <input
                  type="time"
                  value={ops.settings.startTime}
                  onChange={(e) =>
                    mutateCleaning((prev) => ({
                      ...prev,
                      settings: { ...prev.settings, startTime: e.target.value || '09:00' },
                    }))
                  }
                  className="mt-1 w-full px-2.5 py-1.5 border border-[#D0D5DD] rounded-lg"
                />
              </label>
              <label className="block text-xs font-medium text-[#475569]">
                Closes
                <input
                  type="time"
                  value={ops.settings.endTime}
                  onChange={(e) =>
                    mutateCleaning((prev) => ({
                      ...prev,
                      settings: { ...prev.settings, endTime: e.target.value || '17:00' },
                    }))
                  }
                  className="mt-1 w-full px-2.5 py-1.5 border border-[#D0D5DD] rounded-lg"
                />
              </label>
              <label className="block text-xs font-medium text-[#475569]">
                Slot gap (minutes)
                <input
                  type="number"
                  min={30}
                  max={720}
                  step={15}
                  value={ops.settings.gapMinutes}
                  onChange={(e) =>
                    mutateCleaning((prev) => ({
                      ...prev,
                      settings: {
                        ...prev.settings,
                        gapMinutes: Math.max(30, Math.min(720, Number(e.target.value) || 120)),
                      },
                    }))
                  }
                  className="mt-1 w-full px-2.5 py-1.5 border border-[#D0D5DD] rounded-lg font-mono-num"
                />
              </label>
              <label className="block text-xs font-medium text-[#475569]">
                Teams per slot
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={ops.settings.perSlot}
                  onChange={(e) =>
                    mutateCleaning((prev) => ({
                      ...prev,
                      settings: {
                        ...prev.settings,
                        perSlot: Math.max(1, Number(e.target.value) || 1),
                      },
                    }))
                  }
                  className="mt-1 w-full px-2.5 py-1.5 border border-[#D0D5DD] rounded-lg font-mono-num"
                />
              </label>
            </div>
            <p className="text-xs text-[#475569]">
              Generated start times:{' '}
              <strong className="font-mono-num">
                {configuredStartTimes.length ? configuredStartTimes.join(', ') : 'none — check hours'}
              </strong>
            </p>
            <label className="block text-xs font-medium text-[#475569]">
              Closed dates / public holidays (YYYY-MM-DD, one per line)
              <textarea
                rows={3}
                value={ops.settings.closedDates}
                onChange={(e) =>
                  mutateCleaning((prev) => ({
                    ...prev,
                    settings: { ...prev.settings, closedDates: e.target.value },
                  }))
                }
                placeholder={'2027-01-01\n2027-03-21'}
                className="mt-1 w-full sm:w-64 px-2.5 py-1.5 border border-[#D0D5DD] rounded-lg font-mono-num"
              />
            </label>
          </div>

          <div className="bg-white border border-[#E4E7EC] rounded-xl p-4 space-y-3">
            <h3 className="text-sm font-bold text-[#0F172A]">Service matrices, policy &amp; checklist</h3>
            {(
              [
                {
                  key: 'services',
                  label: 'Services: Name|Bachelor|1|2|3|4|5+ bedrooms (use - if not offered)',
                  rows: 7,
                },
                { key: 'extras', label: 'Extras: Name|Price', rows: 5 },
                { key: 'windows', label: 'Windows: Name|Bachelor|1|2|3|4|5+ bedrooms', rows: 2 },
                { key: 'policy', label: 'Booking & deposit policy', rows: 3 },
                { key: 'checklist', label: 'Room-by-room checklist (one item per line)', rows: 5 },
              ] as const
            ).map((field) => (
              <label key={field.key} className="block text-xs font-medium text-[#475569]">
                {field.label}
                <textarea
                  rows={field.rows}
                  value={ops.settings[field.key]}
                  onChange={(e) =>
                    mutateCleaning((prev) => ({
                      ...prev,
                      settings: { ...prev.settings, [field.key]: e.target.value },
                    }))
                  }
                  className="mt-1 w-full px-3 py-2 text-xs border border-[#D0D5DD] rounded-lg font-mono-num"
                />
              </label>
            ))}
          </div>

          {/* Optional Products */}
          <div className="bg-white border border-[#E4E7EC] rounded-xl p-4 space-y-3">
            <h3 className="text-sm font-bold text-[#0F172A]">Cleaning products add-on catalog</h3>
            <div className="divide-y divide-[#F1F5F9]">
              {ops.settings.products.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-2 py-2 text-xs">
                  <div>
                    <p className="font-medium text-[#0F172A]">{p.name}</p>
                    <p className="font-mono-num text-[#64748B]">
                      {fmtCents(p.priceCents)} · {p.stock} in stock
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      mutateCleaning((prev) => ({
                        ...prev,
                        settings: {
                          ...prev.settings,
                          products: prev.settings.products.filter((x) => x.id !== p.id),
                        },
                      }))
                    }
                    className="p-1.5 text-[#64748B] hover:text-rose-700 rounded cursor-pointer"
                    aria-label={`Remove ${p.name}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-2">
              <input
                value={newProdName}
                onChange={(e) => setNewProdName(e.target.value)}
                placeholder="Product name"
                className="sm:col-span-2 px-2.5 py-1.5 text-xs border border-[#D0D5DD] rounded-lg"
              />
              <input
                type="number"
                value={newProdPrice}
                onChange={(e) => setNewProdPrice(e.target.value)}
                placeholder="Price"
                className="px-2.5 py-1.5 text-xs border border-[#D0D5DD] rounded-lg font-mono-num"
              />
              <div className="flex gap-2">
                <input
                  type="number"
                  value={newProdStock}
                  onChange={(e) => setNewProdStock(e.target.value)}
                  placeholder="Stock"
                  className="w-20 px-2.5 py-1.5 text-xs border border-[#D0D5DD] rounded-lg font-mono-num"
                />
                <button
                  type="button"
                  onClick={handleAddProduct}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#0F5C4D] rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add
                </button>
              </div>
            </div>
          </div>

          {/* Attached WordPress plugin card */}
          <div className="bg-[#F8FAFC] border border-[#E4E7EC] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <p className="text-xs font-bold text-[#0F172A] flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-[#0F5C4D]" />
                Attached WordPress plugin ready (omnigrow-cleaning.php v2.3.0)
              </p>
              <p className="text-xs text-[#64748B]">
                Install in WordPress Plugins → Add New → Upload, then drop <code className="font-mono-num">[cleaning_booking]</code> onto any page.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <a
                href="/assets/aistudio/omnigrow-cleaning_b9ca8fcc.php"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-[#334155] bg-white border border-[#D0D5DD] rounded-lg"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                View source
              </a>
              <a
                href="/assets/aistudio/omnigrow-cleaning_b9ca8fcc.php"
                download="omnigrow-cleaning.php"
                className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-white bg-[#0F5C4D] rounded-lg"
              >
                <Download className="w-3.5 h-3.5" />
                Download .php
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
