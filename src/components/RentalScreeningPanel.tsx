import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  FileCheck2,
  Landmark,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { formatMoney } from '../data/countryConfig';
import type {
  CountryCode,
  OmniGrowData,
  RentalApplicationMeta,
  RentalCheckStatus,
  RentalDecisionStatus,
  RentalRefundCase,
  SalonBooking,
} from '../types/omnigrow';

interface RentalScreeningPanelProps {
  booking: SalonBooking;
  data: OmniGrowData;
  country: CountryCode;
  businessName: string;
  onUpdateData: (updater: (prev: OmniGrowData) => OmniGrowData) => void;
  onNotify: (msg: string) => void;
}

const CHECK_LABELS: Array<{ key: keyof Pick<RentalApplicationMeta['checks'], 'idCheck' | 'creditReport' | 'affordability' | 'landlordReference'>; label: string }> = [
  { key: 'idCheck', label: 'ID / Passport check' },
  { key: 'creditReport', label: 'Credit report' },
  { key: 'affordability', label: 'Affordability (3× rent)' },
  { key: 'landlordReference', label: 'Landlord reference' },
];

const CHECK_STATUS_OPTIONS: RentalCheckStatus[] = ['pending', 'pass', 'fail', 'waived'];

const REFUND_CASE_DAYS: Record<RentalRefundCase, { label: string; days: number }> = {
  none: { label: 'Active lease (held in trust)', days: 0 },
  no_damage_7d: { label: 'No damage — 7 days after lease ends', days: 7 },
  damage_no_dispute_14d: { label: 'Deductions, no dispute — 14 days', days: 14 },
  tenant_absent_21d: { label: 'Tenant missed inspection — 21 days', days: 21 },
};

function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return '';
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function daysBetween(fromIso: string, toIso: string): number {
  const a = new Date(`${fromIso}T00:00:00Z`).getTime();
  const b = new Date(`${toIso}T00:00:00Z`).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.floor((b - a) / 86_400_000);
}

function buildDefaultRentalMeta(booking: SalonBooking, data: OmniGrowData): RentalApplicationMeta {
  const policy = data.settings.rentalPolicy;
  const retentionMonths = policy?.documentRetentionMonths ?? 12;
  const deleteAfter = new Date();
  deleteAfter.setMonth(deleteAfter.getMonth() + retentionMonths);
  return {
    screeningFee: {
      amount: policy?.screeningFeeAmount ?? (data.settings.country === 'UG' ? 60000 : 250),
      payer: policy?.screeningFeePayer ?? 'applicant',
      reusable30Days: true,
      status: booking.attachedDocRefs?.length ? 'not_charged' : 'pending_docs',
      unitAvailableConfirmed: false,
      docsCompleteConfirmed: (booking.attachedDocRefs?.length ?? 0) >= 2,
    },
    checks: {
      idCheck: 'pending',
      creditReport: 'pending',
      affordability: 'pending',
      landlordReference: 'pending',
    },
    qualifyingCriteriaUsed: policy?.qualifyingCriteria?.length
      ? policy.qualifyingCriteria
      : [
          'Valid government-issued ID or passport',
          'Verifiable income of at least 3× monthly rent',
          'Most recent payslip(s) or 3 months bank statements',
          'Credit report & resolved accounts review',
          'Previous landlord reference check',
        ],
    decision: { status: 'pending' },
    moveIn: {
      leaseSigned: false,
      depositPaid: booking.depositStatus === 'paid',
      firstRentPaid: false,
      inspectionPhotosCount: 0,
      moveInDate: booking.date,
    },
    trustDeposit: {
      principalAmount: booking.depositRequired > 0 ? booking.depositRequired : booking.price,
      trustAccountLabel: policy?.defaultTrustBankLabel || `${data.settings.businessName} Trust Account`,
      annualInterestRatePercent: policy?.defaultDepositInterestRatePercent ?? 6.5,
      receivedDate: booking.depositStatus === 'paid' ? booking.createdAt : undefined,
      refundCase: 'none',
      refundStatus: 'held',
    },
    popia: {
      consentGiven: false,
      creditCheckConsent: false,
      retentionMonths,
      deleteAfterDate: deleteAfter.toISOString().slice(0, 10),
    },
  };
}

