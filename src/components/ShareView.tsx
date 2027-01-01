import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Copy, Download, ExternalLink, Eye, ShoppingBag } from 'lucide-react';
import { COUNTRY_PROFILES, buildWhatsAppUrl } from '../data/countryConfig';
import { getSectorCopy, getSectorModuleCopy } from '../data/sectorCopy';
import type { OmniGrowData } from '../types/omnigrow';

interface ShareViewProps {
  data: OmniGrowData;
  onMarkShared: () => void;
  onCopyLink: () => void;
  onOpenPublicPreview: () => void;
  onNotify: (msg: string) => void;
}

export const ShareView: React.FC<ShareViewProps> = ({
  data,
  onMarkShared,
  onCopyLink,
  onOpenPublicPreview,
  onNotify,
}) => {
  const { settings } = data;
  const isSchool = settings.sector === 'school';
  const sectorCopy = getSectorCopy(settings);
  const modCopy = getSectorModuleCopy(sectorCopy);
  const isPropertyRental = sectorCopy.categoryKey === 'property_rental';
  const profile = COUNTRY_PROFILES[settings.country];
  const baseIntakeUrl = `${window.location.origin}${window.location.pathname}#/intake/${settings.slug}`;
  const [rentalLinkMode, setRentalLinkMode] = useState<'apply' | 'viewing'>('apply');
  const applyUrl = `${baseIntakeUrl}?mode=apply`;
  const viewingUrl = `${baseIntakeUrl}?mode=viewing`;
  const intakeUrl = isPropertyRental
    ? rentalLinkMode === 'viewing'
      ? viewingUrl
      : applyUrl
    : baseIntakeUrl;

  const buildDefaultMessage = (url: string, mode: 'apply' | 'viewing') => {
    if (isPropertyRental) {
      return mode === 'viewing'
        ? `Hi! Book a free viewing with ${settings.businessName} using this link: ${url}`
        : `Hi! Ready to apply for a unit with ${settings.businessName}? View rent, deposit, criteria & apply here: ${url}`;
    }
    return modCopy.isSchool
      ? `Hello! Please complete your ${sectorCopy.recordLabel.toLowerCase()} with ${settings.businessName} using this quick link: ${url}`
      : `Hi! Submit your ${sectorCopy.recordLabel.toLowerCase()} with ${settings.businessName} using our online link: ${url}`;
  };

  const [message, setMessage] = useState(() => buildDefaultMessage(intakeUrl, rentalLinkMode));
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  useEffect(() => {
    if (isPropertyRental) {
      setMessage(buildDefaultMessage(intakeUrl, rentalLinkMode));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rentalLinkMode, isPropertyRental]);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(intakeUrl, {
      width: 280,
      margin: 2,
      color: { dark: '#0F172A', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [intakeUrl]);

  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const suffix = isPropertyRental ? `-${rentalLinkMode}` : '';
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download = `${settings.slug}-${sectorCopy.recordLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-')}${suffix}-qr.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    onMarkShared();
    onNotify('Downloaded QR code PNG.');
  };

  const copySpecificUrl = (url: string, label: string) => {
    navigator.clipboard?.writeText(url).catch(() => {});
    onMarkShared();
    onNotify(`Copied ${label}.`);
  };

  const waHref = buildWhatsAppUrl(settings.whatsappNumber, message, profile.phoneCountryCode);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <p className="text-xs text-[#64748B]">
          Step 3 · {sectorCopy.customerLabel} {sectorCopy.recordLabel.toLowerCase()} link &amp; QR
        </p>
        <h1 className="font-display text-2xl md:text-3xl font-semibold tracking-tight text-[#0F172A]">
          {isPropertyRental ? 'Share viewing & application links' : 'Share intake link'}
        </h1>
        <p className="text-sm text-[#475569]">
          {isPropertyRental
            ? 'Send separate links for free viewings and full tenant applications on WhatsApp, or download a QR code for each.'
            : `Send your ${sectorCopy.recordLabel.toLowerCase()} link on WhatsApp or print the QR code so ${sectorCopy.customerLabelPlural.toLowerCase()} can complete it themselves.`}
        </p>
      </div>

      {isPropertyRental && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[
            {
              mode: 'viewing' as const,
              title: 'Book a viewing URL',
              hint: 'Free viewing request — no credit check, docs, or fee required.',
              url: viewingUrl,
            },
            {
              mode: 'apply' as const,
              title: 'Apply now URL',
              hint: 'Full rental application with unit terms, doc slots, credit consent & fee summary.',
              url: applyUrl,
            },
          ].map((card) => {
            const active = rentalLinkMode === card.mode;
            return (
              <div
                key={card.mode}
                onClick={() => setRentalLinkMode(card.mode)}
                className={`p-4 rounded-xl border text-left transition-colors cursor-pointer space-y-2.5 ${
                  active
                    ? 'bg-[#EAF3F1]/60 border-[#0F5C4D]'
                    : 'bg-white border-[#E4E7EC] hover:border-[#C6DDD7]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-[#0F172A]">{card.title}</p>
                    <p className="text-xs text-[#475569] mt-0.5">{card.hint}</p>
                  </div>
                  <span
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded-md shrink-0 ${
                      active ? 'bg-[#0F5C4D] text-white' : 'bg-[#F1F5F9] text-[#64748B]'
                    }`}
                  >
                    {active ? 'Active QR' : 'Select'}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={card.url}
                    onClick={(e) => e.stopPropagation()}
                    className="flex-1 h-8 px-2.5 rounded-md border border-[#D0D5DD] bg-white font-mono-num text-[11px] text-[#0F172A] min-w-0"
                  />
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      copySpecificUrl(card.url, card.title);
                    }}
                    className="h-8 px-2.5 rounded-md bg-white border border-[#E4E7EC] hover:border-[#0F5C4D] text-[11px] font-semibold text-[#0F172A] inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    Copy
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white border border-[#E4E7EC] rounded-xl p-6 space-y-5">
          <div className="space-y-2">
            <label className="block text-sm font-medium text-[#0F172A]">
              {isPropertyRental
                ? rentalLinkMode === 'viewing'
                  ? 'Direct viewing link'
                  : 'Direct application link'
                : 'Direct link'}
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                readOnly
                value={intakeUrl}
                className="flex-1 h-10 px-3 rounded-lg border border-[#D0D5DD] bg-[#F7F8FA] font-mono-num text-xs text-[#0F172A]"
              />
              <button
                type="button"
                onClick={() => {
                  if (isPropertyRental) {
                    copySpecificUrl(intakeUrl, rentalLinkMode === 'viewing' ? 'viewing link' : 'application link');
                  } else {
                    onCopyLink();
                    onMarkShared();
                  }
                }}
                className="px-4 py-2 h-10 text-xs font-semibold text-[#0F172A] bg-white border border-[#E4E7EC] hover:border-[#D0D5DD] rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Copy className="w-3.5 h-3.5 text-[#64748B]" />
                Copy link
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <label htmlFor="wa-message" className="block text-sm font-medium text-[#0F172A]">
              WhatsApp message
            </label>
            <textarea
              id="wa-message"
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full p-3 rounded-lg border border-[#D0D5DD] text-sm text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]/25 focus:border-[#0F5C4D]"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onMarkShared}
              className="px-4 py-2.5 text-sm font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B4A3E] rounded-lg inline-flex items-center gap-1.5"
            >
              Share on WhatsApp
              <ExternalLink className="w-4 h-4" />
            </a>
            <button
              type="button"
              onClick={() => {
                if (isPropertyRental) {
                  window.location.hash = `#/intake/${settings.slug}?mode=${rentalLinkMode}`;
                }
                onOpenPublicPreview();
              }}
              className="px-4 py-2.5 text-sm font-medium text-[#0F172A] bg-white border border-[#E4E7EC] hover:border-[#D0D5DD] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Eye className="w-4 h-4 text-[#64748B]" />
              Preview {isPropertyRental ? (rentalLinkMode === 'viewing' ? 'viewing form' : 'application form') : `form as ${sectorCopy.customerLabel.toLowerCase()}`}
            </button>
            <button
              type="button"
              onClick={() => {
                window.location.hash = `#/shop/${encodeURIComponent(settings.slug)}`;
              }}
              className="px-4 py-2.5 text-sm font-medium text-[#0F172A] bg-white border border-[#E4E7EC] hover:border-[#0F172A] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ShoppingBag className="w-4 h-4 text-[#0F5C4D]" />
              Open unified shop &amp; cart
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-[#E4E7EC] rounded-xl p-6 flex flex-col items-center text-center space-y-4">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-semibold text-[#0F172A]">
              {isPropertyRental
                ? rentalLinkMode === 'viewing'
                  ? 'Viewing QR code'
                  : 'Application QR code'
                : `${sectorCopy.recordLabel} QR code`}
            </h2>
            <p className="text-xs text-[#64748B]">
              {isPropertyRental
                ? 'Switch cards above to generate a separate QR for viewings vs applications.'
                : 'Print and place at reception or on flyers.'}
            </p>
          </div>

          <div className="p-3 bg-white border border-[#E4E7EC] rounded-lg">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`${settings.businessName} intake QR code`}
                className="w-52 h-52 block"
              />
            ) : (
              <div className="w-52 h-52 flex items-center justify-center text-xs text-[#64748B]">
                Generating QR...
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleDownloadQr}
            disabled={!qrDataUrl}
            className="px-4 py-2 text-xs font-semibold text-[#0F5C4D] bg-[#EAF3F1] hover:bg-[#DCECE8] rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            Download QR PNG
          </button>
        </div>
      </div>

      {/* All Public Portal, Checkout, Directory & Package Links */}
      <div className="bg-white border border-[#E4E7EC] rounded-xl p-6 space-y-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#0F172A]">
            All public portal &amp; package links
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Direct links to every customer-facing portal, checkout page, member directory, and published package.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {[
            {
              label: modCopy.portalLabel,
              hash: `#/portal/${isSchool ? 'parent' : 'customer'}?tenant=${encodeURIComponent(settings.slug)}`,
            },
            {
              label: 'One-Page Checkout',
              hash: `#/checkout/${encodeURIComponent(settings.slug)}`,
            },
            {
              label: 'Public Member Directory',
              hash: `#/members/${encodeURIComponent(settings.slug)}`,
            },
            {
              label: 'Member Access Gate',
              hash: `#/members/${encodeURIComponent(settings.slug)}?mode=gate`,
            },
            {
              label: 'Public Website Preview',
              hash: `#/site/${encodeURIComponent(settings.slug)}`,
            },
            ...(data.reservationEngine?.packages ?? [])
              .filter((p) => p.active)
              .map((p) => ({
                label: `Package: ${p.title}`,
                hash: `#/package/${encodeURIComponent(p.slug)}`,
              })),
          ].map((item) => {
            const fullUrl = `${window.location.origin}${window.location.pathname}${item.hash}`;
            return (
              <div
                key={item.hash}
                className="p-3.5 rounded-lg border border-[#E4E7EC] bg-[#F7F8FA]/60 flex flex-col justify-between gap-2.5 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-[#0F172A] truncate">{item.label}</p>
                  <p className="text-[11px] font-mono-num text-[#64748B] truncate mt-0.5">
                    {item.hash}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      window.location.hash = item.hash;
                    }}
                    className="px-2.5 py-1.5 rounded-md bg-[#0F5C4D] hover:bg-[#0B4A3E] text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    Open
                    <ExternalLink className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(fullUrl).catch(() => {});
                      onNotify(`Copied ${item.label} link.`);
                    }}
                    className="px-2.5 py-1.5 rounded-md bg-white border border-[#E4E7EC] hover:border-[#0F5C4D] text-[#0F172A] font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Copy className="w-3 h-3 text-[#64748B]" />
                    Copy
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
