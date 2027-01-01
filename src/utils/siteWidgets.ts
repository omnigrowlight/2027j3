import { formatMoney } from '../data/countryConfig';
import type { OmniGrowData, WorkspaceTab } from '../types/omnigrow';
import type {
  SiteModuleWidgetType,
  SiteWidgetInstance,
  WpThemeVibeConfig,
} from '../types/wpVibe';

export interface PublicFormField {
  id: string;
  label: string;
  type: string;
  required?: boolean;
  options?: string[];
  placeholder?: string;
}

export interface PublicFormSummary {
  id: string;
  title: string;
  description?: string;
  attachToBooking?: boolean;
  fields: PublicFormField[];
}

export interface PublicEventTicketType {
  id: string;
  name: string;
  price: number;
  capacity: number;
}

export interface PublicEventSummary {
  id: string;
  title: string;
  date?: string;
  time?: string;
  venue?: string;
  capacity?: number;
  linkedPackageSlug?: string;
  types: PublicEventTicketType[];
}

export interface PublicCatalogProduct {
  id: string;
  name: string;
  sku?: string;
  category?: string;
  unitPrice: number;
  billingCycle?: string;
  description?: string;
}

export interface PublicLiveModulesSnapshot {
  services?: Array<{
    id: string;
    name: string;
    description?: string;
    photoUrl?: string;
    fulfillmentKind?: string;
    price: number;
    durationMinutes?: number;
    depositAmount?: number;
  }>;
  billingCatalog?: PublicCatalogProduct[];
  membershipTiers?: Array<{
    id: string;
    name: string;
    description?: string;
    billingInterval: string;
    monthlyFee: number;
    annualFee: number;
    discountPercent?: number;
    welcomePoints?: number;
    checkoutUrl?: string;
    active?: boolean;
  }>;
  events?: PublicEventSummary[];
  publicForms?: PublicFormSummary[];
}

export interface WidgetCatalogEntry {
  type: SiteModuleWidgetType;
  label: string;
  shortLabel: string;
  description: string;
  sourceModule: 'services' | 'products' | 'memberships' | 'events' | 'forms' | 'content';
  setupTab: WorkspaceTab;
  setupLabel: string;
  defaultHeading: string;
  defaultSubheading: string;
  defaultCta: string;
  defaultLimit: number;
  defaultColumns: 2 | 3;
  isCoreModule: boolean;
}

