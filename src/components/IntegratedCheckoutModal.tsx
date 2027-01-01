import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  Gift,
  Minus,
  Plus,
  Printer,
  Search,
  Tag,
  Trash2,
  UserCheck,
  Wallet,
  X,
} from 'lucide-react';
import {
  COUNTRY_PROFILES,
  PAYMENT_METHOD_LABELS,
  formatMoney,
  resolveWorkspaceCurrency,
} from '../data/countryConfig';
import { createDefaultRewardsState } from '../data/rewardsConfig';
import { uid } from '../store/storage';
import type { TaxRegime } from '../types/engines';
import type {
  OmniGrowData,
  PaymentMethod,
  SalonBooking,
  SalonClient,
} from '../types/omnigrow';
import {
  type IntegratedCheckoutReceipt,
  type IntegratedLineItem,
  type ResolvedPromoSync,
  applyIntegratedCheckout,
  computeIntegratedCheckoutTotals,
  findLoyaltyAccount,
  getActiveMemberInfo,
  phoneMatchKey,
  resolveActiveTaxRegime,
  resolvePromoCodeSync,
  shortTaxLabel,
} from '../utils/checkoutSync';
import { stockProblem } from '../utils/inventory';

export interface IntegratedCheckoutModalProps {
  open: boolean;
  onClose: () => void;
  data: OmniGrowData;
  onUpdateData: (updater: (prev: OmniGrowData) => OmniGrowData) => void;
  onNotify: (msg: string) => void;
  onOpenInvoices?: () => void;
  initialBooking?: SalonBooking | null;
  initialClientId?: string;
  initialItems?: IntegratedLineItem[];
}

type TipPreset = 'none' | '5' | '10' | '15' | '20' | 'custom';

