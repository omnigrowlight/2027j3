import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Layers,
  Link2,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
  Workflow,
} from 'lucide-react';
import { downloadTextFile, uid } from '../store/storage';
import { ShopifyWebhookSyncPanel } from './ShopifyWebhookSyncPanel';
import { StorefrontApiPanel } from './StorefrontApiPanel';
import { WooCommerceFlowPanel } from './WooCommerceFlowPanel';
import { WooSyncStatusPanel } from './WooSyncStatusPanel';
import { ZapierWebhooksPanel } from './ZapierWebhooksPanel';
import type { IntegrationEvent, OmniGrowData } from '../types/omnigrow';

type IntegrationsTab =
  | 'wizard'
  | 'embed'
  | 'shopify'
  | 'woo'
  | 'automations'
  | 'architecture';

type WizardChannel = 'wordpress' | 'shopify' | 'wix' | 'link_only';

interface IntegrationsViewProps {
  data: OmniGrowData;
  onUpdateData: (updater: (prev: OmniGrowData) => OmniGrowData) => void;
  onNotify: (msg: string) => void;
}

const SYSTEM_ROLES = [
  { system: 'WordPress', job: 'Public website: pages, pricing, news, enquiry & enrolment forms ([omnigrow_enquiry])' },
  { system: 'WooCommerce', job: 'Online checkout for once-off items (uniforms, books, deposits, salon products, paid Moodle courses, SaaS subscriptions)' },
  { system: 'OmniGrow', job: 'Master record for contacts, bookings, fees, balances, payables, credit notes, and roles' },
  { system: 'Moodle', job: 'Courses, lessons, and learning delivery (no duplicate fee accounting)' },
  { system: 'n8n', job: 'Event bridge passing signed webhooks between OmniGrow, Moodle, WooCommerce, and accounting' },
];

const N8N_EVENT_MAP = [
  { event: 'Learner enrolled', action: 'Create or update Moodle user (core_user_create_users, core_user_update_users)' },
  { event: 'Class assigned', action: 'Enrol learner in course (enrol_manual_enrol_users)' },
  { event: 'Learner leaves', action: 'Suspend user or remove enrolment (manual review recommended)' },
  { event: 'Invoice overdue', action: 'Draft reminder message for bursar to approve before sending' },
  { event: 'Payment confirmed', action: 'Send receipt and sync to accounting system' },
];

const SAFEGUARDS = [
  'Sign webhooks with HMAC and attach a unique eventId so retries never create duplicate users or payments.',
  'Use a restricted Moodle service account and token; send only the minimum learner fields Moodle needs.',
  'Keep API keys on the WordPress server — never expose tokens in browser JavaScript.',
  'Keep balances, invoices, and permissions inside OmniGrow, not inside n8n workflows.',
  'Do not auto-suspend a learner’s Moodle access over unpaid fees — schools must decide within legal obligations.',
  'Check n8n’s commercial license before embedding it inside a hosted product you sell.',
];