export const SITE_WIDGET_CATALOG: WidgetCatalogEntry[] = [
  {
    type: 'services',
    label: 'Services & Booking',
    shortLabel: 'Services',
    description: 'Live services, prices, duration & deposits from your Services module.',
    sourceModule: 'services',
    setupTab: 'setup',
    setupLabel: 'Services setup',
    defaultHeading: 'Our Services',
    defaultSubheading: 'Browse services and book directly with live pricing.',
    defaultCta: 'Book now',
    defaultLimit: 6,
    defaultColumns: 3,
    isCoreModule: true,
  },
  {
    type: 'products',
    label: 'Products & Shop',
    shortLabel: 'Products',
    description: 'Retail items & packages synced from Products and your Billing Catalog.',
    sourceModule: 'products',
    setupTab: 'billing_engine',
    setupLabel: 'Billing catalog',
    defaultHeading: 'Featured Products',
    defaultSubheading: 'Shop curated items straight from our live catalog.',
    defaultCta: 'Order item',
    defaultLimit: 6,
    defaultColumns: 3,
    isCoreModule: true,
  },
  {
    type: 'memberships',
    label: 'Membership Plans',
    shortLabel: 'Memberships',
    description: 'Monthly, annual & lifetime tiers from your Memberships module.',
    sourceModule: 'memberships',
    setupTab: 'memberships',
    setupLabel: 'Memberships',
    defaultHeading: 'Membership Plans',
    defaultSubheading: 'Join for member discounts, perks, and digital credentials.',
    defaultCta: 'Join plan',
    defaultLimit: 4,
    defaultColumns: 3,
    isCoreModule: true,
  },
  {
    type: 'events',
    label: 'Events & Tickets',
    shortLabel: 'Events',
    description: 'Upcoming events, venues, dates & ticket tiers from Events & Forms.',
    sourceModule: 'events',
    setupTab: 'reservations',
    setupLabel: 'Events & groups',
    defaultHeading: 'Upcoming Events',
    defaultSubheading: 'Reserve your seat and receive QR tickets automatically.',
    defaultCta: 'Get tickets',
    defaultLimit: 4,
    defaultColumns: 2,
    isCoreModule: true,
  },
  {
    type: 'forms',
    label: 'Custom Form Embed',
    shortLabel: 'Forms',
    description: 'Drop any published form straight into the page — replies save to Forms Hub.',
    sourceModule: 'forms',
    setupTab: 'intake',
    setupLabel: 'Forms Hub',
    defaultHeading: 'Quick Enquiry Form',
    defaultSubheading: 'Fill in the details below and our team will respond shortly.',
    defaultCta: 'Submit form',
    defaultLimit: 1,
    defaultColumns: 2,
    isCoreModule: true,
  },
  {
    type: 'trust',
    label: 'Trust Highlights',
    shortLabel: 'Highlights',
    description: '3-column key promises strip below the hero.',
    sourceModule: 'content',
    setupTab: 'setup',
    setupLabel: 'Business profile',
    defaultHeading: 'Why choose us',
    defaultSubheading: '',
    defaultCta: '',
    defaultLimit: 3,
    defaultColumns: 3,
    isCoreModule: false,
  },
  {
    type: 'about',
    label: 'About / Story',
    shortLabel: 'About',
    description: 'Editorial intro with optional brand photo.',
    sourceModule: 'content',
    setupTab: 'setup',
    setupLabel: 'Business profile',
    defaultHeading: 'Our story',
    defaultSubheading: '',
    defaultCta: 'Open portal',
    defaultLimit: 1,
    defaultColumns: 2,
    isCoreModule: false,
  },
  {
    type: 'gallery',
    label: 'Photo Gallery',
    shortLabel: 'Gallery',
    description: 'Grid of uploaded photos with captions.',
    sourceModule: 'content',
    setupTab: 'dam',
    setupLabel: 'Files & photos',
    defaultHeading: 'Inside our space',
    defaultSubheading: '',
    defaultCta: '',
    defaultLimit: 6,
    defaultColumns: 3,
    isCoreModule: false,
  },
  {
    type: 'enquiry',
    label: 'Booking Enquiry CTA',
    shortLabel: 'Enquiry',
    description: 'Built-in contact & WhatsApp booking request card.',
    sourceModule: 'content',
    setupTab: 'intake',
    setupLabel: 'Booking form',
    defaultHeading: 'Book or enquire directly',
    defaultSubheading: 'Send your request straight to our team.',
    defaultCta: 'Send request',
    defaultLimit: 1,
    defaultColumns: 2,
    isCoreModule: false,
  },
];

export function getWidgetCatalogEntry(type: SiteModuleWidgetType): WidgetCatalogEntry {
  return SITE_WIDGET_CATALOG.find((c) => c.type === type) ?? SITE_WIDGET_CATALOG[0];
}

export function getWidgetSetupTarget(
  type: SiteModuleWidgetType,
  sector?: string
): { tab: WorkspaceTab; label: string } {
  const entry = getWidgetCatalogEntry(type);
  const isSchool = sector === 'school';
  if (type === 'services' && isSchool) {
    return { tab: 'setup', label: 'School setup & fees' };
  }
  if (type === 'enquiry' && isSchool) {
    return { tab: 'intake', label: 'Application form' };
  }
  if ((type === 'trust' || type === 'about') && isSchool) {
    return { tab: 'setup', label: 'School profile' };
  }
  return { tab: entry.setupTab, label: entry.setupLabel };
}

