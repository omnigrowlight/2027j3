import { COUNTRY_PROFILES, formatMoney } from '../data/countryConfig';
import {
  createDefaultSiteLaunch,
  getAllStarterThemes,
  getSectorCopyPack,
  getThemesForSector,
  resolveSectorCategory,
} from '../data/siteThemes';
import type { OmniGrowData } from '../types/omnigrow';
import type {
  StandaloneAssetEntry,
  StandaloneFileEntry,
} from '../types/onePageStandalone';
import {
  WP_FONT_PAIRINGS,
  WP_RADIUS_VALUES,
  computeSoftTint,
  decodeDataUrlToBytes,
  isRasterDataUrl,
  sanitizeCanvaEmbedUrl,
  sanitizeSafeImageUrl,
  type WpThemeVibeConfig,
} from '../types/wpVibe';
import { buildZipBlob, triggerBlobDownload, type ZipEntry } from './zipBuilder';
import {
  getResolvedSiteWidgets,
  getWidgetCatalogEntry,
  resolveEventItems,
  resolveMembershipItems,
  resolveProductItems,
  resolvePublicForms,
  resolveServiceItems,
  type PublicLiveModulesSnapshot,
} from './siteWidgets';
import { resolveGlanceItemsForTheme } from './wpThemeGenerator';

function htmlEscape(input: string | undefined | null): string {
  return String(input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeHex(hex: string | undefined, fallback: string): string {
  return hex && /^#[0-9a-fA-F]{6}$/.test(hex.trim()) ? hex.trim() : fallback;
}

function safeJsonForScript(obj: unknown): string {
  return JSON.stringify(obj, null, 2).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function extToMime(ext: string): string {
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'gif') return 'image/gif';
  return 'image/jpeg';
}

function sanitizeSlug(raw: string): string {
  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'omnigrow-site'
  );
}

function sanitizeExternalOrigin(raw?: string): string {
  const candidate = (raw ?? '').trim();
  if (!candidate) return '';
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.origin;
    }
  } catch {
    return '';
  }
  return '';
}

function normalizeWhatsappDigits(raw: string): string {
  return String(raw ?? '').replace(/\D+/g, '');
}

export interface StandaloneBundleResult {
  slug: string;
  folderName: string;
  files: StandaloneFileEntry[];
  binaryAssets: Array<{ path: string; bytes: Uint8Array; mimeType: string }>;
  apiAssets: StandaloneAssetEntry[];
}

