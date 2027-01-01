import { resolveWorkspaceCurrency } from '../data/countryConfig';
import { deductSale } from './inventory';
import { createDefaultBillingEngine } from '../data/enginesConfig';
import { computeLoyaltyTier, createDefaultRewardsState } from '../data/rewardsConfig';
import { todayIso, uid } from '../store/storage';
import type {
  BillingEngineInvoice,
  BillingEnginePayment,
  BillingInvoiceLine,
  GlobalPaymentMethod,
  TaxMode,
  TaxRegime,
} from '../types/engines';
import type {
  LoyaltyAccount,
  LoyaltyTier,
  MembershipBillingInterval,
  OmniGrowData,
  PaymentMethod,
  PaymentRecord,
  RewardLedgerEntry,
  RewardsState,
  SalonBooking,
  SalonClient,
} from '../types/omnigrow';
import { activateMembershipForClient } from './membershipActivation';

export function phoneMatchKey(raw: unknown): string {
  return String(raw ?? '').replace(/\D/g, '').slice(-9);
}

export function resolveActiveTaxRegime(data: OmniGrowData): TaxRegime {
  const regimes = data.billingEngine?.config?.taxRegimes ?? [];
  const activeId = data.billingEngine?.config?.activeTaxRegimeId;
  const matched = regimes.find((r) => r.id === activeId) ?? regimes[0];
  if (matched) {
    return {
      ...matched,
      ratePercent: Math.max(0, Math.min(100, Number(matched.ratePercent) || 0)),
      mode: matched.mode === 'inclusive' ? 'inclusive' : 'exclusive',
    };
  }
  const isUg = data.settings.country === 'UG';
  return isUg
    ? {
        id: 'ug_vat',
        label: 'VAT',
        country: 'Uganda',
        ratePercent: 18,
        mode: 'exclusive',
        registrationLabel: 'TIN',
      }
    : {
        id: 'za_vat',
        label: 'VAT',
        country: 'South Africa',
        ratePercent: 15,
        mode: 'inclusive',
        registrationLabel: 'VAT No.',
      };
}

export function shortTaxLabel(regime: TaxRegime): string {
  const raw = regime.label || 'VAT';
  if (/vat/i.test(raw)) return 'VAT';
  if (/gst/i.test(raw)) return 'GST';
  if (/exempt|zero/i.test(raw)) return 'Tax';
  return raw.replace(/\s*\(.*?\)\s*/g, '').trim() || 'Tax';
}

export interface IntegratedLineItem {
  id: string;
  kind: 'service' | 'fee_plan' | 'membership_tier' | 'custom';
  name: string;
  unitPrice: number;
  qty: number;
  taxExempt?: boolean;
  meta?: {
    tierId?: string;
    tierName?: string;
    billingInterval?: MembershipBillingInterval;
    durationMonths?: number;
  };
}

export interface ResolvedPromoSync {
  code: string;
  label: string;
  source: 'coupon' | 'promotion' | 'voucher' | 'membership_tier' | 'member_code' | 'package';
  recordId?: string;
  discountType: 'percent' | 'fixed' | 'voucher';
  discountPercent: number;
  fixedValue?: number;
  minSpend?: number;
  discountAmount: number;
}

export function findLoyaltyAccount(
  rewards: RewardsState,
  client?: Pick<SalonClient, 'id' | 'phone' | 'normalizedPhone'> | null,
  rawPhone?: string
): LoyaltyAccount | null {
  if (client) {
    const byId = rewards.accounts.find((a) => a.customerId && a.customerId === client.id);
    if (byId) return byId;
  }
  const key = phoneMatchKey(rawPhone || client?.normalizedPhone || client?.phone);
  if (key.length < 9) return null;
  return rewards.accounts.find((a) => phoneMatchKey(a.customerPhone) === key) ?? null;
}

export function getActiveMemberInfo(client?: SalonClient | null): {
  active: boolean;
  tierName: string;
  discountPercent: number;
  discountCode: string;
} {
  const mem = client?.membership;
  if (!mem || mem.status !== 'active') {
    return { active: false, tierName: '', discountPercent: 0, discountCode: '' };
  }
  return {
    active: true,
    tierName: mem.category || 'Member',
    discountPercent: Math.max(0, Math.min(100, Number(mem.discountPercent) || 0)),
    discountCode: (mem.discountCode || '').trim().toUpperCase(),
  };
}

