import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  Check,
  ExternalLink,
  FileUp,
  Globe,
  Monitor,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import {
  LANDING_SHOWCASE_MODES,
  type LandingShowcaseItem,
} from '../data/sellingPageConfig';

type DisplayCurrency = 'USD' | 'ZAR' | 'UGX';

interface OnePageTemplatePreviewModalProps {
  initialModeId: LandingShowcaseItem['id'];
  displayCurrency: DisplayCurrency;
  onCurrencyChange: (curr: DisplayCurrency) => void;
  onClose: () => void;
  onUseTemplate: (mode: LandingShowcaseItem) => void;
}

const LIVE_CHECKOUT_SLUGS: Partial<Record<LandingShowcaseItem['id'], string>> = {
  salons: 'sable-hair-studio',
  schools: 'greenfield-academy',
};

const ACTION_COPY: Record<LandingShowcaseItem['id'], { primaryBtn: string; docLabel: string; notePlaceholder: string; depositPct: number }> = {
  rentals: {
    primaryBtn: 'Submit application & screening',
    docLabel: 'ID, payslip, or 3-month bank statement',
    notePlaceholder: 'Employer name, move-in date, household size…',
    depositPct: 100,
  },
  conventions: {
    primaryBtn: 'Confirm delegate registration',
    docLabel: 'Passport / ID or delegation brief',
    notePlaceholder: 'Country / chapter, title, dietary needs, gala seating…',
    depositPct: 50,
  },
  salons: {
    primaryBtn: 'Book & pay deposit',
    docLabel: 'Optional reference photo or consent slip',
    notePlaceholder: 'Preferred stylist, date, hair length or notes…',
    depositPct: 25,
  },
  schools: {
    primaryBtn: 'Submit enrolment & draft invoice',
    docLabel: 'Birth certificate, ID, or report card',
    notePlaceholder: 'Grade, guardian contact, boarding or day care…',
    depositPct: 0,
  },
  hospitality: {
    primaryBtn: 'Request direct reservation',
    docLabel: 'Guest ID / passport for check-in',
    notePlaceholder: 'Check-in/out dates, guests, airport transfer…',
    depositPct: 50,
  },
};

