import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Check,
  CheckCircle2,
  Download,
  Gift,
  Minus,
  Package,
  Pencil,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { formatMoney, getCurrencySymbol, resolveWorkspaceCurrency } from '../data/countryConfig';
import { downloadTextFile, uid } from '../store/storage';
import type {
  OmniGrowData,
  ProductCommissionType,
  ProductStockStatus,
  ProductVariantRow,
  PromoBundleConfig,
  PromoBundleProductItem,
  PromoBundleServiceItem,
  SalonService,
  WooProductActionHook,
} from '../types/omnigrow';
import type { WooSyncItem } from '../types/wooSync';
import {
  SAMPLE_FULL_PRODUCT_CSV,
  SAMPLE_TRADE_PRODUCT_CSV,
  STOCK_STATUS_LABELS,
  WOO_ACTION_HOOK_META,
  WOO_SYSTEM_SKUS,
  buildOmniGrowProductCsv,
  buildWooSystemSkuCsv,
  computeBundleCompareValue,
  computeCommissionEstimate,
  createStarterPromoBundlePresets,
  parseProductCsv,
} from '../utils/productCatalog';

export type ProductsCatalogSubTab = 'catalog' | 'variants' | 'promos' | 'import_woo';

interface ProductsCatalogManagerProps {
  data: OmniGrowData;
  onUpdateData: (updater: (prev: OmniGrowData) => OmniGrowData) => void;
  onEditItem: (item: SalonService) => void;
  onDuplicateItem: (item: SalonService) => void;
  onCreateProduct: () => void;
  onNotify: (msg: string) => void;
  initialSubTab?: ProductsCatalogSubTab;
}

const INPUT_CLS =
  'w-full h-9 px-3 rounded-lg border border-[#D0D5DD] bg-white text-xs text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]/20 focus:border-[#0F5C4D]';
const LABEL_CLS = 'block text-[11px] font-medium text-[#475569] mb-1';

function isProductItem(s: SalonService): boolean {
  return s.fulfillmentKind === 'product' || Boolean(s.variantRows && s.variantRows.length > 0);
}

function isPromoBundleItem(s: SalonService): boolean {
  return Boolean(s.bundleConfig?.isPromoBundle);
}