export const IntegratedCheckoutModal: React.FC<IntegratedCheckoutModalProps> = ({
  open,
  onClose,
  data,
  onUpdateData,
  onNotify,
  onOpenInvoices,
  initialBooking,
  initialClientId,
  initialItems,
}) => {
  const country = data.settings.country;
  const profile = COUNTRY_PROFILES[country];
  const currency = resolveWorkspaceCurrency(
    data.settings,
    data.billingEngine?.config?.defaultCurrency
  );
  const rewards = useMemo(() => data.rewards ?? createDefaultRewardsState(data), [data]);
  const defaultTaxRegime = useMemo(() => resolveActiveTaxRegime(data), [data]);
  const availableTaxRegimes: TaxRegime[] = useMemo(() => {
    const list = data.billingEngine?.config?.taxRegimes ?? [];
    if (list.length > 0) return list;
    return [
      defaultTaxRegime,
      {
        id: 'exempt',
        label: 'Tax-exempt (0%)',
        country: 'Global',
        ratePercent: 0,
        mode: 'exclusive',
        registrationLabel: 'Tax ID',
      },
    ];
  }, [data.billingEngine?.config?.taxRegimes, defaultTaxRegime]);

  const [selectedClientId, setSelectedClientId] = useState<string>('');
  const [clientSearch, setClientSearch] = useState('');
  const [showClientPicker, setShowClientPicker] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');

  const [items, setItems] = useState<IntegratedLineItem[]>([]);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [showAddItem, setShowAddItem] = useState(false);
  const [customItemName, setCustomItemName] = useState('');
  const [customItemPrice, setCustomItemPrice] = useState('');

  const [promoInput, setPromoInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<ResolvedPromoSync | null>(null);
  const [promoError, setPromoError] = useState('');

  const [applyMemberDiscount, setApplyMemberDiscount] = useState(true);
  const [requestedPoints, setRequestedPoints] = useState(0);
  const [requestedEwallet, setRequestedEwallet] = useState(0);
  const [useFullWallet, setUseFullWallet] = useState(false);

  const [tipPreset, setTipPreset] = useState<TipPreset>('none');
  const [customTip, setCustomTip] = useState('');
  const [tipStaffId, setTipStaffId] = useState('');

  const [taxRegimeId, setTaxRegimeId] = useState(defaultTaxRegime.id);
  const [applyTax, setApplyTax] = useState(true);

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    profile.paymentMethods[0] ?? 'cash'
  );
  const [paymentRef, setPaymentRef] = useState('');
  const [paymentReceivedNow, setPaymentReceivedNow] = useState(true);
  const [notes, setNotes] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [receipt, setReceipt] = useState<IntegratedCheckoutReceipt | null>(null);

  // Hydrate initial state whenever the modal opens
  useEffect(() => {
    if (!open) return;
    setReceipt(null);
    setSubmitError('');
    setPromoInput('');
    setAppliedPromo(null);
    setPromoError('');
    setApplyMemberDiscount(true);
    setRequestedPoints(0);
    setRequestedEwallet(0);
    setUseFullWallet(false);
    setTipPreset('none');
    setCustomTip('');
    setPaymentRef('');
    setNotes('');
    setPaymentReceivedNow(true);
    setPaymentMethod(profile.paymentMethods[0] ?? 'cash');
    setTaxRegimeId(defaultTaxRegime.id);
    setApplyTax(defaultTaxRegime.ratePercent > 0);
    setShowAddItem(false);
    setShowClientPicker(false);
    setCatalogSearch('');
    setClientSearch('');

    if (initialBooking) {
      const bookingClient = data.clients.find((c) => c.id === initialBooking.clientId);
      setSelectedClientId(bookingClient?.id ?? '');
      setCustomerName(bookingClient?.fullName ?? '');
      setCustomerPhone(bookingClient?.phone ?? '');
      setCustomerEmail(bookingClient?.email ?? '');
      setTipStaffId(initialBooking.staffId || '');
      setItems([
        {
          id: initialBooking.serviceId || initialBooking.id,
          kind: 'service',
          name: initialBooking.serviceName || 'Booking',
          unitPrice: Math.max(0, Number(initialBooking.price) || 0),
          qty: 1,
          taxExempt: false,
        },
      ]);
      return;
    }

    const presetClient = initialClientId
      ? data.clients.find((c) => c.id === initialClientId)
      : undefined;
    setSelectedClientId(presetClient?.id ?? '');
    setCustomerName(presetClient?.fullName ?? '');
    setCustomerPhone(presetClient?.phone ?? '');
    setCustomerEmail(presetClient?.email ?? '');
    setTipStaffId(data.staff[0]?.id ?? '');

    if (initialItems && initialItems.length > 0) {
      setItems(initialItems);
    } else if (data.services.length > 0) {
      const first = data.services[0];
      setItems([
        {
          id: first.id,
          kind: 'service',
          name: first.name,
          unitPrice: Math.max(0, Number(first.price) || 0),
          qty: 1,
        },
      ]);
    } else if (data.feePlans.length > 0) {
      const first = data.feePlans[0];
      setItems([
        {
          id: first.id,
          kind: 'fee_plan',
          name: first.name,
          unitPrice: Math.max(0, Number(first.amount) || 0),
          qty: 1,
        },
      ]);
    } else {
      setItems([]);
    }
  }, [open, initialBooking, initialClientId, initialItems, data, defaultTaxRegime, profile.paymentMethods]);

  // Escape key closes modal
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const activeClient: SalonClient | null = useMemo(() => {
    if (selectedClientId) {
      return data.clients.find((c) => c.id === selectedClientId) ?? null;
    }
    const key = phoneMatchKey(customerPhone);
    if (key.length < 9) return null;
    return data.clients.find((c) => phoneMatchKey(c.normalizedPhone || c.phone) === key) ?? null;
  }, [selectedClientId, customerPhone, data.clients]);

  const loyaltyAccount = useMemo(
    () => findLoyaltyAccount(rewards, activeClient, customerPhone),
    [rewards, activeClient, customerPhone]
  );

  const memberInfo = useMemo(() => getActiveMemberInfo(activeClient), [activeClient]);

  const activeTaxRegime = useMemo(
    () => availableTaxRegimes.find((r) => r.id === taxRegimeId) ?? defaultTaxRegime,
    [availableTaxRegimes, taxRegimeId, defaultTaxRegime]
  );
  const taxLbl = shortTaxLabel(activeTaxRegime);

  const rawSubtotal = useMemo(
    () =>
      Math.round(
        items.reduce((s, i) => s + Math.max(0, Number(i.unitPrice) || 0) * Math.max(1, i.qty), 0) * 100
      ) / 100,
    [items]
  );

  const tipAmount = useMemo(() => {
    if (tipPreset === 'none') return 0;
    if (tipPreset === 'custom') {
      const n = Number(customTip);
      return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
    }
    const pct = Number(tipPreset) || 0;
    return pct > 0 ? Math.round(((rawSubtotal * pct) / 100) * 100) / 100 : 0;
  }, [tipPreset, customTip, rawSubtotal]);

  const previewTotals = useMemo(
    () =>
      computeIntegratedCheckoutTotals(
        {
          items,
          promo: appliedPromo,
          memberActive: memberInfo.active,
          memberTierName: memberInfo.tierName,
          memberDiscountPercent: memberInfo.discountPercent,
          applyMemberDiscount,
          availablePoints: loyaltyAccount?.pointsBalance ?? 0,
          pointsPerHundred: rewards.pointsPerHundred,
          currencyPerPoint: rewards.currencyPerPoint,
          requestedPoints,
          availableEwallet: loyaltyAccount?.ewalletBalance ?? 0,
          requestedEwalletAmount: useFullWallet
            ? loyaltyAccount?.ewalletBalance ?? 0
            : requestedEwallet,
          taxRatePercent: activeTaxRegime.ratePercent,
          taxMode: activeTaxRegime.mode,
          applyTax,
          tipAmount,
          country,
        },
        loyaltyAccount?.lifetimePoints ?? 0
      ),
    [
      items,
      appliedPromo,
      memberInfo,
      applyMemberDiscount,
      loyaltyAccount,
      rewards.pointsPerHundred,
      rewards.currencyPerPoint,
      requestedPoints,
      useFullWallet,
      requestedEwallet,
      activeTaxRegime,
      applyTax,
      tipAmount,
      country,
    ]
  );

  const promoBelowMinSpend = Boolean(
    appliedPromo && (appliedPromo.minSpend ?? 0) > 0 && rawSubtotal < (appliedPromo.minSpend ?? 0)
  );

  const quickPromoOptions = useMemo(() => {
    const out: Array<{ code: string; label: string }> = [];
    for (const c of rewards.coupons) {
      if (c.active) out.push({ code: c.code, label: c.label });
    }
    for (const p of rewards.promotions) {
      if (p.active) out.push({ code: p.code, label: p.title });
    }
    for (const v of rewards.vouchers) {
      if (v.status === 'active' && v.balance > 0) {
        out.push({ code: v.code, label: `Voucher (${formatMoney(v.balance, currency)})` });
      }
    }
    return out.slice(0, 6);
  }, [rewards.coupons, rewards.promotions, rewards.vouchers, country]);

  const catalogOptions = useMemo(() => {
    const list: IntegratedLineItem[] = [];
    for (const s of data.services) {
      if (s.archived || s.isDraft || s.isActive === false) continue;
      list.push({
        id: s.id,
        kind: 'service',
        name: s.name,
        unitPrice: Math.max(0, Number(s.price) || 0),
        qty: 1,
      });
    }
    for (const fp of data.feePlans) {
      list.push({
        id: fp.id,
        kind: 'fee_plan',
        name: fp.name,
        unitPrice: Math.max(0, Number(fp.amount) || 0),
        qty: 1,
      });
    }
    for (const t of data.membershipTiers ?? []) {
      if (!t.active) continue;
      const fee =
        t.billingInterval === 'annual' && t.annualFee > 0
          ? t.annualFee
          : t.monthlyFee || t.annualFee || 0;
      list.push({
        id: t.id,
        kind: 'membership_tier',
        name: `${t.name} (${t.billingInterval})`,
        unitPrice: Math.max(0, fee),
        qty: 1,
        meta: {
          tierId: t.id,
          tierName: t.name,
          billingInterval: t.billingInterval,
          durationMonths: t.durationMonths,
        },
      });
    }
    const q = catalogSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter((x) => x.name.toLowerCase().includes(q));
  }, [data.services, data.feePlans, data.membershipTiers, catalogSearch]);

  const filteredClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    if (!q) return data.clients.slice(0, 8);
    return data.clients
      .filter(
        (c) =>
          c.fullName.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          (c.email ?? '').toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [data.clients, clientSearch]);

  const selectedTipStaff = data.staff.find((s) => s.id === tipStaffId);

  const handleSelectClient = (client: SalonClient) => {
    setSelectedClientId(client.id);
    setCustomerName(client.fullName);
    setCustomerPhone(client.phone);
    setCustomerEmail(client.email ?? '');
    setRequestedPoints(0);
    setRequestedEwallet(0);
    setUseFullWallet(false);
    setApplyMemberDiscount(true);
    setShowClientPicker(false);
    setClientSearch('');
  };

  const handleClearClient = () => {
    setSelectedClientId('');
    setCustomerName('');
    setCustomerPhone('');
    setCustomerEmail('');
    setRequestedPoints(0);
    setRequestedEwallet(0);
    setUseFullWallet(false);
  };

  const handleApplyPromo = (raw: string) => {
    const clean = raw.trim().toUpperCase();
    if (!clean) {
      setAppliedPromo(null);
      setPromoError('');
      return;
    }
    const { match, error } = resolvePromoCodeSync(data, rewards, clean, rawSubtotal);
    if (!match) {
      setAppliedPromo(null);
      setPromoError(error || 'Code not found or inactive.');
      return;
    }
    setAppliedPromo(match);
    setPromoInput(match.code);
    setPromoError('');
  };

  const handleAddCatalogItem = (item: IntegratedLineItem) => {
    const exists = items.some((x) => x.id === item.id && x.kind === item.kind);
    const proposed = exists
      ? items.map((x) => (x.id === item.id && x.kind === item.kind ? { ...x, qty: x.qty + 1 } : x))
      : [...items, item];
    const shortage = initialBooking ? '' : stockProblem(data, proposed);
    setSubmitError(shortage);
    if (shortage) return;
    setItems((prev) => {
      const idx = prev.findIndex((x) => x.id === item.id && x.kind === item.kind);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], qty: Math.min(50, next[idx].qty + 1) };
        return next;
      }
      return [...prev, { ...item }];
    });
    setShowAddItem(false);
    setCatalogSearch('');
  };

  const handleAddCustomItem = () => {
    const name = customItemName.trim();
    const price = Number(customItemPrice);
    if (!name || !Number.isFinite(price) || price < 0) return;
    setItems((prev) => [
      ...prev,
      { id: uid('cst'), kind: 'custom', name, unitPrice: Math.round(price * 100) / 100, qty: 1 },
    ]);
    setCustomItemName('');
    setCustomItemPrice('');
    setShowAddItem(false);
  };

  const handleUpdateQty = (index: number, delta: number) => {
    const proposed = items.map((it, i) => (i === index ? { ...it, qty: it.qty + delta } : it));
    const shortage = delta > 0 && !initialBooking ? stockProblem(data, proposed) : '';
    setSubmitError(shortage);
    if (shortage) return;
    setItems((prev) =>
      prev
        .map((it, i) => (i === index ? { ...it, qty: Math.min(50, it.qty + delta) } : it))
        .filter((it) => it.qty > 0)
    );
  };

  const handleToggleExempt = (index: number) => {
    setItems((prev) =>
      prev.map((it, i) => (i === index ? { ...it, taxExempt: !it.taxExempt } : it))
    );
  };

  const handleRemoveItem = (index: number) => {
    setItems((prev) => prev.filter((_, i) => i !== index));
  };

  const handleComplete = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    if (items.length === 0) {
      setSubmitError('Add at least one item before completing checkout.');
      return;
    }
    if (!customerName.trim()) {
      setSubmitError('Select a customer or enter a name.');
      return;
    }
    if (appliedPromo && promoBelowMinSpend) {
      setSubmitError(`Minimum spend for ${appliedPromo.code} is not met. Remove the code or add items.`);
      return;
    }
    const shortage = initialBooking ? '' : stockProblem(data, items);
    if (shortage) {
      setSubmitError(shortage);
      return;
    }
    const { nextData, receipt: committedReceipt } = applyIntegratedCheckout(data, {
      existingBookingId: initialBooking?.id,
      selectedClientId: selectedClientId || undefined,
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      customerEmail: customerEmail.trim() || undefined,
      items,
      promo: appliedPromo,
      applyMemberDiscount,
      requestedPoints,
      requestedEwalletAmount: useFullWallet
        ? loyaltyAccount?.ewalletBalance ?? 0
        : requestedEwallet,
      taxRegime: activeTaxRegime,
      applyTax,
      tipAmount,
      tipStaffId: selectedTipStaff?.id,
      tipStaffName: selectedTipStaff?.name,
      paymentMethod,
      paymentRef: paymentRef.trim() || undefined,
      paymentReceivedNow,
      notes: notes.trim() || undefined,
    });
    onUpdateData(() => nextData);
    setReceipt(committedReceipt);
    onNotify(
      `Checkout complete · ${committedReceipt.invoiceNumber}${
        committedReceipt.membershipActivated ? ' · Membership activated' : ''
      }`
    );
  };

  if (!open) return null;

  const primaryCtaLabel =
    previewTotals.amountDue <= 0
      ? 'Complete payment (covered by eWallet)'
      : paymentReceivedNow
      ? `Complete payment · ${formatMoney(previewTotals.amountDue, currency)}`
      : `Issue invoice · ${formatMoney(previewTotals.amountDue, currency)}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-[#0F172A]/45 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="integrated-checkout-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white border border-[#E4E7EC] rounded-2xl shadow-xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden text-[#0F172A]">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-4 px-5 sm:px-6 py-4 border-b border-[#E4E7EC] shrink-0">
          <div className="min-w-0">
            <h2
              id="integrated-checkout-title"
              className="font-display text-lg sm:text-xl font-semibold tracking-tight text-[#0F172A]"
            >
              {receipt ? 'Payment receipt' : 'Checkout'}
            </h2>
            <p className="text-xs text-[#64748B] truncate mt-0.5">
              {data.settings.businessName} ·{' '}
              {applyTax && activeTaxRegime.ratePercent > 0
                ? `${taxLbl} ${activeTaxRegime.ratePercent}% ${activeTaxRegime.mode}`
                : 'Tax-exempt'}{' '}
              · {currency}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close checkout"
            className="p-2 text-[#64748B] hover:text-[#0F172A] hover:bg-[#F2F4F7] rounded-lg transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Receipt View */}
        {receipt ? (
          <div className="flex-1 overflow-y-auto p-6 sm:p-8">
            <div className="max-w-lg mx-auto space-y-6">
              <div className="text-center space-y-2">
                <CheckCircle2 className="w-10 h-10 text-[#0F5C4D] mx-auto" />
                <h3 className="font-display text-xl font-semibold text-[#0F172A]">
                  {receipt.paymentReceivedNow || receipt.totals.amountDue <= 0
                    ? 'Payment recorded'
                    : 'Invoice issued'}
                </h3>
                <p className="text-xs text-[#64748B] font-mono-num tabular-nums">
                  {receipt.invoiceNumber} · Ref {receipt.reference} · {receipt.issuedAt}
                </p>
                {receipt.membershipActivated && (
                  <p className="text-xs font-medium text-[#0F5C4D] pt-1">
                    Membership activated and certificate issued for {receipt.customerName}.
                  </p>
                )}
              </div>

              <div className="border-t border-b border-[#E4E7EC] py-4 space-y-2 text-sm">
                <p className="text-xs font-medium text-[#64748B] mb-2">
                  Customer: <span className="text-[#0F172A]">{receipt.customerName}</span>
                </p>
                {receipt.items.map((item, idx) => (
                  <div key={`${item.id}-${idx}`} className="flex justify-between gap-4">
                    <span className="text-[#334155]">
                      {item.name}
                      {item.qty > 1 ? ` ×${item.qty}` : ''}
                    </span>
                    <span className="font-mono-num tabular-nums text-[#0F172A] shrink-0">
                      {formatMoney(item.unitPrice * item.qty, currency)}
                    </span>
                  </div>
                ))}

                <div className="border-t border-[#F1F5F9] pt-2 mt-2 space-y-1.5 text-xs text-[#475569]">
                  {receipt.totals.promoDiscount > 0 && (
                    <div className="flex justify-between">
                      <span>Code ({receipt.promoCode})</span>
                      <span className="font-mono-num tabular-nums text-[#0F5C4D]">
                        −{formatMoney(receipt.totals.promoDiscount, currency)}
                      </span>
                    </div>
                  )}
                  {receipt.totals.memberDiscount > 0 && (
                    <div className="flex justify-between">
                      <span>
                        Member ({receipt.memberTierName} −{receipt.totals.memberDiscountPercent}%)
                      </span>
                      <span className="font-mono-num tabular-nums text-[#0F5C4D]">
                        −{formatMoney(receipt.totals.memberDiscount, currency)}
                      </span>
                    </div>
                  )}
                  {receipt.totals.pointsDiscount > 0 && (
                    <div className="flex justify-between">
                      <span>Points redeemed ({receipt.totals.pointsRedeemed} pts)</span>
                      <span className="font-mono-num tabular-nums text-[#0F5C4D]">
                        −{formatMoney(receipt.totals.pointsDiscount, currency)}
                      </span>
                    </div>
                  )}
                  {receipt.taxRatePercent > 0 && (
                    <div className="flex justify-between">
                      <span>
                        {receipt.taxLabel} ({receipt.taxRatePercent}% {receipt.taxMode})
                      </span>
                      <span className="font-mono-num tabular-nums">
                        {formatMoney(receipt.totals.taxAmount, currency)}
                      </span>
                    </div>
                  )}
                  {receipt.totals.tipAmount > 0 && (
                    <div className="flex justify-between">
                      <span>
                        Tip{receipt.tipStaffName ? ` · ${receipt.tipStaffName}` : ''} (not taxed)
                      </span>
                      <span className="font-mono-num tabular-nums">
                        {formatMoney(receipt.totals.tipAmount, currency)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-sm font-semibold text-[#0F172A] pt-2 border-t border-[#E4E7EC]">
                    <span>Total</span>
                    <span className="font-mono-num tabular-nums">
                      {formatMoney(receipt.totals.grandTotal, currency)}
                    </span>
                  </div>
                  {receipt.totals.ewalletApplied > 0 && (
                    <div className="flex justify-between text-[#0F5C4D]">
                      <span>Paid via eWallet</span>
                      <span className="font-mono-num tabular-nums">
                        −{formatMoney(receipt.totals.ewalletApplied, currency)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between font-medium text-[#0F172A]">
                    <span>
                      {receipt.totals.amountDue <= 0
                        ? 'Remaining due'
                        : receipt.paymentReceivedNow
                        ? `Paid (${PAYMENT_METHOD_LABELS[receipt.paymentMethod]})`
                        : `Balance due (${PAYMENT_METHOD_LABELS[receipt.paymentMethod]})`}
                    </span>
                    <span className="font-mono-num tabular-nums">
                      {formatMoney(receipt.totals.amountDue, currency)}
                    </span>
                  </div>
                </div>
              </div>

              {(receipt.pointsBalanceAfter !== undefined ||
                receipt.ewalletBalanceAfter !== undefined) && (
                <div className="text-xs text-[#64748B] flex flex-wrap items-center justify-center gap-x-3 gap-y-1 font-mono-num tabular-nums">
                  {receipt.tierAfter && <span>Tier: {receipt.tierAfter}</span>}
                  {receipt.pointsBalanceAfter !== undefined && (
                    <span>Points: {receipt.pointsBalanceAfter.toLocaleString('en-ZA')} pts</span>
                  )}
                  {receipt.ewalletBalanceAfter !== undefined && (
                    <span>eWallet: {formatMoney(receipt.ewalletBalanceAfter, currency)}</span>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#0F172A] bg-white border border-[#E4E7EC] hover:border-[#0F5C4D] rounded-lg cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print receipt
                </button>
                {onOpenInvoices && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenInvoices();
                    }}
                    className="px-4 py-2 text-xs font-medium text-[#0F5C4D] bg-[#EAF3F1] hover:bg-[#DCECE8] rounded-lg cursor-pointer"
                  >
                    Open invoice
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2 text-xs font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B4A3E] rounded-lg cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* Active Checkout Form */
          <form
            onSubmit={handleComplete}
            className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1.28fr_0.92fr] overflow-hidden"
          >
            {/* Left Column — Customer, Items, Rewards, Tips, Tax & Tender */}
            <div className="overflow-y-auto px-5 sm:px-6 py-5 space-y-6 lg:border-r border-[#E4E7EC]">
              {/* 1. Customer & Membership Sync */}
              <section className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold text-[#0F172A]">Customer</h3>
                  <button
                    type="button"
                    onClick={() => setShowClientPicker((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#0F5C4D] hover:underline cursor-pointer whitespace-nowrap"
                  >
                    <Search className="w-3.5 h-3.5" />
                    {showClientPicker ? 'Hide directory' : 'Find existing'}
                  </button>
                </div>

                {showClientPicker && (
                  <div className="space-y-2 pb-2 border-b border-[#E4E7EC]">
                    <input
                      type="text"
                      value={clientSearch}
                      onChange={(e) => setClientSearch(e.target.value)}
                      placeholder="Search name, phone, or email..."
                      className="w-full px-3 py-2 text-xs border border-[#D0D5DD] rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                    />
                    <div className="max-h-36 overflow-y-auto divide-y divide-[#F1F5F9]">
                      {filteredClients.length === 0 ? (
                        <p className="text-xs text-[#64748B] py-2">No matching customers.</p>
                      ) : (
                        filteredClients.map((c) => {
                          const acct = findLoyaltyAccount(rewards, c);
                          const mem = getActiveMemberInfo(c);
                          return (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => handleSelectClient(c)}
                              className="w-full flex items-center justify-between gap-3 py-2 px-1 text-left hover:bg-[#F7F8FA] rounded cursor-pointer"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-medium text-[#0F172A] truncate">
                                  {c.fullName}
                                </p>
                                <p className="text-[11px] text-[#64748B] font-mono-num truncate">
                                  {c.phone}
                                  {mem.active ? ` · ${mem.tierName}` : ''}
                                </p>
                              </div>
                              {acct && (
                                <span className="text-[11px] text-[#0F5C4D] font-mono-num tabular-nums shrink-0">
                                  {formatMoney(acct.ewalletBalance, currency)} · {acct.pointsBalance} pts
                                </span>
                              )}
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block text-xs font-medium text-[#475569]">
                    Full name
                    <input
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => {
                        setCustomerName(e.target.value);
                        if (selectedClientId) setSelectedClientId('');
                      }}
                      placeholder="Walk-in or client name"
                      className="mt-1 w-full px-3 py-2 text-xs text-[#0F172A] border border-[#D0D5DD] rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                    />
                  </label>
                  <label className="block text-xs font-medium text-[#475569]">
                    Phone / WhatsApp
                    <input
                      type="tel"
                      value={customerPhone}
                      onChange={(e) => {
                        setCustomerPhone(e.target.value);
                        if (selectedClientId) setSelectedClientId('');
                        setRequestedPoints(0);
                        setRequestedEwallet(0);
                        setUseFullWallet(false);
                      }}
                      placeholder={country === 'UG' ? '0772 555 000' : '082 555 0175'}
                      className="mt-1 w-full px-3 py-2 text-xs text-[#0F172A] font-mono-num border border-[#D0D5DD] rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                    />
                  </label>
                </div>

                {(activeClient || loyaltyAccount) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#475569] pt-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <UserCheck className="w-3.5 h-3.5 text-[#0F5C4D] shrink-0" />
                      <span>
                        {memberInfo.active
                          ? `${memberInfo.tierName} member (${memberInfo.discountPercent}% off)`
                          : 'Standard guest'}
                      </span>
                      {loyaltyAccount && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-num tabular-nums">
                            {loyaltyAccount.tier} · {loyaltyAccount.pointsBalance} pts ·{' '}
                            {formatMoney(loyaltyAccount.ewalletBalance, currency)} eWallet
                          </span>
                        </>
                      )}
                    </div>
                    {selectedClientId && (
                      <button
                        type="button"
                        onClick={handleClearClient}
                        className="text-[11px] text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                )}
              </section>

              {/* 2. Line Items */}
              <section className="space-y-3 border-t border-[#E4E7EC] pt-5">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold text-[#0F172A]">
                    Items ({items.reduce((s, i) => s + i.qty, 0)})
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowAddItem((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#0F5C4D] hover:underline cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {showAddItem ? 'Close picker' : 'Add item'}
                  </button>
                </div>

                {showAddItem && (
                  <div className="space-y-3 pb-3 border-b border-[#E4E7EC]">
                    <input
                      type="text"
                      value={catalogSearch}
                      onChange={(e) => setCatalogSearch(e.target.value)}
                      placeholder="Search services, plans, or memberships..."
                      className="w-full px-3 py-2 text-xs border border-[#D0D5DD] rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                    />
                    <div className="max-h-36 overflow-y-auto divide-y divide-[#F1F5F9]">
                      {catalogOptions.map((opt) => (
                        <button
                          key={`${opt.kind}-${opt.id}`}
                          type="button"
                          onClick={() => handleAddCatalogItem(opt)}
                          className="w-full flex items-center justify-between gap-3 py-2 px-1 text-left hover:bg-[#F7F8FA] rounded cursor-pointer"
                        >
                          <span className="text-xs text-[#0F172A] truncate">
                            {opt.name}
                            <span className="text-[#94A3B8] ml-1.5">
                              {opt.kind === 'membership_tier'
                                ? '· Membership'
                                : opt.kind === 'fee_plan'
                                ? '· Plan'
                                : ''}
                            </span>
                          </span>
                          <span className="text-xs font-mono-num tabular-nums text-[#0F5C4D] shrink-0">
                            {formatMoney(opt.unitPrice, currency)}
                          </span>
                        </button>
                      ))}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <input
                        type="text"
                        value={customItemName}
                        onChange={(e) => setCustomItemName(e.target.value)}
                        placeholder="Custom item name"
                        className="flex-1 min-w-[140px] px-3 py-1.5 text-xs border border-[#D0D5DD] rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                      />
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={customItemPrice}
                        onChange={(e) => setCustomItemPrice(e.target.value)}
                        placeholder={`Price (${currency})`}
                        className="w-28 px-3 py-1.5 text-xs font-mono-num border border-[#D0D5DD] rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                      />
                      <button
                        type="button"
                        onClick={handleAddCustomItem}
                        className="px-3 py-1.5 text-xs font-medium text-[#0F5C4D] bg-[#EAF3F1] hover:bg-[#DCECE8] rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        Add custom
                      </button>
                    </div>
                  </div>
                )}

                {items.length === 0 ? (
                  <p className="text-xs text-[#64748B] py-2">
                    No items added yet. Click &ldquo;Add item&rdquo; to select a service, plan, or membership tier.
                  </p>
                ) : (
                  <div className="divide-y divide-[#F1F5F9]">
                    {items.map((item, idx) => (
                      <div key={`${item.id}-${idx}`} className="py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-[#0F172A] truncate">{item.name}</p>
                          <div className="flex items-center gap-2 mt-0.5 text-[11px] text-[#64748B]">
                            <span className="font-mono-num tabular-nums">
                              {formatMoney(item.unitPrice, currency)} each
                            </span>
                            {activeTaxRegime.ratePercent > 0 && applyTax && (
                              <>
                                <span aria-hidden="true">·</span>
                                <button
                                  type="button"
                                  onClick={() => handleToggleExempt(idx)}
                                  className="hover:text-[#0F5C4D] cursor-pointer"
                                >
                                  {item.taxExempt ? 'Tax-exempt' : 'Taxable'}
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <div className="inline-flex items-center border border-[#E4E7EC] rounded-lg">
                            <button
                              type="button"
                              aria-label={`Decrease quantity for ${item.name}`}
                              onClick={() => handleUpdateQty(idx, -1)}
                              className="p-1.5 text-[#475569] hover:text-[#0F172A] cursor-pointer"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="px-2 text-xs font-mono-num tabular-nums">
                              {item.qty}
                            </span>
                            <button
                              type="button"
                              aria-label={`Increase quantity for ${item.name}`}
                              onClick={() => handleUpdateQty(idx, 1)}
                              className="p-1.5 text-[#475569] hover:text-[#0F172A] cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                          <span className="w-20 text-right text-xs font-medium font-mono-num tabular-nums text-[#0F172A]">
                            {formatMoney(item.unitPrice * item.qty, currency)}
                          </span>
                          <button
                            type="button"
                            aria-label={`Remove ${item.name}`}
                            onClick={() => handleRemoveItem(idx)}
                            className="p-1 text-[#94A3B8] hover:text-[#B91C1C] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* 3. Promo, Coupon & Gift Voucher */}
              <section className="space-y-2.5 border-t border-[#E4E7EC] pt-5">
                <h3 className="text-sm font-semibold text-[#0F172A] flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-[#0F5C4D]" />
                  Coupon, promo, or voucher
                </h3>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={promoInput}
                    onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleApplyPromo(promoInput);
                      }
                    }}
                    placeholder="Enter code (e.g. FIRST10, VCH-...)"
                    className="flex-1 px-3 py-2 text-xs font-mono-num uppercase border border-[#D0D5DD] rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                  />
                  {appliedPromo ? (
                    <button
                      type="button"
                      onClick={() => {
                        setAppliedPromo(null);
                        setPromoInput('');
                        setPromoError('');
                      }}
                      className="px-3.5 py-2 text-xs font-medium text-[#475569] bg-[#F2F4F7] hover:bg-[#E4E7EC] rounded-lg cursor-pointer whitespace-nowrap"
                    >
                      Remove
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleApplyPromo(promoInput)}
                      className="px-4 py-2 text-xs font-medium text-[#0F5C4D] bg-[#EAF3F1] hover:bg-[#DCECE8] rounded-lg cursor-pointer whitespace-nowrap"
                    >
                      Apply
                    </button>
                  )}
                </div>
                {promoError && <p className="text-xs text-[#B91C1C]">{promoError}</p>}
                {appliedPromo && (
                  <p className={`text-xs ${promoBelowMinSpend ? 'text-[#B45309]' : 'text-[#0F5C4D]'}`}>
                    {promoBelowMinSpend
                      ? `${appliedPromo.code} requires minimum spend of ${formatMoney(
                          appliedPromo.minSpend ?? 0,
                          country
                        )}.`
                      : `Applied ${appliedPromo.code} · ${appliedPromo.label} (−${formatMoney(
                          previewTotals.promoDiscount,
                          country
                        )})`}
                  </p>
                )}
                {!appliedPromo && quickPromoOptions.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {quickPromoOptions.map((opt) => (
                      <button
                        key={opt.code}
                        type="button"
                        onClick={() => handleApplyPromo(opt.code)}
                        className="px-2.5 py-1 text-[11px] font-medium text-[#475569] bg-[#F2F4F7] hover:bg-[#EAF3F1] hover:text-[#0F5C4D] rounded-md cursor-pointer transition-colors whitespace-nowrap"
                        title={opt.label}
                      >
                        {opt.code}
                      </button>
                    ))}
                  </div>
                )}
              </section>

              {/* 4. Membership Tier Discount, Loyalty Points & eWallet */}
              <section className="space-y-4 border-t border-[#E4E7EC] pt-5">
                <h3 className="text-sm font-semibold text-[#0F172A] flex items-center gap-1.5">
                  <Wallet className="w-3.5 h-3.5 text-[#0F5C4D]" />
                  Member perks &amp; eWallet
                </h3>

                {/* Membership discount toggle */}
                {memberInfo.active && memberInfo.discountPercent > 0 && (
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-medium text-[#0F172A]">
                        {memberInfo.tierName} discount ({memberInfo.discountPercent}%)
                      </p>
                      <p className="text-[11px] text-[#64748B]">
                        {previewTotals.memberSkippedForPromo
                          ? 'Skipped because a membership promo code is already applied.'
                          : 'Applied automatically to eligible items before tax.'}
                      </p>
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={applyMemberDiscount && !previewTotals.memberSkippedForPromo}
                        disabled={previewTotals.memberSkippedForPromo}
                        onChange={(e) => setApplyMemberDiscount(e.target.checked)}
                        className="accent-[#0F5C4D] w-4 h-4 rounded"
                      />
                      <span className="text-[#334155]">Apply</span>
                    </label>
                  </div>
                )}

                {/* Loyalty points redemption */}
                {loyaltyAccount && loyaltyAccount.pointsBalance > 0 ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-medium text-[#0F172A]">
                          Redeem loyalty points
                        </p>
                        <p className="text-[11px] text-[#64748B] font-mono-num tabular-nums">
                          {loyaltyAccount.pointsBalance.toLocaleString('en-ZA')} pts available · 1 pt ={' '}
                          {formatMoney(rewards.currencyPerPoint, currency)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 p-0.5 bg-[#F2F4F7] rounded-lg shrink-0">
                        {[
                          { label: 'Off', val: 0 },
                          {
                            label: '50%',
                            val: Math.floor(previewTotals.maxRedeemablePoints / 2),
                          },
                          { label: 'Max', val: previewTotals.maxRedeemablePoints },
                        ].map((opt) => (
                          <button
                            key={opt.label}
                            type="button"
                            onClick={() => setRequestedPoints(opt.val)}
                            className={`px-2.5 py-1 text-[11px] font-medium rounded-md cursor-pointer transition-colors ${
                              previewTotals.pointsRedeemed === opt.val
                                ? 'bg-white text-[#0F172A] shadow-xs'
                                : 'text-[#475569]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    {previewTotals.maxRedeemablePoints > 0 && (
                      <div className="flex items-center gap-3">
                        <input
                          type="range"
                          min={0}
                          max={previewTotals.maxRedeemablePoints}
                          value={previewTotals.pointsRedeemed}
                          onChange={(e) => setRequestedPoints(Number(e.target.value) || 0)}
                          className="flex-1 accent-[#0F5C4D]"
                        />
                        <span className="text-xs font-mono-num tabular-nums text-[#0F5C4D] w-24 text-right shrink-0">
                          −{formatMoney(previewTotals.pointsDiscount, currency)}
                        </span>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-[#64748B]">
                    {loyaltyAccount
                      ? `0 loyalty points available yet. This order earns +${previewTotals.projectedPointsEarned} pts on settlement.`
                      : `Select a customer with an eWallet to redeem points. New orders earn +${previewTotals.projectedPointsEarned} pts automatically.`}
                  </p>
                )}

                {/* eWallet tender */}
                {loyaltyAccount && loyaltyAccount.ewalletBalance > 0 && (
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-medium text-[#0F172A]">Pay with eWallet</p>
                        <p className="text-[11px] text-[#64748B] font-mono-num tabular-nums">
                          {formatMoney(loyaltyAccount.ewalletBalance, currency)} available
                        </p>
                      </div>
                      <label className="inline-flex items-center gap-2 text-xs cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          checked={useFullWallet || requestedEwallet > 0}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setUseFullWallet(true);
                              setRequestedEwallet(loyaltyAccount.ewalletBalance);
                            } else {
                              setUseFullWallet(false);
                              setRequestedEwallet(0);
                            }
                          }}
                          className="accent-[#0F5C4D] w-4 h-4 rounded"
                        />
                        <span className="text-[#334155]">Apply balance</span>
                      </label>
                    </div>
                    {(useFullWallet || requestedEwallet > 0) && (
                      <div className="flex items-center gap-3">
                        <input
                          type="number"
                          min={0}
                          max={loyaltyAccount.ewalletBalance}
                          step="0.01"
                          value={useFullWallet ? previewTotals.ewalletApplied : requestedEwallet}
                          onChange={(e) => {
                            setUseFullWallet(false);
                            setRequestedEwallet(Math.max(0, Number(e.target.value) || 0));
                          }}
                          className="w-32 px-2.5 py-1.5 text-xs font-mono-num border border-[#D0D5DD] rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                        />
                        <span className="text-xs text-[#64748B] font-mono-num tabular-nums">
                          Remaining after: {formatMoney(previewTotals.projectedEwalletRemaining, currency)}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </section>

              {/* 5. Itemized Tip / Gratuity */}
              <section className="space-y-3 border-t border-[#E4E7EC] pt-5">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold text-[#0F172A] flex items-center gap-1.5">
                    <Gift className="w-3.5 h-3.5 text-[#0F5C4D]" />
                    Tip
                  </h3>
                  <span className="text-[11px] text-[#64748B]">Never taxed or discounted</span>
                </div>
                <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F2F4F7] rounded-lg w-fit">
                  {(
                    [
                      { key: 'none', label: 'None' },
                      { key: '5', label: '5%' },
                      { key: '10', label: '10%' },
                      { key: '15', label: '15%' },
                      { key: '20', label: '20%' },
                      { key: 'custom', label: 'Custom' },
                    ] as Array<{ key: TipPreset; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setTipPreset(opt.key)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer transition-colors whitespace-nowrap ${
                        tipPreset === opt.key
                          ? 'bg-white text-[#0F172A] shadow-xs'
                          : 'text-[#475569]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {tipPreset === 'custom' && (
                    <label className="block text-xs font-medium text-[#475569]">
                      Custom tip ({currency})
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={customTip}
                        onChange={(e) => setCustomTip(e.target.value)}
                        placeholder="0"
                        className="mt-1 w-full px-3 py-2 text-xs font-mono-num border border-[#D0D5DD] rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                      />
                    </label>
                  )}
                  {data.staff.length > 0 && tipAmount > 0 && (
                    <label className="block text-xs font-medium text-[#475569]">
                      Assign tip to
                      <select
                        value={tipStaffId}
                        onChange={(e) => setTipStaffId(e.target.value)}
                        className="mt-1 w-full px-3 py-2 text-xs text-[#0F172A] bg-white border border-[#D0D5DD] rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                      >
                        <option value="">Team / pooled tip</option>
                        {data.staff.map((st) => (
                          <option key={st.id} value={st.id}>
                            {st.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
              </section>

              {/* 6. Tax Regime & Payment Method */}
              <section className="space-y-3 border-t border-[#E4E7EC] pt-5">
                <h3 className="text-sm font-semibold text-[#0F172A] flex items-center gap-1.5">
                  <CreditCard className="w-3.5 h-3.5 text-[#0F5C4D]" />
                  Payment &amp; tax
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block text-xs font-medium text-[#475569]">
                    Payment method
                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                      className="mt-1 w-full px-3 py-2 text-xs text-[#0F172A] bg-white border border-[#D0D5DD] rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                    >
                      {profile.paymentMethods.map((m) => (
                        <option key={m} value={m}>
                          {PAYMENT_METHOD_LABELS[m]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-xs font-medium text-[#475569]">
                    Tax regime
                    <select
                      value={applyTax ? taxRegimeId : '__exempt__'}
                      onChange={(e) => {
                        if (e.target.value === '__exempt__') {
                          setApplyTax(false);
                        } else {
                          setApplyTax(true);
                          setTaxRegimeId(e.target.value);
                        }
                      }}
                      className="mt-1 w-full px-3 py-2 text-xs text-[#0F172A] bg-white border border-[#D0D5DD] rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                    >
                      {availableTaxRegimes.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.label} ({r.mode})
                        </option>
                      ))}
                      <option value="__exempt__">Zero-rated / Tax-exempt (0%)</option>
                    </select>
                  </label>
                </div>

                {previewTotals.amountDue > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                    <label className="block text-xs font-medium text-[#475569]">
                      Payment reference (optional)
                      <input
                        type="text"
                        value={paymentRef}
                        onChange={(e) => setPaymentRef(e.target.value)}
                        placeholder="Slip / EFT / MoMo ref"
                        className="mt-1 w-full px-3 py-2 text-xs font-mono-num border border-[#D0D5DD] rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                      />
                    </label>
                    <label className="inline-flex items-center gap-2 pb-2 text-xs text-[#334155] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={paymentReceivedNow}
                        onChange={(e) => setPaymentReceivedNow(e.target.checked)}
                        className="accent-[#0F5C4D] w-4 h-4 rounded"
                      />
                      <span>Payment received now</span>
                    </label>
                  </div>
                )}

                <label className="block text-xs font-medium text-[#475569]">
                  Note (optional)
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Printed on receipt & invoice"
                    className="mt-1 w-full px-3 py-2 text-xs border border-[#D0D5DD] rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                  />
                </label>
              </section>
            </div>

            {/* Right Column — Synchronized Itemized Summary & Primary CTA */}
            <aside className="bg-[#F8FAFC] px-5 sm:px-6 py-5 flex flex-col justify-between gap-5 overflow-y-auto">
              <div className="space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-[#0F172A]">Order summary</h3>
                  <p className="text-[11px] text-[#64748B] mt-0.5">
                    Syncs invoice, eWallet, loyalty ledger &amp; membership.
                  </p>
                </div>

                <div className="space-y-2 text-xs border-t border-[#E4E7EC] pt-4">
                  <div className="flex justify-between text-[#475569]">
                    <span>Items subtotal</span>
                    <span className="font-mono-num tabular-nums text-[#0F172A]">
                      {formatMoney(previewTotals.subtotal, currency)}
                    </span>
                  </div>

                  {previewTotals.promoDiscount > 0 && (
                    <div className="flex justify-between text-[#0F5C4D]">
                      <span>Code ({appliedPromo?.code})</span>
                      <span className="font-mono-num tabular-nums">
                        −{formatMoney(previewTotals.promoDiscount, currency)}
                      </span>
                    </div>
                  )}

                  {previewTotals.memberDiscount > 0 && (
                    <div className="flex justify-between text-[#0F5C4D]">
                      <span>
                        {memberInfo.tierName} (−{previewTotals.memberDiscountPercent}%)
                      </span>
                      <span className="font-mono-num tabular-nums">
                        −{formatMoney(previewTotals.memberDiscount, currency)}
                      </span>
                    </div>
                  )}

                  {previewTotals.pointsDiscount > 0 && (
                    <div className="flex justify-between text-[#0F5C4D]">
                      <span>Points ({previewTotals.pointsRedeemed} pts)</span>
                      <span className="font-mono-num tabular-nums">
                        −{formatMoney(previewTotals.pointsDiscount, currency)}
                      </span>
                    </div>
                  )}

                  <div className="flex justify-between text-[#475569] pt-2 border-t border-[#E4E7EC]">
                    <span>
                      {applyTax && activeTaxRegime.ratePercent > 0
                        ? `${taxLbl} (${activeTaxRegime.ratePercent}% ${activeTaxRegime.mode})`
                        : 'Tax (exempt)'}
                    </span>
                    <span className="font-mono-num tabular-nums">
                      {formatMoney(previewTotals.taxAmount, currency)}
                    </span>
                  </div>

                  {previewTotals.tipAmount > 0 && (
                    <div className="flex justify-between text-[#475569]">
                      <span>
                        Tip{selectedTipStaff ? ` · ${selectedTipStaff.name}` : ''}
                      </span>
                      <span className="font-mono-num tabular-nums">
                        {formatMoney(previewTotals.tipAmount, currency)}
                      </span>
                    </div>
                  )}
                </div>

                <div className="border-t border-[#E4E7EC] pt-3 space-y-2">
                  <div className="flex justify-between items-baseline">
                    <span className="text-sm font-semibold text-[#0F172A]">Total</span>
                    <span className="font-display text-xl font-semibold font-mono-num tabular-nums text-[#0F172A]">
                      {formatMoney(previewTotals.grandTotal, currency)}
                    </span>
                  </div>

                  {previewTotals.ewalletApplied > 0 && (
                    <div className="flex justify-between text-xs text-[#0F5C4D]">
                      <span>eWallet applied</span>
                      <span className="font-mono-num tabular-nums">
                        −{formatMoney(previewTotals.ewalletApplied, currency)}
                      </span>
                    </div>
                  )}

                  <div className="flex justify-between items-baseline pt-1">
                    <span className="text-xs font-medium text-[#475569]">
                      {previewTotals.amountDue <= 0 ? 'Balance due' : 'Due now'}
                    </span>
                    <span className="text-base font-semibold font-mono-num tabular-nums text-[#0F5C4D]">
                      {formatMoney(previewTotals.amountDue, currency)}
                    </span>
                  </div>
                </div>

                <div className="text-[11px] text-[#64748B] border-t border-[#E4E7EC] pt-3 space-y-1 font-mono-num tabular-nums">
                  {previewTotals.projectedPointsEarned > 0 && (
                    <p>
                      Earns +{previewTotals.projectedPointsEarned} pts on settlement
                      {loyaltyAccount ? ` · New tier: ${previewTotals.projectedTierAfter}` : ''}
                    </p>
                  )}
                  {loyaltyAccount && (
                    <p>
                      After payment: {previewTotals.projectedPointsRemaining.toLocaleString('en-ZA')} pts ·{' '}
                      {formatMoney(previewTotals.projectedEwalletRemaining, currency)} eWallet
                    </p>
                  )}
                  {items.some((i) => i.kind === 'membership_tier') &&
                    paymentReceivedNow && (
                      <p className="text-[#0F5C4D]">
                        Membership activates immediately upon completion.
                      </p>
                    )}
                </div>
              </div>

              <div className="space-y-2.5 pt-2">
                {submitError && (
                  <p className="text-xs text-[#B91C1C]" role="alert">
                    {submitError}
                  </p>
                )}
                <button
                  type="submit"
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B4A3E] rounded-lg transition-colors cursor-pointer whitespace-nowrap truncate"
                >
                  {primaryCtaLabel}
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full py-2 px-4 text-xs font-medium text-[#475569] hover:text-[#0F172A] rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </aside>
          </form>
        )}
      </div>
    </div>
  );
};