export function generateStandaloneOnePageBundle(
  data: OmniGrowData,
  vibe: WpThemeVibeConfig,
  apiOrigin?: string,
  liveModules?: PublicLiveModulesSnapshot
): StandaloneBundleResult {
  const { settings } = data;
  const resolvedCategory =
    vibe.sectorCategory ??
    resolveSectorCategory(settings.sector, settings.sectorTemplateCategory);
  const siteCfg =
    data.siteLaunch ??
    createDefaultSiteLaunch(settings.slug, settings.sector, settings.country, resolvedCategory);
  const themes = getThemesForSector(settings.sector, resolvedCategory);
  const allThemes = getAllStarterThemes();
  const baseTheme =
    themes.find((t) => t.id === vibe.themeId) ??
    themes.find((t) => t.id === siteCfg.themeId) ??
    allThemes.find((t) => t.id === vibe.themeId) ??
    themes[0];
  const copy = getSectorCopyPack(
    settings.sector,
    resolvedCategory,
    settings.sectorTemplateTerminology
  );

  const safeSlug = sanitizeSlug(settings.slug || settings.businessName);
  const folderName = `${safeSlug}-onepage`;
  const currency = COUNTRY_PROFILES[settings.country]?.currencyCode || 'ZAR';
  const origin =
    sanitizeExternalOrigin(apiOrigin) ||
    (typeof window !== 'undefined' ? sanitizeExternalOrigin(window.location.origin) : '');
  const waDigits = normalizeWhatsappDigits(settings.whatsappNumber);
  const waBase = waDigits ? `https://wa.me/${waDigits}` : '';

  const accent = sanitizeHex(vibe.accentHex, baseTheme.accentHex);
  const accentText = sanitizeHex(vibe.accentTextHex, '#0D2621');
  const heroOverlay = sanitizeHex(vibe.heroOverlayHex, '#0B231E');
  const accentSoft = computeSoftTint(accent);
  const surface = sanitizeHex(vibe.surfaceHex, baseTheme.surfaceHex);
  const textHex = sanitizeHex(vibe.textHex, baseTheme.textHex);
  const safeCanvaEmbedUrl = sanitizeCanvaEmbedUrl(vibe.canvaEmbedUrl);
  const fonts = WP_FONT_PAIRINGS.find((f) => f.key === vibe.fontPairing) ?? WP_FONT_PAIRINGS[0];
  const radius = WP_RADIUS_VALUES[vibe.radius] ?? WP_RADIUS_VALUES.balanced;

  // Collect raster data-URI assets cleanly into assets/images/*
  const binaryAssets: Array<{ path: string; bytes: Uint8Array; mimeType: string }> = [];
  let assetCounter = 0;
  const resolveImage = (raw?: string | null, preferredName?: string): string => {
    const clean = sanitizeSafeImageUrl(raw);
    if (!clean) return '';
    if (!isRasterDataUrl(clean)) {
      // Relative app paths like /assets/... only work on the OmniGrow host unless prefixed
      if (clean.startsWith('/') && origin) {
        return `${origin}${clean}`;
      }
      return clean;
    }
    const decoded = decodeDataUrlToBytes(clean);
    if (!decoded) return '';
    assetCounter += 1;
    const fileName = `${(preferredName ?? `img-${assetCounter}`).replace(/[^a-z0-9-]/gi, '').toLowerCase()}.${decoded.ext}`;
    const relPath = `assets/images/${fileName}`;
    binaryAssets.push({ path: relPath, bytes: decoded.bytes, mimeType: extToMime(decoded.ext) });
    return relPath;
  };

  const logoSrc = resolveImage(vibe.logoUrl, 'logo');
  const heroSrc = resolveImage(vibe.heroImageUrl, 'hero');
  const aboutSrc = resolveImage(vibe.aboutImageUrl, 'about');
  const galleryItems = (vibe.galleryImages ?? [])
    .slice(0, 8)
    .map((g, idx) => ({
      url: resolveImage(g.url, `gallery-${idx + 1}`),
      caption: g.caption || '',
    }))
    .filter((g) => Boolean(g.url));

  const navHome = vibe.navLabels?.home || 'Home';
  const navOfferings = vibe.navLabels?.offerings || copy.navOfferingsLabel;
  const navShop = vibe.navLabels?.shop || copy.navShopLabel;
  const navContact = vibe.navLabels?.contact || copy.navContactLabel;

  const heroKicker = vibe.heroKicker || copy.badgeText;
  const heroHeading = vibe.heroHeading || baseTheme.heroHeading;
  const heroSubheading = vibe.heroSubheading || baseTheme.heroSubheading;
  const ctaLabel = vibe.ctaLabel || baseTheme.ctaLabel;
  const secondaryCtaLabel = vibe.secondaryCtaLabel || baseTheme.secondaryCtaLabel;
  const glanceTitle = vibe.glanceTitle || copy.glanceTitle;

  const glanceItems = resolveGlanceItemsForTheme(data, resolvedCategory, vibe).slice(0, 6);

  const trustItems = (vibe.trustItems && vibe.trustItems.length > 0 ? vibe.trustItems : copy.trustItems).slice(0, 3);
  const widgets = getResolvedSiteWidgets(data, vibe, liveModules);

  const hasWidget = (t: string) => widgets.some((w) => w.enabled && w.type === t);
  const dynamicNavLinksHtml = [
    `<a href="#top">${htmlEscape(navHome)}</a>`,
    hasWidget('services') ? `<a href="#offerings">${htmlEscape(navOfferings)}</a>` : '',
    hasWidget('products') ? `<a href="#products">${htmlEscape(navShop)}</a>` : '',
    hasWidget('memberships') ? `<a href="#memberships">Memberships</a>` : '',
    hasWidget('events') ? `<a href="#events">Events</a>` : '',
    hasWidget('about') ? `<a href="#about">About</a>` : '',
    hasWidget('enquiry') ? `<a href="#contact">${htmlEscape(navContact)}</a>` : '',
  ]
    .filter(Boolean)
    .join('\n        ');

  const checkoutUrl = origin ? `${origin}/#/checkout/${encodeURIComponent(safeSlug)}` : '';
  const intakeUrl = origin ? `${origin}/#/intake/${encodeURIComponent(safeSlug)}` : '';
  const portalUrl = origin
    ? `${origin}/#/portal/${settings.sector === 'school' ? 'parent' : 'customer'}?tenant=${encodeURIComponent(safeSlug)}`
    : '';

  const publicSiteApi = origin ? `${origin}/api/public/site/${encodeURIComponent(safeSlug)}` : '';

  const siteConfig = {
    mode: 'standalone-onepage',
    wordpressDependent: false,
    slug: safeSlug,
    businessName: settings.businessName,
    sector: settings.sector,
    sectorCategory: resolvedCategory,
    country: settings.country,
    currency,
    whatsappNumber: settings.whatsappNumber,
    whatsappUrl: waBase,
    contactEmail: vibe.contactEmail || settings.businessEmail || '',
    contactAddress: vibe.contactAddress || '',
    apiOrigin: origin,
    publicSiteApi,
    checkoutUrl,
    intakeUrl,
    portalUrl,
    theme: {
      accentHex: accent,
      surfaceHex: surface,
      textHex,
      fontPairing: vibe.fontPairing,
      radius: vibe.radius,
      heroLayout: vibe.heroLayout,
      buttonStyle: vibe.buttonStyle,
    },
    generatedAt: new Date().toISOString(),
  };

  const initialLetter = (settings.businessName || 'O').trim().charAt(0).toUpperCase() || 'O';
  const heroLayoutClass =
    vibe.heroLayout === 'centered'
      ? 'hero hero--centered'
      : vibe.heroLayout === 'editorial'
        ? 'hero hero--editorial'
        : 'hero hero--split';
  const primaryBtnClass = vibe.buttonStyle === 'outline' ? 'btn btn--outline' : 'btn btn--primary';

  const glanceRowsHtml = glanceItems
    .map(
      (item) => `
        <div class="glance-row">
          <div class="glance-info">
            <div class="glance-name">${htmlEscape(item.title)}</div>
            ${item.meta ? `<div class="glance-meta">${htmlEscape(item.meta)}</div>` : ''}
          </div>
          <div class="glance-price">${htmlEscape(item.price)}</div>
        </div>`
    )
    .join('');

  const renderedWidgetsHtml = widgets
    .filter((w) => w.enabled)
    .map((widget, wIdx) => {
      const def = getWidgetCatalogEntry(widget.type);
      const tintedClass = wIdx % 2 === 1 ? ' section--tinted' : '';
      const cols = widget.columns === 2 ? 2 : 3;
      const gridStyle = cols === 2 ? ' catalog-grid--2' : '';

      if (widget.type === 'trust') {
        if (trustItems.length === 0) return '';
        return `
    <section class="trust-strip">
      <div class="container trust-grid">
        ${trustItems
          .map(
            (t) => `
          <div class="trust-card">
            <h3>${htmlEscape(t.title)}</h3>
            <p>${htmlEscape(t.detail)}</p>
          </div>`
          )
          .join('')}
      </div>
    </section>`;
      }

      if (widget.type === 'about') {
        return `
    <section id="about" class="section${tintedClass}">
      <div class="container about-grid${aboutSrc ? '' : ' about-grid--single'}">
        <div class="about-copy">
          <span class="kicker">${htmlEscape(copy.sectorLabel)}</span>
          <h2>${htmlEscape(widget.heading || vibe.aboutHeading || copy.aboutHeading)}</h2>
          <p>${htmlEscape(vibe.aboutBody || copy.aboutBody)}</p>
          ${
            portalUrl
              ? `<a class="text-link" href="${htmlEscape(portalUrl)}" target="_blank" rel="noopener">Open customer portal →</a>`
              : ''
          }
        </div>
        ${
          aboutSrc
            ? `<div class="media-frame"><img src="${htmlEscape(aboutSrc)}" alt="${htmlEscape(settings.businessName)}" loading="lazy" /></div>`
            : ''
        }
      </div>
    </section>`;
      }

      if (widget.type === 'gallery') {
        if (galleryItems.length === 0) return '';
        return `
    <section id="gallery" class="section${tintedClass}">
      <div class="container">
        <div class="section-head">
          <h2>${htmlEscape(widget.heading || vibe.galleryHeading || copy.galleryHeading)}</h2>
        </div>
        <div class="gallery-grid">
          ${galleryItems
            .slice(0, widget.limit ?? 6)
            .map(
              (g) => `
            <figure class="gallery-card">
              <img src="${htmlEscape(g.url)}" alt="${htmlEscape(g.caption || settings.businessName)}" loading="lazy" />
              ${g.caption ? `<figcaption>${htmlEscape(g.caption)}</figcaption>` : ''}
            </figure>`
            )
            .join('')}
        </div>
      </div>
    </section>`;
      }

      if (widget.type === 'services') {
        const items = resolveServiceItems(data, liveModules, widget.categoryFilter).slice(0, widget.limit ?? 6);
        const cta = widget.ctaLabel || 'Book now';
        return `
    <section id="offerings" class="section${tintedClass}" data-live-widget="services" data-limit="${widget.limit ?? 6}" data-category="${htmlEscape(widget.categoryFilter || '')}" data-cta="${htmlEscape(cta)}">
      <div class="container">
        <div class="section-head">
          <span class="kicker">Services</span>
          <h2>${htmlEscape(widget.heading || def.defaultHeading)}</h2>
          <p>${htmlEscape(widget.subheading ?? def.defaultSubheading)}</p>
        </div>
        <div class="catalog-grid${gridStyle}" data-live-grid="services">
          ${items
            .map((item) => {
              const img = resolveImage(item.photoUrl, `svc-${sanitizeSlug(item.id).slice(0, 12)}`);
              return `
            <article class="catalog-card">
              ${img ? `<div class="catalog-media"><img src="${htmlEscape(img)}" alt="${htmlEscape(item.name)}" loading="lazy" /></div>` : ''}
              <div class="catalog-body">
                <span class="catalog-cat">${htmlEscape(item.meta || item.category)}</span>
                <h3>${htmlEscape(item.name)}</h3>
                ${item.description ? `<p class="catalog-desc">${htmlEscape(item.description)}</p>` : ''}
                <div class="catalog-foot">
                  <span class="catalog-price">${htmlEscape(item.priceLabel)}</span>
                  <button type="button" class="btn btn--sm btn--soft" data-select-item="${htmlEscape(item.name)}">
                    ${htmlEscape(cta)}
                  </button>
                </div>
              </div>
            </article>`;
            })
            .join('')}
        </div>
      </div>
    </section>`;
      }

      if (widget.type === 'products') {
        const items = resolveProductItems(data, liveModules, widget.categoryFilter).slice(0, widget.limit ?? 6);
        const cta = widget.ctaLabel || 'Order item';
        return `
    <section id="products" class="section${tintedClass}" data-live-widget="products" data-limit="${widget.limit ?? 6}" data-category="${htmlEscape(widget.categoryFilter || '')}" data-cta="${htmlEscape(cta)}">
      <div class="container">
        <div class="section-head">
          <span class="kicker">Products</span>
          <h2>${htmlEscape(widget.heading || def.defaultHeading)}</h2>
          <p>${htmlEscape(widget.subheading ?? def.defaultSubheading)}</p>
        </div>
        <div class="catalog-grid${gridStyle}" data-live-grid="products">
          ${items
            .map((item) => {
              const img = resolveImage(item.photoUrl, `prod-${sanitizeSlug(item.id).slice(0, 12)}`);
              return `
            <article class="catalog-card">
              ${img ? `<div class="catalog-media"><img src="${htmlEscape(img)}" alt="${htmlEscape(item.name)}" loading="lazy" /></div>` : ''}
              <div class="catalog-body">
                <span class="catalog-cat">${htmlEscape(item.category)}${item.meta ? ` · ${htmlEscape(item.meta)}` : ''}</span>
                <h3>${htmlEscape(item.name)}</h3>
                ${item.description ? `<p class="catalog-desc">${htmlEscape(item.description)}</p>` : ''}
                <div class="catalog-foot">
                  <span class="catalog-price">${htmlEscape(item.priceLabel)}</span>
                  <button type="button" class="btn btn--sm btn--soft" data-select-item="${htmlEscape(item.name)}">
                    ${htmlEscape(cta)}
                  </button>
                </div>
              </div>
            </article>`;
            })
            .join('')}
        </div>
      </div>
    </section>`;
      }

      if (widget.type === 'memberships') {
        const items = resolveMembershipItems(data, liveModules).slice(0, widget.limit ?? 4);
        const cta = widget.ctaLabel || 'Join plan';
        return `
    <section id="memberships" class="section${tintedClass}" data-live-widget="memberships" data-limit="${widget.limit ?? 4}" data-cta="${htmlEscape(cta)}">
      <div class="container">
        <div class="section-head">
          <span class="kicker">Memberships</span>
          <h2>${htmlEscape(widget.heading || def.defaultHeading)}</h2>
          <p>${htmlEscape(widget.subheading ?? def.defaultSubheading)}</p>
        </div>
        <div class="catalog-grid${gridStyle}" data-live-grid="memberships">
          ${items
            .map(
              (tier) => `
            <article class="catalog-card plan-card">
              <div class="catalog-body">
                <span class="catalog-cat">${htmlEscape(tier.intervalLabel)}</span>
                <h3>${htmlEscape(tier.name)}</h3>
                <div class="plan-price">${htmlEscape(tier.priceLabel)} <span>/ ${htmlEscape(tier.intervalLabel)}</span></div>
                ${tier.description ? `<p class="catalog-desc">${htmlEscape(tier.description)}</p>` : ''}
                ${
                  tier.perks.length > 0
                    ? `<ul class="plan-perks">${tier.perks.map((pk) => `<li>${htmlEscape(pk)}</li>`).join('')}</ul>`
                    : ''
                }
                <div class="catalog-foot">
                  ${
                    tier.checkoutUrl
                      ? `<a class="${primaryBtnClass} btn--sm btn--full" href="${htmlEscape(tier.checkoutUrl)}" target="_blank" rel="noopener">${htmlEscape(cta)}</a>`
                      : `<button type="button" class="${primaryBtnClass} btn--sm btn--full" data-select-item="${htmlEscape(`Membership: ${tier.name}`)}">${htmlEscape(cta)}</button>`
                  }
                </div>
              </div>
            </article>`
            )
            .join('')}
        </div>
      </div>
    </section>`;
      }

      if (widget.type === 'events') {
        const items = resolveEventItems(data, liveModules, widget.eventId).slice(0, widget.limit ?? 4);
        const cta = widget.ctaLabel || 'Get tickets';
        return `
    <section id="events" class="section${tintedClass}" data-live-widget="events" data-limit="${widget.limit ?? 4}" data-event-id="${htmlEscape(widget.eventId || '')}" data-cta="${htmlEscape(cta)}">
      <div class="container">
        <div class="section-head">
          <span class="kicker">Events</span>
          <h2>${htmlEscape(widget.heading || def.defaultHeading)}</h2>
          <p>${htmlEscape(widget.subheading ?? def.defaultSubheading)}</p>
        </div>
        <div class="catalog-grid${gridStyle}" data-live-grid="events">
          ${items
            .map((ev) => {
              const formUrl = origin ? `${origin}/#/form/${encodeURIComponent(safeSlug)}/${encodeURIComponent(ev.id)}` : '';
              return `
            <article class="catalog-card">
              <div class="catalog-body">
                <span class="catalog-cat">${htmlEscape([ev.date, ev.time].filter(Boolean).join(' · ') || 'Upcoming Event')}</span>
                <h3>${htmlEscape(ev.title)}</h3>
                ${ev.venue ? `<p class="catalog-desc">${htmlEscape(ev.venue)}</p>` : ''}
                ${ev.ticketSummary ? `<p class="catalog-desc">${htmlEscape(ev.ticketSummary)}</p>` : ''}
                <div class="catalog-foot">
                  <span class="catalog-price">${htmlEscape(ev.minPriceLabel)}</span>
                  ${
                    formUrl
                      ? `<a class="btn btn--sm btn--soft" href="${htmlEscape(formUrl)}" target="_blank" rel="noopener">${htmlEscape(cta)}</a>`
                      : `<button type="button" class="btn btn--sm btn--soft" data-select-item="${htmlEscape(`Event: ${ev.title}`)}">${htmlEscape(cta)}</button>`
                  }
                </div>
              </div>
            </article>`;
            })
            .join('')}
        </div>
      </div>
    </section>`;
      }

      if (widget.type === 'forms') {
        const forms = resolvePublicForms(settings.slug, liveModules);
        const chosen = (widget.formId ? forms.find((f) => f.id === widget.formId) : undefined) ?? forms[0];
        if (!chosen) return '';
        const submitEndpoint = origin
          ? `${origin}/api/public-form/${encodeURIComponent(safeSlug)}/${encodeURIComponent(chosen.id)}`
          : '';
        return `
    <section id="form-${htmlEscape(sanitizeSlug(chosen.id))}" class="section${tintedClass}">
      <div class="container contact-grid">
        <div class="contact-copy">
          <span class="kicker">Form</span>
          <h2>${htmlEscape(widget.heading || chosen.title)}</h2>
          <p>${htmlEscape(widget.subheading || 'Submit your details straight into our team inbox.')}</p>
        </div>
        <form class="enquiry-card widget-form" data-public-form-id="${htmlEscape(chosen.id)}" data-form-endpoint="${htmlEscape(submitEndpoint)}">
          <label>
            <span>Full name *</span>
            <input type="text" name="name" required placeholder="Your full name" />
          </label>
          <label>
            <span>WhatsApp / Phone *</span>
            <input type="tel" name="phone" required placeholder="+27 82 555 0100" />
          </label>
          ${chosen.fields
            .map((fd) => {
              const req = fd.required ? ' required' : '';
              const reqMark = fd.required ? ' *' : '';
              if (fd.type === 'textarea') {
                return `<label><span>${htmlEscape(fd.label)}${reqMark}</span><textarea name="field_${htmlEscape(fd.id)}" rows="3"${req}></textarea></label>`;
              }
              if (fd.type === 'select' && Array.isArray(fd.options) && fd.options.length > 0) {
                return `<label><span>${htmlEscape(fd.label)}${reqMark}</span><select name="field_${htmlEscape(fd.id)}"${req}><option value="">Choose…</option>${fd.options.map((opt) => `<option value="${htmlEscape(opt)}">${htmlEscape(opt)}</option>`).join('')}</select></label>`;
              }
              const inputType = fd.type === 'email' ? 'email' : fd.type === 'number' ? 'number' : fd.type === 'date' ? 'date' : 'text';
              return `<label><span>${htmlEscape(fd.label)}${reqMark}</span><input type="${inputType}" name="field_${htmlEscape(fd.id)}"${req} /></label>`;
            })
            .join('')}
          <label class="consent-row">
            <input type="checkbox" name="consent" required />
            <span>I consent to ${htmlEscape(settings.businessName)} processing these details to respond to my request.</span>
          </label>
          <button type="submit" class="${primaryBtnClass} btn--full">
            ${htmlEscape(widget.ctaLabel || 'Submit form')}
          </button>
          <p class="form-status" role="status" aria-live="polite"></p>
        </form>
      </div>
    </section>`;
      }

      if (widget.type === 'enquiry') {
        return `
    <section id="contact" class="section${tintedClass}">
      <div class="container contact-grid">
        <div class="contact-copy">
          <span class="kicker">Direct booking &amp; enquiry</span>
          <h2>${htmlEscape(widget.heading || vibe.enquiryHeading || `Book or enquire with ${settings.businessName}`)}</h2>
          <p>${htmlEscape(widget.subheading || vibe.enquirySubheading || 'Send your request straight to our team. We reply quickly on WhatsApp or email.')}</p>
          <ul class="contact-meta">
            ${settings.whatsappNumber ? `<li><strong>WhatsApp:</strong> ${htmlEscape(settings.whatsappNumber)}</li>` : ''}
            ${siteConfig.contactEmail ? `<li><strong>Email:</strong> ${htmlEscape(siteConfig.contactEmail)}</li>` : ''}
            ${siteConfig.contactAddress ? `<li><strong>Location:</strong> ${htmlEscape(siteConfig.contactAddress)}</li>` : ''}
          </ul>
          <div class="contact-actions">
            ${checkoutUrl ? `<a class="${primaryBtnClass}" href="${htmlEscape(checkoutUrl)}" target="_blank" rel="noopener">${htmlEscape(ctaLabel)}</a>` : ''}
            ${portalUrl ? `<a class="btn btn--outline" href="${htmlEscape(portalUrl)}" target="_blank" rel="noopener">My bookings &amp; receipts</a>` : ''}
          </div>
        </div>
        <form id="enquiry-form" class="enquiry-card">
          <label>
            <span>Full name</span>
            <input type="text" name="fullName" required placeholder="e.g. Thandi Nkosi" />
          </label>
          <label>
            <span>WhatsApp / Phone</span>
            <input type="tel" name="phone" required placeholder="+27 82 555 0100" />
          </label>
          <label>
            <span>Email (optional)</span>
            <input type="email" name="email" placeholder="you@example.com" />
          </label>
          <label>
            <span>Service / package</span>
            <input type="text" name="serviceName" id="selected-service" placeholder="Select above or type your request" />
          </label>
          <label>
            <span>Preferred date</span>
            <input type="date" name="preferredDate" />
          </label>
          <label>
            <span>Notes</span>
            <textarea name="notes" rows="3" placeholder="Tell us what you need…"></textarea>
          </label>
          <button type="submit" class="${primaryBtnClass} btn--full" id="enquiry-submit">
            ${htmlEscape(widget.ctaLabel || 'Send booking request')}
          </button>
          <p class="form-status" id="form-status" role="status" aria-live="polite"></p>
        </form>
      </div>
    </section>`;
      }

      return '';
    })
    .join('');

  const whatsappBarHtml =
    vibe.showWhatsappBar && waBase
      ? `
    <a class="wa-float" href="${htmlEscape(waBase)}" target="_blank" rel="noopener" aria-label="Chat on WhatsApp">
      <span>WhatsApp us</span>
    </a>`
      : '';

  const indexHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${htmlEscape(settings.businessName)} — ${htmlEscape(heroHeading)}</title>
  <meta name="description" content="${htmlEscape(heroSubheading)}" />
  <meta name="theme-color" content="${htmlEscape(accent)}" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?${fonts.googleFontsQuery}&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="./styles.css" />
</head>
<body>
  <header class="site-header">
    <div class="container header-inner">
      <a class="brand" href="#top">
        ${
          logoSrc
            ? `<img class="brand-logo" src="${htmlEscape(logoSrc)}" alt="${htmlEscape(settings.businessName)}" />`
            : `<span class="brand-mark" aria-hidden="true">${htmlEscape(initialLetter)}</span>`
        }
        <span class="brand-name">${htmlEscape(settings.businessName)}</span>
      </a>
      <button type="button" class="nav-toggle" id="nav-toggle" aria-expanded="false" aria-label="Toggle menu">
        Menu
      </button>
      <nav class="site-nav" id="site-nav">
        ${dynamicNavLinksHtml}
        <a class="btn btn--sm ${vibe.buttonStyle === 'outline' ? 'btn--outline' : 'btn--primary'}" href="${htmlEscape(checkoutUrl || '#contact')}"${checkoutUrl ? ' target="_blank" rel="noopener"' : ''}>
          ${htmlEscape(ctaLabel)}
        </a>
      </nav>
    </div>
  </header>

  <main id="top">
    ${
      vibe.heroLayout === 'fullbleed'
        ? `
    <section class="hero hero--fullbleed">
      ${heroSrc ? `<img class="hero-bg" src="${htmlEscape(heroSrc)}" alt="${htmlEscape(heroHeading)}" />` : ''}
      <div class="hero-scrim" aria-hidden="true"></div>
      <div class="container hero-fullbleed-inner">
        <p class="hero-kicker-gold">${htmlEscape(heroKicker)}</p>
        <h1>${htmlEscape(heroHeading)}</h1>
        <p class="hero-sub hero-sub--light">${htmlEscape(heroSubheading)}</p>
        <div class="hero-actions hero-actions--fullbleed">
          <a class="btn btn--accent" href="${htmlEscape(checkoutUrl || '#contact')}"${checkoutUrl ? ' target="_blank" rel="noopener"' : ''}>
            ${htmlEscape(ctaLabel)}
          </a>
          ${vibe.heroPromoNote ? `<span class="hero-promo">${htmlEscape(vibe.heroPromoNote)}</span>` : ''}
        </div>
      </div>
    </section>
    ${
      vibe.showGlanceCard && glanceItems.length > 0
        ? `
    <section class="section glance-band">
      <div class="container">
        <div class="hero-card glance-card--wide">
          <div class="glance-head">${htmlEscape(glanceTitle)}</div>
          <div class="glance-list">${glanceRowsHtml}</div>
          ${intakeUrl ? `<a class="text-link glance-link" href="${htmlEscape(intakeUrl)}" target="_blank" rel="noopener">Full booking form →</a>` : ''}
        </div>
      </div>
    </section>`
        : ''
    }`
        : `
    <section class="${heroLayoutClass}">
      <div class="container hero-inner">
        <div class="hero-copy">
          <span class="badge">${htmlEscape(heroKicker)}</span>
          <h1>${htmlEscape(heroHeading)}</h1>
          <p class="hero-sub">${htmlEscape(heroSubheading)}</p>
          <div class="hero-actions">
            <a class="${primaryBtnClass}" href="${htmlEscape(checkoutUrl || '#contact')}"${checkoutUrl ? ' target="_blank" rel="noopener"' : ''}>
              ${htmlEscape(ctaLabel)}
            </a>
            <a class="btn btn--outline" href="${vibe.showShopSection ? '#offerings' : '#contact'}">
              ${htmlEscape(secondaryCtaLabel)}
            </a>
          </div>
          ${vibe.heroPromoNote ? `<p class="hero-promo-inline">${htmlEscape(vibe.heroPromoNote)}</p>` : ''}
        </div>
        ${
          vibe.showGlanceCard && glanceItems.length > 0
            ? `
        <aside class="hero-card">
          ${heroSrc ? `<div class="hero-media"><img src="${htmlEscape(heroSrc)}" alt="${htmlEscape(settings.businessName)}" /></div>` : ''}
          <div class="glance-head">${htmlEscape(glanceTitle)}</div>
          <div class="glance-list">${glanceRowsHtml}</div>
          ${intakeUrl ? `<a class="text-link glance-link" href="${htmlEscape(intakeUrl)}" target="_blank" rel="noopener">Full booking form →</a>` : ''}
        </aside>`
            : heroSrc
              ? `<div class="hero-media-solo"><img src="${htmlEscape(heroSrc)}" alt="${htmlEscape(settings.businessName)}" /></div>`
              : ''
        }
      </div>
    </section>`
    }

    ${
      safeCanvaEmbedUrl && (vibe.showCanvaFlyerSection ?? true)
        ? `
    <section id="flyer" class="section">
      <div class="container">
        <div class="section-head">
          <span class="kicker">Event flyer &amp; programme</span>
          <h2>${htmlEscape(vibe.canvaDesignTitle || 'Official Flyer & Details')}</h2>
        </div>
        <div class="canva-frame">
          <iframe src="${htmlEscape(safeCanvaEmbedUrl)}" title="${htmlEscape(vibe.canvaDesignTitle || 'Canva event flyer')}" loading="lazy" sandbox="allow-scripts allow-same-origin allow-popups"></iframe>
        </div>
      </div>
    </section>`
        : ''
    }

    ${renderedWidgetsHtml}
  </main>

  <footer class="site-footer">
    <div class="container footer-inner">
      <div>
        <strong>${htmlEscape(settings.businessName)}</strong>
        <p>${htmlEscape(vibe.footerTagline || copy.badgeText)}</p>
      </div>
      <div class="footer-links">
        ${portalUrl ? `<a href="${htmlEscape(portalUrl)}" target="_blank" rel="noopener">Customer Portal</a>` : ''}
        ${intakeUrl ? `<a href="${htmlEscape(intakeUrl)}" target="_blank" rel="noopener">Intake Form</a>` : ''}
        ${waBase ? `<a href="${htmlEscape(waBase)}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
      </div>
    </div>
  </footer>

  ${whatsappBarHtml}

  <script id="omnigrow-site-config" type="application/json">${safeJsonForScript(siteConfig)}</script>
  <script src="./app.js" defer></script>
</body>
</html>
`;

  const stylesCss = `:root {
  --accent: ${accent};
  --accent-ink: ${accentText};
  --hero-overlay: ${heroOverlay};
  --accent-soft: ${accentSoft};
  --surface: ${surface};
  --ink: ${textHex};
  --muted: #526071;
  --line: #e4e7ec;
  --card-radius: ${radius.cardPx}px;
  --btn-radius: ${radius.btnPx}px;
  --font-display: ${fonts.displayCss};
  --font-body: ${fonts.bodyCss};
}

*, *::before, *::after { box-sizing: border-box; }
html { scroll-behavior: smooth; }
body {
  margin: 0;
  font-family: var(--font-body);
  color: var(--ink);
  background: #ffffff;
  line-height: 1.55;
  -webkit-font-smoothing: antialiased;
}
img { max-width: 100%; display: block; }
a { color: inherit; }

.container {
  width: min(1120px, calc(100% - 2rem));
  margin: 0 auto;
}

.site-header {
  position: sticky;
  top: 0;
  z-index: 40;
  background: rgba(255, 255, 255, 0.94);
  backdrop-filter: blur(10px);
  border-bottom: 1px solid var(--line);
}
.header-inner {
  min-height: 68px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
}
.brand {
  display: inline-flex;
  align-items: center;
  gap: 0.65rem;
  text-decoration: none;
  font-family: var(--font-display);
  font-weight: 700;
  font-size: 1rem;
}
.brand-mark {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  background: var(--accent);
  color: #fff;
  display: grid;
  place-items: center;
  font-size: 0.95rem;
}
.brand-logo {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  object-fit: cover;
}
.nav-toggle {
  display: none;
  border: 1px solid var(--line);
  background: #fff;
  border-radius: 8px;
  padding: 0.45rem 0.75rem;
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
}
.site-nav {
  display: flex;
  align-items: center;
  gap: 1.25rem;
  font-size: 0.88rem;
  font-weight: 500;
}
.site-nav a:not(.btn) {
  text-decoration: none;
  color: var(--muted);
}
.site-nav a:not(.btn):hover { color: var(--ink); }

.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  padding: 0.72rem 1.25rem;
  border-radius: var(--btn-radius);
  font-size: 0.9rem;
  font-weight: 600;
  text-decoration: none;
  cursor: pointer;
  border: 1px solid transparent;
  transition: transform 0.12s ease, opacity 0.12s ease, background 0.12s ease;
}
.btn:hover { transform: translateY(-1px); }
.btn--primary { background: var(--accent); color: #ffffff; }
.btn--outline { background: #ffffff; color: var(--ink); border-color: var(--line); }
.btn--outline:hover { border-color: var(--accent); color: var(--accent); }
.btn--soft { background: var(--accent-soft); color: var(--accent); }
.btn--sm { padding: 0.46rem 0.9rem; font-size: 0.82rem; }
.btn--full { width: 100%; }

.badge, .kicker {
  display: inline-block;
  padding: 0.3rem 0.72rem;
  border-radius: 999px;
  background: var(--accent-soft);
  color: var(--accent);
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.hero {
  background: var(--surface);
  padding: clamp(2.8rem, 6vw, 5rem) 0;
  border-bottom: 1px solid var(--line);
}
.hero-inner {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(0, 0.9fr);
  gap: clamp(1.5rem, 4vw, 3.5rem);
  align-items: center;
}
.hero--centered .hero-inner {
  grid-template-columns: 1fr;
  text-align: center;
  max-width: 780px;
}
.hero--centered .hero-actions { justify-content: center; }
.hero h1 {
  font-family: var(--font-display);
  font-size: clamp(2.1rem, 4.4vw, 3.4rem);
  line-height: 1.08;
  letter-spacing: -0.025em;
  margin: 0.9rem 0 1rem;
}
.hero-sub {
  color: var(--muted);
  font-size: clamp(1rem, 1.4vw, 1.12rem);
  max-width: 56ch;
  margin: 0;
}
.hero--centered .hero-sub { margin: 0 auto; }
.hero-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  margin-top: 1.6rem;
}
.hero-card {
  background: #ffffff;
  border: 1px solid var(--line);
  border-radius: var(--card-radius);
  padding: 1.25rem;
  box-shadow: 0 10px 30px rgba(15, 23, 42, 0.05);
}
.hero-media, .hero-media-solo, .media-frame {
  border-radius: calc(var(--card-radius) - 2px);
  overflow: hidden;
  background: var(--accent-soft);
}
.hero-media { margin-bottom: 1rem; aspect-ratio: 16 / 9; }
.hero-media img, .hero-media-solo img, .media-frame img {
  width: 100%; height: 100%; object-fit: cover;
}
.hero-media-solo { aspect-ratio: 4 / 3; }
.glance-head {
  font-weight: 700;
  font-size: 0.92rem;
  padding-bottom: 0.75rem;
  border-bottom: 1px solid var(--line);
}
.glance-list { display: grid; }
.glance-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
  padding: 0.75rem 0;
  border-bottom: 1px solid #f1f5f9;
}
.glance-row:last-child { border-bottom: none; }
.glance-name { font-weight: 600; font-size: 0.9rem; }
.glance-meta { font-size: 0.78rem; color: var(--muted); }
.glance-price {
  font-weight: 700;
  color: var(--accent);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.glance-link { margin-top: 0.75rem; display: inline-block; }

.btn--accent {
  background: var(--accent);
  color: var(--accent-ink);
  border-color: var(--accent);
}
.hero--fullbleed {
  position: relative;
  overflow: hidden;
  background: var(--hero-overlay);
  color: #ffffff;
  padding: clamp(4rem, 10vw, 7rem) 0;
  border-bottom: none;
}
.hero-bg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  opacity: 0.56;
}
.hero-scrim {
  position: absolute;
  inset: 0;
  background: linear-gradient(100deg, rgba(10, 24, 20, 0.9) 0%, rgba(10, 24, 20, 0.68) 55%, rgba(10, 24, 20, 0.42) 100%);
}
.hero-fullbleed-inner {
  position: relative;
  z-index: 2;
  max-width: 660px;
  margin-left: 0;
}
.hero-kicker-gold {
  margin: 0;
  font-size: 0.85rem;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--accent);
}
.hero--fullbleed h1 {
  color: #ffffff;
  font-size: clamp(2.4rem, 5.4vw, 4.25rem);
  line-height: 1.03;
}
.hero-sub--light { color: rgba(255, 255, 255, 0.88); }
.hero-actions--fullbleed { align-items: center; }
.hero-promo {
  font-size: 0.88rem;
  color: rgba(255, 255, 255, 0.88);
  font-weight: 500;
}
.hero-promo-inline {
  margin: 0.85rem 0 0;
  font-size: 0.85rem;
  color: var(--muted);
  font-weight: 500;
}
.glance-band { padding-top: 2rem; padding-bottom: 2rem; }
.glance-card--wide { max-width: 820px; }
.canva-frame {
  position: relative;
  width: 100%;
  aspect-ratio: 16 / 9;
  border-radius: var(--card-radius);
  overflow: hidden;
  border: 1px solid var(--line);
  background: #f8fafc;
}
.canva-frame iframe {
  width: 100%;
  height: 100%;
  border: 0;
}

