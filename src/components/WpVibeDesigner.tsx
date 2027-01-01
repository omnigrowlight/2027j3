import { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Blocks,
  CalendarDays,
  Check,
  Crown,
  ExternalLink,
  EyeOff,
  FileSpreadsheet,
  FileText,
  GripVertical,
  Image as ImageIcon,
  Monitor,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  ShoppingBag,
  Shuffle,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  UploadCloud,
  X,
} from 'lucide-react';
import { formatMoney } from '../data/countryConfig';
import { OCCASION_PRESETS, type OccasionPreset } from '../data/occasionPresets';
import {
  getSectorCopyPack,
  getThemesForSector,
  resolveSectorCategory,
  type StarterTheme,
} from '../data/siteThemes';
import { CanvaGraphicsPanel } from './CanvaGraphicsPanel';
import {
  SECTOR_TEMPLATE_CATEGORIES,
  type SectorTemplateCategory,
} from '../types/sectorTemplates';
import type { OmniGrowData, WorkspaceTab } from '../types/omnigrow';
import {
  WP_FONT_PAIRINGS,
  WP_RADIUS_VALUES,
  WP_VIBE_PRESETS,
  compressImageFileToDataUrl,
  computeSoftTint,
  isRasterDataUrl,
  sanitizeCanvaEmbedUrl,
  sanitizeSafeImageUrl,
  type SiteModuleWidgetType,
  type SiteWidgetInstance,
  type WpFontPairingKey,
  type WpHeroLayout,
  type WpRadiusVibe,
  type WpThemeVibeConfig,
  type WpVibePreset,
} from '../types/wpVibe';
import {
  SITE_WIDGET_CATALOG,
  createWidgetInstance,
  getResolvedSiteWidgets,
  getWidgetCatalogEntry,
  getWidgetSetupTarget,
  resolveEventItems,
  resolveMembershipItems,
  resolveProductItems,
  resolvePublicForms,
  resolveServiceItems,
  type PublicLiveModulesSnapshot,
} from '../utils/siteWidgets';
import {
  buildDefaultWpVibe,
  resolveGlanceItemsForTheme,
  resolveShopItemsForTheme,
} from '../utils/wpThemeGenerator';
import {
  SiteWidgetsPalette,
  WIDGET_DRAG_MOVE_MIME,
  WIDGET_DRAG_NEW_MIME,
} from './SiteWidgetsPalette';

interface WpVibeDesignerProps {
  data: OmniGrowData;
  vibe: WpThemeVibeConfig;
  liveModules?: PublicLiveModulesSnapshot;
  onChange: (next: WpThemeVibeConfig) => void;
  onReset: () => void;
  onGoToPush: () => void;
  onNavigate?: (tab: WorkspaceTab) => void;
  onNotify?: (msg: string) => void;
}

type DesignerTab = 'widgets' | 'style' | 'content' | 'images';

const ACCENT_SWATCHES = ['#0F5C4D', '#6B4423', '#1D4ED8', '#BE123C', '#B45309', '#111827', '#6D28D9'];

interface ImageFieldControlProps {
  label: string;
  hint?: string;
  value: string;
  onChange: (val: string) => void;
  damImages: Array<{ id: string; title: string; url: string }>;
  onError: (msg: string) => void;
}

