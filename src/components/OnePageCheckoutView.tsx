import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  ExternalLink,
  Gift,
  Landmark,
  Loader2,
  MapPin,
  MessageCircle,
  Minus,
  Package,
  Plus,
  Scissors,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sliders,
  Smartphone,
  Store,
  Tag,
  Ticket,
  Trash2,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { formatMoney } from '../data/countryConfig';
import type { GlobalCurrencyCode } from '../types/engines';
import { OnePageCustomizerDrawer } from './OnePageCustomizerDrawer';
import {
  type ResolvedOnePageConfig,
  buildDefaultOnePageConfig,
  clearLocalOnePageConfig,
  formatOnePageCta,
  isSafeMediaUrl,
  loadLocalOnePageConfig,
  parseEmbedVideoUrl,
  resolveOnePageConfig,
  saveLocalOnePageConfig,
} from '../utils/onePageConfig';
import {
  type SplitBreakdown,
  calculateSplitBreakdown,
  formatSplitFeeBearerLabel,
} from '../utils/paystackSplit';
import {
  DEFAULT_RETURNS_POLICY_TEXT,
  DEFAULT_SPOILED_GOODS_POLICY_TEXT,
  formatCommissionRefundPolicy,
  formatEventPayoutSchedule,
  isFarmProduceCategory,
} from '../utils/productCategories';
import {
  type FlutterwaveSplitBreakdown,
  calculateFlutterwaveSplitBreakdown,
  formatFlutterwaveFeeBearerLabel,
} from '../utils/flutterwaveSplit';
import type {
  FashionProductDetails,
  HairProductDetails,
  HoneyProductDetails,
  MushroomProductDetails,
  OnePagePortalConfig,
  OrangeProductDetails,
  ProductCategory,
  ProductStockStatus,
  VitaminProductDetails,
} from '../types/omnigrow';

interface PublicItemCommerce {
  priceMode?: 'fixed' | 'from' | 'quote';
  cancellationTerms?: string;
  whatsappMessageTemplate?: string;
  businessTypeProfile?: 'salons' | 'caterers' | 'tradespeople' | 'coaches' | 'events' | 'sellers' | 'farmers';
  salonExtras?: {
    hairLengthOrSize?: string;
    addOns?: string;
    bufferMinutes?: number;
  };
  allowDeposit?: boolean;
  depositPercent?: number;
  allowLayBy?: boolean;
  layByDepositPercent?: number;
  layByTermDays?: number;
  allowMobileMoney?: boolean;
  allowCashOnDelivery?: boolean;
  enablePickup?: boolean;
  pickupFee?: number;
  pickupInstructions?: string;
  enablePinDelivery?: boolean;
  pinDeliveryFee?: number;
  deliveryNoteHint?: string;
  enableDistrictBusDelivery?: boolean;
  districtBusFee?: number;
  districtBusRouteHint?: string;
  allowBulkQuote?: boolean;
  category?: ProductCategory;
  hairDetails?: HairProductDetails;
  fashionDetails?: FashionProductDetails;
  vitaminDetails?: VitaminProductDetails;
  orangeDetails?: OrangeProductDetails;
  honeyDetails?: HoneyProductDetails;
  mushroomDetails?: MushroomProductDetails;
}

interface PublicVariantRow {
  id: string;
  size: string;
  variantLabel?: string;
  skuSuffix?: string;
  retailRrp?: number;
  stockCount: number;
  stockStatus?: ProductStockStatus;
  imageUrl?: string;
}

interface PublicPriceOption {
  id: string;
  label: string;
  priceDelta: number;
  kind?: 'option' | 'add_on';
}

interface PublicBundleConfig {
  isPromoBundle: boolean;
  validityMonths: number;
  promoBadge?: string;
  promoStartsAt?: string;
  promoEndsAt?: string;
  billingFrequency?: 'one_time' | 'monthly' | 'annual';
  compareAtValue?: number;
  termsNote?: string;
  includedServices: Array<{ id: string; name: string; quantity: number; unlimited?: boolean }>;
  includedProducts: Array<{ id: string; name: string; variantLabel?: string; quantity: number }>;
  membershipBenefit?: {
    grantMembership: boolean;
    membershipTierName?: string;
    memberDiscountPercent?: number;
    welcomePoints?: number;
  };
}

interface PickupLocationPublic {
  id: string;
  label: string;
  landmark?: string;
  fee: number;
}

type CatalogFilterKey = 'all' | 'bundle' | 'product' | 'service' | 'membership' | 'event';

interface CheckoutItem {
  id: string;
  kind: 'service' | 'fee_plan' | 'membership_tier' | 'event_ticket';
  group: Exclude<CatalogFilterKey, 'all'>;
  name: string;
  description?: string;
  photoUrl?: string;
  categoryLabel?: string;
  brand?: string;
  sku?: string;
  productUnit?: string;
  productStock?: number;
  stockStatus?: ProductStockStatus;
  durationMinutes?: number;
  price: number;
  depositAmount?: number;
  linkedPackageSlug?: string;
  priceOptions?: PublicPriceOption[];
  variantRows?: PublicVariantRow[];
  bundleConfig?: PublicBundleConfig;
  commerce?: PublicItemCommerce;
}

interface CartEntry {
  cartKey: string;
  itemId: string;
  variantId?: string;
  variantLabel?: string;
  optionId?: string;
  optionLabel?: string;
  qty: number;
}

interface CheckoutSitePayload {
  settings: {
    businessName: string;
    slug: string;
    sector: 'school' | 'salon';
    country: 'ZA' | 'UG';
    currency?: GlobalCurrencyCode;
    whatsappNumber?: string;
    requireDeposit?: boolean;
    defaultDepositPercent?: number;
    payments?: {
      bankName?: string;
      mobileMoneyProvider?: string;
      mobileMoneyNumber?: string;
      collectionMode?: 'direct' | 'omnigrow_split' | 'flutterwave_split';
      splitActive?: boolean;
      flutterwaveSplitActive?: boolean;
      splitCommissionPercent?: number;
      splitGatewayFeePercent?: number;
      splitGatewayFeeFixed?: number;
      splitFeeBearer?: 'salon' | 'customer' | 'omnigrow';
      splitDepositsOnly?: boolean;
      splitVerified?: boolean;
      flutterwaveCommissionPercent?: number;
      flutterwaveGatewayFeePercent?: number;
      flutterwaveFeeBearer?: 'seller' | 'customer' | 'omnigrow';
      flutterwavePayoutChannel?: 'bank_account' | 'mobile_money';
      flutterwaveEventPayoutSchedule?: 'after_event' | 'staged';
      categoryCommissionRates?: Partial<Record<'hair_products' | 'fashion' | 'vitamins', number>>;
      commissionRefundPolicy?: 'refund_with_order' | 'keep_commission' | 'case_by_case';
      returnsPolicy?: string;
    };
    delivery?: {
      pickupLocations?: PickupLocationPublic[];
      defaultPinDeliveryFee?: number;
      districtBusEnabled?: boolean;
      defaultDistrictBusFee?: number;
      districtBusNotes?: string;
      spoiledGoodsPolicy?: string;
      mobileMoneyInstructions?: string;
    };
    onePageConfig?: OnePagePortalConfig;
    taxRegime?: {
      label: string;
      ratePercent: number;
      mode: 'inclusive' | 'exclusive';
    };
  };
  services?: Array<{
    id: string;
    name: string;
    description?: string;
    photoUrl?: string;
    category?: string;
    brand?: string;
    sku?: string;
    productUnit?: string;
    productStock?: number;
    stockStatus?: ProductStockStatus;
    fulfillmentKind?: string;
    price: number;
    durationMinutes?: number;
    depositAmount?: number;
    priceOptions?: PublicPriceOption[];
    variantRows?: PublicVariantRow[];
    bundleConfig?: PublicBundleConfig;
    commerce?: PublicItemCommerce;
  }>;
  feePlans?: Array<{
    id: string;
    name: string;
    description?: string;
    amount: number;
    commerce?: PublicItemCommerce;
  }>;
  membershipTiers?: Array<{
    id: string;
    name: string;
    description?: string;
    billingInterval?: 'monthly' | 'annual' | 'lifetime';
    monthlyFee?: number;
    annualFee?: number;
    discountPercent?: number;
    welcomePoints?: number;
    autoIssueCertificate?: boolean;
    active?: boolean;
  }>;
  events?: Array<{
    id: string;
    title: string;
    date?: string;
    time?: string;
    venue?: string;
    capacity?: number;
    transferRule?: string;
    cancellationRule?: string;
    postponementRule?: string;
    payoutSchedule?: 'after_event' | 'staged';
    linkedPackageSlug?: string;
    types: Array<{ id: string; name: string; price: number; capacity?: number; salesStart?: string; salesEnd?: string }>;
  }>;
  reservationEngine?: {
    packages?: Array<{
      id: string;
      slug: string;
      title: string;
      subtitle?: string;
      location?: string;
      dateLabel?: string;
      active?: boolean;
    }>;
  };
}

interface CheckoutResult {
  reference: string;
  businessName: string;
  currency: string;
  originalSubtotal?: number;
  discountCode?: string;
  discountLabel?: string;
  discountType?: 'percent' | 'fixed' | 'voucher';
  discountSource?: 'coupon' | 'promotion' | 'voucher' | 'membership_tier' | 'member_code' | 'package';
  discountPercent?: number;
  discountAmount?: number;
  memberTierName?: string;
  memberDiscountPercent?: number;
  memberDiscountAmount?: number;
  pointsRedeemed?: number;
  pointsDiscountAmount?: number;
  estimatedPointsEarned?: number;
  taxLabel?: string;
  taxRatePercent?: number;
  taxMode?: 'inclusive' | 'exclusive';
  taxAmount?: number;
  tipAmount?: number;
  tipStaffName?: string;
  ewalletApplied?: number;
  deliveryFee?: number;
  deliveryMode?: 'none' | 'pickup' | 'pin' | 'district_bus';
  pickupPointLabel?: string;
  mapPinUrl?: string;
  landmark?: string;
  subtotal: number;
  depositDue: number;
  balanceLater: number;
  paymentPlan?: 'full' | 'deposit' | 'lay_by';
  layByDueDate?: string;
  paymentMethod: string;
  momoPhone?: string;
  collectionMode?: 'direct' | 'omnigrow_split' | 'flutterwave_split';
  paystackConfigured?: boolean;
  flutterwaveConfigured?: boolean;
  sellerReturnsPolicy?: string;
  spoiledGoodsPolicy?: string;
  commissionRefundPolicy?: 'refund_with_order' | 'keep_commission' | 'case_by_case';
  splitBreakdown?: SplitBreakdown;
  flutterwaveSplitBreakdown?: FlutterwaveSplitBreakdown;
  membershipPendingApproval?: boolean;
  eventTicketsPendingApproval?: boolean;
  pendingTicketExpiresAt?: string;
  bankDetails?: {
    bankName: string;
    accountName: string;
    accountNumber: string;
    branchOrSwift: string;
  };
  mobileMoneyDetails?: {
    provider?: string;
    number?: string;
    instructions?: string;
  };
  whatsappNumber?: string;
  portalAccessCode?: string;
  portalSlug?: string;
}

function money(amount: number, currency: string) {
  if (currency === 'UGX' || currency === 'ZAR' || currency === 'UG' || currency === 'ZA') {
    return formatMoney(amount, currency as GlobalCurrencyCode);
  }
  return formatMoney(amount, currency as GlobalCurrencyCode);
}

