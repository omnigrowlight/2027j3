import { parseCsv, toCsv, uid } from '../store/storage';
import type {
  ProductCommissionType,
  ProductStockStatus,
  ProductVariantRow,
  PromoBundleConfig,
  SalonService,
  WooProductActionHook,
} from '../types/omnigrow';
import type { WooSyncItem } from '../types/wooSync';

export type ProductCsvFormat = 'full_catalog' | 'trade_compact' | 'unknown';

export interface ParsedProductImportResult {
  format: ProductCsvFormat;
  items: SalonService[];
  rawRowCount: number;
  warnings: string[];
  skippedRows: number;
}

export const WOO_ACTION_HOOK_META: Record<
  WooProductActionHook,
  { label: string; defaultRoute: string; wooType: 'simple' | 'virtual'; hint: string }
> = {
  product: {
    label: 'Retail product sale',
    defaultRoute: 'POST /api/webhooks/woo/order-paid',
    wooType: 'simple',
    hint: 'Logs retail sale under client profile (separate from chair rent).',
  },
  booking_deposit: {
    label: 'Booking deposit',
    defaultRoute: 'POST /api/webhooks/woo/booking-deposit',
    wooType: 'virtual',
    hint: 'Marks booking depositStatus = paid & credits assigned staff.',
  },
  chair_rent: {
    label: 'Chair / space rent',
    defaultRoute: 'POST /api/webhooks/woo/chair-rent-paid',
    wooType: 'virtual',
    hint: 'Logs ChairRentPayment against the independent stylist chair label.',
  },
  wallet_topup: {
    label: 'OmniGrow wallet / credits',
    defaultRoute: 'POST /api/webhooks/woo/credit-topup',
    wooType: 'virtual',
    hint: 'Credits tenant prepaid wallet or WhatsApp / DocuSeal bundle balance.',
  },
  membership_package: {
    label: 'Promo / membership package',
    defaultRoute: 'POST /api/webhooks/woo/order-paid',
    wooType: 'virtual',
    hint: 'Activates included membership term, services, products & sales commission.',
  },
};

export const WOO_SYSTEM_SKUS: Array<{
  type: 'simple' | 'virtual';
  sku: string;
  name: string;
  published: string;
  regularPrice: number;
  categories: string;
  shortDescription: string;
  webhookRoute: string;
}> = [
  {
    type: 'virtual',
    sku: 'OG-BOOK-DEP',
    name: 'Appointment Booking Deposit',
    published: '1',
    regularPrice: 200,
    categories: 'Deposits',
    shortDescription: 'Marks booking depositStatus = paid & credits assigned stylist',
    webhookRoute: 'POST /api/webhooks/woo/booking-deposit',
  },
  {
    type: 'simple',
    sku: 'OG-RETAIL-CARE',
    name: 'Hair & Aftercare Retail Bundle',
    published: '1',
    regularPrice: 420,
    categories: 'Salon Shop',
    shortDescription: 'Logs retail product sale under client profile (separate from chair rent)',
    webhookRoute: 'POST /api/webhooks/woo/order-paid',
  },
  {
    type: 'virtual',
    sku: 'OG-CHAIR-RENT',
    name: 'Weekly / Monthly Chair Rent',
    published: '1',
    regularPrice: 950,
    categories: 'Chair Rentals',
    shortDescription: "Logs ChairRentPayment against the independent stylist's chair label",
    webhookRoute: 'POST /api/webhooks/woo/chair-rent-paid',
  },
  {
    type: 'virtual',
    sku: 'OG-WALLET-TOPUP',
    name: 'OmniGrow Credits (WA / DocuSeal)',
    published: '1',
    regularPrice: 200,
    categories: 'Platform Billing',
    shortDescription: 'Credits tenant prepaid wallet or WhatsApp / DocuSeal bundle balance',
    webhookRoute: 'POST /api/webhooks/woo/credit-topup',
  },
];

export const STOCK_STATUS_LABELS: Record<ProductStockStatus, string> = {
  in_stock: 'In Stock',
  low_stock: 'Low Stock',
  out_of_stock: 'Out of Stock',
  preorder: 'Pre-Order',
};