function ImageFieldControl({
  label,
  hint,
  value,
  onChange,
  damImages,
  onError,
}: ImageFieldControlProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const safePreview = sanitizeSafeImageUrl(value);
  const isData = Boolean(safePreview && isRasterDataUrl(safePreview));

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 1200, 0.82);
      onChange(dataUrl);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not load image.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-3 border border-[#E4E7EC] rounded-lg space-y-2 bg-[#FBFDFE]">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold text-[#0F172A]">{label}</p>
          {hint && <p className="text-[10px] text-[#64748B]">{hint}</p>}
        </div>
        {safePreview && (
          <button
            type="button"
            onClick={() => onChange('')}
            className="text-[10px] text-rose-600 hover:underline inline-flex items-center gap-0.5 cursor-pointer shrink-0"
          >
            <X className="w-3 h-3" />
            Remove
          </button>
        )}
      </div>

      {safePreview && (
        <div className="relative rounded-md overflow-hidden border border-[#E4E7EC] bg-white">
          <img
            src={safePreview}
            alt={label}
            className="w-full h-24 object-cover block"
          />
          {isData && (
            <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-[#0F172A]/75 text-white text-[9px] font-medium">
              Bundled in ZIP
            </span>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        <input
          type="file"
          ref={fileRef}
          accept="image/png,image/jpeg,image/webp,image/gif"
          onChange={handleFile}
          className="hidden"
        />
        <button
          type="button"
          disabled={busy}
          onClick={() => fileRef.current?.click()}
          className="px-2.5 py-1.5 text-[11px] font-medium text-[#0F5C4D] bg-[#EAF3F1] hover:bg-[#DCECE8] rounded-md inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
        >
          <Upload className="w-3 h-3" />
          {busy ? 'Resizing…' : 'Upload photo'}
        </button>

        {damImages.length > 0 && (
          <select
            value=""
            onChange={(e) => {
              if (e.target.value) onChange(e.target.value);
            }}
            className="h-7 px-2 text-[11px] border border-[#E4E7EC] rounded-md bg-white max-w-[160px]"
          >
            <option value="">Pick from Vault…</option>
            {damImages.map((img) => (
              <option key={img.id} value={img.url}>
                {img.title}
              </option>
            ))}
          </select>
        )}
      </div>

      <input
        type="url"
        value={isData ? '' : value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={isData ? 'Uploaded image active (paste https:// URL to replace)' : 'Or paste https:// image URL'}
        className="w-full h-8 px-2.5 text-[11px] border border-[#E4E7EC] rounded-md bg-white focus:outline-none focus:border-[#0F5C4D]"
      />
    </div>
  );
}

export function WpVibeDesigner({
  data,
  vibe,
  liveModules,
  onChange,
  onReset,
  onGoToPush,
  onNavigate,
  onNotify,
}: WpVibeDesignerProps) {
  const { settings } = data;
  const [designerTab, setDesignerTab] = useState<DesignerTab>('widgets');
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [imgError, setImgError] = useState<string | null>(null);
  const [isDraggingWidget, setIsDraggingWidget] = useState(false);
  const [canvasDropIdx, setCanvasDropIdx] = useState<number | null>(null);
  const galleryFileRef = useRef<HTMLInputElement | null>(null);

  const resolvedCategory =
    vibe.sectorCategory ?? resolveSectorCategory(settings.sector, settings.sectorTemplateCategory);
  const sectorThemes = useMemo(
    () => getThemesForSector(settings.sector, resolvedCategory),
    [settings.sector, resolvedCategory]
  );
  const activeTheme: StarterTheme =
    sectorThemes.find((t) => t.id === vibe.themeId) ?? sectorThemes[0];
  const copy = useMemo(
    () => getSectorCopyPack(settings.sector, resolvedCategory, settings.sectorTemplateTerminology),
    [settings.sector, resolvedCategory, settings.sectorTemplateTerminology]
  );

  const activeFont =
    WP_FONT_PAIRINGS.find((f) => f.key === vibe.fontPairing) ?? WP_FONT_PAIRINGS[0];
  const radiusDef = WP_RADIUS_VALUES[vibe.radius];
  const softTint = computeSoftTint(vibe.accentHex);

  const host =
    data.siteLaunch?.domainMode === 'vanity_domain'
      ? data.siteLaunch.selectedDomain
      : data.siteLaunch?.freeSubdomain || `${settings.slug}.omnigrow365.com`;

  const damImages = useMemo(
    () =>
      (data.damAssets ?? [])
        .filter((a) => a.previewDataUrl && sanitizeSafeImageUrl(a.previewDataUrl))
        .map((a) => ({
          id: a.id,
          title: a.title,
          url: a.previewDataUrl as string,
        })),
    [data.damAssets]
  );

  const navLabels = {
    home: vibe.navLabels?.home ?? 'Home',
    offerings: vibe.navLabels?.offerings ?? copy.navOfferingsLabel,
    shop: vibe.navLabels?.shop ?? copy.navShopLabel,
    contact: vibe.navLabels?.contact ?? copy.navContactLabel,
  };

  const glanceItems = resolveGlanceItemsForTheme(data, resolvedCategory, vibe);
  const shopItems = resolveShopItemsForTheme(data, activeTheme, vibe);
  const trustItems =
    vibe.trustItems && vibe.trustItems.length === 3 ? vibe.trustItems : copy.trustItems;
  const galleryImages = vibe.galleryImages ?? [];

  const widgets = useMemo(
    () => getResolvedSiteWidgets(data, vibe, liveModules),
    [data, vibe, liveModules]
  );

  const handleWidgetsChange = (nextWidgets: SiteWidgetInstance[]) => {
    onChange({
      ...vibe,
      widgets: nextWidgets,
    });
  };

  const handleCanvasDrop = (e: React.DragEvent, targetIdx: number) => {
    e.preventDefault();
    setCanvasDropIdx(null);
    setIsDraggingWidget(false);
    const newType = e.dataTransfer.getData(WIDGET_DRAG_NEW_MIME) as SiteModuleWidgetType;
    if (newType && SITE_WIDGET_CATALOG.some((c) => c.type === newType)) {
      const def = getWidgetCatalogEntry(newType);
      const forms = resolvePublicForms(settings.slug, liveModules);
      const created = createWidgetInstance(newType, {
        formId: newType === 'forms' ? forms[0]?.id : undefined,
      });
      const next = [...widgets];
      next.splice(Math.max(0, Math.min(targetIdx, next.length)), 0, created);
      handleWidgetsChange(next);
      onNotify?.(`Dropped ${def.label} widget onto your website.`);
      return;
    }
    const moveId = e.dataTransfer.getData(WIDGET_DRAG_MOVE_MIME);
    if (moveId) {
      const fromIdx = widgets.findIndex((w) => w.id === moveId);
      if (fromIdx >= 0) {
        const next = [...widgets];
        const [moved] = next.splice(fromIdx, 1);
        const adjusted = fromIdx < targetIdx ? targetIdx - 1 : targetIdx;
        next.splice(Math.max(0, Math.min(adjusted, next.length)), 0, moved);
        handleWidgetsChange(next);
      }
    }
  };

  const moveWidgetByOffset = (idx: number, delta: number) => {
    const dest = idx + delta;
    if (dest < 0 || dest >= widgets.length) return;
    const next = [...widgets];
    const [moved] = next.splice(idx, 1);
    next.splice(dest, 0, moved);
    handleWidgetsChange(next);
  };

  const safeLogoUrl = sanitizeSafeImageUrl(vibe.logoUrl);
  const safeHeroUrl = sanitizeSafeImageUrl(vibe.heroImageUrl);
  const safeAboutUrl = sanitizeSafeImageUrl(vibe.aboutImageUrl);
  const safeCanvaEmbedUrl = sanitizeCanvaEmbedUrl(vibe.canvaEmbedUrl);
  const activeOccasion = OCCASION_PRESETS.find((p) => p.id === vibe.occasionPresetId);

  const notifyErr = (msg: string) => {
    setImgError(msg);
    onNotify?.(msg);
    window.setTimeout(() => setImgError((curr) => (curr === msg ? null : curr)), 4000);
  };

  const handleSwitchSectorCategory = (cat: SectorTemplateCategory) => {
    const fresh = buildDefaultWpVibe(data, cat);
    onChange({
      ...fresh,
      logoUrl: vibe.logoUrl || '',
      heroImageUrl: vibe.heroImageUrl || '',
      aboutImageUrl: vibe.aboutImageUrl || '',
      galleryImages: vibe.galleryImages ?? [],
    });
    onNotify?.(`Switched WordPress starter theme & copy to ${SECTOR_TEMPLATE_CATEGORIES.find((c) => c.id === cat)?.label ?? cat}.`);
  };

  const handlePickTheme = (theme: StarterTheme) => {
    onChange({
      ...vibe,
      presetId: 'custom',
      sectorCategory: theme.category,
      themeId: theme.id,
      accentHex: theme.accentHex,
      surfaceHex: theme.surfaceHex,
      textHex: theme.textHex,
      heroKicker: theme.heroKicker,
      heroHeading: theme.heroHeading,
      heroSubheading: theme.heroSubheading,
      ctaLabel: theme.ctaLabel,
      secondaryCtaLabel: theme.secondaryCtaLabel,
    });
  };

  const applyPreset = (preset: WpVibePreset) => {
    onChange({
      ...vibe,
      presetId: preset.id,
      accentHex: preset.accentHex,
      surfaceHex: preset.surfaceHex,
      textHex: preset.textHex,
      fontPairing: preset.fontPairing,
      radius: preset.radius,
      heroLayout: preset.heroLayout,
      buttonStyle: preset.buttonStyle,
    });
  };

  const applyOccasionPreset = (occ: OccasionPreset) => {
    onChange({
      ...vibe,
      presetId: 'custom',
      occasionPresetId: occ.id,
      accentHex: occ.accentHex,
      accentTextHex: occ.accentTextHex,
      surfaceHex: occ.surfaceHex,
      textHex: occ.textHex,
      heroOverlayHex: occ.heroOverlayHex,
      fontPairing: occ.fontPairing,
      radius: occ.radius,
      heroLayout: 'fullbleed',
      buttonStyle: 'solid',
      heroKicker: occ.heroKicker,
      heroHeading: occ.heroHeading,
      heroSubheading: occ.heroSubheading,
      heroPromoNote: occ.heroPromoNote,
      ctaLabel: occ.ctaLabel,
      secondaryCtaLabel: occ.secondaryCtaLabel,
      glanceTitle: occ.glanceTitle,
      glanceItems: occ.glanceItems.map((i) => ({ ...i })),
      trustItems: occ.trustItems.map((t) => ({ ...t })),
      aboutHeading: occ.aboutHeading,
      aboutBody: occ.aboutBody,
      enquiryHeading: occ.enquiryHeading,
      enquirySubheading: occ.enquirySubheading,
      footerTagline: occ.footerTagline,
      showGlanceCard: true,
      showTrustStrip: true,
      showAboutSection: true,
      showEnquirySection: true,
    });
    onNotify?.(`Applied “${occ.label}” one-page flyer template.`);
  };

  const handleShuffleVibe = () => {
    const others = WP_VIBE_PRESETS.filter((p) => p.id !== vibe.presetId);
    const pick = others[Math.floor(Math.random() * others.length)] ?? WP_VIBE_PRESETS[0];
    applyPreset(pick);
  };

  const ensureEditableGlanceItems = () => {
    if (vibe.glanceItems && vibe.glanceItems.length > 0) return vibe.glanceItems;
    return glanceItems.map((item) => ({ ...item }));
  };

  const ensureEditableShopItems = () => {
    if (vibe.customShopItems && vibe.customShopItems.length > 0) return vibe.customShopItems;
    return shopItems.map((item) => ({ ...item }));
  };

  const handleAddGalleryUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 1000, 0.78);
      const nextCaption = copy.sampleGalleryCaptions[galleryImages.length % copy.sampleGalleryCaptions.length] || `Photo ${galleryImages.length + 1}`;
      onChange({
        ...vibe,
        showGallerySection: true,
        galleryImages: [
          ...galleryImages,
          { id: `gal-${Date.now()}`, url: dataUrl, caption: nextCaption },
        ],
      });
    } catch (err) {
      notifyErr(err instanceof Error ? err.message : 'Could not add gallery photo.');
    }
  };

  const primaryBtnStyle: React.CSSProperties =
    vibe.buttonStyle === 'outline'
      ? {
          color: vibe.accentHex,
          border: `1.5px solid ${vibe.accentHex}`,
          backgroundColor: 'transparent',
          borderRadius: `${radiusDef.btnPx}px`,
        }
      : {
          color: '#FFFFFF',
          backgroundColor: vibe.accentHex,
          border: `1.5px solid ${vibe.accentHex}`,
          borderRadius: `${radiusDef.btnPx}px`,
        };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 min-h-[580px]">
      {/* Left Controls */}
      <div className="xl:col-span-5 border-b xl:border-b-0 xl:border-r border-[#E4E7EC] flex flex-col max-h-[780px] bg-white">
        {/* Control Sub-navigation */}
        <div className="px-4 pt-3 border-b border-[#E4E7EC] flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 overflow-x-auto">
            {(
              [
                { id: 'widgets', label: 'Widgets', icon: Blocks },
                { id: 'style', label: 'Style', icon: Palette },
                { id: 'content', label: 'Content', icon: FileText },
                { id: 'images', label: 'Images', icon: ImageIcon },
              ] as Array<{ id: DesignerTab; label: string; icon: React.ComponentType<{ className?: string }> }>
            ).map((t) => {
              const Icon = t.icon;
              const active = designerTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setDesignerTab(t.id)}
                  className={`px-2.5 py-2 text-[11px] font-semibold border-b-2 -mb-px inline-flex items-center gap-1 whitespace-nowrap cursor-pointer ${
                    active
                      ? 'border-[#0F5C4D] text-[#0F5C4D]'
                      : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={onReset}
            className="px-1.5 py-1 text-[10px] font-medium text-[#64748B] hover:text-[#0F172A] inline-flex items-center gap-1 cursor-pointer shrink-0 mb-1"
            title="Reset to sector theme defaults"
          >
            <RotateCcw className="w-3 h-3" />
            Reset
          </button>
        </div>

        {/* Scrollable tab body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
          {imgError && (
            <div className="p-2.5 text-[11px] bg-rose-50 border border-rose-200 text-rose-800 rounded-lg">
              {imgError}
            </div>
          )}

          {/* TAB 0: DRAG & DROP MODULE WIDGETS */}
          {designerTab === 'widgets' && (
            <SiteWidgetsPalette
              data={data}
              vibe={vibe}
              widgets={widgets}
              live={liveModules}
              onWidgetsChange={handleWidgetsChange}
              onVibeChange={onChange}
              onDragStartNew={() => setIsDraggingWidget(true)}
              onDragStartMove={() => setIsDraggingWidget(true)}
              onDragEnd={() => {
                setIsDraggingWidget(false);
                setCanvasDropIdx(null);
              }}
              onNavigate={onNavigate}
              onNotify={onNotify}
            />
          )}

          {/* TAB 1: STYLE */}
          {designerTab === 'style' && (
            <>
              {/* Sector template & theme picker */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-semibold text-[#0F172A]">
                    Sector &amp; starter theme
                  </p>
                  <button
                    type="button"
                    onClick={handleShuffleVibe}
                    className="px-2 py-0.5 text-[10px] font-medium text-[#0F5C4D] bg-[#EAF3F1] hover:bg-[#DCECE8] rounded inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Shuffle className="w-3 h-3" />
                    Shuffle vibe
                  </button>
                </div>

                <label className="block space-y-1">
                  <span className="text-[10px] text-[#64748B]">Business sector template</span>
                  <select
                    value={resolvedCategory}
                    onChange={(e) => handleSwitchSectorCategory(e.target.value as SectorTemplateCategory)}
                    className="w-full h-9 px-3 text-xs bg-white border border-[#E4E7EC] rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                  >
                    {SECTOR_TEMPLATE_CATEGORIES.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {sectorThemes.map((t) => {
                    const active = activeTheme.id === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => handlePickTheme(t)}
                        className={`text-left p-2.5 rounded-lg border cursor-pointer transition-colors ${
                          active
                            ? 'border-[#0F5C4D] bg-[#EAF3F1]/45'
                            : 'border-[#E4E7EC] hover:border-[#CBD5E1] bg-white'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 mb-1">
                          <div className="flex items-center gap-1">
                            <span
                              className="w-3 h-3 rounded-full border border-black/10"
                              style={{ backgroundColor: t.accentHex }}
                            />
                            <span
                              className="w-3 h-3 rounded-full border border-black/10"
                              style={{ backgroundColor: t.surfaceHex }}
                            />
                          </div>
                          {active && <Check className="w-3 h-3 text-[#0F5C4D]" />}
                        </div>
                        <p className="text-[11px] font-semibold text-[#0F172A] leading-tight">
                          {t.name}
                        </p>
                        <p className="text-[10px] text-[#64748B] line-clamp-1">{t.tagline}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Occasion & Flyer One-Page Templates */}
              <div className="space-y-2 pt-2 border-t border-[#F1F5F9]">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-semibold text-[#0F172A]">
                    Occasion &amp; flyer one-page templates
                  </p>
                  <span className="text-[10px] text-[#64748B]">Canva-ready</span>
                </div>
                <p className="text-[10px] text-[#64748B]">
                  Turn any wedding, funeral obituary, bridal package, party, or church flyer into a shareable one-page checkout &amp; RSVP site.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {OCCASION_PRESETS.map((occ) => {
                    const active = vibe.occasionPresetId === occ.id;
                    return (
                      <button
                        key={occ.id}
                        type="button"
                        onClick={() => applyOccasionPreset(occ)}
                        className={`text-left p-2 rounded-lg border transition-colors cursor-pointer ${
                          active
                            ? 'border-[#0F5C4D] bg-[#EAF3F1]/55'
                            : 'border-[#E4E7EC] hover:border-[#CBD5E1] bg-white'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 mb-0.5">
                          <div className="flex items-center gap-1">
                            <span
                              className="w-3 h-3 rounded-full border border-black/10"
                              style={{ backgroundColor: occ.heroOverlayHex }}
                            />
                            <span
                              className="w-3 h-3 rounded-full border border-black/10"
                              style={{ backgroundColor: occ.accentHex }}
                            />
                          </div>
                          {active && <Check className="w-3 h-3 text-[#0F5C4D]" />}
                        </div>
                        <p className="text-[11px] font-semibold text-[#0F172A] leading-tight">
                          {occ.label}
                        </p>
                        <p className="text-[9px] text-[#64748B] line-clamp-1">{occ.tagline}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 1-click Vibe Presets */}
              <div className="space-y-2 pt-2 border-t border-[#F1F5F9]">
                <p className="text-[11px] font-medium text-[#475569]">Color &amp; font mood presets</p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {WP_VIBE_PRESETS.map((preset) => {
                    const active = vibe.presetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyPreset(preset)}
                        className={`text-left p-2 rounded-lg border transition-colors cursor-pointer ${
                          active
                            ? 'border-[#0F5C4D] bg-[#EAF3F1]/45'
                            : 'border-[#E4E7EC] hover:border-[#CBD5E1] bg-white'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 mb-1">
                          <div className="flex items-center gap-1">
                            <span
                              className="w-3 h-3 rounded-full border border-black/10"
                              style={{ backgroundColor: preset.accentHex }}
                            />
                            <span
                              className="w-3 h-3 rounded-full border border-black/10"
                              style={{ backgroundColor: preset.surfaceHex }}
                            />
                          </div>
                          {active && <Check className="w-3 h-3 text-[#0F5C4D]" />}
                        </div>
                        <p className="text-[10px] font-semibold text-[#0F172A] leading-tight">
                          {preset.name}
                        </p>
                        <p className="text-[9px] text-[#64748B]">{preset.tag}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Colors */}
              <div className="space-y-2.5 pt-2 border-t border-[#F1F5F9]">
                <p className="text-[11px] font-medium text-[#475569]">Brand colors</p>
                <div className="flex flex-wrap items-center gap-1.5">
                  {ACCENT_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => onChange({ ...vibe, presetId: 'custom', accentHex: hex })}
                      className={`w-6 h-6 rounded-full border cursor-pointer ${
                        vibe.accentHex.toLowerCase() === hex.toLowerCase()
                          ? 'ring-2 ring-offset-1 ring-[#0F5C4D] border-white'
                          : 'border-black/15'
                      }`}
                      style={{ backgroundColor: hex }}
                      aria-label={`Set accent color ${hex}`}
                    />
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-2 text-[11px]">
                  <label className="space-y-1">
                    <span className="text-[#64748B] block">Accent</span>
                    <input
                      type="color"
                      value={vibe.accentHex}
                      onChange={(e) => onChange({ ...vibe, presetId: 'custom', accentHex: e.target.value })}
                      className="w-full h-8 rounded border border-[#E4E7EC] cursor-pointer bg-white p-0.5"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[#64748B] block">Surface</span>
                    <input
                      type="color"
                      value={vibe.surfaceHex}
                      onChange={(e) => onChange({ ...vibe, presetId: 'custom', surfaceHex: e.target.value })}
                      className="w-full h-8 rounded border border-[#E4E7EC] cursor-pointer bg-white p-0.5"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[#64748B] block">Text ink</span>
                    <input
                      type="color"
                      value={vibe.textHex}
                      onChange={(e) => onChange({ ...vibe, presetId: 'custom', textHex: e.target.value })}
                      className="w-full h-8 rounded border border-[#E4E7EC] cursor-pointer bg-white p-0.5"
                    />
                  </label>
                </div>
              </div>

              {/* Typography, Corners, Layout */}
              <div className="space-y-3 pt-2 border-t border-[#F1F5F9]">
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-[#475569]">Typography pairing</span>
                  <select
                    value={vibe.fontPairing}
                    onChange={(e) =>
                      onChange({ ...vibe, presetId: 'custom', fontPairing: e.target.value as WpFontPairingKey })
                    }
                    className="w-full h-9 px-3 text-xs bg-white border border-[#E4E7EC] rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                  >
                    {WP_FONT_PAIRINGS.map((f) => (
                      <option key={f.key} value={f.key}>
                        {f.label} — {f.vibe}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <span className="text-[11px] font-medium text-[#475569] block">Corners</span>
                    <div className="grid grid-cols-2 gap-1">
                      {(['sharp', 'balanced', 'soft', 'pill'] as WpRadiusVibe[]).map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => onChange({ ...vibe, presetId: 'custom', radius: r })}
                          className={`px-2 py-1 text-[11px] rounded border cursor-pointer ${
                            vibe.radius === r
                              ? 'bg-[#EAF3F1] border-[#0F5C4D] text-[#0F5C4D] font-semibold'
                              : 'bg-white border-[#E4E7EC] text-[#475569]'
                          }`}
                        >
                          {WP_RADIUS_VALUES[r].label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <span className="text-[11px] font-medium text-[#475569] block">Hero layout</span>
                    <div className="grid grid-cols-1 gap-1">
                      {(
                        [
                          { key: 'fullbleed', label: 'Full-bleed banner' },
                          { key: 'split', label: 'Split showcase' },
                          { key: 'centered', label: 'Centered hero' },
                          { key: 'editorial', label: 'Editorial stack' },
                        ] as Array<{ key: WpHeroLayout; label: string }>
                      ).map((l) => (
                        <button
                          key={l.key}
                          type="button"
                          onClick={() => onChange({ ...vibe, heroLayout: l.key })}
                          className={`px-2 py-1 text-[11px] rounded border text-left cursor-pointer ${
                            vibe.heroLayout === l.key
                              ? 'bg-[#EAF3F1] border-[#0F5C4D] text-[#0F5C4D] font-semibold'
                              : 'bg-white border-[#E4E7EC] text-[#475569]'
                          }`}
                        >
                          {l.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 text-xs">
                  <span className="text-[11px] font-medium text-[#475569]">Button style:</span>
                  {(['solid', 'outline'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => onChange({ ...vibe, buttonStyle: st })}
                      className={`px-2.5 py-1 text-[11px] rounded border cursor-pointer capitalize ${
                        vibe.buttonStyle === st
                          ? 'bg-[#EAF3F1] border-[#0F5C4D] text-[#0F5C4D] font-semibold'
                          : 'bg-white border-[#E4E7EC] text-[#475569]'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* TAB 2: CONTENT */}
          {designerTab === 'content' && (
            <div className="space-y-4">
              {/* Hero Copy */}
              <div className="space-y-2">
                <p className="text-[11px] font-semibold text-[#0F172A]">Hero headline &amp; buttons</p>
                <input
                  type="text"
                  value={vibe.heroKicker ?? copy.badgeText}
                  onChange={(e) => onChange({ ...vibe, heroKicker: e.target.value })}
                  placeholder="Top badge / kicker text"
                  className="w-full h-8 px-2.5 text-xs border border-[#E4E7EC] rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                />
                <input
                  type="text"
                  value={vibe.heroHeading}
                  onChange={(e) => onChange({ ...vibe, heroHeading: e.target.value })}
                  placeholder="Hero headline"
                  className="w-full h-9 px-3 text-xs border border-[#E4E7EC] rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                />
                <textarea
                  rows={2}
                  value={vibe.heroSubheading}
                  onChange={(e) => onChange({ ...vibe, heroSubheading: e.target.value })}
                  placeholder="Short subheading"
                  className="w-full p-2.5 text-xs border border-[#E4E7EC] rounded-lg focus:outline-none focus:border-[#0F5C4D] resize-none"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={vibe.ctaLabel}
                    onChange={(e) => onChange({ ...vibe, ctaLabel: e.target.value })}
                    placeholder="Primary CTA"
                    className="w-full h-8 px-2.5 text-xs border border-[#E4E7EC] rounded-lg"
                  />
                  <input
                    type="text"
                    value={vibe.secondaryCtaLabel}
                    onChange={(e) => onChange({ ...vibe, secondaryCtaLabel: e.target.value })}
                    placeholder="Secondary CTA"
                    className="w-full h-8 px-2.5 text-xs border border-[#E4E7EC] rounded-lg"
                  />
                </div>
                <input
                  type="text"
                  value={vibe.heroPromoNote ?? ''}
                  onChange={(e) => onChange({ ...vibe, heroPromoNote: e.target.value })}
                  placeholder="Optional promo / RSVP note (e.g. Save 10% with code BRIDE10)"
                  className="w-full h-8 px-2.5 text-xs border border-[#E4E7EC] rounded-lg"
                />
              </div>

              {/* Navigation Labels */}
              <div className="space-y-2 pt-3 border-t border-[#F1F5F9]">
                <p className="text-[11px] font-semibold text-[#0F172A]">Header navigation labels</p>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ['home', 'Link 1 (Home)'],
                      ['offerings', 'Link 2 (Offerings)'],
                      ['shop', 'Link 3 (Shop)'],
                      ['contact', 'Link 4 (Contact)'],
                    ] as const
                  ).map(([key, ph]) => (
                    <input
                      key={key}
                      type="text"
                      value={navLabels[key]}
                      onChange={(e) =>
                        onChange({
                          ...vibe,
                          navLabels: { ...navLabels, [key]: e.target.value },
                        })
                      }
                      placeholder={ph}
                      className="w-full h-8 px-2.5 text-xs border border-[#E4E7EC] rounded-lg"
                    />
                  ))}
                </div>
              </div>

              {/* Glance Card Items */}
              <div className="space-y-2 pt-3 border-t border-[#F1F5F9]">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-semibold text-[#0F172A]">Featured rates / glance list</p>
                  <div className="flex items-center gap-2">
                    {vibe.glanceItems && vibe.glanceItems.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          onChange({ ...vibe, glanceItems: undefined });
                          onNotify?.('Synced glance list back to live workspace modules.');
                        }}
                        className="text-[10px] font-semibold text-[#475569] hover:text-[#0F5C4D] inline-flex items-center gap-0.5 cursor-pointer"
                        title="Remove manual override and pull live from Services / Fees / Catalog"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Sync live
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        onChange({
                          ...vibe,
                          glanceItems: [
                            ...ensureEditableGlanceItems(),
                            { id: `gl-${Date.now()}`, title: 'New item', meta: 'Details', price: formatMoney(0, settings.country) },
                          ],
                        })
                      }
                      className="text-[10px] font-semibold text-[#0F5C4D] inline-flex items-center gap-0.5 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      Add row
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  value={vibe.glanceTitle ?? copy.glanceTitle}
                  onChange={(e) => onChange({ ...vibe, glanceTitle: e.target.value })}
                  placeholder="Card heading"
                  className="w-full h-8 px-2.5 text-xs border border-[#E4E7EC] rounded-lg"
                />
                <div className="space-y-1.5">
                  {glanceItems.map((item, idx) => (
                    <div key={item.id} className="grid grid-cols-12 gap-1.5 items-center">
                      <input
                        type="text"
                        value={item.title}
                        onChange={(e) => {
                          const next = ensureEditableGlanceItems();
                          next[idx] = { ...next[idx], title: e.target.value };
                          onChange({ ...vibe, glanceItems: next });
                        }}
                        placeholder="Title"
                        className="col-span-5 h-7 px-2 text-[11px] border border-[#E4E7EC] rounded"
                      />
                      <input
                        type="text"
                        value={item.meta}
                        onChange={(e) => {
                          const next = ensureEditableGlanceItems();
                          next[idx] = { ...next[idx], meta: e.target.value };
                          onChange({ ...vibe, glanceItems: next });
                        }}
                        placeholder="Meta"
                        className="col-span-3 h-7 px-2 text-[11px] border border-[#E4E7EC] rounded"
                      />
                      <input
                        type="text"
                        value={item.price}
                        onChange={(e) => {
                          const next = ensureEditableGlanceItems();
                          next[idx] = { ...next[idx], price: e.target.value };
                          onChange({ ...vibe, glanceItems: next });
                        }}
                        placeholder="Price"
                        className="col-span-3 h-7 px-2 text-[11px] border border-[#E4E7EC] rounded font-mono-num"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const next = ensureEditableGlanceItems().filter((_, i) => i !== idx);
                          onChange({ ...vibe, glanceItems: next });
                        }}
                        className="col-span-1 text-[#94A3B8] hover:text-rose-600 flex justify-center cursor-pointer"
                        aria-label="Remove glance row"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Trust Strip */}
              <div className="space-y-2 pt-3 border-t border-[#F1F5F9]">
                <p className="text-[11px] font-semibold text-[#0F172A]">Trust highlights (3 items)</p>
                {trustItems.map((tr, idx) => (
                  <div key={idx} className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      value={tr.title}
                      onChange={(e) => {
                        const next = trustItems.map((x) => ({ ...x }));
                        next[idx].title = e.target.value;
                        onChange({ ...vibe, trustItems: next });
                      }}
                      placeholder={`Highlight ${idx + 1} title`}
                      className="h-7 px-2 text-[11px] border border-[#E4E7EC] rounded"
                    />
                    <input
                      type="text"
                      value={tr.detail}
                      onChange={(e) => {
                        const next = trustItems.map((x) => ({ ...x }));
                        next[idx].detail = e.target.value;
                        onChange({ ...vibe, trustItems: next });
                      }}
                      placeholder="Short note"
                      className="h-7 px-2 text-[11px] border border-[#E4E7EC] rounded"
                    />
                  </div>
                ))}
              </div>

              {/* About / Story */}
              <div className="space-y-2 pt-3 border-t border-[#F1F5F9]">
                <p className="text-[11px] font-semibold text-[#0F172A]">About / story section</p>
                <input
                  type="text"
                  value={vibe.aboutHeading ?? copy.aboutHeading}
                  onChange={(e) => onChange({ ...vibe, aboutHeading: e.target.value, showAboutSection: true })}
                  placeholder="About heading"
                  className="w-full h-8 px-2.5 text-xs border border-[#E4E7EC] rounded-lg"
                />
                <textarea
                  rows={3}
                  value={vibe.aboutBody ?? copy.aboutBody}
                  onChange={(e) => onChange({ ...vibe, aboutBody: e.target.value, showAboutSection: true })}
                  placeholder="Tell visitors your story"
                  className="w-full p-2.5 text-xs border border-[#E4E7EC] rounded-lg resize-none"
                />
              </div>

              {/* Shop / WooCommerce Cards */}
              <div className="space-y-2 pt-3 border-t border-[#F1F5F9]">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-semibold text-[#0F172A]">WooCommerce featured cards</p>
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        ...vibe,
                        customShopItems: [
                          ...ensureEditableShopItems(),
                          { id: `shp-${Date.now()}`, name: 'Featured item', category: 'Offerings', price: 250, imageUrl: '' },
                        ],
                      })
                    }
                    className="text-[10px] font-semibold text-[#0F5C4D] inline-flex items-center gap-0.5 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    Add card
                  </button>
                </div>
                <input
                  type="text"
                  value={vibe.shopHeading ?? copy.shopHeading}
                  onChange={(e) => onChange({ ...vibe, shopHeading: e.target.value })}
                  placeholder="Shop section title"
                  className="w-full h-8 px-2.5 text-xs border border-[#E4E7EC] rounded-lg"
                />
                <input
                  type="text"
                  value={vibe.shopSubheading ?? copy.shopSubheading}
                  onChange={(e) => onChange({ ...vibe, shopSubheading: e.target.value })}
                  placeholder="Shop subheading"
                  className="w-full h-8 px-2.5 text-xs border border-[#E4E7EC] rounded-lg"
                />
                <div className="space-y-1.5">
                  {shopItems.map((card, idx) => (
                    <div key={card.id} className="grid grid-cols-12 gap-1.5 items-center">
                      <input
                        type="text"
                        value={card.name}
                        onChange={(e) => {
                          const next = ensureEditableShopItems();
                          next[idx] = { ...next[idx], name: e.target.value };
                          onChange({ ...vibe, customShopItems: next });
                        }}
                        placeholder="Item name"
                        className="col-span-5 h-7 px-2 text-[11px] border border-[#E4E7EC] rounded"
                      />
                      <input
                        type="text"
                        value={card.category}
                        onChange={(e) => {
                          const next = ensureEditableShopItems();
                          next[idx] = { ...next[idx], category: e.target.value };
                          onChange({ ...vibe, customShopItems: next });
                        }}
                        placeholder="Category"
                        className="col-span-3 h-7 px-2 text-[11px] border border-[#E4E7EC] rounded"
                      />
                      <input
                        type="number"
                        min={0}
                        value={card.price}
                        onChange={(e) => {
                          const next = ensureEditableShopItems();
                          next[idx] = { ...next[idx], price: Number(e.target.value) || 0 };
                          onChange({ ...vibe, customShopItems: next });
                        }}
                        className="col-span-3 h-7 px-2 text-[11px] border border-[#E4E7EC] rounded font-mono-num"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const next = ensureEditableShopItems().filter((_, i) => i !== idx);
                          onChange({ ...vibe, customShopItems: next });
                        }}
                        className="col-span-1 text-[#94A3B8] hover:text-rose-600 flex justify-center cursor-pointer"
                        aria-label="Remove product card"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Enquiry & Footer */}
              <div className="space-y-2 pt-3 border-t border-[#F1F5F9]">
                <p className="text-[11px] font-semibold text-[#0F172A]">Enquiry form &amp; footer</p>
                <input
                  type="text"
                  value={vibe.enquiryHeading ?? copy.enquiryHeading}
                  onChange={(e) => onChange({ ...vibe, enquiryHeading: e.target.value })}
                  placeholder="Enquiry heading"
                  className="w-full h-8 px-2.5 text-xs border border-[#E4E7EC] rounded-lg"
                />
                <input
                  type="text"
                  value={vibe.enquirySubheading ?? copy.enquirySubheading}
                  onChange={(e) => onChange({ ...vibe, enquirySubheading: e.target.value })}
                  placeholder="Enquiry subtitle"
                  className="w-full h-8 px-2.5 text-xs border border-[#E4E7EC] rounded-lg"
                />
                <input
                  type="text"
                  value={vibe.footerTagline ?? copy.footerTagline}
                  onChange={(e) => onChange({ ...vibe, footerTagline: e.target.value })}
                  placeholder="Footer tagline"
                  className="w-full h-8 px-2.5 text-xs border border-[#E4E7EC] rounded-lg"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="email"
                    value={vibe.contactEmail ?? ''}
                    onChange={(e) => onChange({ ...vibe, contactEmail: e.target.value })}
                    placeholder="Contact email"
                    className="w-full h-8 px-2.5 text-xs border border-[#E4E7EC] rounded-lg"
                  />
                  <input
                    type="text"
                    value={vibe.contactAddress ?? ''}
                    onChange={(e) => onChange({ ...vibe, contactAddress: e.target.value })}
                    placeholder="City / address"
                    className="w-full h-8 px-2.5 text-xs border border-[#E4E7EC] rounded-lg"
                  />
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: IMAGES */}
          {designerTab === 'images' && (
            <div className="space-y-4">
              <CanvaGraphicsPanel
                vibe={vibe}
                recommendedQuery={activeOccasion?.recommendedCanvaQuery}
                onChange={onChange}
                onNotify={onNotify}
              />

              <p className="text-[11px] text-[#64748B]">
                Or upload photos from your computer (automatically resized &amp; bundled inside the ZIP),
                pick from your Asset Vault, or paste public <span className="font-mono-num">https://</span> image URLs.
              </p>

              <ImageFieldControl
                label="Brand logo"
                hint="Shown in the WordPress header next to your business name."
                value={vibe.logoUrl ?? ''}
                onChange={(logoUrl) => onChange({ ...vibe, logoUrl })}
                damImages={damImages}
                onError={notifyErr}
              />

              <ImageFieldControl
                label="Hero feature image"
                hint="Replaces the hero right panel when set (rates card moves cleanly below)."
                value={vibe.heroImageUrl ?? ''}
                onChange={(heroImageUrl) => onChange({ ...vibe, heroImageUrl })}
                damImages={damImages}
                onError={notifyErr}
              />

              <ImageFieldControl
                label="About / story photo"
                hint="Appears beside your story section."
                value={vibe.aboutImageUrl ?? ''}
                onChange={(aboutImageUrl) =>
                  onChange({ ...vibe, aboutImageUrl, showAboutSection: true })
                }
                damImages={damImages}
                onError={notifyErr}
              />

              {/* Gallery Manager */}
              <div className="p-3 border border-[#E4E7EC] rounded-lg space-y-2.5 bg-[#FBFDFE]">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-semibold text-[#0F172A]">
                      Photo gallery ({galleryImages.length})
                    </p>
                    <p className="text-[10px] text-[#64748B]">
                      Showcase rooms, tours, events, or past work.
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="file"
                      ref={galleryFileRef}
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      onChange={handleAddGalleryUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => galleryFileRef.current?.click()}
                      className="px-2 py-1 text-[10px] font-semibold text-[#0F5C4D] bg-[#EAF3F1] rounded inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      Upload
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onChange({
                          ...vibe,
                          showGallerySection: true,
                          galleryImages: [
                            ...galleryImages,
                            {
                              id: `gal-${Date.now()}`,
                              url: '',
                              caption: copy.sampleGalleryCaptions[galleryImages.length % copy.sampleGalleryCaptions.length] || 'Gallery photo',
                            },
                          ],
                        })
                      }
                      className="px-2 py-1 text-[10px] font-medium bg-white border border-[#E4E7EC] rounded cursor-pointer"
                    >
                      + URL
                    </button>
                  </div>
                </div>

                <input
                  type="text"
                  value={vibe.galleryHeading ?? copy.galleryHeading}
                  onChange={(e) => onChange({ ...vibe, galleryHeading: e.target.value })}
                  placeholder="Gallery section heading"
                  className="w-full h-8 px-2.5 text-[11px] border border-[#E4E7EC] rounded-md bg-white"
                />

                {galleryImages.map((g, idx) => {
                  const preview = sanitizeSafeImageUrl(g.url);
                  return (
                    <div key={g.id} className="p-2 bg-white border border-[#E4E7EC] rounded-md space-y-1.5">
                      <div className="flex items-center gap-2">
                        {preview ? (
                          <img src={preview} alt={g.caption} className="w-12 h-10 object-cover rounded border border-[#E4E7EC] shrink-0" />
                        ) : (
                          <div className="w-12 h-10 rounded bg-[#F1F5F9] flex items-center justify-center shrink-0">
                            <ImageIcon className="w-4 h-4 text-[#94A3B8]" />
                          </div>
                        )}
                        <input
                          type="text"
                          value={g.caption}
                          onChange={(e) => {
                            const next = galleryImages.map((item, i) =>
                              i === idx ? { ...item, caption: e.target.value } : item
                            );
                            onChange({ ...vibe, galleryImages: next });
                          }}
                          placeholder="Photo caption"
                          className="flex-1 h-7 px-2 text-[11px] border border-[#E4E7EC] rounded"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            onChange({
                              ...vibe,
                              galleryImages: galleryImages.filter((_, i) => i !== idx),
                            })
                          }
                          className="text-[#94A3B8] hover:text-rose-600 p-1 cursor-pointer"
                          aria-label="Remove gallery photo"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {!isRasterDataUrl(preview) && (
                        <input
                          type="url"
                          value={g.url}
                          onChange={(e) => {
                            const next = galleryImages.map((item, i) =>
                              i === idx ? { ...item, url: e.target.value } : item
                            );
                            onChange({ ...vibe, galleryImages: next });
                          }}
                          placeholder="https://... image URL"
                          className="w-full h-7 px-2 text-[10px] border border-[#E4E7EC] rounded"
                        />
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Per-product Card Images */}
              <div className="space-y-2.5 pt-2 border-t border-[#F1F5F9]">
                <p className="text-[11px] font-semibold text-[#0F172A]">Featured product / package photos</p>
                {shopItems.map((card, idx) => (
                  <ImageFieldControl
                    key={card.id}
                    label={card.name}
                    hint={`${card.category} · ${formatMoney(card.price, settings.country)}`}
                    value={card.imageUrl ?? ''}
                    onChange={(imageUrl) => {
                      const next = ensureEditableShopItems();
                      next[idx] = { ...next[idx], imageUrl };
                      onChange({ ...vibe, customShopItems: next });
                    }}
                    damImages={damImages}
                    onError={notifyErr}
                  />
                ))}
              </div>
            </div>
          )}

        </div>

        {/* Bottom Push CTA */}
        <div className="p-4 border-t border-[#E4E7EC] bg-[#F7F8FA]">
          <button
            type="button"
            onClick={onGoToPush}
            className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B4A3E] rounded-lg inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <UploadCloud className="w-4 h-4" />
            Push this design to Enhance
          </button>
        </div>
      </div>

      {/* Right Live Preview Canvas */}
      <div className="xl:col-span-7 bg-[#EEF1F4] p-4 sm:p-6 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-[#475569]">
            <Sparkles className="w-3.5 h-3.5 text-[#0F5C4D]" />
            <span className="font-medium text-[#0F172A]">
              {copy.sectorLabel} · {activeTheme.name}
            </span>
            <span className="font-mono-num text-[11px] text-[#64748B]">
              · {activeFont.googleFontsHint} · {radiusDef.cardPx}px
            </span>
          </div>
          <div className="inline-flex rounded-lg border border-[#D0D5DD] bg-white overflow-hidden">
            <button
              type="button"
              onClick={() => setViewport('desktop')}
              className={`px-2.5 py-1 inline-flex items-center gap-1 text-[11px] cursor-pointer ${
                viewport === 'desktop'
                  ? 'bg-[#EAF3F1] text-[#0F5C4D] font-semibold'
                  : 'text-[#64748B]'
              }`}
            >
              <Monitor className="w-3 h-3" />
              Desktop
            </button>
            <button
              type="button"
              onClick={() => setViewport('mobile')}
              className={`px-2.5 py-1 border-l border-[#D0D5DD] inline-flex items-center gap-1 text-[11px] cursor-pointer ${
                viewport === 'mobile'
                  ? 'bg-[#EAF3F1] text-[#0F5C4D] font-semibold'
                  : 'text-[#64748B]'
              }`}
            >
              <Smartphone className="w-3 h-3" />
              Mobile
            </button>
          </div>
        </div>

        <div className="flex-1 flex justify-center items-start overflow-x-auto">
          <div
            className={`bg-white border border-[#D0D5DD] shadow-lg overflow-hidden transition-all duration-200 ${
              viewport === 'mobile' ? 'w-[340px]' : 'w-full'
            }`}
            style={{
              borderRadius: `${Math.min(radiusDef.cardPx + 2, 18)}px`,
              fontFamily: activeFont.bodyCss,
              color: vibe.textHex,
            }}
          >
            {/* Browser chrome */}
            <div className="px-3.5 py-2 bg-[#F8FAFC] border-b border-[#E4E7EC] flex items-center gap-2 text-[10px] text-[#64748B]">
              <div className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#CBD5E1]" />
                <span className="w-2 h-2 rounded-full bg-[#CBD5E1]" />
                <span className="w-2 h-2 rounded-full bg-[#CBD5E1]" />
              </div>
              <span className="font-mono-num truncate bg-white border border-[#E4E7EC] rounded px-2 py-0.5 flex-1 text-center">
                https://{host}
              </span>
            </div>

            {/* WordPress site header */}
            <div className="px-5 py-3.5 border-b border-[#E4E7EC] bg-white flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                {safeLogoUrl ? (
                  <img
                    src={safeLogoUrl}
                    alt={settings.businessName}
                    className="h-7 w-auto max-w-[100px] object-contain rounded shrink-0"
                  />
                ) : (
                  <span
                    className="w-7 h-7 flex items-center justify-center text-white text-xs font-bold shrink-0"
                    style={{
                      backgroundColor: vibe.accentHex,
                      borderRadius: `${radiusDef.btnPx === 999 ? 999 : Math.max(radiusDef.btnPx - 2, 4)}px`,
                    }}
                  >
                    {(settings.businessName || 'O').slice(0, 1).toUpperCase()}
                  </span>
                )}
                <span
                  className="font-bold text-sm truncate"
                  style={{ fontFamily: activeFont.displayCss, color: vibe.textHex }}
                >
                  {settings.businessName}
                </span>
              </div>
              {viewport === 'desktop' && (
                <div className="flex items-center gap-3.5 text-[11px] text-[#475569]">
                  <span>{navLabels.home}</span>
                  <span>{navLabels.offerings}</span>
                  <span>{navLabels.shop}</span>
                  <span>{navLabels.contact}</span>
                </div>
              )}
              <span
                className="px-3 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0"
                style={primaryBtnStyle}
              >
                {vibe.ctaLabel || activeTheme.ctaLabel}
              </span>
            </div>

            {/* Hero section */}
            {vibe.heroLayout === 'fullbleed' ? (
              <div
                className="relative overflow-hidden px-6 sm:px-9 py-12 sm:py-16 text-white"
                style={{ backgroundColor: vibe.heroOverlayHex || vibe.surfaceHex || '#0B231E' }}
              >
                {safeHeroUrl && (
                  <img
                    src={safeHeroUrl}
                    alt={vibe.heroHeading}
                    className="absolute inset-0 w-full h-full object-cover opacity-55"
                  />
                )}
                <div
                  className="absolute inset-0"
                  style={{
                    background: `linear-gradient(100deg, ${vibe.heroOverlayHex || '#0B231E'}EB 0%, ${vibe.heroOverlayHex || '#0B231E'}B8 58%, ${vibe.heroOverlayHex || '#0B231E'}70 100%)`,
                  }}
                />
                <div className="relative z-10 max-w-lg space-y-4">
                  <p
                    className="text-[11px] font-semibold tracking-wide"
                    style={{ color: vibe.accentHex }}
                  >
                    {vibe.heroKicker || copy.badgeText}
                  </p>
                  <h4
                    className={`font-bold leading-[1.06] tracking-tight text-white ${
                      viewport === 'mobile' ? 'text-2xl' : 'text-4xl'
                    }`}
                    style={{ fontFamily: activeFont.displayCss }}
                  >
                    {vibe.heroHeading}
                  </h4>
                  <p className="text-xs sm:text-sm text-white/85 leading-relaxed">
                    {vibe.heroSubheading}
                  </p>
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <span
                      className="px-4 py-2.5 text-xs font-semibold"
                      style={{
                        backgroundColor: vibe.accentHex,
                        color: vibe.accentTextHex || '#0D2621',
                        borderRadius: `${radiusDef.btnPx}px`,
                      }}
                    >
                      {vibe.ctaLabel || activeTheme.ctaLabel}
                    </span>
                    {vibe.heroPromoNote && (
                      <span className="text-[11px] text-white/85">{vibe.heroPromoNote}</span>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-6 sm:p-8" style={{ backgroundColor: vibe.surfaceHex }}>
                <div
                  className={
                    vibe.heroLayout === 'centered' || viewport === 'mobile'
                      ? 'flex flex-col items-center text-center gap-6'
                      : vibe.heroLayout === 'editorial'
                        ? 'flex flex-col gap-6'
                        : 'grid grid-cols-12 gap-6 items-center'
                  }
                >
                  <div
                    className={
                      vibe.heroLayout === 'split' && viewport === 'desktop'
                        ? 'col-span-7 space-y-3.5'
                        : 'space-y-3.5 max-w-xl'
                    }
                  >
                    <span
                      className="inline-block px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide"
                      style={{
                        backgroundColor: softTint,
                        color: vibe.accentHex,
                        borderRadius: `${radiusDef.btnPx}px`,
                      }}
                    >
                      {vibe.heroKicker || copy.badgeText}
                    </span>
                    <h4
                      className={`font-bold leading-tight tracking-tight ${
                        viewport === 'mobile' ? 'text-2xl' : 'text-3xl'
                      }`}
                      style={{ fontFamily: activeFont.displayCss, color: vibe.textHex }}
                    >
                      {vibe.heroHeading}
                    </h4>
                    <p className="text-xs sm:text-sm text-[#475569] leading-relaxed">
                      {vibe.heroSubheading}
                    </p>
                    <div
                      className={`flex flex-wrap gap-2.5 pt-1 ${
                        vibe.heroLayout === 'centered' || viewport === 'mobile'
                          ? 'justify-center'
                          : ''
                      }`}
                    >
                      <span className="px-4 py-2 text-xs font-semibold" style={primaryBtnStyle}>
                        {vibe.ctaLabel || activeTheme.ctaLabel}
                      </span>
                      <span
                        className="px-4 py-2 text-xs font-medium bg-white border border-[#D0D5DD] text-[#0F172A]"
                        style={{ borderRadius: `${radiusDef.btnPx}px` }}
                      >
                        {vibe.secondaryCtaLabel || activeTheme.secondaryCtaLabel}
                      </span>
                    </div>
                  </div>

                  {safeHeroUrl ? (
                    <div
                      className={`overflow-hidden border border-[#E4E7EC] bg-white w-full ${
                        vibe.heroLayout === 'split' && viewport === 'desktop' ? 'col-span-5' : ''
                      }`}
                      style={{ borderRadius: `${radiusDef.cardPx}px` }}
                    >
                      <img
                        src={safeHeroUrl}
                        alt={vibe.heroHeading}
                        className="w-full h-52 object-cover block"
                      />
                    </div>
                  ) : (
                    vibe.showGlanceCard && (
                      <div
                        className={`bg-white border border-[#E4E7EC] p-4 space-y-2.5 w-full ${
                          vibe.heroLayout === 'split' && viewport === 'desktop' ? 'col-span-5' : ''
                        }`}
                        style={{ borderRadius: `${radiusDef.cardPx}px` }}
                      >
                        <p
                          className="text-xs font-semibold"
                          style={{ fontFamily: activeFont.displayCss, color: vibe.textHex }}
                        >
                          {vibe.glanceTitle || copy.glanceTitle}
                        </p>
                        <div className="divide-y divide-[#F1F5F9]">
                          {glanceItems.map((item) => (
                            <div
                              key={item.id}
                              className="py-2 flex items-center justify-between gap-2 text-[11px]"
                            >
                              <div className="min-w-0 text-left">
                                <p className="font-medium text-[#0F172A] truncate">{item.title}</p>
                                <p className="text-[10px] text-[#64748B] truncate">{item.meta}</p>
                              </div>
                              <span
                                className="font-mono-num font-semibold shrink-0"
                                style={{ color: vibe.accentHex }}
                              >
                                {item.price}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )
                  )}
                </div>
              </div>
            )}

            {safeCanvaEmbedUrl && (vibe.showCanvaFlyerSection ?? true) && (
              <div className="p-5 bg-white border-b border-[#E4E7EC] space-y-2">
                <p className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: vibe.accentHex }}>
                  Event flyer &amp; programme
                </p>
                <div
                  className="overflow-hidden border border-[#E4E7EC] bg-[#F8FAFC] aspect-[16/9]"
                  style={{ borderRadius: `${radiusDef.cardPx}px` }}
                >
                  <iframe
                    src={safeCanvaEmbedUrl}
                    title={vibe.canvaDesignTitle || 'Canva event flyer'}
                    loading="lazy"
                    sandbox="allow-scripts allow-same-origin allow-popups"
                    className="w-full h-full border-0"
                  />
                </div>
              </div>
            )}

            {(safeHeroUrl || vibe.heroLayout === 'fullbleed') && vibe.showGlanceCard && (
              <div className="p-5 bg-white border-b border-[#E4E7EC]">
                <div
                  className="border border-[#E4E7EC] p-4 space-y-2"
                  style={{ borderRadius: `${radiusDef.cardPx}px` }}
                >
                  <p
                    className="text-xs font-semibold"
                    style={{ fontFamily: activeFont.displayCss, color: vibe.textHex }}
                  >
                    {vibe.glanceTitle || copy.glanceTitle}
                  </p>
                  <div className="divide-y divide-[#F1F5F9]">
                    {glanceItems.map((item) => (
                      <div key={item.id} className="py-1.5 flex items-center justify-between gap-2 text-[11px]">
                        <div className="min-w-0">
                          <p className="font-medium text-[#0F172A] truncate">{item.title}</p>
                          <p className="text-[10px] text-[#64748B]">{item.meta}</p>
                        </div>
                        <span className="font-mono-num font-semibold shrink-0" style={{ color: vibe.accentHex }}>
                          {item.price}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Drag-and-Drop Module Widgets Stack */}
            {widgets.map((widget, idx) => {
              const def = getWidgetCatalogEntry(widget.type);
              const gridColsClass =
                viewport === 'mobile'
                  ? 'grid-cols-1'
                  : (widget.columns ?? def.defaultColumns) === 2
                    ? 'grid-cols-2'
                    : 'grid-cols-3';

              const renderDropZone = (slotIdx: number) => (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setCanvasDropIdx(slotIdx);
                  }}
                  onDragLeave={() => setCanvasDropIdx((curr) => (curr === slotIdx ? null : curr))}
                  onDrop={(e) => handleCanvasDrop(e, slotIdx)}
                  className={`transition-all px-4 ${
                    isDraggingWidget || canvasDropIdx === slotIdx ? 'py-2' : 'h-1 overflow-hidden'
                  }`}
                >
                  <div
                    className={`rounded-md border-2 border-dashed text-center text-[10px] font-semibold transition-colors ${
                      canvasDropIdx === slotIdx
                        ? 'border-[#0F5C4D] bg-[#EAF3F1] text-[#0F5C4D] py-2'
                        : 'border-[#CBD5E1] text-[#64748B] bg-[#F8FAFC] py-1.5'
                    }`}
                  >
                    Drop widget here
                  </div>
                </div>
              );

              if (!widget.enabled) {
                return <div key={widget.id}>{renderDropZone(idx)}</div>;
              }

              let sectionContent: React.ReactNode = null;

              if (widget.type === 'trust') {
                sectionContent = (
                  <div className="px-5 py-3 bg-white border-b border-[#E4E7EC] grid grid-cols-1 sm:grid-cols-3 gap-3 text-[10px]">
                    {trustItems.map((tr, tIdx) => (
                      <div key={tIdx}>
                        <p className="font-semibold text-[#0F172A]">{tr.title}</p>
                        <p className="text-[#64748B]">{tr.detail}</p>
                      </div>
                    ))}
                  </div>
                );
              } else if (widget.type === 'about') {
                sectionContent = (
                  <div className={`p-5 bg-white border-b border-[#E4E7EC] ${safeAboutUrl && viewport === 'desktop' ? 'grid grid-cols-12 gap-4 items-center' : 'space-y-2'}`}>
                    {safeAboutUrl && (
                      <div className={viewport === 'desktop' ? 'col-span-5' : ''}>
                        <img
                          src={safeAboutUrl}
                          alt={widget.heading || vibe.aboutHeading || copy.aboutHeading}
                          className="w-full h-36 object-cover border border-[#E4E7EC]"
                          style={{ borderRadius: `${radiusDef.cardPx}px` }}
                        />
                      </div>
                    )}
                    <div className={safeAboutUrl && viewport === 'desktop' ? 'col-span-7 space-y-1.5' : 'space-y-1.5'}>
                      <p className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: vibe.accentHex }}>
                        {copy.sectorLabel}
                      </p>
                      <h5 className="text-sm font-bold" style={{ fontFamily: activeFont.displayCss, color: vibe.textHex }}>
                        {widget.heading || vibe.aboutHeading || copy.aboutHeading}
                      </h5>
                      <p className="text-[11px] text-[#475569] leading-relaxed">
                        {vibe.aboutBody || copy.aboutBody}
                      </p>
                    </div>
                  </div>
                );
              } else if (widget.type === 'gallery') {
                const safeGal = galleryImages
                  .map((g) => ({ ...g, safeUrl: sanitizeSafeImageUrl(g.url) }))
                  .filter((g) => Boolean(g.safeUrl));
                sectionContent = (
                  <div className="p-5 border-b border-[#E4E7EC] space-y-2.5" style={{ backgroundColor: vibe.surfaceHex }}>
                    <p className="text-xs font-semibold" style={{ fontFamily: activeFont.displayCss, color: vibe.textHex }}>
                      {widget.heading || vibe.galleryHeading || copy.galleryHeading}
                    </p>
                    {safeGal.length === 0 ? (
                      <p className="text-[10px] text-[#64748B] border border-dashed border-[#CBD5E1] rounded-md p-3 bg-white">
                        Upload photos in the <strong>Images</strong> tab to populate this gallery.
                      </p>
                    ) : (
                      <div className={`grid gap-2.5 ${gridColsClass}`}>
                        {safeGal.slice(0, widget.limit ?? 6).map((g) => (
                          <figure
                            key={g.id}
                            className="bg-white border border-[#E4E7EC] overflow-hidden m-0"
                            style={{ borderRadius: `${radiusDef.cardPx}px` }}
                          >
                            <img src={g.safeUrl} alt={g.caption} className="w-full h-24 object-cover block" />
                            <figcaption className="px-2 py-1.5 text-[10px] text-[#475569] truncate">
                              {g.caption}
                            </figcaption>
                          </figure>
                        ))}
                      </div>
                    )}
                  </div>
                );
              } else if (widget.type === 'services') {
                const rows = resolveServiceItems(data, liveModules, widget.categoryFilter).slice(0, widget.limit ?? 6);
                sectionContent = (
                  <div className="p-5 bg-white space-y-3 border-b border-[#E4E7EC]">
                    <div>
                      <p className="text-[9px] font-semibold uppercase tracking-wide" style={{ color: vibe.accentHex }}>
                        Live module · Services
                      </p>
                      <p className="text-xs font-bold" style={{ fontFamily: activeFont.displayCss, color: vibe.textHex }}>
                        {widget.heading || def.defaultHeading}
                      </p>
                      {(widget.subheading || def.defaultSubheading) && (
                        <p className="text-[10px] text-[#64748B]">{widget.subheading ?? def.defaultSubheading}</p>
                      )}
                    </div>
                    {rows.length === 0 ? (
                      <p className="text-[10px] text-[#64748B] border border-dashed border-[#CBD5E1] rounded-md p-3">
                        No services added yet — add them in your Services module and they will appear here live.
                      </p>
                    ) : (
                      <div className={`grid gap-2.5 ${gridColsClass}`}>
                        {rows.map((svc) => {
                          const img = sanitizeSafeImageUrl(svc.photoUrl);
                          return (
                            <div
                              key={svc.id}
                              className="border border-[#E4E7EC] p-2.5 flex flex-col gap-1.5"
                              style={{ borderRadius: `${radiusDef.cardPx}px` }}
                            >
                              {img && (
                                <img
                                  src={img}
                                  alt={svc.name}
                                  className="w-full h-16 object-cover"
                                  style={{ borderRadius: `${Math.max(radiusDef.cardPx - 4, 4)}px` }}
                                />
                              )}
                              <p className="text-[11px] font-semibold text-[#0F172A] truncate">{svc.name}</p>
                              {svc.meta && <p className="text-[9px] text-[#64748B] truncate">{svc.meta}</p>}
                              <div className="mt-auto pt-1 flex items-center justify-between gap-1">
                                <span className="font-mono-num text-[11px] font-semibold" style={{ color: vibe.accentHex }}>
                                  {svc.priceLabel}
                                </span>
                                <span
                                  className="px-2 py-0.5 text-[9px] font-semibold"
                                  style={{ backgroundColor: softTint, color: vibe.accentHex, borderRadius: `${radiusDef.btnPx}px` }}
                                >
                                  {widget.ctaLabel || 'Book now'}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              } else if (widget.type === 'products') {
                const rows = resolveProductItems(data, liveModules, widget.categoryFilter).slice(0, widget.limit ?? 6);
                sectionContent = (
                  <div className="p-5 space-y-3 border-b border-[#E4E7EC]" style={{ backgroundColor: vibe.surfaceHex }}>
                    <div>
                      <p className="text-[9px] font-semibold uppercase tracking-wide inline-flex items-center gap-1" style={{ color: vibe.accentHex }}>
                        <ShoppingBag className="w-2.5 h-2.5" />
                        Live module · Products
                      </p>
                      <p className="text-xs font-bold" style={{ fontFamily: activeFont.displayCss, color: vibe.textHex }}>
                        {widget.heading || def.defaultHeading}
                      </p>
                      {(widget.subheading || def.defaultSubheading) && (
                        <p className="text-[10px] text-[#64748B]">{widget.subheading ?? def.defaultSubheading}</p>
                      )}
                    </div>
                    {rows.length === 0 ? (
                      <p className="text-[10px] text-[#64748B] border border-dashed border-[#CBD5E1] rounded-md p-3 bg-white">
                        Add products in Services (Product type) or Billing Catalog to show them live here.
                      </p>
                    ) : (
                      <div className={`grid gap-2.5 ${gridColsClass}`}>
                        {rows.map((prod) => {
                          const img = sanitizeSafeImageUrl(prod.photoUrl);
                          return (
                            <div
                              key={prod.id}
                              className="bg-white border border-[#E4E7EC] p-2.5 flex flex-col gap-1.5"
                              style={{ borderRadius: `${radiusDef.cardPx}px` }}
                            >
                              {img ? (
                                <img
                                  src={img}
                                  alt={prod.name}
                                  className="w-full h-16 object-cover"
                                  style={{ borderRadius: `${Math.max(radiusDef.cardPx - 4, 4)}px` }}
                                />
                              ) : (
                                <div
                                  className="h-12 flex items-center justify-center text-[9px] font-semibold"
                                  style={{ backgroundColor: softTint, color: vibe.accentHex, borderRadius: `${Math.max(radiusDef.cardPx - 4, 4)}px` }}
                                >
                                  {prod.category}
                                </div>
                              )}
                              <p className="text-[11px] font-semibold text-[#0F172A] truncate">{prod.name}</p>
                              <div className="mt-auto flex items-center justify-between gap-1">
                                <span className="font-mono-num text-[11px] font-semibold" style={{ color: vibe.accentHex }}>
                                  {prod.priceLabel}
                                </span>
                                <span className="text-[9px] text-[#64748B] truncate">{prod.meta}</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              } else if (widget.type === 'memberships') {
                const rows = resolveMembershipItems(data, liveModules).slice(0, widget.limit ?? 4);
                sectionContent = (
                  <div className="p-5 bg-white space-y-3 border-b border-[#E4E7EC]">
                    <div>
                      <p className="text-[9px] font-semibold uppercase tracking-wide inline-flex items-center gap-1" style={{ color: vibe.accentHex }}>
                        <Crown className="w-2.5 h-2.5" />
                        Live module · Memberships
                      </p>
                      <p className="text-xs font-bold" style={{ fontFamily: activeFont.displayCss, color: vibe.textHex }}>
                        {widget.heading || def.defaultHeading}
                      </p>
                      {(widget.subheading || def.defaultSubheading) && (
                        <p className="text-[10px] text-[#64748B]">{widget.subheading ?? def.defaultSubheading}</p>
                      )}
                    </div>
                    {rows.length === 0 ? (
                      <p className="text-[10px] text-[#64748B] border border-dashed border-[#CBD5E1] rounded-md p-3">
                        Create membership tiers in the Memberships module to display pricing plans automatically.
                      </p>
                    ) : (
                      <div className={`grid gap-2.5 ${gridColsClass}`}>
                        {rows.map((tier) => (
                          <div
                            key={tier.id}
                            className="border border-[#E4E7EC] p-3 flex flex-col gap-1.5"
                            style={{ borderRadius: `${radiusDef.cardPx}px` }}
                          >
                            <p className="text-[11px] font-bold text-[#0F172A]">{tier.name}</p>
                            <p className="font-mono-num text-sm font-bold" style={{ color: vibe.accentHex }}>
                              {tier.priceLabel}
                              <span className="text-[9px] font-normal text-[#64748B]"> / {tier.intervalLabel}</span>
                            </p>
                            {tier.perks.length > 0 && (
                              <ul className="space-y-0.5 text-[9px] text-[#475569] pl-3 list-disc">
                                {tier.perks.map((p, pIdx) => (
                                  <li key={pIdx}>{p}</li>
                                ))}
                              </ul>
                            )}
                            <span
                              className="mt-auto text-center px-2 py-1 text-[10px] font-semibold"
                              style={primaryBtnStyle}
                            >
                              {widget.ctaLabel || 'Join plan'}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              } else if (widget.type === 'events') {
                const rows = resolveEventItems(data, liveModules, widget.eventId).slice(0, widget.limit ?? 4);
                sectionContent = (
                  <div className="p-5 space-y-3 border-b border-[#E4E7EC]" style={{ backgroundColor: vibe.surfaceHex }}>
                    <div>
                      <p className="text-[9px] font-semibold uppercase tracking-wide inline-flex items-center gap-1" style={{ color: vibe.accentHex }}>
                        <CalendarDays className="w-2.5 h-2.5" />
                        Live module · Events
                      </p>
                      <p className="text-xs font-bold" style={{ fontFamily: activeFont.displayCss, color: vibe.textHex }}>
                        {widget.heading || def.defaultHeading}
                      </p>
                      {(widget.subheading || def.defaultSubheading) && (
                        <p className="text-[10px] text-[#64748B]">{widget.subheading ?? def.defaultSubheading}</p>
                      )}
                    </div>
                    {rows.length === 0 ? (
                      <p className="text-[10px] text-[#64748B] border border-dashed border-[#CBD5E1] rounded-md p-3 bg-white">
                        Create an event form (with ticket tiers) in Forms Hub or add an Event offering in Services.
                      </p>
                    ) : (
                      <div className={`grid gap-2.5 ${gridColsClass}`}>
                        {rows.map((ev) => (
                          <div
                            key={ev.id}
                            className="bg-white border border-[#E4E7EC] p-3 flex flex-col gap-1.5"
                            style={{ borderRadius: `${radiusDef.cardPx}px` }}
                          >
                            <p className="text-[11px] font-bold text-[#0F172A]">{ev.title}</p>
                            {(ev.date || ev.venue) && (
                              <p className="text-[9px] text-[#64748B]">
                                {[ev.date, ev.time, ev.venue].filter(Boolean).join(' · ')}
                              </p>
                            )}
                            {ev.ticketSummary && (
                              <p className="text-[9px] text-[#475569] truncate">{ev.ticketSummary}</p>
                            )}
                            <div className="mt-auto pt-1 flex items-center justify-between gap-2">
                              <span className="font-mono-num text-[10px] font-bold" style={{ color: vibe.accentHex }}>
                                {ev.minPriceLabel}
                              </span>
                              <span
                                className="px-2 py-0.5 text-[9px] font-semibold"
                                style={{ backgroundColor: softTint, color: vibe.accentHex, borderRadius: `${radiusDef.btnPx}px` }}
                              >
                                {widget.ctaLabel || 'Get tickets'}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              } else if (widget.type === 'forms') {
                const forms = resolvePublicForms(settings.slug, liveModules);
                const chosen = (widget.formId ? forms.find((f) => f.id === widget.formId) : undefined) ?? forms[0];
                sectionContent = (
                  <div className="p-5 bg-white border-b border-[#E4E7EC]">
                    <div
                      className="border border-[#E4E7EC] p-4 space-y-2.5"
                      style={{ borderRadius: `${radiusDef.cardPx}px` }}
                    >
                      <div>
                        <p className="text-[9px] font-semibold uppercase tracking-wide inline-flex items-center gap-1" style={{ color: vibe.accentHex }}>
                          <FileSpreadsheet className="w-2.5 h-2.5" />
                          Live module · Form embed
                        </p>
                        <p className="text-xs font-bold" style={{ fontFamily: activeFont.displayCss, color: vibe.textHex }}>
                          {widget.heading || chosen?.title || def.defaultHeading}
                        </p>
                        {(widget.subheading || def.defaultSubheading) && (
                          <p className="text-[10px] text-[#64748B]">{widget.subheading ?? def.defaultSubheading}</p>
                        )}
                      </div>
                      {!chosen ? (
                        <p className="text-[10px] text-[#64748B] border border-dashed border-[#CBD5E1] rounded p-2.5">
                          Publish a custom form in Forms Hub — submissions will flow directly into your workspace.
                        </p>
                      ) : (
                        <div className="space-y-1.5 text-[10px]">
                          <div className="grid grid-cols-2 gap-1.5">
                            <div className="h-7 rounded border border-[#E4E7EC] bg-[#F8FAFC] px-2 flex items-center text-[#94A3B8]">
                              Full name *
                            </div>
                            <div className="h-7 rounded border border-[#E4E7EC] bg-[#F8FAFC] px-2 flex items-center text-[#94A3B8]">
                              WhatsApp / phone *
                            </div>
                          </div>
                          {chosen.fields.slice(0, 3).map((fd) => (
                            <div key={fd.id} className="h-7 rounded border border-[#E4E7EC] bg-[#F8FAFC] px-2 flex items-center text-[#64748B] truncate">
                              {fd.label}{fd.required ? ' *' : ''}
                            </div>
                          ))}
                          {chosen.fields.length > 3 && (
                            <p className="text-[9px] text-[#64748B]">+ {chosen.fields.length - 3} more live fields</p>
                          )}
                          <span className="inline-block px-3 py-1 text-[10px] font-semibold mt-1" style={primaryBtnStyle}>
                            {widget.ctaLabel || 'Submit form'}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              } else if (widget.type === 'enquiry') {
                sectionContent = (
                  <div className="p-5 bg-white border-b border-[#E4E7EC]">
                    <div
                      className="border border-[#E4E7EC] p-4 space-y-1.5"
                      style={{ borderRadius: `${radiusDef.cardPx}px` }}
                    >
                      <p className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: vibe.accentHex }}>
                        Direct booking &amp; WhatsApp
                      </p>
                      <p className="text-xs font-bold" style={{ fontFamily: activeFont.displayCss, color: vibe.textHex }}>
                        {widget.heading || vibe.enquiryHeading || copy.enquiryHeading}
                      </p>
                      <p className="text-[10px] text-[#64748B]">
                        {widget.subheading || vibe.enquirySubheading || copy.enquirySubheading}
                      </p>
                    </div>
                  </div>
                );
              }

              return (
                <div key={widget.id}>
                  {renderDropZone(idx)}
                  <div
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData(WIDGET_DRAG_MOVE_MIME, widget.id);
                      e.dataTransfer.effectAllowed = 'move';
                      setIsDraggingWidget(true);
                    }}
                    onDragEnd={() => {
                      setIsDraggingWidget(false);
                      setCanvasDropIdx(null);
                    }}
                    className="group relative hover:ring-1 hover:ring-inset hover:ring-[#0F5C4D]/50 transition-shadow"
                  >
                    <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity absolute top-1.5 right-2 z-10 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#0F172A]/85 text-white text-[9px] shadow">
                      <GripVertical className="w-3 h-3 cursor-grab" />
                      <span className="font-semibold pr-1">{def.shortLabel}</span>
                      {onNavigate && (() => {
                        const setupTarget = getWidgetSetupTarget(widget.type, settings.sector);
                        return (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onNavigate(setupTarget.tab);
                            }}
                            title={`Open ${setupTarget.label}`}
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 mr-0.5 rounded bg-[#0F5C4D] hover:bg-[#147462] text-white text-[9px] font-medium cursor-pointer"
                          >
                            <ExternalLink className="w-2.5 h-2.5" />
                            Set up
                          </button>
                        );
                      })()}
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveWidgetByOffset(idx, -1)}
                        className="p-0.5 hover:text-[#6EE7B7] disabled:opacity-30 cursor-pointer"
                        aria-label="Move section up"
                      >
                        <ArrowUp className="w-2.5 h-2.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === widgets.length - 1}
                        onClick={() => moveWidgetByOffset(idx, 1)}
                        className="p-0.5 hover:text-[#6EE7B7] disabled:opacity-30 cursor-pointer"
                        aria-label="Move section down"
                      >
                        <ArrowDown className="w-2.5 h-2.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleWidgetsChange(
                            widgets.map((w) => (w.id === widget.id ? { ...w, enabled: false } : w))
                          )
                        }
                        className="p-0.5 hover:text-amber-300 cursor-pointer"
                        title="Hide section"
                        aria-label="Hide section"
                      >
                        <EyeOff className="w-2.5 h-2.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleWidgetsChange(widgets.filter((w) => w.id !== widget.id))}
                        className="p-0.5 hover:text-rose-300 cursor-pointer"
                        title="Remove widget"
                        aria-label="Remove widget"
                      >
                        <Trash2 className="w-2.5 h-2.5" />
                      </button>
                    </div>
                    {sectionContent}
                  </div>
                </div>
              );
            })}

            {/* Final Canvas Drop Zone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setCanvasDropIdx(widgets.length);
              }}
              onDragLeave={() => setCanvasDropIdx((curr) => (curr === widgets.length ? null : curr))}
              onDrop={(e) => handleCanvasDrop(e, widgets.length)}
              className={`px-5 py-3 transition-colors ${
                canvasDropIdx === widgets.length
                  ? 'bg-[#EAF3F1]'
                  : isDraggingWidget
                    ? 'bg-[#F8FAFC]'
                    : 'bg-white'
              }`}
            >
              <div
                className={`rounded-md border-2 border-dashed py-2.5 text-center text-[10px] font-medium transition-colors ${
                  canvasDropIdx === widgets.length
                    ? 'border-[#0F5C4D] text-[#0F5C4D] bg-white'
                    : isDraggingWidget
                      ? 'border-[#0F5C4D]/60 text-[#0F5C4D]'
                      : 'border-[#E4E7EC] text-[#94A3B8]'
                }`}
              >
                {isDraggingWidget
                  ? 'Release to drop module widget at bottom of page'
                  : 'Drag Services, Products, Memberships, Events, or Forms here'}
              </div>
            </div>

            {vibe.showWhatsappBar && (
              <div
                className="px-5 py-3 flex items-center justify-between gap-2 text-white text-[11px]"
                style={{ backgroundColor: vibe.textHex }}
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">{vibe.footerTagline || copy.footerTagline}</p>
                  <p className="text-[10px] text-white/70 truncate">
                    WhatsApp {settings.whatsappNumber}
                    {vibe.contactEmail ? ` · ${vibe.contactEmail}` : ''}
                    {vibe.contactAddress ? ` · ${vibe.contactAddress}` : ''}
                  </p>
                </div>
                <span
                  className="px-2.5 py-1 text-[10px] font-semibold shrink-0"
                  style={{ backgroundColor: vibe.accentHex, borderRadius: `${radiusDef.btnPx}px` }}
                >
                  Chat now
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
