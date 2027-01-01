import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  Globe,
  Link2,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { COUNTRY_PROFILES } from '../data/countryConfig';
import { createDefaultBillingEngine } from '../data/enginesConfig';
import type { GlobalPaymentMethod } from '../types/engines';
import type { CountryCode, OmniGrowData, WorkspaceTab } from '../types/omnigrow';
import { PaymentEngineView } from './PaymentEngineView';
import { PaystackPayoutPanel } from './PaystackPayoutPanel';
import { VertoEmbeddedFinanceView } from './VertoEmbeddedFinanceView';
import { PaymentsSetupWizard } from './wizards/PaymentsSetupWizard';

type PaymentHubTab = 'wizard' | 'gateways' | 'checkout' | 'cards';

interface PaymentGatewaysHubProps {
  data: OmniGrowData;
  tenantId?: string;
  onUpdateData: (updater: (prev: OmniGrowData) => OmniGrowData) => void;
  onNavigate: (tab: WorkspaceTab) => void;
  onNotify: (msg: string) => void;
}

export const PaymentGatewaysHub: React.FC<PaymentGatewaysHubProps> = ({
  data,
  tenantId,
  onUpdateData,
  onNavigate,
  onNotify,
}) => {
  const { settings } = data;
  const profile = COUNTRY_PROFILES[settings.country];
  const billingState = useMemo(
    () =>
      data.billingEngine ??
      createDefaultBillingEngine(settings.businessName, settings.sector, settings.country),
    [data.billingEngine, settings.businessName, settings.sector, settings.country]
  );

  const hasBank = Boolean(
    settings.payments.bankName ||
      settings.payments.accountNumber ||
      settings.payments.paystackSplit?.accountNumber
  );
  const hasMoMo = Boolean(settings.payments.mobileMoneyNumber);
  const activeGatewayCount = profile.gatewayLabels.filter(
    (g) => settings.payments.gatewayStatus[g.key]
  ).length;

  const isConfigured = hasBank || hasMoMo || activeGatewayCount > 0;
  const [tab, setTab] = useState<PaymentHubTab>(isConfigured ? 'gateways' : 'wizard');

  const switchCountry = (next: CountryCode) => {
    if (next === settings.country) return;
    const nextProfile = COUNTRY_PROFILES[next];
    onUpdateData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        country: next,
        payments: {
          ...prev.settings.payments,
          mobileMoneyProvider: next === 'UG' ? 'MTN MoMo / Airtel Money' : '',
        },
      },
    }));
    onNotify(`Updated payment region to ${nextProfile.label} (${nextProfile.currencyCode}).`);
  };

  const handleSyncInvoicePayment = (
    invoiceId: string,
    amount: number,
    method: GlobalPaymentMethod,
    reference: string,
    note: string
  ) => {
    onUpdateData((prev) => {
      const current =
        prev.billingEngine ??
        createDefaultBillingEngine(
          prev.settings.businessName,
          prev.settings.sector,
          prev.settings.country
        );
      return {
        ...prev,
        billingEngine: {
          ...current,
          invoices: current.invoices.map((inv) => {
            if (inv.id !== invoiceId) return inv;
            const nextPaid = Math.min(inv.total, (inv.amountPaid || 0) + amount);
            return {
              ...inv,
              amountPaid: nextPaid,
              status: nextPaid >= inv.total ? 'paid' : 'partial',
              payments: [
                ...(inv.payments ?? []),
                {
                  id: `pay-${Date.now().toString(36)}`,
                  paidAt: new Date().toISOString().slice(0, 10),
                  amount,
                  currency: inv.currency,
                  method,
                  reference,
                  note,
                },
              ],
            };
          }),
        },
      };
    });
    onNotify(`Recorded payment (${reference}) on invoice.`);
  };

  const tabs: Array<{
    id: PaymentHubTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'wizard', label: 'Setup wizard', icon: Sparkles },
    { id: 'gateways', label: 'Gateways & payouts', icon: CreditCard },
    { id: 'checkout', label: 'Checkout & links', icon: Link2 },
    { id: 'cards', label: 'Cards & transfers', icon: Wallet },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs text-[#64748B]">Standalone module · All payment rails in one place</p>
          <h1 className="font-display text-2xl md:text-3xl font-semibold tracking-tight text-[#0F172A]">
            Payment gateways
          </h1>
          <p className="text-sm text-[#475569] max-w-2xl">
            Configure bank EFT, Mobile Money, Paystack split payouts, Flutterwave, online checkout links, and Verto cards from one guided workspace.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => {
              window.location.hash = `#/shop/${encodeURIComponent(settings.slug)}`;
            }}
            className="h-9 px-3.5 rounded-lg border border-[#D0D5DD] bg-white hover:border-[#0F172A] text-[#0F172A] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            Open shop &amp; cart
          </button>
          <button
            type="button"
            onClick={() => setTab('wizard')}
            className="h-9 px-4 rounded-lg bg-[#0F5C4D] hover:bg-[#0B4A3E] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Run setup wizard
          </button>
        </div>
      </div>

      {/* Readiness strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-[#E4E7EC] bg-white p-3.5">
          <p className="text-[11px] font-medium text-[#64748B] flex items-center gap-1">
            <Globe className="w-3.5 h-3.5" />
            Region &amp; currency
          </p>
          <p className="mt-1 text-sm font-semibold text-[#0F172A]">
            {profile.label} ({profile.currencyCode})
          </p>
        </div>
        <div className="rounded-xl border border-[#E4E7EC] bg-white p-3.5">
          <p className="text-[11px] font-medium text-[#64748B] flex items-center gap-1">
            <Wallet className="w-3.5 h-3.5" />
            Payout account
          </p>
          <p className="mt-1 text-sm font-semibold text-[#0F172A]">
            {hasBank ? 'Bank / EFT ready' : hasMoMo ? 'Mobile Money ready' : 'Needs setup'}
          </p>
        </div>
        <div className="rounded-xl border border-[#E4E7EC] bg-white p-3.5">
          <p className="text-[11px] font-medium text-[#64748B] flex items-center gap-1">
            <CreditCard className="w-3.5 h-3.5" />
            Online gateways
          </p>
          <p className="mt-1 text-sm font-semibold text-[#0F172A]">
            {activeGatewayCount} connected
          </p>
        </div>
        <div className="rounded-xl border border-[#E4E7EC] bg-white p-3.5">
          <p className="text-[11px] font-medium text-[#64748B] flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5" />
            Collection mode
          </p>
          <p className="mt-1 text-sm font-semibold text-[#0F172A] flex items-center gap-1.5">
            {settings.payments.collectionMode === 'omnigrow_split'
              ? 'OmniGrow split'
              : 'Direct to merchant'}
            {isConfigured && <CheckCircle2 className="w-3.5 h-3.5 text-[#0F5C4D]" />}
          </p>
        </div>
      </div>

      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#E4E7EC] pb-2">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`h-9 px-3.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                active
                  ? 'bg-[#0F172A] text-white'
                  : 'text-[#475569] hover:bg-[#F2F4F7] hover:text-[#0F172A]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB: SETUP WIZARD */}
      {tab === 'wizard' && (
        <PaymentsSetupWizard
          data={data}
          onUpdateData={onUpdateData}
          onBackToHub={() => setTab('gateways')}
          onNavigate={onNavigate}
          onNotify={onNotify}
        />
      )}

      {/* TAB: GATEWAYS & PAYOUTS */}
      {tab === 'gateways' && (
        <div className="space-y-6">
          <div className="bg-white border border-[#E4E7EC] rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-[#0F172A]">
                  Region &amp; local gateway rails
                </h2>
                <p className="text-xs text-[#64748B]">
                  Enable EFT, cash, Mobile Money, or online gateways in one place.
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {(['ZA', 'UG'] as CountryCode[]).map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => switchCountry(code)}
                    className={`h-8 px-3 text-xs font-medium rounded-lg border cursor-pointer ${
                      settings.country === code
                        ? 'bg-[#0F5C4D] text-white border-[#0F5C4D]'
                        : 'bg-white text-[#475569] border-[#D0D5DD] hover:border-[#0F5C4D]'
                    }`}
                  >
                    {COUNTRY_PROFILES[code].label} ({COUNTRY_PROFILES[code].currencyCode})
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {profile.gatewayLabels.map((gw) => {
                const enabled = Boolean(settings.payments.gatewayStatus[gw.key]);
                return (
                  <label
                    key={gw.key}
                    className={`p-3.5 rounded-xl border flex items-start justify-between gap-3 cursor-pointer ${
                      enabled ? 'border-[#0F5C4D] bg-[#EAF3F1]/50' : 'border-[#E4E7EC] bg-[#F7F8FA]'
                    }`}
                  >
                    <div>
                      <p className="text-xs font-semibold text-[#0F172A]">{gw.name}</p>
                      <p className="text-[11px] text-[#64748B] mt-0.5">{gw.note}</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={enabled}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        onUpdateData((prev) => ({
                          ...prev,
                          settings: {
                            ...prev.settings,
                            payments: {
                              ...prev.settings.payments,
                              gatewayStatus: {
                                ...prev.settings.payments.gatewayStatus,
                                [gw.key]: checked,
                              },
                            },
                          },
                        }));
                        onNotify(`${gw.name} ${checked ? 'enabled' : 'disabled'}.`);
                      }}
                      className="mt-0.5 w-4 h-4 accent-[#0F5C4D]"
                    />
                  </label>
                );
              })}
            </div>
          </div>

          {/* Paystack Split + Flutterwave */}
          <PaystackPayoutPanel
            data={data}
            tenantId={tenantId}
            onUpdateData={onUpdateData}
            onNotify={onNotify}
          />

          {/* Direct EFT / Bank / Mobile Money */}
          <div className="bg-white border border-[#E4E7EC] rounded-xl p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-[#0F172A]">
                Direct EFT &amp; Mobile Money details
              </h3>
              <p className="text-xs text-[#64748B]">
                Shown on invoices, booking confirmations, and One-Page Checkout for 0% direct payments.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-[#475569]">Bank name</span>
                <input
                  value={settings.payments.bankName}
                  onChange={(e) =>
                    onUpdateData((prev) => ({
                      ...prev,
                      settings: {
                        ...prev.settings,
                        payments: { ...prev.settings.payments, bankName: e.target.value },
                      },
                    }))
                  }
                  placeholder={settings.country === 'UG' ? 'Stanbic Bank' : 'FNB / Standard Bank'}
                  className="w-full h-9 px-3 rounded-lg border border-[#D0D5DD] text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-[#475569]">Account holder</span>
                <input
                  value={settings.payments.accountName}
                  onChange={(e) =>
                    onUpdateData((prev) => ({
                      ...prev,
                      settings: {
                        ...prev.settings,
                        payments: { ...prev.settings.payments, accountName: e.target.value },
                      },
                    }))
                  }
                  placeholder={settings.businessName}
                  className="w-full h-9 px-3 rounded-lg border border-[#D0D5DD] text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-[#475569]">Account number</span>
                <input
                  value={settings.payments.accountNumber}
                  onChange={(e) =>
                    onUpdateData((prev) => ({
                      ...prev,
                      settings: {
                        ...prev.settings,
                        payments: { ...prev.settings.payments, accountNumber: e.target.value },
                      },
                    }))
                  }
                  placeholder="Account number"
                  className="w-full h-9 px-3 rounded-lg border border-[#D0D5DD] text-xs font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-[#475569]">Mobile Money number</span>
                <input
                  value={settings.payments.mobileMoneyNumber ?? ''}
                  onChange={(e) =>
                    onUpdateData((prev) => ({
                      ...prev,
                      settings: {
                        ...prev.settings,
                        payments: { ...prev.settings.payments, mobileMoneyNumber: e.target.value },
                      },
                    }))
                  }
                  placeholder={settings.country === 'UG' ? '+256 772 000 000' : 'Optional'}
                  className="w-full h-9 px-3 rounded-lg border border-[#D0D5DD] text-xs font-mono"
                />
              </label>
            </div>
          </div>
        </div>
      )}

      {/* TAB: CHECKOUT & PAYMENT LINKS */}
      {tab === 'checkout' && (
        <PaymentEngineView
          defaultCurrency={billingState.config.defaultCurrency}
          defaultMerchantName={billingState.config.legalEntityName || settings.businessName}
          invoices={billingState.invoices}
          onSyncPaidToInvoice={handleSyncInvoicePayment}
          onNotify={onNotify}
        />
      )}

      {/* TAB: CARDS & TRANSFERS (VERTO) */}
      {tab === 'cards' && (
        <VertoEmbeddedFinanceView
          data={data}
          onUpdateData={onUpdateData}
          onNotify={onNotify}
          onNavigate={onNavigate}
        />
      )}
    </div>
  );
};