export function parseNumber(raw?: string): number | undefined {
  if (!raw) return undefined;
  const cleaned = raw.replace(/[^0-9.-]/g, '').trim();
  if (!cleaned) return undefined;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : undefined;
}

export function normalizeStockStatus(raw?: string, stockCount?: number): ProductStockStatus {
  const s = (raw ?? '').trim().toLowerCase();
  if (/pre[\s-]?order/.test(s)) return 'preorder';
  if (/out/.test(s)) return 'out_of_stock';
  if (/low/.test(s)) return 'low_stock';
  if (typeof stockCount === 'number') {
    if (stockCount <= 0) return 'out_of_stock';
    if (stockCount <= 5) return 'low_stock';
  }
  return 'in_stock';
}

export function normalizeCommissionType(raw?: string): ProductCommissionType {
  const s = (raw ?? '').trim().toLowerCase();
  if (/fix|flat|amount|rand|zar|ugx/.test(s)) return 'fixed';
  return 'percentage';
}

function normalizeHeaderKey(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function getRowField(row: Record<string, string>, headers: string[], aliases: string[]): string {
  for (const alias of aliases) {
    const target = normalizeHeaderKey(alias);
    const match = headers.find((h) => normalizeHeaderKey(h) === target);
    if (match && row[match] !== undefined) return String(row[match]).trim();
  }
  return '';
}

export function detectProductCsvFormat(headers: string[]): ProductCsvFormat {
  const keys = new Set(headers.map(normalizeHeaderKey));
  if (
    keys.has('sku') &&
    (keys.has('wsunitprice') || keys.has('resellerprice') || keys.has('partnerprice') || keys.has('brandline'))
  ) {
    return 'full_catalog';
  }
  if (
    keys.has('sku') &&
    (keys.has('qtycarton') || keys.has('pricecartonzar') || keys.has('wsunitzar') || keys.has('rrpzar'))
  ) {
    return 'trade_compact';
  }
  if (keys.has('sku') && (keys.has('productname') || keys.has('name'))) {
    return 'trade_compact';
  }
  return 'unknown';
}

export function parseProductCsv(csvText: string): ParsedProductImportResult {
  const { headers, rows } = parseCsv(csvText);
  const format = detectProductCsvFormat(headers);
  const warnings: string[] = [];
  let skippedRows = 0;

  if (headers.length === 0 || rows.length === 0) {
    return { format, items: [], rawRowCount: 0, warnings: ['No rows detected in CSV.'], skippedRows: 0 };
  }

  const grouped = new Map<string, SalonService>();
  const combinedSizeSkus = new Set<string>();
  const missingLocalImageSkus = new Set<string>();

  for (const row of rows) {
    const sku = getRowField(row, headers, ['SKU', 'Item SKU', 'Product SKU']).toUpperCase();
    const name = getRowField(row, headers, ['NAME', 'Product Name', 'Title']);
    if (!name && !sku) {
      skippedRows++;
      continue;
    }

    const brand = getRowField(row, headers, ['BRAND', 'Brand']);
    const brandLine = getRowField(row, headers, ['BRAND_LINE', 'Brand Line']);
    const category = getRowField(row, headers, ['CATEGORY', 'Category', 'Categories']) || 'Hair products';
    const subcategory = getRowField(row, headers, ['SUBCATEGORY', 'Subcategory']);
    const size = getRowField(row, headers, ['SIZE', 'Size', 'Pack Size']) || 'Standard';
    const variantText = getRowField(row, headers, ['VARIANTS', 'Variants']);
    const shortSummary = getRowField(row, headers, ['SHORT_SUMMARY', 'Short description', 'Description']);
    const imageUrlRaw = getRowField(row, headers, ['IMAGE_URL', 'Image URL', 'Image']);

    const qtyPerCase = parseNumber(getRowField(row, headers, ['QTY_PER_CASE', 'Qty/Carton', 'Qty per Case']));
    const rawPricePerCase = parseNumber(
      getRowField(row, headers, ['PRICE_PER_CASE', 'Price/Carton (ZAR)', 'Price/Carton', 'Case Price'])
    );
    const rawWsUnit = parseNumber(
      getRowField(row, headers, ['WS_UNIT_PRICE', 'W/S Unit (ZAR)', 'W/S Unit', 'Wholesale Price'])
    );
    const retailRrp = parseNumber(
      getRowField(row, headers, ['RETAIL_RRP', 'RRP (ZAR)', 'RRP', 'Regular price', 'Price'])
    );
    const resellerPrice = parseNumber(getRowField(row, headers, ['RESELLER_PRICE', 'Reseller Price']));
    const partnerPrice = parseNumber(getRowField(row, headers, ['PARTNER_PRICE', 'Partner Price']));
    const commissionType = normalizeCommissionType(getRowField(row, headers, ['COMMISSION_TYPE', 'Commission Type']));
    const commissionValue = parseNumber(getRowField(row, headers, ['COMMISSION_VALUE', 'Commission Value']));
    const stockCount = Math.max(
      0,
      Math.floor(parseNumber(getRowField(row, headers, ['STOCK_COUNT', 'Stock', 'Stock Count'])) ?? 0)
    );
    const stockStatus = normalizeStockStatus(
      getRowField(row, headers, ['STOCK_STATUS', 'Stock Status']),
      stockCount
    );
    const isActiveRaw = getRowField(row, headers, ['IS_ACTIVE', 'Active', 'Published']).toLowerCase();
    const isActive = isActiveRaw === '' ? true : !['false', '0', 'no', 'inactive', 'draft'].includes(isActiveRaw);

    const wsUnit =
      rawWsUnit !== undefined
        ? rawWsUnit
        : rawPricePerCase !== undefined && qtyPerCase && qtyPerCase > 0
          ? Number((rawPricePerCase / qtyPerCase).toFixed(2))
          : undefined;
    const pricePerCase =
      rawPricePerCase !== undefined
        ? rawPricePerCase
        : wsUnit !== undefined && qtyPerCase && qtyPerCase > 0
          ? Number((wsUnit * qtyPerCase).toFixed(2))
          : undefined;

    if (size.includes('/') && !combinedSizeSkus.has(sku || name)) {
      combinedSizeSkus.add(sku || name);
      warnings.push(
        `Combined size "${size}" found on ${sku || name} — split into separate pack variants after import if needed.`
      );
    }

    if (imageUrlRaw && imageUrlRaw.startsWith('/assets/aistudio/') && !missingLocalImageSkus.has(sku || name)) {
      missingLocalImageSkus.add(sku || name);
    }

    const groupKey = sku || name.toLowerCase();
    const variantRow: ProductVariantRow = {
      id: uid('var'),
      size,
      variantLabel: variantText || undefined,
      skuSuffix: size.replace(/[^a-zA-Z0-9]+/g, '').toUpperCase().slice(0, 8) || undefined,
      qtyPerCase,
      pricePerCase,
      wholesaleUnitPrice: wsUnit,
      resellerPrice,
      partnerPrice,
      retailRrp,
      stockCount,
      stockStatus,
      isActive,
      imageUrl: imageUrlRaw || undefined,
    };

    const existing = grouped.get(groupKey);
    if (!existing) {
      grouped.set(groupKey, {
        id: uid('prd'),
        sku: sku || undefined,
        name: name || sku,
        brand: brand || undefined,
        brandLine: brandLine || undefined,
        category,
        subcategory: subcategory || undefined,
        description: shortSummary || undefined,
        photoUrl: imageUrlRaw || undefined,
        fulfillmentKind: 'product',
        fulfillmentMode: 'pickup',
        paymentTiming: 'full',
        durationMinutes: 0,
        price: retailRrp ?? wsUnit ?? 0,
        depositAmount: 0,
        qtyPerCase,
        pricePerCase,
        wholesaleUnitPrice: wsUnit,
        resellerPrice,
        partnerPrice,
        retailRrp: retailRrp ?? wsUnit ?? 0,
        commissionType,
        commissionValue: commissionValue ?? 0,
        productStock: stockCount,
        stockStatus,
        productUnit: size,
        productVariants: size,
        variantRows: [variantRow],
        isActive,
        isDraft: !isActive,
        wooActionHook: 'product',
        wooWebhookRoute: WOO_ACTION_HOOK_META.product.defaultRoute,
        commerce: {
          priceMode: 'fixed',
          category: /vitamin|supplement/i.test(category)
            ? 'vitamins'
            : /fashion|apparel/i.test(category)
              ? 'fashion'
              : /honey/i.test(category)
                ? 'honey'
                : 'hair_products',
        },
      });
    } else {
      const nextVariants = [...(existing.variantRows ?? []), variantRow];
      const totalStock = nextVariants.reduce((sum, v) => sum + (v.stockCount || 0), 0);
      const lowestRrp = nextVariants
        .map((v) => v.retailRrp ?? v.wholesaleUnitPrice)
        .filter((v): v is number => typeof v === 'number' && v >= 0)
        .sort((a, b) => a - b)[0];
      existing.variantRows = nextVariants;
      existing.productStock = totalStock;
      existing.productVariants = nextVariants.map((v) => v.size).join(', ');
      if (lowestRrp !== undefined) {
        existing.price = lowestRrp;
        existing.retailRrp = lowestRrp;
      }
      if (existing.stockStatus === 'out_of_stock' && totalStock > 0) {
        existing.stockStatus = 'in_stock';
      }
      if (!existing.photoUrl && imageUrlRaw) existing.photoUrl = imageUrlRaw;
    }
  }

  if (missingLocalImageSkus.size > 0) {
    warnings.push(
      `${missingLocalImageSkus.size} product(s) reference local /assets/aistudio/ images — ensure those image files are uploaded or replace URLs if blank.`
    );
  }

  return {
    format,
    items: Array.from(grouped.values()),
    rawRowCount: rows.length,
    warnings,
    skippedRows,
  };
}

export function buildOmniGrowProductCsv(services: SalonService[]): string {
  const headers = [
    'SKU',
    'NAME',
    'BRAND',
    'BRAND_LINE',
    'CATEGORY',
    'SUBCATEGORY',
    'SIZE',
    'QTY_PER_CASE',
    'PRICE_PER_CASE',
    'WS_UNIT_PRICE',
    'RETAIL_RRP',
    'COMMISSION_TYPE',
    'COMMISSION_VALUE',
    'RESELLER_PRICE',
    'PARTNER_PRICE',
    'VARIANTS',
    'STOCK_COUNT',
    'STOCK_STATUS',
    'IS_ACTIVE',
    'SHORT_SUMMARY',
    'IMAGE_URL',
  ];

  const rows: Array<Array<string | number>> = [];
  for (const svc of services) {
    if (svc.archived) continue;
    const isProduct = svc.fulfillmentKind === 'product' || Boolean(svc.variantRows?.length);
    if (!isProduct) continue;

    if (svc.variantRows && svc.variantRows.length > 0) {
      for (const v of svc.variantRows) {
        rows.push([
          svc.sku ?? '',
          svc.name,
          svc.brand ?? '',
          svc.brandLine ?? '',
          svc.category ?? '',
          svc.subcategory ?? '',
          v.size,
          v.qtyPerCase ?? svc.qtyPerCase ?? '',
          v.pricePerCase ?? svc.pricePerCase ?? '',
          v.wholesaleUnitPrice ?? svc.wholesaleUnitPrice ?? '',
          v.retailRrp ?? svc.retailRrp ?? svc.price,
          svc.commissionType ?? 'percentage',
          svc.commissionValue ?? 0,
          v.resellerPrice ?? svc.resellerPrice ?? '',
          v.partnerPrice ?? svc.partnerPrice ?? '',
          v.variantLabel ?? '',
          v.stockCount ?? 0,
          STOCK_STATUS_LABELS[v.stockStatus ?? svc.stockStatus ?? 'in_stock'],
          v.isActive === false ? 'FALSE' : 'TRUE',
          svc.description ?? '',
          v.imageUrl ?? svc.photoUrl ?? '',
        ]);
      }
    } else {
      rows.push([
        svc.sku ?? '',
        svc.name,
        svc.brand ?? '',
        svc.brandLine ?? '',
        svc.category ?? '',
        svc.subcategory ?? '',
        svc.productUnit ?? 'Standard',
        svc.qtyPerCase ?? '',
        svc.pricePerCase ?? '',
        svc.wholesaleUnitPrice ?? '',
        svc.retailRrp ?? svc.price,
        svc.commissionType ?? 'percentage',
        svc.commissionValue ?? 0,
        svc.resellerPrice ?? '',
        svc.partnerPrice ?? '',
        svc.productVariants ?? '',
        svc.productStock ?? 0,
        STOCK_STATUS_LABELS[svc.stockStatus ?? 'in_stock'],
        svc.isActive === false || svc.isDraft ? 'FALSE' : 'TRUE',
        svc.description ?? '',
        svc.photoUrl ?? '',
      ]);
    }
  }

  return toCsv(headers, rows);
}

export function buildWooSystemSkuCsv(workspaceItems: WooSyncItem[] = []): string {
  const headers = [
    'Type',
    'SKU',
    'Name',
    'Published',
    'Regular price',
    'Categories',
    'Short description',
    'Meta: _omnigrow_webhook',
  ];

  const rows: Array<Array<string | number>> = WOO_SYSTEM_SKUS.map((sys) => [
    sys.type,
    sys.sku,
    sys.name,
    sys.published,
    sys.regularPrice,
    sys.categories,
    sys.shortDescription,
    sys.webhookRoute,
  ]);

  const seen = new Set(WOO_SYSTEM_SKUS.map((x) => x.sku.toUpperCase()));
  for (const item of workspaceItems) {
    if (seen.has(item.sku.toUpperCase())) continue;
    seen.add(item.sku.toUpperCase());
    rows.push([
      item.type,
      item.sku,
      item.name,
      '1',
      item.regularPrice,
      item.category,
      item.shortDescription,
      item.webhookRoute ||
        (item.source === 'bundle'
          ? WOO_ACTION_HOOK_META.membership_package.defaultRoute
          : item.source === 'service'
            ? WOO_ACTION_HOOK_META.booking_deposit.defaultRoute
            : WOO_ACTION_HOOK_META.product.defaultRoute),
    ]);
  }

  return toCsv(headers, rows);
}

export function computeBundleCompareValue(
  bundle: PromoBundleConfig,
  allOfferings: SalonService[]
): number {
  let total = 0;
  for (const s of bundle.includedServices ?? []) {
    const matched = s.serviceId ? allOfferings.find((x) => x.id === s.serviceId) : undefined;
    const unit = s.unitPriceSnapshot ?? matched?.price ?? 0;
    const mult = s.unlimited ? Math.max(1, bundle.validityMonths || 12) : Math.max(1, s.quantity || 1);
    total += unit * mult;
  }
  for (const p of bundle.includedProducts ?? []) {
    const matched = p.productId ? allOfferings.find((x) => x.id === p.productId) : undefined;
    const unit = p.unitPriceSnapshot ?? matched?.retailRrp ?? matched?.price ?? 0;
    total += unit * Math.max(1, p.quantity || 1);
  }
  return Math.max(bundle.compareAtValue ?? 0, total);
}

export function computeCommissionEstimate(
  salePrice: number,
  commissionType?: ProductCommissionType,
  commissionValue?: number
): number {
  const price = Math.max(0, Number(salePrice) || 0);
  const val = Math.max(0, Number(commissionValue) || 0);
  if (val <= 0) return 0;
  if (commissionType === 'fixed') return Math.min(price, val);
  return Number(((price * Math.min(100, val)) / 100).toFixed(2));
}

export const SAMPLE_FULL_PRODUCT_CSV = `SKU,NAME,BRAND,BRAND_LINE,CATEGORY,SUBCATEGORY,SIZE,QTY_PER_CASE,PRICE_PER_CASE,WS_UNIT_PRICE,RETAIL_RRP,COMMISSION_TYPE,COMMISSION_VALUE,RESELLER_PRICE,PARTNER_PRICE,VARIANTS,STOCK_COUNT,STOCK_STATUS,IS_ACTIVE,SHORT_SUMMARY,IMAGE_URL
BG-SHP-APL,Apple Shampoo,Beula Gold & Banlo,Beula Gold Retail & Salon,Shampoo,,250ml,48,2688,56,65,percentage,10,59.15,53.2,,36,In Stock,TRUE,Crisp green apple conditioning hair shampoo for salon backbar and retail.,
BG-SHP-APL,Apple Shampoo,Beula Gold & Banlo,Beula Gold Retail & Salon,Shampoo,,500ml,24,1920,80,100,percentage,10,87,76,,24,In Stock,TRUE,Crisp green apple conditioning hair shampoo for salon backbar and retail.,
BG-HF-ALM,Sweet Almond Hair Food,Beula Gold & Banlo,Beula Gold Retail & Salon,Hair Food,,125g,72,6912,96,113,percentage,10,101.95,91.2,,36,In Stock,TRUE,Vitamin-rich sweet almond hair food pomade for scalp nourishment.,
BG-MO-LAV,Lavender Massage Oil,Beula Gold & Banlo,Beula Gold Retail & Salon,Massage Oil,,300ml,48,8160,170,200,percentage,10,180.5,161.5,,18,In Stock,TRUE,Calming lavender aromatherapy massage oil for spa rituals.,`;

export const SAMPLE_TRADE_PRODUCT_CSV = `Brand,SKU,Product Name,Size,Qty/Carton,Price/Carton (ZAR),W/S Unit (ZAR),RRP (ZAR)
Beula Gold,BG-SHM-01,"Beula Gold Hair Shampoo — Wholesale Bulk",500ml,24,1920,80,100
Beula Gold,BG-SHM-01,"Beula Gold Hair Shampoo — Wholesale Bulk",1 ltr,12,1380,115,145
Banlo,BNL-ACE-02,"Banlo Pure Cosmetic & Technical Acetone",500ml,24,6672,278,365
Banlo,BNL-ACE-02,"Banlo Pure Cosmetic & Technical Acetone",1 ltr,12,5208,434,470`;

export function createStarterPromoBundlePresets(
  country: 'ZA' | 'UG',
  existingServices: SalonService[]
): Array<{ id: string; label: string; subtitle: string; build: () => SalonService }> {
  const isUg = country === 'UG';
  const haircutSvc = existingServices.find((s) => /cut|fade|barber/i.test(s.name) && s.fulfillmentKind !== 'product');
  const shaveSvc = existingServices.find((s) => /shav|beard|lineup/i.test(s.name) && s.fulfillmentKind !== 'product');
  const careProd = existingServices.find((s) => s.fulfillmentKind === 'product');

  return [
    {
      id: 'annual_grooming_member',
      label: '12-Month Haircut + Hair Shaving Membership',
      subtitle: 'Service + Product + Membership + 10% Sales Commission',
      build: () => {
        const price = isUg ? 850000 : 2999;
        const cutUnit = isUg ? 35000 : 180;
        const shaveUnit = isUg ? 20000 : 100;
        const balmUnit = isUg ? 35000 : 145;
        return {
          id: uid('bnd'),
          sku: 'PROMO-GROOM-12M',
          name: '12-Month Grooming Membership (Haircut + Shave + Kit)',
          category: 'Promo Packages',
          description:
            'Become a member and get 12 months of haircuts & hair shaving plus a starter grooming aftercare product pack.',
          fulfillmentKind: 'membership',
          fulfillmentMode: 'appointment',
          paymentTiming: 'full',
          durationMinutes: 0,
          price,
          depositAmount: 0,
          membershipDurationMonths: 12,
          packageSessions: 24,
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
            promoBadge: '12-Month Member Deal',
            billingFrequency: 'annual',
            includedServices: [
              {
                id: uid('bsvc'),
                serviceId: haircutSvc?.id,
                name: haircutSvc?.name ?? 'Haircut / Precision Fade',
                quantity: 12,
                unlimited: false,
                unitPriceSnapshot: haircutSvc?.price ?? cutUnit,
                notes: '1 haircut per month for 12 months',
              },
              {
                id: uid('bsvc'),
                serviceId: shaveSvc?.id,
                name: shaveSvc?.name ?? 'Hair Shaving / Beard Lineup',
                quantity: 12,
                unlimited: false,
                unitPriceSnapshot: shaveSvc?.price ?? shaveUnit,
                notes: 'Includes hot towel or clean shave each visit',
              },
            ],
            includedProducts: [
              {
                id: uid('bprd'),
                productId: careProd?.id,
                sku: careProd?.sku ?? 'BG-MO-MNT',
                variantLabel: careProd?.productUnit ?? '300ml',
                name: careProd?.name ?? 'Soothing Aftershave & Scalp Oil',
                quantity: 1,
                unitPriceSnapshot: careProd?.retailRrp ?? careProd?.price ?? balmUnit,
              },
              {
                id: uid('bprd'),
                name: 'Shaving Gel / Moulding Wax (Starter Size)',
                sku: 'BG-MW-CLR',
                variantLabel: '140g',
                quantity: 1,
                unitPriceSnapshot: isUg ? 45000 : 150,
              },
            ],
            membershipBenefit: {
              grantMembership: true,
              memberDiscountPercent: 10,
              welcomePoints: 200,
            },
            commissionRule: {
              enabled: true,
              sellerType: 'percentage',
              sellerValue: 10,
              fulfillmentSplitPercent: 15,
              recurringRenewalCommission: true,
              note: 'Seller earns 10% on signup and renewal; stylist receives 15% fulfillment share per redeemed visit.',
            },
            termsNote: 'Valid 12 months from activation. Non-transferable. Unused monthly visits roll over up to 60 days.',
          },
        };
      },
    },
    {
      id: 'retail_service_glow',
      label: 'Style + Aftercare Retail Combo',
      subtitle: '1 Service + 2 Take-home Products + 8% Commission',
      build: () => {
        const price = isUg ? 210000 : 799;
        return {
          id: uid('bnd'),
          sku: 'PROMO-CARE-COMBO',
          name: 'Salon Visit + Take-Home Care Combo',
          category: 'Promo Packages',
          description: 'Pair a signature treatment with matching shampoo & conditioner at member bundle pricing.',
          fulfillmentKind: 'membership',
          fulfillmentMode: 'pickup',
          paymentTiming: 'full',
          durationMinutes: 0,
          price,
          depositAmount: 0,
          membershipDurationMonths: 3,
          packageSessions: 1,
          packageBillingCycle: 'once',
          packageExpiryDays: 90,
          commissionType: 'percentage',
          commissionValue: 8,
          isActive: true,
          isDraft: false,
          wooActionHook: 'membership_package',
          wooWebhookRoute: WOO_ACTION_HOOK_META.membership_package.defaultRoute,
          bundleConfig: {
            isPromoBundle: true,
            validityMonths: 3,
            promoBadge: 'Product + Service Bundle',
            billingFrequency: 'one_time',
            includedServices: [
              {
                id: uid('bsvc'),
                name: 'Wash, Treatment & Style Session',
                quantity: 1,
                unitPriceSnapshot: isUg ? 120000 : 480,
              },
            ],
            includedProducts: [
              {
                id: uid('bprd'),
                sku: 'BG-SHP-APL',
                variantLabel: '500ml',
                name: 'Apple Shampoo',
                quantity: 1,
                unitPriceSnapshot: isUg ? 45000 : 100,
              },
              {
                id: uid('bprd'),
                sku: 'BG-CND-WHT',
                variantLabel: '500ml',
                name: 'White Conditioner',
                quantity: 1,
                unitPriceSnapshot: isUg ? 45000 : 115,
              },
            ],
            membershipBenefit: {
              grantMembership: false,
              memberDiscountPercent: 5,
            },
            commissionRule: {
              enabled: true,
              sellerType: 'percentage',
              sellerValue: 8,
              fulfillmentSplitPercent: 20,
              recurringRenewalCommission: false,
            },
          },
        };
      },
    },
  ];
}
