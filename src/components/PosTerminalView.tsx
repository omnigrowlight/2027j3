import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  CreditCard,
  Delete,
  ExternalLink,
  Gift,
  Minus,
  Plus,
  Printer,
  RotateCcw,
  Search,
  ShoppingBag,
  Sparkles,
  Tag,
  Trash2,
  User,
  Wallet,
  X,
} from 'lucide-react';
import {
  COUNTRY_PROFILES,
  PAYMENT_METHOD_LABELS,
  buildWhatsAppUrl,
  formatMoney,
  getCurrencySymbol,
  resolveWorkspaceCurrency,
} from '../data/countryConfig';
import { createDefaultRewardsState } from '../data/rewardsConfig';
import { uid } from '../store/storage';
import type {
  OmniGrowData,
  PaymentMethod,
  SalonBooking,
  WorkspaceTab,
} from '../types/omnigrow';
import { resolveFulfillmentKind } from '../utils/bookingFulfillment';
import {
  applyIntegratedCheckout,
  computeIntegratedCheckoutTotals,
  findLoyaltyAccount,
  getActiveMemberInfo,
  resolveActiveTaxRegime,
  resolvePromoCodeSync,
  shortTaxLabel,
  type IntegratedCheckoutReceipt,
  type IntegratedLineItem,
  type ResolvedPromoSync,
} from '../utils/checkoutSync';

type TerminalMode = 'catalog' | 'open_bookings' | 'custom';
type CatalogFilter = 'all' | 'service' | 'product' | 'package' | 'membership';
type TipPreset = 'none' | '5' | '10' | '15' | '20' | 'custom';
import { stockProblem } from '../utils/inventory';

interface PosTerminalViewProps {
  data: OmniGrowData;
  onUpdateData: (updater: (prev: OmniGrowData) => OmniGrowData) => void;
  onNavigate: (tab: WorkspaceTab) => void;
  onNotify: (msg: string) => void;
}

interface CompletedSaleRecord {
  receipt: IntegratedCheckoutReceipt;
  cashTendered?: number;
  changeDue?: number;
  completedAt: string;
}