export function OnePageTemplatePreviewModal({
  initialModeId,
  displayCurrency,
  onCurrencyChange,
  onClose,
  onUseTemplate,
}: OnePageTemplatePreviewModalProps) {
  const [modeId, setModeId] = useState<LandingShowcaseItem['id']>(initialModeId);
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const [imgFailed, setImgFailed] = useState(false);

  const mode =
    LANDING_SHOWCASE_MODES.find((m) => m.id === modeId) ?? LANDING_SHOWCASE_MODES[0];
  const actionMeta = ACTION_COPY[mode.id];
  const liveSlug = LIVE_CHECKOUT_SLUGS[mode.id];
  const selectedOffer = mode.offerings[selectedIndex] ?? mode.offerings[0];

  useEffect(() => {
    setSelectedIndex(0);
    setImgFailed(false);
  }, [modeId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F172A]/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="One-page template preview"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-[#F7F8FA] border border-[#E4E7EC] rounded-2xl w-full max-w-6xl max-h-[94vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Preview toolbar */}
        <div className="bg-white border-b border-[#E4E7EC] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EDF0F4] rounded-lg" role="tablist" aria-label="Choose template preview">
              {LANDING_SHOWCASE_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  role="tab"
                  aria-selected={modeId === m.id}
                  onClick={() => setModeId(m.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap transition-colors ${
                    modeId === m.id
                      ? 'bg-white text-[#0F172A] shadow-xs'
                      : 'text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  {m.tabLabel}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:inline-flex p-0.5 bg-[#EDF0F4] rounded-lg">
              {(['USD', 'ZAR', 'UGX'] as DisplayCurrency[]).map((curr) => (
                <button
                  key={curr}
                  type="button"
                  onClick={() => onCurrencyChange(curr)}
                  className={`px-2 py-1 text-[11px] font-medium rounded-md cursor-pointer whitespace-nowrap ${
                    displayCurrency === curr ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#475569]'
                  }`}
                >
                  {curr}
                </button>
              ))}
            </div>

            <div className="hidden sm:inline-flex p-0.5 bg-[#EDF0F4] rounded-lg">
              <button
                type="button"
                aria-label="Desktop preview"
                onClick={() => setViewport('desktop')}
                className={`p-1.5 rounded-md cursor-pointer ${
                  viewport === 'desktop' ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#64748B]'
                }`}
              >
                <Monitor className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Mobile preview"
                onClick={() => setViewport('mobile')}
                className={`p-1.5 rounded-md cursor-pointer ${
                  viewport === 'mobile' ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#64748B]'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
              </button>
            </div>

            {liveSlug && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  window.location.hash = `#/checkout/${encodeURIComponent(liveSlug)}`;
                }}
                className="px-3 py-1.5 text-xs font-medium text-[#0F5C4D] bg-[#EAF3F1] hover:bg-[#DCECE8] rounded-lg inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                Live page
                <ExternalLink className="w-3 h-3" />
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              className="p-1.5 text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Preview canvas */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 flex justify-center">
          <div
            className={`w-full transition-all duration-200 ${
              viewport === 'mobile' ? 'max-w-[390px]' : 'max-w-4xl'
            }`}
          >
            <div className="bg-white border border-[#E4E7EC] rounded-2xl overflow-hidden shadow-sm">
              {/* Mock browser address bar */}
              <div className="px-4 py-2 border-b border-[#E4E7EC] bg-[#FBFDFE] flex items-center justify-between gap-2 text-[11px] text-[#64748B]">
                <span className="font-mono truncate">{mode.url}/#/checkout</span>
                <span className="shrink-0">Template preview</span>
              </div>

              {/* Hero media */}
              <div className="relative aspect-[16/9] max-h-[300px] w-full bg-[#E4E7EC] overflow-hidden">
                {imgFailed ? (
                  <div className="w-full h-full bg-gradient-to-br from-[#EAF3F1] to-[#E4E7EC] flex flex-col items-center justify-center p-6 text-center">
                    <Globe className="w-8 h-8 text-[#0F5C4D]/70 mb-2" />
                    <span className="text-sm font-medium text-[#334155]">{mode.imageFallbackLabel}</span>
                  </div>
                ) : (
                  <img
                    src={mode.image}
                    alt={mode.imageAlt}
                    referrerPolicy="no-referrer"
                    onError={() => setImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent" />
                <div className="absolute bottom-0 left-0 right-0 p-5 sm:p-6 text-white flex flex-wrap items-end justify-between gap-3">
                  <div className="space-y-1 max-w-xl">
                    <p className="text-xs font-medium text-white/85">{mode.categoryMeta}</p>
                    <h2 className="font-display text-xl sm:text-2xl font-bold leading-tight">
                      {mode.headline}
                    </h2>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-[11px] text-white/80">{mode.startingLabel}</p>
                    <p className="font-mono tabular-nums text-xl font-semibold">
                      {mode.startingPrices[displayCurrency]}
                    </p>
                  </div>
                </div>
              </div>

              {/* Interactive one-page checkout body */}
              <div className={`p-5 sm:p-6 grid gap-6 ${viewport === 'mobile' ? 'grid-cols-1' : 'md:grid-cols-12'}`}>
                {/* Step 1–3: Select offering & intake details */}
                <div className={`${viewport === 'mobile' ? '' : 'md:col-span-7'} space-y-5`}>
                  <div className="space-y-2.5">
                    <p className="text-xs font-semibold text-[#0F172A]">1. Choose an option</p>
                    <div className="divide-y divide-[#E4E7EC] border border-[#E4E7EC] rounded-xl overflow-hidden">
                      {mode.offerings.map((item, idx) => {
                        const active = idx === selectedIndex;
                        return (
                          <button
                            key={item.name}
                            type="button"
                            onClick={() => setSelectedIndex(idx)}
                            className={`w-full px-4 py-3 text-left flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                              active ? 'bg-[#F0F7F5]' : 'bg-white hover:bg-[#F8FAFC]'
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-[#0F172A] flex items-center gap-2">
                                {active && <Check className="w-3.5 h-3.5 text-[#0F5C4D] shrink-0" />}
                                <span className="truncate">{item.name}</span>
                              </p>
                              <p className="text-xs text-[#64748B] truncate">{item.detail}</p>
                            </div>
                            <span className="font-mono tabular-nums text-sm font-semibold text-[#0F5C4D] shrink-0">
                              {item.price[displayCurrency]}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-3">
                    <p className="text-xs font-semibold text-[#0F172A]">2. Your details &amp; preferred date</p>
                    <div className="grid sm:grid-cols-2 gap-3">
                      <div className="px-3 py-2 text-xs text-[#94A3B8] border border-[#E4E7EC] rounded-lg bg-[#FBFDFE]">
                        Full name
                      </div>
                      <div className="px-3 py-2 text-xs text-[#94A3B8] border border-[#E4E7EC] rounded-lg bg-[#FBFDFE]">
                        WhatsApp / phone (+code)
                      </div>
                    </div>
                    <div className="px-3 py-2 text-xs text-[#94A3B8] border border-[#E4E7EC] rounded-lg bg-[#FBFDFE] flex items-center gap-2">
                      <Calendar className="w-3.5 h-3.5 text-[#64748B]" />
                      <span>{actionMeta.notePlaceholder}</span>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold text-[#0F172A]">3. Supporting documents (optional)</p>
                    <div className="p-3.5 border border-dashed border-[#CBD5E1] rounded-xl bg-[#FBFDFE] flex items-center gap-3 text-xs text-[#475569]">
                      <FileUp className="w-4 h-4 text-[#0F5C4D] shrink-0" />
                      <span>{actionMeta.docLabel} — scanned into CRM &amp; Docs vault automatically.</span>
                    </div>
                  </div>
                </div>

                {/* Summary & action card */}
                <div className={`${viewport === 'mobile' ? '' : 'md:col-span-5'}`}>
                  <div className="border border-[#E4E7EC] rounded-xl p-4 bg-[#FBFDFE] space-y-4">
                    <div className="space-y-1">
                      <p className="text-xs text-[#64748B]">Selected item</p>
                      <p className="text-sm font-semibold text-[#0F172A]">{selectedOffer.name}</p>
                      <p className="text-xs text-[#64748B]">{selectedOffer.detail}</p>
                    </div>

                    <div className="pt-3 border-t border-[#E4E7EC] space-y-1.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-[#64748B]">Listed amount</span>
                        <span className="font-mono tabular-nums font-semibold text-[#0F172A]">
                          {selectedOffer.price[displayCurrency]}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[#64748B]">Payment rule</span>
                        <span className="text-[#0F172A] font-medium">
                          {actionMeta.depositPct === 0
                            ? 'Invoice drafted after submit'
                            : actionMeta.depositPct === 100
                              ? 'Full / hold payment'
                              : `${actionMeta.depositPct}% deposit to confirm`}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[#64748B]">Platform fee (direct)</span>
                        <span className="font-mono tabular-nums text-[#0F5C4D] font-medium">0%</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onUseTemplate(mode);
                      }}
                      className="w-full min-h-[42px] px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B4A3E] rounded-lg inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {actionMeta.primaryBtn}
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>

                    <div className="flex items-start gap-2 text-[11px] text-[#64748B] leading-relaxed">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#0F5C4D] shrink-0 mt-0.5" />
                      <span>{mode.workflowSummary}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom action bar */}
        <div className="bg-white border-t border-[#E4E7EC] px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[#64748B]">
            This is a preview of the one-page template. Submitting creates a live workspace in your account.
          </p>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-[#475569] hover:text-[#0F172A] cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onUseTemplate(mode);
              }}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B4A3E] rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              {mode.ctaLabel}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