function buildEmptyBundle(country: 'ZA' | 'UG'): SalonService {
  return {
    id: uid('bnd'),
    sku: `PROMO-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    name: '',
    category: 'Promo Packages',
    description: '',
    fulfillmentKind: 'membership',
    fulfillmentMode: 'appointment',
    paymentTiming: 'full',
    durationMinutes: 0,
    price: country === 'UG' ? 350000 : 1200,
    depositAmount: 0,
    membershipDurationMonths: 12,
    packageSessions: 12,
    packageBillingCycle: 'annual',
    packageExpiryDays: 365,
    commissionType: 'percentage',
    commissionValue: 10,
    isActive: true,
    isDraft: false,
    wooActionHook: 'membership_package',
    wooWebhookRoute: WOO_ACTION_HOOK_META.membership_package.defaultRoute,
    bundleConfig: {
      isPromoBundle: true,
      validityMonths: 12,
      promoBadge: 'Member Deal',
      billingFrequency: 'annual',
      includedServices: [],
      includedProducts: [],
      membershipBenefit: {
        grantMembership: true,
        memberDiscountPercent: 10,
        welcomePoints: 100,
      },
      commissionRule: {
        enabled: true,
        sellerType: 'percentage',
        sellerValue: 10,
        fulfillmentSplitPercent: 15,
        recurringRenewalCommission: true,
      },
      termsNote: '',
    },
  };
}

function toWooSyncItems(services: SalonService[]): WooSyncItem[] {
  const out: WooSyncItem[] = [];
  for (const s of services) {
    if (s.archived) continue;
    const isProd = isProductItem(s);
    const isBnd = isPromoBundleItem(s);
    if (!isProd && !isBnd) continue;
    const sku = (s.sku || `${isBnd ? 'PROMO' : 'PRD'}-${s.id.slice(-6)}`).toUpperCase();
    const hook: WooProductActionHook =
      s.wooActionHook ?? (isBnd ? 'membership_package' : 'product');
    out.push({
      sku,
      name: s.name,
      regularPrice: Math.max(0, Number(s.retailRrp ?? s.price) || 0),
      type: WOO_ACTION_HOOK_META[hook].wooType,
      category: s.category || (isBnd ? 'Promo Packages' : 'Retail Products'),
      shortDescription: s.description || `${s.name}${s.brand ? ` (${s.brand})` : ''}`,
      description: s.description || s.name,
      source: isBnd ? 'bundle' : 'product',
      actionHook: hook,
      webhookRoute: s.wooWebhookRoute || WOO_ACTION_HOOK_META[hook].defaultRoute,
    });
  }
  return out;
}

export const ProductsCatalogManager: React.FC<ProductsCatalogManagerProps> = ({
  data,
  onUpdateData,
  onEditItem,
  onDuplicateItem,
  onCreateProduct,
  onNotify,
  initialSubTab = 'catalog',
}) => {
  const country = data.settings.country;
  const currency = resolveWorkspaceCurrency(data.settings, data.billingEngine?.config?.defaultCurrency);
  const currencyPrefix = getCurrencySymbol(currency);

  const [subTab, setSubTab] = useState<ProductsCatalogSubTab>(initialSubTab);

  // Catalog filters
  const [search, setSearch] = useState('');
  const [brandFilter, setBrandFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState<'all' | 'product' | 'promo'>('all');
  const [stockFilter, setStockFilter] = useState<'all' | ProductStockStatus>('all');
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);

  // Variant inline add
  const [addingVariantForId, setAddingVariantForId] = useState<string | null>(null);
  const [newVarSize, setNewVarSize] = useState('');
  const [newVarQtyCase, setNewVarQtyCase] = useState('24');
  const [newVarCasePrice, setNewVarCasePrice] = useState('');
  const [newVarWs, setNewVarWs] = useState('');
  const [newVarReseller, setNewVarReseller] = useState('');
  const [newVarPartner, setNewVarPartner] = useState('');
  const [newVarRrp, setNewVarRrp] = useState('');
  const [newVarStock, setNewVarStock] = useState('12');

  // Promo / Membership Bundle editor
  const [editingBundle, setEditingBundle] = useState<SalonService | null>(null);
  const [bundlePickServiceId, setBundlePickServiceId] = useState('');
  const [bundleCustomServiceName, setBundleCustomServiceName] = useState('');
  const [bundleServiceQty, setBundleServiceQty] = useState('12');
  const [bundleServiceUnlimited, setBundleServiceUnlimited] = useState(false);
  const [bundleServicePrice, setBundleServicePrice] = useState('');
  const [bundlePickProductId, setBundlePickProductId] = useState('');
  const [bundleCustomProductName, setBundleCustomProductName] = useState('');
  const [bundleProductVariant, setBundleProductVariant] = useState('');
  const [bundleProductQty, setBundleProductQty] = useState('1');
  const [bundleProductPrice, setBundleProductPrice] = useState('');

  // CSV Import state
  const [csvText, setCsvText] = useState('');
  const [upsertBySku, setUpsertBySku] = useState(true);
  const [importSummary, setImportSummary] = useState<string | null>(null);

  const activeItems = useMemo(
    () => data.services.filter((s) => !s.archived),
    [data.services]
  );

  const catalogProducts = useMemo(
    () => activeItems.filter((s) => isProductItem(s)),
    [activeItems]
  );

  const promoBundles = useMemo(
    () => activeItems.filter((s) => isPromoBundleItem(s)),
    [activeItems]
  );

  const selectableServices = useMemo(
    () => activeItems.filter((s) => !isProductItem(s) && !isPromoBundleItem(s)),
    [activeItems]
  );

  const brands = useMemo(
    () =>
      Array.from(
        new Set(catalogProducts.map((p) => p.brand).filter((b): b is string => Boolean(b)))
      ).sort(),
    [catalogProducts]
  );

  const categories = useMemo(
    () =>
      Array.from(
        new Set(
          [...catalogProducts, ...promoBundles]
            .map((p) => p.category)
            .filter((c): c is string => Boolean(c))
        )
      ).sort(),
    [catalogProducts, promoBundles]
  );

  const combinedRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeItems
      .filter((s) => isProductItem(s) || isPromoBundleItem(s))
      .filter((s) => {
        if (typeFilter === 'product' && !isProductItem(s)) return false;
        if (typeFilter === 'promo' && !isPromoBundleItem(s)) return false;
        if (brandFilter !== 'all' && (s.brand ?? '') !== brandFilter) return false;
        if (categoryFilter !== 'all' && (s.category ?? '') !== categoryFilter) return false;
        if (stockFilter !== 'all' && isProductItem(s)) {
          const status = s.stockStatus ?? ((s.productStock ?? 0) <= 0 ? 'out_of_stock' : 'in_stock');
          if (status !== stockFilter) return false;
        }
        if (q) {
          const hay = [s.name, s.sku, s.brand, s.brandLine, s.category, s.subcategory, s.productVariants]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
  }, [activeItems, search, brandFilter, categoryFilter, typeFilter, stockFilter]);

  const lowStockCount = useMemo(
    () =>
      catalogProducts.reduce((acc, p) => {
        if (p.variantRows?.length) {
          return acc + p.variantRows.filter((v) => v.stockCount <= 5).length;
        }
        return acc + ((p.productStock ?? 0) <= 5 ? 1 : 0);
      }, 0),
    [catalogProducts]
  );

  const parsedCsv = useMemo(
    () => (csvText.trim() ? parseProductCsv(csvText) : null),
    [csvText]
  );

  const starterPresets = useMemo(
    () => createStarterPromoBundlePresets(country, activeItems),
    [country, activeItems]
  );

  const toggleItemActive = (item: SalonService) => {
    const nextActive = !(item.isActive !== false && !item.isDraft);
    onUpdateData((prev) => ({
      ...prev,
      services: prev.services.map((x) =>
        x.id === item.id ? { ...x, isActive: nextActive, isDraft: !nextActive } : x
      ),
    }));
    onNotify(`${item.name} marked ${nextActive ? 'active' : 'draft'}.`);
  };

  const adjustVariantStock = (productId: string, variantId: string, delta: number) => {
    onUpdateData((prev) => ({
      ...prev,
      services: prev.services.map((p) => {
        if (p.id !== productId) return p;
        const rows = (p.variantRows ?? []).map((v) => {
          if (v.id !== variantId) return v;
          const nextCount = Math.max(0, (v.stockCount || 0) + delta);
          const nextStatus: ProductStockStatus =
            nextCount <= 0 ? 'out_of_stock' : nextCount <= 5 ? 'low_stock' : 'in_stock';
          return { ...v, stockCount: nextCount, stockStatus: nextStatus };
        });
        const totalStock = rows.reduce((s, v) => s + v.stockCount, 0);
        return {
          ...p,
          variantRows: rows,
          productStock: totalStock,
          stockStatus:
            totalStock <= 0 ? 'out_of_stock' : totalStock <= 5 ? 'low_stock' : 'in_stock',
        };
      }),
    }));
  };

  const adjustProductStock = (productId: string, delta: number) => {
    onUpdateData((prev) => ({
      ...prev,
      services: prev.services.map((p) => {
        if (p.id !== productId) return p;
        const nextCount = Math.max(0, (p.productStock ?? 0) + delta);
        const nextStatus: ProductStockStatus =
          nextCount <= 0 ? 'out_of_stock' : nextCount <= 5 ? 'low_stock' : 'in_stock';
        return { ...p, productStock: nextCount, stockStatus: nextStatus };
      }),
    }));
  };

  const handleAddVariant = (productId: string) => {
    const size = newVarSize.trim();
    if (!size) {
      onNotify('Enter a size or pack label (e.g. 500ml, 1Ltr, 20L).');
      return;
    }
    const qtyPerCase = Number(newVarQtyCase) || undefined;
    const pricePerCase = Number(newVarCasePrice) || undefined;
    const ws =
      Number(newVarWs) ||
      (pricePerCase && qtyPerCase ? Number((pricePerCase / qtyPerCase).toFixed(2)) : undefined);
    const row: ProductVariantRow = {
      id: uid('var'),
      size,
      skuSuffix: size.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 8),
      qtyPerCase,
      pricePerCase,
      wholesaleUnitPrice: ws,
      resellerPrice: Number(newVarReseller) || undefined,
      partnerPrice: Number(newVarPartner) || undefined,
      retailRrp: Number(newVarRrp) || ws || undefined,
      stockCount: Math.max(0, Math.floor(Number(newVarStock) || 0)),
      stockStatus: Math.max(0, Math.floor(Number(newVarStock) || 0)) <= 5 ? 'low_stock' : 'in_stock',
      isActive: true,
    };

    onUpdateData((prev) => ({
      ...prev,
      services: prev.services.map((p) => {
        if (p.id !== productId) return p;
        const nextRows = [...(p.variantRows ?? []), row];
        return {
          ...p,
          variantRows: nextRows,
          productStock: nextRows.reduce((s, r) => s + r.stockCount, 0),
          productVariants: nextRows.map((r) => r.size).join(', '),
        };
      }),
    }));

    setAddingVariantForId(null);
    setNewVarSize('');
    setNewVarCasePrice('');
    setNewVarWs('');
    setNewVarReseller('');
    setNewVarPartner('');
    setNewVarRrp('');
    onNotify(`Added "${size}" variant.`);
  };

  const handleSaveBundle = () => {
    if (!editingBundle || !editingBundle.name.trim()) {
      onNotify('Enter a name for this promotion package.');
      return;
    }
    const cfg = editingBundle.bundleConfig!;
    const compareAt = computeBundleCompareValue(cfg, activeItems);
    const finalBundle: SalonService = {
      ...editingBundle,
      name: editingBundle.name.trim(),
      sku: (editingBundle.sku || `PROMO-${editingBundle.id.slice(-5)}`).toUpperCase(),
      membershipDurationMonths: Math.max(1, cfg.validityMonths || 12),
      packageExpiryDays: Math.max(1, cfg.validityMonths || 12) * 30,
      commissionType: cfg.commissionRule?.enabled ? cfg.commissionRule.sellerType : 'percentage',
      commissionValue: cfg.commissionRule?.enabled ? cfg.commissionRule.sellerValue : 0,
      packageBillingCycle:
        cfg.billingFrequency === 'monthly'
          ? 'monthly'
          : cfg.billingFrequency === 'annual'
            ? 'annual'
            : 'once',
      bundleConfig: {
        ...cfg,
        isPromoBundle: true,
        compareAtValue: compareAt > 0 ? compareAt : cfg.compareAtValue,
      },
    };

    onUpdateData((prev) => {
      const exists = prev.services.some((x) => x.id === finalBundle.id);
      return {
        ...prev,
        services: exists
          ? prev.services.map((x) => (x.id === finalBundle.id ? finalBundle : x))
          : [finalBundle, ...prev.services],
      };
    });
    setEditingBundle(null);
    onNotify(`Saved package "${finalBundle.name}".`);
  };

  const addServiceToBundle = () => {
    if (!editingBundle?.bundleConfig) return;
    const picked = selectableServices.find((s) => s.id === bundlePickServiceId);
    const name = (bundleCustomServiceName.trim() || picked?.name || '').trim();
    if (!name) {
      onNotify('Choose an existing service or type a service name.');
      return;
    }
    const unitPrice =
      bundleServicePrice.trim() !== ''
        ? Math.max(0, Number(bundleServicePrice) || 0)
        : picked?.price ?? 0;
    const item: PromoBundleServiceItem = {
      id: uid('bsvc'),
      serviceId: picked?.id,
      name,
      quantity: Math.max(1, Math.floor(Number(bundleServiceQty) || 1)),
      unlimited: bundleServiceUnlimited,
      unitPriceSnapshot: unitPrice,
    };
    setEditingBundle({
      ...editingBundle,
      bundleConfig: {
        ...editingBundle.bundleConfig,
        includedServices: [...editingBundle.bundleConfig.includedServices, item],
      },
    });
    setBundlePickServiceId('');
    setBundleCustomServiceName('');
    setBundleServicePrice('');
    setBundleServiceUnlimited(false);
  };

  const addProductToBundle = () => {
    if (!editingBundle?.bundleConfig) return;
    const picked = catalogProducts.find((p) => p.id === bundlePickProductId);
    const name = (bundleCustomProductName.trim() || picked?.name || '').trim();
    if (!name) {
      onNotify('Choose an existing product or type a product name.');
      return;
    }
    const unitPrice =
      bundleProductPrice.trim() !== ''
        ? Math.max(0, Number(bundleProductPrice) || 0)
        : picked?.retailRrp ?? picked?.price ?? 0;
    const item: PromoBundleProductItem = {
      id: uid('bprd'),
      productId: picked?.id,
      sku: picked?.sku,
      variantLabel: bundleProductVariant.trim() || picked?.productUnit || undefined,
      name,
      quantity: Math.max(1, Math.floor(Number(bundleProductQty) || 1)),
      unitPriceSnapshot: unitPrice,
    };
    setEditingBundle({
      ...editingBundle,
      bundleConfig: {
        ...editingBundle.bundleConfig,
        includedProducts: [...editingBundle.bundleConfig.includedProducts, item],
      },
    });
    setBundlePickProductId('');
    setBundleCustomProductName('');
    setBundleProductVariant('');
    setBundleProductQty('1');
    setBundleProductPrice('');
  };

  const handleImportProducts = () => {
    if (!parsedCsv || parsedCsv.items.length === 0) return;
    let added = 0;
    let updated = 0;

    onUpdateData((prev) => {
      const next = [...prev.services];
      for (const incoming of parsedCsv.items) {
        const skuKey = incoming.sku?.toUpperCase();
        const idx =
          upsertBySku && skuKey
            ? next.findIndex((x) => !x.archived && x.sku?.toUpperCase() === skuKey)
            : -1;
        if (idx >= 0) {
          next[idx] = {
            ...next[idx],
            ...incoming,
            id: next[idx].id,
            bundleConfig: next[idx].bundleConfig,
          };
          updated++;
        } else {
          next.unshift(incoming);
          added++;
        }
      }
      return { ...prev, services: next };
    });

    const msg = `Imported ${added} new product${added === 1 ? '' : 's'}${updated > 0 ? ` and updated ${updated} existing SKU${updated === 1 ? '' : 's'}` : ''} from ${parsedCsv.rawRowCount} CSV rows.`;
    setImportSummary(msg);
    onNotify(msg);
  };

  const handleUploadCsv = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setCsvText(String(reader.result ?? ''));
      setImportSummary(null);
    };
    reader.readAsText(file);
  };

  const handleExportCatalog = () => {
    const csv = buildOmniGrowProductCsv(data.services);
    downloadTextFile(`${data.settings.slug}-products-catalog.csv`, csv);
    onNotify('Downloaded OmniGrow product catalog CSV.');
  };

  const handleExportWooSkus = () => {
    const csv = buildWooSystemSkuCsv(toWooSyncItems(data.services));
    downloadTextFile(`${data.settings.slug}-woocommerce-products.csv`, csv);
    onNotify('Downloaded WooCommerce product CSV with webhook routes.');
  };

  const subTabs: Array<{ id: ProductsCatalogSubTab; label: string; badge?: number }> = [
    { id: 'catalog', label: 'Catalog & Tiers', badge: catalogProducts.length },
    { id: 'variants', label: 'Variants & Stock', badge: lowStockCount > 0 ? lowStockCount : undefined },
    { id: 'promos', label: 'Promo Packages', badge: promoBundles.length },
    { id: 'import_woo', label: 'CSV & Woo Export' },
  ];

  const editingCompareValue =
    editingBundle?.bundleConfig
      ? computeBundleCompareValue(editingBundle.bundleConfig, activeItems)
      : 0;
  const editingSavings =
    editingBundle && editingCompareValue > editingBundle.price
      ? editingCompareValue - editingBundle.price
      : 0;
  const editingSavingsPct =
    editingCompareValue > 0 && editingSavings > 0
      ? Math.round((editingSavings / editingCompareValue) * 100)
      : 0;
  const editingSellerComm =
    editingBundle?.bundleConfig?.commissionRule?.enabled
      ? computeCommissionEstimate(
          editingBundle.price,
          editingBundle.bundleConfig.commissionRule.sellerType,
          editingBundle.bundleConfig.commissionRule.sellerValue
        )
      : 0;

  return (
    <div className="space-y-4">
      {/* Sub-navigation bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E7EC] pb-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {subTabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`h-8 px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                subTab === t.id
                  ? 'bg-[#0F5C4D] text-white'
                  : 'bg-[#F2F4F7] text-[#334155] hover:bg-[#E4E7EC]'
              }`}
            >
              <span>{t.label}</span>
              {t.badge !== undefined && (
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono tabular-nums ${
                    subTab === t.id
                      ? 'bg-white/20 text-white'
                      : t.id === 'variants'
                        ? 'bg-[#FEF3C7] text-[#92400E]'
                        : 'bg-white text-[#475569]'
                  }`}
                >
                  {t.badge}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              window.location.hash = `#/shop/${encodeURIComponent(data.settings.slug)}`;
            }}
            className="h-8 px-3 rounded-lg border border-[#D0D5DD] bg-white hover:border-[#0F172A] text-[#0F172A] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            Open shop &amp; cart
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab('promos');
              setEditingBundle(buildEmptyBundle(country));
            }}
            className="h-8 px-3 rounded-lg border border-[#0F5C4D] bg-[#EAF3F1] text-[#0F5C4D] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[#DCECE8]"
          >
            <Gift className="w-3.5 h-3.5" />
            New promo package
          </button>
          <button
            type="button"
            onClick={onCreateProduct}
            className="h-8 px-3 rounded-lg bg-[#0F5C4D] hover:bg-[#0B4A3E] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add product
          </button>
        </div>
      </div>

      {/* TAB 1: CATALOG & MULTI-TIER PRICING */}
      {subTab === 'catalog' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <div className="relative lg:col-span-2">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search SKU, product, brand or size..."
                className="w-full h-9 pl-8 pr-3 rounded-lg border border-[#D0D5DD] bg-white text-xs text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]/20"
              />
            </div>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'all' | 'product' | 'promo')}
              className={INPUT_CLS}
            >
              <option value="all">All types</option>
              <option value="product">Products only</option>
              <option value="promo">Promo packages only</option>
            </select>
            <select
              value={brandFilter}
              onChange={(e) => setBrandFilter(e.target.value)}
              className={INPUT_CLS}
            >
              <option value="all">All brands</option>
              {brands.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
            <select
              value={stockFilter}
              onChange={(e) => setStockFilter(e.target.value as 'all' | ProductStockStatus)}
              className={INPUT_CLS}
            >
              <option value="all">Any stock status</option>
              {(Object.keys(STOCK_STATUS_LABELS) as ProductStockStatus[]).map((st) => (
                <option key={st} value={st}>
                  {STOCK_STATUS_LABELS[st]}
                </option>
              ))}
            </select>
          </div>

          {categories.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCategoryFilter('all')}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium cursor-pointer ${
                  categoryFilter === 'all'
                    ? 'bg-[#0F172A] text-white'
                    : 'bg-[#F2F4F7] text-[#475569] hover:bg-[#E4E7EC]'
                }`}
              >
                All categories
              </button>
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-medium cursor-pointer ${
                    categoryFilter === cat
                      ? 'bg-[#0F172A] text-white'
                      : 'bg-[#F2F4F7] text-[#475569] hover:bg-[#E4E7EC]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}

          {combinedRows.length === 0 ? (
            <div className="py-12 border border-dashed border-[#D0D5DD] rounded-xl text-center space-y-2 bg-[#F7F8FA]">
              <Package className="w-7 h-7 text-[#94A3B8] mx-auto" />
              <p className="text-sm font-semibold text-[#0F172A]">No products or promo packages yet</p>
              <p className="text-xs text-[#64748B] max-w-md mx-auto">
                Add a retail product manually, import a trade catalog CSV (Beula Gold / Beauty &amp; Wellness format), or build a 12-month product + service promo package.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSubTab('import_woo')}
                  className="h-8 px-3 rounded-lg border border-[#D0D5DD] bg-white text-xs font-medium text-[#0F172A] cursor-pointer"
                >
                  Import CSV
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSubTab('promos');
                    const preset = starterPresets[0];
                    if (preset) setEditingBundle(preset.build());
                  }}
                  className="h-8 px-3 rounded-lg bg-[#0F5C4D] text-white text-xs font-semibold cursor-pointer"
                >
                  Create 12-month promo
                </button>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto border border-[#E4E7EC] rounded-xl bg-white">
              <table className="w-full text-xs border-collapse min-w-[820px]">
                <thead>
                  <tr className="bg-[#F7F8FA] border-b border-[#E4E7EC] text-left text-[11px] font-semibold text-[#64748B]">
                    <th className="py-2.5 px-3">Item / SKU / Brand</th>
                    <th className="py-2.5 px-2.5">Packs / Included</th>
                    <th className="py-2.5 px-2.5 text-right">Case</th>
                    <th className="py-2.5 px-2.5 text-right">W/S</th>
                    <th className="py-2.5 px-2.5 text-right">Reseller</th>
                    <th className="py-2.5 px-2.5 text-right">Partner</th>
                    <th className="py-2.5 px-2.5 text-right">Retail / RRP</th>
                    <th className="py-2.5 px-2.5 text-right">Comm.</th>
                    <th className="py-2.5 px-2.5">Status</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E7EC]">
                  {combinedRows.map((item) => {
                    const isPromo = isPromoBundleItem(item);
                    const isLive = item.isActive !== false && !item.isDraft;
                    const commAmt = computeCommissionEstimate(
                      item.retailRrp ?? item.price,
                      item.commissionType,
                      item.commissionValue
                    );
                    const variantCount = item.variantRows?.length ?? 0;
                    return (
                      <tr key={item.id} className="hover:bg-[#F7F8FA]/60">
                        <td className="py-2.5 px-3 max-w-[240px]">
                          <div className="flex items-start gap-2">
                            {isPromo ? (
                              <Gift className="w-4 h-4 text-[#0F5C4D] shrink-0 mt-0.5" />
                            ) : (
                              <Package className="w-4 h-4 text-[#64748B] shrink-0 mt-0.5" />
                            )}
                            <div className="min-w-0">
                              <p className="font-semibold text-[#0F172A] truncate">{item.name}</p>
                              <p className="text-[11px] text-[#64748B] font-mono truncate">
                                {item.sku || 'NO-SKU'}
                                {item.brand ? ` · ${item.brand}` : ''}
                                {item.category ? ` · ${item.category}` : ''}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-2.5 text-[11px] text-[#475569]">
                          {isPromo && item.bundleConfig ? (
                            <span>
                              {item.bundleConfig.includedServices.length} svc ·{' '}
                              {item.bundleConfig.includedProducts.length} prod ·{' '}
                              {item.bundleConfig.validityMonths}m
                            </span>
                          ) : variantCount > 0 ? (
                            <span>
                              {variantCount} size{variantCount === 1 ? '' : 's'} ({item.productStock ?? 0} in stock)
                            </span>
                          ) : (
                            <span>
                              {item.productUnit || 'unit'} ({item.productStock ?? 0} in stock)
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-[#475569]">
                          {item.pricePerCase ? formatMoney(item.pricePerCase, currency) : '—'}
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-[#475569]">
                          {item.wholesaleUnitPrice ? formatMoney(item.wholesaleUnitPrice, currency) : '—'}
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-[#475569]">
                          {item.resellerPrice ? formatMoney(item.resellerPrice, currency) : '—'}
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-[#475569]">
                          {item.partnerPrice ? formatMoney(item.partnerPrice, currency) : '—'}
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-mono tabular-nums font-semibold text-[#0F172A]">
                          {formatMoney(item.retailRrp ?? item.price, currency)}
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-[#0F5C4D]">
                          {item.commissionValue
                            ? item.commissionType === 'fixed'
                              ? formatMoney(item.commissionValue, currency)
                              : `${item.commissionValue}%`
                            : '—'}
                          {commAmt > 0 && item.commissionType !== 'fixed' && (
                            <span className="block text-[10px] text-[#64748B]">
                              {formatMoney(commAmt, currency)}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-2.5">
                          <button
                            type="button"
                            onClick={() => toggleItemActive(item)}
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold cursor-pointer ${
                              isLive
                                ? 'bg-[#EAF3F1] text-[#0F5C4D]'
                                : 'bg-[#FEF3C7] text-[#92400E]'
                            }`}
                          >
                            {isLive ? 'Active' : 'Draft'}
                          </button>
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                if (isPromo) {
                                  setSubTab('promos');
                                  setEditingBundle(JSON.parse(JSON.stringify(item)));
                                } else {
                                  onEditItem(item);
                                }
                              }}
                              title="Edit"
                              className="p-1.5 text-[#475569] hover:text-[#0F5C4D] cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDuplicateItem(item)}
                              title="Duplicate"
                              className="p-1.5 text-[#475569] hover:text-[#0F5C4D] cursor-pointer"
                            >
                              <Archive className="w-3.5 h-3.5 hidden" />
                              <span className="text-[10px] font-semibold">Copy</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRemoveId(confirmRemoveId === item.id ? null : item.id)}
                              title="Remove"
                              className="p-1.5 text-[#64748B] hover:text-[#B91C1C] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          {confirmRemoveId === item.id && (
                            <div className="mt-1 flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  onUpdateData((prev) => ({
                                    ...prev,
                                    services: prev.services.filter((x) => x.id !== item.id),
                                  }));
                                  setConfirmRemoveId(null);
                                  onNotify(`Deleted "${item.name}".`);
                                }}
                                className="px-2 py-0.5 rounded bg-[#B91C1C] text-white text-[10px] font-semibold cursor-pointer"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmRemoveId(null)}
                                className="px-2 py-0.5 rounded border border-[#D0D5DD] text-[10px] cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: VARIANTS & STOCK MATRIX */}
      {subTab === 'variants' && (
        <div className="space-y-4">
          {catalogProducts.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#64748B] border border-dashed border-[#D0D5DD] rounded-xl">
              Add or import products first to manage sizes, pack quantities, and stock counts.
            </div>
          ) : (
            catalogProducts.map((prod) => {
              const rows = prod.variantRows ?? [];
              return (
                <div key={prod.id} className="border border-[#E4E7EC] rounded-xl bg-white overflow-hidden">
                  <div className="px-4 py-3 bg-[#F7F8FA] border-b border-[#E4E7EC] flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-[#0F172A]">
                        {prod.name}{' '}
                        {prod.sku && (
                          <span className="font-mono text-xs font-normal text-[#64748B]">
                            ({prod.sku})
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-[#64748B]">
                        {prod.brand ? `${prod.brand} · ` : ''}
                        {prod.category || 'Product'} · Total stock:{' '}
                        <strong className="font-mono text-[#0F172A]">{prod.productStock ?? 0}</strong>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setAddingVariantForId(addingVariantForId === prod.id ? null : prod.id)
                      }
                      className="h-7 px-2.5 rounded-lg border border-[#0F5C4D] bg-white text-[#0F5C4D] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      Add size / pack
                    </button>
                  </div>

                  {rows.length > 0 ? (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs border-collapse min-w-[680px]">
                        <thead>
                          <tr className="border-b border-[#E4E7EC] text-left text-[11px] text-[#64748B]">
                            <th className="py-2 px-4">Size / Pack</th>
                            <th className="py-2 px-2.5 text-right">Qty/Case</th>
                            <th className="py-2 px-2.5 text-right">Case</th>
                            <th className="py-2 px-2.5 text-right">W/S</th>
                            <th className="py-2 px-2.5 text-right">Reseller</th>
                            <th className="py-2 px-2.5 text-right">Partner</th>
                            <th className="py-2 px-2.5 text-right">RRP</th>
                            <th className="py-2 px-3 text-center">Stock</th>
                            <th className="py-2 px-3">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E4E7EC]">
                          {rows.map((v) => (
                            <tr key={v.id}>
                              <td className="py-2 px-4 font-medium text-[#0F172A]">
                                {v.size}
                                {v.variantLabel ? (
                                  <span className="text-[#64748B] font-normal"> · {v.variantLabel}</span>
                                ) : null}
                              </td>
                              <td className="py-2 px-2.5 text-right font-mono tabular-nums">
                                {v.qtyPerCase ?? '—'}
                              </td>
                              <td className="py-2 px-2.5 text-right font-mono tabular-nums">
                                {v.pricePerCase ? formatMoney(v.pricePerCase, currency) : '—'}
                              </td>
                              <td className="py-2 px-2.5 text-right font-mono tabular-nums">
                                {v.wholesaleUnitPrice ? formatMoney(v.wholesaleUnitPrice, currency) : '—'}
                              </td>
                              <td className="py-2 px-2.5 text-right font-mono tabular-nums">
                                {v.resellerPrice ? formatMoney(v.resellerPrice, currency) : '—'}
                              </td>
                              <td className="py-2 px-2.5 text-right font-mono tabular-nums">
                                {v.partnerPrice ? formatMoney(v.partnerPrice, currency) : '—'}
                              </td>
                              <td className="py-2 px-2.5 text-right font-mono tabular-nums font-semibold">
                                {v.retailRrp ? formatMoney(v.retailRrp, currency) : '—'}
                              </td>
                              <td className="py-2 px-3">
                                <div className="flex items-center justify-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => adjustVariantStock(prod.id, v.id, -1)}
                                    className="w-6 h-6 rounded border border-[#D0D5DD] hover:bg-[#F2F4F7] inline-flex items-center justify-center cursor-pointer"
                                  >
                                    <Minus className="w-3 h-3" />
                                  </button>
                                  <span className="w-8 text-center font-mono tabular-nums font-semibold">
                                    {v.stockCount}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => adjustVariantStock(prod.id, v.id, 1)}
                                    className="w-6 h-6 rounded border border-[#D0D5DD] hover:bg-[#F2F4F7] inline-flex items-center justify-center cursor-pointer"
                                  >
                                    <Plus className="w-3 h-3" />
                                  </button>
                                </div>
                              </td>
                              <td className="py-2 px-3">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                    v.stockCount <= 0
                                      ? 'bg-[#FEE2E2] text-[#991B1B]'
                                      : v.stockCount <= 5
                                        ? 'bg-[#FEF3C7] text-[#92400E]'
                                        : 'bg-[#EAF3F1] text-[#0F5C4D]'
                                  }`}
                                >
                                  {STOCK_STATUS_LABELS[v.stockStatus ?? (v.stockCount <= 0 ? 'out_of_stock' : v.stockCount <= 5 ? 'low_stock' : 'in_stock')]}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <span className="text-[#64748B]">
                        Single pack ({prod.productUnit || 'unit'}). Add pack sizes above to track 250ml / 500ml / 1L / 5L / 20L separately.
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => adjustProductStock(prod.id, -1)}
                          className="w-7 h-7 rounded border border-[#D0D5DD] hover:bg-[#F2F4F7] inline-flex items-center justify-center cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="w-10 text-center font-mono tabular-nums font-semibold text-[#0F172A]">
                          {prod.productStock ?? 0}
                        </span>
                        <button
                          type="button"
                          onClick={() => adjustProductStock(prod.id, 1)}
                          className="w-7 h-7 rounded border border-[#D0D5DD] hover:bg-[#F2F4F7] inline-flex items-center justify-center cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  )}

                  {addingVariantForId === prod.id && (
                    <div className="px-4 py-3 border-t border-[#E4E7EC] bg-[#F7F8FA] space-y-2.5">
                      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
                        <input placeholder="Size (500ml)" value={newVarSize} onChange={(e) => setNewVarSize(e.target.value)} className={INPUT_CLS} />
                        <input type="number" placeholder="Qty/Case" value={newVarQtyCase} onChange={(e) => setNewVarQtyCase(e.target.value)} className={INPUT_CLS} />
                        <input type="number" placeholder={`Case (${currencyPrefix})`} value={newVarCasePrice} onChange={(e) => setNewVarCasePrice(e.target.value)} className={INPUT_CLS} />
                        <input type="number" placeholder="W/S Unit" value={newVarWs} onChange={(e) => setNewVarWs(e.target.value)} className={INPUT_CLS} />
                        <input type="number" placeholder="Reseller" value={newVarReseller} onChange={(e) => setNewVarReseller(e.target.value)} className={INPUT_CLS} />
                        <input type="number" placeholder="Partner" value={newVarPartner} onChange={(e) => setNewVarPartner(e.target.value)} className={INPUT_CLS} />
                        <input type="number" placeholder="RRP" value={newVarRrp} onChange={(e) => setNewVarRrp(e.target.value)} className={INPUT_CLS} />
                        <input type="number" placeholder="Stock" value={newVarStock} onChange={(e) => setNewVarStock(e.target.value)} className={INPUT_CLS} />
                      </div>
                      <div className="flex items-center justify-end gap-2">
                        <button type="button" onClick={() => setAddingVariantForId(null)} className="h-8 px-3 rounded-lg border border-[#D0D5DD] bg-white text-xs cursor-pointer">
                          Cancel
                        </button>
                        <button type="button" onClick={() => handleAddVariant(prod.id)} className="h-8 px-3 rounded-lg bg-[#0F5C4D] text-white text-xs font-semibold cursor-pointer">
                          Save variant
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 3: PROMOTION & MEMBERSHIP PACKAGES (PRODUCT + SERVICE + COMMISSIONS) */}
      {subTab === 'promos' && (
        <div className="space-y-5">
          {/* Starter presets */}
          {!editingBundle && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {starterPresets.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setEditingBundle(preset.build())}
                  className="text-left p-4 rounded-xl border border-[#E4E7EC] hover:border-[#0F5C4D] bg-[#F7F8FA] hover:bg-[#EAF3F1]/60 transition-colors cursor-pointer space-y-1"
                >
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#0F5C4D]">
                    <Sparkles className="w-3.5 h-3.5" />
                    Quick template
                  </div>
                  <p className="text-sm font-semibold text-[#0F172A]">{preset.label}</p>
                  <p className="text-[11px] text-[#64748B]">{preset.subtitle}</p>
                </button>
              ))}
              <button
                type="button"
                onClick={() => setEditingBundle(buildEmptyBundle(country))}
                className="text-left p-4 rounded-xl border border-dashed border-[#0F5C4D]/50 hover:border-[#0F5C4D] bg-white transition-colors cursor-pointer space-y-1"
              >
                <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#0F5C4D]">
                  <Plus className="w-3.5 h-3.5" />
                  Blank package
                </div>
                <p className="text-sm font-semibold text-[#0F172A]">Build custom promo bundle</p>
                <p className="text-[11px] text-[#64748B]">
                  Combine services, products, membership term &amp; sales commission.
                </p>
              </button>
            </div>
          )}

          {/* Bundle editor */}
          {editingBundle && editingBundle.bundleConfig && (
            <div className="border border-[#0F5C4D]/30 rounded-xl bg-white p-5 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E4E7EC] pb-3">
                <div>
                  <h3 className="text-base font-semibold text-[#0F172A]">
                    Promotion / Membership Package Builder
                  </h3>
                  <p className="text-xs text-[#64748B]">
                    Bundle services + retail products + membership duration + sales commission rules.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingBundle(null)}
                  className="p-1.5 rounded-lg hover:bg-[#F2F4F7] text-[#64748B] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Basics */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="lg:col-span-2">
                  <label className={LABEL_CLS}>Package name *</label>
                  <input
                    value={editingBundle.name}
                    onChange={(e) => setEditingBundle({ ...editingBundle, name: e.target.value })}
                    placeholder="e.g. 12-Month Haircut + Hair Shaving Membership"
                    className={INPUT_CLS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLS}>Promo SKU</label>
                  <input
                    value={editingBundle.sku ?? ''}
                    onChange={(e) =>
                      setEditingBundle({ ...editingBundle, sku: e.target.value.toUpperCase() })
                    }
                    placeholder="PROMO-GROOM-12M"
                    className={`${INPUT_CLS} font-mono`}
                  />
                </div>
                <div>
                  <label className={LABEL_CLS}>Promo badge</label>
                  <input
                    value={editingBundle.bundleConfig.promoBadge ?? ''}
                    onChange={(e) =>
                      setEditingBundle({
                        ...editingBundle,
                        bundleConfig: { ...editingBundle.bundleConfig!, promoBadge: e.target.value },
                      })
                    }
                    placeholder="12-Month Member Deal"
                    className={INPUT_CLS}
                  />
                </div>

                <div>
                  <label className={LABEL_CLS}>Bundle price ({currencyPrefix})</label>
                  <input
                    type="number"
                    min={0}
                    value={editingBundle.price}
                    onChange={(e) =>
                      setEditingBundle({ ...editingBundle, price: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className={`${INPUT_CLS} font-mono tabular-nums`}
                  />
                </div>
                <div>
                  <label className={LABEL_CLS}>Validity (months)</label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={editingBundle.bundleConfig.validityMonths}
                    onChange={(e) =>
                      setEditingBundle({
                        ...editingBundle,
                        bundleConfig: {
                          ...editingBundle.bundleConfig!,
                          validityMonths: Math.max(1, Math.floor(Number(e.target.value) || 12)),
                        },
                      })
                    }
                    className={`${INPUT_CLS} font-mono tabular-nums`}
                  />
                </div>
                <div>
                  <label className={LABEL_CLS}>Billing cycle</label>
                  <select
                    value={editingBundle.bundleConfig.billingFrequency ?? 'annual'}
                    onChange={(e) =>
                      setEditingBundle({
                        ...editingBundle,
                        bundleConfig: {
                          ...editingBundle.bundleConfig!,
                          billingFrequency: e.target.value as 'one_time' | 'monthly' | 'annual',
                        },
                      })
                    }
                    className={INPUT_CLS}
                  >
                    <option value="one_time">One-time payment</option>
                    <option value="monthly">Monthly recurring</option>
                    <option value="annual">Annual membership</option>
                  </select>
                </div>
                <div>
                  <label className={LABEL_CLS}>Promo ends (optional)</label>
                  <input
                    type="date"
                    value={editingBundle.bundleConfig.promoEndsAt ?? ''}
                    onChange={(e) =>
                      setEditingBundle({
                        ...editingBundle,
                        bundleConfig: {
                          ...editingBundle.bundleConfig!,
                          promoEndsAt: e.target.value || undefined,
                        },
                      })
                    }
                    className={INPUT_CLS}
                  />
                </div>

                <div className="lg:col-span-4">
                  <label className={LABEL_CLS}>Customer-facing description</label>
                  <input
                    value={editingBundle.description ?? ''}
                    onChange={(e) => setEditingBundle({ ...editingBundle, description: e.target.value })}
                    placeholder="Become a member and get 12 months of haircuts & hair shaving plus aftercare kit..."
                    className={INPUT_CLS}
                  />
                </div>
              </div>

              {/* Included Services & Products */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Services */}
                <div className="p-4 rounded-xl bg-[#F7F8FA] border border-[#E4E7EC] space-y-3">
                  <p className="text-xs font-semibold text-[#0F172A]">
                    Included services ({editingBundle.bundleConfig.includedServices.length})
                  </p>
                  <div className="space-y-2">
                    {editingBundle.bundleConfig.includedServices.map((s) => (
                      <div key={s.id} className="p-2.5 rounded-lg bg-white border border-[#E4E7EC] flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <p className="font-medium text-[#0F172A] truncate">{s.name}</p>
                          <p className="text-[11px] text-[#64748B]">
                            {s.unlimited ? 'Unlimited visits' : `${s.quantity} visit${s.quantity === 1 ? '' : 's'}`}
                            {s.unitPriceSnapshot ? ` · Value ${formatMoney(s.unitPriceSnapshot, currency)} each` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setEditingBundle({
                              ...editingBundle,
                              bundleConfig: {
                                ...editingBundle.bundleConfig!,
                                includedServices: editingBundle.bundleConfig!.includedServices.filter((x) => x.id !== s.id),
                              },
                            })
                          }
                          className="p-1 text-[#64748B] hover:text-[#B91C1C] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={bundlePickServiceId}
                      onChange={(e) => {
                        setBundlePickServiceId(e.target.value);
                        const match = selectableServices.find((x) => x.id === e.target.value);
                        if (match) setBundleServicePrice(String(match.price));
                      }}
                      className={INPUT_CLS}
                    >
                      <option value="">Pick saved service...</option>
                      {selectableServices.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({formatMoney(s.price, currency)})
                        </option>
                      ))}
                    </select>
                    <input
                      value={bundleCustomServiceName}
                      onChange={(e) => setBundleCustomServiceName(e.target.value)}
                      placeholder="Or custom (e.g. Hair Shaving)"
                      className={INPUT_CLS}
                    />
                    <input
                      type="number"
                      min={1}
                      disabled={bundleServiceUnlimited}
                      value={bundleServiceQty}
                      onChange={(e) => setBundleServiceQty(e.target.value)}
                      placeholder="Qty (e.g. 12)"
                      className={INPUT_CLS}
                    />
                    <input
                      type="number"
                      min={0}
                      value={bundleServicePrice}
                      onChange={(e) => setBundleServicePrice(e.target.value)}
                      placeholder={`Unit value (${currencyPrefix})`}
                      className={INPUT_CLS}
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-[#475569] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={bundleServiceUnlimited}
                        onChange={(e) => setBundleServiceUnlimited(e.target.checked)}
                        className="accent-[#0F5C4D]"
                      />
                      Unlimited during term
                    </label>
                    <button
                      type="button"
                      onClick={addServiceToBundle}
                      className="h-8 px-3 rounded-lg bg-[#0F5C4D] text-white text-[11px] font-semibold cursor-pointer"
                    >
                      + Add service
                    </button>
                  </div>
                </div>

                {/* Products */}
                <div className="p-4 rounded-xl bg-[#F7F8FA] border border-[#E4E7EC] space-y-3">
                  <p className="text-xs font-semibold text-[#0F172A]">
                    Included products ({editingBundle.bundleConfig.includedProducts.length})
                  </p>
                  <div className="space-y-2">
                    {editingBundle.bundleConfig.includedProducts.map((p) => (
                      <div key={p.id} className="p-2.5 rounded-lg bg-white border border-[#E4E7EC] flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <p className="font-medium text-[#0F172A] truncate">
                            {p.quantity}× {p.name}
                            {p.variantLabel ? ` (${p.variantLabel})` : ''}
                          </p>
                          <p className="text-[11px] text-[#64748B] font-mono">
                            {p.sku ? `${p.sku} · ` : ''}
                            {p.unitPriceSnapshot ? `RRP ${formatMoney(p.unitPriceSnapshot, currency)}` : 'Bonus item'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setEditingBundle({
                              ...editingBundle,
                              bundleConfig: {
                                ...editingBundle.bundleConfig!,
                                includedProducts: editingBundle.bundleConfig!.includedProducts.filter((x) => x.id !== p.id),
                              },
                            })
                          }
                          className="p-1 text-[#64748B] hover:text-[#B91C1C] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={bundlePickProductId}
                      onChange={(e) => {
                        setBundlePickProductId(e.target.value);
                        const match = catalogProducts.find((x) => x.id === e.target.value);
                        if (match) {
                          setBundleProductPrice(String(match.retailRrp ?? match.price));
                          setBundleProductVariant(match.productUnit ?? '');
                        }
                      }}
                      className={INPUT_CLS}
                    >
                      <option value="">Pick catalog product...</option>
                      {catalogProducts.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({formatMoney(p.retailRrp ?? p.price, currency)})
                        </option>
                      ))}
                    </select>
                    <input
                      value={bundleCustomProductName}
                      onChange={(e) => setBundleCustomProductName(e.target.value)}
                      placeholder="Or custom (e.g. Shaving Gel)"
                      className={INPUT_CLS}
                    />
                    <input
                      value={bundleProductVariant}
                      onChange={(e) => setBundleProductVariant(e.target.value)}
                      placeholder="Size / variant (250ml)"
                      className={INPUT_CLS}
                    />
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="number"
                        min={1}
                        value={bundleProductQty}
                        onChange={(e) => setBundleProductQty(e.target.value)}
                        placeholder="Qty"
                        className={INPUT_CLS}
                      />
                      <input
                        type="number"
                        min={0}
                        value={bundleProductPrice}
                        onChange={(e) => setBundleProductPrice(e.target.value)}
                        placeholder="RRP"
                        className={INPUT_CLS}
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={addProductToBundle}
                      className="h-8 px-3 rounded-lg bg-[#0F5C4D] text-white text-[11px] font-semibold cursor-pointer"
                    >
                      + Add product
                    </button>
                  </div>
                </div>
              </div>

              {/* Membership Perks + Sales Commissions */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-[#F7F8FA] border border-[#E4E7EC] space-y-3">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#0F172A] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(editingBundle.bundleConfig.membershipBenefit?.grantMembership)}
                      onChange={(e) =>
                        setEditingBundle({
                          ...editingBundle,
                          bundleConfig: {
                            ...editingBundle.bundleConfig!,
                            membershipBenefit: {
                              ...editingBundle.bundleConfig!.membershipBenefit,
                              grantMembership: e.target.checked,
                            },
                          },
                        })
                      }
                      className="accent-[#0F5C4D]"
                    />
                    Grant membership status on purchase
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="col-span-2">
                      <label className={LABEL_CLS}>Link to membership tier (optional)</label>
                      <select
                        value={editingBundle.bundleConfig.membershipBenefit?.membershipTierId ?? ''}
                        onChange={(e) => {
                          const tier = (data.membershipTiers ?? []).find((t) => t.id === e.target.value);
                          setEditingBundle({
                            ...editingBundle,
                            bundleConfig: {
                              ...editingBundle.bundleConfig!,
                              membershipBenefit: {
                                grantMembership: true,
                                ...editingBundle.bundleConfig!.membershipBenefit,
                                membershipTierId: tier?.id,
                                membershipTierName: tier?.name,
                              },
                            },
                          });
                        }}
                        className={INPUT_CLS}
                      >
                        <option value="">Standalone promo member</option>
                        {(data.membershipTiers ?? []).map((tier) => (
                          <option key={tier.id} value={tier.id}>
                            {tier.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={LABEL_CLS}>Member discount (%)</label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={editingBundle.bundleConfig.membershipBenefit?.memberDiscountPercent ?? 10}
                        onChange={(e) =>
                          setEditingBundle({
                            ...editingBundle,
                            bundleConfig: {
                              ...editingBundle.bundleConfig!,
                              membershipBenefit: {
                                grantMembership: Boolean(editingBundle.bundleConfig!.membershipBenefit?.grantMembership),
                                ...editingBundle.bundleConfig!.membershipBenefit,
                                memberDiscountPercent: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                              },
                            },
                          })
                        }
                        className={INPUT_CLS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLS}>Welcome points</label>
                      <input
                        type="number"
                        min={0}
                        value={editingBundle.bundleConfig.membershipBenefit?.welcomePoints ?? 0}
                        onChange={(e) =>
                          setEditingBundle({
                            ...editingBundle,
                            bundleConfig: {
                              ...editingBundle.bundleConfig!,
                              membershipBenefit: {
                                grantMembership: Boolean(editingBundle.bundleConfig!.membershipBenefit?.grantMembership),
                                ...editingBundle.bundleConfig!.membershipBenefit,
                                welcomePoints: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                              },
                            },
                          })
                        }
                        className={INPUT_CLS}
                      />
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-[#EAF3F1]/60 border border-[#0F5C4D]/25 space-y-3">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#0F172A] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(editingBundle.bundleConfig.commissionRule?.enabled)}
                      onChange={(e) =>
                        setEditingBundle({
                          ...editingBundle,
                          bundleConfig: {
                            ...editingBundle.bundleConfig!,
                            commissionRule: {
                              sellerType: 'percentage',
                              sellerValue: 10,
                              ...editingBundle.bundleConfig!.commissionRule,
                              enabled: e.target.checked,
                            },
                          },
                        })
                      }
                      className="accent-[#0F5C4D]"
                    />
                    Enable sales &amp; fulfillment commissions
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className={LABEL_CLS}>Seller type</label>
                      <select
                        value={editingBundle.bundleConfig.commissionRule?.sellerType ?? 'percentage'}
                        onChange={(e) =>
                          setEditingBundle({
                            ...editingBundle,
                            bundleConfig: {
                              ...editingBundle.bundleConfig!,
                              commissionRule: {
                                enabled: true,
                                sellerValue: 10,
                                ...editingBundle.bundleConfig!.commissionRule,
                                sellerType: e.target.value as ProductCommissionType,
                              },
                            },
                          })
                        }
                        className={INPUT_CLS}
                      >
                        <option value="percentage">% of sale</option>
                        <option value="fixed">Fixed ({currencyPrefix})</option>
                      </select>
                    </div>
                    <div>
                      <label className={LABEL_CLS}>Seller value</label>
                      <input
                        type="number"
                        min={0}
                        value={editingBundle.bundleConfig.commissionRule?.sellerValue ?? 0}
                        onChange={(e) =>
                          setEditingBundle({
                            ...editingBundle,
                            bundleConfig: {
                              ...editingBundle.bundleConfig!,
                              commissionRule: {
                                enabled: true,
                                sellerType: 'percentage',
                                ...editingBundle.bundleConfig!.commissionRule,
                                sellerValue: Math.max(0, Number(e.target.value) || 0),
                              },
                            },
                          })
                        }
                        className={`${INPUT_CLS} font-mono`}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLS}>Fulfillment %</label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={editingBundle.bundleConfig.commissionRule?.fulfillmentSplitPercent ?? 0}
                        onChange={(e) =>
                          setEditingBundle({
                            ...editingBundle,
                            bundleConfig: {
                              ...editingBundle.bundleConfig!,
                              commissionRule: {
                                enabled: true,
                                sellerType: 'percentage',
                                sellerValue: 10,
                                ...editingBundle.bundleConfig!.commissionRule,
                                fulfillmentSplitPercent: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                              },
                            },
                          })
                        }
                        className={`${INPUT_CLS} font-mono`}
                      />
                    </div>
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-[#334155] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(editingBundle.bundleConfig.commissionRule?.recurringRenewalCommission)}
                      onChange={(e) =>
                        setEditingBundle({
                          ...editingBundle,
                          bundleConfig: {
                            ...editingBundle.bundleConfig!,
                            commissionRule: {
                              enabled: true,
                              sellerType: 'percentage',
                              sellerValue: 10,
                              ...editingBundle.bundleConfig!.commissionRule,
                              recurringRenewalCommission: e.target.checked,
                            },
                          },
                        })
                      }
                      className="accent-[#0F5C4D]"
                    />
                    Also pay seller commission on membership renewals
                  </label>
                </div>
              </div>

              {/* Live savings + commission readout */}
              <div className="p-3.5 rounded-xl bg-[#0F172A] text-white flex flex-wrap items-center justify-between gap-4 text-xs">
                <div className="flex flex-wrap items-center gap-5">
                  <div>
                    <p className="text-[10px] text-white/60 uppercase">Standalone value</p>
                    <p className="font-mono font-semibold text-sm">{formatMoney(editingCompareValue, currency)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-white/60 uppercase">Member price</p>
                    <p className="font-mono font-semibold text-sm">{formatMoney(editingBundle.price, currency)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-white/60 uppercase">Customer saves</p>
                    <p className="font-mono font-semibold text-sm text-[#6EE7B7]">
                      {editingSavings > 0
                        ? `${formatMoney(editingSavings, currency)} (${editingSavingsPct}%)`
                        : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-white/60 uppercase">Seller comm. / sale</p>
                    <p className="font-mono font-semibold text-sm text-[#FCD34D]">
                      {formatMoney(editingSellerComm, currency)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingBundle(null)}
                    className="h-9 px-3.5 rounded-lg border border-white/25 text-white text-xs font-medium cursor-pointer hover:bg-white/10"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveBundle}
                    className="h-9 px-4 rounded-lg bg-[#10B981] hover:bg-[#059669] text-[#052E16] text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Save promo package
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Existing promo packages */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {promoBundles.map((pkg) => {
              const cfg = pkg.bundleConfig!;
              const compareVal = computeBundleCompareValue(cfg, activeItems);
              const saves = Math.max(0, compareVal - pkg.price);
              const commEst = cfg.commissionRule?.enabled
                ? computeCommissionEstimate(pkg.price, cfg.commissionRule.sellerType, cfg.commissionRule.sellerValue)
                : 0;
              return (
                <div key={pkg.id} className="border border-[#E4E7EC] rounded-xl bg-white p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-full bg-[#EAF3F1] text-[#0F5C4D] text-[10px] font-semibold">
                          {cfg.promoBadge || 'Promo Package'}
                        </span>
                        <span className="text-[10px] font-mono text-[#64748B]">{pkg.sku}</span>
                      </div>
                      <h4 className="text-sm font-semibold text-[#0F172A]">{pkg.name}</h4>
                      {pkg.description && (
                        <p className="text-xs text-[#64748B] line-clamp-2">{pkg.description}</p>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono font-bold text-sm text-[#0F172A]">
                        {formatMoney(pkg.price, currency)}
                      </p>
                      {saves > 0 && (
                        <p className="text-[10px] font-mono text-[#059669]">
                          Save {formatMoney(saves, currency)}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[11px] bg-[#F7F8FA] rounded-lg p-2.5 border border-[#E4E7EC]">
                    <div>
                      <p className="font-semibold text-[#0F172A]">Services ({cfg.includedServices.length})</p>
                      {cfg.includedServices.length === 0 ? (
                        <p className="text-[#64748B]">None</p>
                      ) : (
                        cfg.includedServices.map((s) => (
                          <p key={s.id} className="text-[#475569] truncate">
                            • {s.unlimited ? 'Unlimited' : `${s.quantity}×`} {s.name}
                          </p>
                        ))
                      )}
                    </div>
                    <div>
                      <p className="font-semibold text-[#0F172A]">Products ({cfg.includedProducts.length})</p>
                      {cfg.includedProducts.length === 0 ? (
                        <p className="text-[#64748B]">None</p>
                      ) : (
                        cfg.includedProducts.map((p) => (
                          <p key={p.id} className="text-[#475569] truncate">
                            • {p.quantity}× {p.name}
                          </p>
                        ))
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#475569]">
                    <span>
                      {cfg.validityMonths} mo ·{' '}
                      {cfg.membershipBenefit?.grantMembership ? 'Grants membership' : 'One-off bundle'} ·{' '}
                      {commEst > 0 ? `Seller comm: ${formatMoney(commEst, currency)}` : 'No commission'}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingBundle(JSON.parse(JSON.stringify(pkg)))}
                        className="text-[#0F5C4D] font-semibold hover:underline cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateData((prev) => ({
                            ...prev,
                            services: prev.services.filter((x) => x.id !== pkg.id),
                          }));
                          onNotify(`Deleted "${pkg.name}".`);
                        }}
                        className="text-[#B91C1C] font-medium hover:underline cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 4: CSV IMPORT & WOOCOMMERCE SYSTEM SKU EXPORT */}
      {subTab === 'import_woo' && (
        <div className="space-y-5">
          <div className="p-4 rounded-xl border border-[#E4E7EC] bg-white space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-[#0F172A]">Import Product / Trade Catalog CSV</h3>
                <p className="text-xs text-[#64748B]">
                  Supports both Beauty &amp; Wellness 21-column catalogs and Beula Gold / Banlo compact trade sheets. Rows sharing the same SKU auto-group into size variants.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportCatalog}
                  className="h-8 px-3 rounded-lg border border-[#D0D5DD] bg-white text-xs font-medium text-[#0F172A] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Catalog CSV
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="h-8 px-3.5 rounded-lg bg-[#0F5C4D] hover:bg-[#0B4A3E] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                Upload CSV file
                <input type="file" accept=".csv,text/csv" onChange={handleUploadCsv} className="hidden" />
              </label>
              <button
                type="button"
                onClick={() => {
                  setCsvText(SAMPLE_FULL_PRODUCT_CSV);
                  setImportSummary(null);
                }}
                className="h-8 px-3 rounded-lg bg-[#EAF3F1] text-[#0F5C4D] text-xs font-medium cursor-pointer"
              >
                Load Full Catalog sample
              </button>
              <button
                type="button"
                onClick={() => {
                  setCsvText(SAMPLE_TRADE_PRODUCT_CSV);
                  setImportSummary(null);
                }}
                className="h-8 px-3 rounded-lg bg-[#EAF3F1] text-[#0F5C4D] text-xs font-medium cursor-pointer"
              >
                Load Compact Trade sample
              </button>
            </div>

            <textarea
              rows={5}
              value={csvText}
              onChange={(e) => {
                setCsvText(e.target.value);
                setImportSummary(null);
              }}
              placeholder="Paste product CSV rows here..."
              className="w-full p-3 rounded-lg border border-[#D0D5DD] font-mono text-[11px] text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]/20"
            />

            {parsedCsv && (
              <div className="space-y-3 border-t border-[#E4E7EC] pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#0F5C4D]" />
                    <span>
                      Detected format:{' '}
                      <strong>
                        {parsedCsv.format === 'full_catalog'
                          ? 'Full Catalog (multi-tier + commissions)'
                          : parsedCsv.format === 'trade_compact'
                            ? 'Compact Trade (carton + W/S + RRP)'
                            : 'Custom / Generic'}
                      </strong>{' '}
                      · {parsedCsv.rawRowCount} rows → <strong>{parsedCsv.items.length} parent products</strong>
                    </span>
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-[#334155] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={upsertBySku}
                      onChange={(e) => setUpsertBySku(e.target.checked)}
                      className="accent-[#0F5C4D]"
                    />
                    Update existing SKUs instead of duplicating
                  </label>
                </div>

                {parsedCsv.warnings.length > 0 && (
                  <div className="p-3 rounded-lg bg-[#FEF3C7]/70 border border-[#FCD34D] space-y-1 text-[11px] text-[#92400E]">
                    {parsedCsv.warnings.map((w, i) => (
                      <p key={i} className="flex items-start gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{w}</span>
                      </p>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    disabled={parsedCsv.items.length === 0}
                    onClick={handleImportProducts}
                    className="h-9 px-4 rounded-lg bg-[#0F5C4D] hover:bg-[#0B4A3E] disabled:opacity-40 text-white text-xs font-semibold cursor-pointer"
                  >
                    Import {parsedCsv.items.length} product{parsedCsv.items.length === 1 ? '' : 's'}
                  </button>
                  {importSummary && (
                    <span className="text-xs font-medium text-[#15803D]">{importSummary}</span>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* WooCommerce System SKU Mapping & Export */}
          <div className="p-4 rounded-xl border border-[#E4E7EC] bg-white space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-[#0F172A]">WooCommerce System SKUs &amp; Webhook Map</h3>
                <p className="text-xs text-[#64748B]">
                  Export OmniGrow’s 4 core webhook SKUs plus your active products &amp; promo packages ready for WooCommerce CSV import.
                </p>
              </div>
              <button
                type="button"
                onClick={handleExportWooSkus}
                className="h-8 px-3.5 rounded-lg bg-[#0F5C4D] hover:bg-[#0B4A3E] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Download WooCommerce CSV
              </button>
            </div>
            <div className="overflow-x-auto border border-[#E4E7EC] rounded-lg">
              <table className="w-full text-[11px] border-collapse min-w-[600px]">
                <thead>
                  <tr className="bg-[#F7F8FA] border-b border-[#E4E7EC] text-left text-[#64748B]">
                    <th className="py-2 px-3">SKU</th>
                    <th className="py-2 px-3">Name</th>
                    <th className="py-2 px-3">Type</th>
                    <th className="py-2 px-3 text-right">Price</th>
                    <th className="py-2 px-3">Meta: _omnigrow_webhook</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E7EC]">
                  {WOO_SYSTEM_SKUS.map((sys) => (
                    <tr key={sys.sku}>
                      <td className="py-2 px-3 font-mono font-semibold text-[#0F172A]">{sys.sku}</td>
                      <td className="py-2 px-3 text-[#334155]">{sys.name}</td>
                      <td className="py-2 px-3 text-[#64748B]">{sys.type}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{formatMoney(sys.regularPrice, currency)}</td>
                      <td className="py-2 px-3 font-mono text-[#0F5C4D]">{sys.webhookRoute}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
