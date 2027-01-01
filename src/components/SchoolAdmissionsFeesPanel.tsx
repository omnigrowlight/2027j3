import React, { useMemo, useState } from 'react';
import {
  Check,
  Eye,
  EyeOff,
  GraduationCap,
  HeartPulse,
  Lock,
  Plus,
  Receipt,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { COUNTRY_PROFILES, formatMoney, normalizePhone } from '../data/countryConfig';
import { todayIso, uid } from '../store/storage';
import type {
  CountryCode,
  Enrolment,
  Guardian,
  Learner,
  OmniGrowData,
  SchoolAdmissionsDecision,
  SchoolAdmissionsStep,
  SchoolLearnerWorkflowMeta,
} from '../types/omnigrow';

interface SchoolAdmissionsFeesPanelProps {
  learner: Learner;
  enrolment?: Enrolment;
  guardians: Guardian[];
  totalFee: number;
  totalPaid: number;
  balance: number;
  data: OmniGrowData;
  country: CountryCode;
  onUpdateData: (updater: (prev: OmniGrowData) => OmniGrowData) => void;
  onNotify: (msg: string) => void;
}

const ADMISSIONS_STEPS: Array<{ id: SchoolAdmissionsStep; label: string }> = [
  { id: 'enquiry', label: '1. Enquiry' },
  { id: 'application_docs', label: '2. Application & docs' },
  { id: 'application_fee', label: '3. Application fee' },
  { id: 'assessment', label: '4. Assessment / interview' },
  { id: 'decision', label: '5. Offer / waitlist / decline' },
  { id: 'acceptance_deposit', label: '6. Acceptance & deposit' },
  { id: 'enrolled', label: '7. Enrolled' },
];

const UPCOMING_SCHOOL_WORKFLOWS = [
  { title: 'Daily school', summary: 'Class allocation → timetable → attendance → absence notice' },
  { title: 'Academics', summary: 'Assessments → marks entry → approval → report card' },
  { title: 'Events & trips', summary: 'Notice → parent consent → payment/ticket → attendance' },
  { title: 'Voting & surveys', summary: 'Eligible voters → open → one vote each → close → publish' },
];

function buildDefaultSchoolMeta(learner: Learner): SchoolLearnerWorkflowMeta {
  return {
    admissions: {
      step: learner.stage === 'applied' ? 'application_docs' : 'enrolled',
      applicationFeeStatus: 'not_due',
      decision: learner.stage === 'applied' ? 'pending' : 'offer',
      depositPaid: learner.stage === 'paid',
      updatedAt: new Date().toISOString(),
    },
    feePolicy: {
      preferredMethod: 'eft',
      allowAutoBlockReports: false,
      allowAutoBlockClasses: false,
    },
  };
}

export const SchoolAdmissionsFeesPanel: React.FC<SchoolAdmissionsFeesPanelProps> = ({
  learner,
  enrolment,
  guardians,
  totalFee,
  totalPaid,
  balance,
  data,
  country,
  onUpdateData,
  onNotify,
}) => {
  const profile = COUNTRY_PROFILES[country];
  const [activeTab, setActiveTab] = useState<'admissions' | 'fees' | 'privacy'>('admissions');
  const [showMedical, setShowMedical] = useState(false);
  const [showAddGuardian, setShowAddGuardian] = useState(false);
  const [g2Name, setG2Name] = useState('');
  const [g2Phone, setG2Phone] = useState('');
  const [g2Rel, setG2Rel] = useState('Father');

  const meta = useMemo(
    () => learner.schoolMeta ?? buildDefaultSchoolMeta(learner),
    [learner]
  );

  // POPIA role restriction: finance/clerks do not view restricted medical notes by default.
  const activeRole = data.settings.activeRole ?? 'owner';
  const canViewMedical = activeRole !== 'clerk';

  const updateMeta = (updater: (cur: SchoolLearnerWorkflowMeta) => SchoolLearnerWorkflowMeta) => {
    onUpdateData((prev) => ({
      ...prev,
      learners: prev.learners.map((l) => {
        if (l.id !== learner.id) return l;
        const base = l.schoolMeta ?? buildDefaultSchoolMeta(l);
        return { ...l, schoolMeta: updater(base) };
      }),
    }));
  };

  const setAdmissionsStep = (step: SchoolAdmissionsStep) => {
    const nowIso = new Date().toISOString();
    onUpdateData((prev) => ({
      ...prev,
      learners: prev.learners.map((l) => {
        if (l.id !== learner.id) return l;
        const base = l.schoolMeta ?? buildDefaultSchoolMeta(l);
        return {
          ...l,
          stage: step === 'enrolled' ? 'enrolled' : l.stage,
          schoolMeta: {
            ...base,
            admissions: { ...base.admissions, step, updatedAt: nowIso },
          },
        };
      }),
    }));
    onNotify(
      step === 'enrolled'
        ? `${learner.fullName} moved to Enrolled.`
        : `Admissions step updated.`
    );
  };

  const setDecision = (decision: SchoolAdmissionsDecision) => {
    updateMeta((cur) => ({
      ...cur,
      admissions: {
        ...cur.admissions,
        decision,
        step: decision === 'offer' ? 'acceptance_deposit' : 'decision',
        updatedAt: new Date().toISOString(),
      },
    }));
    onNotify(`Admissions decision set to ${decision}.`);
  };

  const handleAddSecondGuardian = (e: React.FormEvent) => {
    e.preventDefault();
    if (!g2Name.trim() || !g2Phone.trim()) return;
    const newGuardian: Guardian = {
      id: uid('grd'),
      fullName: g2Name.trim(),
      phone: g2Phone.trim(),
      normalizedPhone: normalizePhone(g2Phone, profile.phoneCountryCode),
      relationship: g2Rel,
      createdAt: todayIso(0),
    };
    onUpdateData((prev) => ({
      ...prev,
      guardians: [newGuardian, ...prev.guardians],
      learners: prev.learners.map((l) =>
        l.id === learner.id
          ? { ...l, guardianIds: [...l.guardianIds, newGuardian.id] }
          : l
      ),
    }));
    setG2Name('');
    setG2Phone('');
    setShowAddGuardian(false);
    onNotify(`Added ${newGuardian.fullName} as a second guardian.`);
  };

  const matchedPlan = data.feePlans.find((p) => p.id === enrolment?.feePlanId);
  const feeCadence = matchedPlan?.cadence ?? 'term';
  const currentStepIdx = ADMISSIONS_STEPS.findIndex((s) => s.id === meta.admissions.step);

  return (
    <div className="p-3.5 rounded-xl bg-[#F7F8FA] border border-[#E4E7EC] space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0F172A]">
          <GraduationCap className="w-4 h-4 text-[#0F5C4D]" />
          School workflows (Admissions &amp; Fees)
        </div>
        <span className="text-[11px] font-medium text-[#0F5C4D] capitalize">
          {ADMISSIONS_STEPS.find((s) => s.id === meta.admissions.step)?.label || 'Applied'}
        </span>
      </div>

      <div className="grid grid-cols-3 p-0.5 bg-[#E4E7EC]/60 rounded-lg text-[11px] font-medium">
        {(
          [
            ['admissions', 'Admissions'],
            ['fees', 'Fees & policy'],
            ['privacy', 'Privacy & Year'],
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

      {activeTab === 'admissions' && (
        <div className="space-y-2.5 text-[11px]">
          <div className="space-y-1">
            {ADMISSIONS_STEPS.map((st, idx) => {
              const active = st.id === meta.admissions.step;
              const done = currentStepIdx > idx || meta.admissions.step === 'enrolled';
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setAdmissionsStep(st.id)}
                  className={`w-full text-left flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#EAF3F1] border-[#0F5C4D] text-[#0F5C4D] font-semibold'
                      : done
                      ? 'bg-white border-[#C6DDD7] text-[#0F5C4D]'
                      : 'bg-white border-[#E4E7EC] text-[#475569] hover:border-[#0F5C4D]/40'
                  }`}
                >
                  <span>{st.label}</span>
                  {done && <Check className="w-3 h-3 shrink-0" />}
                </button>
              );
            })}
          </div>

          <div className="p-2.5 rounded-lg bg-white border border-[#E4E7EC] space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-0.5">
                <span className="text-[#64748B]">Application fee</span>
                <select
                  value={meta.admissions.applicationFeeStatus}
                  onChange={(e) =>
                    updateMeta((cur) => ({
                      ...cur,
                      admissions: {
                        ...cur.admissions,
                        applicationFeeStatus: e.target.value as SchoolLearnerWorkflowMeta['admissions']['applicationFeeStatus'],
                        updatedAt: new Date().toISOString(),
                      },
                    }))
                  }
                  className="w-full h-7 px-2 border border-[#E4E7EC] rounded text-[11px] bg-white"
                >
                  <option value="not_due">Not due</option>
                  <option value="pending">Pending</option>
                  <option value="paid">Paid</option>
                  <option value="waived">Waived</option>
                </select>
              </label>
              <label className="block space-y-0.5">
                <span className="text-[#64748B]">Assessment date</span>
                <input
                  type="date"
                  value={meta.admissions.assessmentDate || ''}
                  onChange={(e) =>
                    updateMeta((cur) => ({
                      ...cur,
                      admissions: {
                        ...cur.admissions,
                        assessmentDate: e.target.value || undefined,
                        updatedAt: new Date().toISOString(),
                      },
                    }))
                  }
                  className="w-full h-7 px-2 border border-[#E4E7EC] rounded text-[11px]"
                />
              </label>
            </div>

            <div className="space-y-1">
              <span className="block text-[#64748B]">Decision</span>
              <div className="flex flex-wrap gap-1.5">
                {(['offer', 'waitlist', 'decline'] as const).map((dec) => (
                  <button
                    key={dec}
                    type="button"
                    onClick={() => setDecision(dec)}
                    className={`px-2.5 py-1 rounded-md border capitalize font-medium cursor-pointer ${
                      meta.admissions.decision === dec
                        ? dec === 'offer'
                          ? 'bg-[#EAF3F1] border-[#0F5C4D] text-[#0F5C4D] font-semibold'
                          : dec === 'waitlist'
                          ? 'bg-[#FEF3C7] border-[#F59E0B]/50 text-[#92400E] font-semibold'
                          : 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B] font-semibold'
                        : 'bg-white border-[#E4E7EC] text-[#475569]'
                    }`}
                  >
                    {dec}
                  </button>
                ))}
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-[#334155] cursor-pointer pt-0.5">
              <input
                type="checkbox"
                checked={meta.admissions.depositPaid}
                onChange={(e) =>
                  updateMeta((cur) => ({
                    ...cur,
                    admissions: {
                      ...cur.admissions,
                      depositPaid: e.target.checked,
                      updatedAt: new Date().toISOString(),
                    },
                  }))
                }
                className="accent-[#0F5C4D]"
              />
              Acceptance deposit paid
            </label>
          </div>
        </div>
      )}

      {activeTab === 'fees' && (
        <div className="space-y-2.5 text-[11px]">
          <div className="p-2.5 rounded-lg bg-white border border-[#E4E7EC] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#0F172A]">
                <Receipt className="w-3.5 h-3.5 text-[#0F5C4D]" />
                Fee plan ({feeCadence})
              </span>
              <span className="font-medium text-[#475569]">
                {enrolment?.feePlanName || 'Standard'}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 pt-1 border-t border-[#E4E7EC]">
              <div>
                <span className="text-[#64748B]">Billed</span>
                <p className="font-mono-num font-semibold text-[#0F172A]">
                  {formatMoney(totalFee, country)}
                </p>
              </div>
              <div>
                <span className="text-[#64748B]">Paid</span>
                <p className="font-mono-num font-semibold text-[#0F5C4D]">
                  {formatMoney(totalPaid, country)}
                </p>
              </div>
              <div>
                <span className="text-[#64748B]">Balance</span>
                <p className="font-mono-num font-semibold text-[#0F172A]">
                  {formatMoney(balance, country)}
                </p>
              </div>
            </div>
            <label className="block space-y-0.5 pt-1">
              <span className="text-[#64748B]">Preferred collection method</span>
              <select
                value={meta.feePolicy.preferredMethod}
                onChange={(e) =>
                  updateMeta((cur) => ({
                    ...cur,
                    feePolicy: {
                      ...cur.feePolicy,
                      preferredMethod: e.target.value as SchoolLearnerWorkflowMeta['feePolicy']['preferredMethod'],
                    },
                  }))
                }
                className="w-full h-7 px-2 border border-[#E4E7EC] rounded text-[11px] bg-white"
              >
                <option value="debit_order">Debit order</option>
                <option value="eft">EFT / Instant EFT</option>
                <option value="card">Card</option>
                <option value="cash">Cash / Receipted</option>
              </select>
            </label>
          </div>

          <div className="p-2.5 rounded-lg bg-[#EAF3F1]/60 border border-[#C6DDD7] space-y-1">
            <p className="inline-flex items-center gap-1.5 font-semibold text-[#0F5C4D]">
              <ShieldCheck className="w-3.5 h-3.5" />
              Unpaid-fee safeguard active
            </p>
            <p className="text-[#334155]">
              Report cards and class attendance are <strong>never automatically blocked</strong> for unpaid fees. Always verify what your school is legally permitted to do before automating arrears actions.
            </p>
          </div>
        </div>
      )}

      {activeTab === 'privacy' && (
        <div className="space-y-2.5 text-[11px]">
          {/* Second guardian management */}
          <div className="p-2.5 rounded-lg bg-white border border-[#E4E7EC] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#0F172A]">
                <Users className="w-3.5 h-3.5 text-[#0F5C4D]" />
                Guardians ({guardians.length}/2)
              </span>
              {guardians.length < 2 && (
                <button
                  type="button"
                  onClick={() => setShowAddGuardian((s) => !s)}
                  className="inline-flex items-center gap-1 text-[#0F5C4D] font-semibold hover:underline cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  Add 2nd guardian
                </button>
              )}
            </div>
            {showAddGuardian && (
              <form onSubmit={handleAddSecondGuardian} className="space-y-1.5 pt-1 border-t border-[#E4E7EC]">
                <input
                  type="text"
                  required
                  value={g2Name}
                  onChange={(e) => setG2Name(e.target.value)}
                  placeholder="Guardian 2 full name"
                  className="w-full h-7 px-2 border border-[#CBD5E1] rounded text-[11px]"
                />
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="tel"
                    required
                    value={g2Phone}
                    onChange={(e) => setG2Phone(e.target.value)}
                    placeholder={profile.phonePlaceholder}
                    className="w-full h-7 px-2 border border-[#CBD5E1] rounded text-[11px] font-mono-num"
                  />
                  <select
                    value={g2Rel}
                    onChange={(e) => setG2Rel(e.target.value)}
                    className="w-full h-7 px-2 border border-[#CBD5E1] rounded text-[11px] bg-white"
                  >
                    <option>Mother</option>
                    <option>Father</option>
                    <option>Guardian</option>
                    <option>Sponsor</option>
                  </select>
                </div>
                <button
                  type="submit"
                  className="px-2.5 py-1 rounded bg-[#0F5C4D] text-white font-semibold cursor-pointer"
                >
                  Save guardian
                </button>
              </form>
            )}
          </div>

          {/* Restricted medical notes (POPIA child data protection) */}
          <div className="p-2.5 rounded-lg bg-white border border-[#E4E7EC] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#0F172A]">
                <HeartPulse className="w-3.5 h-3.5 text-[#B91C1C]" />
                Restricted medical notes
              </span>
              {canViewMedical && (
                <button
                  type="button"
                  onClick={() => setShowMedical((s) => !s)}
                  className="inline-flex items-center gap-1 text-[#0F5C4D] font-medium hover:underline cursor-pointer"
                >
                  {showMedical ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                  {showMedical ? 'Hide' : 'Reveal'}
                </button>
              )}
            </div>
            {!canViewMedical ? (
              <p className="inline-flex items-center gap-1.5 text-[#64748B]">
                <Lock className="w-3 h-3 shrink-0" />
                Locked for Finance/Clerk role under {learner.consentLaw}. Visible only to Principal, Admissions, or Teachers.
              </p>
            ) : showMedical ? (
              <textarea
                rows={2}
                value={meta.medicalRestricted?.note || ''}
                onChange={(e) =>
                  updateMeta((cur) => ({
                    ...cur,
                    medicalRestricted: {
                      ...cur.medicalRestricted,
                      note: e.target.value,
                      updatedAt: new Date().toISOString(),
                    },
                  }))
                }
                placeholder="Allergies, medication, or emergency care notes (restricted access)…"
                className="w-full px-2 py-1.5 border border-[#CBD5E1] rounded text-[11px]"
              />
            ) : (
              <p className="text-[#64748B]">
                Hidden by default under {learner.consentLaw}. Click Reveal only when needed for learner care.
              </p>
            )}
          </div>

          {/* Full school-year workflow map */}
          <div className="p-2.5 rounded-lg bg-white border border-[#E4E7EC] space-y-1.5">
            <p className="font-semibold text-[#0F172A]">Other school-year workflows</p>
            <div className="space-y-1 text-[10px] text-[#475569]">
              {UPCOMING_SCHOOL_WORKFLOWS.map((wf) => (
                <div key={wf.title}>
                  <strong className="text-[#0F172A]">{wf.title}:</strong> {wf.summary}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