export const PosTerminalView: React.FC<PosTerminalViewProps> = ({
  data,
  onUpdateData,
  onNavigate,
  onNotify,
}) => {
  const { settings } = data;
  const profile = COUNTRY_PROFILES[settings.country];
  const currency = resolveWorkspaceCurrency(
    settings,
    data.billingEngine?.config?.defaultCurrency
  );
  const sym = getCurrencySymbol(currency);
  const rewards = useMemo(() => data.rewards ?? createDefaultRewardsState(data), [data]);
  const defaultTaxRegime = useMemo(() => resolveActiveTaxRegime(data), [data]);
  const availableTaxRegimes = useMemo(() => {
    const list = data.billingEngine?.config?.taxRegimes ?? [];
    return list.length > 0 ? list : [defaultTaxRegime];
  }, [data.billingEngine?.config?.taxRegimes, defaultTaxRegime]);

  // Left panel state
  const [terminalMode, setTerminalMode] = useState<TerminalMode>('catalog');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [catalogFilter, setCatalogFilter] = useState<CatalogFilter>('all');
  const [bookingSearch, setBookingSearch] = useState('');

  // Virtual terminal keypad state
  const [keypadAmount, setKeypadAmount] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [customTaxExempt, setCustomTaxExempt] = useState(false);

  // Active ticket state
  const [items, setItems] = useState<IntegratedLineItem[]>([]);
  const [linkedBookingId, setLinkedBookingId] = useState<string | null>(null);
  const [selectedClientId, setSelectedClientId] = useState<string>('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [showClientPicker, setShowClientPicker] = useState(false);
  const [clientQuery, setClientQuery] = useState('');

  // Promo / Loyalty / eWallet / Tip / Tax / Payment state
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
  const [applyTax, setApplyTax] = useState(defaultTaxRegime.ratePercent > 0);
  const [taxRegimeId, setTaxRegimeId] = useState(defaultTaxRegime.id);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    profile.paymentMethods[0] ?? 'card_pos'
  );
  const [paymentRef, setPaymentRef] = useState('');
  const [cashTendered, setCashTendered] = useState('');
  const [notes, setNotes] = useState('');
  const [submitError, setSubmitError] = useState('');

  // Receipt & recent sales
  const [latestSale, setLatestSale] = useState<CompletedSaleRecord | null>(null);
  const [showRecent, setShowRecent] = useState(false);

  const selectedClient = useMemo(
    () => data.clients.find((c) => c.id === selectedClientId) ?? null,
    [data.clients, selectedClientId]
  );

  const loyaltyAccount = useMemo(
    () => findLoyaltyAccount(rewards, selectedClient, customerPhone),
    [rewards, selectedClient, customerPhone]
  );

  const memberInfo = useMemo(() => getActiveMemberInfo(selectedClient), [selectedClient]);

  const activeTaxRegime = useMemo(
    () => availableTaxRegimes.find((r) => r.id === taxRegimeId) ?? defaultTaxRegime,
    [availableTaxRegimes, taxRegimeId, defaultTaxRegime]
  );

  // Unified sellable catalog tiles (services, products, promo packages, membership tiers)
  const catalogTiles = useMemo(() => {
    const out: Array<{
      id: string;
      kind: IntegratedLineItem['kind'];
      filterGroup: Exclude<CatalogFilter, 'all'>;
      name: string;
      price: number;
      subtitle: string;
      sku?: string;
      meta?: IntegratedLineItem['meta'];
    }> = [];

    for (const s of data.services) {
      if (s.archived || s.isDraft) continue;
      const isBundle = Boolean(s.bundleConfig?.isPromoBundle);
      const fk = resolveFulfillmentKind({ service: s });
      const group: Exclude<CatalogFilter, 'all'> = isBundle
        ? 'package'
        : fk === 'product'
        ? 'product'
        : 'service';
      const subtitle = isBundle
        ? 'Package'
        : fk === 'product'
        ? `${s.productStock ?? 0} in stock`
        : `${s.durationMinutes} min`;
      if (s.variantRows?.length && !isBundle) {
        for (const v of s.variantRows) {
          if (v.isActive === false) continue;
          out.push({
            id: `svc_${s.id}::${v.id}`,
            kind: 'service',
            filterGroup: 'product',
            name: `${s.name} (${v.size})`,
            price: Math.max(0, Number(v.retailRrp || s.price) || 0),
            subtitle: `${v.stockCount || 0} in stock`,
            sku: s.sku,
          });
        }
        continue;
      }
      out.push({
        id: `svc_${s.id}`,
        kind: 'service',
        filterGroup: group,
        name: s.name,
        price: Math.max(0, Number(s.price) || 0),
        subtitle,
        sku: s.sku,
      });
    }

    for (const tier of data.membershipTiers ?? []) {
      if (!tier.active) continue;
      out.push({
        id: `tier_${tier.id}`,
        kind: 'membership_tier',
        filterGroup: 'membership',
        name: `${tier.name} membership`,
        price: Math.max(0, Number(tier.monthlyFee || tier.annualFee) || 0),
        subtitle: tier.billingInterval === 'annual' ? 'Annual plan' : 'Monthly plan',
        meta: {
          tierId: tier.id,
          tierName: tier.name,
          billingInterval: tier.billingInterval,
          durationMonths: tier.billingInterval === 'annual' ? 12 : 1,
        },
      });
    }

    for (const fp of data.feePlans ?? []) {
      out.push({
        id: `fp_${fp.id}`,
        kind: 'fee_plan',
        filterGroup: 'service',
        name: fp.name,
        price: Math.max(0, Number(fp.amount) || 0),
        subtitle: 'Fee plan',
      });
    }

    return out;
  }, [data.services, data.membershipTiers, data.feePlans]);

  const filteredTiles = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return catalogTiles.filter((t) => {
      if (catalogFilter !== 'all' && t.filterGroup !== catalogFilter) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.subtitle.toLowerCase().includes(q) ||
        (t.sku ?? '').toLowerCase().includes(q)
      );
    });
  }, [catalogTiles, catalogSearch, catalogFilter]);

  // Open / unpaid bookings ready to settle at the register
  const openBookings = useMemo(() => {
    const q = bookingSearch.trim().toLowerCase();
    return data.bookings
      .map((b) => {
        const client = data.clients.find((c) => c.id === b.clientId);
        const paid = b.payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
        const balance = Math.max(0, Math.round((b.price - paid) * 100) / 100);
        return { booking: b, client, paid, balance };
      })
      .filter((r) => r.balance > 0)
      .filter((r) => {
        if (!q) return true;
        return (
          r.booking.serviceName.toLowerCase().includes(q) ||
          (r.client?.fullName ?? '').toLowerCase().includes(q) ||
          (r.client?.phone ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.booking.date.localeCompare(b.booking.date));
  }, [data.bookings, data.clients, bookingSearch]);

  const filteredClients = useMemo(() => {
    const q = clientQuery.trim().toLowerCase();
    return data.clients
      .filter((c) => {
        if (!q) return true;
        return (
          c.fullName.toLowerCase().includes(q) ||
          (c.phone ?? '').toLowerCase().includes(q) ||
          (c.email ?? '').toLowerCase().includes(q)
        );
      })
      .slice(0, 12);
  }, [data.clients, clientQuery]);

  // Quick promo hints from workspace rewards
  const quickPromoCodes = useMemo(() => {
    const codes: string[] = [];
    for (const c of rewards.coupons) {
      if (c.active && codes.length < 3) codes.push(c.code);
    }
    for (const v of rewards.vouchers) {
      if (v.status === 'active' && v.balance > 0 && codes.length < 4) codes.push(v.code);
    }
    return codes;
  }, [rewards.coupons, rewards.vouchers]);

  // Cart item quantity lookup
  const qtyByKey = useMemo(() => {
    const map: Record<string, number> = {};
    for (const it of items) {
      map[it.id] = (map[it.id] ?? 0) + it.qty;
    }
    return map;
  }, [items]);

  const subtotalBeforeTip = useMemo(
    () => items.reduce((s, i) => s + Math.max(0, i.unitPrice) * Math.max(1, i.qty), 0),
    [items]
  );

  const tipAmount = useMemo(() => {
    if (tipPreset === 'none') return 0;
    if (tipPreset === 'custom') return Math.max(0, Number(customTip) || 0);
    const pct = Number(tipPreset) || 0;
    return Math.round(((subtotalBeforeTip * pct) / 100) * 100) / 100;
  }, [tipPreset, customTip, subtotalBeforeTip]);

  const previewTotals = useMemo(
    () =>
      computeIntegratedCheckoutTotals(
        {
          items,
          country: settings.country,
          promo: appliedPromo,
          memberActive: memberInfo.active,
          memberTierName: memberInfo.tierName,
          memberDiscountPercent: memberInfo.discountPercent,
          applyMemberDiscount,
          availablePoints: loyaltyAccount?.pointsBalance ?? 0,
          requestedPoints,
          currencyPerPoint: rewards.currencyPerPoint,
          pointsPerHundred: rewards.pointsPerHundred,
          availableEwallet: loyaltyAccount?.ewalletBalance ?? 0,
          requestedEwalletAmount: useFullWallet
            ? loyaltyAccount?.ewalletBalance ?? 0
            : requestedEwallet,
          taxRatePercent: activeTaxRegime.ratePercent,
          taxMode: activeTaxRegime.mode,
          applyTax,
          tipAmount,
        },
        loyaltyAccount?.lifetimePoints ?? 0
      ),
    [
      items,
      settings.country,
      appliedPromo,
      memberInfo,
      applyMemberDiscount,
      loyaltyAccount,
      requestedPoints,
      rewards.currencyPerPoint,
      rewards.pointsPerHundred,
      useFullWallet,
      requestedEwallet,
      activeTaxRegime,
      applyTax,
      tipAmount,
    ]
  );

  const cashNum = Math.max(0, Number(cashTendered) || 0);
  const changeDue =
    paymentMethod === 'cash' && cashNum > 0
      ? Math.max(0, Math.round((cashNum - previewTotals.amountDue) * 100) / 100)
      : 0;
  const cashShort =
    paymentMethod === 'cash' && cashNum > 0 && cashNum < previewTotals.amountDue;

  const quickCashAmounts = useMemo(() => {
    const due = previewTotals.amountDue;
    if (due <= 0) return [];
    const step = currency === 'UGX' || currency === 'TZS' || currency === 'NGN' || currency === 'KES' ? 10000 : 50;
    const rounded1 = Math.ceil(due / step) * step;
    const set = new Set<number>([due, rounded1, rounded1 + step, rounded1 + step * 2]);
    return Array.from(set).filter((v) => v >= due).slice(0, 4);
  }, [previewTotals.amountDue, currency]);

  const recentSales = useMemo(() => {
    const list: Array<{
      id: string;
      customerName: string;
      serviceName: string;
      date: string;
      amount: number;
      method: PaymentMethod;
      reference: string;
    }> = [];
    for (const b of data.bookings) {
      const client = data.clients.find((c) => c.id === b.clientId);
      for (const p of b.payments) {
        list.push({
          id: p.id,
          customerName: client?.fullName || 'Walk-in client',
          serviceName: b.serviceName,
          date: p.date,
          amount: p.amount,
          method: p.method,
          reference: p.reference,
        });
      }
    }
    return list.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 12);
  }, [data.bookings, data.clients]);

  // Actions
  const addTileToTicket = (tile: (typeof catalogTiles)[number]) => {
    const inCart = items.find((x) => x.id === tile.id)?.qty ?? 0;
    const shortage = stockProblem(data, [
      ...items.filter((x) => x.id !== tile.id),
      { id: tile.id, kind: tile.kind, name: tile.name, qty: inCart + 1 },
    ]);
    if (shortage) {
      onNotify(shortage);
      return;
    }
    setLatestSale(null);
    setSubmitError('');
    setItems((prev) => {
      const idx = prev.findIndex((x) => x.id === tile.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], qty: next[idx].qty + 1 };
        return next;
      }
      return [
        ...prev,
        {
          id: tile.id,
          kind: tile.kind,
          name: tile.name,
          unitPrice: tile.price,
          qty: 1,
          meta: tile.meta,
        },
      ];
    });
  };

  const updateItemQty = (id: string, delta: number) => {
    if (delta > 0) {
      const shortage = stockProblem(
        data,
        items.map((it) => (it.id === id ? { ...it, qty: it.qty + delta } : it))
      );
      if (shortage) {
        onNotify(shortage);
        return;
      }
    }
    setItems((prev) =>
      prev
        .map((it) => (it.id === id ? { ...it, qty: it.qty + delta } : it))
        .filter((it) => it.qty > 0)
    );
  };

  const removeItem = (id: string) => {
    setItems((prev) => prev.filter((it) => it.id !== id));
  };

  const loadOpenBooking = (booking: SalonBooking) => {
    const client = data.clients.find((c) => c.id === booking.clientId);
    const paid = booking.payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    const balance = Math.max(0, Math.round((booking.price - paid) * 100) / 100);
    setLatestSale(null);
    setSubmitError('');
    setLinkedBookingId(booking.id);
    setSelectedClientId(client?.id ?? '');
    setCustomerName(client?.fullName ?? '');
    setCustomerPhone(client?.phone ?? '');
    setItems([
      {
        id: `bk_${booking.id}`,
        kind: 'service',
        name: paid > 0 ? `${booking.serviceName} (balance)` : booking.serviceName,
        unitPrice: balance,
        qty: 1,
      },
    ]);
    onNotify(`Loaded ${booking.serviceName} (${formatMoney(balance, currency)} due) into terminal.`);
  };

  const addCustomCharge = () => {
    const amt = Math.round((Number(keypadAmount) || 0) * 100) / 100;
    if (amt <= 0) {
      onNotify('Enter an amount greater than 0.');
      return;
    }
    const label = customTitle.trim() || 'Custom charge / phone order';
    setLatestSale(null);
    setSubmitError('');
    setItems((prev) => [
      ...prev,
      {
        id: uid('pos'),
        kind: 'custom',
        name: label,
        unitPrice: amt,
        qty: 1,
        taxExempt: customTaxExempt,
      },
    ]);
    setKeypadAmount('');
    setCustomTitle('');
    setCustomTaxExempt(false);
    onNotify(`Added "${label}" (${formatMoney(amt, currency)}).`);
  };

  const handleKeypadPress = (key: string) => {
    if (key === 'clear') {
      setKeypadAmount('');
      return;
    }
    if (key === 'back') {
      setKeypadAmount((prev) => prev.slice(0, -1));
      return;
    }
    if (key === '.' && keypadAmount.includes('.')) return;
    if (keypadAmount.includes('.') && keypadAmount.split('.')[1].length >= 2) return;
    setKeypadAmount((prev) => (prev === '0' && key !== '.' ? key : `${prev}${key}`));
  };

  const handleApplyPromo = (rawCode?: string) => {
    const code = (rawCode ?? promoInput).trim();
    if (!code) {
      setAppliedPromo(null);
      setPromoError('');
      return;
    }
    const res = resolvePromoCodeSync(data, rewards, code, subtotalBeforeTip);
    if (res.error || !res.match) {
      setAppliedPromo(null);
      setPromoError(res.error || 'Code not found.');
      return;
    }
    setPromoInput(res.match.code);
    setAppliedPromo(res.match);
    setPromoError('');
    onNotify(`Applied ${res.match.code}.`);
  };

  const resetTicket = () => {
    setItems([]);
    setLinkedBookingId(null);
    setSelectedClientId('');
    setCustomerName('');
    setCustomerPhone('');
    setPromoInput('');
    setAppliedPromo(null);
    setPromoError('');
    setRequestedPoints(0);
    setRequestedEwallet(0);
    setUseFullWallet(false);
    setTipPreset('none');
    setCustomTip('');
    setTipStaffId('');
    setPaymentRef('');
    setCashTendered('');
    setNotes('');
    setSubmitError('');
    setLatestSale(null);
  };

  const handleCompleteSale = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    if (items.length === 0) {
      setSubmitError('Add at least one item, open booking, or custom charge.');
      return;
    }
    if (paymentMethod === 'cash' && cashShort) {
      setSubmitError(`Cash tendered is short of ${formatMoney(previewTotals.amountDue, currency)}.`);
      return;
    }

    const shortage = linkedBookingId ? '' : stockProblem(data, items);
    if (shortage) {
      setSubmitError(shortage);
      return;
    }

    const tipStaff = data.staff.find((s) => s.id === tipStaffId);
    const { nextData, receipt } = applyIntegratedCheckout(data, {
      existingBookingId: linkedBookingId ?? undefined,
      selectedClientId: selectedClientId || undefined,
      customerName: customerName.trim() || 'Walk-in client',
      customerPhone: customerPhone.trim(),
      customerEmail: selectedClient?.email,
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
      tipStaffId: tipStaff?.id,
      tipStaffName: tipStaff?.name,
      paymentMethod,
      paymentRef: paymentRef.trim() || undefined,
      paymentReceivedNow: true,
      notes: notes.trim() || undefined,
    });

    onUpdateData(() => nextData);
    setLatestSale({
      receipt,
      cashTendered: paymentMethod === 'cash' && cashNum > 0 ? cashNum : undefined,
      changeDue: paymentMethod === 'cash' && cashNum > 0 ? changeDue : undefined,
      completedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    });
    onNotify(`Sale completed · ${formatMoney(receipt.totals.grandTotal, currency)}`);
  };

  const taxLbl = shortTaxLabel(activeTaxRegime);
  const selectedTipStaff = data.staff.find((s) => s.id === tipStaffId);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-white border border-[#E4E7EC] rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#64748B]">
            <span>Point of sale &amp; virtual terminal</span>
            <span>·</span>
            <span className="font-mono-num">
              {currency} · {applyTax && activeTaxRegime.ratePercent > 0 ? `${taxLbl} ${activeTaxRegime.ratePercent}% ${activeTaxRegime.mode}` : 'Tax exempt'}
            </span>
          </div>
          <h1 className="font-display text-xl sm:text-2xl font-semibold text-[#0F172A] tracking-tight mt-0.5">
            POS &amp; virtual terminal
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowRecent((v) => !v)}
            className={`h-9 px-3 text-xs font-medium rounded-lg border inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              showRecent
                ? 'border-[#0F5C4D] bg-[#EAF3F1] text-[#0F5C4D]'
                : 'border-[#D0D5DD] bg-white text-[#334155] hover:border-[#0F5C4D]'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            Recent sales ({recentSales.length})
          </button>
          <button
            type="button"
            onClick={() => onNavigate('intake')}
            className="h-9 px-3 text-xs font-medium text-[#334155] bg-white border border-[#D0D5DD] hover:border-[#0F5C4D] hover:text-[#0F5C4D] rounded-lg cursor-pointer whitespace-nowrap"
          >
            Booking form →
          </button>
          {items.length > 0 && !latestSale && (
            <button
              type="button"
              onClick={resetTicket}
              className="h-9 px-3 text-xs font-medium text-[#B91C1C] bg-white border border-[#FECACA] hover:bg-[#FEF2F2] rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Clear ticket
            </button>
          )}
        </div>
      </div>

      {/* Collapsible recent sales strip */}
      {showRecent && (
        <section className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-[#E4E7EC] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#0F172A]">Recent payments &amp; receipts</h2>
            <button
              type="button"
              onClick={() => setShowRecent(false)}
              className="text-xs text-[#64748B] hover:text-[#0F172A] cursor-pointer"
            >
              Close
            </button>
          </div>
          {recentSales.length === 0 ? (
            <p className="p-6 text-center text-xs text-[#64748B]">No completed payments recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E4E7EC]">
                    <th className="py-2.5 px-4 text-left font-medium">Date</th>
                    <th className="py-2.5 px-4 text-left font-medium">Customer</th>
                    <th className="py-2.5 px-4 text-left font-medium">Order</th>
                    <th className="py-2.5 px-4 text-left font-medium">Method</th>
                    <th className="py-2.5 px-4 text-left font-medium">Ref</th>
                    <th className="py-2.5 px-4 text-right font-medium">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E7EC]">
                  {recentSales.map((row) => (
                    <tr key={row.id} className="hover:bg-[#F8FAFC]">
                      <td className="py-2.5 px-4 font-mono-num text-[#64748B] whitespace-nowrap">{row.date}</td>
                      <td className="py-2.5 px-4 font-medium text-[#0F172A] whitespace-nowrap">{row.customerName}</td>
                      <td className="py-2.5 px-4 text-[#475569]">{row.serviceName}</td>
                      <td className="py-2.5 px-4 text-[#475569] whitespace-nowrap">{PAYMENT_METHOD_LABELS[row.method]}</td>
                      <td className="py-2.5 px-4 font-mono-num text-[#64748B] whitespace-nowrap">{row.reference}</td>
                      <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-[#0F172A] whitespace-nowrap">
                        {formatMoney(row.amount, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Main 2-column POS Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* LEFT: Catalog / Open Bookings / Virtual Terminal Keypad */}
        <div className="xl:col-span-7 bg-white border border-[#E4E7EC] rounded-xl p-5 space-y-4">
          {/* Terminal Mode Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E4E7EC]">
            <div className="inline-flex items-center gap-1 p-1 bg-[#F2F4F7] rounded-lg">
              {(
                [
                  { id: 'catalog', label: 'Catalog' },
                  { id: 'open_bookings', label: `Open orders (${openBookings.length})` },
                  { id: 'custom', label: 'Virtual terminal' },
                ] as Array<{ id: TerminalMode; label: string }>
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setTerminalMode(m.id)}
                  className={`h-8 px-3 text-xs font-semibold rounded-md cursor-pointer transition-colors whitespace-nowrap ${
                    terminalMode === m.id
                      ? 'bg-white text-[#0F172A] shadow-xs'
                      : 'text-[#475569]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {terminalMode === 'catalog' && (
              <button
                type="button"
                onClick={() => onNavigate('catalog')}
                className="text-xs font-medium text-[#0F5C4D] hover:underline cursor-pointer whitespace-nowrap"
              >
                Manage catalog →
              </button>
            )}
          </div>

          {terminalMode === 'catalog' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={catalogSearch}
                    onChange={(e) => setCatalogSearch(e.target.value)}
                    placeholder="Search services, products, SKU..."
                    className="w-full h-9 pl-9 pr-3 text-xs bg-white border border-[#D0D5DD] rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'service', label: 'Services' },
                      { id: 'product', label: 'Products' },
                      { id: 'package', label: 'Packages' },
                      { id: 'membership', label: 'Memberships' },
                    ] as Array<{ id: CatalogFilter; label: string }>
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setCatalogFilter(f.id)}
                      className={`h-8 px-2.5 text-xs font-medium rounded-lg cursor-pointer whitespace-nowrap transition-colors ${
                        catalogFilter === f.id
                          ? 'bg-[#0F172A] text-white'
                          : 'bg-[#F2F4F7] text-[#334155] hover:bg-[#E4E7EC]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredTiles.length === 0 ? (
                <div className="py-14 text-center space-y-2 border border-dashed border-[#D0D5DD] rounded-xl">
                  <ShoppingBag className="w-6 h-6 text-[#94A3B8] mx-auto" />
                  <p className="text-sm font-medium text-[#0F172A]">No matching items</p>
                  <p className="text-xs text-[#64748B]">
                    Try another search, switch to Virtual terminal for a custom charge, or add items in Products &amp; services.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                  {filteredTiles.map((tile) => {
                    const inCartQty = qtyByKey[tile.id] ?? 0;
                    return (
                      <button
                        key={tile.id}
                        type="button"
                        onClick={() => addTileToTicket(tile)}
                        className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer flex flex-col justify-between gap-2.5 min-h-[96px] ${
                          inCartQty > 0
                            ? 'border-[#0F5C4D] bg-[#EAF3F1]/45'
                            : 'border-[#E4E7EC] bg-white hover:border-[#0F5C4D] hover:bg-[#F8FAFC]'
                        }`}
                      >
                        <div className="space-y-0.5">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-sm font-semibold text-[#0F172A] leading-snug line-clamp-2">
                              {tile.name}
                            </p>
                            {inCartQty > 0 && (
                              <span className="shrink-0 min-w-[20px] h-5 px-1.5 rounded-full bg-[#0F5C4D] text-white text-[11px] font-mono-num font-semibold inline-flex items-center justify-center">
                                {inCartQty}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-[#64748B] truncate">
                            {tile.subtitle}
                            {tile.sku ? ` · ${tile.sku}` : ''}
                          </p>
                        </div>
                        <p className="font-mono-num tabular-nums text-sm font-semibold text-[#0F5C4D]">
                          {formatMoney(tile.price, currency)}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {terminalMode === 'open_bookings' && (
            <div className="space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={bookingSearch}
                  onChange={(e) => setBookingSearch(e.target.value)}
                  placeholder="Find unpaid booking by client, phone, or service..."
                  className="w-full h-9 pl-9 pr-3 text-xs bg-white border border-[#D0D5DD] rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                />
              </div>

              {openBookings.length === 0 ? (
                <p className="py-12 text-center text-xs text-[#64748B]">
                  All bookings are paid in full.
                </p>
              ) : (
                <div className="divide-y divide-[#E4E7EC] border-t border-b border-[#E4E7EC]">
                  {openBookings.map(({ booking, client, paid, balance }) => (
                    <div
                      key={booking.id}
                      className="py-3 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#0F172A]">
                          {client?.fullName || 'Walk-in client'}
                        </p>
                        <p className="text-xs text-[#64748B]">
                          {booking.serviceName} · {booking.date} {booking.time}
                          {paid > 0 ? ` · Paid ${formatMoney(paid, currency)}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="font-mono-num tabular-nums text-sm font-semibold text-[#0F172A]">
                          {formatMoney(balance, currency)}
                        </span>
                        <button
                          type="button"
                          onClick={() => loadOpenBooking(booking)}
                          className="h-8 px-3 text-xs font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B4A3E] rounded-lg cursor-pointer whitespace-nowrap"
                        >
                          Load into POS
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {terminalMode === 'custom' && (
            <div className="max-w-md mx-auto py-2 space-y-4">
              <div className="text-center space-y-1">
                <p className="text-xs text-[#64748B]">Key in a phone order, deposit, or custom amount</p>
                <div className="font-display text-4xl font-semibold font-mono-num tabular-nums text-[#0F172A] py-2 border-b border-[#E4E7EC]">
                  {sym.trim()} {keypadAmount || '0'}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back'].map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => handleKeypadPress(k)}
                    className="h-12 rounded-xl border border-[#E4E7EC] bg-[#F8FAFC] hover:bg-[#EAF3F1] hover:border-[#0F5C4D] text-base font-mono-num font-semibold text-[#0F172A] inline-flex items-center justify-center cursor-pointer transition-colors"
                  >
                    {k === 'back' ? <Delete className="w-4 h-4" /> : k}
                  </button>
                ))}
              </div>

              <input
                type="text"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="Order description (e.g. Phone order, Deposit, Consultation)"
                className="w-full h-10 px-3 text-sm bg-white border border-[#D0D5DD] rounded-lg focus:outline-none focus:border-[#0F5C4D]"
              />

              <div className="flex items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs text-[#475569] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={customTaxExempt}
                    onChange={(e) => setCustomTaxExempt(e.target.checked)}
                    className="accent-[#0F5C4D] w-4 h-4 rounded"
                  />
                  <span>Tax-exempt line</span>
                </label>
                <button
                  type="button"
                  onClick={() => handleKeypadPress('clear')}
                  className="text-xs text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                >
                  Clear amount
                </button>
              </div>

              <button
                type="button"
                onClick={addCustomCharge}
                className="w-full h-11 text-sm font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B4A3E] rounded-xl cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                Add charge to ticket
              </button>
            </div>
          )}
        </div>

        {/* RIGHT: Live Order Ticket, Adjustments & Receipt */}
        <div className="xl:col-span-5 bg-white border border-[#E4E7EC] rounded-xl overflow-hidden xl:sticky xl:top-20">
          {latestSale ? (
            <div className="p-6 space-y-5">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-6 h-6 text-[#15803D] shrink-0 mt-0.5" />
                <div>
                  <h2 className="font-display text-lg font-semibold text-[#0F172A]">
                    Sale complete · {latestSale.completedAt}
                  </h2>
                  <p className="text-xs text-[#64748B] font-mono-num mt-0.5">
                    Receipt {latestSale.receipt.reference} · Invoice {latestSale.receipt.invoiceNumber}
                  </p>
                </div>
              </div>

              <div className="border-t border-b border-[#E4E7EC] py-3 space-y-1.5 text-xs">
                <div className="flex justify-between text-[#475569]">
                  <span>Customer</span>
                  <span className="font-medium text-[#0F172A]">{latestSale.receipt.customerName}</span>
                </div>
                {latestSale.receipt.items.map((it) => (
                  <div key={it.id} className="flex justify-between text-[#475569]">
                    <span>
                      {it.qty} × {it.name}
                    </span>
                    <span className="font-mono-num">{formatMoney(it.unitPrice * it.qty, currency)}</span>
                  </div>
                ))}
                {latestSale.receipt.totals.promoDiscount > 0 && (
                  <div className="flex justify-between text-[#0F5C4D]">
                    <span>Promo ({latestSale.receipt.promoCode})</span>
                    <span className="font-mono-num">−{formatMoney(latestSale.receipt.totals.promoDiscount, currency)}</span>
                  </div>
                )}
                {latestSale.receipt.totals.memberDiscount > 0 && (
                  <div className="flex justify-between text-[#0F5C4D]">
                    <span>{latestSale.receipt.memberTierName} discount</span>
                    <span className="font-mono-num">−{formatMoney(latestSale.receipt.totals.memberDiscount, currency)}</span>
                  </div>
                )}
                {latestSale.receipt.totals.pointsDiscount > 0 && (
                  <div className="flex justify-between text-[#0F5C4D]">
                    <span>Points ({latestSale.receipt.totals.pointsRedeemed} pts)</span>
                    <span className="font-mono-num">−{formatMoney(latestSale.receipt.totals.pointsDiscount, currency)}</span>
                  </div>
                )}
                <div className="flex justify-between text-[#64748B]">
                  <span>
                    {latestSale.receipt.taxLabel} ({latestSale.receipt.taxRatePercent}% {latestSale.receipt.taxMode})
                  </span>
                  <span className="font-mono-num">{formatMoney(latestSale.receipt.totals.taxAmount, currency)}</span>
                </div>
                {latestSale.receipt.totals.tipAmount > 0 && (
                  <div className="flex justify-between text-[#475569]">
                    <span>Tip{latestSale.receipt.tipStaffName ? ` · ${latestSale.receipt.tipStaffName}` : ''}</span>
                    <span className="font-mono-num">{formatMoney(latestSale.receipt.totals.tipAmount, currency)}</span>
                  </div>
                )}
                <div className="flex justify-between items-baseline pt-2 border-t border-[#E4E7EC] text-sm font-semibold text-[#0F172A]">
                  <span>Total ({PAYMENT_METHOD_LABELS[latestSale.receipt.paymentMethod]})</span>
                  <span className="font-mono-num">{formatMoney(latestSale.receipt.totals.grandTotal, currency)}</span>
                </div>
                {latestSale.receipt.totals.ewalletApplied > 0 && (
                  <div className="flex justify-between text-[#0F5C4D]">
                    <span>Paid via eWallet</span>
                    <span className="font-mono-num">−{formatMoney(latestSale.receipt.totals.ewalletApplied, currency)}</span>
                  </div>
                )}
                {latestSale.cashTendered !== undefined && (
                  <>
                    <div className="flex justify-between text-[#475569]">
                      <span>Cash tendered</span>
                      <span className="font-mono-num">{formatMoney(latestSale.cashTendered, currency)}</span>
                    </div>
                    <div className="flex justify-between font-semibold text-[#0F5C4D]">
                      <span>Change due</span>
                      <span className="font-mono-num">{formatMoney(latestSale.changeDue ?? 0, currency)}</span>
                    </div>
                  </>
                )}
              </div>

              {(latestSale.receipt.totals.projectedPointsEarned > 0 ||
                latestSale.receipt.ewalletBalanceAfter !== undefined) && (
                <p className="text-xs text-[#64748B] font-mono-num">
                  Earned +{latestSale.receipt.totals.projectedPointsEarned} pts
                  {latestSale.receipt.pointsBalanceAfter !== undefined
                    ? ` · Points: ${latestSale.receipt.pointsBalanceAfter.toLocaleString('en-ZA')}`
                    : ''}
                  {latestSale.receipt.ewalletBalanceAfter !== undefined
                    ? ` · eWallet: ${formatMoney(latestSale.receipt.ewalletBalanceAfter, currency)}`
                    : ''}
                </p>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="flex-1 h-10 px-3 text-xs font-medium text-[#0F172A] bg-white border border-[#D0D5DD] hover:border-[#0F5C4D] rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print receipt
                </button>
                {customerPhone.trim() && (
                  <a
                    href={buildWhatsAppUrl(
                      customerPhone,
                      `Receipt ${latestSale.receipt.reference} from ${settings.businessName}: ${formatMoney(latestSale.receipt.totals.grandTotal, currency)} paid (${PAYMENT_METHOD_LABELS[latestSale.receipt.paymentMethod]}). Thank you!`,
                      profile.phoneCountryCode
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 h-10 px-3 text-xs font-medium text-[#0F5C4D] bg-[#EAF3F1] hover:bg-[#DCECE8] rounded-lg inline-flex items-center justify-center gap-1.5"
                  >
                    WhatsApp
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>

              <button
                type="button"
                onClick={resetTicket}
                className="w-full h-11 text-sm font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B4A3E] rounded-lg cursor-pointer"
              >
                New sale
              </button>
            </div>
          ) : (
            <form onSubmit={handleCompleteSale} className="divide-y divide-[#E4E7EC]">
              {/* Customer Header */}
              <div className="p-4 space-y-2.5 bg-[#F8FAFC]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#0F172A] inline-flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-[#0F5C4D]" />
                    {selectedClient ? selectedClient.fullName : 'Walk-in customer'}
                  </span>
                  <div className="flex items-center gap-2">
                    {selectedClient && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedClientId('');
                          setCustomerName('');
                          setCustomerPhone('');
                          setRequestedPoints(0);
                          setRequestedEwallet(0);
                          setUseFullWallet(false);
                        }}
                        className="text-[11px] text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowClientPicker((v) => !v)}
                      className="text-xs font-semibold text-[#0F5C4D] hover:underline cursor-pointer"
                    >
                      {showClientPicker ? 'Close' : 'Find client'}
                    </button>
                  </div>
                </div>

                {showClientPicker ? (
                  <div className="space-y-2">
                    <input
                      type="text"
                      value={clientQuery}
                      onChange={(e) => setClientQuery(e.target.value)}
                      placeholder="Search existing clients..."
                      className="w-full h-8 px-2.5 text-xs bg-white border border-[#D0D5DD] rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                    />
                    <div className="max-h-40 overflow-y-auto bg-white border border-[#E4E7EC] rounded-lg divide-y divide-[#E4E7EC]">
                      {filteredClients.map((c) => {
                        const acc = findLoyaltyAccount(rewards, c);
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              setSelectedClientId(c.id);
                              setCustomerName(c.fullName);
                              setCustomerPhone(c.phone || '');
                              setShowClientPicker(false);
                              setClientQuery('');
                            }}
                            className="w-full px-3 py-2 text-left text-xs hover:bg-[#F8FAFC] flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <span className="font-medium text-[#0F172A] truncate">
                              {c.fullName}
                              {c.phone ? ` · ${c.phone}` : ''}
                            </span>
                            {acc && (
                              <span className="font-mono-num text-[11px] text-[#0F5C4D] shrink-0">
                                {acc.pointsBalance} pts
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  !selectedClient && (
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="Name (optional)"
                        className="h-8 px-2.5 text-xs bg-white border border-[#D0D5DD] rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                      />
                      <input
                        type="tel"
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        placeholder={profile.phonePlaceholder}
                        className="h-8 px-2.5 text-xs font-mono-num bg-white border border-[#D0D5DD] rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                      />
                    </div>
                  )
                )}

                {(memberInfo.active || loyaltyAccount) && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#0F5C4D] font-mono-num">
                    {memberInfo.active && (
                      <label className="inline-flex items-center gap-1.5 cursor-pointer font-sans">
                        <input
                          type="checkbox"
                          checked={applyMemberDiscount}
                          onChange={(e) => setApplyMemberDiscount(e.target.checked)}
                          className="accent-[#0F5C4D]"
                        />
                        <span>
                          {memberInfo.tierName} (−{memberInfo.discountPercent}%)
                        </span>
                      </label>
                    )}
                    {loyaltyAccount && (
                      <span>
                        {loyaltyAccount.pointsBalance.toLocaleString('en-ZA')} pts · eWallet{' '}
                        {formatMoney(loyaltyAccount.ewalletBalance, currency)}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Ticket Line Items */}
              <div className="p-4 space-y-2 max-h-60 overflow-y-auto">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#0F172A]">
                    Ticket ({items.reduce((s, i) => s + i.qty, 0)} items)
                  </span>
                  {linkedBookingId && (
                    <button
                      type="button"
                      onClick={() => setLinkedBookingId(null)}
                      className="text-[11px] text-[#0F5C4D] hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      Linked booking <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
                {items.length === 0 ? (
                  <p className="py-6 text-center text-xs text-[#94A3B8]">
                    Tap any service, product, or open order on the left to start ringing up.
                  </p>
                ) : (
                  <div className="divide-y divide-[#E4E7EC]">
                    {items.map((it) => (
                      <div key={it.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0 flex-1">
                          <p className="font-medium text-[#0F172A] truncate">{it.name}</p>
                          <p className="text-[11px] text-[#64748B] font-mono-num">
                            {formatMoney(it.unitPrice, currency)} ea{it.taxExempt ? ' · Exempt' : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <div className="inline-flex items-center border border-[#D0D5DD] rounded-md">
                            <button
                              type="button"
                              onClick={() => updateItemQty(it.id, -1)}
                              className="w-6 h-6 inline-flex items-center justify-center text-[#475569] hover:text-[#0F172A] cursor-pointer"
                              aria-label="Decrease quantity"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="w-6 text-center font-mono-num font-semibold text-[#0F172A]">
                              {it.qty}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateItemQty(it.id, 1)}
                              className="w-6 h-6 inline-flex items-center justify-center text-[#475569] hover:text-[#0F172A] cursor-pointer"
                              aria-label="Increase quantity"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                          <span className="font-mono-num font-semibold text-[#0F172A] min-w-[60px] text-right">
                            {formatMoney(it.unitPrice * it.qty, currency)}
                          </span>
                          <button
                            type="button"
                            onClick={() => removeItem(it.id)}
                            className="p-1 text-[#94A3B8] hover:text-[#B91C1C] cursor-pointer"
                            aria-label={`Remove ${it.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Promo / Points / eWallet / Tip */}
              <div className="p-4 space-y-3 text-xs">
                <div className="space-y-1.5">
                  <div className="flex gap-1.5">
                    <div className="relative flex-1">
                      <Tag className="w-3.5 h-3.5 text-[#94A3B8] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={promoInput}
                        onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                        placeholder="Promo, coupon, or voucher"
                        className="w-full h-8 pl-8 pr-2.5 font-mono-num uppercase text-xs border border-[#D0D5DD] rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => handleApplyPromo()}
                      className="h-8 px-3 font-semibold text-[#0F5C4D] bg-[#EAF3F1] hover:bg-[#DCECE8] rounded-lg cursor-pointer"
                    >
                      Apply
                    </button>
                  </div>
                  {promoError && <p className="text-[11px] text-[#B91C1C]">{promoError}</p>}
                  {!appliedPromo && quickPromoCodes.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {quickPromoCodes.map((code) => (
                        <button
                          key={code}
                          type="button"
                          onClick={() => handleApplyPromo(code)}
                          className="px-2 py-0.5 text-[11px] font-mono-num bg-[#F2F4F7] hover:bg-[#E4E7EC] text-[#334155] rounded cursor-pointer"
                        >
                          {code}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {loyaltyAccount && (loyaltyAccount.pointsBalance > 0 || loyaltyAccount.ewalletBalance > 0) && (
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    {loyaltyAccount.pointsBalance > 0 && (
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={requestedPoints > 0}
                          onChange={(e) =>
                            setRequestedPoints(
                              e.target.checked ? previewTotals.maxRedeemablePoints : 0
                            )
                          }
                          className="accent-[#0F5C4D]"
                        />
                        <Sparkles className="w-3 h-3 text-[#0F5C4D]" />
                        <span>Redeem pts ({previewTotals.maxRedeemablePoints})</span>
                      </label>
                    )}
                    {loyaltyAccount.ewalletBalance > 0 && (
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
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
                          className="accent-[#0F5C4D]"
                        />
                        <Wallet className="w-3 h-3 text-[#0F5C4D]" />
                        <span>Use eWallet</span>
                      </label>
                    )}
                  </div>
                )}

                {/* Tip strip */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-[#475569] inline-flex items-center gap-1">
                      <Gift className="w-3 h-3 text-[#0F5C4D]" />
                      Tip
                    </span>
                    <div className="flex items-center gap-1 p-0.5 bg-[#F2F4F7] rounded-md">
                      {(['none', '5', '10', '15', '20', 'custom'] as TipPreset[]).map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setTipPreset(p)}
                          className={`px-2 py-0.5 text-[11px] font-medium rounded cursor-pointer ${
                            tipPreset === p ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#64748B]'
                          }`}
                        >
                          {p === 'none' ? '0%' : p === 'custom' ? 'Edit' : `${p}%`}
                        </button>
                      ))}
                    </div>
                  </div>
                  {(tipPreset === 'custom' || (tipAmount > 0 && data.staff.length > 0)) && (
                    <div className="grid grid-cols-2 gap-2">
                      {tipPreset === 'custom' && (
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={customTip}
                          onChange={(e) => setCustomTip(e.target.value)}
                          placeholder={`Tip (${currency})`}
                          className="h-8 px-2.5 font-mono-num border border-[#D0D5DD] rounded-lg"
                        />
                      )}
                      {tipAmount > 0 && data.staff.length > 0 && (
                        <select
                          value={tipStaffId}
                          onChange={(e) => setTipStaffId(e.target.value)}
                          className="h-8 px-2 border border-[#D0D5DD] rounded-lg bg-white"
                        >
                          <option value="">Pooled tip</option>
                          {data.staff.map((st) => (
                            <option key={st.id} value={st.id}>
                              {st.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Payment method, tax, cash calculator */}
              <div className="p-4 space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-[#64748B]">Payment method</span>
                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                      className="w-full h-9 px-2.5 border border-[#D0D5DD] rounded-lg bg-white text-[#0F172A] font-medium"
                    >
                      {profile.paymentMethods.map((m) => (
                        <option key={m} value={m}>
                          {PAYMENT_METHOD_LABELS[m]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-[#64748B]">Tax</span>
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
                      className="w-full h-9 px-2.5 border border-[#D0D5DD] rounded-lg bg-white text-[#0F172A]"
                    >
                      {availableTaxRegimes.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.label} ({r.mode})
                        </option>
                      ))}
                      <option value="__exempt__">Exempt (0%)</option>
                    </select>
                  </label>
                </div>

                {paymentMethod === 'cash' && previewTotals.amountDue > 0 && (
                  <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E4E7EC] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[#475569]">Cash tendered</span>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={cashTendered}
                        onChange={(e) => setCashTendered(e.target.value)}
                        placeholder={String(previewTotals.amountDue)}
                        className="w-28 h-8 px-2.5 text-right font-mono-num bg-white border border-[#D0D5DD] rounded-lg"
                      />
                    </div>
                    {quickCashAmounts.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {quickCashAmounts.map((amt) => (
                          <button
                            key={amt}
                            type="button"
                            onClick={() => setCashTendered(String(amt))}
                            className="px-2 py-1 text-[11px] font-mono-num bg-white border border-[#D0D5DD] hover:border-[#0F5C4D] rounded cursor-pointer"
                          >
                            {amt === previewTotals.amountDue ? 'Exact' : formatMoney(amt, currency)}
                          </button>
                        ))}
                      </div>
                    )}
                    {cashNum > 0 && (
                      <div className="flex justify-between items-center pt-1 border-t border-[#E4E7EC]">
                        <span className={cashShort ? 'text-[#B91C1C] font-medium' : 'text-[#0F5C4D] font-medium'}>
                          {cashShort ? 'Short by' : 'Change due'}
                        </span>
                        <span className={`font-mono-num font-semibold text-sm ${cashShort ? 'text-[#B91C1C]' : 'text-[#0F5C4D]'}`}>
                          {formatMoney(
                            cashShort ? previewTotals.amountDue - cashNum : changeDue,
                            currency
                          )}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                <input
                  type="text"
                  value={paymentRef}
                  onChange={(e) => setPaymentRef(e.target.value)}
                  placeholder="Card auth / EFT / MoMo reference (optional)"
                  className="w-full h-8 px-2.5 font-mono-num text-xs border border-[#D0D5DD] rounded-lg"
                />
              </div>

              {/* Totals & Charge CTA */}
              <div className="p-4 bg-[#F8FAFC] space-y-3">
                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between text-[#475569]">
                    <span>Subtotal</span>
                    <span className="font-mono-num">{formatMoney(previewTotals.subtotal, currency)}</span>
                  </div>
                  {previewTotals.promoDiscount > 0 && (
                    <div className="flex justify-between text-[#0F5C4D]">
                      <span>Code ({appliedPromo?.code})</span>
                      <span className="font-mono-num">−{formatMoney(previewTotals.promoDiscount, currency)}</span>
                    </div>
                  )}
                  {previewTotals.memberDiscount > 0 && (
                    <div className="flex justify-between text-[#0F5C4D]">
                      <span>{memberInfo.tierName}</span>
                      <span className="font-mono-num">−{formatMoney(previewTotals.memberDiscount, currency)}</span>
                    </div>
                  )}
                  {previewTotals.pointsDiscount > 0 && (
                    <div className="flex justify-between text-[#0F5C4D]">
                      <span>Points ({previewTotals.pointsRedeemed} pts)</span>
                      <span className="font-mono-num">−{formatMoney(previewTotals.pointsDiscount, currency)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-[#64748B]">
                    <span>
                      {applyTax && activeTaxRegime.ratePercent > 0
                        ? `${taxLbl} (${activeTaxRegime.ratePercent}% ${activeTaxRegime.mode})`
                        : 'Tax (exempt)'}
                    </span>
                    <span className="font-mono-num">{formatMoney(previewTotals.taxAmount, currency)}</span>
                  </div>
                  {previewTotals.tipAmount > 0 && (
                    <div className="flex justify-between text-[#475569]">
                      <span>Tip{selectedTipStaff ? ` · ${selectedTipStaff.name}` : ''}</span>
                      <span className="font-mono-num">{formatMoney(previewTotals.tipAmount, currency)}</span>
                    </div>
                  )}
                  {previewTotals.ewalletApplied > 0 && (
                    <div className="flex justify-between text-[#0F5C4D]">
                      <span>eWallet applied</span>
                      <span className="font-mono-num">−{formatMoney(previewTotals.ewalletApplied, currency)}</span>
                    </div>
                  )}
                  <div className="flex justify-between items-baseline pt-2 border-t border-[#E4E7EC]">
                    <span className="text-sm font-semibold text-[#0F172A]">Due now</span>
                    <span className="font-display text-2xl font-semibold font-mono-num tabular-nums text-[#0F172A]">
                      {formatMoney(previewTotals.amountDue, currency)}
                    </span>
                  </div>
                </div>

                {submitError && (
                  <p className="text-xs text-[#B91C1C]" role="alert">
                    {submitError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={items.length === 0}
                  className="w-full h-11 px-4 text-sm font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B4A3E] disabled:opacity-45 disabled:cursor-not-allowed rounded-lg inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <CreditCard className="w-4 h-4" />
                  {items.length === 0
                    ? 'Add items to charge'
                    : previewTotals.amountDue <= 0
                    ? 'Settle order'
                    : `Charge ${formatMoney(previewTotals.amountDue, currency)}`}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
