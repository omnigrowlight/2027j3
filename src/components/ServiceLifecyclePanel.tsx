import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronRight,
  Plus,
  RotateCcw,
} from 'lucide-react';
import {
  CANONICAL_LIFECYCLE_STATUSES,
  LIFECYCLE_BACKBONE_ORDER,
  canonicalToLegacyStage,
  getBookingCanonicalStatus,
  getLifecyclePlaybook,
  getLifecycleToneClasses,
} from '../data/lifecycleBackbone';
import { formatMoney } from '../data/countryConfig';
import { uid } from '../store/storage';
import type {
  BookingExceptionRecord,
  CanonicalLifecycleStatus,
  CountryCode,
  LifecycleBackboneStepKey,
  OmniGrowData,
  SalonBooking,
} from '../types/omnigrow';

interface ServiceLifecyclePanelProps {
  booking: SalonBooking;
  categoryKey: string;
  templateName?: string;
  country: CountryCode;
  onUpdateData: (updater: (prev: OmniGrowData) => OmniGrowData) => void;
  onNotify: (msg: string) => void;
}

export const ServiceLifecyclePanel: React.FC<ServiceLifecyclePanelProps> = ({
  booking,
  categoryKey,
  templateName,
  country,
  onUpdateData,
  onNotify,
}) => {
  const playbook = getLifecyclePlaybook(categoryKey, templateName);
  const currentStatus = getBookingCanonicalStatus(booking);
  const currentMeta =
    CANONICAL_LIFECYCLE_STATUSES.find((s) => s.id === currentStatus) ??
    CANONICAL_LIFECYCLE_STATUSES[0];

  const [selectedExCode, setSelectedExCode] = useState(playbook.exceptions[0]?.code ?? '');
  const [exNote, setExNote] = useState('');
  const [exFee, setExFee] = useState('');
  const [showAddException, setShowAddException] = useState(false);

  const selectedTemplate =
    playbook.exceptions.find((e) => e.code === selectedExCode) ?? playbook.exceptions[0];

  const setCanonicalStatus = (status: CanonicalLifecycleStatus) => {
    const legacyStage = canonicalToLegacyStage(status);
    onUpdateData((prev) => ({
      ...prev,
      bookings: prev.bookings.map((b) =>
        b.id === booking.id
          ? {
              ...b,
              lifecycleStatus: status,
              stage: legacyStage,
              ...(status === 'confirmed' || status === 'in_progress'
                ? { holdStatus: 'held', approvedAt: b.approvedAt ?? new Date().toISOString().slice(0, 10) }
                : {}),
            }
          : b
      ),
    }));
    const meta = CANONICAL_LIFECYCLE_STATUSES.find((s) => s.id === status);
    onNotify(
      `Status updated to ${playbook.statusLabels[status]} (${meta?.canonicalLabel || status}).`
    );
  };

  const toggleStep = (stepKey: LifecycleBackboneStepKey) => {
    onUpdateData((prev) => ({
      ...prev,
      bookings: prev.bookings.map((b) => {
        if (b.id !== booking.id) return b;
        const cur = b.lifecycleChecklist ?? {};
        return {
          ...b,
          lifecycleChecklist: {
            ...cur,
            [stepKey]: !cur[stepKey],
          },
        };
      }),
    }));
  };

  const logException = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTemplate) return;
    const feeVal = selectedTemplate.supportsFee && Number(exFee) > 0 ? Number(exFee) : undefined;
    const nextRecord: BookingExceptionRecord = {
      id: uid('exc'),
      code: selectedTemplate.code,
      label: selectedTemplate.label,
      severity: selectedTemplate.severity,
      note: exNote.trim() || undefined,
      resolution: selectedTemplate.playbook,
      feeApplied: feeVal,
      status: 'open',
      createdAt: new Date().toISOString(),
    };
    const nextStatus = selectedTemplate.suggestedStatus;
    onUpdateData((prev) => ({
      ...prev,
      bookings: prev.bookings.map((b) => {
        if (b.id !== booking.id) return b;
        return {
          ...b,
          exceptions: [nextRecord, ...(b.exceptions ?? [])],
          ...(nextStatus
            ? {
                lifecycleStatus: nextStatus,
                stage: canonicalToLegacyStage(nextStatus),
              }
            : {}),
        };
      }),
    }));
    setExNote('');
    setExFee('');
    setShowAddException(false);
    onNotify(
      nextStatus
        ? `Logged "${selectedTemplate.label}" and updated status to ${playbook.statusLabels[nextStatus]}.`
        : `Logged exception: ${selectedTemplate.label}.`
    );
  };

  const toggleExceptionResolved = (excId: string) => {
    onUpdateData((prev) => ({
      ...prev,
      bookings: prev.bookings.map((b) => {
        if (b.id !== booking.id) return b;
        return {
          ...b,
          exceptions: (b.exceptions ?? []).map((ex) =>
            ex.id === excId
              ? ex.status === 'open'
                ? { ...ex, status: 'resolved', resolvedAt: new Date().toISOString() }
                : { ...ex, status: 'open', resolvedAt: undefined }
              : ex
          ),
        };
      }),
    }));
  };

  const openExceptions = (booking.exceptions ?? []).filter((e) => e.status === 'open');
  const completedCount = LIFECYCLE_BACKBONE_ORDER.filter(
    (s) => booking.lifecycleChecklist?.[s.key]
  ).length;

  return (
    <div className="p-3.5 rounded-xl bg-[#F7F8FA] border border-[#E4E7EC] space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-[#0F172A]">
            {playbook.displayName} workflow
          </p>
          <p className="text-[10px] text-[#64748B]">
            Shared backbone · Enquire → Book → Pay → Prepare → Deliver → Close
          </p>
        </div>
        <span
          className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${getLifecycleToneClasses(
            currentMeta.tone
          )}`}
        >
          {playbook.statusLabels[currentStatus]}
        </span>
      </div>

      {/* Shared canonical statuses with sector-renamed labels */}
      <div className="space-y-1.5">
        <p className="text-[10px] font-medium text-[#64748B] uppercase tracking-wider">
          Status (reports as: {currentMeta.canonicalLabel})
        </p>
        <div className="flex flex-wrap gap-1.5">
          {CANONICAL_LIFECYCLE_STATUSES.map((st) => {
            const active = st.id === currentStatus;
            return (
              <button
                key={st.id}
                type="button"
                title={`Canonical report status: ${st.canonicalLabel}`}
                onClick={() => setCanonicalStatus(st.id)}
                className={`px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer transition-colors ${
                  active
                    ? `${getLifecycleToneClasses(st.tone)} font-semibold`
                    : 'bg-white border-[#E4E7EC] text-[#475569] hover:border-[#0F5C4D]'
                }`}
              >
                {playbook.statusLabels[st.id]}
              </button>
            );
          })}
        </div>
      </div>

      {/* 6-step sector backbone checklist */}
      <div className="space-y-1.5 border-t border-[#E4E7EC] pt-2.5">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-semibold text-[#0F172A]">Backbone steps</span>
          <span className="font-mono-num text-[#64748B]">
            {completedCount}/{LIFECYCLE_BACKBONE_ORDER.length} done
          </span>
        </div>
        <div className="space-y-1">
          {LIFECYCLE_BACKBONE_ORDER.map((step, idx) => {
            const done = Boolean(booking.lifecycleChecklist?.[step.key]);
            return (
              <button
                key={step.key}
                type="button"
                onClick={() => toggleStep(step.key)}
                className={`w-full text-left flex items-start gap-2 px-2.5 py-1.5 rounded-lg border transition-colors cursor-pointer ${
                  done
                    ? 'bg-[#EAF3F1]/70 border-[#C6DDD7]'
                    : 'bg-white border-[#E4E7EC] hover:border-[#0F5C4D]/40'
                }`}
              >
                <span
                  className={`mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                    done
                      ? 'bg-[#0F5C4D] border-[#0F5C4D] text-white'
                      : 'border-[#CBD5E1] bg-white'
                  }`}
                >
                  {done && <Check className="w-2.5 h-2.5" />}
                </span>
                <span className="min-w-0 flex-1 text-[11px]">
                  <span className={`font-semibold ${done ? 'text-[#0F5C4D]' : 'text-[#0F172A]'}`}>
                    {idx + 1}. {step.label}
                  </span>
                  <span className="text-[#475569]"> — {playbook.steps[step.key]}</span>
                </span>
                <ChevronRight className="w-3 h-3 text-[#94A3B8] mt-1 shrink-0" />
              </button>
            );
          })}
        </div>
      </div>

      {/* Sector exceptions & recovery log */}
      <div className="space-y-2 border-t border-[#E4E7EC] pt-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#0F172A]">
            <AlertTriangle className="w-3.5 h-3.5 text-[#B45309]" />
            Exceptions &amp; recovery
            {openExceptions.length > 0 && (
              <span className="text-[#B91C1C]">({openExceptions.length} open)</span>
            )}
          </span>
          <button
            type="button"
            onClick={() => setShowAddException((s) => !s)}
            className="text-[11px] font-semibold text-[#0F5C4D] hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            {showAddException ? 'Close' : 'Log exception'}
          </button>
        </div>

        {showAddException && (
          <form
            onSubmit={logException}
            className="p-2.5 rounded-lg bg-white border border-[#E4E7EC] space-y-2 text-[11px]"
          >
            <label className="block space-y-1">
              <span className="font-medium text-[#334155]">Exception type</span>
              <select
                value={selectedExCode}
                onChange={(e) => setSelectedExCode(e.target.value)}
                className="w-full h-8 px-2 border border-[#CBD5E1] rounded-md bg-white text-xs"
              >
                {playbook.exceptions.map((ex) => (
                  <option key={ex.code} value={ex.code}>
                    {ex.label}
                  </option>
                ))}
              </select>
            </label>
            {selectedTemplate && (
              <p className="text-[10px] text-[#475569] bg-[#F7F8FA] rounded px-2 py-1.5">
                Playbook: {selectedTemplate.playbook}
              </p>
            )}
            <label className="block space-y-1">
              <span className="font-medium text-[#334155]">Details / action taken</span>
              <input
                type="text"
                value={exNote}
                onChange={(e) => setExNote(e.target.value)}
                placeholder="e.g. Relocated to Partner Lodge, waived difference…"
                className="w-full h-8 px-2.5 border border-[#CBD5E1] rounded-md text-xs"
              />
            </label>
            {selectedTemplate?.supportsFee && (
              <label className="block space-y-1">
                <span className="font-medium text-[#334155]">Fee / adjustment (optional)</span>
                <input
                  type="number"
                  min="0"
                  value={exFee}
                  onChange={(e) => setExFee(e.target.value)}
                  placeholder="0"
                  className="w-full h-8 px-2.5 border border-[#CBD5E1] rounded-md text-xs font-mono-num"
                />
              </label>
            )}
            <button
              type="submit"
              className="px-3 py-1.5 rounded-md bg-[#0F5C4D] hover:bg-[#0B4A3E] text-white text-[11px] font-semibold cursor-pointer"
            >
              Record exception
            </button>
          </form>
        )}

        {(booking.exceptions ?? []).length > 0 ? (
          <div className="space-y-1.5">
            {(booking.exceptions ?? []).map((ex) => (
              <div
                key={ex.id}
                className={`p-2.5 rounded-lg border text-[11px] space-y-1 ${
                  ex.status === 'resolved'
                    ? 'bg-white border-[#E4E7EC] opacity-75'
                    : ex.severity === 'critical'
                    ? 'bg-[#FEF2F2] border-[#FECACA]'
                    : 'bg-[#FEF3C7]/60 border-[#FDE68A]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#0F172A]">{ex.label}</span>
                  <button
                    type="button"
                    onClick={() => toggleExceptionResolved(ex.id)}
                    className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#0F5C4D] hover:underline cursor-pointer"
                  >
                    {ex.status === 'open' ? (
                      <>
                        <CheckCircle2 className="w-3 h-3" />
                        Mark resolved
                      </>
                    ) : (
                      <>
                        <RotateCcw className="w-3 h-3" />
                        Reopen
                      </>
                    )}
                  </button>
                </div>
                {ex.note && <p className="text-[#334155]">{ex.note}</p>}
                {ex.feeApplied !== undefined && ex.feeApplied > 0 && (
                  <p className="font-mono-num text-[#475569]">
                    Fee / adjustment: {formatMoney(ex.feeApplied, country)}
                  </p>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-[11px] text-[#64748B]">
            No exceptions logged. Quick playbooks: {playbook.exceptions.map((e) => e.label).join(' · ')}.
          </p>
        )}
      </div>
    </div>
  );
};