export function resolvePromoCodeSync(
  data: OmniGrowData,
  rewards: RewardsState,
  rawCode: string,
  basketTotal: number
): { match: ResolvedPromoSync | null; error?: string } {
  const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32);
  if (!code) return { match: null };
  const currency = resolveWorkspaceCurrency(
    data.settings,
    data.billingEngine?.config?.defaultCurrency
  );
  const today = todayIso(0);
  const basket = Math.max(0, Number(basketTotal) || 0);

  // 1. Coupons
  const cpn = rewards.coupons.find((c) => c.code.trim().toUpperCase() === code);
  if (cpn) {
    if (!cpn.active) return { match: null, error: 'This coupon is currently paused.' };
    if (cpn.expiresAt && cpn.expiresAt < today) {
      return { match: null, error: `Coupon expired on ${cpn.expiresAt}.` };
    }
    if (cpn.maxUses > 0 && cpn.usedCount >= cpn.maxUses) {
      return { match: null, error: 'This coupon has reached its usage limit.' };
    }
    const minSpend = Math.max(0, Number(cpn.minSpend) || 0);
    if (basket > 0 && basket < minSpend) {
      return { match: null, error: `Minimum spend for ${code} is ${currency} ${minSpend.toLocaleString('en-ZA')}.` };
    }
    const isFixed = cpn.discountType === 'fixed';
    const val = Math.max(0, Number(cpn.value) || 0);
    const amt = isFixed
      ? Math.min(basket, val)
      : Math.round(((basket * Math.min(100, val)) / 100) * 100) / 100;
    return {
      match: {
        code,
        label: cpn.label || 'Coupon discount',
        source: 'coupon',
        recordId: cpn.id,
        discountType: isFixed ? 'fixed' : 'percent',
        discountPercent: isFixed ? 0 : Math.min(100, val),
        fixedValue: isFixed ? val : undefined,
        minSpend,
        discountAmount: Math.round(amt * 100) / 100,
      },
    };
  }

  // 2. Promotions
  const promo = rewards.promotions.find((p) => p.code.trim().toUpperCase() === code);
  if (promo) {
    if (!promo.active) return { match: null, error: 'This promotion is currently paused.' };
    if (promo.endsAt && promo.endsAt < today) {
      return { match: null, error: `Promotion ended on ${promo.endsAt}.` };
    }
    if (promo.usageLimit > 0 && promo.redemptions >= promo.usageLimit) {
      return { match: null, error: 'This promotion has reached its redemption limit.' };
    }
    const minSpend = Math.max(0, Number(promo.minSpend) || 0);
    if (basket > 0 && basket < minSpend) {
      return { match: null, error: `Minimum spend for ${code} is ${currency} ${minSpend.toLocaleString('en-ZA')}.` };
    }
    if (promo.discountType === 'bogo') {
      return {
        match: {
          code,
          label: promo.title || 'BOGO promotion',
          source: 'promotion',
          recordId: promo.id,
          discountType: 'percent',
          discountPercent: 50,
          minSpend,
          discountAmount: Math.round(((basket * 50) / 100) * 100) / 100,
        },
      };
    }
    const isFixed = promo.discountType === 'fixed';
    const val = Math.max(0, Number(promo.value) || 0);
    const amt = isFixed
      ? Math.min(basket, val)
      : Math.round(((basket * Math.min(100, val)) / 100) * 100) / 100;
    return {
      match: {
        code,
        label: promo.title || 'Promotion discount',
        source: 'promotion',
        recordId: promo.id,
        discountType: isFixed ? 'fixed' : 'percent',
        discountPercent: isFixed ? 0 : Math.min(100, val),
        fixedValue: isFixed ? val : undefined,
        minSpend,
        discountAmount: Math.round(amt * 100) / 100,
      },
    };
  }

  // 3. Gift Vouchers
  const vch = rewards.vouchers.find((v) => v.code.trim().toUpperCase() === code);
  if (vch) {
    const bal = Math.max(0, Number(vch.balance) || 0);
    if (vch.status !== 'active' || bal <= 0) {
      return { match: null, error: 'This voucher has already been redeemed or is inactive.' };
    }
    if (vch.expiresAt && vch.expiresAt < today) {
      return { match: null, error: `Voucher expired on ${vch.expiresAt}.` };
    }
    return {
      match: {
        code,
        label: `Gift voucher (${currency} ${bal.toLocaleString('en-ZA')} balance)`,
        source: 'voucher',
        recordId: vch.id,
        discountType: 'voucher',
        discountPercent: 0,
        fixedValue: bal,
        discountAmount: Math.round(Math.min(basket, bal) * 100) / 100,
      },
    };
  }

  // 4. Membership Tier Promo Codes
  for (const tier of data.membershipTiers ?? []) {
    if (!tier.active) continue;
    const tCode = (tier.promoCode ?? '').trim().toUpperCase();
    const pct = Math.max(0, Math.min(100, Number(tier.discountPercent) || 0));
    if (tCode && tCode === code && pct > 0) {
      return {
        match: {
          code,
          label: `${tier.name} member promo`,
          source: 'membership_tier',
          discountType: 'percent',
          discountPercent: pct,
          discountAmount: Math.round(((basket * pct) / 100) * 100) / 100,
        },
      };
    }
  }

  // 5. Personal Active Member Discount Codes
  for (const client of data.clients) {
    const mem = client.membership;
    if (!mem || mem.status !== 'active') continue;
    const mCode = (mem.discountCode ?? '').trim().toUpperCase();
    const pct = Math.max(0, Math.min(100, Number(mem.discountPercent) || 0));
    if (mCode && mCode === code && pct > 0) {
      return {
        match: {
          code,
          label: `${mem.category || 'Member'} personal code`,
          source: 'member_code',
          discountType: 'percent',
          discountPercent: pct,
          discountAmount: Math.round(((basket * pct) / 100) * 100) / 100,
        },
      };
    }
  }

  // 6. Reservation Package Promo Codes
  for (const pkg of data.reservationEngine?.packages ?? []) {
    if (pkg.active === false) continue;
    const pCode = (pkg.discountCode ?? '').trim().toUpperCase();
    const pct = Math.max(0, Math.min(100, Number(pkg.discountPercent) || 0));
    if (pCode && pCode === code && pct > 0) {
      return {
        match: {
          code,
          label: `${pkg.title} package promo`,
          source: 'package',
          discountType: 'percent',
          discountPercent: pct,
          discountAmount: Math.round(((basket * pct) / 100) * 100) / 100,
        },
      };
    }
  }

  return { match: null, error: 'Code not found or inactive.' };
}