export const RentalScreeningPanel: React.FC<RentalScreeningPanelProps> = ({
  booking,
  data,
  country,
  onUpdateData,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<'screen' | 'deposit' | 'popia'>('screen');
  const [decisionReasonDraft, setDecisionReasonDraft] = useState(
    booking.rentalMeta?.decision.reason || ''
  );
  const [confirmPurge, setConfirmPurge] = useState(false);

  const meta = useMemo(
    () => booking.rentalMeta ?? buildDefaultRentalMeta(booking, data),
    [booking, data]
  );

  const updateMeta = (updater: (cur: RentalApplicationMeta) => RentalApplicationMeta) => {
    onUpdateData((prev) => ({
      ...prev,
      bookings: prev.bookings.map((b) => {
        if (b.id !== booking.id) return b;
        const base = b.rentalMeta ?? buildDefaultRentalMeta(b, prev);
        return { ...b, rentalMeta: updater(base) };
      }),
    }));
  };

  const today = new Date().toISOString().slice(0, 10);
  const rent = booking.price || 0;
  const incomeRatio =
    meta.monthlyGrossIncome && rent > 0 ? meta.monthlyGrossIncome / rent : null;

  const accruedInterest = useMemo(() => {
    const principal = Number(meta.trustDeposit.principalAmount) || 0;
    const rate = (Number(meta.trustDeposit.annualInterestRatePercent) || 0) / 100;
    if (!principal || !rate || !meta.trustDeposit.receivedDate) return 0;
    const endDate = meta.trustDeposit.refundedAt
      ? meta.trustDeposit.refundedAt.slice(0, 10)
      : today;
    const heldDays = Math.max(0, daysBetween(meta.trustDeposit.receivedDate, endDate));
    return Math.round(principal * rate * (heldDays / 365) * 100) / 100;
  }, [meta.trustDeposit, today]);

  const refundDaysLeft = useMemo(() => {
    if (!meta.trustDeposit.refundDueDate || meta.trustDeposit.refundStatus === 'refunded') {
      return null;
    }
    return daysBetween(today, meta.trustDeposit.refundDueDate);
  }, [meta.trustDeposit.refundDueDate, meta.trustDeposit.refundStatus, today]);

  const attachedRefs = booking.attachedDocRefs ?? [];

  const handleDecision = (status: RentalDecisionStatus) => {
    const trimmed = decisionReasonDraft.trim();
    if ((status === 'declined' || status === 'more_info') && !trimmed) {
      onNotify('Record a written reason before declining or requesting more information.');
      return;
    }
    const nowIso = new Date().toISOString();
    updateMeta((cur) => ({
      ...cur,
      decision: { status, reason: trimmed || 'Meets written qualifying criteria.', decidedAt: nowIso },
    }));
    onUpdateData((prev) => ({
      ...prev,
      bookings: prev.bookings.map((b) =>
        b.id === booking.id && status === 'approved' ? { ...b, stage: 'confirmed' } : b
      ),
    }));
    onNotify(
      status === 'approved'
        ? 'Application approved and moved to Screened.'
        : status === 'declined'
        ? 'Application declined with written reason recorded.'
        : 'Requested more info from applicant.'
    );
  };

  const handlePurgeDocs = () => {
    const refsToRemove = new Set(booking.attachedDocRefs ?? []);
    const nowIso = new Date().toISOString();
    onUpdateData((prev) => ({
      ...prev,
      docs: (prev.docs ?? []).map((d) =>
        refsToRemove.has(d.referenceCode)
          ? {
              ...d,
              previewDataUrl: undefined,
              extractedSummary: undefined,
              retentionNote: `Documents purged on ${nowIso.slice(0, 10)} per POPIA retention policy.`,
            }
          : d
      ),
      bookings: prev.bookings.map((b) =>
        b.id !== booking.id
          ? b
          : {
              ...b,
              attachedDocRefs: [],
              rentalMeta: {
                ...(b.rentalMeta ?? buildDefaultRentalMeta(b, prev)),
                popia: {
                  ...(b.rentalMeta ?? buildDefaultRentalMeta(b, prev)).popia,
                  documentsPurgedAt: nowIso,
                },
              },
            }
      ),
    }));
    setConfirmPurge(false);
    onNotify('Uploaded document copies purged under POPIA retention.');
  };

  const canChargeFee =
    Boolean(meta.screeningFee.unitAvailableConfirmed) &&
    Boolean(meta.screeningFee.docsCompleteConfirmed);

  return (
    <div className="p-3.5 rounded-xl bg-[#F7F8FA] border border-[#E4E7EC] space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0F172A]">
          <FileCheck2 className="w-3.5 h-3.5 text-[#0F5C4D]" />
          Rental application &amp; compliance
        </div>
        <span className="text-[11px] font-medium text-[#475569] capitalize">
          {meta.decision.status.replace('_', ' ')}
        </span>
      </div>

      <div className="grid grid-cols-3 p-0.5 bg-[#E4E7EC]/60 rounded-lg text-[11px] font-medium">
        {(
          [
            ['screen', 'Screen & Decide'],
            ['deposit', 'Trust & Move-in'],
            ['popia', 'POPIA & Docs'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={`py-1.5 rounded-md cursor-pointer transition-colors ${
              activeTab === id
                ? 'bg-white text-[#0F172A] shadow-xs font-semibold'
                : 'text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {activeTab === 'screen' && (
        <div className="space-y-3 text-[11px]">
          {/* Screening Fee Gate */}
          <div className="p-2.5 rounded-lg bg-white border border-[#E4E7EC] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[#0F172A]">
                Screening fee: {formatMoney(meta.screeningFee.amount, country)}
              </span>
              <span className="capitalize font-medium text-[#0F5C4D]">
                {meta.screeningFee.status.replace('_', ' ')}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[#475569]">
              <label className="inline-flex items-center gap-1 cursor-pointer">
                <span className="text-[#64748B]">Payer:</span>
                <select
                  value={meta.screeningFee.payer}
                  onChange={(e) =>
                    updateMeta((cur) => ({
                      ...cur,
                      screeningFee: {
                        ...cur.screeningFee,
                        payer: e.target.value === 'landlord' ? 'landlord' : 'applicant',
                      },
                    }))
                  }
                  className="h-6 px-1.5 border border-[#E4E7EC] rounded text-[11px] bg-white"
                >
                  <option value="applicant">Applicant</option>
                  <option value="landlord">Landlord</option>
                </select>
              </label>
              <label className="inline-flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={meta.screeningFee.reusable30Days}
                  onChange={(e) =>
                    updateMeta((cur) => ({
                      ...cur,
                      screeningFee: { ...cur.screeningFee, reusable30Days: e.target.checked },
                    }))
                  }
                  className="accent-[#0F5C4D]"
                />
                30-day reusable
              </label>
            </div>
            <div className="flex flex-wrap gap-3 text-[#334155]">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(meta.screeningFee.unitAvailableConfirmed)}
                  onChange={(e) =>
                    updateMeta((cur) => ({
                      ...cur,
                      screeningFee: {
                        ...cur.screeningFee,
                        unitAvailableConfirmed: e.target.checked,
                      },
                    }))
                  }
                  className="accent-[#0F5C4D]"
                />
                Unit still available
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(meta.screeningFee.docsCompleteConfirmed)}
                  onChange={(e) =>
                    updateMeta((cur) => ({
                      ...cur,
                      screeningFee: {
                        ...cur.screeningFee,
                        docsCompleteConfirmed: e.target.checked,
                      },
                    }))
                  }
                  className="accent-[#0F5C4D]"
                />
                Docs complete ({attachedRefs.length})
              </label>
            </div>
            <div className="flex flex-wrap gap-2 pt-0.5">
              {meta.screeningFee.status !== 'paid' && (
                <button
                  type="button"
                  disabled={!canChargeFee}
                  onClick={() => {
                    updateMeta((cur) => ({
                      ...cur,
                      screeningFee: {
                        ...cur.screeningFee,
                        status: 'paid',
                        chargedAt: new Date().toISOString(),
                      },
                    }));
                    onNotify('Screening fee marked paid.');
                  }}
                  className="px-2.5 py-1 rounded-md bg-[#0F5C4D] hover:bg-[#0B4A3E] disabled:opacity-40 text-white font-semibold cursor-pointer"
                >
                  Charge / mark paid
                </button>
              )}
              {meta.screeningFee.status === 'paid' && (
                <button
                  type="button"
                  onClick={() => {
                    updateMeta((cur) => ({
                      ...cur,
                      screeningFee: {
                        ...cur.screeningFee,
                        status: 'refunded',
                        refundedAt: new Date().toISOString(),
                      },
                    }));
                    onNotify('Screening fee marked refunded (no check run).');
                  }}
                  className="px-2.5 py-1 rounded-md border border-[#E4E7EC] bg-white hover:border-[#B91C1C] text-[#B91C1C] font-medium cursor-pointer"
                >
                  Refund fee
                </button>
              )}
            </div>
          </div>

          {/* Standard Written Checks */}
          <div className="p-2.5 rounded-lg bg-white border border-[#E4E7EC] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[#0F172A]">Fair screening checks</span>
              {incomeRatio !== null && (
                <span
                  className={`font-mono-num font-semibold ${
                    incomeRatio >= 3 ? 'text-[#0F5C4D]' : 'text-[#B45309]'
                  }`}
                >
                  {incomeRatio.toFixed(1)}× rent
                </span>
              )}
            </div>
            <div className="space-y-1.5">
              {CHECK_LABELS.map(({ key, label }) => (
                <div key={key} className="flex items-center justify-between gap-2">
                  <span className="text-[#334155]">{label}</span>
                  <select
                    value={meta.checks[key]}
                    onChange={(e) =>
                      updateMeta((cur) => ({
                        ...cur,
                        checks: {
                          ...cur.checks,
                          [key]: e.target.value as RentalCheckStatus,
                        },
                      }))
                    }
                    className="h-6 px-2 border border-[#E4E7EC] rounded text-[11px] bg-white capitalize"
                  >
                    {CHECK_STATUS_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>

          {/* Decision with recorded reason */}
          <div className="p-2.5 rounded-lg bg-white border border-[#E4E7EC] space-y-2">
            <span className="block font-semibold text-[#0F172A]">Decision &amp; recorded reason</span>
            <textarea
              rows={2}
              value={decisionReasonDraft}
              onChange={(e) => setDecisionReasonDraft(e.target.value)}
              placeholder="Write objective reason based on the same qualifying criteria…"
              className="w-full px-2.5 py-1.5 text-[11px] border border-[#E4E7EC] rounded-lg focus:outline-none focus:border-[#0F5C4D]"
            />
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => handleDecision('approved')}
                className="px-2.5 py-1 rounded-md bg-[#0F5C4D] hover:bg-[#0B4A3E] text-white font-semibold cursor-pointer"
              >
                Approve
              </button>
              <button
                type="button"
                onClick={() => handleDecision('more_info')}
                className="px-2.5 py-1 rounded-md border border-[#F59E0B]/50 bg-[#FEF3C7] text-[#92400E] font-medium cursor-pointer"
              >
                Ask for more
              </button>
              <button
                type="button"
                onClick={() => handleDecision('declined')}
                className="px-2.5 py-1 rounded-md border border-[#FECACA] bg-[#FEF2F2] text-[#991B1B] font-medium cursor-pointer"
              >
                Decline
              </button>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'deposit' && (
        <div className="space-y-3 text-[11px]">
          {/* Move-in checklist */}
          <div className="p-2.5 rounded-lg bg-white border border-[#E4E7EC] space-y-2">
            <span className="font-semibold text-[#0F172A] inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#0F5C4D]" />
              Move-in checklist
            </span>
            <div className="grid grid-cols-1 gap-1.5 text-[#334155]">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={meta.moveIn.leaseSigned}
                  onChange={(e) =>
                    updateMeta((cur) => ({
                      ...cur,
                      moveIn: {
                        ...cur.moveIn,
                        leaseSigned: e.target.checked,
                        leaseSignedAt: e.target.checked ? new Date().toISOString() : undefined,
                      },
                    }))
                  }
                  className="accent-[#0F5C4D]"
                />
                E-signed lease completed
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={meta.moveIn.depositPaid}
                  onChange={(e) =>
                    updateMeta((cur) => ({
                      ...cur,
                      moveIn: { ...cur.moveIn, depositPaid: e.target.checked },
                      trustDeposit: {
                        ...cur.trustDeposit,
                        receivedDate: e.target.checked
                          ? cur.trustDeposit.receivedDate || today
                          : undefined,
                      },
                    }))
                  }
                  className="accent-[#0F5C4D]"
                />
                Security deposit paid into agent trust account
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={meta.moveIn.firstRentPaid}
                  onChange={(e) =>
                    updateMeta((cur) => ({
                      ...cur,
                      moveIn: { ...cur.moveIn, firstRentPaid: e.target.checked },
                    }))
                  }
                  className="accent-[#0F5C4D]"
                />
                First month&apos;s rent received
              </label>
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <span>Inspection photos logged</span>
                <input
                  type="number"
                  min="0"
                  max="200"
                  value={meta.moveIn.inspectionPhotosCount}
                  onChange={(e) =>
                    updateMeta((cur) => ({
                      ...cur,
                      moveIn: {
                        ...cur.moveIn,
                        inspectionPhotosCount: Math.max(0, Number(e.target.value) || 0),
                      },
                    }))
                  }
                  className="w-16 h-6 px-2 border border-[#E4E7EC] rounded text-right font-mono-num"
                />
              </div>
            </div>
          </div>

          {/* SA Trust Deposit & Interest + 7/14/21-day Refund Countdown */}
          <div className="p-2.5 rounded-lg bg-white border border-[#E4E7EC] space-y-2.5">
            <span className="font-semibold text-[#0F172A] inline-flex items-center gap-1.5">
              <Landmark className="w-3.5 h-3.5 text-[#0F5C4D]" />
              Per-tenant trust deposit &amp; interest
            </span>
            <p className="text-[10px] text-[#64748B]">
              Held separately in the agency&apos;s trust account (never pooled in the platform account). Interest accrues for the tenant.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-0.5">
                <span className="text-[#64748B]">Trust account label</span>
                <input
                  type="text"
                  value={meta.trustDeposit.trustAccountLabel}
                  onChange={(e) =>
                    updateMeta((cur) => ({
                      ...cur,
                      trustDeposit: { ...cur.trustDeposit, trustAccountLabel: e.target.value },
                    }))
                  }
                  className="w-full h-7 px-2 border border-[#E4E7EC] rounded text-[11px]"
                />
              </label>
              <label className="block space-y-0.5">
                <span className="text-[#64748B]">Interest rate (% p.a.)</span>
                <input
                  type="number"
                  step="0.25"
                  min="0"
                  max="25"
                  value={meta.trustDeposit.annualInterestRatePercent}
                  onChange={(e) =>
                    updateMeta((cur) => ({
                      ...cur,
                      trustDeposit: {
                        ...cur.trustDeposit,
                        annualInterestRatePercent: Math.max(0, Number(e.target.value) || 0),
                      },
                    }))
                  }
                  className="w-full h-7 px-2 border border-[#E4E7EC] rounded text-[11px] font-mono-num"
                />
              </label>
            </div>
            <div className="flex items-center justify-between gap-2 py-1.5 border-t border-b border-[#E4E7EC]">
              <span className="text-[#475569]">Principal + accrued interest</span>
              <span className="font-mono-num font-semibold text-[#0F5C4D]">
                {formatMoney(meta.trustDeposit.principalAmount + accruedInterest, country)}
                <span className="text-[10px] font-normal text-[#64748B]">
                  {' '}(+{formatMoney(accruedInterest, country)} int.)
                </span>
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="block space-y-0.5">
                <span className="text-[#64748B]">Move-out date</span>
                <input
                  type="date"
                  value={meta.trustDeposit.moveOutDate || ''}
                  onChange={(e) => {
                    const moveOutDate = e.target.value;
                    const days = REFUND_CASE_DAYS[meta.trustDeposit.refundCase].days;
                    updateMeta((cur) => ({
                      ...cur,
                      trustDeposit: {
                        ...cur.trustDeposit,
                        moveOutDate: moveOutDate || undefined,
                        refundDueDate:
                          moveOutDate && days > 0 ? addDaysIso(moveOutDate, days) : undefined,
                      },
                    }));
                  }}
                  className="w-full h-7 px-2 border border-[#E4E7EC] rounded text-[11px]"
                />
              </label>
              <label className="block space-y-0.5">
                <span className="text-[#64748B]">Refund rule</span>
                <select
                  value={meta.trustDeposit.refundCase}
                  onChange={(e) => {
                    const refundCase = e.target.value as RentalRefundCase;
                    const days = REFUND_CASE_DAYS[refundCase].days;
                    const baseDate = meta.trustDeposit.moveOutDate || today;
                    updateMeta((cur) => ({
                      ...cur,
                      trustDeposit: {
                        ...cur.trustDeposit,
                        refundCase,
                        refundDueDate: days > 0 ? addDaysIso(baseDate, days) : undefined,
                        refundStatus:
                          cur.trustDeposit.refundStatus === 'refunded'
                            ? 'refunded'
                            : days > 0
                            ? 'due'
                            : 'held',
                      },
                    }));
                  }}
                  className="w-full h-7 px-2 border border-[#E4E7EC] rounded text-[11px] bg-white"
                >
                  {(Object.keys(REFUND_CASE_DAYS) as RentalRefundCase[]).map((k) => (
                    <option key={k} value={k}>
                      {REFUND_CASE_DAYS[k].label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {meta.trustDeposit.refundDueDate && meta.trustDeposit.refundStatus !== 'refunded' && (
              <div className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg bg-[#FEF3C7]/70 border border-[#F59E0B]/30">
                <span className="inline-flex items-center gap-1.5 text-[#92400E] font-medium">
                  <Clock className="w-3.5 h-3.5" />
                  Due {meta.trustDeposit.refundDueDate}
                  {refundDaysLeft !== null &&
                    (refundDaysLeft >= 0
                      ? ` (${refundDaysLeft}d left)`
                      : ` (${Math.abs(refundDaysLeft)}d overdue)`)}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    updateMeta((cur) => ({
                      ...cur,
                      trustDeposit: {
                        ...cur.trustDeposit,
                        refundStatus: 'refunded',
                        refundedAt: new Date().toISOString(),
                      },
                    }));
                    onNotify('Trust deposit marked refunded.');
                  }}
                  className="px-2 py-1 rounded bg-[#0F5C4D] text-white font-semibold cursor-pointer"
                >
                  Mark refunded
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'popia' && (
        <div className="p-2.5 rounded-lg bg-white border border-[#E4E7EC] space-y-2.5 text-[11px]">
          <div className="flex items-center gap-1.5 font-semibold text-[#0F172A]">
            <ShieldAlert className="w-3.5 h-3.5 text-[#0F5C4D]" />
            POPIA consent &amp; document retention
          </div>
          <div className="grid grid-cols-2 gap-2 border-t border-b border-[#E4E7EC] py-2">
            <div>
              <span className="text-[#64748B]">Credit-check consent</span>
              <p className="font-medium text-[#0F172A]">
                {meta.popia.creditCheckConsent ? 'Recorded' : 'Not yet recorded'}
              </p>
            </div>
            <div>
              <span className="text-[#64748B]">Delete-after date</span>
              <p className="font-mono-num font-medium text-[#0F172A]">
                {meta.popia.deleteAfterDate || '—'}
              </p>
            </div>
            <div>
              <span className="text-[#64748B]">Linked uploads</span>
              <p className="font-medium text-[#0F172A]">{attachedRefs.length} document(s)</p>
            </div>
            <div>
              <span className="text-[#64748B]">Access scope</span>
              <p className="font-medium text-[#0F172A]">Restricted staff only</p>
            </div>
          </div>

          {meta.popia.documentsPurgedAt ? (
            <p className="text-[#0F5C4D] font-medium">
              Sensitive uploads purged on {meta.popia.documentsPurgedAt.slice(0, 10)}.
            </p>
          ) : attachedRefs.length > 0 ? (
            confirmPurge ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handlePurgeDocs}
                  className="px-2.5 py-1 rounded bg-[#B91C1C] text-white font-semibold cursor-pointer inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3 h-3" />
                  Confirm purge
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmPurge(false)}
                  className="px-2 py-1 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmPurge(true)}
                className="px-2.5 py-1 rounded border border-[#FECACA] bg-[#FEF2F2] text-[#991B1B] font-medium cursor-pointer inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3 h-3" />
                Purge uploaded documents
              </button>
            )
          ) : (
            <p className="text-[#64748B]">No uploaded documents currently retained on this application.</p>
          )}
        </div>
      )}
    </div>
  );
};