.text-link {
  color: var(--accent);
  font-weight: 600;
  font-size: 0.88rem;
  text-decoration: none;
}
.text-link:hover { text-decoration: underline; }

.trust-strip {
  background: #ffffff;
  border-bottom: 1px solid var(--line);
  padding: 1.5rem 0;
}
.trust-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 1.25rem;
}
.trust-card h3 { margin: 0 0 0.25rem; font-size: 0.92rem; }
.trust-card p { margin: 0; font-size: 0.82rem; color: var(--muted); }

.section { padding: clamp(2.8rem, 5vw, 4.5rem) 0; }
.section--tinted { background: var(--surface); border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); }
.section-head { margin-bottom: 1.8rem; max-width: 62ch; }
.section-head h2, .about-copy h2, .contact-copy h2 {
  font-family: var(--font-display);
  font-size: clamp(1.6rem, 3vw, 2.25rem);
  margin: 0.4rem 0 0.6rem;
  line-height: 1.15;
}
.section-head p, .about-copy p, .contact-copy p { color: var(--muted); margin: 0; }

.catalog-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 1.15rem;
}
.catalog-card {
  border: 1px solid var(--line);
  border-radius: var(--card-radius);
  overflow: hidden;
  background: #fff;
  display: flex;
  flex-direction: column;
}
.catalog-media { aspect-ratio: 4 / 3; background: var(--accent-soft); }
.catalog-media img { width: 100%; height: 100%; object-fit: cover; }
.catalog-body { padding: 1rem; display: flex; flex-direction: column; gap: 0.35rem; flex: 1; }
.catalog-cat { font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted); }
.catalog-body h3 { margin: 0; font-size: 1rem; }
.catalog-foot { margin-top: auto; padding-top: 0.75rem; display: flex; justify-content: space-between; align-items: center; }
.catalog-price { font-weight: 700; color: var(--ink); font-variant-numeric: tabular-nums; }