export interface IntegratedCheckoutCalcInput {
  items: IntegratedLineItem[];
  promo: ResolvedPromoSync | null;
  memberActive: boolean;
  memberTierName: string;
  memberDiscountPercent: number;
  applyMemberDiscount: boolean;
  availablePoints: number;
  pointsPerHundred: number;
  currencyPerPoint: number;
  requestedPoints: number;
  availableEwallet: number;
  requestedEwalletAmount: number;
  taxRatePercent: number;
  taxMode: TaxMode;
  applyTax: boolean;
  tipAmount: number;
  country: 'ZA' | 'UG';
}

export interface IntegratedCheckoutTotals {
  subtotal: number;
  promoDiscount: number;
  memberDiscountPercent: number;
  memberDiscount: number;
  memberSkippedForPromo: boolean;
  pointsRedeemed: number;
  maxRedeemablePoints: number;
  pointsDiscount: number;
  totalDiscounts: number;
  itemsNet: number;
  taxableNet: number;
  taxAmount: number;
  tipAmount: number;
  grandTotal: number;
  ewalletApplied: number;
  amountDue: number;
  projectedEwalletRemaining: number;
  projectedPointsEarned: number;
  projectedPointsRemaining: number;
  projectedTierAfter: LoyaltyTier;
}

export function computeIntegratedCheckoutTotals(
  input: IntegratedCheckoutCalcInput,
  currentLifetimePoints = 0
): IntegratedCheckoutTotals {
  const round2 = (n: number) => Math.round(n * 100) / 100;
  const subtotal = round2(
    input.items.reduce((sum, item) => sum + Math.max(0, Number(item.unitPrice) || 0) * Math.max(1, item.qty), 0)
  );
  const taxableRaw = round2(
    input.items
      .filter((item) => !item.taxExempt)
      .reduce((sum, item) => sum + Math.max(0, Number(item.unitPrice) || 0) * Math.max(1, item.qty), 0)
  );

  // 1. Promo / coupon / voucher
  let promoDiscount = 0;
  if (input.promo) {
    const minSpend = input.promo.minSpend ?? 0;
    if (!(minSpend > 0 && subtotal < minSpend)) {
      if (input.promo.discountType === 'fixed' || input.promo.discountType === 'voucher') {
        promoDiscount = round2(Math.min(subtotal, Math.max(0, input.promo.fixedValue ?? 0)));
      } else {
        promoDiscount = round2(Math.min(subtotal, (subtotal * input.promo.discountPercent) / 100));
      }
    }
  }
  const afterPromo = Math.max(0, round2(subtotal - promoDiscount));

  // 2. Membership tier discount (anti-double-dip with membership codes)
  const promoIsMembershipCode =
    input.promo?.source === 'membership_tier' || input.promo?.source === 'member_code';
  const memberSkippedForPromo = input.memberActive && input.applyMemberDiscount && promoIsMembershipCode;
  const effectiveMemberPct =
    input.memberActive && input.applyMemberDiscount && !promoIsMembershipCode
      ? Math.max(0, Math.min(100, input.memberDiscountPercent))
      : 0;
  const memberDiscount =
    effectiveMemberPct > 0
      ? round2(Math.min(afterPromo, (afterPromo * effectiveMemberPct) / 100))
      : 0;
  const afterMember = Math.max(0, round2(afterPromo - memberDiscount));

  // 3. Loyalty points redemption (capped by balance and remaining net goods)
  const cpp = Math.max(0, input.currencyPerPoint);
  const availPts = Math.max(0, Math.floor(input.availablePoints));
  const maxByAmount = cpp > 0 ? Math.floor(afterMember / cpp) : 0;
  const maxRedeemablePoints = Math.min(availPts, maxByAmount);
  const pointsRedeemed = Math.min(Math.max(0, Math.floor(input.requestedPoints)), maxRedeemablePoints);
  const pointsDiscount = round2(pointsRedeemed * cpp);

  const itemsNet = Math.max(0, round2(afterMember - pointsDiscount));
  const totalDiscounts = round2(promoDiscount + memberDiscount + pointsDiscount);

  // 4. Tax (applied proportionally to non-exempt items AFTER discounts; NEVER on tips)
  const discountRatio = subtotal > 0 ? itemsNet / subtotal : 0;
  const taxableNet = Math.max(0, round2(taxableRaw * discountRatio));
  const rate = input.applyTax ? Math.max(0, Math.min(100, Number(input.taxRatePercent) || 0)) / 100 : 0;
  const taxAmount =
    rate <= 0
      ? 0
      : input.taxMode === 'inclusive'
      ? round2(taxableNet - taxableNet / (1 + rate))
      : round2(taxableNet * rate);

  // 5. Tip (non-taxable gratuity, never discounted)
  const tipAmount = Math.max(0, round2(Number(input.tipAmount) || 0));

  const grandTotal =
    input.taxMode === 'inclusive'
      ? round2(itemsNet + tipAmount)
      : round2(itemsNet + taxAmount + tipAmount);

  // 6. eWallet balance deduction (applies to grand total including tax + tip)
  const availWallet = Math.max(0, round2(input.availableEwallet));
  const ewalletApplied = round2(Math.min(Math.max(0, input.requestedEwalletAmount), availWallet, grandTotal));
  const amountDue = Math.max(0, round2(grandTotal - ewalletApplied));

  // 7. Projected rewards earn on post-discount net spend (excluding tax if exclusive, excluding tip)
  const earnBase = input.taxMode === 'inclusive' ? Math.max(0, itemsNet - taxAmount) : itemsNet;
  const pointsDenom = input.country === 'UG' ? 10000 : 100;
  const projectedPointsEarned =
    input.pointsPerHundred > 0 ? Math.floor((earnBase / pointsDenom) * input.pointsPerHundred) : 0;

  return {
    subtotal,
    promoDiscount,
    memberDiscountPercent: effectiveMemberPct,
    memberDiscount,
    memberSkippedForPromo,
    pointsRedeemed,
    maxRedeemablePoints,
    pointsDiscount,
    totalDiscounts,
    itemsNet,
    taxableNet,
    taxAmount,
    tipAmount,
    grandTotal,
    ewalletApplied,
    amountDue,
    projectedEwalletRemaining: Math.max(0, round2(availWallet - ewalletApplied)),
    projectedPointsEarned,
    projectedPointsRemaining: Math.max(0, availPts - pointsRedeemed + projectedPointsEarned),
    projectedTierAfter: computeLoyaltyTier(Math.max(0, currentLifetimePoints) + projectedPointsEarned),
  };
}