function buildWaLink(rawPhone: string | undefined, country: 'ZA' | 'UG', text: string): string | null {
  if (!rawPhone) return null;
  const digits = rawPhone.replace(/\D/g, '').replace(/^0/, country === 'UG' ? '256' : '27');
  if (digits.length < 7) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

function makeCartKey(itemId: string, variantId?: string, optionId?: string) {
  return `${itemId}${variantId ? `::v:${variantId}` : ''}${optionId ? `::o:${optionId}` : ''}`;
}

function stockLabel(status?: ProductStockStatus, count?: number): string {
  if (status === 'out_of_stock') return 'Out of stock';
  if (status === 'preorder') return 'Pre-order';
  if (status === 'low_stock') return count && count > 0 ? `Low stock (${count})` : 'Low stock';
  if (typeof count === 'number' && count > 0) return `${count} in stock`;
  return '';
}

const CategoryFallbackIcon: React.FC<{ group: CheckoutItem['group']; className?: string }> = ({
  group,
  className = 'w-6 h-6 text-[#64748B]',
}) => {
  if (group === 'bundle') return <Gift className={className} />;
  if (group === 'product') return <Package className={className} />;
  if (group === 'event') return <Ticket className={className} />;
  if (group === 'membership') return <Users className={className} />;
  return <Scissors className={className} />;
};

const SafePhoto: React.FC<{
  src?: string;
  alt: string;
  group: CheckoutItem['group'];
  fallbackLabel?: string;
  className?: string;
}> = ({ src, alt, group, fallbackLabel, className = 'w-full h-full object-cover' }) => {
  const [failed, setFailed] = useState(false);
  const validSrc = src && isSafeMediaUrl(src) ? src : '';

  if (!validSrc || failed) {
    return (
      <div className="w-full h-full bg-[#F4F5F7] flex flex-col items-center justify-center p-4 text-center">
        <CategoryFallbackIcon group={group} className="w-6 h-6 text-[#64748B]/70" />
        {fallbackLabel && (
          <span className="mt-2 text-xs font-medium text-[#475569] line-clamp-2 max-w-[180px]">
            {fallbackLabel}
          </span>
        )}
      </div>
    );
  }
  return (
    <img
      src={validSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};

export const OnePageCheckoutView: React.FC<{
  slug: string;
  onExit?: () => void;
  onOpenPortal?: (slug: string, code?: string) => void;
  initialConfig?: OnePagePortalConfig;
  onSaveConfig?: (config: OnePagePortalConfig) => void;
}> = ({ slug, onExit, onOpenPortal, initialConfig, onSaveConfig }) => {
  const cleanSlug = decodeURIComponent(slug || '').trim();
  const [site, setSite] = useState<CheckoutSitePayload | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loading, setLoading] = useState(true);

  // Unified cart state & per-card selection state
  const [cart, setCart] = useState<CartEntry[]>([]);
  const [selectedVariantByItem, setSelectedVariantByItem] = useState<Record<string, string>>({});
  const [selectedOptionByItem, setSelectedOptionByItem] = useState<Record<string, string>>({});
  const [activeFilter, setActiveFilter] = useState<CatalogFilterKey>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [cartPulse, setCartPulse] = useState(false);
  const [lastAddedName, setLastAddedName] = useState('');

  // Checkout details state
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [preferredDate, setPreferredDate] = useState('');
  const [notes, setNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'card' | 'eft' | 'momo'>('card');
  const [momoPhone, setMomoPhone] = useState('');
  const [paymentPlan, setPaymentPlan] = useState<'full' | 'deposit' | 'lay_by'>('full');
  const [deliveryMode, setDeliveryMode] = useState<'none' | 'pickup' | 'pin' | 'district_bus'>('none');
  const [pickupPointId, setPickupPointId] = useState('');
  const [mapPinUrl, setMapPinUrl] = useState('');
  const [landmark, setLandmark] = useState('');
  const [districtRoute, setDistrictRoute] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkOrg, setBulkOrg] = useState('');
  const [bulkProduct, setBulkProduct] = useState('');
  const [bulkQty, setBulkQty] = useState('');
  const [bulkRoute, setBulkRoute] = useState('');
  const [bulkSentRef, setBulkSentRef] = useState('');
  const [bulkError, setBulkError] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [paymentRef, setPaymentRef] = useState('');
  const [promoInput, setPromoInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<{
    code: string;
    discountPercent: number;
    discountType: 'percent' | 'fixed' | 'voucher';
    fixedValue?: number;
    minSpend?: number;
    source?: string;
    label: string;
  } | null>(null);
  const [promoMsg, setPromoMsg] = useState('');
  const [promoLoading, setPromoLoading] = useState(false);
  const [rewardsPreview, setRewardsPreview] = useState<{
    found: boolean;
    tier: string | null;
    pointsBalance: number;
    pointsValue: number;
    currencyPerPoint: number;
    pointsPerHundred: number;
    ewalletBalance: number;
    memberActive: boolean;
    memberTierName: string | null;
    memberDiscountPercent: number;
  } | null>(null);
  const [rewardsLoading, setRewardsLoading] = useState(false);
  const [useMemberDiscount, setUseMemberDiscount] = useState(true);
  const [pointsToRedeem, setPointsToRedeem] = useState(0);
  const [useEwallet, setUseEwallet] = useState(false);
  const [tipMode, setTipMode] = useState<'none' | '10' | '15' | '20' | 'custom'>('none');
  const [customTip, setCustomTip] = useState('');
  const [consent, setConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<CheckoutResult | null>(null);
  const [confirmedLines, setConfirmedLines] = useState<Array<{ name: string; qty: number; lineTotal: number }>>([]);

  // Customizer & optional layout features
  const [selectedAddOnIds, setSelectedAddOnIds] = useState<Record<string, boolean>>({});
  const [selectedTimeSlot, setSelectedTimeSlot] = useState('');
  const [whatsappReminder, setWhatsappReminder] = useState(true);
  const [showPolicies, setShowPolicies] = useState(false);
  const [customizerOpen, setCustomizerOpen] = useState(false);
  const [localSavedConfig, setLocalSavedConfig] = useState<OnePagePortalConfig | null>(() =>
    loadLocalOnePageConfig(cleanSlug)
  );
  const [draftConfig, setDraftConfig] = useState<ResolvedOnePageConfig | null>(null);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saved' | 'workspace_saved'>('idle');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setNotFound(false);
    if (!cleanSlug) {
      setNotFound(true);
      setLoading(false);
      return;
    }
    fetch(`/api/public/site/${encodeURIComponent(cleanSlug)}`)
      .then((r) => {
        if (r.status === 404) {
          if (active) setNotFound(true);
          return null;
        }
        return r.ok ? r.json() : null;
      })
      .then((d: CheckoutSitePayload | null) => {
        if (!active || !d) return;
        setSite(d);
        if (d.settings.country === 'UG') setPaymentMethod('momo');
        if (d.settings.requireDeposit) setPaymentPlan('deposit');

        // Honor optional ?item=<id> deep-link
        try {
          const qs = window.location.hash.split('?')[1] || '';
          const presetItemId = new URLSearchParams(qs).get('item');
          if (presetItemId) {
            setCart([{ cartKey: makeCartKey(presetItemId), itemId: presetItemId, qty: 1 }]);
          }
        } catch {
          // ignore
        }
      })
      .catch(() => {
        if (active) setError('Could not load store catalog. Please try again.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [cleanSlug]);

  const catalog: CheckoutItem[] = useMemo(() => {
    if (!site) return [];
    const svcs: CheckoutItem[] = (site.services ?? []).map((s) => {
      const isBundle = Boolean(s.bundleConfig?.isPromoBundle);
      const isProduct =
        !isBundle &&
        (s.fulfillmentKind === 'product' ||
          Boolean(s.variantRows && s.variantRows.length > 0) ||
          Boolean(s.commerce?.category && s.commerce.category !== 'service'));
      const group: CheckoutItem['group'] = isBundle
        ? 'bundle'
        : isProduct
        ? 'product'
        : s.fulfillmentKind === 'membership'
        ? 'membership'
        : s.fulfillmentKind === 'event'
        ? 'event'
        : 'service';
      return {
        id: s.id,
        kind: 'service',
        group,
        name: s.name,
        description: s.description,
        photoUrl: s.photoUrl || s.variantRows?.[0]?.imageUrl,
        categoryLabel: s.category || (isBundle ? 'Promo package' : isProduct ? 'Product' : 'Service'),
        brand: s.brand,
        sku: s.sku,
        productUnit: s.productUnit,
        productStock: s.productStock,
        stockStatus: s.stockStatus,
        durationMinutes: Number(s.durationMinutes) || undefined,
        price: Number(s.price) || 0,
        depositAmount: Number(s.depositAmount) || 0,
        priceOptions: s.priceOptions,
        variantRows: s.variantRows,
        bundleConfig: s.bundleConfig,
        commerce: s.commerce,
      };
    });
    const plans: CheckoutItem[] = (site.feePlans ?? []).map((p) => ({
      id: p.id,
      kind: 'fee_plan',
      group: p.commerce?.category && p.commerce.category !== 'service' ? 'product' : 'service',
      name: p.name,
      description: p.description,
      categoryLabel: 'Plan',
      price: Number(p.amount) || 0,
      commerce: p.commerce,
    }));
    const tiers: CheckoutItem[] = (site.membershipTiers ?? [])
      .filter((t) => t.active !== false)
      .map((t) => {
        const interval = t.billingInterval || 'monthly';
        const price =
          interval === 'annual' && (t.annualFee ?? 0) > 0
            ? Number(t.annualFee)
            : Number(t.monthlyFee || t.annualFee || 0);
        const perks = [
          t.discountPercent ? `${t.discountPercent}% off` : '',
          t.welcomePoints ? `${t.welcomePoints} pts` : '',
          t.autoIssueCertificate ? 'Certificate' : '',
        ].filter(Boolean);
        return {
          id: t.id,
          kind: 'membership_tier',
          group: 'membership',
          name: `${t.name} (${interval})`,
          categoryLabel: 'Membership',
          description: t.description || (perks.length ? perks.join(' · ') : undefined),
          price,
        };
      });
    const events: CheckoutItem[] = (site.events ?? []).flatMap((ev) =>
      (ev.types ?? []).map((t) => {
        const rules = [
          ev.date,
          ev.time,
          ev.venue,
          ev.payoutSchedule ? formatEventPayoutSchedule(ev.payoutSchedule) : '',
        ]
          .filter(Boolean)
          .join(' · ');
        return {
          id: `evt:${ev.id}:${t.id}`,
          kind: 'event_ticket' as const,
          group: 'event' as const,
          name: `${ev.title} — ${t.name}`,
          categoryLabel: 'Event ticket',
          description: rules || 'Event ticket',
          price: Number(t.price) || 0,
          linkedPackageSlug: ev.linkedPackageSlug || undefined,
        };
      })
    );
    return [...svcs, ...plans, ...tiers, ...events];
  }, [site]);

  const catalogById = useMemo(() => {
    const map = new Map<string, CheckoutItem>();
    for (const item of catalog) map.set(item.id, item);
    return map;
  }, [catalog]);

  const categoryTabs = useMemo(() => {
    const counts: Record<Exclude<CatalogFilterKey, 'all'>, number> = {
      bundle: 0,
      product: 0,
      service: 0,
      membership: 0,
      event: 0,
    };
    for (const item of catalog) counts[item.group] += 1;
    const list: Array<{ id: CatalogFilterKey; label: string; count: number }> = [
      { id: 'all', label: 'All items', count: catalog.length },
    ];
    if (counts.bundle > 0) list.push({ id: 'bundle', label: 'Promo packages', count: counts.bundle });
    if (counts.product > 0) list.push({ id: 'product', label: 'Products', count: counts.product });
    if (counts.service > 0) list.push({ id: 'service', label: 'Services', count: counts.service });
    if (counts.membership > 0) list.push({ id: 'membership', label: 'Memberships', count: counts.membership });
    if (counts.event > 0) list.push({ id: 'event', label: 'Events', count: counts.event });
    return list;
  }, [catalog]);

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return catalog.filter((item) => {
      if (activeFilter !== 'all' && item.group !== activeFilter) return false;
      if (!q) return true;
      return [
        item.name,
        item.description,
        item.brand,
        item.sku,
        item.categoryLabel,
        ...(item.bundleConfig?.includedServices.map((s) => s.name) ?? []),
        ...(item.bundleConfig?.includedProducts.map((p) => p.name) ?? []),
      ]
        .filter(Boolean)
        .some((val) => String(val).toLowerCase().includes(q));
    });
  }, [catalog, activeFilter, searchQuery]);

  const activePackages = useMemo(
    () => (site?.reservationEngine?.packages ?? []).filter((p) => p.active !== false),
    [site]
  );

  const isSalon = site?.settings.sector === 'salon';
  const country = site?.settings.country === 'UG' ? 'UG' : 'ZA';
  const currency: GlobalCurrencyCode = site?.settings.currency || (country === 'UG' ? 'UGX' : 'ZAR');
  const countryLabel = country === 'UG' ? 'Uganda' : 'South Africa';

  const resolvedCartLines = useMemo(() => {
    return cart
      .map((entry) => {
        const item = catalogById.get(entry.itemId);
        if (!item) return null;
        const variant = entry.variantId
          ? item.variantRows?.find((v) => v.id === entry.variantId)
          : undefined;
        const option = entry.optionId
          ? item.priceOptions?.find((o) => o.id === entry.optionId)
          : undefined;
        const basePrice =
          variant && typeof variant.retailRrp === 'number' && variant.retailRrp > 0
            ? variant.retailRrp
            : item.price;
        const unitPrice = Math.max(0, basePrice + (option?.priceDelta ?? 0));
        const variantLabel = variant
          ? (variant.variantLabel || variant.size || '').trim()
          : entry.variantLabel;
        const optionLabel = option ? option.label : entry.optionLabel;
        const displayName = `${item.name}${
          [variantLabel, optionLabel].filter(Boolean).length
            ? ` — ${[variantLabel, optionLabel].filter(Boolean).join(' · ')}`
            : ''
        }`;
        return {
          ...entry,
          item,
          variant,
          variantLabel,
          optionLabel,
          unitPrice,
          lineTotal: Math.round(unitPrice * entry.qty * 100) / 100,
          displayName,
          imageUrl: variant?.imageUrl || item.photoUrl,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [cart, catalogById]);

  const totalBagCount = useMemo(
    () => resolvedCartLines.reduce((sum, l) => sum + l.qty, 0),
    [resolvedCartLines]
  );

  const hasAppointmentInCart = useMemo(
    () => resolvedCartLines.some((l) => l.item.group === 'service'),
    [resolvedCartLines]
  );

  const hasPhysicalInCart = useMemo(
    () =>
      resolvedCartLines.some(
        (l) =>
          l.item.group === 'product' ||
          Boolean(l.item.bundleConfig?.includedProducts?.length) ||
          Boolean(l.item.commerce?.enablePickup) ||
          Boolean(l.item.commerce?.enablePinDelivery)
      ),
    [resolvedCartLines]
  );

  const defaultConfig = useMemo(
    () =>
      buildDefaultOnePageConfig({
        businessName: site?.settings.businessName || cleanSlug || 'Our Store',
        sector: site?.settings.sector,
        country,
        isSalon,
      }),
    [site?.settings.businessName, site?.settings.sector, cleanSlug, country, isSalon]
  );

  const resolvedConfig = useMemo(
    () =>
      draftConfig ??
      resolveOnePageConfig(
        defaultConfig,
        initialConfig ?? site?.settings.onePageConfig,
        localSavedConfig
      ),
    [draftConfig, defaultConfig, initialConfig, site?.settings.onePageConfig, localSavedConfig]
  );

  const selectedAddOns = useMemo(
    () => resolvedConfig.addOns.filter((a) => selectedAddOnIds[a.id]),
    [resolvedConfig.addOns, selectedAddOnIds]
  );

  const addOnsTotal = useMemo(
    () => Math.round(selectedAddOns.reduce((s, a) => s + (Number(a.price) || 0), 0) * 100) / 100,
    [selectedAddOns]
  );

  const rawSubtotal = useMemo(
    () =>
      Math.round(
        (resolvedCartLines.reduce((s, l) => s + l.lineTotal, 0) + addOnsTotal) * 100
      ) / 100,
    [resolvedCartLines, addOnsTotal]
  );

  const promoBelowMinSpend = Boolean(
    appliedPromo && (appliedPromo.minSpend ?? 0) > 0 && rawSubtotal < (appliedPromo.minSpend ?? 0)
  );
  const discountAmount = useMemo(() => {
    if (!appliedPromo || promoBelowMinSpend) return 0;
    if (appliedPromo.discountType === 'fixed' || appliedPromo.discountType === 'voucher') {
      return Math.min(rawSubtotal, Math.max(0, appliedPromo.fixedValue ?? 0));
    }
    return Math.round(((rawSubtotal * appliedPromo.discountPercent) / 100) * 100) / 100;
  }, [rawSubtotal, appliedPromo, promoBelowMinSpend]);

  const afterPromo = Math.max(0, Math.round((rawSubtotal - discountAmount) * 100) / 100);
  const promoIsMembershipCode =
    appliedPromo?.source === 'membership_tier' || appliedPromo?.source === 'member_code';
  const activeMemberDiscountPct =
    rewardsPreview?.memberActive && useMemberDiscount && !promoIsMembershipCode
      ? rewardsPreview.memberDiscountPercent
      : 0;
  const memberDiscountAmount =
    activeMemberDiscountPct > 0
      ? Math.min(afterPromo, Math.round(((afterPromo * activeMemberDiscountPct) / 100) * 100) / 100)
      : 0;
  const afterMember = Math.max(0, Math.round((afterPromo - memberDiscountAmount) * 100) / 100);

  const currencyPerPoint = rewardsPreview?.currencyPerPoint ?? (country === 'UG' ? 100 : 1);
  const maxRedeemablePoints =
    rewardsPreview && currencyPerPoint > 0
      ? Math.min(rewardsPreview.pointsBalance, Math.floor(afterMember / currencyPerPoint))
      : 0;
  const effectivePointsRedeemed = Math.min(Math.max(0, Math.floor(pointsToRedeem)), maxRedeemablePoints);
  const pointsDiscountAmount = Math.round(effectivePointsRedeemed * currencyPerPoint * 100) / 100;

  const pickupLocations = site?.settings.delivery?.pickupLocations ?? [];
  const defaultPinFee = Number(site?.settings.delivery?.defaultPinDeliveryFee) || 0;
  const defaultDistrictBusFee = Number(site?.settings.delivery?.defaultDistrictBusFee) || 0;
  const offersPickup = useMemo(
    () =>
      pickupLocations.length > 0 ||
      resolvedCartLines.some((l) => l.item.commerce?.enablePickup),
    [resolvedCartLines, pickupLocations.length]
  );
  const offersPinDelivery = useMemo(
    () => resolvedCartLines.some((l) => l.item.commerce?.enablePinDelivery),
    [resolvedCartLines]
  );
  const offersDistrictBus = useMemo(
    () =>
      Boolean(site?.settings.delivery?.districtBusEnabled) ||
      resolvedCartLines.some((l) => l.item.commerce?.enableDistrictBusDelivery),
    [resolvedCartLines, site?.settings.delivery?.districtBusEnabled]
  );
  const anyItemOffersBulkQuote = useMemo(
    () => catalog.some((i) => i.commerce?.allowBulkQuote || isFarmProduceCategory(i.commerce?.category)),
    [catalog]
  );
  const hasFarmProduce = useMemo(
    () => catalog.some((i) => isFarmProduceCategory(i.commerce?.category)),
    [catalog]
  );

  const offersDeposit = useMemo(
    () =>
      Boolean(site?.settings.requireDeposit) ||
      resolvedCartLines.some((l) => (l.item.depositAmount ?? 0) > 0 || l.item.commerce?.allowDeposit),
    [site, resolvedCartLines]
  );
  const offersLayBy = useMemo(
    () => resolvedCartLines.some((l) => l.item.commerce?.allowLayBy),
    [resolvedCartLines]
  );
  const layByMeta = useMemo(() => {
    const layItems = resolvedCartLines.filter((l) => l.item.commerce?.allowLayBy);
    if (layItems.length === 0) return { pct: 25, days: 60 };
    const pcts = layItems.map((l) => Number(l.item.commerce?.layByDepositPercent)).filter((n) => n >= 10 && n <= 90);
    const days = layItems.map((l) => Number(l.item.commerce?.layByTermDays)).filter((n) => n >= 7 && n <= 365);
    return {
      pct: pcts.length > 0 ? Math.max(...pcts) : 25,
      days: days.length > 0 ? Math.max(...days) : 60,
    };
  }, [resolvedCartLines]);

  const mobileMoneyAllowed = useMemo(
    () =>
      resolvedCartLines.length === 0 ||
      resolvedCartLines.some((l) => l.item.commerce?.allowMobileMoney !== false),
    [resolvedCartLines]
  );

  const deliveryFee = useMemo(() => {
    if (deliveryMode === 'pickup') {
      const matched = pickupLocations.find((p) => p.id === pickupPointId);
      if (matched) return Math.max(0, Number(matched.fee) || 0);
      const itemFees = resolvedCartLines
        .map((l) => Number(l.item.commerce?.pickupFee))
        .filter((n) => Number.isFinite(n) && n >= 0);
      return itemFees.length > 0 ? Math.max(...itemFees) : 0;
    }
    if (deliveryMode === 'pin') {
      const itemFees = resolvedCartLines
        .map((l) => Number(l.item.commerce?.pinDeliveryFee))
        .filter((n) => Number.isFinite(n) && n >= 0);
      return itemFees.length > 0 ? Math.max(...itemFees) : defaultPinFee;
    }
    if (deliveryMode === 'district_bus') {
      const itemFees = resolvedCartLines
        .map((l) => Number(l.item.commerce?.districtBusFee))
        .filter((n) => Number.isFinite(n) && n >= 0);
      return itemFees.length > 0 ? Math.max(...itemFees) : defaultDistrictBusFee;
    }
    return 0;
  }, [deliveryMode, pickupLocations, pickupPointId, resolvedCartLines, defaultPinFee, defaultDistrictBusFee]);

  const itemsAfterDiscount = Math.max(0, Math.round((afterMember - pointsDiscountAmount) * 100) / 100);
  const tipAmount = useMemo(() => {
    if (tipMode === 'none') return 0;
    if (tipMode === 'custom') {
      const val = Number(customTip);
      return Number.isFinite(val) && val > 0 ? Math.round(val * 100) / 100 : 0;
    }
    const pct = Number(tipMode) || 0;
    return pct > 0 ? Math.round(((rawSubtotal * pct) / 100) * 100) / 100 : 0;
  }, [tipMode, customTip, rawSubtotal]);

  const taxRegime = site?.settings.taxRegime ?? (
    country === 'UG'
      ? { label: 'VAT', ratePercent: 18, mode: 'exclusive' as const }
      : { label: 'VAT', ratePercent: 15, mode: 'inclusive' as const }
  );
  const goodsAndDeliveryNet = Math.round((itemsAfterDiscount + deliveryFee) * 100) / 100;
  const taxRate = Math.max(0, Number(taxRegime.ratePercent) || 0) / 100;
  const taxAmount =
    taxRate <= 0
      ? 0
      : taxRegime.mode === 'inclusive'
      ? Math.round((goodsAndDeliveryNet - goodsAndDeliveryNet / (1 + taxRate)) * 100) / 100
      : Math.round(goodsAndDeliveryNet * taxRate * 100) / 100;
  const goodsAndDeliverySubtotal =
    taxRegime.mode === 'inclusive'
      ? goodsAndDeliveryNet
      : Math.round((goodsAndDeliveryNet + taxAmount) * 100) / 100;
  const subtotal = Math.round((goodsAndDeliverySubtotal + tipAmount) * 100) / 100;

  const effectivePlan: 'full' | 'deposit' | 'lay_by' =
    paymentPlan === 'lay_by' && offersLayBy
      ? 'lay_by'
      : paymentPlan === 'deposit' && offersDeposit
      ? 'deposit'
      : site?.settings.requireDeposit && offersDeposit && paymentPlan !== 'full'
      ? 'deposit'
      : 'full';

  const depositBaseDue = useMemo(() => {
    if (effectivePlan === 'lay_by') {
      return Math.round(((goodsAndDeliverySubtotal * layByMeta.pct) / 100) * 100) / 100;
    }
    if (effectivePlan === 'deposit') {
      const itemDeposits = resolvedCartLines.reduce((sum, l) => {
        if ((l.item.depositAmount ?? 0) > 0) return sum + (l.item.depositAmount ?? 0) * l.qty;
        const pct = Number(l.item.commerce?.depositPercent);
        if (l.item.commerce?.allowDeposit && Number.isFinite(pct) && pct >= 5 && pct <= 95) {
          return sum + Math.round(((l.lineTotal * pct) / 100) * 100) / 100;
        }
        return sum;
      }, 0);
      if (itemDeposits > 0 && itemDeposits <= goodsAndDeliverySubtotal) return itemDeposits;
      const pct = Number(site?.settings.defaultDepositPercent) || 0;
      if (pct > 0 && pct < 100) return Math.round((goodsAndDeliverySubtotal * pct) / 100);
    }
    return goodsAndDeliverySubtotal;
  }, [effectivePlan, layByMeta, site, resolvedCartLines, goodsAndDeliverySubtotal]);

  const totalDueBeforeWallet = Math.round((depositBaseDue + tipAmount) * 100) / 100;
  const ewalletApplied =
    useEwallet && rewardsPreview && rewardsPreview.ewalletBalance > 0
      ? Math.round(Math.min(rewardsPreview.ewalletBalance, totalDueBeforeWallet) * 100) / 100
      : 0;
  const depositDue = Math.max(0, Math.round((totalDueBeforeWallet - ewalletApplied) * 100) / 100);
  const balanceLater = Math.max(0, Math.round((subtotal - totalDueBeforeWallet) * 100) / 100);
  const estimatedPointsEarned =
    rewardsPreview && rewardsPreview.pointsPerHundred > 0
      ? Math.floor((itemsAfterDiscount / (country === 'UG' ? 10000 : 100)) * rewardsPreview.pointsPerHundred)
      : 0;

  const isSplitDeposits =
    country === 'ZA' && Boolean(site?.settings.payments?.splitActive);
  const showSplitForOrder =
    isSplitDeposits &&
    depositDue > 0 &&
    (effectivePlan === 'deposit' || effectivePlan === 'lay_by' || balanceLater > 0);
  const liveSplitBreakdown = useMemo(() => {
    if (!showSplitForOrder) return null;
    const p = site?.settings.payments;
    const primaryCat = resolvedCartLines[0]?.item.commerce?.category;
    const categoryRate =
      primaryCat === 'hair_products' || primaryCat === 'fashion' || primaryCat === 'vitamins'
        ? p?.categoryCommissionRates?.[primaryCat]
        : undefined;
    return calculateSplitBreakdown({
      depositAmount: depositDue,
      commissionPercent: categoryRate ?? p?.splitCommissionPercent ?? 5,
      gatewayFeePercent: p?.splitGatewayFeePercent ?? 2.9,
      gatewayFeeFixed: p?.splitGatewayFeeFixed ?? 1,
      feeBearer: p?.splitFeeBearer ?? 'salon',
    });
  }, [showSplitForOrder, depositDue, site?.settings.payments, resolvedCartLines]);

  const isFlutterwaveSplit =
    country === 'UG' && Boolean(site?.settings.payments?.flutterwaveSplitActive);
  const liveFlutterwaveBreakdown = useMemo(() => {
    if (!isFlutterwaveSplit || depositDue <= 0) return null;
    const p = site?.settings.payments;
    return calculateFlutterwaveSplitBreakdown({
      amountUgx: depositDue,
      commissionPercent: p?.flutterwaveCommissionPercent ?? 5,
      gatewayFeePercent: p?.flutterwaveGatewayFeePercent ?? 3,
      feeBearer: p?.flutterwaveFeeBearer ?? 'seller',
    });
  }, [isFlutterwaveSplit, depositDue, site?.settings.payments]);

  const triggerCartFeedback = (label: string) => {
    setLastAddedName(label);
    setCartPulse(true);
    window.setTimeout(() => setCartPulse(false), 320);
    window.setTimeout(() => setLastAddedName((curr) => (curr === label ? '' : curr)), 2200);
  };

  const getActiveVariant = (item: CheckoutItem): PublicVariantRow | undefined => {
    if (!item.variantRows || item.variantRows.length === 0) return undefined;
    const chosenId = selectedVariantByItem[item.id];
    return item.variantRows.find((v) => v.id === chosenId) ?? item.variantRows[0];
  };

  const getActiveOption = (item: CheckoutItem): PublicPriceOption | undefined => {
    if (!item.priceOptions || item.priceOptions.length === 0) return undefined;
    const chosenId = selectedOptionByItem[item.id];
    return item.priceOptions.find((o) => o.id === chosenId);
  };

  const addToCart = (item: CheckoutItem) => {
    const variant = getActiveVariant(item);
    const option = getActiveOption(item);
    const key = makeCartKey(item.id, variant?.id, option?.id);
    setCart((prev) => {
      const idx = prev.findIndex((entry) => entry.cartKey === key);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], qty: Math.min(50, next[idx].qty + 1) };
        return next;
      }
      return [
        ...prev,
        {
          cartKey: key,
          itemId: item.id,
          variantId: variant?.id,
          variantLabel: variant ? (variant.variantLabel || variant.size) : undefined,
          optionId: option?.id,
          optionLabel: option?.label,
          qty: 1,
        },
      ];
    });
    triggerCartFeedback(item.name);
  };

  const updateCartQty = (cartKey: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((entry) =>
          entry.cartKey === cartKey
            ? { ...entry, qty: Math.min(50, entry.qty + delta) }
            : entry
        )
        .filter((entry) => entry.qty > 0)
    );
  };

  const removeCartLine = (cartKey: string) => {
    setCart((prev) => prev.filter((entry) => entry.cartKey !== cartKey));
  };

  const validatePromo = async (codeRaw: string) => {
    const clean = codeRaw.trim().toUpperCase();
    if (!clean) {
      setAppliedPromo(null);
      setPromoMsg('');
      return;
    }
    setPromoLoading(true);
    setPromoMsg('');
    try {
      const res = await fetch('/api/public/checkout/validate-promo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tenant: cleanSlug, promoCode: clean, basketTotal: rawSubtotal }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d?.valid) {
        setAppliedPromo(null);
        setPromoMsg(d?.error || 'Code not found or inactive.');
        return;
      }
      setAppliedPromo({
        code: String(d.code),
        discountPercent: Number(d.discountPercent) || 0,
        discountType: d.discountType === 'voucher' ? 'voucher' : d.discountType === 'fixed' ? 'fixed' : 'percent',
        fixedValue: typeof d.fixedValue === 'number' ? d.fixedValue : undefined,
        minSpend: typeof d.minSpend === 'number' && d.minSpend > 0 ? d.minSpend : undefined,
        source: typeof d.source === 'string' ? d.source : undefined,
        label: String(d.label || 'Promo discount'),
      });
      setPromoInput(String(d.code));
      setPromoMsg('');
    } catch {
      setPromoMsg('Could not validate code.');
    } finally {
      setPromoLoading(false);
    }
  };

  useEffect(() => {
    const digits = phone.replace(/\D/g, '').slice(-9);
    setPointsToRedeem(0);
    setUseEwallet(false);
    setUseMemberDiscount(true);
    if (!cleanSlug || digits.length < 9) {
      setRewardsPreview(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setRewardsLoading(true);
      try {
        const res = await fetch('/api/public/checkout/rewards-preview', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tenant: cleanSlug, phone }),
        });
        const d = await res.json().catch(() => null);
        if (!cancelled && res.ok && d?.found) {
          setRewardsPreview({
            found: true,
            tier: d.tier ?? null,
            pointsBalance: Number(d.pointsBalance) || 0,
            pointsValue: Number(d.pointsValue) || 0,
            currencyPerPoint: Number(d.currencyPerPoint) || (country === 'UG' ? 100 : 1),
            pointsPerHundred: Number(d.pointsPerHundred) || 10,
            ewalletBalance: Number(d.ewalletBalance) || 0,
            memberActive: Boolean(d.memberActive),
            memberTierName: d.memberTierName ?? null,
            memberDiscountPercent: Number(d.memberDiscountPercent) || 0,
          });
        } else if (!cancelled) {
          setRewardsPreview(null);
        }
      } catch {
        if (!cancelled) setRewardsPreview(null);
      } finally {
        if (!cancelled) setRewardsLoading(false);
      }
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [phone, cleanSlug, country]);

  useEffect(() => {
    const qs = window.location.hash.split('?')[1] || '';
    const preset = new URLSearchParams(qs).get('promo');
    if (preset && cleanSlug) {
      setPromoInput(preset.toUpperCase());
      void validatePromo(preset);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cleanSlug]);

  const scrollTo = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (resolvedCartLines.length === 0) {
      setError('Add at least one item to your bag before checking out.');
      scrollTo('shop-catalog');
      return;
    }
    if (!fullName.trim() || !phone.trim()) {
      setError('Enter your full name and mobile number to continue.');
      scrollTo('shop-contact');
      return;
    }
    if (deliveryMode === 'pin' && !mapPinUrl.trim() && !landmark.trim()) {
      setError('Add a map pin link or describe a nearby landmark for delivery.');
      scrollTo('shop-delivery');
      return;
    }
    if (deliveryMode === 'district_bus' && !districtRoute.trim()) {
      setError('Enter the destination district or bus park for parcel delivery.');
      scrollTo('shop-delivery');
      return;
    }
    if (!consent) {
      setError('Please accept the terms and privacy notice to place your order.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/public/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenant: cleanSlug,
          fullName: fullName.trim(),
          phone: phone.trim(),
          email: email.trim(),
          preferredDate,
          notes: [
            notes.trim(),
            selectedTimeSlot ? `Preferred time: ${selectedTimeSlot}` : '',
            selectedAddOns.length > 0
              ? `Add-ons: ${selectedAddOns.map((a) => `${a.label} (+${money(a.price, currency)})`).join(', ')}`
              : '',
            resolvedConfig.showWhatsappReminder && whatsappReminder
              ? 'WhatsApp reminders: yes'
              : '',
          ]
            .filter(Boolean)
            .join('\n'),
          paymentMethod,
          paymentPlan: effectivePlan,
          momoPhone: paymentMethod === 'momo' ? momoPhone.trim() : undefined,
          deliveryOption:
            deliveryMode === 'none'
              ? { mode: 'none' }
              : deliveryMode === 'pickup'
              ? {
                  mode: 'pickup',
                  pickupPointId: pickupPointId || undefined,
                  recipientName: recipientName.trim() || undefined,
                  recipientPhone: recipientPhone.trim() || undefined,
                }
              : deliveryMode === 'district_bus'
              ? {
                  mode: 'district_bus',
                  districtRoute: districtRoute.trim() || undefined,
                  landmark: landmark.trim() || undefined,
                  recipientName: recipientName.trim() || undefined,
                  recipientPhone: recipientPhone.trim() || undefined,
                }
              : {
                  mode: 'pin',
                  mapPinUrl: mapPinUrl.trim() || undefined,
                  landmark: landmark.trim() || undefined,
                  recipientName: recipientName.trim() || undefined,
                  recipientPhone: recipientPhone.trim() || undefined,
                },
          paymentRef: paymentRef.trim(),
          promoCode: appliedPromo && !promoBelowMinSpend ? appliedPromo.code : '',
          useMemberDiscount,
          redeemPoints: effectivePointsRedeemed,
          useEwalletAmount: ewalletApplied,
          tipAmount,
          consent: true,
          items: resolvedCartLines.map((l) => ({
            id: l.itemId,
            qty: l.qty,
            variantId: l.variantId,
            optionId: l.optionId,
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || 'Could not complete checkout. Please try again.');
        return;
      }
      setConfirmedLines(
        resolvedCartLines.map((l) => ({
          name: l.displayName,
          qty: l.qty,
          lineTotal: l.lineTotal,
        }))
      );
      setResult(data as CheckoutResult);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenCustomizer = () => {
    setDraftConfig(resolvedConfig);
    setSaveStatus('idle');
    setCustomizerOpen(true);
  };

  const handleSaveCustomizer = () => {
    const toSave: OnePagePortalConfig = { ...resolvedConfig };
    saveLocalOnePageConfig(cleanSlug, toSave);
    setLocalSavedConfig(toSave);
    if (onSaveConfig) {
      onSaveConfig(toSave);
      setSaveStatus('workspace_saved');
    } else {
      setSaveStatus('saved');
    }
    setTimeout(() => setSaveStatus('idle'), 2800);
  };

  const handleResetCustomizer = () => {
    clearLocalOnePageConfig(cleanSlug);
    setLocalSavedConfig(null);
    setDraftConfig(defaultConfig);
    if (onSaveConfig) onSaveConfig({});
    setSaveStatus('idle');
  };

  const heroVideoParsed = parseEmbedVideoUrl(resolvedConfig.heroVideoUrl);
  const promoVideoParsed = parseEmbedVideoUrl(resolvedConfig.promoVideoUrl);
  const hasHeroImage = isSafeMediaUrl(resolvedConfig.heroImageUrl);
  const safeAccent = resolvedConfig.accentColor || '#0F5C4D';
  const showCustomizerButton = !(() => {
    try {
      const qs = window.location.hash.split('?')[1] || '';
      const p = new URLSearchParams(qs);
      return p.get('embed') === '1' || p.get('customizer') === '0';
    } catch {
      return false;
    }
  })();

  const sellerReturnsText =
    site?.settings.payments?.returnsPolicy?.trim() || DEFAULT_RETURNS_POLICY_TEXT;
  const spoiledGoodsText =
    site?.settings.delivery?.spoiledGoodsPolicy?.trim() || DEFAULT_SPOILED_GOODS_POLICY_TEXT;
  const directWaHref = buildWaLink(
    site?.settings.whatsappNumber,
    country,
    `Hi ${site?.settings.businessName || ''}, I have a question about my order.`
  );

  const showScheduleSection =
    !hasPhysicalInCart || hasAppointmentInCart || (resolvedConfig.showDatePicker && totalBagCount === 0);
  const showDeliverySection =
    offersPickup || offersPinDelivery || offersDistrictBus || hasPhysicalInCart;

  const ctaButtonText = submitting
    ? 'Placing order…'
    : totalBagCount === 0
    ? 'Add items to check out'
    : depositDue <= 0
    ? 'Complete order (covered by eWallet)'
    : formatOnePageCta(resolvedConfig.ctaLabel, money(depositDue, currency));

  return (
    <div className="min-h-screen bg-[#FFFFFF] text-[#0F172A] flex flex-col">
      {/* Slim 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-[#E5E7EB]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => (onExit ? onExit() : scrollTo('shop-top'))}
            className="font-display text-base font-bold tracking-tight text-[#0F172A] whitespace-nowrap shrink-0 cursor-pointer hover:opacity-80 transition-opacity"
          >
            {site?.settings.businessName || cleanSlug || 'Storefront'}
          </button>

          <nav
            aria-label="Storefront navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-[#475569]"
          >
            <button
              type="button"
              onClick={() => scrollTo('shop-catalog')}
              className="hover:text-[#0F172A] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Catalog
            </button>
            <button
              type="button"
              onClick={() => scrollTo('shop-contact')}
              className="hover:text-[#0F172A] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Details
            </button>
            {showDeliverySection && (
              <button
                type="button"
                onClick={() => scrollTo('shop-delivery')}
                className="hover:text-[#0F172A] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Delivery
              </button>
            )}
            <button
              type="button"
              onClick={() => scrollTo('shop-payment')}
              className="hover:text-[#0F172A] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Payment
            </button>
          </nav>

          <button
            type="button"
            onClick={() => scrollTo('shop-bag')}
            style={{ backgroundColor: safeAccent }}
            className={`min-h-[38px] px-4 py-2 text-xs font-semibold text-white rounded-lg inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-transform duration-150 ${
              cartPulse ? 'scale-105' : 'scale-100'
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>Bag ({totalBagCount})</span>
            {totalBagCount > 0 && (
              <span className="font-mono tabular-nums opacity-90 hidden sm:inline">
                · {money(depositDue, currency)}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Subtle add-to-bag toast */}
      {lastAddedName && (
        <div className="fixed top-16 right-4 sm:right-6 z-40 px-4 py-2.5 rounded-lg bg-[#0F172A] text-white text-xs font-medium shadow-md flex items-center gap-2">
          <CheckCircle2 className="w-3.5 h-3.5 text-[#34D399]" />
          <span className="truncate max-w-[240px]">Added {lastAddedName}</span>
        </div>
      )}

      {/* Main Content */}
      <div id="shop-top" className="flex-1 w-full">
        {loading ? (
          <div className="py-24 flex items-center justify-center gap-2 text-sm text-[#64748B]">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading unified store &amp; cart…
          </div>
        ) : notFound ? (
          <div className="max-w-md mx-auto my-20 bg-white border border-[#E5E7EB] rounded-2xl p-8 text-center space-y-4">
            <h1 className="font-display text-2xl font-semibold text-[#0F172A]">Store not found</h1>
            <p className="text-sm text-[#64748B]">
              No active business matches <strong className="font-mono">{cleanSlug || '(empty)'}</strong>.
            </p>
            {onExit && (
              <button
                type="button"
                onClick={onExit}
                className="min-h-[42px] px-5 py-2 text-sm font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B4A3E] rounded-lg cursor-pointer"
              >
                Back to workspace
              </button>
            )}
          </div>
        ) : result ? (
          /* Post-Order Confirmation View */
          <div className="max-w-2xl mx-auto px-4 sm:px-6 py-12 space-y-6">
            <div className="border border-[#E5E7EB] rounded-2xl bg-white p-6 sm:p-8 space-y-6">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-7 h-7 text-[#15803D] shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs text-[#64748B]">Order confirmed · {result.businessName}</p>
                  <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#0F172A] mt-0.5">
                    Thank you for your order
                  </h1>
                  <p className="text-sm text-[#475569] mt-1">
                    Reference <strong className="font-mono text-[#0F172A]">{result.reference}</strong>
                  </p>
                </div>
              </div>

              {/* Confirmed Line Items */}
              {confirmedLines.length > 0 && (
                <div className="border-t border-b border-[#E5E7EB] py-4 space-y-2 text-sm">
                  {confirmedLines.map((line, idx) => (
                    <div key={`${line.name}-${idx}`} className="flex justify-between gap-4">
                      <span className="text-[#0F172A]">
                        {line.name}
                        {line.qty > 1 ? ` × ${line.qty}` : ''}
                      </span>
                      <span className="font-mono tabular-nums text-[#0F172A] shrink-0">
                        {money(line.lineTotal, result.currency)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Subtotal</span>
                  <span className="font-mono tabular-nums text-[#0F172A]">
                    {money(result.originalSubtotal ?? result.subtotal, result.currency)}
                  </span>
                </div>
                {result.discountAmount && result.discountAmount > 0 ? (
                  <div className="flex justify-between text-[#15803D]">
                    <span>
                      {result.discountType === 'voucher' ? 'Voucher' : result.discountSource === 'coupon' ? 'Coupon' : 'Code'} {result.discountCode}
                      {result.discountPercent ? ` (-${result.discountPercent}%)` : ''}
                    </span>
                    <span className="font-mono tabular-nums">
                      -{money(result.discountAmount, result.currency)}
                    </span>
                  </div>
                ) : null}
                {result.memberDiscountAmount && result.memberDiscountAmount > 0 ? (
                  <div className="flex justify-between text-[#15803D]">
                    <span>{result.memberTierName || 'Member'} discount (-{result.memberDiscountPercent}%)</span>
                    <span className="font-mono tabular-nums">
                      -{money(result.memberDiscountAmount, result.currency)}
                    </span>
                  </div>
                ) : null}
                {result.pointsDiscountAmount && result.pointsDiscountAmount > 0 ? (
                  <div className="flex justify-between text-[#15803D]">
                    <span>Loyalty points ({result.pointsRedeemed} pts)</span>
                    <span className="font-mono tabular-nums">
                      -{money(result.pointsDiscountAmount, result.currency)}
                    </span>
                  </div>
                ) : null}
                {result.deliveryFee && result.deliveryFee > 0 ? (
                  <div className="flex justify-between">
                    <span className="text-[#64748B]">
                      {result.deliveryMode === 'pickup'
                        ? 'Pickup fee'
                        : result.deliveryMode === 'district_bus'
                        ? 'District / bus parcel'
                        : 'Delivery fee'}
                    </span>
                    <span className="font-mono tabular-nums text-[#0F172A]">
                      {money(result.deliveryFee, result.currency)}
                    </span>
                  </div>
                ) : null}
                {result.taxAmount && result.taxAmount > 0 ? (
                  <div className="flex justify-between">
                    <span className="text-[#64748B]">
                      {result.taxLabel || 'VAT'} ({result.taxRatePercent}% {result.taxMode})
                    </span>
                    <span className="font-mono tabular-nums text-[#0F172A]">
                      {money(result.taxAmount, result.currency)}
                    </span>
                  </div>
                ) : null}
                {result.tipAmount && result.tipAmount > 0 ? (
                  <div className="flex justify-between">
                    <span className="text-[#64748B]">Tip (not taxed)</span>
                    <span className="font-mono tabular-nums text-[#0F172A]">
                      {money(result.tipAmount, result.currency)}
                    </span>
                  </div>
                ) : null}
                {result.ewalletApplied && result.ewalletApplied > 0 ? (
                  <div className="flex justify-between text-[#0F5C4D]">
                    <span>Paid from eWallet</span>
                    <span className="font-mono tabular-nums">
                      -{money(result.ewalletApplied, result.currency)}
                    </span>
                  </div>
                ) : null}
                <div className="flex justify-between pt-2 border-t border-[#E5E7EB] font-semibold text-[#0F172A]">
                  <span>
                    {result.depositDue <= 0
                      ? 'Paid in full via eWallet / rewards'
                      : result.paymentPlan === 'lay_by'
                      ? 'Lay-by deposit due now'
                      : result.paymentPlan === 'deposit' && result.balanceLater > 0
                      ? 'Deposit due now'
                      : 'Total due now'}
                  </span>
                  <span className="font-mono tabular-nums text-[#0F5C4D]">
                    {money(result.depositDue, result.currency)}
                  </span>
                </div>
                {result.estimatedPointsEarned && result.estimatedPointsEarned > 0 ? (
                  <p className="text-[11px] text-[#0F5C4D]">
                    +{result.estimatedPointsEarned} loyalty points queued upon payment confirmation.
                  </p>
                ) : null}
                {result.balanceLater > 0 && (
                  <div className="flex justify-between text-xs text-[#64748B]">
                    <span>
                      Balance later{result.layByDueDate ? ` (by ${result.layByDueDate})` : ''}
                    </span>
                    <span className="font-mono tabular-nums text-[#0F172A]">
                      {money(result.balanceLater, result.currency)}
                    </span>
                  </div>
                )}
              </div>

              {(result.membershipPendingApproval || result.eventTicketsPendingApproval) && (
                <div className="rounded-xl bg-[#FEF3C7]/60 border border-[#FCD34D] p-4 space-y-1 text-xs text-[#92400E]">
                  {result.membershipPendingApproval && (
                    <p>
                      <strong>Membership awaiting verification:</strong> Your member card and perks activate once payment is confirmed.
                    </p>
                  )}
                  {result.eventTicketsPendingApproval && (
                    <p>
                      <strong>Tickets awaiting payment confirmation:</strong> QR tickets are issued once funds are verified.
                    </p>
                  )}
                </div>
              )}

              {result.paymentMethod === 'momo' && result.mobileMoneyDetails?.number && (
                <div className="rounded-xl bg-[#F4F8F7] border border-[#C6DDD7] p-4 space-y-1 text-xs text-[#0F172A]">
                  <p className="font-semibold">
                    Mobile Money instructions
                    {result.mobileMoneyDetails.provider ? ` · ${result.mobileMoneyDetails.provider}` : ''}
                  </p>
                  <p className="font-mono tabular-nums">Send to: {result.mobileMoneyDetails.number}</p>
                  <p>
                    Reference: <strong className="font-mono">{result.reference}</strong>
                  </p>
                  {result.mobileMoneyDetails.instructions && (
                    <p className="text-[#475569]">{result.mobileMoneyDetails.instructions}</p>
                  )}
                </div>
              )}

              {result.collectionMode === 'flutterwave_split' && result.flutterwaveSplitBreakdown ? (
                <div className="rounded-xl bg-[#F7F8FA] border border-[#E5E7EB] p-4 space-y-2 text-xs text-[#0F172A]">
                  <p className="font-semibold text-[#0F5C4D]">
                    UGX split payment via Flutterwave
                  </p>
                  <div className="flex justify-between">
                    <span className="text-[#64748B]">Customer pays</span>
                    <span className="font-mono tabular-nums font-semibold">
                      {money(result.flutterwaveSplitBreakdown.customerPayment, result.currency)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#64748B]">Seller receives (est.)</span>
                    <span className="font-mono tabular-nums font-semibold text-[#0F5C4D]">
                      {money(result.flutterwaveSplitBreakdown.sellerNetShare, result.currency)}
                    </span>
                  </div>
                </div>
              ) : result.collectionMode === 'omnigrow_split' && result.splitBreakdown ? (
                <div className="rounded-xl bg-[#F7F8FA] border border-[#E5E7EB] p-4 space-y-2 text-xs text-[#0F172A]">
                  <p className="font-semibold text-[#0F5C4D]">
                    Split deposit via Paystack
                  </p>
                  <div className="flex justify-between">
                    <span className="text-[#64748B]">Customer pays</span>
                    <span className="font-mono tabular-nums font-semibold">
                      {money(result.splitBreakdown.customerPayment, result.currency)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#64748B]">Business receives (est.)</span>
                    <span className="font-mono tabular-nums font-semibold text-[#0F5C4D]">
                      {money(result.splitBreakdown.salonNetShare, result.currency)}
                    </span>
                  </div>
                </div>
              ) : (
                result.bankDetails?.accountNumber &&
                result.paymentMethod !== 'momo' && (
                  <div className="rounded-xl bg-[#F4F8F7] border border-[#C6DDD7] p-4 space-y-1 text-xs text-[#0F172A]">
                    <p className="font-semibold">Bank / EFT payment instructions</p>
                    <p>
                      {result.bankDetails.bankName} · {result.bankDetails.accountName}
                    </p>
                    <p className="font-mono tabular-nums">
                      Acc: {result.bankDetails.accountNumber} · Branch/SWIFT: {result.bankDetails.branchOrSwift}
                    </p>
                    <p className="text-[#475569]">
                      Use reference: <strong className="font-mono">{result.reference}</strong>
                    </p>
                  </div>
                )
              )}

              <div className="flex flex-wrap gap-3 pt-1">
                {onOpenPortal && result.portalSlug && (
                  <button
                    type="button"
                    onClick={() => onOpenPortal(result.portalSlug!)}
                    style={{ backgroundColor: safeAccent }}
                    className="min-h-[42px] px-5 py-2.5 text-sm font-semibold text-white rounded-lg cursor-pointer"
                  >
                    Open customer portal
                  </button>
                )}
                {result.whatsappNumber && (
                  <a
                    href={
                      buildWaLink(
                        result.whatsappNumber,
                        country,
                        `Hi ${result.businessName}, order ${result.reference} total ${money(result.depositDue, result.currency)} is confirmed.`
                      ) || '#'
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2.5 text-sm font-semibold text-[#0F172A] bg-white border border-[#D0D5DD] hover:border-[#0F172A] rounded-lg"
                  >
                    Send proof on WhatsApp
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setResult(null);
                    setCart([]);
                    setConfirmedLines([]);
                  }}
                  className="min-h-[42px] px-4 py-2.5 text-sm font-medium text-[#475569] hover:text-[#0F172A] cursor-pointer"
                >
                  Start another order
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* Compact Storefront Campaign Strip */}
            <section
              className="relative w-full overflow-hidden text-white"
              style={{ backgroundColor: resolvedConfig.heroBgColor || '#0F172A' }}
            >
              {heroVideoParsed && heroVideoParsed.type === 'direct' && (
                <video
                  src={heroVideoParsed.backgroundSrc}
                  autoPlay
                  muted
                  loop
                  playsInline
                  className="absolute inset-0 w-full h-full object-cover"
                />
              )}
              {heroVideoParsed && heroVideoParsed.type !== 'direct' && (
                <iframe
                  src={heroVideoParsed.backgroundSrc}
                  title="Storefront hero video"
                  allow="autoplay; fullscreen; picture-in-picture"
                  className="absolute inset-0 w-full h-full object-cover pointer-events-none scale-125"
                />
              )}
              {!heroVideoParsed && hasHeroImage && (
                <img
                  src={resolvedConfig.heroImageUrl}
                  alt={resolvedConfig.headline}
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover"
                />
              )}
              {(heroVideoParsed || hasHeroImage) && (
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/50 to-black/35" />
              )}

              <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 py-7 sm:py-9 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div className="space-y-1.5 max-w-2xl">
                  <p className="text-xs text-white/80">
                    {countryLabel} · Unified one-page store &amp; checkout
                    {resolvedConfig.promoHint ? ` · Code ${resolvedConfig.promoHint}` : ''}
                  </p>
                  <h1 className="font-display text-2xl sm:text-3xl lg:text-4xl font-semibold tracking-tight leading-tight text-balance">
                    {resolvedConfig.headline}
                  </h1>
                  {resolvedConfig.subtitle && (
                    <p className="text-sm text-white/85 max-w-xl">
                      {resolvedConfig.subtitle}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {onExit && (
                    <button
                      type="button"
                      onClick={onExit}
                      className="min-h-[38px] px-3.5 py-2 text-xs font-medium text-white/90 bg-white/10 hover:bg-white/20 border border-white/20 rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      Back
                    </button>
                  )}
                  {showCustomizerButton && (
                    <button
                      type="button"
                      onClick={handleOpenCustomizer}
                      className="min-h-[38px] px-3.5 py-2 text-xs font-medium text-white bg-white/15 hover:bg-white/25 border border-white/25 rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Sliders className="w-3.5 h-3.5" />
                      Customize
                    </button>
                  )}
                </div>
              </div>
            </section>

            {/* Main Shopify 2-Column One-Page Store + Unified Cart + Checkout */}
            <form
              id="order-form"
              onSubmit={handleSubmit}
              className="max-w-7xl mx-auto px-4 sm:px-6 py-8 pb-24 lg:pb-12 grid lg:grid-cols-12 gap-8 xl:gap-12 items-start"
            >
              {/* LEFT COLUMN: Catalog + One-Page Checkout */}
              <div className="lg:col-span-7 space-y-10 min-w-0">
                {/* 1. Unified Catalog Browser */}
                <section id="shop-catalog" className="scroll-mt-20 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                    <div>
                      <h2 className="font-display text-xl font-semibold tracking-tight text-[#0F172A]">
                        Shop &amp; book in one bag
                      </h2>
                      <p className="text-xs text-[#64748B] mt-0.5">
                        Mix products, promo packages, services, memberships, and tickets in a single checkout.
                      </p>
                    </div>
                    <div className="relative w-full sm:w-64">
                      <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="search"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search products, bundles, SKU"
                        aria-label="Search catalog"
                        className="w-full h-10 pl-9 pr-3 text-xs bg-white border border-[#D0D5DD] rounded-lg focus:outline-none focus:border-[#0F172A]"
                      />
                    </div>
                  </div>

                  {/* Interactive Category Filter Tabs */}
                  {categoryTabs.length > 2 && (
                    <div className="flex items-center gap-1 p-1 bg-[#F4F5F7] rounded-lg overflow-x-auto">
                      {categoryTabs.map((tab) => {
                        const active = activeFilter === tab.id;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setActiveFilter(tab.id)}
                            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                              active
                                ? 'bg-white text-[#0F172A] shadow-sm'
                                : 'text-[#475569] hover:text-[#0F172A]'
                            }`}
                          >
                            {tab.label} · {tab.count}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {filteredCatalog.length === 0 ? (
                    <div className="py-12 px-6 border border-dashed border-[#D0D5DD] rounded-xl text-center space-y-2">
                      <p className="text-sm font-medium text-[#0F172A]">
                        {catalog.length === 0
                          ? 'No items published yet'
                          : 'No items match your search'}
                      </p>
                      <p className="text-xs text-[#64748B]">
                        {catalog.length === 0
                          ? 'Add services, products, or promo packages in the workspace to sell them here.'
                          : 'Try clearing your search or switching category.'}
                      </p>
                      {searchQuery && (
                        <button
                          type="button"
                          onClick={() => {
                            setSearchQuery('');
                            setActiveFilter('all');
                          }}
                          className="mt-2 px-4 py-1.5 text-xs font-medium border border-[#D0D5DD] rounded-lg hover:border-[#0F172A] cursor-pointer"
                        >
                          Clear filter
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                      {filteredCatalog.map((item) => {
                        const activeVariant = getActiveVariant(item);
                        const activeOption = getActiveOption(item);
                        const targetCartKey = makeCartKey(item.id, activeVariant?.id, activeOption?.id);
                        const inCartLine = cart.find((c) => c.cartKey === targetCartKey);
                        const basePrice =
                          activeVariant &&
                          typeof activeVariant.retailRrp === 'number' &&
                          activeVariant.retailRrp > 0
                            ? activeVariant.retailRrp
                            : item.price;
                        const displayPrice = Math.max(0, basePrice + (activeOption?.priceDelta ?? 0));
                        const compareAt = item.bundleConfig?.compareAtValue;
                        const savings =
                          compareAt && compareAt > displayPrice ? compareAt - displayPrice : 0;
                        const effectiveStock = activeVariant
                          ? activeVariant.stockCount
                          : item.productStock;
                        const effectiveStockStatus = activeVariant?.stockStatus ?? item.stockStatus;
                        const stockText = stockLabel(effectiveStockStatus, effectiveStock);
                        const isOutOfStock = effectiveStockStatus === 'out_of_stock';

                        const metaParts = [
                          item.brand || item.categoryLabel,
                          item.durationMinutes ? `${item.durationMinutes} min` : '',
                          item.sku || '',
                          stockText,
                        ].filter(Boolean);

                        const bundleSummary = item.bundleConfig
                          ? [
                              ...item.bundleConfig.includedServices.map((s) =>
                                s.unlimited ? `Unlimited ${s.name}` : `${s.quantity}× ${s.name}`
                              ),
                              ...item.bundleConfig.includedProducts.map(
                                (p) => `${p.quantity}× ${p.name}`
                              ),
                            ]
                          : [];

                        return (
                          <article
                            key={item.id}
                            className="flex flex-col border border-[#E5E7EB] rounded-xl bg-white overflow-hidden transition-transform duration-150 hover:-translate-y-0.5"
                          >
                            {/* Uniform 4:3 media container */}
                            <div className="aspect-[4/3] w-full bg-[#F4F5F7] overflow-hidden border-b border-[#F1F5F9]">
                              <SafePhoto
                                src={activeVariant?.imageUrl || item.photoUrl}
                                alt={item.name}
                                group={item.group}
                                fallbackLabel={item.bundleConfig?.promoBadge || item.brand || item.categoryLabel}
                              />
                            </div>

                            <div className="p-4 flex-1 flex flex-col gap-3">
                              <div className="space-y-1">
                                <p className="text-[11px] text-[#64748B] truncate">
                                  {metaParts.join(' · ')}
                                </p>
                                <h3 className="text-[15px] font-semibold text-[#0F172A] leading-snug line-clamp-2">
                                  {item.name}
                                </h3>
                                {item.description && (
                                  <p className="text-xs text-[#64748B] line-clamp-2 leading-relaxed">
                                    {item.description}
                                  </p>
                                )}
                              </div>

                              {/* Promo Package included breakdown */}
                              {bundleSummary.length > 0 && (
                                <p className="text-xs text-[#0F5C4D] leading-relaxed">
                                  Includes: {bundleSummary.slice(0, 4).join(' · ')}
                                  {item.bundleConfig?.validityMonths
                                    ? ` · ${item.bundleConfig.validityMonths} mo`
                                    : ''}
                                </p>
                              )}

                              {/* Variant Selector */}
                              {item.variantRows && item.variantRows.length > 0 && (
                                <div className="flex flex-wrap gap-1.5">
                                  {item.variantRows.slice(0, 6).map((v) => {
                                    const selected = activeVariant?.id === v.id;
                                    const vLabel = v.variantLabel || v.size || 'Option';
                                    return (
                                      <button
                                        key={v.id}
                                        type="button"
                                        onClick={() =>
                                          setSelectedVariantByItem((prev) => ({
                                            ...prev,
                                            [item.id]: v.id,
                                          }))
                                        }
                                        className={`px-2.5 py-1 text-[11px] font-medium rounded-md border cursor-pointer transition-colors ${
                                          selected
                                            ? 'border-[#0F172A] bg-[#0F172A] text-white'
                                            : 'border-[#D0D5DD] bg-white text-[#334155] hover:border-[#0F172A]'
                                        }`}
                                      >
                                        {vLabel}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}

                              {/* Optional Service Price Options */}
                              {item.priceOptions && item.priceOptions.length > 0 && (
                                <div className="flex flex-wrap gap-1.5">
                                  {item.priceOptions.slice(0, 5).map((opt) => {
                                    const selected = activeOption?.id === opt.id;
                                    return (
                                      <button
                                        key={opt.id}
                                        type="button"
                                        onClick={() =>
                                          setSelectedOptionByItem((prev) => ({
                                            ...prev,
                                            [item.id]: selected ? '' : opt.id,
                                          }))
                                        }
                                        className={`px-2.5 py-1 text-[11px] font-medium rounded-md border cursor-pointer transition-colors ${
                                          selected
                                            ? 'border-[#0F172A] bg-[#0F172A] text-white'
                                            : 'border-[#D0D5DD] bg-white text-[#334155] hover:border-[#0F172A]'
                                        }`}
                                      >
                                        {opt.label}
                                        {opt.priceDelta > 0 ? ` +${money(opt.priceDelta, currency)}` : ''}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}

                              {/* Price + Add to Bag row (aligned baseline) */}
                              <div className="mt-auto pt-2 flex items-center justify-between gap-3 border-t border-[#F1F5F9]">
                                <div className="min-w-0">
                                  <p className="text-[15px] font-semibold font-mono tabular-nums text-[#0F172A]">
                                    {item.commerce?.priceMode === 'quote'
                                      ? 'Quote'
                                      : item.commerce?.priceMode === 'from'
                                      ? `From ${money(displayPrice, currency)}`
                                      : money(displayPrice, currency)}
                                  </p>
                                  {savings > 0 && compareAt && (
                                    <p className="text-[11px] font-mono tabular-nums text-[#64748B]">
                                      <span className="line-through mr-1.5">
                                        {money(compareAt, currency)}
                                      </span>
                                      <span className="text-[#15803D] font-medium">
                                        Save {money(savings, currency)}
                                      </span>
                                    </p>
                                  )}
                                </div>

                                {inCartLine ? (
                                  <div className="flex items-center gap-1 border border-[#D0D5DD] rounded-lg p-0.5 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => updateCartQty(targetCartKey, -1)}
                                      aria-label={`Decrease quantity of ${item.name}`}
                                      className="w-8 h-8 rounded-md flex items-center justify-center text-[#334155] hover:bg-[#F4F5F7] cursor-pointer"
                                    >
                                      <Minus className="w-3.5 h-3.5" />
                                    </button>
                                    <span className="w-6 text-center text-xs font-mono tabular-nums font-semibold text-[#0F172A]">
                                      {inCartLine.qty}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => updateCartQty(targetCartKey, 1)}
                                      aria-label={`Increase quantity of ${item.name}`}
                                      className="w-8 h-8 rounded-md flex items-center justify-center text-[#0F172A] hover:bg-[#F4F5F7] cursor-pointer"
                                    >
                                      <Plus className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={isOutOfStock}
                                    onClick={() => addToCart(item)}
                                    style={!isOutOfStock ? { backgroundColor: safeAccent } : undefined}
                                    className="min-h-[38px] px-4 py-2 text-xs font-semibold text-white rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:bg-[#CBD5E1] disabled:cursor-not-allowed hover:opacity-90 transition-opacity"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                    {isOutOfStock ? 'Sold out' : 'Add to bag'}
                                  </button>
                                )}
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}

                  {activePackages.length > 0 && (
                    <div className="pt-2 space-y-2">
                      <p className="text-xs font-medium text-[#64748B]">
                        Linked packages &amp; itineraries
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {activePackages.map((pkg) => (
                          <a
                            key={pkg.id}
                            href={`#/package/${encodeURIComponent(pkg.slug)}`}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D0D5DD] hover:border-[#0F172A] text-xs font-medium text-[#0F172A]"
                          >
                            {pkg.title}
                            <ExternalLink className="w-3 h-3 text-[#64748B]" />
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </section>

                {/* 2. Contact Details */}
                <section id="shop-contact" className="scroll-mt-20 pt-8 border-t border-[#E5E7EB] space-y-4">
                  <h2 className="font-display text-lg font-semibold tracking-tight text-[#0F172A]">
                    Contact details
                  </h2>
                  <div className="grid sm:grid-cols-2 gap-3.5">
                    <label className="block space-y-1 sm:col-span-2">
                      <span className="text-xs font-medium text-[#334155]">Full name</span>
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Jane Doe"
                        className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-[#D0D5DD] rounded-lg focus:outline-none focus:border-[#0F172A]"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-[#334155]">Mobile / WhatsApp</span>
                      <input
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder={country === 'UG' ? '+256 772 000 000' : '+27 82 000 0000'}
                        className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-[#D0D5DD] rounded-lg focus:outline-none focus:border-[#0F172A]"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-[#334155]">Email (receipt &amp; portal)</span>
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-[#D0D5DD] rounded-lg focus:outline-none focus:border-[#0F172A]"
                      />
                    </label>
                    <label className="block space-y-1 sm:col-span-2">
                      <span className="text-xs font-medium text-[#64748B]">Order note (optional)</span>
                      <textarea
                        rows={2}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Special requests, delivery instructions, or preferred stylist"
                        className="w-full px-3.5 py-2 text-sm bg-white border border-[#D0D5DD] rounded-lg focus:outline-none focus:border-[#0F172A]"
                      />
                    </label>
                  </div>

                  {resolvedConfig.showWhatsappReminder && (
                    <label className="inline-flex items-center gap-2.5 text-sm text-[#334155] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={whatsappReminder}
                        onChange={(e) => setWhatsappReminder(e.target.checked)}
                        style={{ accentColor: safeAccent }}
                        className="w-4 h-4 rounded"
                      />
                      <span>{resolvedConfig.whatsappReminderLabel}</span>
                    </label>
                  )}
                </section>

                {/* 3. Smart Appointment Date & Time (only when booking a service) */}
                {showScheduleSection && (resolvedConfig.showDatePicker || resolvedConfig.timeSlots.length > 0) && (
                  <section id="shop-schedule" className="scroll-mt-20 pt-8 border-t border-[#E5E7EB] space-y-4">
                    <div className="flex items-center gap-2">
                      <Calendar className="w-4 h-4 text-[#64748B]" />
                      <h2 className="font-display text-lg font-semibold tracking-tight text-[#0F172A]">
                        Preferred date &amp; time
                      </h2>
                    </div>

                    {resolvedConfig.showDatePicker && (
                      <label className="block space-y-1 max-w-xs">
                        <span className="text-xs font-medium text-[#334155]">Date</span>
                        <input
                          type="date"
                          value={preferredDate}
                          onChange={(e) => setPreferredDate(e.target.value)}
                          className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-[#D0D5DD] rounded-lg focus:outline-none focus:border-[#0F172A]"
                        />
                      </label>
                    )}

                    {resolvedConfig.timeSlots.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {resolvedConfig.timeSlots.map((slot) => {
                          const active = selectedTimeSlot === slot;
                          return (
                            <button
                              key={slot}
                              type="button"
                              onClick={() => setSelectedTimeSlot(active ? '' : slot)}
                              style={active ? { backgroundColor: safeAccent, borderColor: safeAccent } : undefined}
                              className={`min-h-[40px] px-4 py-2 text-xs font-mono tabular-nums font-medium rounded-lg border cursor-pointer transition-colors ${
                                active
                                  ? 'text-white'
                                  : 'bg-white text-[#0F172A] border-[#D0D5DD] hover:border-[#0F172A]'
                              }`}
                            >
                              {slot}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </section>
                )}

                {/* 4. Delivery & Collection */}
                {showDeliverySection && (
                  <section id="shop-delivery" className="scroll-mt-20 pt-8 border-t border-[#E5E7EB] space-y-4">
                    <div className="flex items-center gap-2">
                      <Truck className="w-4 h-4 text-[#64748B]" />
                      <h2 className="font-display text-lg font-semibold tracking-tight text-[#0F172A]">
                        Delivery &amp; collection
                      </h2>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setDeliveryMode('none')}
                        style={deliveryMode === 'none' ? { borderColor: safeAccent } : undefined}
                        className={`p-3.5 rounded-xl border text-left text-xs cursor-pointer transition-colors ${
                          deliveryMode === 'none'
                            ? 'border-2 bg-white text-[#0F172A]'
                            : 'border-[#D0D5DD] text-[#475569] hover:border-[#0F172A]'
                        }`}
                      >
                        <span className="font-semibold block">In-person / digital</span>
                        <span className="text-[11px] text-[#64748B]">No delivery fee</span>
                      </button>

                      {offersPickup && (
                        <button
                          type="button"
                          onClick={() => {
                            setDeliveryMode('pickup');
                            if (!pickupPointId && pickupLocations[0]) setPickupPointId(pickupLocations[0].id);
                          }}
                          style={deliveryMode === 'pickup' ? { borderColor: safeAccent } : undefined}
                          className={`p-3.5 rounded-xl border text-left text-xs cursor-pointer transition-colors ${
                            deliveryMode === 'pickup'
                              ? 'border-2 bg-white text-[#0F172A]'
                              : 'border-[#D0D5DD] text-[#475569] hover:border-[#0F172A]'
                          }`}
                        >
                          <span className="font-semibold inline-flex items-center gap-1.5">
                            <Store className="w-3.5 h-3.5" />
                            Pickup point
                          </span>
                          <span className="block text-[11px] text-[#64748B] mt-0.5">Collect in store</span>
                        </button>
                      )}

                      {offersPinDelivery && (
                        <button
                          type="button"
                          onClick={() => setDeliveryMode('pin')}
                          style={deliveryMode === 'pin' ? { borderColor: safeAccent } : undefined}
                          className={`p-3.5 rounded-xl border text-left text-xs cursor-pointer transition-colors ${
                            deliveryMode === 'pin'
                              ? 'border-2 bg-white text-[#0F172A]'
                              : 'border-[#D0D5DD] text-[#475569] hover:border-[#0F172A]'
                          }`}
                        >
                          <span className="font-semibold inline-flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5" />
                            Pin / courier delivery
                          </span>
                          <span className="block text-[11px] font-mono tabular-nums text-[#64748B] mt-0.5">
                            {defaultPinFee > 0 ? `+${money(defaultPinFee, currency)}` : 'Zone fee applies'}
                          </span>
                        </button>
                      )}

                      {offersDistrictBus && (
                        <button
                          type="button"
                          onClick={() => setDeliveryMode('district_bus')}
                          style={deliveryMode === 'district_bus' ? { borderColor: safeAccent } : undefined}
                          className={`p-3.5 rounded-xl border text-left text-xs cursor-pointer transition-colors ${
                            deliveryMode === 'district_bus'
                              ? 'border-2 bg-white text-[#0F172A]'
                              : 'border-[#D0D5DD] text-[#475569] hover:border-[#0F172A]'
                          }`}
                        >
                          <span className="font-semibold block">District / bus parcel</span>
                          <span className="block text-[11px] font-mono tabular-nums text-[#64748B] mt-0.5">
                            {defaultDistrictBusFee > 0 ? `+${money(defaultDistrictBusFee, currency)}` : 'By route'}
                          </span>
                        </button>
                      )}
                    </div>

                    {deliveryMode === 'pickup' && pickupLocations.length > 0 && (
                      <div className="divide-y divide-[#E5E7EB] border border-[#D0D5DD] rounded-xl overflow-hidden">
                        {pickupLocations.map((loc) => (
                          <label key={loc.id} className="p-3 flex items-center justify-between gap-3 text-xs cursor-pointer">
                            <span className="flex items-start gap-2.5 min-w-0">
                              <input
                                type="radio"
                                name="pickup-location"
                                checked={pickupPointId === loc.id}
                                onChange={() => setPickupPointId(loc.id)}
                                style={{ accentColor: safeAccent }}
                                className="mt-0.5"
                              />
                              <span className="min-w-0">
                                <span className="block font-medium text-[#0F172A]">{loc.label}</span>
                                {loc.landmark && (
                                  <span className="block text-[11px] text-[#64748B]">{loc.landmark}</span>
                                )}
                              </span>
                            </span>
                            <span className="font-mono tabular-nums text-[#0F172A] shrink-0">
                              {loc.fee > 0 ? money(loc.fee, currency) : 'Free'}
                            </span>
                          </label>
                        ))}
                      </div>
                    )}

                    {deliveryMode === 'pin' && (
                      <div className="grid sm:grid-cols-2 gap-3 text-xs">
                        <label className="block sm:col-span-2">
                          <span className="font-medium text-[#334155]">Google Maps pin link (optional)</span>
                          <input
                            type="url"
                            value={mapPinUrl}
                            onChange={(e) => setMapPinUrl(e.target.value)}
                            placeholder="https://maps.google.com/?q=..."
                            className="mt-1 w-full min-h-[42px] px-3 py-2 text-sm border border-[#D0D5DD] rounded-lg focus:outline-none focus:border-[#0F172A]"
                          />
                        </label>
                        <label className="block sm:col-span-2">
                          <span className="font-medium text-[#334155]">Address or nearby landmark</span>
                          <input
                            type="text"
                            value={landmark}
                            onChange={(e) => setLandmark(e.target.value)}
                            placeholder="e.g. 14 Rivonia Rd, opposite Shell garage"
                            className="mt-1 w-full min-h-[42px] px-3 py-2 text-sm border border-[#D0D5DD] rounded-lg focus:outline-none focus:border-[#0F172A]"
                          />
                        </label>
                      </div>
                    )}

                    {deliveryMode === 'district_bus' && (
                      <label className="block text-xs">
                        <span className="font-medium text-[#334155]">Destination district or bus park</span>
                        <input
                          type="text"
                          value={districtRoute}
                          onChange={(e) => setDistrictRoute(e.target.value)}
                          placeholder="e.g. Jinja main stage / Kampala Namayiba bus park"
                          className="mt-1 w-full min-h-[42px] px-3 py-2 text-sm border border-[#D0D5DD] rounded-lg focus:outline-none focus:border-[#0F172A]"
                        />
                      </label>
                    )}

                    {deliveryMode !== 'none' && (
                      <div className="grid sm:grid-cols-2 gap-3 text-xs">
                        <label className="block">
                          <span className="font-medium text-[#334155]">Recipient name (optional)</span>
                          <input
                            type="text"
                            value={recipientName}
                            onChange={(e) => setRecipientName(e.target.value)}
                            className="mt-1 w-full min-h-[42px] px-3 py-2 text-sm border border-[#D0D5DD] rounded-lg focus:outline-none focus:border-[#0F172A]"
                          />
                        </label>
                        <label className="block">
                          <span className="font-medium text-[#334155]">Recipient phone (optional)</span>
                          <input
                            type="tel"
                            value={recipientPhone}
                            onChange={(e) => setRecipientPhone(e.target.value)}
                            className="mt-1 w-full min-h-[42px] px-3 py-2 text-sm border border-[#D0D5DD] rounded-lg focus:outline-none focus:border-[#0F172A]"
                          />
                        </label>
                      </div>
                    )}
                  </section>
                )}

                {/* 5. Payment */}
                <section id="shop-payment" className="scroll-mt-20 pt-8 border-t border-[#E5E7EB] space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-lg font-semibold tracking-tight text-[#0F172A]">
                      Payment
                    </h2>
                    <span className="text-xs text-[#64748B]">
                      {country === 'UG' ? 'Uganda · UGX' : 'South Africa · ZAR'}
                    </span>
                  </div>

                  {(offersDeposit || offersLayBy) && (
                    <div className="flex flex-wrap gap-1.5 p-1 bg-[#F4F5F7] rounded-lg w-fit">
                      <button
                        type="button"
                        onClick={() => setPaymentPlan('full')}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                          effectivePlan === 'full' ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#475569]'
                        }`}
                      >
                        Pay full
                      </button>
                      {offersDeposit && (
                        <button
                          type="button"
                          onClick={() => setPaymentPlan('deposit')}
                          className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                            effectivePlan === 'deposit' ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#475569]'
                          }`}
                        >
                          Deposit
                        </button>
                      )}
                      {offersLayBy && (
                        <button
                          type="button"
                          onClick={() => setPaymentPlan('lay_by')}
                          className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                            effectivePlan === 'lay_by' ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#475569]'
                          }`}
                        >
                          Lay-by ({layByMeta.pct}%)
                        </button>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {(
                      [
                        { id: 'card', label: 'Card', icon: CreditCard, allowed: true },
                        { id: 'eft', label: 'Instant EFT', icon: Landmark, allowed: true },
                        { id: 'momo', label: 'Phone wallet', icon: Smartphone, allowed: mobileMoneyAllowed },
                      ] as const
                    )
                      .filter((m) => m.allowed)
                      .map((m) => {
                        const Icon = m.icon;
                        const active = paymentMethod === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setPaymentMethod(m.id)}
                            style={active ? { borderColor: safeAccent } : undefined}
                            className={`min-h-[46px] px-3.5 py-2.5 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                              active
                                ? 'border-2 bg-white text-[#0F172A]'
                                : 'border-[#D0D5DD] bg-white text-[#475569] hover:border-[#0F172A]'
                            }`}
                          >
                            <Icon className="w-4 h-4" />
                            {m.label}
                          </button>
                        );
                      })}
                  </div>

                  {paymentMethod === 'momo' && (
                    <div className="p-4 rounded-xl bg-[#F7F8FA] border border-[#E5E7EB] space-y-2 text-xs">
                      <p className="font-semibold text-[#0F172A]">
                        Mobile Money
                        {site?.settings.payments?.mobileMoneyProvider
                          ? ` · ${site.settings.payments.mobileMoneyProvider}`
                          : ''}
                      </p>
                      {site?.settings.payments?.mobileMoneyNumber && (
                        <p className="font-mono tabular-nums text-[#334155]">
                          Send to: {site.settings.payments.mobileMoneyNumber}
                        </p>
                      )}
                      {site?.settings.delivery?.mobileMoneyInstructions && (
                        <p className="text-[#475569]">{site.settings.delivery.mobileMoneyInstructions}</p>
                      )}
                      <input
                        type="tel"
                        value={momoPhone}
                        onChange={(e) => setMomoPhone(e.target.value)}
                        placeholder="Your Mobile Money number"
                        className="w-full min-h-[40px] px-3 py-2 text-xs bg-white border border-[#D0D5DD] rounded-lg focus:outline-none focus:border-[#0F172A]"
                      />
                    </div>
                  )}

                  {(paymentRef.trim() || paymentMethod !== 'card') && (
                    <input
                      type="text"
                      value={paymentRef}
                      onChange={(e) => setPaymentRef(e.target.value)}
                      placeholder="Payment reference (if already paid)"
                      className="w-full min-h-[42px] px-3.5 py-2 text-xs bg-white border border-[#D0D5DD] rounded-lg focus:outline-none focus:border-[#0F172A]"
                    />
                  )}

                  <label className="flex items-start gap-2.5 text-xs text-[#334155] cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={consent}
                      onChange={(e) => setConsent(e.target.checked)}
                      style={{ accentColor: safeAccent }}
                      className="mt-0.5 w-4 h-4 rounded"
                      required
                    />
                    <span>
                      I accept the order terms and privacy notice ({country === 'UG' ? 'Uganda DPPA' : 'POPIA'}).
                    </span>
                  </label>
                </section>

                {/* Optional Video / Gallery */}
                {(promoVideoParsed || resolvedConfig.galleryImages.length > 0) && (
                  <section className="pt-8 border-t border-[#E5E7EB] space-y-4">
                    <h2 className="font-display text-lg font-semibold tracking-tight text-[#0F172A]">
                      Showcase
                    </h2>
                    {promoVideoParsed && (
                      <div className="aspect-video w-full rounded-xl overflow-hidden bg-[#0F172A]">
                        {promoVideoParsed.type === 'direct' ? (
                          <video src={promoVideoParsed.src} controls playsInline className="w-full h-full object-cover" />
                        ) : (
                          <iframe
                            src={promoVideoParsed.src}
                            title="Storefront video"
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                            allowFullScreen
                            className="w-full h-full"
                          />
                        )}
                      </div>
                    )}
                    {resolvedConfig.galleryImages.length > 0 && (
                      <div className="grid sm:grid-cols-2 gap-3">
                        {resolvedConfig.galleryImages.map((img) => (
                          <figure key={img.id} className="space-y-1.5">
                            <div className="aspect-[4/3] rounded-xl overflow-hidden border border-[#E5E7EB] bg-[#F4F5F7]">
                              <SafePhoto
                                src={img.url}
                                alt={img.caption || 'Gallery photo'}
                                group="product"
                                fallbackLabel={img.caption || 'Photo'}
                              />
                            </div>
                            {img.caption && <figcaption className="text-xs text-[#64748B]">{img.caption}</figcaption>}
                          </figure>
                        ))}
                      </div>
                    )}
                  </section>
                )}

                {/* Collapsible Policies & Questions */}
                <div className="pt-6 border-t border-[#E5E7EB] space-y-3">
                  <button
                    type="button"
                    onClick={() => setShowPolicies((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                  >
                    {showPolicies ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    {showPolicies ? 'Hide policies & FAQs' : 'Returns, policies, FAQs & WhatsApp'}
                  </button>
                  {showPolicies && (
                    <div className="p-4 rounded-xl bg-[#F7F8FA] border border-[#E5E7EB] space-y-3 text-xs text-[#475569]">
                      <p>
                        <strong className="text-[#0F172A]">Returns &amp; exchanges:</strong> {sellerReturnsText}
                      </p>
                      {hasFarmProduce && (
                        <p>
                          <strong className="text-[#0F172A]">Spoiled goods:</strong> {spoiledGoodsText}
                        </p>
                      )}
                      {site?.settings.payments?.commissionRefundPolicy && isSplitDeposits && (
                        <p>{formatCommissionRefundPolicy(site.settings.payments.commissionRefundPolicy)}</p>
                      )}
                      {resolvedConfig.faqs.map((faq) => (
                        <div key={faq.id}>
                          <p className="font-semibold text-[#0F172A]">{faq.question}</p>
                          <p className="mt-0.5">{faq.answer}</p>
                        </div>
                      ))}
                      {directWaHref && (
                        <a
                          href={directWaHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 font-semibold text-[#0F172A] hover:underline"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          Chat with {site?.settings.businessName} on WhatsApp
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* RIGHT COLUMN: Sticky Shopify Unified Bag & Order Summary */}
              <aside
                id="shop-bag"
                className="lg:col-span-5 lg:sticky lg:top-20 bg-[#F7F8FA] border border-[#E5E7EB] rounded-2xl p-5 sm:p-6 space-y-5"
              >
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-display text-lg font-semibold tracking-tight text-[#0F172A]">
                    Your bag ({totalBagCount})
                  </h2>
                  {cart.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setCart([])}
                      className="text-xs text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                    >
                      Clear bag
                    </button>
                  )}
                </div>

                {/* Bag Items */}
                {resolvedCartLines.length === 0 ? (
                  <div className="py-8 px-4 rounded-xl border border-dashed border-[#D0D5DD] bg-white text-center space-y-2">
                    <ShoppingBag className="w-6 h-6 text-[#94A3B8] mx-auto" />
                    <p className="text-sm font-medium text-[#0F172A]">Your bag is empty</p>
                    <p className="text-xs text-[#64748B]">
                      Click Add to bag on any product, promo package, service, or ticket.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-[#E5E7EB] border-b border-[#E5E7EB]">
                    {resolvedCartLines.map((line) => (
                      <div key={line.cartKey} className="py-3.5 flex items-start gap-3">
                        <div className="w-14 h-14 rounded-lg overflow-hidden border border-[#E5E7EB] bg-white shrink-0">
                          <SafePhoto
                            src={line.imageUrl}
                            alt={line.displayName}
                            group={line.item.group}
                          />
                        </div>
                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-sm font-medium text-[#0F172A] leading-snug truncate">
                              {line.item.name}
                            </p>
                            <span className="font-mono tabular-nums text-sm font-medium text-[#0F172A] shrink-0">
                              {money(line.lineTotal, currency)}
                            </span>
                          </div>
                          {(line.variantLabel || line.optionLabel) && (
                            <p className="text-[11px] text-[#64748B]">
                              {[line.variantLabel, line.optionLabel].filter(Boolean).join(' · ')}
                            </p>
                          )}
                          <div className="flex items-center justify-between pt-1">
                            <div className="inline-flex items-center gap-1 bg-white border border-[#D0D5DD] rounded-md p-0.5">
                              <button
                                type="button"
                                onClick={() => updateCartQty(line.cartKey, -1)}
                                aria-label="Decrease quantity"
                                className="w-6 h-6 flex items-center justify-center text-[#334155] hover:bg-[#F4F5F7] rounded cursor-pointer"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="w-5 text-center text-xs font-mono tabular-nums font-semibold">
                                {line.qty}
                              </span>
                              <button
                                type="button"
                                onClick={() => updateCartQty(line.cartKey, 1)}
                                aria-label="Increase quantity"
                                className="w-6 h-6 flex items-center justify-center text-[#0F172A] hover:bg-[#F4F5F7] rounded cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => removeCartLine(line.cartKey)}
                              aria-label={`Remove ${line.item.name}`}
                              className="p-1 text-[#94A3B8] hover:text-[#B91C1C] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Quick Optional Add-ons (Upsells) */}
                {resolvedConfig.addOns.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-[#475569]">Quick add-ons</p>
                    <div className="space-y-1.5">
                      {resolvedConfig.addOns.map((addon) => {
                        const checked = Boolean(selectedAddOnIds[addon.id]);
                        return (
                          <label
                            key={addon.id}
                            className="flex items-center justify-between gap-2 text-xs text-[#0F172A] cursor-pointer"
                          >
                            <span className="inline-flex items-center gap-2 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) =>
                                  setSelectedAddOnIds((prev) => ({
                                    ...prev,
                                    [addon.id]: e.target.checked,
                                  }))
                                }
                                style={{ accentColor: safeAccent }}
                                className="w-3.5 h-3.5 rounded"
                              />
                              <span className="truncate">{addon.label}</span>
                            </span>
                            {addon.price > 0 && (
                              <span className="font-mono tabular-nums text-[#475569] shrink-0">
                                +{money(addon.price, currency)}
                              </span>
                            )}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Discount / Coupon / Voucher Code */}
                <div className="space-y-1.5">
                  <div className="flex gap-1.5">
                    <div className="relative flex-1 min-w-0">
                      <Tag className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={promoInput}
                        onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                        placeholder="Promo, coupon, or voucher code"
                        aria-label="Promo, coupon, or voucher code"
                        className="w-full h-10 pl-8 pr-3 text-xs bg-white font-mono uppercase border border-[#D0D5DD] rounded-lg focus:outline-none focus:border-[#0F172A]"
                      />
                    </div>
                    {appliedPromo ? (
                      <button
                        type="button"
                        onClick={() => {
                          setAppliedPromo(null);
                          setPromoInput('');
                          setPromoMsg('');
                        }}
                        className="px-3 text-xs font-medium text-[#475569] bg-white border border-[#D0D5DD] rounded-lg hover:text-[#0F172A] cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={promoLoading || !promoInput.trim()}
                        onClick={() => validatePromo(promoInput)}
                        className="px-4 text-xs font-semibold text-[#0F172A] bg-white border border-[#D0D5DD] hover:border-[#0F172A] rounded-lg disabled:opacity-50 cursor-pointer"
                      >
                        {promoLoading ? '…' : 'Apply'}
                      </button>
                    )}
                  </div>
                  {promoMsg && <p className="text-[11px] text-[#B91C1C]">{promoMsg}</p>}
                  {appliedPromo && promoBelowMinSpend && (
                    <p className="text-[11px] text-[#B45309]">
                      Add {money((appliedPromo.minSpend ?? 0) - rawSubtotal, currency)} more to use {appliedPromo.code}.
                    </p>
                  )}
                  {appliedPromo && !promoBelowMinSpend && (
                    <p className="text-[11px] text-[#15803D]">
                      {appliedPromo.code} applied · {appliedPromo.label}
                      {appliedPromo.discountType === 'percent' && appliedPromo.discountPercent > 0
                        ? ` (-${appliedPromo.discountPercent}%)`
                        : ` (-${money(discountAmount, currency)})`}
                    </p>
                  )}
                </div>

                {/* Member perks, loyalty points & eWallet (auto-detected by mobile number) */}
                {rewardsLoading && (
                  <p className="text-[11px] text-[#64748B]">Checking member perks, points &amp; eWallet…</p>
                )}
                {rewardsPreview && (
                  <div className="p-3 rounded-xl bg-[#EAF3F1]/60 border border-[#C6DDD7] space-y-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#0F5C4D]">
                        {rewardsPreview.memberActive
                          ? `${rewardsPreview.memberTierName || 'Member'} perks unlocked`
                          : `${rewardsPreview.tier || 'Rewards'} account linked`}
                      </span>
                      {rewardsPreview.ewalletBalance > 0 && (
                        <span className="font-mono text-[11px] text-[#0F172A]">
                          eWallet: {money(rewardsPreview.ewalletBalance, currency)}
                        </span>
                      )}
                    </div>

                    {rewardsPreview.memberActive && rewardsPreview.memberDiscountPercent > 0 && !promoIsMembershipCode && (
                      <label className="flex items-center justify-between gap-2 cursor-pointer text-[#0F172A]">
                        <span className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={useMemberDiscount}
                            onChange={(e) => setUseMemberDiscount(e.target.checked)}
                            className="accent-[#0F5C4D]"
                          />
                          Apply {rewardsPreview.memberDiscountPercent}% member discount
                        </span>
                        <span className="font-mono text-[#15803D]">
                          -{money(memberDiscountAmount, currency)}
                        </span>
                      </label>
                    )}

                    {rewardsPreview.pointsBalance > 0 && (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-[#0F172A]">
                          <span>
                            Points: <strong>{rewardsPreview.pointsBalance}</strong> ({money(rewardsPreview.pointsValue, currency)})
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setPointsToRedeem(effectivePointsRedeemed > 0 ? 0 : maxRedeemablePoints)
                            }
                            className="text-[11px] font-semibold text-[#0F5C4D] hover:underline cursor-pointer"
                          >
                            {effectivePointsRedeemed > 0 ? 'Clear' : `Use max (${maxRedeemablePoints})`}
                          </button>
                        </div>
                        {effectivePointsRedeemed > 0 && (
                          <p className="text-[11px] text-[#15803D] font-mono">
                            Redeeming {effectivePointsRedeemed} pts (-{money(pointsDiscountAmount, currency)})
                          </p>
                        )}
                      </div>
                    )}

                    {rewardsPreview.ewalletBalance > 0 && (
                      <label className="flex items-center justify-between gap-2 cursor-pointer text-[#0F172A] pt-1 border-t border-[#C6DDD7]">
                        <span className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={useEwallet}
                            onChange={(e) => setUseEwallet(e.target.checked)}
                            className="accent-[#0F5C4D]"
                          />
                          Pay with eWallet ({money(rewardsPreview.ewalletBalance, currency)})
                        </span>
                        {useEwallet && (
                          <span className="font-mono text-[#0F5C4D]">
                            -{money(ewalletApplied, currency)}
                          </span>
                        )}
                      </label>
                    )}
                  </div>
                )}

                {/* Tip selector */}
                <div className="space-y-1.5">
                  <span className="text-[11px] font-medium text-[#475569] block">Add a tip (optional)</span>
                  <div className="grid grid-cols-5 gap-1.5">
                    {(
                      [
                        ['none', 'None'],
                        ['10', '10%'],
                        ['15', '15%'],
                        ['20', '20%'],
                        ['custom', 'Other'],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setTipMode(val)}
                        className={`h-8 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                          tipMode === val
                            ? 'bg-[#0F5C4D] text-white border-[#0F5C4D]'
                            : 'bg-white text-[#475569] border-[#D0D5DD] hover:border-[#0F172A]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {tipMode === 'custom' && (
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={customTip}
                      onChange={(e) => setCustomTip(e.target.value)}
                      placeholder={`Custom tip (${currency})`}
                      className="w-full h-9 px-3 text-xs bg-white font-mono border border-[#D0D5DD] rounded-lg focus:outline-none focus:border-[#0F172A]"
                    />
                  )}
                </div>

                {/* Totals */}
                <div className="space-y-2 text-sm pt-2 border-t border-[#E5E7EB]">
                  <div className="flex justify-between text-[#475569]">
                    <span>Subtotal</span>
                    <span className="font-mono tabular-nums">{money(rawSubtotal, currency)}</span>
                  </div>
                  {appliedPromo && discountAmount > 0 && (
                    <div className="flex justify-between text-[#15803D] text-xs">
                      <span>
                        {appliedPromo.discountType === 'voucher' ? 'Voucher' : 'Code'} ({appliedPromo.code})
                      </span>
                      <span className="font-mono tabular-nums">-{money(discountAmount, currency)}</span>
                    </div>
                  )}
                  {memberDiscountAmount > 0 && (
                    <div className="flex justify-between text-[#15803D] text-xs">
                      <span>Member discount (-{activeMemberDiscountPct}%)</span>
                      <span className="font-mono tabular-nums">-{money(memberDiscountAmount, currency)}</span>
                    </div>
                  )}
                  {pointsDiscountAmount > 0 && (
                    <div className="flex justify-between text-[#15803D] text-xs">
                      <span>Points ({effectivePointsRedeemed} pts)</span>
                      <span className="font-mono tabular-nums">-{money(pointsDiscountAmount, currency)}</span>
                    </div>
                  )}
                  {deliveryMode !== 'none' && (
                    <div className="flex justify-between text-[#475569] text-xs">
                      <span>
                        {deliveryMode === 'pickup'
                          ? 'Pickup'
                          : deliveryMode === 'district_bus'
                          ? 'District / bus parcel'
                          : 'Delivery'}
                      </span>
                      <span className="font-mono tabular-nums">
                        {deliveryFee > 0 ? money(deliveryFee, currency) : 'Free'}
                      </span>
                    </div>
                  )}
                  {taxRegime.ratePercent > 0 && (
                    <div className="flex justify-between text-[#475569] text-xs">
                      <span>
                        {taxRegime.label} ({taxRegime.ratePercent}% {taxRegime.mode})
                      </span>
                      <span className="font-mono tabular-nums">{money(taxAmount, currency)}</span>
                    </div>
                  )}
                  {tipAmount > 0 && (
                    <div className="flex justify-between text-[#475569] text-xs">
                      <span>Tip (not taxed)</span>
                      <span className="font-mono tabular-nums">{money(tipAmount, currency)}</span>
                    </div>
                  )}
                  {ewalletApplied > 0 && (
                    <div className="flex justify-between text-[#0F5C4D] text-xs font-medium">
                      <span>Paid from eWallet</span>
                      <span className="font-mono tabular-nums">-{money(ewalletApplied, currency)}</span>
                    </div>
                  )}
                  <div className="flex justify-between pt-2.5 border-t border-[#E5E7EB] text-base font-bold text-[#0F172A]">
                    <span>{depositDue <= 0 ? 'Covered by eWallet' : 'Due now'}</span>
                    <span className="font-mono tabular-nums">{money(depositDue, currency)}</span>
                  </div>
                  {balanceLater > 0 && (
                    <p className="text-xs text-[#64748B] flex justify-between">
                      <span>Balance later{effectivePlan === 'lay_by' ? ` (${layByMeta.days}d)` : ''}</span>
                      <span className="font-mono tabular-nums">{money(balanceLater, currency)}</span>
                    </p>
                  )}
                  {estimatedPointsEarned > 0 && (
                    <p className="text-[11px] text-[#0F5C4D]">
                      Earn +{estimatedPointsEarned} loyalty points when payment is confirmed.
                    </p>
                  )}
                </div>

                {/* Live Gateway Split Breakdowns */}
                {liveSplitBreakdown && (
                  <div className="p-3 rounded-xl bg-white border border-[#E5E7EB] space-y-1 text-[11px]">
                    <p className="font-semibold text-[#0F172A]">Paystack split breakdown</p>
                    <div className="flex justify-between text-[#475569]">
                      <span>Business receives (est.)</span>
                      <span className="font-mono tabular-nums font-medium">
                        {money(liveSplitBreakdown.salonNetShare, currency)}
                      </span>
                    </div>
                    <p className="text-[#64748B]">{formatSplitFeeBearerLabel(liveSplitBreakdown.feeBearer)}</p>
                  </div>
                )}

                {liveFlutterwaveBreakdown && (
                  <div className="p-3 rounded-xl bg-white border border-[#E5E7EB] space-y-1 text-[11px]">
                    <p className="font-semibold text-[#0F172A]">Flutterwave UGX split</p>
                    <div className="flex justify-between text-[#475569]">
                      <span>Seller receives (est.)</span>
                      <span className="font-mono tabular-nums font-medium">
                        {money(liveFlutterwaveBreakdown.sellerNetShare, currency)}
                      </span>
                    </div>
                    <p className="text-[#64748B]">{formatFlutterwaveFeeBearerLabel(liveFlutterwaveBreakdown.feeBearer)}</p>
                  </div>
                )}

                {error && (
                  <p role="alert" className="text-xs font-medium text-[#B91C1C]">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting || totalBagCount === 0}
                  style={{ backgroundColor: safeAccent }}
                  className="w-full min-h-[48px] py-3 rounded-xl text-white text-sm font-semibold cursor-pointer inline-flex items-center justify-center gap-2 hover:opacity-90 disabled:opacity-50 transition-opacity"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  {ctaButtonText}
                </button>

                {resolvedConfig.trustNote && (
                  <p className="text-xs text-[#64748B] leading-relaxed text-center">
                    {resolvedConfig.trustNote}
                  </p>
                )}

                {/* Bulk Quote Option */}
                {anyItemOffersBulkQuote && (
                  <div className="pt-2 border-t border-[#E5E7EB] space-y-2">
                    <button
                      type="button"
                      onClick={() => setBulkOpen((v) => !v)}
                      className="w-full text-xs font-medium text-[#475569] hover:text-[#0F172A] cursor-pointer"
                    >
                      {bulkOpen ? 'Hide bulk quote form' : 'Buying in bulk? Request a quote'}
                    </button>
                    {bulkOpen && (
                      <div className="p-3 rounded-xl bg-white border border-[#E5E7EB] space-y-2 text-xs">
                        {bulkSentRef ? (
                          <p className="text-[#0F5C4D] font-medium">
                            Quote request sent (ref: {bulkSentRef}).
                          </p>
                        ) : (
                          <>
                            <input
                              type="text"
                              value={bulkOrg}
                              onChange={(e) => setBulkOrg(e.target.value)}
                              placeholder="Business or group name"
                              className="w-full h-8 px-2.5 rounded border border-[#D0D5DD] text-xs"
                            />
                            <input
                              type="text"
                              value={bulkProduct}
                              onChange={(e) => setBulkProduct(e.target.value)}
                              placeholder="Product or package"
                              className="w-full h-8 px-2.5 rounded border border-[#D0D5DD] text-xs"
                            />
                            <input
                              type="text"
                              value={bulkQty}
                              onChange={(e) => setBulkQty(e.target.value)}
                              placeholder="Quantity"
                              className="w-full h-8 px-2.5 rounded border border-[#D0D5DD] text-xs"
                            />
                            <input
                              type="text"
                              value={bulkRoute}
                              onChange={(e) => setBulkRoute(e.target.value)}
                              placeholder="Delivery route (optional)"
                              className="w-full h-8 px-2.5 rounded border border-[#D0D5DD] text-xs"
                            />
                            {bulkError && <p className="text-[11px] text-[#B91C1C]">{bulkError}</p>}
                            <button
                              type="button"
                              disabled={bulkBusy}
                              onClick={async () => {
                                setBulkError('');
                                if (!fullName.trim() || !phone.trim() || !bulkProduct.trim() || !bulkQty.trim()) {
                                  setBulkError('Enter your name, mobile, product, and quantity.');
                                  return;
                                }
                                setBulkBusy(true);
                                try {
                                  const r = await fetch('/api/public/bulk-quote', {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({
                                      tenant: cleanSlug,
                                      buyerName: fullName.trim(),
                                      organisation: bulkOrg.trim(),
                                      phone: phone.trim(),
                                      product: bulkProduct.trim(),
                                      quantity: bulkQty.trim(),
                                      districtOrRoute: bulkRoute.trim(),
                                    }),
                                  });
                                  const j = await r.json().catch(() => ({}));
                                  if (!r.ok) setBulkError(j.error || 'Could not send quote.');
                                  else setBulkSentRef(String(j.reference || 'SAVED'));
                                } catch {
                                  setBulkError('Network error sending quote.');
                                } finally {
                                  setBulkBusy(false);
                                }
                              }}
                              style={{ backgroundColor: safeAccent }}
                              className="w-full h-8 rounded text-white font-semibold cursor-pointer disabled:opacity-60"
                            >
                              {bulkBusy ? 'Sending…' : 'Send bulk quote request'}
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <div className="pt-2 border-t border-[#E5E7EB] flex items-center justify-between gap-2 text-[11px] text-[#64748B]">
                  <a
                    href={`#/members/${encodeURIComponent(cleanSlug)}`}
                    className="inline-flex items-center gap-1 hover:text-[#0F172A]"
                  >
                    <Users className="w-3 h-3" />
                    Member directory
                  </a>
                  {onOpenPortal ? (
                    <button
                      type="button"
                      onClick={() => onOpenPortal(cleanSlug)}
                      className="inline-flex items-center gap-1 hover:text-[#0F172A] cursor-pointer"
                    >
                      <ShieldCheck className="w-3 h-3" />
                      Customer portal
                    </button>
                  ) : (
                    <a
                      href={`#/portal/customer?tenant=${encodeURIComponent(cleanSlug)}`}
                      className="inline-flex items-center gap-1 hover:text-[#0F172A]"
                    >
                      <ShieldCheck className="w-3 h-3" />
                      Customer portal
                    </a>
                  )}
                </div>
              </aside>
            </form>

            {/* Mobile compact sticky checkout bar (<= 15% mobile height) */}
            <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-[#E5E7EB] px-4 h-14 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] text-[#64748B]">
                  {totalBagCount} {totalBagCount === 1 ? 'item' : 'items'}
                </p>
                <p className="text-sm font-mono tabular-nums font-bold text-[#0F172A]">
                  {money(depositDue, currency)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => scrollTo('shop-bag')}
                style={{ backgroundColor: safeAccent }}
                className="min-h-[40px] px-5 py-2 text-xs font-semibold text-white rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                {totalBagCount > 0 ? 'View bag & pay' : 'View bag'}
              </button>
            </div>
          </>
        )}
      </div>

      <footer className="border-t border-[#F1F5F9] bg-white py-5 px-4 sm:px-6">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#64748B]">
          <span>{site?.settings.businessName || cleanSlug}</span>
          <span>Powered by OmniGrow</span>
        </div>
      </footer>

      <OnePageCustomizerDrawer
        open={customizerOpen}
        config={resolvedConfig}
        currency={currency === 'UGX' ? 'UGX' : 'R'}
        onChange={(next) => {
          setDraftConfig(next);
          setSaveStatus('idle');
        }}
        onSave={handleSaveCustomizer}
        onReset={handleResetCustomizer}
        onClose={() => setCustomizerOpen(false)}
        saveStatus={saveStatus}
      />
    </div>
  );
};
