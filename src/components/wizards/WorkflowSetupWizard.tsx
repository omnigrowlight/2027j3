import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Pencil,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Workflow,
} from 'lucide-react';
import { uid } from '../../store/storage';
import type {
  OmniGrowData,
  WorkspaceTab,
  WorkspaceWorkflowAction,
  WorkspaceWorkflowRule,
  WorkspaceWorkflowTrigger,
} from '../../types/omnigrow';
import { WizardFrame, type WizardStepDef } from './WizardFrame';
import { INPUT_CLS, LABEL_CLS } from './wizardUtils';

interface WorkflowSetupWizardProps {
  data: OmniGrowData;
  onUpdateData: (updater: (prev: OmniGrowData) => OmniGrowData) => void;
  onBackToHub?: () => void;
  onNavigate?: (tab: WorkspaceTab) => void;
  onNotify: (msg: string) => void;
}

const TRIGGER_LABELS: Record<WorkspaceWorkflowTrigger, { label: string; desc: string }> = {
  booking_created: { label: 'New booking / order created', desc: 'Runs when a customer submits a booking or request.' },
  deposit_paid: { label: 'Deposit or payment confirmed', desc: 'Fires once Paystack, EFT, or MoMo payment clears.' },
  invoice_overdue: { label: 'Invoice becomes overdue', desc: 'Runs automatically past the invoice due date.' },
  kyc_verified: { label: 'KYC ID check verified', desc: 'Runs when a customer or staff ID check passes.' },
  membership_activated: { label: 'Membership / promo activated', desc: 'Fires after a promo or annual membership is sold.' },
  retail_sale_paid: { label: 'Retail product sale paid', desc: 'Runs when a retail item or bundle is purchased.' },
  form_submitted: { label: 'Public form submitted', desc: 'Fires when a customer completes an intake form.' },
};

const ACTION_LABELS: Record<WorkspaceWorkflowAction, string> = {
  confirm_booking: 'Auto-confirm booking slot',
  send_whatsapp: 'Send WhatsApp notification',
  send_email: 'Send email receipt / confirmation',
  require_kyc: 'Send KYC ID check link',
  issue_invoice: 'Generate invoice / receipt',
  credit_commission: 'Calculate & credit sales commission',
  grant_membership: 'Activate membership & welcome points',
  create_task: 'Assign follow-up task to team',
  fire_webhook: 'Trigger webhook / Zapier / n8n',
};

const PRESET_TEMPLATES: Array<{
  id: string;
  title: string;
  subtitle: string;
  build: () => Omit<WorkspaceWorkflowRule, 'id' | 'updatedAt'>;
}> = [
  {
    id: 'deposit_confirm',
    title: 'Deposit paid → Confirm & send WhatsApp',
    subtitle: 'Instant booking confirmation with zero manual chasing.',
    build: () => ({
      name: 'Auto-confirm paid deposit',
      description: 'Marks the booking confirmed, issues a receipt, and messages the customer on WhatsApp.',
      enabled: true,
      trigger: 'deposit_paid',
      conditionScope: 'all',
      actions: ['confirm_booking', 'issue_invoice', 'send_whatsapp'],
      messageTemplate: 'Hi {{name}}, your deposit is confirmed! See you on {{date}}.',
    }),
  },
  {
    id: 'kyc_gate',
    title: 'High-value booking / rental → Require KYC check',
    subtitle: 'Protects rentals, stays & large orders before confirmation.',
    build: () => ({
      name: 'KYC check before high-value confirmation',
      description: 'Sends an ID verification link and holds approval until verified.',
      enabled: true,
      trigger: 'booking_created',
      conditionMinAmount: 1000,
      conditionScope: 'all',
      requireManualApproval: true,
      actions: ['require_kyc', 'send_whatsapp', 'create_task'],
      messageTemplate: 'Hi {{name}}, please complete your quick ID check to confirm your booking.',
    }),
  },
  {
    id: 'promo_commission',
    title: 'Promo package sold → Activate membership & commission',
    subtitle: 'Runs your 12-month haircut/shave bundles end-to-end.',
    build: () => ({
      name: 'Promo membership activation & commission',
      description: 'Activates member benefits, logs retail kit, and credits seller commission.',
      enabled: true,
      trigger: 'membership_activated',
      conditionScope: 'membership',
      actions: ['grant_membership', 'credit_commission', 'send_whatsapp', 'issue_invoice'],
      messageTemplate: 'Welcome {{name}}! Your membership & bundle benefits are now active.',
    }),
  },
  {
    id: 'retail_commission',
    title: 'Retail product paid → Split commission & receipt',
    subtitle: 'Keeps product sales separate from service chair rent.',
    build: () => ({
      name: 'Retail sale commission & webhook',
      description: 'Credits rep/stylist retail commission and fires webhook to accounting or Woo.',
      enabled: true,
      trigger: 'retail_sale_paid',
      conditionScope: 'product',
      actions: ['credit_commission', 'issue_invoice', 'fire_webhook'],
    }),
  },
  {
    id: 'overdue_reminder',
    title: 'Invoice overdue → Automated WhatsApp follow-up',
    subtitle: 'Gentle payment reminder sent after due date.',
    build: () => ({
      name: 'Overdue invoice reminder',
      description: 'Sends a WhatsApp nudge with payment link and flags a clerk follow-up.',
      enabled: true,
      trigger: 'invoice_overdue',
      delayHours: 72,
      actions: ['send_whatsapp', 'create_task'],
      messageTemplate: 'Friendly reminder: invoice {{invoiceNumber}} is overdue. Pay anytime using your link.',
    }),
  },
];

