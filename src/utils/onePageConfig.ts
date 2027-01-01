import type {
  CountryCode,
  OnePagePortalAddOn,
  OnePagePortalConfig,
  OnePagePortalFaq,
  OnePagePortalMediaItem,
  Sector,
} from '../types/omnigrow';

const STORAGE_PREFIX = 'omnigrow_onepage_config_v1_';

export interface ResolvedOnePageConfig {
  headline: string;
  subtitle: string;
  heroBgColor: string;
  accentColor: string;
  heroImageUrl: string;
  heroVideoUrl: string;
  promoVideoUrl: string;
  galleryImages: OnePagePortalMediaItem[];
  addOns: OnePagePortalAddOn[];
  timeSlots: string[];
  showDatePicker: boolean;
  showWhatsappReminder: boolean;
  whatsappReminderLabel: string;
  promoHint: string;
  ctaLabel: string;
  trustNote: string;
  faqs: OnePagePortalFaq[];
}

export interface EmbeddedVideoInfo {
  type: 'youtube' | 'vimeo' | 'direct';
  src: string;
  backgroundSrc: string;
}

export function isSafeMediaUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return true;
  if (/^data:image\/(png|jpe?g|webp|gif|svg\+xml);base64,/i.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function parseEmbedVideoUrl(rawUrl: string | undefined | null): EmbeddedVideoInfo | null {
  if (!rawUrl) return null;
  const url = rawUrl.trim();
  if (!url) return null;

  // YouTube
  const ytMatch = url.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/i
  );
  if (ytMatch) {
    const id = ytMatch[1];
    return {
      type: 'youtube',
      src: `https://www.youtube.com/embed/${id}?rel=0&modestbranding=1`,
      backgroundSrc: `https://www.youtube.com/embed/${id}?autoplay=1&mute=1&loop=1&playlist=${id}&controls=0&showinfo=0&rel=0&playsinline=1&modestbranding=1`,
    };
  }

  // Vimeo
  const vimeoMatch = url.match(/vimeo\.com\/(?:video\/)?(\d+)/i);
  if (vimeoMatch) {
    const id = vimeoMatch[1];
    return {
      type: 'vimeo',
      src: `https://player.vimeo.com/video/${id}?title=0&byline=0&portrait=0`,
      backgroundSrc: `https://player.vimeo.com/video/${id}?background=1&autoplay=1&loop=1&muted=1&byline=0&title=0`,
    };
  }

  // Direct MP4 / WebM / OGG video link
  if (/^https?:\/\//i.test(url) && /\.(mp4|webm|ogg)(\?.*)?$/i.test(url)) {
    return {
      type: 'direct',
      src: url,
      backgroundSrc: url,
    };
  }

  return null;
}

export function buildDefaultOnePageConfig(params: {
  businessName: string;
  sector?: Sector | string;
  country?: CountryCode;
  isSalon?: boolean;
}): ResolvedOnePageConfig {
  const name = params.businessName?.trim() || 'Our Business';
  const sector = String(params.sector || '').toLowerCase();
  const isHospitalityOrRental =
    sector.includes('hospitality') ||
    sector.includes('rental') ||
    sector.includes('property') ||
    sector.includes('stay') ||
    sector.includes('estate');

  if (params.isSalon) {
    return {
      headline: 'Your next appointment, booked in minutes',
      subtitle: `${name} · No account needed`,
      heroBgColor: '#111827',
      accentColor: '#111827',
      heroImageUrl: '',
      heroVideoUrl: '',
      promoVideoUrl: '',
      galleryImages: [],
      addOns: [],
      timeSlots: ['09:00', '11:00', '14:00'],
      showDatePicker: true,
      showWhatsappReminder: true,
      whatsappReminderLabel: 'Send me reminders on WhatsApp',
      promoHint: 'try WELCOME10',
      ctaLabel: 'Pay {amount} and book',
      trustNote: 'Free rescheduling up to 24 hours before your appointment.',
      faqs: [
        {
          id: 'faq-after-book',
          question: 'What happens after I book?',
          answer: 'Your confirmation and arrival details are sent to you right away.',
        },
      ],
    };
  }

  if (isHospitalityOrRental) {
    return {
      headline: 'A quiet stay, booked in minutes',
      subtitle: `${name} · No account needed`,
      heroBgColor: '#111827',
      accentColor: '#111827',
      heroImageUrl: '',
      heroVideoUrl: '',
      promoVideoUrl: '',
      galleryImages: [],
      addOns: [{ id: 'addon-breakfast', label: 'Add Breakfast', price: params.country === 'UG' ? 35000 : 150 }],
      timeSlots: ['09:00', '11:00', '14:00'],
      showDatePicker: true,
      showWhatsappReminder: true,
      whatsappReminderLabel: 'Send me reminders on WhatsApp',
      promoHint: 'try WELCOME10',
      ctaLabel: 'Pay {amount} and book',
      trustNote: 'Free cancellation up to 48 hours before check-in.',
      faqs: [
        {
          id: 'faq-after-book',
          question: 'What happens after I book?',
          answer: 'Arrival details are sent to you.',
        },
      ],
    };
  }

  return {
    headline: 'Reserve or order in minutes',
    subtitle: `${name} · No account needed`,
    heroBgColor: '#111827',
    accentColor: '#111827',
    heroImageUrl: '',
    heroVideoUrl: '',
    promoVideoUrl: '',
    galleryImages: [],
    addOns: [],
    timeSlots: ['09:00', '11:00', '14:00'],
    showDatePicker: true,
    showWhatsappReminder: true,
    whatsappReminderLabel: 'Send me reminders on WhatsApp',
    promoHint: 'try WELCOME10',
    ctaLabel: 'Pay {amount} and book',
    trustNote: 'Instant order reference sent straight to you after confirming.',
    faqs: [
      {
        id: 'faq-after-book',
        question: 'What happens after I book?',
        answer: 'Confirmation and next steps are sent to you straight away.',
      },
    ],
  };
}