.about-grid, .contact-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: clamp(1.5rem, 4vw, 3rem);
  align-items: start;
}
.about-grid--single { grid-template-columns: 1fr; max-width: 720px; }
.contact-meta { list-style: none; padding: 0; margin: 1.25rem 0; display: grid; gap: 0.45rem; font-size: 0.9rem; color: var(--muted); }
.contact-actions { display: flex; flex-wrap: wrap; gap: 0.75rem; margin-top: 1.25rem; }

.gallery-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 1rem;
}
.gallery-card { margin: 0; background: #fff; border: 1px solid var(--line); border-radius: var(--card-radius); overflow: hidden; }
.gallery-card img { width: 100%; aspect-ratio: 4 / 3; object-fit: cover; }
.gallery-card figcaption { padding: 0.65rem 0.8rem; font-size: 0.8rem; color: var(--muted); }

.enquiry-card {
  background: #fff;
  border: 1px solid var(--line);
  border-radius: var(--card-radius);
  padding: 1.35rem;
  display: grid;
  gap: 0.85rem;
}
.enquiry-card label { display: grid; gap: 0.3rem; font-size: 0.82rem; font-weight: 600; }
.enquiry-card input, .enquiry-card textarea {
  width: 100%;
  padding: 0.65rem 0.8rem;
  border: 1px solid var(--line);
  border-radius: 8px;
  font: inherit;
  font-weight: 400;
  color: var(--ink);
}
.enquiry-card input:focus, .enquiry-card textarea:focus {
  outline: none;
  border-color: var(--accent);
}
.catalog-grid--2 { grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); }
.catalog-desc { margin: 0; font-size: 0.82rem; color: var(--muted); }
.plan-price { font-size: 1.35rem; font-weight: 800; color: var(--accent); font-variant-numeric: tabular-nums; }
.plan-price span { font-size: 0.8rem; font-weight: 500; color: var(--muted); }
.plan-perks { margin: 0.35rem 0 0; padding-left: 1.15rem; font-size: 0.82rem; color: var(--muted); display: grid; gap: 0.25rem; }
.enquiry-card select {
  width: 100%;
  padding: 0.65rem 0.8rem;
  border: 1px solid var(--line);
  border-radius: 8px;
  font: inherit;
  color: var(--ink);
  background: #fff;
}
.consent-row {
  display: flex !important;
  align-items: flex-start;
  gap: 0.5rem;
  font-weight: 400 !important;
  color: var(--muted);
  font-size: 0.78rem !important;
}
.consent-row input[type="checkbox"] { width: auto; margin-top: 0.15rem; }
.form-status { margin: 0; font-size: 0.82rem; color: var(--accent); min-height: 1.1em; }