export const WorkflowSetupWizard: React.FC<WorkflowSetupWizardProps> = ({
  data,
  onUpdateData,
  onBackToHub,
  onNavigate,
  onNotify,
}) => {
  const workflows = useMemo(() => data.workflows ?? [], [data.workflows]);
  const [mode, setMode] = useState<'list' | 'wizard'>(workflows.length === 0 ? 'wizard' : 'list');
  const [step, setStep] = useState(0);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [trigger, setTrigger] = useState<WorkspaceWorkflowTrigger>('deposit_paid');
  const [minAmount, setMinAmount] = useState('');
  const [scope, setScope] = useState<'all' | 'service' | 'product' | 'membership' | 'rental'>('all');
  const [newCustomerOnly, setNewCustomerOnly] = useState(false);
  const [requireApproval, setRequireApproval] = useState(false);
  const [actions, setActions] = useState<WorkspaceWorkflowAction[]>(['confirm_booking', 'send_whatsapp']);
  const [messageTemplate, setMessageTemplate] = useState('');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [delayHours, setDelayHours] = useState('0');
  const [testRunLog, setTestRunLog] = useState<string | null>(null);

  const startNewWizard = (preset?: (typeof PRESET_TEMPLATES)[number]) => {
    setEditingId(null);
    setTestRunLog(null);
    if (preset) {
      const p = preset.build();
      setName(p.name);
      setDescription(p.description ?? '');
      setTrigger(p.trigger);
      setMinAmount(p.conditionMinAmount ? String(p.conditionMinAmount) : '');
      setScope(p.conditionScope ?? 'all');
      setNewCustomerOnly(Boolean(p.conditionNewCustomerOnly));
      setRequireApproval(Boolean(p.requireManualApproval));
      setActions(p.actions);
      setMessageTemplate(p.messageTemplate ?? '');
      setWebhookUrl(p.webhookUrl ?? '');
      setDelayHours(String(p.delayHours ?? 0));
      setStep(1);
    } else {
      setName('');
      setDescription('');
      setTrigger('deposit_paid');
      setMinAmount('');
      setScope('all');
      setNewCustomerOnly(false);
      setRequireApproval(false);
      setActions(['confirm_booking', 'send_whatsapp']);
      setMessageTemplate('');
      setWebhookUrl('');
      setDelayHours('0');
      setStep(0);
    }
    setMode('wizard');
  };

  const editWorkflow = (wf: WorkspaceWorkflowRule) => {
    setEditingId(wf.id);
    setName(wf.name);
    setDescription(wf.description ?? '');
    setTrigger(wf.trigger);
    setMinAmount(wf.conditionMinAmount ? String(wf.conditionMinAmount) : '');
    setScope(wf.conditionScope ?? 'all');
    setNewCustomerOnly(Boolean(wf.conditionNewCustomerOnly));
    setRequireApproval(Boolean(wf.requireManualApproval));
    setActions(wf.actions);
    setMessageTemplate(wf.messageTemplate ?? '');
    setWebhookUrl(wf.webhookUrl ?? '');
    setDelayHours(String(wf.delayHours ?? 0));
    setTestRunLog(null);
    setStep(1);
    setMode('wizard');
  };

  const toggleAction = (action: WorkspaceWorkflowAction) => {
    setActions((prev) =>
      prev.includes(action) ? prev.filter((a) => a !== action) : [...prev, action]
    );
  };

  const handleSave = () => {
    if (!name.trim()) {
      onNotify('Give this workflow a clear name first.');
      setStep(1);
      return;
    }
    if (actions.length === 0) {
      onNotify('Select at least one action.');
      setStep(2);
      return;
    }
    const rule: WorkspaceWorkflowRule = {
      id: editingId ?? uid('wf'),
      name: name.trim(),
      description: description.trim() || undefined,
      enabled: true,
      trigger,
      conditionMinAmount: minAmount.trim() ? Math.max(0, Number(minAmount) || 0) : undefined,
      conditionScope: scope,
      conditionNewCustomerOnly: newCustomerOnly,
      requireManualApproval: requireApproval,
      actions,
      messageTemplate: messageTemplate.trim() || undefined,
      webhookUrl: webhookUrl.trim() || undefined,
      delayHours: Math.max(0, Number(delayHours) || 0) || undefined,
      updatedAt: new Date().toISOString(),
    };
    onUpdateData((prev) => {
      const list = prev.workflows ?? [];
      const exists = list.some((x) => x.id === rule.id);
      return {
        ...prev,
        workflows: exists ? list.map((x) => (x.id === rule.id ? rule : x)) : [rule, ...list],
      };
    });
    setMode('list');
    onNotify(`Workflow "${rule.name}" saved and activated.`);
  };

  const toggleRuleEnabled = (id: string) => {
    onUpdateData((prev) => ({
      ...prev,
      workflows: (prev.workflows ?? []).map((w) =>
        w.id === id ? { ...w, enabled: !w.enabled, updatedAt: new Date().toISOString() } : w
      ),
    }));
  };

  const deleteRule = (id: string) => {
    onUpdateData((prev) => ({
      ...prev,
      workflows: (prev.workflows ?? []).filter((w) => w.id !== id),
    }));
    onNotify('Removed workflow.');
  };

  const runDryTest = () => {
    const conds = [
      minAmount ? `amount >= ${minAmount}` : '',
      scope !== 'all' ? `type = ${scope}` : '',
      newCustomerOnly ? 'new customer only' : '',
    ]
      .filter(Boolean)
      .join(' AND ');
    setTestRunLog(
      `Simulated "${TRIGGER_LABELS[trigger].label}"${conds ? ` (${conds})` : ''} → ${
        requireApproval ? 'Paused for manual approval → ' : ''
      }${actions.map((a) => ACTION_LABELS[a]).join(' → ')} ✓`
    );
  };

  const steps: WizardStepDef[] = [
    {
      id: 'template',
      label: 'Template',
      title: 'Start with a ready-made workflow',
      description: 'Pick a proven automation template or build a custom rule from scratch.',
      complete: step > 0 || Boolean(name.trim()),
    },
    {
      id: 'trigger',
      label: 'Trigger & rules',
      title: 'Choose when this workflow runs',
      description: 'Pick the starting event and any optional filters or approval gates.',
      complete: Boolean(name.trim()),
    },
    {
      id: 'actions',
      label: 'Actions',
      title: 'Pick what happens automatically',
      description: 'Combine confirmations, WhatsApp alerts, KYC checks, commissions, and webhooks.',
      complete: actions.length > 0,
    },
    {
      id: 'activate',
      label: 'Test & activate',
      title: 'Preview your flow & turn it live',
      description: 'Run a quick dry-run simulation and activate your workflow.',
      complete: Boolean(name.trim()) && actions.length > 0,
    },
  ];

  if (mode === 'wizard') {
    return (
      <div className="space-y-4">
        <WizardFrame
          groupLabel="Automation · Workflows"
          title="Workflow automation wizard"
          steps={steps}
          activeStep={step}
          onSelectStep={setStep}
          onBackToHub={() => {
            if (workflows.length > 0) setMode('list');
            else onBackToHub?.();
          }}
          onFinish={handleSave}
          finishLabel="Save & activate workflow"
        >
          {step === 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {PRESET_TEMPLATES.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => startNewWizard(preset)}
                  className="text-left p-4 rounded-xl border border-[#E4E7EC] hover:border-[#0F5C4D] bg-[#F7F8FA] hover:bg-[#EAF3F1]/60 cursor-pointer space-y-1 transition-colors"
                >
                  <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F5C4D]">
                    <Sparkles className="w-3.5 h-3.5" />
                    Preset
                  </p>
                  <p className="text-sm font-semibold text-[#0F172A]">{preset.title}</p>
                  <p className="text-xs text-[#64748B]">{preset.subtitle}</p>
                </button>
              ))}
              <button
                type="button"
                onClick={() => setStep(1)}
                className="text-left p-4 rounded-xl border border-dashed border-[#0F5C4D]/50 hover:border-[#0F5C4D] bg-white cursor-pointer space-y-1"
              >
                <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F5C4D]">
                  <Plus className="w-3.5 h-3.5" />
                  Custom
                </p>
                <p className="text-sm font-semibold text-[#0F172A]">Start from blank</p>
                <p className="text-xs text-[#64748B]">Pick your own trigger, conditions, and actions.</p>
              </button>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className={LABEL_CLS}>Workflow name *</label>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Auto-confirm paid deposit"
                    className={INPUT_CLS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLS}>Trigger event</label>
                  <select
                    value={trigger}
                    onChange={(e) => setTrigger(e.target.value as WorkspaceWorkflowTrigger)}
                    className={INPUT_CLS}
                  >
                    {(Object.keys(TRIGGER_LABELS) as WorkspaceWorkflowTrigger[]).map((key) => (
                      <option key={key} value={key}>
                        {TRIGGER_LABELS[key].label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={LABEL_CLS}>Item scope</label>
                  <select
                    value={scope}
                    onChange={(e) => setScope(e.target.value as typeof scope)}
                    className={INPUT_CLS}
                  >
                    <option value="all">All bookings, orders &amp; items</option>
                    <option value="service">Services only</option>
                    <option value="product">Retail products only</option>
                    <option value="membership">Promo &amp; membership packages</option>
                    <option value="rental">Rentals &amp; stays</option>
                  </select>
                </div>
                <div>
                  <label className={LABEL_CLS}>Minimum amount (optional)</label>
                  <input
                    type="number"
                    min={0}
                    value={minAmount}
                    onChange={(e) => setMinAmount(e.target.value)}
                    placeholder="e.g. 1000"
                    className={`${INPUT_CLS} font-mono`}
                  />
                </div>
                <div>
                  <label className={LABEL_CLS}>Delay before running (hours)</label>
                  <input
                    type="number"
                    min={0}
                    value={delayHours}
                    onChange={(e) => setDelayHours(e.target.value)}
                    className={`${INPUT_CLS} font-mono`}
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-5 pt-1">
                <label className="inline-flex items-center gap-2 text-xs text-[#334155] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newCustomerOnly}
                    onChange={(e) => setNewCustomerOnly(e.target.checked)}
                    className="accent-[#0F5C4D]"
                  />
                  Only run for first-time customers
                </label>
                <label className="inline-flex items-center gap-2 text-xs text-[#334155] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={requireApproval}
                    onChange={(e) => setRequireApproval(e.target.checked)}
                    className="accent-[#0F5C4D]"
                  />
                  Pause for manager approval before actions run
                </label>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {(Object.keys(ACTION_LABELS) as WorkspaceWorkflowAction[]).map((key) => {
                  const checked = actions.includes(key);
                  return (
                    <label
                      key={key}
                      className={`p-3 rounded-xl border flex items-center gap-2.5 cursor-pointer text-xs font-medium ${
                        checked
                          ? 'border-[#0F5C4D] bg-[#EAF3F1]/60 text-[#0F172A]'
                          : 'border-[#E4E7EC] bg-white text-[#475569]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleAction(key)}
                        className="w-4 h-4 accent-[#0F5C4D]"
                      />
                      {ACTION_LABELS[key]}
                    </label>
                  );
                })}
              </div>

              {actions.includes('send_whatsapp') && (
                <div>
                  <label className={LABEL_CLS}>WhatsApp message template</label>
                  <input
                    value={messageTemplate}
                    onChange={(e) => setMessageTemplate(e.target.value)}
                    placeholder="Hi {{name}}, your booking is confirmed!"
                    className={INPUT_CLS}
                  />
                </div>
              )}

              {actions.includes('fire_webhook') && (
                <div>
                  <label className={LABEL_CLS}>Webhook URL (Zapier / n8n / WordPress)</label>
                  <input
                    value={webhookUrl}
                    onChange={(e) => setWebhookUrl(e.target.value)}
                    placeholder="https://hooks.zapier.com/..."
                    className={`${INPUT_CLS} font-mono`}
                  />
                </div>
              )}
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-[#0F172A] text-white space-y-3">
                <p className="text-[11px] uppercase tracking-wider text-white/60">Flow preview</p>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="px-2.5 py-1 rounded-lg bg-white/15 font-semibold">
                    {TRIGGER_LABELS[trigger].label}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-white/50" />
                  {requireApproval && (
                    <>
                      <span className="px-2.5 py-1 rounded-lg bg-amber-500/25 text-amber-200 font-medium">
                        Manager approval
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 text-white/50" />
                    </>
                  )}
                  {actions.map((a) => (
                    <span key={a} className="px-2.5 py-1 rounded-lg bg-[#10B981]/25 text-[#A7F3D0] font-medium">
                      {ACTION_LABELS[a]}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={runDryTest}
                  className="h-9 px-3.5 rounded-lg border border-[#0F5C4D] text-[#0F5C4D] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[#EAF3F1]"
                >
                  <Play className="w-3.5 h-3.5" />
                  Run dry-run test
                </button>
                {onNavigate && (
                  <button
                    type="button"
                    onClick={() => onNavigate('integrations')}
                    className="text-xs font-medium text-[#475569] hover:text-[#0F5C4D] cursor-pointer"
                  >
                    Connect webhooks &amp; n8n →
                  </button>
                )}
              </div>

              {testRunLog && (
                <div className="p-3 rounded-lg bg-[#F0FDF4] border border-[#BBF7D0] text-xs text-[#166534] flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{testRunLog}</span>
                </div>
              )}
            </div>
          )}
        </WizardFrame>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs text-[#64748B]">Standalone module · Guided automations</p>
          <h1 className="font-display text-2xl md:text-3xl font-semibold tracking-tight text-[#0F172A]">
            Workflows
          </h1>
          <p className="text-sm text-[#475569] max-w-2xl">
            Automate booking confirmations, KYC ID gates, WhatsApp reminders, retail/promo commissions, and webhooks without calling support.
          </p>
        </div>
        <button
          type="button"
          onClick={() => startNewWizard()}
          className="h-9 px-4 rounded-lg bg-[#0F5C4D] hover:bg-[#0B4A3E] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          New workflow wizard
        </button>
      </div>

      {/* Quick preset launch strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {PRESET_TEMPLATES.slice(0, 3).map((preset) => (
          <button
            key={preset.id}
            type="button"
            onClick={() => startNewWizard(preset)}
            className="text-left p-4 rounded-xl border border-[#E4E7EC] hover:border-[#0F5C4D] bg-white hover:bg-[#EAF3F1]/40 cursor-pointer space-y-1 transition-colors"
          >
            <p className="text-[11px] font-semibold text-[#0F5C4D] inline-flex items-center gap-1">
              <Sparkles className="w-3 h-3" />
              Quick template
            </p>
            <p className="text-sm font-semibold text-[#0F172A]">{preset.title}</p>
            <p className="text-[11px] text-[#64748B]">{preset.subtitle}</p>
          </button>
        ))}
      </div>

      {/* Saved workflows list */}
      <div className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden divide-y divide-[#E4E7EC]">
        {workflows.map((wf) => (
          <div key={wf.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <Workflow className="w-4 h-4 text-[#0F5C4D] shrink-0 mt-1" />
              <div className="min-w-0 space-y-0.5">
                <p className="text-sm font-semibold text-[#0F172A]">{wf.name}</p>
                <p className="text-xs text-[#64748B]">
                  When <strong>{TRIGGER_LABELS[wf.trigger].label}</strong> →{' '}
                  {wf.actions.map((a) => ACTION_LABELS[a]).join(', ')}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0 pl-7 sm:pl-0">
              <button
                type="button"
                onClick={() => toggleRuleEnabled(wf.id)}
                className={`h-7 px-2.5 rounded-full text-[11px] font-semibold cursor-pointer ${
                  wf.enabled ? 'bg-[#EAF3F1] text-[#0F5C4D]' : 'bg-[#F2F4F7] text-[#64748B]'
                }`}
              >
                {wf.enabled ? 'Active' : 'Paused'}
              </button>
              <button
                type="button"
                onClick={() => editWorkflow(wf)}
                className="p-1.5 text-[#475569] hover:text-[#0F5C4D] cursor-pointer"
                title="Edit"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => deleteRule(wf.id)}
                className="p-1.5 text-[#64748B] hover:text-[#B91C1C] cursor-pointer"
                title="Delete"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