export function loadLocalOnePageConfig(slug: string): OnePagePortalConfig | null {
  if (!slug) return null;
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${slug.toLowerCase()}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as OnePagePortalConfig) : null;
  } catch {
    return null;
  }
}

export function saveLocalOnePageConfig(slug: string, config: OnePagePortalConfig): void {
  if (!slug) return;
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${slug.toLowerCase()}`, JSON.stringify(config));
  } catch {
    // Storage quota full (e.g. very large uploaded image) — silently ignore; in-memory state still updates.
  }
}

export function clearLocalOnePageConfig(slug: string): void {
  if (!slug) return;
  try {
    window.localStorage.removeItem(`${STORAGE_PREFIX}${slug.toLowerCase()}`);
  } catch {
    // Ignore
  }
}

export function resolveOnePageConfig(
  defaults: ResolvedOnePageConfig,
  serverConfig?: OnePagePortalConfig | null,
  localConfig?: OnePagePortalConfig | null
): ResolvedOnePageConfig {
  const merged: OnePagePortalConfig = {
    ...(serverConfig ?? {}),
    ...(localConfig ?? {}),
  };

  return {
    headline: typeof merged.headline === 'string' && merged.headline.trim() ? merged.headline : defaults.headline,
    subtitle: typeof merged.subtitle === 'string' && merged.subtitle.trim() ? merged.subtitle : defaults.subtitle,
    heroBgColor:
      typeof merged.heroBgColor === 'string' && /^#[0-9a-f]{3,8}$/i.test(merged.heroBgColor.trim())
        ? merged.heroBgColor.trim()
        : defaults.heroBgColor,
    accentColor:
      typeof merged.accentColor === 'string' && /^#[0-9a-f]{3,8}$/i.test(merged.accentColor.trim())
        ? merged.accentColor.trim()
        : defaults.accentColor,
    heroImageUrl: typeof merged.heroImageUrl === 'string' ? merged.heroImageUrl.trim() : defaults.heroImageUrl,
    heroVideoUrl: typeof merged.heroVideoUrl === 'string' ? merged.heroVideoUrl.trim() : defaults.heroVideoUrl,
    promoVideoUrl: typeof merged.promoVideoUrl === 'string' ? merged.promoVideoUrl.trim() : defaults.promoVideoUrl,
    galleryImages: Array.isArray(merged.galleryImages) ? merged.galleryImages : defaults.galleryImages,
    addOns: Array.isArray(merged.addOns) ? merged.addOns : defaults.addOns,
    timeSlots: Array.isArray(merged.timeSlots) ? merged.timeSlots : defaults.timeSlots,
    showDatePicker: typeof merged.showDatePicker === 'boolean' ? merged.showDatePicker : defaults.showDatePicker,
    showWhatsappReminder:
      typeof merged.showWhatsappReminder === 'boolean' ? merged.showWhatsappReminder : defaults.showWhatsappReminder,
    whatsappReminderLabel:
      typeof merged.whatsappReminderLabel === 'string' && merged.whatsappReminderLabel.trim()
        ? merged.whatsappReminderLabel
        : defaults.whatsappReminderLabel,
    promoHint: typeof merged.promoHint === 'string' ? merged.promoHint : defaults.promoHint,
    ctaLabel: typeof merged.ctaLabel === 'string' && merged.ctaLabel.trim() ? merged.ctaLabel : defaults.ctaLabel,
    trustNote: typeof merged.trustNote === 'string' ? merged.trustNote : defaults.trustNote,
    faqs: Array.isArray(merged.faqs) ? merged.faqs : defaults.faqs,
  };
}

export function formatOnePageCta(template: string, amountText: string): string {
  const clean = (template || 'Pay {amount} and book').trim();
  if (clean.includes('{amount}')) {
    return clean.replace('{amount}', amountText);
  }
  return `${clean} · ${amountText}`;
}