function toGlobalPaymentMethod(m: PaymentMethod): GlobalPaymentMethod {
  if (m === 'card_pos' || m === 'verto_card' || m === 'yoco' || m === 'ikhokho' || m === 'snapscan') {
    return 'card';
  }
  if (m === 'mobile_money') return 'mobile_money';
  if (m === 'cash') return 'cash';
  return 'bank_transfer';
}

export interface IntegratedCheckoutCommitInput {
  existingBookingId?: string;
  selectedClientId?: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  items: IntegratedLineItem[];
  promo: ResolvedPromoSync | null;
  applyMemberDiscount: boolean;
  requestedPoints: number;
  requestedEwalletAmount: number;
  taxRegime: TaxRegime;
  applyTax: boolean;
  tipAmount: number;
  tipStaffId?: string;
  tipStaffName?: string;
  paymentMethod: PaymentMethod;
  paymentRef?: string;
  paymentReceivedNow: boolean;
  notes?: string;
}

export interface IntegratedCheckoutReceipt {
  reference: string;
  invoiceNumber: string;
  bookingId: string;
  clientId: string;
  customerName: string;
  items: IntegratedLineItem[];
  totals: IntegratedCheckoutTotals;
  taxLabel: string;
  taxRatePercent: number;
  taxMode: TaxMode;
  promoCode?: string;
  memberTierName?: string;
  tipStaffName?: string;
  paymentMethod: PaymentMethod;
  paymentReceivedNow: boolean;
  pointsBalanceAfter?: number;
  ewalletBalanceAfter?: number;
  tierAfter?: LoyaltyTier;
  membershipActivated: boolean;
  issuedAt: string;
}