.site-footer {
  padding: 2rem 0;
  border-top: 1px solid var(--line);
  background: #fff;
  font-size: 0.84rem;
}
.footer-inner {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
}
.footer-inner p { margin: 0.2rem 0 0; color: var(--muted); }
.footer-links { display: flex; flex-wrap: wrap; gap: 1rem; color: var(--muted); }
.footer-links a { text-decoration: none; }
.footer-links a:hover { color: var(--ink); }

.wa-float {
  position: fixed;
  right: 1rem;
  bottom: 1rem;
  z-index: 45;
  padding: 0.72rem 1.15rem;
  border-radius: 999px;
  background: #16a34a;
  color: #ffffff;
  text-decoration: none;
  font-size: 0.85rem;
  font-weight: 700;
  box-shadow: 0 8px 24px rgba(22, 163, 74, 0.35);
}

@media (max-width: 820px) {
  .hero-inner, .about-grid, .contact-grid, .trust-grid { grid-template-columns: 1fr; }
  .nav-toggle { display: inline-flex; }
  .site-nav {
    display: none;
    position: absolute;
    top: 100%;
    left: 0;
    right: 0;
    background: #fff;
    border-bottom: 1px solid var(--line);
    padding: 1rem;
    flex-direction: column;
    align-items: stretch;
  }
  .site-nav.is-open { display: flex; }
}
`;

  const appJs = `(function () {
  var cfgEl = document.getElementById('omnigrow-site-config');
  var cfg = {};
  try {
    cfg = cfgEl ? JSON.parse(cfgEl.textContent || '{}') : {};
  } catch (e) {
    cfg = {};
  }

  // Mobile nav toggle
  var toggle = document.getElementById('nav-toggle');
  var nav = document.getElementById('site-nav');
  if (toggle && nav) {
    toggle.addEventListener('click', function () {
      var open = nav.classList.toggle('is-open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    nav.querySelectorAll('a').forEach(function (link) {
      link.addEventListener('click', function () {
        nav.classList.remove('is-open');
        toggle.setAttribute('aria-expanded', 'false');
      });
    });
  }

  // Catalog "Select" buttons pre-fill the enquiry form
  var serviceInput = document.getElementById('selected-service');
  document.addEventListener('click', function (ev) {
    var btn = ev.target && ev.target.closest ? ev.target.closest('[data-select-item]') : null;
    if (!btn) return;
    var name = btn.getAttribute('data-select-item') || '';
    if (serviceInput && name) {
      serviceInput.value = name;
      var contact = document.getElementById('contact');
      if (contact) contact.scrollIntoView({ behavior: 'smooth' });
      setTimeout(function () { serviceInput.focus(); }, 300);
    }
  });

  // Safe live module hydration from OmniGrow public API (updates Services, Products, Memberships, Events in DOM)
  var money = function (amt) {
    var n = Number(amt) || 0;
    var prefix = cfg.currency === 'UGX' ? 'UGX ' : cfg.currency === 'USD' ? '$' : 'R';
    return prefix + Math.round(n).toLocaleString();
  };
  var makeEl = function (tag, cls, text) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined && text !== null) el.textContent = String(text);
    return el;
  };
  if (cfg.publicSiteApi && typeof fetch === 'function') {
    fetch(cfg.publicSiteApi, { mode: 'cors' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (payload) {
        if (!payload || typeof payload !== 'object') return;
        document.documentElement.setAttribute('data-omnigrow-synced', 'true');

        document.querySelectorAll('[data-live-widget="services"]').forEach(function (sec) {
          var grid = sec.querySelector('[data-live-grid="services"]');
          var limit = Number(sec.getAttribute('data-limit')) || 6;
          var cta = sec.getAttribute('data-cta') || 'Book now';
          var list = (Array.isArray(payload.services) ? payload.services : [])
            .filter(function (s) { return !s.fulfillmentKind || s.fulfillmentKind === 'service'; })
            .slice(0, limit);
          if (!grid || list.length === 0) return;
          grid.textContent = '';
          list.forEach(function (s) {
            var card = makeEl('article', 'catalog-card');
            var body = makeEl('div', 'catalog-body');
            var meta = [s.durationMinutes ? s.durationMinutes + ' min' : '', s.depositAmount > 0 ? money(s.depositAmount) + ' deposit' : ''].filter(Boolean).join(' · ');
            body.appendChild(makeEl('span', 'catalog-cat', meta || 'Service'));
            body.appendChild(makeEl('h3', '', s.name));
            if (s.description) body.appendChild(makeEl('p', 'catalog-desc', s.description));
            var foot = makeEl('div', 'catalog-foot');
            foot.appendChild(makeEl('span', 'catalog-price', money(s.price)));
            var btn = makeEl('button', 'btn btn--sm btn--soft', cta);
            btn.type = 'button';
            btn.setAttribute('data-select-item', s.name);
            foot.appendChild(btn);
            body.appendChild(foot);
            card.appendChild(body);
            grid.appendChild(card);
          });
        });

        document.querySelectorAll('[data-live-widget="products"]').forEach(function (sec) {
          var grid = sec.querySelector('[data-live-grid="products"]');
          var limit = Number(sec.getAttribute('data-limit')) || 6;
          var cta = sec.getAttribute('data-cta') || 'Order item';
          var svcProds = (Array.isArray(payload.services) ? payload.services : [])
            .filter(function (s) { return s.fulfillmentKind === 'product'; })
            .map(function (s) { return { name: s.name, category: 'Product', description: s.description || '', price: s.price }; });
          var catProds = (Array.isArray(payload.billingCatalog) ? payload.billingCatalog : [])
            .map(function (c) { return { name: c.name, category: c.category || 'Catalog', description: c.description || '', price: c.unitPrice }; });
          var list = svcProds.concat(catProds).slice(0, limit);
          if (!grid || list.length === 0) return;
          grid.textContent = '';
          list.forEach(function (p) {
            var card = makeEl('article', 'catalog-card');
            var body = makeEl('div', 'catalog-body');
            body.appendChild(makeEl('span', 'catalog-cat', p.category));
            body.appendChild(makeEl('h3', '', p.name));
            if (p.description) body.appendChild(makeEl('p', 'catalog-desc', p.description));
            var foot = makeEl('div', 'catalog-foot');
            foot.appendChild(makeEl('span', 'catalog-price', money(p.price)));
            var btn = makeEl('button', 'btn btn--sm btn--soft', cta);
            btn.type = 'button';
            btn.setAttribute('data-select-item', p.name);
            foot.appendChild(btn);
            body.appendChild(foot);
            card.appendChild(body);
            grid.appendChild(card);
          });
        });

        document.querySelectorAll('[data-live-widget="memberships"]').forEach(function (sec) {
          var grid = sec.querySelector('[data-live-grid="memberships"]');
          var limit = Number(sec.getAttribute('data-limit')) || 4;
          var cta = sec.getAttribute('data-cta') || 'Join plan';
          var list = (Array.isArray(payload.membershipTiers) ? payload.membershipTiers : []).slice(0, limit);
          if (!grid || list.length === 0) return;
          grid.textContent = '';
          list.forEach(function (t) {
            var isAnn = t.billingInterval === 'annual';
            var isLife = t.billingInterval === 'lifetime';
            var amt = isAnn || isLife ? (t.annualFee || t.monthlyFee) : (t.monthlyFee || t.annualFee);
            var iv = isLife ? 'one-time' : isAnn ? 'per year' : 'per month';
            var card = makeEl('article', 'catalog-card plan-card');
            var body = makeEl('div', 'catalog-body');
            body.appendChild(makeEl('span', 'catalog-cat', iv));
            body.appendChild(makeEl('h3', '', t.name));
            var price = makeEl('div', 'plan-price', money(amt) + ' ');
            price.appendChild(makeEl('span', '', '/ ' + iv));
            body.appendChild(price);
            if (t.description) body.appendChild(makeEl('p', 'catalog-desc', t.description));
            var foot = makeEl('div', 'catalog-foot');
            var btn = makeEl('button', 'btn btn--primary btn--sm btn--full', cta);
            btn.type = 'button';
            btn.setAttribute('data-select-item', 'Membership: ' + t.name);
            foot.appendChild(btn);
            body.appendChild(foot);
            card.appendChild(body);
            grid.appendChild(card);
          });
        });

        document.querySelectorAll('[data-live-widget="events"]').forEach(function (sec) {
          var grid = sec.querySelector('[data-live-grid="events"]');
          var limit = Number(sec.getAttribute('data-limit')) || 4;
          var evFilter = sec.getAttribute('data-event-id') || '';
          var cta = sec.getAttribute('data-cta') || 'Get tickets';
          var list = (Array.isArray(payload.events) ? payload.events : [])
            .filter(function (e) { return !evFilter || e.id === evFilter; })
            .slice(0, limit);
          if (!grid || list.length === 0) return;
          grid.textContent = '';
          list.forEach(function (e) {
            var prices = (Array.isArray(e.types) ? e.types : []).map(function (t) { return Number(t.price) || 0; });
            var minP = prices.length ? Math.min.apply(null, prices) : 0;
            var card = makeEl('article', 'catalog-card');
            var body = makeEl('div', 'catalog-body');
            body.appendChild(makeEl('span', 'catalog-cat', [e.date, e.time].filter(Boolean).join(' · ') || 'Upcoming Event'));
            body.appendChild(makeEl('h3', '', e.title));
            if (e.venue) body.appendChild(makeEl('p', 'catalog-desc', e.venue));
            var foot = makeEl('div', 'catalog-foot');
            foot.appendChild(makeEl('span', 'catalog-price', minP > 0 ? 'From ' + money(minP) : 'Free entry'));
            var a = makeEl('a', 'btn btn--sm btn--soft', cta);
            a.href = (cfg.apiOrigin || '') + '/#/form/' + encodeURIComponent(cfg.slug || '') + '/' + encodeURIComponent(e.id);
            a.target = '_blank';
            a.rel = 'noopener';
            foot.appendChild(a);
            body.appendChild(foot);
            card.appendChild(body);
            grid.appendChild(card);
          });
        });
      })
      .catch(function () { /* Keep static snapshot visible offline */ });
  }

  // Embedded published Custom Forms wired straight to /api/public-form/:slug/:formId
  document.querySelectorAll('form.widget-form').forEach(function (wf) {
    var statusOut = wf.querySelector('.form-status');
    var endpoint = wf.getAttribute('data-form-endpoint') || '';
    wf.addEventListener('submit', function (ev) {
      ev.preventDefault();
      if (!endpoint) {
        if (statusOut) statusOut.textContent = 'Form endpoint is not configured for this export.';
        return;
      }
      var fd = new FormData(wf);
      var answers = {};
      fd.forEach(function (val, key) {
        if (key.indexOf('field_') === 0) answers[key.slice(6)] = String(val || '');
      });
      if (statusOut) statusOut.textContent = 'Submitting…';
      fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: String(fd.get('name') || '').trim(),
          phone: String(fd.get('phone') || '').trim(),
          consent: fd.get('consent') === 'on' || Boolean(fd.get('consent')),
          answers: answers,
        }),
      })
        .then(function (r) {
          return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, d: d }; });
        })
        .then(function (res) {
          if (res.ok) {
            wf.reset();
            if (statusOut) statusOut.textContent = 'Thank you! Your submission has been received.';
          } else {
            if (statusOut) statusOut.textContent = (res.d && res.d.error) || 'Could not submit form. Please try again.';
          }
        })
        .catch(function () {
          if (statusOut) statusOut.textContent = 'Network error — please try again shortly.';
        });
    });
  });

  // Enquiry / booking submission wired to OmniGrow checkout API with WhatsApp fallback
  var form = document.getElementById('enquiry-form');
  var statusEl = document.getElementById('form-status');
  var submitBtn = document.getElementById('enquiry-submit');
  if (form && statusEl) {
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var fd = new FormData(form);
      var fullName = String(fd.get('fullName') || '').trim();
      var phone = String(fd.get('phone') || '').trim();
      var email = String(fd.get('email') || '').trim();
      var serviceName = String(fd.get('serviceName') || '').trim();
      var preferredDate = String(fd.get('preferredDate') || '').trim();
      var notes = String(fd.get('notes') || '').trim();

      if (!fullName || !phone) {
        statusEl.textContent = 'Please enter your name and WhatsApp/phone number.';
        return;
      }

      if (submitBtn) submitBtn.disabled = true;
      statusEl.textContent = 'Sending request…';

      var waText = [
        'Hi ' + (cfg.businessName || 'team') + ',',
        'Name: ' + fullName,
        'Phone: ' + phone,
        serviceName ? 'Request: ' + serviceName : '',
        preferredDate ? 'Preferred date: ' + preferredDate : '',
        notes ? 'Notes: ' + notes : '',
      ].filter(Boolean).join('\\n');

      var openWhatsAppFallback = function (msg) {
        statusEl.textContent = msg;
        if (cfg.whatsappUrl) {
          var a = document.createElement('a');
          a.href = cfg.whatsappUrl + '?text=' + encodeURIComponent(waText);
          a.target = '_blank';
          a.rel = 'noopener';
          a.textContent = ' Send via WhatsApp →';
          a.style.marginLeft = '6px';
          a.style.fontWeight = '700';
          statusEl.appendChild(a);
        }
      };

      if (cfg.apiOrigin && cfg.slug) {
        fetch(cfg.apiOrigin + '/api/public/checkout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            slug: cfg.slug,
            fullName: fullName,
            phone: phone,
            email: email || undefined,
            notes: [serviceName ? 'Item: ' + serviceName : '', notes].filter(Boolean).join(' · '),
            preferredDate: preferredDate || undefined,
            paymentMethod: 'enquiry',
          }),
        })
          .then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, d: d }; });
          })
          .then(function (res) {
            if (res.ok) {
              form.reset();
              statusEl.textContent = 'Request received! We will confirm shortly.';
            } else {
              openWhatsAppFallback(res.d && res.d.error ? res.d.error : 'Could not reach booking API.');
            }
          })
          .catch(function () {
            openWhatsAppFallback('Saved locally — tap to confirm on WhatsApp:');
          })
          .finally(function () {
            if (submitBtn) submitBtn.disabled = false;
          });
      } else {
        openWhatsAppFallback('Ready to send:');
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }
})();
`;

  const htaccess = `# OmniGrow Standalone One-Page Site (Zero WordPress / Zero Database)
