import React, { useRef, useState } from 'react';
import {
  Image as ImageIcon,
  Plus,
  RotateCcw,
  Save,
  Sliders,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import type { ResolvedOnePageConfig } from '../utils/onePageConfig';
import { isSafeMediaUrl, parseEmbedVideoUrl } from '../utils/onePageConfig';

type CustomizerTab = 'content' | 'media' | 'options' | 'questions';

const COLOR_PRESETS = [
  { label: 'Charcoal', value: '#111827' },
  { label: 'Forest', value: '#0F5C4D' },
  { label: 'Slate', value: '#1E293B' },
  { label: 'Espresso', value: '#2C221E' },
  { label: 'Navy', value: '#0F2540' },
];

export const OnePageCustomizerDrawer: React.FC<{
  open: boolean;
  config: ResolvedOnePageConfig;
  currency: string;
  onChange: (next: ResolvedOnePageConfig) => void;
  onSave: () => void;
  onReset: () => void;
  onClose: () => void;
  saveStatus?: 'idle' | 'saved' | 'workspace_saved';
}> = ({ open, config, currency, onChange, onSave, onReset, onClose, saveStatus = 'idle' }) => {
  const [tab, setTab] = useState<CustomizerTab>('content');
  const [newTimeSlot, setNewTimeSlot] = useState('');
  const [newGalleryUrl, setNewGalleryUrl] = useState('');
  const [newGalleryCaption, setNewGalleryCaption] = useState('');
  const [uploadError, setUploadError] = useState('');

  const heroFileRef = useRef<HTMLInputElement | null>(null);
  const galleryFileRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const update = <K extends keyof ResolvedOnePageConfig>(key: K, value: ResolvedOnePageConfig[K]) => {
    onChange({ ...config, [key]: value });
  };

  const readImageFile = (file: File, onLoaded: (dataUrl: string) => void) => {
    setUploadError('');
    if (!file.type.startsWith('image/')) {
      setUploadError('Please pick a PNG, JPG, or WebP image.');
      return;
    }
    if (file.size > 1_200_000) {
      setUploadError('Please use an image under 1.2 MB so it saves quickly.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onLoaded(reader.result);
      }
    };
    reader.onerror = () => setUploadError('Could not read that image file.');
    reader.readAsDataURL(file);
  };

  const handleAddGalleryUrl = () => {
    const trimmed = newGalleryUrl.trim();
    if (!trimmed) return;
    if (!isSafeMediaUrl(trimmed)) {
      setUploadError('Enter a valid image link starting with https:// or upload a file.');
      return;
    }
    setUploadError('');
    update('galleryImages', [
      ...config.galleryImages,
      { id: `img_${Date.now()}`, url: trimmed, caption: newGalleryCaption.trim() || undefined },
    ]);
    setNewGalleryUrl('');
    setNewGalleryCaption('');
  };

  const handleAddTimeSlot = () => {
    const clean = newTimeSlot.trim();
    if (!clean || config.timeSlots.includes(clean)) return;
    update('timeSlots', [...config.timeSlots, clean]);
    setNewTimeSlot('');
  };

  const heroVideoParsed = parseEmbedVideoUrl(config.heroVideoUrl);
  const promoVideoParsed = parseEmbedVideoUrl(config.promoVideoUrl);

  return (
    <div
      className="fixed inset-y-0 right-0 z-50 w-full max-w-md bg-white border-l border-[#E4E7EC] shadow-2xl flex flex-col"
      role="dialog"
      aria-label="Customize one-page portal"
    >
      {/* Header */}
      <div className="px-5 py-4 border-b border-[#E4E7EC] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <Sliders className="w-4 h-4 text-[#0F172A] shrink-0" />
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-[#0F172A] truncate">Customize page</h2>
            <p className="text-xs text-[#64748B]">Updates preview live as you edit</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close customizer"
          className="w-8 h-8 rounded-lg border border-[#E4E7EC] flex items-center justify-center text-[#475569] hover:text-[#0F172A] hover:border-[#0F172A] cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Tabs */}
      <div className="px-5 pt-3 pb-2 border-b border-[#E4E7EC]">
        <div className="grid grid-cols-4 gap-1 p-1 bg-[#F2F4F7] rounded-lg">
          {(
            [
              { id: 'content', label: 'Content' },
              { id: 'media', label: 'Media' },
              { id: 'options', label: 'Options' },
              { id: 'questions', label: 'FAQ' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                tab === t.id
                  ? 'bg-white text-[#0F172A] shadow-xs'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5 text-sm">
        {uploadError && (
          <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C]">
            {uploadError}
          </div>
        )}

        {tab === 'content' && (
          <div className="space-y-4">
            <label className="block">
              <span className="text-xs font-medium text-[#334155]">Hero headline</span>
              <input
                type="text"
                value={config.headline}
                onChange={(e) => update('headline', e.target.value)}
                placeholder="A quiet stay, booked in minutes"
                className="mt-1 w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#0F172A]"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-[#334155]">Subtitle</span>
              <input
                type="text"
                value={config.subtitle}
                onChange={(e) => update('subtitle', e.target.value)}
                placeholder="Your Business · No account needed"
                className="mt-1 w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#0F172A]"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs font-medium text-[#334155]">Hero banner color</span>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    type="color"
                    value={config.heroBgColor}
                    onChange={(e) => update('heroBgColor', e.target.value)}
                    className="w-9 h-9 rounded-lg border border-[#CBD5E1] cursor-pointer p-0.5 bg-white shrink-0"
                  />
                  <input
                    type="text"
                    value={config.heroBgColor}
                    onChange={(e) => update('heroBgColor', e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#0F172A]"
                  />
                </div>
              </label>

              <label className="block">
                <span className="text-xs font-medium text-[#334155]">Button / accent</span>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    type="color"
                    value={config.accentColor}
                    onChange={(e) => update('accentColor', e.target.value)}
                    className="w-9 h-9 rounded-lg border border-[#CBD5E1] cursor-pointer p-0.5 bg-white shrink-0"
                  />
                  <input
                    type="text"
                    value={config.accentColor}
                    onChange={(e) => update('accentColor', e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#0F172A]"
                  />
                </div>
              </label>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {COLOR_PRESETS.map((preset) => (
                <button
                  key={preset.value}
                  type="button"
                  onClick={() => {
                    onChange({
                      ...config,
                      heroBgColor: preset.value,
                      accentColor: preset.value,
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs border border-[#E4E7EC] rounded-md hover:border-[#0F172A] cursor-pointer"
                >
                  <span
                    className="w-3 h-3 rounded-sm border border-black/10"
                    style={{ backgroundColor: preset.value }}
                  />
                  {preset.label}
                </button>
              ))}
            </div>

            <label className="block">
              <span className="text-xs font-medium text-[#334155]">
                Primary button text
              </span>
              <input
                type="text"
                value={config.ctaLabel}
                onChange={(e) => update('ctaLabel', e.target.value)}
                placeholder="Pay {amount} and book"
                className="mt-1 w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#0F172A]"
              />
              <span className="mt-1 block text-[11px] text-[#64748B]">
                Use {'{amount}'} where you want the live price inserted.
              </span>
            </label>

            <label className="block">
              <span className="text-xs font-medium text-[#334155]">Promo code hint</span>
              <input
                type="text"
                value={config.promoHint}
                onChange={(e) => update('promoHint', e.target.value)}
                placeholder="try WELCOME10"
                className="mt-1 w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#0F172A]"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-[#334155]">Cancellation / trust note</span>
              <textarea
                rows={2}
                value={config.trustNote}
                onChange={(e) => update('trustNote', e.target.value)}
                placeholder="Free cancellation up to 48 hours before check-in."
                className="mt-1 w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#0F172A]"
              />
            </label>

            <div className="pt-2 border-t border-[#E4E7EC] space-y-2.5">
              <label className="flex items-center gap-2.5 text-xs text-[#334155] cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.showDatePicker}
                  onChange={(e) => update('showDatePicker', e.target.checked)}
                  className="accent-[#0F172A]"
                />
                Show date picker in &quot;When&quot; step
              </label>

              <label className="flex items-center gap-2.5 text-xs text-[#334155] cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.showWhatsappReminder}
                  onChange={(e) => update('showWhatsappReminder', e.target.checked)}
                  className="accent-[#0F172A]"
                />
                Show WhatsApp reminder checkbox
              </label>

              {config.showWhatsappReminder && (
                <input
                  type="text"
                  value={config.whatsappReminderLabel}
                  onChange={(e) => update('whatsappReminderLabel', e.target.value)}
                  className="w-full px-3 py-1.5 text-xs border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#0F172A]"
                />
              )}
            </div>
          </div>
        )}

        {tab === 'media' && (
          <div className="space-y-5">
            {/* Hero Background Image */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#0F172A] inline-flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5" />
                  Hero background image
                </span>
                {config.heroImageUrl && (
                  <button
                    type="button"
                    onClick={() => update('heroImageUrl', '')}
                    className="text-[11px] text-[#B91C1C] hover:underline cursor-pointer"
                  >
                    Remove
                  </button>
                )}
              </div>
              <input
                type="url"
                value={config.heroImageUrl.startsWith('data:') ? '' : config.heroImageUrl}
                onChange={(e) => update('heroImageUrl', e.target.value)}
                placeholder="Paste image URL (https://...)"
                className="w-full px-3 py-2 text-xs border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#0F172A]"
              />
              <input
                ref={heroFileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) readImageFile(file, (url) => update('heroImageUrl', url));
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => heroFileRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F172A] bg-[#F7F8FA] border border-[#E4E7EC] hover:border-[#0F172A] rounded-lg cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload photo from device
              </button>
              {config.heroImageUrl && (
                <div className="h-24 rounded-lg overflow-hidden border border-[#E4E7EC] bg-[#F2F4F7]">
                  <img
                    src={config.heroImageUrl}
                    alt="Hero background preview"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
            </div>

            {/* Hero Background Video */}
            <div className="pt-4 border-t border-[#E4E7EC] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#0F172A] inline-flex items-center gap-1.5">
                  <Video className="w-3.5 h-3.5" />
                  Hero background video (optional)
                </span>
                {config.heroVideoUrl && (
                  <button
                    type="button"
                    onClick={() => update('heroVideoUrl', '')}
                    className="text-[11px] text-[#B91C1C] hover:underline cursor-pointer"
                  >
                    Remove
                  </button>
                )}
              </div>
              <input
                type="url"
                value={config.heroVideoUrl}
                onChange={(e) => update('heroVideoUrl', e.target.value)}
                placeholder="YouTube, Vimeo, or direct .mp4 URL"
                className="w-full px-3 py-2 text-xs border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#0F172A]"
              />
              {config.heroVideoUrl && !heroVideoParsed && (
                <p className="text-[11px] text-[#B91C1C]">
                  Use a valid YouTube, Vimeo, or .mp4/.webm link.
                </p>
              )}
              {heroVideoParsed && (
                <p className="text-[11px] text-[#0F5C4D]">
                  Ready: looping muted {heroVideoParsed.type} banner video.
                </p>
              )}
            </div>

            {/* Featured Promo Video */}
            <div className="pt-4 border-t border-[#E4E7EC] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#0F172A] inline-flex items-center gap-1.5">
                  <Video className="w-3.5 h-3.5" />
                  Featured video player
                </span>
                {config.promoVideoUrl && (
                  <button
                    type="button"
                    onClick={() => update('promoVideoUrl', '')}
                    className="text-[11px] text-[#B91C1C] hover:underline cursor-pointer"
                  >
                    Remove
                  </button>
                )}
              </div>
              <input
                type="url"
                value={config.promoVideoUrl}
                onChange={(e) => update('promoVideoUrl', e.target.value)}
                placeholder="YouTube, Vimeo, or .mp4 tour link"
                className="w-full px-3 py-2 text-xs border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#0F172A]"
              />
              {config.promoVideoUrl && !promoVideoParsed && (
                <p className="text-[11px] text-[#B91C1C]">
                  Use a valid YouTube, Vimeo, or .mp4/.webm link.
                </p>
              )}
              <p className="text-[11px] text-[#64748B]">
                Shows a clean playable video below your booking details.
              </p>
            </div>

            {/* Photo Gallery */}
            <div className="pt-4 border-t border-[#E4E7EC] space-y-3">
              <span className="text-xs font-semibold text-[#0F172A] block">
                Photo gallery ({config.galleryImages.length})
              </span>

              <div className="space-y-2">
                <input
                  type="url"
                  value={newGalleryUrl}
                  onChange={(e) => setNewGalleryUrl(e.target.value)}
                  placeholder="Image URL (https://...)"
                  className="w-full px-3 py-2 text-xs border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#0F172A]"
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newGalleryCaption}
                    onChange={(e) => setNewGalleryCaption(e.target.value)}
                    placeholder="Caption (optional)"
                    className="flex-1 min-w-0 px-3 py-1.5 text-xs border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#0F172A]"
                  />
                  <button
                    type="button"
                    onClick={handleAddGalleryUrl}
                    disabled={!newGalleryUrl.trim()}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0F172A] rounded-lg disabled:opacity-40 cursor-pointer shrink-0"
                  >
                    Add
                  </button>
                </div>
                <input
                  ref={galleryFileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      readImageFile(file, (url) => {
                        update('galleryImages', [
                          ...config.galleryImages,
                          { id: `img_${Date.now()}`, url, caption: file.name.replace(/\.[^.]+$/, '') },
                        ]);
                      });
                    }
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => galleryFileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F172A] bg-[#F7F8FA] border border-[#E4E7EC] hover:border-[#0F172A] rounded-lg cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload gallery photo
                </button>
              </div>

              {config.galleryImages.length > 0 && (
                <div className="space-y-2">
                  {config.galleryImages.map((img, idx) => (
                    <div
                      key={img.id}
                      className="flex items-center gap-2.5 p-2 rounded-lg border border-[#E4E7EC] bg-[#F8FAFC]"
                    >
                      <img
                        src={img.url}
                        alt={img.caption || `Gallery photo ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="w-12 h-12 rounded-md object-cover bg-[#E2E8F0] shrink-0"
                      />
                      <input
                        type="text"
                        value={img.caption || ''}
                        onChange={(e) => {
                          const next = [...config.galleryImages];
                          next[idx] = { ...img, caption: e.target.value };
                          update('galleryImages', next);
                        }}
                        placeholder="Caption"
                        className="flex-1 min-w-0 px-2 py-1 text-xs bg-white border border-[#CBD5E1] rounded focus:outline-none focus:border-[#0F172A]"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          update(
                            'galleryImages',
                            config.galleryImages.filter((item) => item.id !== img.id)
                          )
                        }
                        aria-label="Remove photo"
                        className="p-1.5 text-[#64748B] hover:text-[#B91C1C] cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'options' && (
          <div className="space-y-5">
            {/* Add-ons */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#0F172A]">Optional add-ons</span>
                <button
                  type="button"
                  onClick={() =>
                    update('addOns', [
                      ...config.addOns,
                      { id: `addon_${Date.now()}`, label: 'New add-on', price: 0 },
                    ])
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#0F172A] border border-[#E4E7EC] hover:border-[#0F172A] rounded-md cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  Add
                </button>
              </div>
              <p className="text-[11px] text-[#64748B]">
                Shown as checkboxes right below the options in Step 1 (e.g. Add Breakfast).
              </p>

              {config.addOns.length === 0 ? (
                <p className="text-xs text-[#94A3B8] py-2">No add-ons yet.</p>
              ) : (
                <div className="space-y-2">
                  {config.addOns.map((addon, idx) => (
                    <div key={addon.id} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={addon.label}
                        onChange={(e) => {
                          const next = [...config.addOns];
                          next[idx] = { ...addon, label: e.target.value };
                          update('addOns', next);
                        }}
                        placeholder="Add Breakfast"
                        className="flex-1 min-w-0 px-2.5 py-1.5 text-xs border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#0F172A]"
                      />
                      <div className="flex items-center gap-1 shrink-0">
                        <span className="text-[11px] text-[#64748B]">{currency}</span>
                        <input
                          type="number"
                          min={0}
                          value={addon.price}
                          onChange={(e) => {
                            const next = [...config.addOns];
                            next[idx] = { ...addon, price: Math.max(0, Number(e.target.value) || 0) };
                            update('addOns', next);
                          }}
                          className="w-20 px-2 py-1.5 text-xs font-mono tabular-nums border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#0F172A]"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          update(
                            'addOns',
                            config.addOns.filter((a) => a.id !== addon.id)
                          )
                        }
                        aria-label="Remove add-on"
                        className="p-1.5 text-[#64748B] hover:text-[#B91C1C] cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Time slots */}
            <div className="pt-4 border-t border-[#E4E7EC] space-y-2.5">
              <span className="text-xs font-semibold text-[#0F172A] block">Quick time slots</span>
              <div className="flex flex-wrap gap-2">
                {config.timeSlots.map((slot) => (
                  <span
                    key={slot}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono tabular-nums border border-[#CBD5E1] rounded-md bg-white"
                  >
                    {slot}
                    <button
                      type="button"
                      onClick={() =>
                        update(
                          'timeSlots',
                          config.timeSlots.filter((s) => s !== slot)
                        )
                      }
                      aria-label={`Remove ${slot}`}
                      className="text-[#64748B] hover:text-[#B91C1C] cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newTimeSlot}
                  onChange={(e) => setNewTimeSlot(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddTimeSlot();
                    }
                  }}
                  placeholder="e.g. 16:30"
                  className="flex-1 min-w-0 px-3 py-1.5 text-xs font-mono border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#0F172A]"
                />
                <button
                  type="button"
                  onClick={handleAddTimeSlot}
                  disabled={!newTimeSlot.trim()}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0F172A] rounded-lg disabled:opacity-40 cursor-pointer shrink-0"
                >
                  Add slot
                </button>
              </div>
            </div>
          </div>
        )}

        {tab === 'questions' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#0F172A]">Frequently asked questions</span>
              <button
                type="button"
                onClick={() =>
                  update('faqs', [
                    ...config.faqs,
                    { id: `faq_${Date.now()}`, question: '', answer: '' },
                  ])
                }
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#0F172A] border border-[#E4E7EC] hover:border-[#0F172A] rounded-md cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                Add Q&amp;A
              </button>
            </div>

            {config.faqs.length === 0 ? (
              <p className="text-xs text-[#94A3B8] py-2">No questions added yet.</p>
            ) : (
              <div className="space-y-3">
                {config.faqs.map((faq, idx) => (
                  <div
                    key={faq.id}
                    className="p-3 rounded-lg border border-[#E4E7EC] bg-[#F8FAFC] space-y-2"
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={faq.question}
                        onChange={(e) => {
                          const next = [...config.faqs];
                          next[idx] = { ...faq, question: e.target.value };
                          update('faqs', next);
                        }}
                        placeholder="What happens after I book?"
                        className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-medium bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#0F172A]"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          update(
                            'faqs',
                            config.faqs.filter((f) => f.id !== faq.id)
                          )
                        }
                        aria-label="Remove question"
                        className="p-1.5 text-[#64748B] hover:text-[#B91C1C] cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <textarea
                      rows={2}
                      value={faq.answer}
                      onChange={(e) => {
                        const next = [...config.faqs];
                        next[idx] = { ...faq, answer: e.target.value };
                        update('faqs', next);
                      }}
                      placeholder="Arrival details are sent to you."
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#0F172A]"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="px-5 py-4 border-t border-[#E4E7EC] bg-[#F8FAFC] space-y-2">
        {saveStatus !== 'idle' && (
          <p className="text-xs text-[#0F5C4D] font-medium text-center">
            {saveStatus === 'workspace_saved'
              ? 'Saved to your workspace and this browser.'
              : 'Saved in this browser.'}
          </p>
        )}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#475569] bg-white border border-[#E4E7EC] hover:border-[#0F172A] rounded-lg cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
          <button
            type="button"
            onClick={onSave}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F172A] hover:bg-[#1E293B] rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            Save changes
          </button>
        </div>
      </div>
    </div>
  );
};