export function applyIntegratedCheckout(
  prev: OmniGrowData,
  input: IntegratedCheckoutCommitInput
): { nextData: OmniGrowData; receipt: IntegratedCheckoutReceipt } {
  const today = todayIso(0);
  const currency = resolveWorkspaceCurrency(
    prev.settings,
    prev.billingEngine?.config?.defaultCurrency
  );
  const rewardsBase: RewardsState = prev.rewards
    ? {
        ...prev.rewards,
        promotions: [...prev.rewards.promotions],
        coupons: [...prev.rewards.coupons],
        vouchers: [...prev.rewards.vouchers],
        accounts: [...prev.rewards.accounts],
        ledger: [...prev.rewards.ledger],
      }
    : createDefaultRewardsState(prev);

  // 1. Resolve or create client
  const phoneKey = phoneMatchKey(input.customerPhone);
  let clients = [...prev.clients];
  let client =
    (input.selectedClientId ? clients.find((c) => c.id === input.selectedClientId) : undefined) ??
    (phoneKey.length >= 9
      ? clients.find((c) => phoneMatchKey(c.normalizedPhone || c.phone) === phoneKey)
      : undefined);

  if (!client) {
    client = {
      id: uid('cli'),
      fullName: input.customerName.trim() || 'Walk-in guest',
      phone: input.customerPhone.trim(),
      normalizedPhone: input.customerPhone.replace(/\D/g, '').slice(-10),
      email: input.customerEmail?.trim() || undefined,
      notes: 'Created via integrated checkout',
      createdAt: today,
    };
    clients.push(client);
  } else if (input.customerEmail?.trim() && !client.email) {
    client = { ...client, email: input.customerEmail.trim() };
    clients = clients.map((c) => (c.id === client!.id ? client! : c));
  }

  // 2. Loyalty account & member status
  let account = findLoyaltyAccount(rewardsBase, client, input.customerPhone);
  const memberInfo = getActiveMemberInfo(client);

  // 3. Authoritative totals
  const totals = computeIntegratedCheckoutTotals(
    {
      items: input.items,
      promo: input.promo,
      memberActive: memberInfo.active,
      memberTierName: memberInfo.tierName,
      memberDiscountPercent: memberInfo.discountPercent,
      applyMemberDiscount: input.applyMemberDiscount,
      availablePoints: account?.pointsBalance ?? 0,
      pointsPerHundred: rewardsBase.pointsPerHundred,
      currencyPerPoint: rewardsBase.currencyPerPoint,
      requestedPoints: input.requestedPoints,
      availableEwallet: account?.ewalletBalance ?? 0,
      requestedEwalletAmount: input.requestedEwalletAmount,
      taxRatePercent: input.taxRegime.ratePercent,
      taxMode: input.taxRegime.mode,
      applyTax: input.applyTax,
      tipAmount: input.tipAmount,
      country: prev.settings.country,
    },
    account?.lifetimePoints ?? 0
  );

  // 4. Create reference & Billing Engine tax invoice
  const billingState = prev.billingEngine
    ? {
        config: { ...prev.billingEngine.config },
        invoices: [...prev.billingEngine.invoices],
      }
    : createDefaultBillingEngine(prev.settings.businessName, prev.settings.sector, prev.settings.country);
  const seq = billingState.config.nextInvoiceSeq || 1001;
  const invoiceNumber = `${billingState.config.invoicePrefix || 'INV'}-${seq}`;
  billingState.config.nextInvoiceSeq = seq + 1;
  const reference = `CHK-${uid('o').slice(-6).toUpperCase()}`;
  const taxLbl = shortTaxLabel(input.taxRegime);

  const invoiceLines: BillingInvoiceLine[] = input.items.map((item, idx) => ({
    id: `ln_${idx + 1}`,
    description: item.name,
    qty: Math.max(1, item.qty),
    unitPrice: Math.max(0, item.unitPrice),
    taxExempt: !input.applyTax || Boolean(item.taxExempt),
  }));
  if (totals.tipAmount > 0) {
    invoiceLines.push({
      id: 'ln_tip',
      description: input.tipStaffName ? `Tip / gratuity — ${input.tipStaffName}` : 'Tip / gratuity',
      qty: 1,
      unitPrice: totals.tipAmount,
      taxExempt: true,
    });
  }

  const invoicePayments: BillingEnginePayment[] = [];
  if (totals.ewalletApplied > 0) {
    invoicePayments.push({
      id: uid('ipay'),
      amount: totals.ewalletApplied,
      method: 'cash',
      reference: `EWALLET-${reference}`,
      paidAt: today,
      note: 'Paid from customer eWallet balance',
    });
  }
  const externalSettled = input.paymentReceivedNow ? totals.amountDue : 0;
  if (externalSettled > 0) {
    invoicePayments.push({
      id: uid('ipay'),
      amount: externalSettled,
      method: toGlobalPaymentMethod(input.paymentMethod),
      reference: input.paymentRef?.trim() || reference,
      paidAt: today,
      note: 'Collected at integrated checkout',
    });
  }
  const totalPaidNow = Math.round((totals.ewalletApplied + externalSettled) * 100) / 100;
  const balanceDue = Math.max(0, Math.round((totals.grandTotal - totalPaidNow) * 100) / 100);
  const fullySettled = balanceDue <= 0;

  const newInvoice: BillingEngineInvoice = {
    id: uid('inv'),
    invoiceNumber,
    customerName: client.fullName,
    customerEmail: client.email,
    customerPhone: client.phone,
    currency: currency as BillingEngineInvoice['currency'],
    billingCycle: 'one_time',
    status: fullySettled ? 'paid' : totalPaidNow > 0 ? 'partial' : 'issued',
    issueDate: today,
    dueDate: today,
    taxRegimeLabel: input.applyTax ? taxLbl : 'Tax-exempt',
    taxRatePercent: input.applyTax ? input.taxRegime.ratePercent : 0,
    taxMode: input.taxRegime.mode,
    discountLabel: [
      input.promo && totals.promoDiscount > 0 ? input.promo.code : '',
      totals.memberDiscount > 0 ? `${memberInfo.tierName} (-${totals.memberDiscountPercent}%)` : '',
      totals.pointsRedeemed > 0 ? `${totals.pointsRedeemed} pts` : '',
    ]
      .filter(Boolean)
      .join(' + ') || undefined,
    discountType: totals.totalDiscounts > 0 ? 'fixed' : undefined,
    discountValue: totals.totalDiscounts > 0 ? totals.totalDiscounts : undefined,
    lines: invoiceLines,
    subtotal: Math.round((totals.subtotal + totals.tipAmount) * 100) / 100,
    discountTotal: totals.totalDiscounts,
    taxTotal: totals.taxAmount,
    total: totals.grandTotal,
    amountPaid: totalPaidNow,
    balanceDue,
    instalments: [],
    payments: invoicePayments,
    notes: [
      `Checkout ref: ${reference}`,
      totals.tipAmount > 0
        ? `Tip: ${currency} ${totals.tipAmount}${input.tipStaffName ? ` (${input.tipStaffName})` : ''}`
        : '',
      totals.projectedPointsEarned > 0 && fullySettled
        ? `Loyalty earned: +${totals.projectedPointsEarned} pts`
        : '',
      input.notes?.trim() || '',
    ]
      .filter(Boolean)
      .join('\n'),
    sourceReservationId: input.existingBookingId,
    createdAt: today,
  };
  billingState.invoices.unshift(newInvoice);

  // 5. Update Rewards (coupons, promos, vouchers, points, eWallet, ledger)
  const newLedger: RewardLedgerEntry[] = [];
  if (input.promo?.source === 'coupon' && input.promo.recordId && totals.promoDiscount > 0) {
    rewardsBase.coupons = rewardsBase.coupons.map((c) =>
      c.id === input.promo!.recordId ? { ...c, usedCount: c.usedCount + 1 } : c
    );
    newLedger.push({
      id: uid('led'),
      type: 'coupon_redeem',
      customerName: client.fullName,
      label: `Checkout coupon ${input.promo.code} (${invoiceNumber})`,
      amount: -totals.promoDiscount,
      unit: 'currency',
      reference,
      createdAt: today,
    });
  } else if (input.promo?.source === 'promotion' && input.promo.recordId && totals.promoDiscount > 0) {
    rewardsBase.promotions = rewardsBase.promotions.map((p) =>
      p.id === input.promo!.recordId ? { ...p, redemptions: p.redemptions + 1 } : p
    );
    newLedger.push({
      id: uid('led'),
      type: 'coupon_redeem',
      customerName: client.fullName,
      label: `Checkout promo ${input.promo.code} (${invoiceNumber})`,
      amount: -totals.promoDiscount,
      unit: 'currency',
      reference,
      createdAt: today,
    });
  } else if (input.promo?.source === 'voucher' && input.promo.recordId && totals.promoDiscount > 0) {
    rewardsBase.vouchers = rewardsBase.vouchers.map((v) => {
      if (v.id !== input.promo!.recordId) return v;
      const nextBal = Math.max(0, Math.round((v.balance - totals.promoDiscount) * 100) / 100);
      return { ...v, balance: nextBal, status: nextBal <= 0 ? 'redeemed' : 'active' };
    });
    newLedger.push({
      id: uid('led'),
      type: 'voucher_redeem',
      customerName: client.fullName,
      label: `Checkout voucher ${input.promo.code} (${invoiceNumber})`,
      amount: -totals.promoDiscount,
      unit: 'currency',
      reference,
      createdAt: today,
    });
  }

  const earnedPoints = fullySettled ? totals.projectedPointsEarned : 0;
  if (totals.pointsRedeemed > 0 || totals.ewalletApplied > 0 || earnedPoints > 0) {
    if (!account && earnedPoints > 0) {
      account = {
        id: uid('loy'),
        customerId: client.id,
        customerName: client.fullName,
        customerPhone: client.phone,
        pointsBalance: 0,
        lifetimePoints: 0,
        ewalletBalance: 0,
        tier: 'Bronze',
        updatedAt: today,
      };
      rewardsBase.accounts.unshift(account);
    }
    if (account) {
      const nextPoints = Math.max(0, account.pointsBalance - totals.pointsRedeemed + earnedPoints);
      const nextLifetime = account.lifetimePoints + earnedPoints;
      const nextWallet = Math.max(0, Math.round((account.ewalletBalance - totals.ewalletApplied) * 100) / 100);
      const nextTier = computeLoyaltyTier(nextLifetime);
      account = {
        ...account,
        pointsBalance: nextPoints,
        lifetimePoints: nextLifetime,
        ewalletBalance: nextWallet,
        tier: nextTier,
        updatedAt: today,
      };
      rewardsBase.accounts = rewardsBase.accounts.map((a) => (a.id === account!.id ? account! : a));

      if (totals.pointsRedeemed > 0) {
        newLedger.push({
          id: uid('led'),
          type: 'points_redeem',
          customerName: client.fullName,
          label: `Redeemed ${totals.pointsRedeemed} pts (-${currency} ${totals.pointsDiscount}) · ${invoiceNumber}`,
          amount: -totals.pointsRedeemed,
          unit: 'points',
          reference,
          createdAt: today,
        });
      }
      if (totals.ewalletApplied > 0) {
        newLedger.push({
          id: uid('led'),
          type: 'ewallet_spend',
          customerName: client.fullName,
          label: `eWallet payment · ${invoiceNumber}`,
          amount: -totals.ewalletApplied,
          unit: 'currency',
          reference,
          createdAt: today,
        });
      }
      if (earnedPoints > 0) {
        newLedger.push({
          id: uid('led'),
          type: 'points_earn',
          customerName: client.fullName,
          label: `Earned on ${invoiceNumber} checkout`,
          amount: earnedPoints,
          unit: 'points',
          reference,
          createdAt: today,
        });
      }
    }
  }
  rewardsBase.ledger = [...newLedger, ...rewardsBase.ledger];

  // 6. Update existing booking or record new checkout booking
  const nowIso = new Date().toISOString();
  const paymentLines: PaymentRecord[] = [];
  if (totals.ewalletApplied > 0) {
    paymentLines.push({
      id: uid('pay'),
      amount: totals.ewalletApplied,
      method: 'other_pos',
      reference: `EWALLET-${reference}`,
      date: today,
      recordedAt: nowIso,
      note: `eWallet tender (${invoiceNumber})`,
    });
  }
  if (externalSettled > 0) {
    paymentLines.push({
      id: uid('pay'),
      amount: externalSettled,
      method: input.paymentMethod,
      reference: input.paymentRef?.trim() || reference,
      date: today,
      recordedAt: nowIso,
      note: `Integrated checkout (${invoiceNumber})`,
    });
  }

  const checkoutNotes = [
    `Integrated checkout: ${reference} (${invoiceNumber})`,
    input.promo && totals.promoDiscount > 0 ? `Promo ${input.promo.code}: -${currency} ${totals.promoDiscount}` : '',
    totals.memberDiscount > 0 ? `Member ${memberInfo.tierName} (-${totals.memberDiscountPercent}%): -${currency} ${totals.memberDiscount}` : '',
    totals.pointsRedeemed > 0 ? `Points redeemed: ${totals.pointsRedeemed} pts (-${currency} ${totals.pointsDiscount})` : '',
    input.applyTax && totals.taxAmount > 0 ? `${taxLbl} (${input.taxRegime.ratePercent}% ${input.taxRegime.mode}): ${currency} ${totals.taxAmount}` : '',
    totals.tipAmount > 0 ? `Tip: ${currency} ${totals.tipAmount}${input.tipStaffName ? ` (${input.tipStaffName})` : ''}` : '',
    totals.ewalletApplied > 0 ? `eWallet used: -${currency} ${totals.ewalletApplied}` : '',
    earnedPoints > 0 ? `Points earned: +${earnedPoints} pts` : '',
    input.notes?.trim() || '',
  ]
    .filter(Boolean)
    .join('\n');

  let bookings = [...prev.bookings];
  let bookingId = input.existingBookingId || uid('co');
  const summaryLabel = input.items.map((i) => (i.qty > 1 ? `${i.name} ×${i.qty}` : i.name)).join(', ');

  let savedBooking: SalonBooking | undefined;
  if (input.existingBookingId && bookings.some((b) => b.id === input.existingBookingId)) {
    bookings = bookings.map((b) => {
      if (b.id !== input.existingBookingId) return b;
      const updated: SalonBooking = {
        ...b,
        price: totals.grandTotal,
        depositStatus: fullySettled ? 'paid' : totalPaidNow > 0 ? 'requested' : b.depositStatus,
        stage: fullySettled ? 'visited' : b.stage === 'booked' ? 'confirmed' : b.stage,
        payments: [...b.payments, ...paymentLines],
        notes: [b.notes, checkoutNotes].filter(Boolean).join('\n\n'),
        localFulfillment: {
          ...(b.localFulfillment ?? {}),
          paymentPlan: 'full',
          tipAmount: totals.tipAmount || undefined,
          tipStaffId: input.tipStaffId || undefined,
          tipStaffName: input.tipStaffName || undefined,
          ewalletApplied: totals.ewalletApplied || undefined,
          pointsRedeemed: totals.pointsRedeemed || undefined,
          pointsDiscountAmount: totals.pointsDiscount || undefined,
          memberDiscountAmount: totals.memberDiscount || undefined,
          memberDiscountPercent: totals.memberDiscountPercent || undefined,
          taxAmount: input.applyTax ? totals.taxAmount : 0,
          taxRatePercent: input.applyTax ? input.taxRegime.ratePercent : 0,
          taxMode: input.taxRegime.mode,
          taxLabel: taxLbl,
          invoiceNumber,
        },
      };
      savedBooking = updated;
      return updated;
    });
  } else {
    const newBooking: SalonBooking = {
      id: bookingId,
      clientId: client.id,
      serviceId: input.items[0]?.id || 'custom',
      serviceName: summaryLabel,
      staffId: input.tipStaffId || '',
      staffName: input.tipStaffName || '',
      date: today,
      time: new Date().toTimeString().slice(0, 5),
      partySize: input.items.reduce((s, i) => s + Math.max(1, i.qty), 0),
      unitPrice: totals.grandTotal,
      pricingBasis: 'per_booking',
      price: totals.grandTotal,
      depositRequired: totals.grandTotal,
      depositStatus: fullySettled ? 'paid' : 'requested',
      stage: fullySettled ? 'visited' : 'confirmed',
      payments: paymentLines,
      notes: checkoutNotes,
      source: 'onepage_checkout',
      localFulfillment: {
        paymentPlan: 'full',
        tipAmount: totals.tipAmount || undefined,
        tipStaffId: input.tipStaffId || undefined,
        tipStaffName: input.tipStaffName || undefined,
        ewalletApplied: totals.ewalletApplied || undefined,
        pointsRedeemed: totals.pointsRedeemed || undefined,
        pointsDiscountAmount: totals.pointsDiscount || undefined,
        memberDiscountAmount: totals.memberDiscount || undefined,
        memberDiscountPercent: totals.memberDiscountPercent || undefined,
        taxAmount: input.applyTax ? totals.taxAmount : 0,
        taxRatePercent: input.applyTax ? input.taxRegime.ratePercent : 0,
        taxMode: input.taxRegime.mode,
        taxLabel: taxLbl,
        invoiceNumber,
      },
      createdAt: today,
    };
    savedBooking = newBooking;
    bookings = [newBooking, ...bookings];
  }

  let nextData: OmniGrowData = {
    ...prev,
    clients,
    bookings,
    rewards: rewardsBase,
    billingEngine: billingState,
  };

  // 7. Auto-activate membership if a membership tier was purchased and paid in full
  let membershipActivated = false;
  const memItem = input.items.find((i) => i.kind === 'membership_tier' && i.meta?.tierId);
  if (memItem && fullySettled && client.membership?.status !== 'active') {
    const tier = (nextData.membershipTiers ?? []).find((t) => t.id === memItem.meta?.tierId);
    const updatedClients = nextData.clients.map((c) =>
      c.id === client!.id
        ? {
            ...c,
            membership: {
              status: 'pending_payment' as const,
              civicrmStatus: 'pending' as const,
              memberNumber: c.membership?.memberNumber || '',
              certificateNumber: c.membership?.certificateNumber || '',
              category: tier?.name || memItem.meta?.tierName || memItem.name,
              tierId: tier?.id,
              durationMonths: tier?.durationMonths ?? memItem.meta?.durationMonths ?? 12,
              graceDays: tier?.graceDays ?? 30,
              sourceBookingId: bookingId,
              linkedInvoiceId: newInvoice.id,
              linkedInvoiceNumber: invoiceNumber,
              paidAmount: totalPaidNow,
              pointsAwarded: 0,
              discountPercent: tier?.discountPercent ?? 0,
              discountCode: c.membership?.discountCode || '',
              renewals: c.membership?.renewals ?? 0,
            },
          }
        : c
    );
    nextData = { ...nextData, clients: updatedClients };
    const activated = activateMembershipForClient(nextData, client.id, savedBooking);
    nextData = activated.nextData;
    membershipActivated = activated.activatedNow;
  }

  // 8. Take sold products out of stock. Settling an existing order does not deduct.
  if (!input.existingBookingId) {
    nextData = deductSale(nextData, input.items, reference);
  }

  return {
    nextData,
    receipt: {
      reference,
      invoiceNumber,
      bookingId,
      clientId: client.id,
      customerName: client.fullName,
      items: input.items,
      totals,
      taxLabel: taxLbl,
      taxRatePercent: input.applyTax ? input.taxRegime.ratePercent : 0,
      taxMode: input.taxRegime.mode,
      promoCode: input.promo && totals.promoDiscount > 0 ? input.promo.code : undefined,
      memberTierName: totals.memberDiscount > 0 ? memberInfo.tierName : undefined,
      tipStaffName: totals.tipAmount > 0 ? input.tipStaffName : undefined,
      paymentMethod: input.paymentMethod,
      paymentReceivedNow: input.paymentReceivedNow,
      pointsBalanceAfter: account?.pointsBalance,
      ewalletBalanceAfter: account?.ewalletBalance,
      tierAfter: account?.tier,
      membershipActivated,
      issuedAt: today,
    },
  };
}