export function createWidgetInstance(
  type: SiteModuleWidgetType,
  overrides?: Partial<SiteWidgetInstance>
): SiteWidgetInstance {
  const def = getWidgetCatalogEntry(type);
  return {
    id: `w-${type}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    type,
    enabled: true,
    heading: def.defaultHeading,
    subheading: def.defaultSubheading,
    limit: def.defaultLimit,
    columns: def.defaultColumns,
    ctaLabel: def.defaultCta,
    ...overrides,
  };
}

export function buildDefaultSiteWidgets(
  data: OmniGrowData,
  vibe?: Partial<WpThemeVibeConfig>,
  live?: PublicLiveModulesSnapshot
): SiteWidgetInstance[] {
  const widgets: SiteWidgetInstance[] = [];
  if (vibe?.showTrustStrip !== false) {
    widgets.push({
      id: 'w-trust-default',
      type: 'trust',
      enabled: true,
    });
  }
  widgets.push({
    id: 'w-services-default',
    type: 'services',
    enabled: vibe?.showShopSection !== false,
    heading: getWidgetCatalogEntry('services').defaultHeading,
    subheading: getWidgetCatalogEntry('services').defaultSubheading,
    limit: 6,
    columns: 3,
    ctaLabel: 'Book now',
  });

  const hasProducts = resolveProductItems(data, live).length > 0;
  if (hasProducts) {
    widgets.push({
      id: 'w-products-default',
      type: 'products',
      enabled: true,
      heading: getWidgetCatalogEntry('products').defaultHeading,
      subheading: getWidgetCatalogEntry('products').defaultSubheading,
      limit: 6,
      columns: 3,
      ctaLabel: 'Order item',
    });
  }

  const hasMemberships = resolveMembershipItems(data, live).length > 0;
  if (hasMemberships) {
    widgets.push({
      id: 'w-memberships-default',
      type: 'memberships',
      enabled: true,
      heading: getWidgetCatalogEntry('memberships').defaultHeading,
      subheading: getWidgetCatalogEntry('memberships').defaultSubheading,
      limit: 4,
      columns: 3,
      ctaLabel: 'Join plan',
    });
  }

  const hasEvents = resolveEventItems(data, live).length > 0;
  if (hasEvents) {
    widgets.push({
      id: 'w-events-default',
      type: 'events',
      enabled: true,
      heading: getWidgetCatalogEntry('events').defaultHeading,
      subheading: getWidgetCatalogEntry('events').defaultSubheading,
      limit: 4,
      columns: 2,
      ctaLabel: 'Get tickets',
    });
  }

  if (vibe?.showAboutSection !== false) {
    widgets.push({
      id: 'w-about-default',
      type: 'about',
      enabled: true,
    });
  }

  if (vibe?.showGallerySection) {
    widgets.push({
      id: 'w-gallery-default',
      type: 'gallery',
      enabled: true,
    });
  }

  if (vibe?.showEnquirySection !== false) {
    widgets.push({
      id: 'w-enquiry-default',
      type: 'enquiry',
      enabled: true,
    });
  }

  return widgets;
}

export function getResolvedSiteWidgets(
  data: OmniGrowData,
  vibe: WpThemeVibeConfig,
  live?: PublicLiveModulesSnapshot
): SiteWidgetInstance[] {
  if (Array.isArray(vibe.widgets) && vibe.widgets.length > 0) {
    return vibe.widgets;
  }
  return buildDefaultSiteWidgets(data, vibe, live);
}

export interface ResolvedServiceCard {
  id: string;
  name: string;
  description: string;
  category: string;
  meta: string;
  price: number;
  priceLabel: string;
  photoUrl: string;
}

export interface ResolvedProductCard {
  id: string;
  name: string;
  description: string;
  category: string;
  price: number;
  priceLabel: string;
  meta: string;
  photoUrl: string;
}

export interface ResolvedMembershipCard {
  id: string;
  name: string;
  description: string;
  priceLabel: string;
  intervalLabel: string;
  perks: string[];
  checkoutUrl?: string;
}

export interface ResolvedEventCard {
  id: string;
  title: string;
  date: string;
  time: string;
  venue: string;
  minPriceLabel: string;
  ticketCount: number;
  ticketSummary: string;
  linkedPackageSlug?: string;
}

export function resolveServiceItems(
  data: OmniGrowData,
  live?: PublicLiveModulesSnapshot,
  categoryFilter?: string
): ResolvedServiceCard[] {
  const country = data.settings.country;
  const fromServices = (data.services ?? [])
    .filter((s) => !s.archived && !s.isDraft && (s.fulfillmentKind === 'service' || !s.fulfillmentKind))
    .map((s) => ({
      id: s.id,
      name: s.name,
      description: s.description || '',
      category: s.category || 'Service',
      meta: [
        s.durationMinutes ? `${s.durationMinutes} min` : '',
        s.depositAmount > 0 ? `${formatMoney(s.depositAmount, country)} deposit` : '',
      ]
        .filter(Boolean)
        .join(' · '),
      price: s.price,
      priceLabel: formatMoney(s.price, country),
      photoUrl: s.photoUrl || '',
    }));

  const fromRes =
    fromServices.length > 0
      ? []
      : (data.reservationEngine?.config?.offerings ?? [])
          .filter((o) => o.active !== false)
          .map((o) => ({
            id: o.id,
            name: o.name,
            description: o.description || '',
            category: o.resourceKind || 'Booking',
            meta: o.durationMinutes >= 1440
              ? `${Math.round(o.durationMinutes / 1440)} night`
              : `${o.durationMinutes} min`,
            price: o.price,
            priceLabel: formatMoney(o.price, country),
            photoUrl: '',
          }));

  const fromLive =
    fromServices.length === 0 && fromRes.length === 0 && live?.services
      ? live.services
          .filter((s) => !s.fulfillmentKind || s.fulfillmentKind === 'service')
          .map((s) => ({
            id: s.id,
            name: s.name,
            description: s.description || '',
            category: 'Service',
            meta: [
              s.durationMinutes ? `${s.durationMinutes} min` : '',
              s.depositAmount && s.depositAmount > 0 ? `${formatMoney(s.depositAmount, country)} deposit` : '',
            ]
              .filter(Boolean)
              .join(' · '),
            price: s.price,
            priceLabel: formatMoney(s.price, country),
            photoUrl: s.photoUrl || '',
          }))
      : [];

  const merged = fromServices.length > 0 ? fromServices : fromRes.length > 0 ? fromRes : fromLive;
  const q = (categoryFilter ?? '').trim().toLowerCase();
  if (!q) return merged;
  return merged.filter((item) => item.category.toLowerCase().includes(q));
}

export function resolveProductItems(
  data: OmniGrowData,
  live?: PublicLiveModulesSnapshot,
  categoryFilter?: string
): ResolvedProductCard[] {
  const country = data.settings.country;
  const svcProducts = (data.services ?? [])
    .filter((s) => !s.archived && !s.isDraft && s.fulfillmentKind === 'product')
    .map((s) => ({
      id: s.id,
      name: s.name,
      description: s.description || '',
      category: s.category || 'Product',
      price: s.price,
      priceLabel: formatMoney(s.price, country),
      meta: typeof s.productStock === 'number' ? `${s.productStock} in stock` : s.productUnit || 'In stock',
      photoUrl: s.photoUrl || '',
    }));

  const catalogSource =
    data.billingEngine?.config?.catalog?.length
      ? data.billingEngine.config.catalog
      : live?.billingCatalog ?? [];

  const catalogProducts = catalogSource.map((c) => ({
    id: c.id,
    name: c.name,
    description: c.description || '',
    category: c.category || 'Catalog',
    price: c.unitPrice,
    priceLabel: formatMoney(c.unitPrice, country),
    meta: c.billingCycle ? c.billingCycle.replace(/_/g, ' ') : 'One-time',
    photoUrl: '',
  }));

  const seen = new Set<string>();
  const merged: ResolvedProductCard[] = [];
  for (const item of [...svcProducts, ...catalogProducts]) {
    const key = `${item.id}:${item.name.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
  }

  const q = (categoryFilter ?? '').trim().toLowerCase();
  if (!q) return merged;
  return merged.filter((item) => item.category.toLowerCase().includes(q));
}

export function resolveMembershipItems(
  data: OmniGrowData,
  live?: PublicLiveModulesSnapshot
): ResolvedMembershipCard[] {
  const country = data.settings.country;
  const tiers =
    data.membershipTiers && data.membershipTiers.length > 0
      ? data.membershipTiers
      : live?.membershipTiers ?? [];

  return tiers
    .filter((t) => t.active !== false)
    .map((t) => {
      const isAnnual = t.billingInterval === 'annual';
      const isLifetime = t.billingInterval === 'lifetime';
      const amount = isAnnual || isLifetime ? t.annualFee || t.monthlyFee : t.monthlyFee || t.annualFee;
      const intervalLabel = isLifetime ? 'one-time' : isAnnual ? 'per year' : 'per month';
      const perks: string[] = [];
      if (t.discountPercent && t.discountPercent > 0) perks.push(`${t.discountPercent}% member discount`);
      if (t.welcomePoints && t.welcomePoints > 0) perks.push(`${t.welcomePoints} welcome points`);
      if ((t as { autoIssueCertificate?: boolean }).autoIssueCertificate) perks.push('Digital member certificate');
      return {
        id: t.id,
        name: t.name,
        description: t.description || '',
        priceLabel: formatMoney(amount, country),
        intervalLabel,
        perks,
        checkoutUrl: t.checkoutUrl,
      };
    });
}

export function resolveEventItems(
  data: OmniGrowData,
  live?: PublicLiveModulesSnapshot,
  eventId?: string
): ResolvedEventCard[] {
  const country = data.settings.country;
  const fromLive: ResolvedEventCard[] = (live?.events ?? []).map((ev) => {
    const prices = ev.types.map((t) => t.price).filter((p) => Number.isFinite(p));
    const minPrice = prices.length > 0 ? Math.min(...prices) : 0;
    return {
      id: ev.id,
      title: ev.title,
      date: ev.date || '',
      time: ev.time || '',
      venue: ev.venue || '',
      minPriceLabel: minPrice > 0 ? `From ${formatMoney(minPrice, country)}` : 'Free entry',
      ticketCount: ev.types.length,
      ticketSummary: ev.types
        .slice(0, 3)
        .map((t) => `${t.name} (${t.price > 0 ? formatMoney(t.price, country) : 'Free'})`)
        .join(' · '),
      linkedPackageSlug: ev.linkedPackageSlug,
    };
  });

  const fromServices: ResolvedEventCard[] = (data.services ?? [])
    .filter((s) => !s.archived && !s.isDraft && s.fulfillmentKind === 'event')
    .map((s) => ({
      id: s.id,
      title: s.name,
      date: '',
      time: '',
      venue: s.eventVenue || s.eventZone || '',
      minPriceLabel: s.price > 0 ? formatMoney(s.price, country) : 'Free entry',
      ticketCount: 1,
      ticketSummary: s.description || 'Event ticket',
    }));

  const merged = fromLive.length > 0 ? fromLive : fromServices;
  if (eventId) {
    return merged.filter((e) => e.id === eventId);
  }
  return merged;
}

export function resolvePublicForms(
  slug: string,
  live?: PublicLiveModulesSnapshot
): PublicFormSummary[] {
  if (live?.publicForms && live.publicForms.length > 0) {
    return live.publicForms;
  }
  // Local fallback for offline / demo workspaces
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(`omnigrow_local_forms_${slug}`);
      if (raw) {
        const parsed = JSON.parse(raw) as { forms?: Array<Record<string, unknown>> };
        if (Array.isArray(parsed?.forms)) {
          return parsed.forms
            .filter((f) => f && f.id && f.title)
            .map((f) => ({
              id: String(f.id),
              title: String(f.title),
              description: typeof f.description === 'string' ? f.description : '',
              attachToBooking: Boolean(f.attachToBooking),
              fields: Array.isArray(f.fields)
                ? f.fields
                    .filter((fd): fd is Record<string, unknown> => Boolean(fd && typeof fd === 'object'))
                    .map((fd) => ({
                      id: String(fd.id ?? ''),
                      label: String(fd.label ?? ''),
                      type: String(fd.type ?? 'text'),
                      required: Boolean(fd.required),
                      options: Array.isArray(fd.options) ? fd.options.map(String) : undefined,
                      placeholder: typeof fd.placeholder === 'string' ? fd.placeholder : undefined,
                    }))
                    .filter((fd) => fd.id && fd.label)
                : [],
            }));
        }
      }
    } catch {
      // Ignore storage errors
    }
  }
  return [];
}

export function getModuleItemCount(
  type: SiteModuleWidgetType,
  data: OmniGrowData,
  live?: PublicLiveModulesSnapshot
): number | null {
  switch (type) {
    case 'services':
      return resolveServiceItems(data, live).length;
    case 'products':
      return resolveProductItems(data, live).length;
    case 'memberships':
      return resolveMembershipItems(data, live).length;
    case 'events':
      return resolveEventItems(data, live).length;
    case 'forms':
      return resolvePublicForms(data.settings.slug, live).length;
    default:
      return null;
  }
}