export const IntegrationsView: React.FC<IntegrationsViewProps> = ({
  data,
  onUpdateData,
  onNotify,
}) => {
  const { settings } = data;
  const isSchool = settings.sector === 'school';
  const events = data.integrationEvents ?? [];
  const [activeTab, setActiveTab] = useState<IntegrationsTab>('wizard');
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(1);
  const [wizardChannel, setWizardChannel] = useState<WizardChannel>('wordpress');
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [embedPlatform, setEmbedPlatform] = useState<'wordpress' | 'shopify' | 'wix'>('wordpress');
  const originBase = `${window.location.origin}${window.location.pathname}`;
  const checkoutUrl = `${originBase}#/checkout/${settings.slug}`;
  const portalUrl = `${originBase}#/portal/customer?tenant=${encodeURIComponent(settings.slug)}`;
  const enquiryUrl = `${originBase}#/intake/${settings.slug}`;
  const embedSnippet =
    embedPlatform === 'wordpress'
      ? `<!-- Paste into a WordPress Custom HTML block or use [omnigrow_checkout] -->\n<iframe src="${checkoutUrl}" width="100%" height="920" style="border:0;border-radius:12px;" title="${settings.businessName} Checkout"></iframe>`
      : embedPlatform === 'shopify'
      ? `<!-- Paste into a Shopify Custom Liquid section -->\n<div style="width:100%;max-width:1040px;margin:0 auto;">\n  <iframe src="${checkoutUrl}" width="100%" height="920" style="border:0;border-radius:12px;" loading="lazy" title="${settings.businessName} Checkout"></iframe>\n</div>`
      : `<!-- Wix: Add Elements → Embed Code → Embed HTML -->\n<iframe src="${checkoutUrl}" width="100%" height="920" frameborder="0" style="border:0;width:100%;" title="${settings.businessName} Checkout"></iframe>`;
  const copyText = (value: string, label: string) => {
    navigator.clipboard?.writeText(value).catch(() => {});
    onNotify(`Copied ${label}.`);
  };

  const enqueueSampleEvent = (
    eventType: IntegrationEvent['eventType'],
    summary: string,
    targetAction: string,
    payload: Record<string, string | number | boolean | undefined>
  ) => {
    const evt: IntegrationEvent = {
      id: uid('evt'),
      eventType,
      summary,
      targetAction,
      payload,
      status: 'queued',
      createdAt: new Date().toISOString(),
    };
    onUpdateData((prev) => ({
      ...prev,
      integrationEvents: [evt, ...(prev.integrationEvents ?? [])].slice(0, 30),
    }));
    setSelectedEventId(evt.id);
    onNotify(`Queued webhook payload: ${eventType} (${evt.id}).`);
  };

  const downloadN8nStarter = () => {
    const workflow = {
      name: `OmniGrow — Learner Enrolled to Moodle (${settings.businessName})`,
      nodes: [
        {
          id: '1',
          name: 'OmniGrow Webhook',
          type: 'n8n-nodes-base.webhook',
          typeVersion: 2,
          position: [240, 300],
          parameters: {
            httpMethod: 'POST',
            path: 'omnigrow-learner-enrolled',
            options: {},
          },
        },
        {
          id: '2',
          name: 'Check Event ID (Idempotency)',
          type: 'n8n-nodes-base.code',
          typeVersion: 2,
          position: [480, 300],
          parameters: {
            jsCode:
              '// Verify X-OmniGrow-Signature HMAC and skip duplicate eventId before calling Moodle.\nreturn $input.all();',
          },
        },
        {
          id: '3',
          name: 'Moodle Create User',
          type: 'n8n-nodes-base.httpRequest',
          typeVersion: 4,
          position: [720, 300],
          parameters: {
            method: 'POST',
            url: 'https://YOUR-MOODLE-SITE/webservice/rest/server.php',
            sendQuery: true,
            queryParameters: {
              parameters: [
                { name: 'wstoken', value: '={{ $env.MOODLE_SERVICE_TOKEN }}' },
                { name: 'wsfunction', value: 'core_user_create_users' },
                { name: 'moodlewsrestformat', value: 'json' },
              ],
            },
          },
        },
      ],
      connections: {
        'OmniGrow Webhook': {
          main: [[{ node: 'Check Event ID (Idempotency)', type: 'main', index: 0 }]],
        },
        'Check Event ID (Idempotency)': {
          main: [[{ node: 'Moodle Create User', type: 'main', index: 0 }]],
        },
      },
    };
    downloadTextFile(
      'omnigrow-n8n-moodle-starter.json',
      JSON.stringify(workflow, null, 2),
      'application/json;charset=utf-8;'
    );
    onNotify('Downloaded n8n Moodle starter workflow JSON.');
  };

  const selectedEvent = events.find((e) => e.id === selectedEventId) ?? events[0] ?? null;

  const subMenuTabs: { id: IntegrationsTab; label: string; badge?: string }[] = [
    { id: 'wizard', label: 'Setup wizard' },
    { id: 'embed', label: 'Links & embed' },
    { id: 'shopify', label: 'Shopify & Wix' },
    { id: 'woo', label: 'WordPress & Woo' },
    {
      id: 'automations',
      label: isSchool ? 'n8n & Moodle' : 'Automations & events',
      badge: events.length > 0 ? String(events.length) : undefined,
    },
    { id: 'architecture', label: 'How it fits together' },
  ];

  const wizardSnippet =
    wizardChannel === 'wordpress'
      ? `<!-- Paste into a WordPress Custom HTML block or use [omnigrow_checkout] -->\n<iframe src="${checkoutUrl}" width="100%" height="920" style="border:0;border-radius:12px;" title="${settings.businessName} Checkout"></iframe>`
      : wizardChannel === 'shopify'
      ? `<!-- Paste into a Shopify Custom Liquid section -->\n<div style="width:100%;max-width:1040px;margin:0 auto;">\n  <iframe src="${checkoutUrl}" width="100%" height="920" style="border:0;border-radius:12px;" loading="lazy" title="${settings.businessName} Checkout"></iframe>\n</div>`
      : wizardChannel === 'wix'
      ? `<!-- Wix: Add Elements → Embed Code → Embed HTML -->\n<iframe src="${checkoutUrl}" width="100%" height="920" frameborder="0" style="border:0;width:100%;" title="${settings.businessName} Checkout"></iframe>`
      : checkoutUrl;

  const channelOptions: {
    id: WizardChannel;
    title: string;
    desc: string;
    icon: React.FC<{ className?: string }>;
  }[] = [
    {
      id: 'wordpress',
      title: 'WordPress / WooCommerce',
      desc: 'Add a shortcode or paste a block on your site.',
      icon: Globe,
    },
    {
      id: 'shopify',
      title: 'Shopify',
      desc: 'Keep selling on Shopify while OmniGrow handles deposits & CRM.',
      icon: ShoppingBag,
    },
    {
      id: 'wix',
      title: 'Wix',
      desc: 'Drop an embed box into any Wix page in two clicks.',
      icon: Store,
    },
    {
      id: 'link_only',
      title: 'Just share a link',
      desc: 'No website needed — send on WhatsApp, Instagram, or QR code.',
      icon: Link2,
    },
  ];

  const nextChannelTab: IntegrationsTab =
    wizardChannel === 'shopify'
      ? 'shopify'
      : wizardChannel === 'wordpress'
      ? 'woo'
      : wizardChannel === 'wix'
      ? 'shopify'
      : 'embed';

  return (
    <div className="space-y-6">
      {/* Compact Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs text-[#64748B]">
            {isSchool
              ? 'WordPress · WooCommerce · Moodle · n8n'
              : 'WordPress · Shopify · Wix · WooCommerce'}
          </p>
          <h1 className="font-display text-2xl md:text-3xl font-semibold tracking-tight text-[#0F172A]">
            Integrations &amp; events
          </h1>
          <p className="text-sm text-[#475569]">
            Connect your website or storefront step by step — no developer needed for basic links.
          </p>
        </div>
        {isSchool && (
          <button
            type="button"
            onClick={downloadN8nStarter}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B4A3E] rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            n8n Moodle workflow JSON
          </button>
        )}
      </div>

      {/* Shopify-style Sub-Menu Bar */}
      <nav
        aria-label="Integrations sections"
        className="flex items-center gap-1 border-b border-[#E4E7EC] overflow-x-auto"
      >
        {subMenuTabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-2.5 text-xs font-semibold whitespace-nowrap border-b-2 transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                isActive
                  ? 'border-[#0F5C4D] text-[#0F5C4D]'
                  : 'border-transparent text-[#64748B] hover:text-[#0F172A] hover:border-[#CBD5E1]'
              }`}
            >
              {tab.label}
              {tab.badge && (
                <span className="px-1.5 py-0.5 text-[10px] font-mono-num rounded bg-[#EAF3F1] text-[#0F5C4D]">
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* TAB 1: Self-Guided Quick Connect Wizard */}
      {activeTab === 'wizard' && (
        <section className="bg-white border border-[#E4E7EC] rounded-xl p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#E4E7EC]">
            <div>
              <p className="text-xs font-semibold text-[#0F5C4D] inline-flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                Guided setup · Step {wizardStep} of 3
              </p>
              <h2 className="font-display text-lg font-semibold text-[#0F172A] mt-1">
                {wizardStep === 1
                  ? 'Where do your customers find you?'
                  : wizardStep === 2
                  ? 'Copy your ready-made link or embed code'
                  : 'Run a quick test & go live'}
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                {wizardStep === 1
                  ? 'Pick one option below and we will give you the exact snippet — no guessing.'
                  : wizardStep === 2
                  ? 'Paste this once into your website, or share the link straight on WhatsApp.'
                  : 'Test that events land cleanly, then open the full settings tab only if you need sync.'}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {[1, 2, 3].map((step) => (
                <button
                  key={step}
                  type="button"
                  onClick={() => setWizardStep(step as 1 | 2 | 3)}
                  className={`w-8 h-8 rounded-lg text-xs font-semibold font-mono-num border cursor-pointer transition-colors ${
                    wizardStep === step
                      ? 'bg-[#0F5C4D] border-[#0F5C4D] text-white'
                      : wizardStep > step
                      ? 'bg-[#EAF3F1] border-[#C6DDD7] text-[#0F5C4D]'
                      : 'bg-white border-[#E4E7EC] text-[#64748B]'
                  }`}
                >
                  {wizardStep > step ? <Check className="w-3.5 h-3.5 mx-auto" /> : step}
                </button>
              ))}
            </div>
          </div>

          {wizardStep === 1 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {channelOptions.map((opt) => {
                const Icon = opt.icon;
                const selected = wizardChannel === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setWizardChannel(opt.id);
                      if (opt.id !== 'link_only') setEmbedPlatform(opt.id);
                    }}
                    className={`p-4 rounded-xl border text-left transition-colors cursor-pointer flex items-start gap-3 ${
                      selected
                        ? 'border-[#0F5C4D] bg-[#EAF3F1]/45'
                        : 'border-[#E4E7EC] bg-white hover:border-[#CBD5E1]'
                    }`}
                  >
                    <div
                      className={`p-2 rounded-lg shrink-0 ${
                        selected ? 'bg-[#0F5C4D] text-white' : 'bg-[#F2F4F7] text-[#475569]'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="space-y-0.5 min-w-0">
                      <p className="text-sm font-semibold text-[#0F172A]">{opt.title}</p>
                      <p className="text-xs text-[#64748B] leading-relaxed">{opt.desc}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {wizardStep === 2 && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E4E7EC] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#0F172A]">
                    Your direct checkout &amp; booking link
                  </p>
                  <p className="text-xs font-mono-num text-[#475569] truncate mt-0.5">
                    {checkoutUrl}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => copyText(checkoutUrl, 'checkout link')}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B4A3E] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copy link
                  </button>
                  <a
                    href={checkoutUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 text-xs font-medium text-[#0F172A] bg-white border border-[#E4E7EC] hover:border-[#0F5C4D] rounded-lg inline-flex items-center gap-1"
                  >
                    Preview
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>

              {wizardChannel !== 'link_only' && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#334155]">
                      {wizardChannel === 'wordpress'
                        ? 'Paste inside a WordPress Custom HTML block'
                        : wizardChannel === 'shopify'
                        ? 'Paste inside a Shopify Custom Liquid section'
                        : 'Paste inside Wix → Add Elements → Embed HTML'}
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText(wizardSnippet, `${wizardChannel} embed snippet`)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F5C4D] hover:underline cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      Copy code
                    </button>
                  </div>
                  <pre className="p-3.5 rounded-lg bg-[#0F172A] text-[#E2E8F0] text-[11px] font-mono overflow-x-auto leading-relaxed">
                    {wizardSnippet}
                  </pre>
                </div>
              )}

              <p className="text-xs text-[#475569] bg-[#EAF3F1]/60 border border-[#C6DDD7] rounded-lg px-4 py-3">
                Tip: Share the <strong>Customer Portal</strong> or <strong>Enquiry Form</strong> links anytime from the{' '}
                <button
                  type="button"
                  onClick={() => setActiveTab('embed')}
                  className="font-semibold text-[#0F5C4D] underline cursor-pointer"
                >
                  Links &amp; embed
                </button>{' '}
                tab.
              </p>
            </div>
          )}

          {wizardStep === 3 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E4E7EC] space-y-3">
                <p className="text-xs font-semibold text-[#0F172A] inline-flex items-center gap-1.5">
                  <Workflow className="w-3.5 h-3.5 text-[#0F5C4D]" />
                  Optional: Send a test event
                </p>
                <p className="text-xs text-[#64748B] leading-relaxed">
                  Click below to create a sample payload in your event log so you can check how orders and enquiries look before going live.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      enqueueSampleEvent(
                        'wp.enquiry_received',
                        'Test enquiry received',
                        'OmniGrow API → create CRM lead',
                        {
                          tenantSlug: settings.slug,
                          name: 'Thabo Moyo',
                          phone: settings.country === 'UG' ? '+256772555091' : '+27825550191',
                          source: wizardChannel,
                        }
                      );
                      setActiveTab('automations');
                    }}
                    className="px-3 py-2 text-xs font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B4A3E] rounded-lg cursor-pointer"
                  >
                    Test &amp; view event log
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('embed')}
                    className="px-3 py-2 text-xs font-medium text-[#0F172A] bg-white border border-[#E4E7EC] hover:border-[#0F5C4D] rounded-lg cursor-pointer"
                  >
                    See all share links
                  </button>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#EAF3F1]/55 border border-[#C6DDD7] space-y-3">
                <p className="text-xs font-semibold text-[#0F5C4D] inline-flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5" />
                  Need deeper sync or webhooks?
                </p>
                <p className="text-xs text-[#334155] leading-relaxed">
                  Open the dedicated tab for your chosen platform to configure automatic order sync, product pushes, or Zapier/n8n automations.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab(nextChannelTab)}
                    className="px-3 py-2 text-xs font-semibold text-[#0F5C4D] bg-white border border-[#0F5C4D]/40 hover:bg-[#EAF3F1] rounded-lg cursor-pointer"
                  >
                    Open{' '}
                    {nextChannelTab === 'shopify'
                      ? 'Shopify & Wix'
                      : nextChannelTab === 'woo'
                      ? 'WordPress & Woo'
                      : 'Links & embed'}{' '}
                    settings →
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('automations')}
                    className="px-3 py-2 text-xs font-medium text-[#0F172A] bg-white border border-[#E4E7EC] hover:border-[#0F5C4D] rounded-lg cursor-pointer"
                  >
                    Automations
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Wizard Footer Navigation */}
          <div className="flex items-center justify-between pt-4 border-t border-[#E4E7EC]">
            <button
              type="button"
              disabled={wizardStep === 1}
              onClick={() => setWizardStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3) : 1))}
              className="px-3.5 py-2 text-xs font-medium text-[#475569] border border-[#E4E7EC] hover:border-[#CBD5E1] disabled:opacity-40 rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back
            </button>
            {wizardStep < 3 ? (
              <button
                type="button"
                onClick={() => setWizardStep((s) => (s < 3 ? ((s + 1) as 1 | 2 | 3) : 3))}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B4A3E] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                Next step
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setActiveTab(nextChannelTab)}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B4A3E] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                Finish &amp; open channel
                <Check className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </section>
      )}

      {/* TAB 2: Links & Embed Codes */}
      {activeTab === 'embed' && (
        <section className="bg-white border border-[#E4E7EC] rounded-xl p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A]">
                Shareable links &amp; website embed code
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Copy any direct link for WhatsApp or drop the embed snippet into WordPress, Shopify, or Wix.
              </p>
            </div>
            <div className="flex gap-1 p-1 bg-[#F2F4F7] rounded-lg shrink-0">
              {(
                [
                  ['wordpress', 'WordPress'],
                  ['shopify', 'Shopify'],
                  ['wix', 'Wix'],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setEmbedPlatform(k)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                    embedPlatform === k ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#64748B]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-3">
            {[
              { label: 'One-page checkout', url: checkoutUrl, hint: 'Services, packages & deposits in 1 screen' },
              { label: 'Customer portal', url: portalUrl, hint: 'Self-service logins, orders & 6-digit code' },
              { label: 'Live availability form', url: enquiryUrl, hint: 'Room/slot requests straight into CRM' },
            ].map((item) => (
              <div key={item.label} className="p-3.5 rounded-xl bg-[#F7F8FA] border border-[#E4E7EC] space-y-2">
                <div>
                  <p className="text-xs font-semibold text-[#0F172A]">{item.label}</p>
                  <p className="text-[11px] text-[#64748B]">{item.hint}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => copyText(item.url, item.label)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium bg-white border border-[#E4E7EC] hover:border-[#0F5C4D] rounded-lg cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    Copy link
                  </button>
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-[#0F5C4D] bg-[#EAF3F1] hover:bg-[#DCECE8] rounded-lg"
                  >
                    Open
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#334155]">
                {embedPlatform === 'wordpress'
                  ? 'WordPress Gutenberg / HTML embed snippet'
                  : embedPlatform === 'shopify'
                  ? 'Shopify Custom Liquid embed snippet'
                  : 'Wix Embed HTML snippet'}
              </span>
              <button
                type="button"
                onClick={() => copyText(embedSnippet, `${embedPlatform} embed snippet`)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F5C4D] hover:underline cursor-pointer"
              >
                <Copy className="w-3 h-3" />
                Copy code
              </button>
            </div>
            <pre className="p-3 rounded-lg bg-[#0F172A] text-[#E2E8F0] text-[11px] font-mono overflow-x-auto leading-relaxed">
              {embedSnippet}
            </pre>
          </div>
        </section>
      )}

      {/* TAB 3: Shopify & Wix */}
      {activeTab === 'shopify' && (
        <div className="space-y-6">
          <section className="bg-[#EAF3F1] border border-[#C6DDD7] rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-[#0F5C4D]">
                The local operations layer behind your storefronts
              </p>
              <p className="text-xs text-[#334155] leading-relaxed">
                Keep selling on Shopify, Wix, WooCommerce, or TikTok — when an order starts anywhere, OmniGrow handles deposits &amp; lay-by, Mobile Money, pin or pickup delivery, follow-up, and CRM.
              </p>
            </div>
            <span className="text-[11px] font-medium text-[#0F5C4D] shrink-0">
              Deposit / Lay-by · MoMo · Pickup
            </span>
          </section>

          <ShopifyWebhookSyncPanel tenantSlug={settings.slug} onNotify={onNotify} />
          <StorefrontApiPanel tenantSlug={settings.slug} onNotify={onNotify} />
        </div>
      )}

      {/* TAB 4: WordPress & WooCommerce */}
      {activeTab === 'woo' && (
        <div className="space-y-6">
          <WooCommerceFlowPanel
            data={data}
            onNotify={onNotify}
            onSimulateOrder={(item, amount, sku, action) =>
              enqueueSampleEvent('woo.order_paid', `WooCommerce paid: ${item}`, action, {
                tenantSlug: settings.slug,
                orderId: `WC-${Math.floor(1000 + Math.random() * 9000)}`,
                sku,
                item,
                amount,
                currency: settings.country === 'UG' ? 'UGX' : 'ZAR',
                signatureVerified: true,
              })
            }
          />
          <WooSyncStatusPanel data={data} onNotify={onNotify} />

          <section className="bg-white border border-[#E4E7EC] rounded-xl p-6 space-y-3">
            <h2 className="font-display text-base font-semibold text-[#0F172A]">
              WordPress shortcode &amp; security note
            </h2>
            <p className="text-xs text-[#475569] leading-relaxed">
              Use the <span className="font-mono text-[#0F172A]">[omnigrow_enquiry]</span> shortcode on
              your WordPress site so enquiries submit server-side to your OmniGrow API with the API token
              kept off the browser. WooCommerce can take payment for an invoice, uniform, deposit, or course and post a signed webhook back to OmniGrow once paid.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() =>
                  enqueueSampleEvent(
                    'wp.enquiry_received',
                    'WordPress [omnigrow_enquiry] submission',
                    'OmniGrow API → create CRM lead',
                    {
                      tenantSlug: settings.slug,
                      name: 'Thabo Moyo',
                      phone: settings.country === 'UG' ? '+256772555091' : '+27825550191',
                      source: 'wordpress_shortcode',
                    }
                  )
                }
                className="px-3 py-2 text-xs font-medium text-[#0F172A] bg-[#F7F8FA] hover:bg-[#EAF3F1] border border-[#E4E7EC] rounded-lg cursor-pointer"
              >
                Simulate: WordPress enquiry form
              </button>
              <button
                type="button"
                onClick={() =>
                  enqueueSampleEvent(
                    'woo.order_paid',
                    'WooCommerce paid order webhook',
                    'OmniGrow → mark invoice/order paid once',
                    {
                      tenantSlug: settings.slug,
                      orderId: `WC-${Math.floor(1000 + Math.random() * 9000)}`,
                      item: 'Term 1 Uniform Pack',
                      amount: settings.country === 'UG' ? 180000 : 850,
                      currency: settings.country === 'UG' ? 'UGX' : 'ZAR',
                      signatureVerified: true,
                    }
                  )
                }
                className="px-3 py-2 text-xs font-medium text-[#0F172A] bg-[#F7F8FA] hover:bg-[#EAF3F1] border border-[#E4E7EC] rounded-lg cursor-pointer"
              >
                Simulate: WooCommerce paid order
              </button>
            </div>
          </section>
        </div>
      )}

      {/* TAB 5: Automations, n8n, Moodle & Event Outbox */}
      {activeTab === 'automations' && (
        <div className="space-y-6">
          <ZapierWebhooksPanel tenantSlug={settings.slug} onNotify={onNotify} />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <section className="lg:col-span-7 bg-white border border-[#E4E7EC] rounded-xl p-6 space-y-4">
              <h2 className="font-display text-lg font-semibold text-[#0F172A]">
                {isSchool ? 'n8n & Moodle event map' : 'n8n automation event map'}
              </h2>
              <div className="divide-y divide-[#E4E7EC]">
                {(isSchool
                  ? N8N_EVENT_MAP
                  : [
                      { event: 'Booking deposit paid', action: 'Confirm stylist slot and send WhatsApp receipt' },
                      { event: 'Chair rent paid', action: 'Log ChairRentPayment and notify salon owner' },
                      { event: 'Waiver completed', action: 'Mark DocuSeal consent signed on client profile' },
                      { event: 'Retail order paid', action: 'Attach WooCommerce receipt to client history' },
                    ]
                ).map((row) => (
                  <div key={row.event} className="py-3 flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 text-sm">
                    <span className="font-medium text-[#0F172A] shrink-0">{row.event}</span>
                    <span className="text-xs text-[#64748B] sm:text-right">{row.action}</span>
                  </div>
                ))}
              </div>
              <div className="pt-3 border-t border-[#E4E7EC] space-y-2">
                <p className="text-xs font-semibold text-[#0F172A] inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#0F5C4D]" />
                  Required safeguards before going live
                </p>
                <ul className="space-y-1.5 text-xs text-[#475569]">
                  {SAFEGUARDS.map((s) => (
                    <li key={s}>• {s}</li>
                  ))}
                </ul>
              </div>
            </section>

            <section className="lg:col-span-5 bg-white border border-[#E4E7EC] rounded-xl p-6 space-y-4">
              <h2 className="font-display text-base font-semibold text-[#0F172A]">
                Test sample event payloads
              </h2>
              <p className="text-xs text-[#64748B] leading-relaxed">
                Queue a realistic signed webhook payload below to inspect the exact JSON your automation receives.
              </p>
              <div className="flex flex-col gap-2">
                {isSchool && (
                  <button
                    type="button"
                    onClick={() =>
                      enqueueSampleEvent(
                        'learner.enrolled',
                        'Learner enrolled → create Moodle user',
                        'n8n → core_user_create_users',
                        {
                          tenantSlug: settings.slug,
                          learnerName: 'Amahle Ndlovu',
                          grade: 'Grade 4 - A',
                          country: settings.country,
                        }
                      )
                    }
                    className="px-3 py-2 text-xs font-medium text-left text-[#0F172A] bg-[#F7F8FA] hover:bg-[#EAF3F1] border border-[#E4E7EC] rounded-lg cursor-pointer"
                  >
                    Simulate: Learner enrolled (Moodle)
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    enqueueSampleEvent(
                      'wp.enquiry_received',
                      'WordPress [omnigrow_enquiry] submission',
                      'OmniGrow API → create CRM lead',
                      {
                        tenantSlug: settings.slug,
                        name: 'Thabo Moyo',
                        phone: settings.country === 'UG' ? '+256772555091' : '+27825550191',
                        source: 'wordpress_shortcode',
                      }
                    )
                  }
                  className="px-3 py-2 text-xs font-medium text-left text-[#0F172A] bg-[#F7F8FA] hover:bg-[#EAF3F1] border border-[#E4E7EC] rounded-lg cursor-pointer"
                >
                  Simulate: WordPress enquiry form
                </button>
                <button
                  type="button"
                  onClick={() =>
                    enqueueSampleEvent(
                      'woo.order_paid',
                      'WooCommerce paid order webhook',
                      'OmniGrow → mark invoice/order paid once',
                      {
                        tenantSlug: settings.slug,
                        orderId: `WC-${Math.floor(1000 + Math.random() * 9000)}`,
                        item: 'Term 1 Uniform Pack',
                        amount: settings.country === 'UG' ? 180000 : 850,
                        currency: settings.country === 'UG' ? 'UGX' : 'ZAR',
                        signatureVerified: true,
                      }
                    )
                  }
                  className="px-3 py-2 text-xs font-medium text-left text-[#0F172A] bg-[#F7F8FA] hover:bg-[#EAF3F1] border border-[#E4E7EC] rounded-lg cursor-pointer"
                >
                  Simulate: WooCommerce paid order
                </button>
              </div>
            </section>
          </div>

          {events.length > 0 && (
            <section className="bg-white border border-[#E4E7EC] rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-display text-lg font-semibold text-[#0F172A]">
                  Event outbox preview ({events.length})
                </h2>
                {selectedEvent && (
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard
                        ?.writeText(JSON.stringify(selectedEvent, null, 2))
                        .catch(() => {});
                      onNotify('Copied webhook JSON payload.');
                    }}
                    className="px-3 py-1.5 text-xs font-medium text-[#0F172A] border border-[#E4E7EC] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5 text-[#64748B]" />
                    Copy payload
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-5 divide-y divide-[#E4E7EC] border border-[#E4E7EC] rounded-lg overflow-hidden">
                  {events.map((evt) => (
                    <button
                      key={evt.id}
                      type="button"
                      onClick={() => setSelectedEventId(evt.id)}
                      className={`w-full text-left p-3 text-xs cursor-pointer transition-colors ${
                        selectedEvent?.id === evt.id ? 'bg-[#EAF3F1]' : 'bg-white hover:bg-[#F7F8FA]'
                      }`}
                    >
                      <div className="font-mono-num font-semibold text-[#0F172A]">{evt.eventType}</div>
                      <div className="text-[#475569] mt-0.5">{evt.summary}</div>
                      <div className="text-[11px] text-[#94A3B8] font-mono-num mt-0.5">
                        idempotency: {evt.id}
                      </div>
                    </button>
                  ))}
                </div>
                <pre className="lg:col-span-7 bg-[#0F172A] text-[#E2E8F0] p-4 rounded-lg text-xs font-mono overflow-x-auto leading-relaxed">
                  {selectedEvent ? JSON.stringify(selectedEvent, null, 2) : ''}
                </pre>
              </div>
            </section>
          )}
        </div>
      )}

      {/* TAB 6: Simple System Responsibility Matrix */}
      {activeTab === 'architecture' && (
        <section className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E4E7EC]">
            <h2 className="text-sm font-semibold text-[#0F172A]">One job per system</h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Keeping responsibilities clear prevents double-counted payments or conflicting customer records.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse min-w-[600px]">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E4E7EC] text-left text-xs font-medium text-[#64748B]">
                  <th className="py-3 px-5 w-44">System</th>
                  <th className="py-3 px-5">Single responsibility</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E7EC]">
                {SYSTEM_ROLES.filter((row) => isSchool || row.system !== 'Moodle').map((row) => (
                  <tr key={row.system}>
                    <td className="py-3.5 px-5 font-semibold text-[#0F172A]">{row.system}</td>
                    <td className="py-3.5 px-5 text-[#475569]">{row.job}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
