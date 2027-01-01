import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Link2,
  Lock,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Users,
  Wallet,
  AlertTriangle,
} from 'lucide-react';
import { COUNTRY_PROFILES, formatMoney } from '../data/countryConfig';
import { todayIso, uid } from '../store/storage';
import { getStylistSlug } from './StylistSubdomainView';
import {
  buildClientRollups,
  buildOneGatePayoutRef,
  formatRuleValue,
  getSalonCommissions,
  reconcileBookingsToEntries,
  toCents,
} from '../utils/salonCommissions';
import type { OmniGrowData } from '../types/omnigrow';
import type {
  CommissionRuleType,
  SalonCommissionEntry,
  SalonCommissionRule,
  SalonPayRun,
} from '../types/salonCommissions';

interface SalonCommissionsPanelProps {
  data: OmniGrowData;
  onUpdateData: (updater: (prev: OmniGrowData) => OmniGrowData) => void;
  onNotify: (msg: string) => void;
}

type PanelTab = 'runs' | 'rules' | 'referrals' | 'clients';

export const SalonCommissionsPanel: React.FC<SalonCommissionsPanelProps> = ({
  data,
  onUpdateData,
  onNotify,
}) => {
  const { settings } = data;
  const profile = COUNTRY_PROFILES[settings.country];
  const comm = getSalonCommissions(data);

  const [tab, setTab] = useState<PanelTab>('runs');

  // Rule form state
  const [ruleStaffId, setRuleStaffId] = useState<string>(data.staff[0]?.id ?? '');
  const [ruleServiceId, setRuleServiceId] = useState<string>('');
  const [ruleType, setRuleType] = useState<CommissionRuleType>('percent');
  const [ruleValueInput, setRuleValueInput] = useState<string>('40');
  const [ruleStartDate, setRuleStartDate] = useState<string>(todayIso());

  // Manual tip / deduction form state
  const [manualStaffId, setManualStaffId] = useState<string>(data.staff[0]?.id ?? '');
  const [manualAmount, setManualAmount] = useState<string>('');
  const [manualReason, setManualReason] = useState<string>('');

  // Mark-paid ref inputs keyed by `${runId}:${staffId}`
  const [payRefInputs, setPayRefInputs] = useState<Record<string, string>>({});

  // Manual referral attribution state
  const [attrBookingId, setAttrBookingId] = useState<string>('');
  const [attrStaffId, setAttrStaffId] = useState<string>(data.staff[0]?.id ?? '');

  // Client roll-up search & expanded key
  const [clientQuery, setClientQuery] = useState('');
  const [expandedClientKey, setExpandedClientKey] = useState<string | null>(null);

  // Keep form selections valid when switching tenants or adding/removing stylists/services
  useEffect(() => {
    const firstStaffId = data.staff[0]?.id ?? '';
    if (!data.staff.some((s) => s.id === ruleStaffId)) setRuleStaffId(firstStaffId);
    if (!data.staff.some((s) => s.id === manualStaffId)) setManualStaffId(firstStaffId);
    if (!data.staff.some((s) => s.id === attrStaffId)) setAttrStaffId(firstStaffId);
  }, [data.staff, ruleStaffId, manualStaffId, attrStaffId]);

  useEffect(() => {
    if (ruleServiceId && !data.services.some((s) => s.id === ruleServiceId)) {
      setRuleServiceId('');
    }
  }, [data.services, ruleServiceId]);

  const fmtCents = (cents: number) => formatMoney(cents / 100, settings.country);

  const staffMap = useMemo(() => new Map(data.staff.map((s) => [s.id, s])), [data.staff]);
  const serviceMap = useMemo(() => new Map(data.services.map((s) => [s.id, s])), [data.services]);

  const pendingEntries = useMemo(
    () => comm.entries.filter((e) => !e.runId),
    [comm.entries]
  );

  const pendingByStaff = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of pendingEntries) {
      map.set(e.staffId, (map.get(e.staffId) ?? 0) + e.amountCents);
    }
    return map;
  }, [pendingEntries]);

  const pendingTotalCents = useMemo(
    () => pendingEntries.reduce((s, e) => s + e.amountCents, 0),
    [pendingEntries]
  );

  const hasDraftRun = useMemo(
    () => comm.runs.some((r) => r.status === 'draft'),
    [comm.runs]
  );

  const totalsByStaff = useMemo(() => {
    const map = new Map<string, { earnedCents: number; paidCents: number; dueCents: number }>();
    for (const e of comm.entries) {
      const curr = map.get(e.staffId) ?? { earnedCents: 0, paidCents: 0, dueCents: 0 };
      curr.earnedCents += e.amountCents;
      if (e.paidRef) curr.paidCents += e.amountCents;
      else curr.dueCents += e.amountCents;
      map.set(e.staffId, curr);
    }
    return map;
  }, [comm.entries]);

  const sortedRuns = useMemo(
    () => [...comm.runs].sort((a, b) => b.runNumber - a.runNumber),
    [comm.runs]
  );

  const clientRollups = useMemo(() => buildClientRollups(data), [data]);
  const filteredClients = useMemo(() => {
    const q = clientQuery.trim().toLowerCase();
    if (!q) return clientRollups;
    return clientRollups.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q)
    );
  }, [clientRollups, clientQuery]);

  const referralBaseUrl = (staffId: string): string => {
    const st = staffMap.get(staffId);
    const slug = st ? getStylistSlug(st) : staffId;
    if (typeof window === 'undefined') {
      return `https://app.omnigrow365.com/#/stylist/${slug}?ref=${encodeURIComponent(staffId)}`;
    }
    return `${window.location.origin}${window.location.pathname}#/stylist/${slug}?ref=${encodeURIComponent(staffId)}`;
  };

  // --- Actions ---
  const handleReconcile = () => {
    const { newEntries, skippedSelf, skippedNoRule } = reconcileBookingsToEntries(data, 'Owner');
    if (newEntries.length === 0) {
      const extras = [
        skippedSelf > 0 ? `${skippedSelf} self-referral blocked` : '',
        skippedNoRule > 0 ? `${skippedNoRule} missing rule` : '',
      ].filter(Boolean);
      onNotify(
        extras.length > 0
          ? `Ledger already up to date (${extras.join(', ')}).`
          : 'Ledger already up to date — no new booking deltas.'
      );
      return;
    }
    onUpdateData((prev) => {
      const current = getSalonCommissions(prev);
      return {
        ...prev,
        salonCommissions: {
          ...current,
          entries: [...newEntries, ...current.entries],
        },
      };
    });
    const extras = [
      skippedSelf > 0 ? `${skippedSelf} self-referral blocked` : '',
      skippedNoRule > 0 ? `${skippedNoRule} missing rule` : '',
    ].filter(Boolean);
    onNotify(
      `Added ${newEntries.length} ledger ${newEntries.length === 1 ? 'entry' : 'entries'}${
        extras.length ? ` (${extras.join(', ')})` : ''
      }.`
    );
  };

  const handleCreateDraftRun = () => {
    if (hasDraftRun) {
      onNotify('A draft pay run is already open. Approve or cancel it first.');
      return;
    }
    const positiveStaff = Array.from(pendingByStaff.entries())
      .filter(([, total]) => total > 0)
      .map(([staffId]) => staffId);

    if (positiveStaff.length === 0) {
      onNotify('No stylist has a positive pending balance yet. Negative balances carry forward.');
      return;
    }

    const runId = uid('scrun');
    const nextRunNumber =
      comm.runs.reduce((max, r) => Math.max(max, r.runNumber), 0) + 1;
    const positiveSet = new Set(positiveStaff);

    const run: SalonPayRun = {
      id: runId,
      runNumber: nextRunNumber,
      status: 'draft',
      createdBy: 'Owner',
      createdAt: new Date().toISOString(),
    };

    onUpdateData((prev) => {
      const current = getSalonCommissions(prev);
      return {
        ...prev,
        salonCommissions: {
          ...current,
          runs: [run, ...current.runs],
          entries: current.entries.map((e) =>
            !e.runId && positiveSet.has(e.staffId) ? { ...e, runId } : e
          ),
        },
      };
    });
    onNotify(`Draft pay run #${nextRunNumber} created for ${positiveStaff.length} stylist(s).`);
  };

  const handleApproveRun = (run: SalonPayRun) => {
    const runEntries = comm.entries.filter((e) => e.runId === run.id);
    const runStaffIds = new Set(runEntries.map((e) => e.staffId));
    const lateNegatives = comm.entries.filter(
      (e) => !e.runId && e.amountCents < 0 && runStaffIds.has(e.staffId)
    );
    if (lateNegatives.length > 0) {
      onNotify(
        `Blocked: ${lateNegatives.length} pending refund or deduction arrived after this draft was created. Cancel the draft and re-run so it settles cleanly.`
      );
      return;
    }
    onUpdateData((prev) => {
      const current = getSalonCommissions(prev);
      return {
        ...prev,
        salonCommissions: {
          ...current,
          runs: current.runs.map((r) =>
            r.id === run.id
              ? {
                  ...r,
                  status: 'approved',
                  approvedBy: 'Owner',
                  approvedAt: new Date().toISOString(),
                }
              : r
          ),
        },
      };
    });
    onNotify(`Pay run #${run.runNumber} approved and locked.`);
  };

  const handleCancelDraftRun = (run: SalonPayRun) => {
    if (run.status !== 'draft') {
      onNotify('Approved pay runs are locked and cannot be cancelled.');
      return;
    }
    onUpdateData((prev) => {
      const current = getSalonCommissions(prev);
      return {
        ...prev,
        salonCommissions: {
          ...current,
          runs: current.runs.filter((r) => r.id !== run.id),
          entries: current.entries.map((e) =>
            e.runId === run.id ? { ...e, runId: undefined } : e
          ),
        },
      };
    });
    onNotify(`Draft pay run #${run.runNumber} cancelled — entries returned to pending.`);
  };

  const handleMarkPaid = (run: SalonPayRun, staffId: string) => {
    const alreadyPaid = comm.entries.some(
      (e) => e.runId === run.id && e.staffId === staffId && e.paidRef
    );
    if (alreadyPaid) {
      onNotify('Already marked as paid — double-payment blocked.');
      return;
    }
    const key = `${run.id}:${staffId}`;
    const defaultRef = buildOneGatePayoutRef(run.runNumber, staffId, 0);
    const ref = (payRefInputs[key] || defaultRef).trim();
    if (!ref) {
      onNotify('Enter a bank or OneGate payout reference first.');
      return;
    }
    const now = new Date().toISOString();
    onUpdateData((prev) => {
      const current = getSalonCommissions(prev);
      return {
        ...prev,
        salonCommissions: {
          ...current,
          entries: current.entries.map((e) =>
            e.runId === run.id && e.staffId === staffId && !e.paidRef
              ? { ...e, paidRef: ref, paidAt: now }
              : e
          ),
        },
      };
    });
    onNotify(`Marked ${staffMap.get(staffId)?.name ?? 'stylist'} paid (ref ${ref}).`);
  };

  const handleAddRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ruleStaffId) {
      onNotify('Select a stylist first.');
      return;
    }
    const parsed = Number.parseFloat(ruleValueInput);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      onNotify('Enter a positive rule value.');
      return;
    }
    if (ruleType === 'percent' && parsed > 100) {
      onNotify('Percentage rule cannot exceed 100%.');
      return;
    }
    const rule: SalonCommissionRule = {
      id: uid('scrule'),
      staffId: ruleStaffId,
      serviceId: ruleServiceId || undefined,
      type: ruleType,
      value: Math.round(parsed * 100),
      startDate: ruleStartDate || todayIso(),
      createdAt: new Date().toISOString(),
    };
    onUpdateData((prev) => {
      const current = getSalonCommissions(prev);
      return {
        ...prev,
        salonCommissions: {
          ...current,
          rules: [rule, ...current.rules],
        },
      };
    });
    onNotify(`Added ${formatRuleValue(rule.type, rule.value, profile.currencySymbol)} rule.`);
  };

  const handleDeleteRule = (ruleId: string) => {
    onUpdateData((prev) => {
      const current = getSalonCommissions(prev);
      return {
        ...prev,
        salonCommissions: {
          ...current,
          rules: current.rules.filter((r) => r.id !== ruleId),
        },
      };
    });
    onNotify('Rule removed. Existing historical entries keep their original rate.');
  };

  const handleAddManual = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number.parseFloat(manualAmount);
    if (!manualStaffId || !Number.isFinite(parsed) || parsed === 0) {
      onNotify('Enter a non-zero amount (positive for tip, negative for deduction).');
      return;
    }
    const reason = manualReason.trim();
    if (!reason) {
      onNotify('A short reason is required for tips or deductions.');
      return;
    }
    const entry: SalonCommissionEntry = {
      id: uid('sce'),
      staffId: manualStaffId,
      type: 'manual',
      ruleValue: 0,
      amountCents: toCents(parsed),
      note: reason,
      createdBy: 'Owner',
      createdAt: new Date().toISOString(),
    };
    onUpdateData((prev) => {
      const current = getSalonCommissions(prev);
      return {
        ...prev,
        salonCommissions: {
          ...current,
          entries: [entry, ...current.entries],
        },
      };
    });
    setManualAmount('');
    setManualReason('');
    onNotify(`${parsed > 0 ? 'Tip / bonus' : 'Deduction'} added to pending balance.`);
  };

  const handleAssignReferral = () => {
    if (!attrBookingId || !attrStaffId) {
      onNotify('Select both a booking and a referring stylist.');
      return;
    }
    onUpdateData((prev) => {
      const current = getSalonCommissions(prev);
      return {
        ...prev,
        salonCommissions: {
          ...current,
          referralByBooking: {
            ...(current.referralByBooking ?? {}),
            [attrBookingId]: attrStaffId,
          },
        },
      };
    });
    setAttrBookingId('');
    onNotify('Referral attributed. Run Reconcile bookings to calculate commission (self-referrals are auto-blocked).');
  };

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onNotify(`${label} copied.`);
    } catch {
      onNotify('Could not copy automatically — select the link manually.');
    }
  };

  const tabs: Array<{ id: PanelTab; label: string; icon: React.ReactNode }> = [
    { id: 'runs', label: 'Pay runs', icon: <Wallet className="w-3.5 h-3.5" /> },
    { id: 'rules', label: 'Pay rules & tips', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
    { id: 'referrals', label: 'Referral links', icon: <Link2 className="w-3.5 h-3.5" /> },
    { id: 'clients', label: 'Client roll-up', icon: <Users className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 border-b border-[#E4E7EC] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#0F172A]">
            Team commissions, referrals &amp; client roll-up
          </h2>
          <p className="text-xs text-[#475569] mt-0.5">
            Per-service dated rules, delta-only reconciliation with automatic reversals, locked pay runs with double-payment protection, and deduplicated client spend.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                tab === t.id
                  ? 'bg-[#0F5C4D] text-white'
                  : 'bg-[#F7F8FA] text-[#475569] border border-[#E4E7EC] hover:bg-[#EEF2F6]'
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Body */}
      <div className="p-5 space-y-5">
        {/* TAB 1: PAY RUNS */}
        {tab === 'runs' && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-[#F7F8FA] border border-[#E4E7EC]">
              <div className="space-y-0.5">
                <p className="text-xs text-[#64748B]">Pending unpaid commission ledger</p>
                <p className="text-xl font-semibold font-mono-num text-[#0F172A]">
                  {fmtCents(pendingTotalCents)}{' '}
                  <span className="text-xs font-normal text-[#64748B]">
                    across {pendingEntries.length} pending {pendingEntries.length === 1 ? 'entry' : 'entries'}
                  </span>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleReconcile}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] text-xs font-medium text-[#0F172A] cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Reconcile bookings
                </button>
                <button
                  type="button"
                  onClick={handleCreateDraftRun}
                  disabled={hasDraftRun}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium ${
                    hasDraftRun
                      ? 'bg-[#CBD5E1] text-[#64748B] cursor-not-allowed'
                      : 'bg-[#0F5C4D] hover:bg-[#0D4E41] text-white cursor-pointer'
                  }`}
                >
                  <Plus className="w-3.5 h-3.5" />
                  Create draft pay run
                </button>
              </div>
            </div>

            {/* Pending entries table */}
            <div className="border border-[#E4E7EC] rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 bg-[#F8FAFC] border-b border-[#E4E7EC] flex items-center justify-between">
                <h3 className="text-xs font-semibold text-[#0F172A]">Pending entries (not in a pay run)</h3>
                <span className="text-[11px] text-[#64748B]">Negative balances carry forward automatically</span>
              </div>
              {pendingEntries.length === 0 ? (
                <p className="p-4 text-xs text-[#64748B]">
                  No pending entries right now. Click <strong>Reconcile bookings</strong> to pull newly paid or cancelled bookings into the ledger.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="text-[#64748B] border-b border-[#E4E7EC]">
                      <tr>
                        <th className="py-2 px-4 font-medium">Stylist</th>
                        <th className="py-2 px-4 font-medium">Booking / Service</th>
                        <th className="py-2 px-4 font-medium">Note</th>
                        <th className="py-2 px-4 font-medium text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F5F9]">
                      {pendingEntries.slice(0, 25).map((e) => (
                        <tr key={e.id}>
                          <td className="py-2 px-4 font-medium text-[#0F172A]">
                            {staffMap.get(e.staffId)?.name ?? e.staffId}
                          </td>
                          <td className="py-2 px-4 text-[#475569]">
                            {e.serviceName || (e.type === 'manual' ? 'Manual adjustment' : '—')}
                          </td>
                          <td className="py-2 px-4 text-[#64748B]">{e.note}</td>
                          <td
                            className={`py-2 px-4 text-right font-mono-num font-medium ${
                              e.amountCents < 0 ? 'text-[#B91C1C]' : 'text-[#0F5C4D]'
                            }`}
                          >
                            {fmtCents(e.amountCents)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Pay runs list */}
            <div className="space-y-3">
              <h3 className="text-xs font-semibold text-[#0F172A]">Recent pay runs</h3>
              {sortedRuns.length === 0 ? (
                <p className="text-xs text-[#64748B]">No pay runs created yet.</p>
              ) : (
                sortedRuns.map((run) => {
                  const runEntries = comm.entries.filter((e) => e.runId === run.id);
                  const byStaff = new Map<string, { totalCents: number; paidRef?: string; paidAt?: string }>();
                  for (const e of runEntries) {
                    const curr = byStaff.get(e.staffId) ?? { totalCents: 0 };
                    curr.totalCents += e.amountCents;
                    if (e.paidRef) {
                      curr.paidRef = e.paidRef;
                      curr.paidAt = e.paidAt;
                    }
                    byStaff.set(e.staffId, curr);
                  }
                  const runTotal = runEntries.reduce((s, e) => s + e.amountCents, 0);
                  const lateNeg =
                    run.status === 'draft'
                      ? comm.entries.filter(
                          (e) => !e.runId && e.amountCents < 0 && byStaff.has(e.staffId)
                        ).length
                      : 0;

                  return (
                    <div key={run.id} className="border border-[#E4E7EC] rounded-xl overflow-hidden">
                      <div className="px-4 py-3 bg-[#F8FAFC] border-b border-[#E4E7EC] flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 text-xs">
                          <span className="font-semibold text-[#0F172A]">Pay run #{run.runNumber}</span>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium ${
                              run.status === 'approved'
                                ? 'bg-[#ECFDF5] text-[#0F5C4D]'
                                : 'bg-[#FEF3C7] text-[#92400E]'
                            }`}
                          >
                            {run.status === 'approved' ? (
                              <>
                                <Lock className="w-3 h-3" /> Approved &amp; locked
                              </>
                            ) : (
                              'Draft'
                            )}
                          </span>
                          <span className="text-[#64748B] font-mono-num">
                            {run.createdAt.slice(0, 10)} · {fmtCents(runTotal)}
                          </span>
                        </div>

                        {run.status === 'draft' && (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleApproveRun(run)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0F5C4D] hover:bg-[#0D4E41] text-white text-xs font-medium cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Approve &amp; lock
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCancelDraftRun(run)}
                              className="px-3 py-1.5 rounded-lg border border-[#E4E7EC] bg-white hover:bg-[#FEF2F2] hover:text-[#B91C1C] text-xs font-medium text-[#475569] cursor-pointer"
                            >
                              Cancel draft
                            </button>
                          </div>
                        )}
                      </div>

                      {lateNeg > 0 && (
                        <div className="px-4 py-2 bg-[#FEF2F2] border-b border-[#FECACA] text-[11px] text-[#991B1B] flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          {lateNeg} pending refund/deduction arrived for a stylist in this draft. Cancel and recreate the draft before approving.
                        </div>
                      )}

                      <div className="divide-y divide-[#F1F5F9]">
                        {Array.from(byStaff.entries()).map(([staffId, info]) => {
                          const refKey = `${run.id}:${staffId}`;
                          const suggestedRef = buildOneGatePayoutRef(run.runNumber, staffId, 0);
                          return (
                            <div
                              key={staffId}
                              className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                            >
                              <div>
                                <span className="font-medium text-[#0F172A]">
                                  {staffMap.get(staffId)?.name ?? staffId}
                                </span>
                                <span className="ml-2 font-mono-num text-[#0F5C4D] font-semibold">
                                  {fmtCents(info.totalCents)}
                                </span>
                              </div>

                              {info.paidRef ? (
                                <span className="text-[11px] text-[#0F5C4D] font-mono-num">
                                  Paid · Ref {info.paidRef}
                                </span>
                              ) : run.status === 'approved' ? (
                                <div className="flex items-center gap-2">
                                  <input
                                    type="text"
                                    value={payRefInputs[refKey] ?? suggestedRef}
                                    onChange={(ev) =>
                                      setPayRefInputs((prev) => ({
                                        ...prev,
                                        [refKey]: ev.target.value,
                                      }))
                                    }
                                    placeholder="EFT / OneGate ref"
                                    aria-label="Payout reference"
                                    className="px-2.5 py-1 text-[11px] font-mono-num border border-[#E4E7EC] rounded-lg w-44"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleMarkPaid(run, staffId)}
                                    className="px-2.5 py-1 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-white text-[11px] font-medium cursor-pointer"
                                  >
                                    Mark paid
                                  </button>
                                </div>
                              ) : (
                                <span className="text-[11px] text-[#64748B]">Awaiting approval</span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* TAB 2: PAY RULES & TIPS */}
        {tab === 'rules' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Add rule */}
            <div className="lg:col-span-7 space-y-4">
              <form
                onSubmit={handleAddRule}
                className="p-4 rounded-xl bg-[#F7F8FA] border border-[#E4E7EC] space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-[#0F172A]">
                    Add dated commission rule
                  </h3>
                  <span className="text-[11px] text-[#64748B]">
                    Service rule beats &quot;All services&quot;
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="text-[11px] text-[#475569] space-y-1">
                    <span>Stylist</span>
                    <select
                      value={ruleStaffId}
                      onChange={(e) => setRuleStaffId(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-[#E4E7EC] rounded-lg bg-white"
                    >
                      {data.staff.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-[11px] text-[#475569] space-y-1">
                    <span>Service</span>
                    <select
                      value={ruleServiceId}
                      onChange={(e) => setRuleServiceId(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-[#E4E7EC] rounded-lg bg-white"
                    >
                      <option value="">All services (default)</option>
                      {data.services.map((svc) => (
                        <option key={svc.id} value={svc.id}>
                          {svc.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-[11px] text-[#475569] space-y-1">
                    <span>Rule type</span>
                    <select
                      value={ruleType}
                      onChange={(e) => setRuleType(e.target.value as CommissionRuleType)}
                      className="w-full px-2.5 py-1.5 text-xs border border-[#E4E7EC] rounded-lg bg-white"
                    >
                      <option value="percent">Percent of service (%)</option>
                      <option value="fixed">Fixed per unit ({profile.currencySymbol})</option>
                    </select>
                  </label>
                  <label className="text-[11px] text-[#475569] space-y-1">
                    <span>{ruleType === 'percent' ? 'Percent (e.g. 40)' : `Amount (${profile.currencySymbol})`}</span>
                    <input
                      type="number"
                      step="0.01"
                      value={ruleValueInput}
                      onChange={(e) => setRuleValueInput(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs font-mono-num border border-[#E4E7EC] rounded-lg bg-white"
                    />
                  </label>
                </div>
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <label className="text-[11px] text-[#475569] space-y-1">
                    <span>Effective start date</span>
                    <input
                      type="date"
                      value={ruleStartDate}
                      onChange={(e) => setRuleStartDate(e.target.value)}
                      className="block px-2.5 py-1.5 text-xs font-mono-num border border-[#E4E7EC] rounded-lg bg-white"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={data.staff.length === 0}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0F5C4D] hover:bg-[#0D4E41] disabled:bg-[#CBD5E1] disabled:cursor-not-allowed text-white text-xs font-medium cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Save rule
                  </button>
                </div>
              </form>

              <div className="border border-[#E4E7EC] rounded-xl overflow-hidden">
                <div className="px-4 py-2.5 bg-[#F8FAFC] border-b border-[#E4E7EC]">
                  <h3 className="text-xs font-semibold text-[#0F172A]">
                    Active rules ({comm.rules.length})
                  </h3>
                </div>
                {comm.rules.length === 0 ? (
                  <p className="p-4 text-xs text-[#64748B]">
                    No custom dated rules yet — commission stylists fall back to their flat rate in the Chairs table.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="text-[#64748B] border-b border-[#E4E7EC]">
                        <tr>
                          <th className="py-2 px-4 font-medium">Stylist</th>
                          <th className="py-2 px-4 font-medium">Scope</th>
                          <th className="py-2 px-4 font-medium">Rate</th>
                          <th className="py-2 px-4 font-medium">From</th>
                          <th className="py-2 px-4" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F1F5F9]">
                        {comm.rules.map((r) => (
                          <tr key={r.id}>
                            <td className="py-2 px-4 font-medium text-[#0F172A]">
                              {staffMap.get(r.staffId)?.name ?? r.staffId}
                            </td>
                            <td className="py-2 px-4 text-[#475569]">
                              {r.serviceId ? serviceMap.get(r.serviceId)?.name ?? 'Service' : 'All services'}
                            </td>
                            <td className="py-2 px-4 font-mono-num text-[#0F5C4D] font-medium">
                              {formatRuleValue(r.type, r.value, profile.currencySymbol)}
                            </td>
                            <td className="py-2 px-4 font-mono-num text-[#64748B]">{r.startDate}</td>
                            <td className="py-2 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => handleDeleteRule(r.id)}
                                aria-label="Delete rule"
                                className="text-[#94A3B8] hover:text-[#B91C1C] cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            {/* Tips & deductions */}
            <div className="lg:col-span-5">
              <form
                onSubmit={handleAddManual}
                className="p-4 rounded-xl bg-[#F7F8FA] border border-[#E4E7EC] space-y-3"
              >
                <h3 className="text-xs font-semibold text-[#0F172A]">Add tip, bonus or deduction</h3>
                <p className="text-[11px] text-[#64748B]">
                  Use a positive amount for tips/bonuses or a negative amount (e.g. -200) for chair rent offsets or product deductions.
                </p>
                <label className="block text-[11px] text-[#475569] space-y-1">
                  <span>Stylist</span>
                  <select
                    value={manualStaffId}
                    onChange={(e) => setManualStaffId(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs border border-[#E4E7EC] rounded-lg bg-white"
                  >
                    {data.staff.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-[11px] text-[#475569] space-y-1">
                  <span>Amount ({profile.currencySymbol})</span>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="e.g. 150 or -200"
                    value={manualAmount}
                    onChange={(e) => setManualAmount(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-mono-num border border-[#E4E7EC] rounded-lg bg-white"
                  />
                </label>
                <label className="block text-[11px] text-[#475569] space-y-1">
                  <span>Reason (required)</span>
                  <input
                    type="text"
                    placeholder="Client card tip / braids product deduction"
                    value={manualReason}
                    onChange={(e) => setManualReason(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs border border-[#E4E7EC] rounded-lg bg-white"
                  />
                </label>
                <button
                  type="submit"
                  disabled={data.staff.length === 0}
                  className="w-full px-3.5 py-2 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] disabled:bg-[#CBD5E1] disabled:cursor-not-allowed text-white text-xs font-medium cursor-pointer"
                >
                  Add to pending ledger
                </button>
              </form>
            </div>
          </div>
        )}

        {/* TAB 3: REFERRAL LINKS */}
        {tab === 'referrals' && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-xs text-[#065F46] flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
              <p>
                <strong>Self-referral protection is active.</strong> When a client books using a stylist&apos;s{' '}
                <code className="font-mono-num">?ref=</code> link with an email matching that stylist&apos;s login or business email, zero commission is recorded.
              </p>
            </div>

            <div className="border border-[#E4E7EC] rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E4E7EC]">
                    <tr>
                      <th className="py-2.5 px-4 font-medium">Stylist / Affiliate</th>
                      <th className="py-2.5 px-4 font-medium">Referral link</th>
                      <th className="py-2.5 px-4 font-medium text-right">Due</th>
                      <th className="py-2.5 px-4 font-medium text-right">Paid</th>
                      <th className="py-2.5 px-4 font-medium text-right">Share</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {data.staff.map((st) => {
                      const link = referralBaseUrl(st.id);
                      const stats = totalsByStaff.get(st.id) ?? {
                        earnedCents: 0,
                        paidCents: 0,
                        dueCents: 0,
                      };
                      const waText = encodeURIComponent(
                        `Book your next appointment with ${st.name} at ${settings.businessName}: ${link}`
                      );
                      return (
                        <tr key={st.id}>
                          <td className="py-2.5 px-4">
                            <p className="font-medium text-[#0F172A]">{st.name}</p>
                            <p className="text-[11px] text-[#64748B]">
                              {st.arrangement === 'chair_renter' ? 'Chair renter' : 'Commission stylist'}
                            </p>
                          </td>
                          <td className="py-2.5 px-4 font-mono-num text-[11px] text-[#475569] max-w-xs truncate">
                            {link}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono-num font-medium text-[#0F172A]">
                            {fmtCents(stats.dueCents)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono-num text-[#0F5C4D]">
                            {fmtCents(stats.paidCents)}
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleCopy(link, `${st.name} referral link`)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#E4E7EC] bg-white hover:bg-[#F8FAFC] text-[11px] font-medium text-[#0F172A] cursor-pointer"
                              >
                                <Copy className="w-3 h-3" />
                                Copy
                              </button>
                              <a
                                href={`https://wa.me/?text=${waText}`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0F5C4D] hover:bg-[#0D4E41] text-white text-[11px] font-medium"
                              >
                                <MessageCircle className="w-3 h-3" />
                                WhatsApp
                              </a>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Quick manual referral attribution */}
            {data.bookings.length > 0 && (
              <div className="p-4 rounded-xl bg-[#F7F8FA] border border-[#E4E7EC] flex flex-col md:flex-row md:items-end gap-3">
                <label className="flex-1 text-[11px] text-[#475569] space-y-1">
                  <span>Credit an existing booking to a referral link</span>
                  <select
                    value={attrBookingId}
                    onChange={(e) => setAttrBookingId(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs border border-[#E4E7EC] rounded-lg bg-white"
                  >
                    <option value="">Choose booking…</option>
                    {data.bookings.slice(0, 40).map((bk) => (
                      <option key={bk.id} value={bk.id}>
                        {bk.date} · {bk.serviceName} ({bk.staffName})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="w-full md:w-52 text-[11px] text-[#475569] space-y-1">
                  <span>Referring stylist</span>
                  <select
                    value={attrStaffId}
                    onChange={(e) => setAttrStaffId(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs border border-[#E4E7EC] rounded-lg bg-white"
                  >
                    {data.staff.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  onClick={handleAssignReferral}
                  className="px-3.5 py-2 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-medium cursor-pointer shrink-0"
                >
                  Attribute booking
                </button>
              </div>
            )}
          </div>
        )}

        {/* TAB 4: DEDUPLICATED CLIENT ROLL-UP */}
        {tab === 'clients' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative w-full sm:max-w-xs">
                <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={clientQuery}
                  onChange={(e) => setClientQuery(e.target.value)}
                  placeholder="Search name, email or SA phone…"
                  aria-label="Search deduplicated clients"
                  className="w-full pl-8 pr-3 py-1.5 text-xs border border-[#E4E7EC] rounded-lg"
                />
              </div>
              <p className="text-[11px] text-[#64748B]">
                {filteredClients.length} unique {filteredClients.length === 1 ? 'client' : 'clients'} (matches email or normalized +27/0 phone)
              </p>
            </div>

            <div className="border border-[#E4E7EC] rounded-xl overflow-hidden">
              {filteredClients.length === 0 ? (
                <p className="p-4 text-xs text-[#64748B]">No clients match that search.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E4E7EC]">
                      <tr>
                        <th className="py-2.5 px-4 font-medium">Client</th>
                        <th className="py-2.5 px-4 font-medium">Contact</th>
                        <th className="py-2.5 px-4 font-medium text-right">Completed visits</th>
                        <th className="py-2.5 px-4 font-medium text-right">Net spent</th>
                        <th className="py-2.5 px-4 font-medium text-right">Last visit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F5F9]">
                      {filteredClients.map((c) => {
                        const open = expandedClientKey === c.key;
                        return (
                          <React.Fragment key={c.key}>
                            <tr
                              onClick={() => setExpandedClientKey(open ? null : c.key)}
                              className="hover:bg-[#F8FAFC] cursor-pointer"
                            >
                              <td className="py-2.5 px-4 font-medium text-[#0F172A]">
                                <span className="inline-flex items-center gap-1.5">
                                  {open ? (
                                    <ChevronDown className="w-3.5 h-3.5 text-[#64748B]" />
                                  ) : (
                                    <ChevronRight className="w-3.5 h-3.5 text-[#64748B]" />
                                  )}
                                  {c.name}
                                </span>
                              </td>
                              <td className="py-2.5 px-4 text-[#475569]">
                                {c.email || c.phone || '—'}
                              </td>
                              <td className="py-2.5 px-4 text-right font-mono-num text-[#0F172A]">
                                {c.visits}
                              </td>
                              <td className="py-2.5 px-4 text-right font-mono-num font-medium text-[#0F5C4D]">
                                {fmtCents(c.spentCents)}
                              </td>
                              <td className="py-2.5 px-4 text-right font-mono-num text-[#64748B]">
                                {c.lastVisit || '—'}
                              </td>
                            </tr>
                            {open && (
                              <tr className="bg-[#F8FAFC]">
                                <td colSpan={5} className="px-6 py-3">
                                  {c.bookings.length === 0 ? (
                                    <p className="text-[11px] text-[#64748B]">No bookings yet.</p>
                                  ) : (
                                    <div className="space-y-1.5">
                                      <p className="text-[11px] font-semibold text-[#0F172A]">
                                        Visit history ({c.bookings.length})
                                      </p>
                                      {c.bookings.map((bk) => (
                                        <div
                                          key={bk.id}
                                          className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#475569] border-t border-[#E4E7EC] pt-1.5"
                                        >
                                          <span className="font-mono-num">{bk.date}</span>
                                          <span className="flex-1 min-w-[140px]">
                                            {bk.serviceName} · <strong className="text-[#0F172A]">{bk.staffName}</strong>
                                          </span>
                                          <span className="capitalize text-[#64748B]">{String(bk.stage || 'booked').replace('_', ' ')}</span>
                                          <span className="font-mono-num font-medium text-[#0F172A]">
                                            {fmtCents(bk.amountCents)}
                                          </span>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