Options -Indexes
DirectoryIndex index.html

<IfModule mod_headers.c>
  Header set X-Content-Type-Options "nosniff"
  Header set X-Frame-Options "SAMEORIGIN"
  Header set Referrer-Policy "strict-origin-when-cross-origin"
</IfModule>

<IfModule mod_deflate.c>
  AddOutputFilterByType DEFLATE text/html text/css application/javascript application/json
</IfModule>

<IfModule mod_expires.c>
  ExpiresActive On
  ExpiresByType text/css "access plus 7 days"
  ExpiresByType application/javascript "access plus 7 days"
  ExpiresByType image/jpeg "access plus 30 days"
  ExpiresByType image/png "access plus 30 days"
  ExpiresByType image/webp "access plus 30 days"
</IfModule>
`;

  const readme = `OmniGrow Standalone One-Page Site — Enhance Blank Website Install
================================================================

This package has ZERO WordPress dependency, ZERO PHP requirement, and ZERO database setup.
Install it directly on any Enhance subdomain or custom domain:

1. In Enhance, click "New website" -> choose "Blank website" (do NOT choose WordPress).
2. Assign your subdomain (e.g. ${safeSlug}.omnigrow365.com) or custom domain (e.g. book.yourdomain.com) and enable SSL.
3. Open File Manager -> public_html/ (or upload via SFTP) and extract all files from this ZIP directly inside public_html/:
   - index.html
   - styles.css
   - app.js
   - site.config.json
   - .htaccess
   - assets/images/* (if you uploaded custom images)

Live OmniGrow API links included in site.config.json:
- Public site API: ${publicSiteApi || '(set apiOrigin when exporting)'}
- Checkout link:   ${checkoutUrl || '(not set)'}
- Intake link:     ${intakeUrl || '(not set)'}
- Customer portal: ${portalUrl || '(not set)'}
`;

  const files: StandaloneFileEntry[] = [
    {
      path: 'index.html',
      label: 'index.html',
      role: 'Standalone responsive one-page HTML (no WordPress)',
      content: indexHtml,
    },
    {
      path: 'styles.css',
      label: 'styles.css',
      role: 'Theme colors, fonts, radius, and mobile layout',
      content: stylesCss,
    },
    {
      path: 'app.js',
      label: 'app.js',
      role: 'Menu, item selection, live API sync & WhatsApp fallback',
      content: appJs,
    },
    {
      path: 'site.config.json',
      label: 'site.config.json',
      role: 'Tenant slug, API links, and theme metadata',
      content: JSON.stringify(siteConfig, null, 2),
    },
    {
      path: '.htaccess',
      label: '.htaccess',
      role: 'Security headers, compression & caching for LiteSpeed/Apache',
      content: htaccess,
    },
    {
      path: 'README-DEPLOY.txt',
      label: 'README-DEPLOY.txt',
      role: '3-step Enhance Blank Website install guide',
      content: readme,
    },
  ];

  const apiAssets: StandaloneAssetEntry[] = binaryAssets.map((a) => ({
    path: a.path,
    base64: bytesToBase64(a.bytes),
    mimeType: a.mimeType,
  }));

  return { slug: safeSlug, folderName, files, binaryAssets, apiAssets };
}

export async function downloadStandaloneOnePageZip(
  data: OmniGrowData,
  vibe: WpThemeVibeConfig,
  apiOrigin?: string,
  liveModules?: PublicLiveModulesSnapshot
): Promise<string> {
  const bundle = generateStandaloneOnePageBundle(data, vibe, apiOrigin, liveModules);
  const entries: ZipEntry[] = [
    ...bundle.files.map((f) => ({ path: f.path, content: f.content })),
    ...bundle.binaryAssets.map((a) => ({ path: a.path, content: a.bytes })),
  ];
  const blob = buildZipBlob(entries);
  const filename = `${bundle.folderName}.zip`;
  triggerBlobDownload(blob, filename);
  return filename;
}
