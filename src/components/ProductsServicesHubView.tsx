import React, { useMemo, useState } from 'react';
import {
  Archive,
  Copy,
  Layers,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { formatMoney, resolveWorkspaceCurrency } from '../data/countryConfig';
import type {
  OfferingFulfillmentKind,
  OmniGrowData,
  SalonService,
  WorkspaceTab,
} from '../types/omnigrow';
import { FULFILLMENT_META, FULFILLMENT_ORDER, resolveFulfillmentKind } from '../utils/bookingFulfillment';
import { AddItemWizardModal, type AddItemWizardMode } from './AddItemWizardModal';
import { ItemCommerceEditor } from './ItemCommerceEditor';
import { ProductsCatalogManager, type ProductsCatalogSubTab } from './ProductsCatalogManager';
import { ProductsServicesWizard } from './wizards/ProductsServicesWizard';
import { StockControlPanel } from './StockControlPanel';

type HubTab = 'all' | ProductsCatalogSubTab | 'wizard' | 'stock';

interface ProductsServicesHubViewProps {
  data: OmniGrowData;
  onUpdateData: (updater: (prev: OmniGrowData) => OmniGrowData) => void;
  onNavigate: (tab: WorkspaceTab) => void;
  onOpenSetupCurrency: () => void;
  onOpenPayments: () => void;
  onOpenTicketsWizard?: () => void;
  onNotify: (msg: string) => void;
  initialTab?: HubTab;
}

export const ProductsServicesHubView: React.FC<ProductsServicesHubViewProps> = ({
  data,
  onUpdateData,
  onNavigate,
  onOpenSetupCurrency,
  onOpenPayments,
  onOpenTicketsWizard,
  onNotify,
  initialTab = 'all',
}) => {
  const { settings } = data;
  const activeCurrency = resolveWorkspaceCurrency(
    settings,
    data.billingEngine?.config?.defaultCurrency
  );

  const [tab, setTab] = useState<HubTab>(initialTab);
  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | OfferingFulfillmentKind>('all');
  const [statusFilter, setStatusFilter] = useState<'active' | 'draft' | 'archived'>('active');
  const [expandedItemId, setExpandedItemId] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [wizardModal, setWizardModal] = useState<{
    mode: AddItemWizardMode;
    item?: SalonService;
    defaultType?: 'service' | 'product';
  } | null>(null);

  const activeItems = useMemo(
    () => data.services.filter((s) => !s.archived && !s.isDraft),
    [data.services]
  );
  const draftItems = useMemo(
    () => data.services.filter((s) => !s.archived && s.isDraft),
    [data.services]
  );
  const archivedItems = useMemo(
    () => data.services.filter((s) => Boolean(s.archived)),
    [data.services]
  );

  const bookingCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const b of data.bookings) {
      if (b.serviceId) map[b.serviceId] = (map[b.serviceId] ?? 0) + 1;
    }
    return map;
  }, [data.bookings]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.services.filter((s) => {
      if (statusFilter === 'archived' && !s.archived) return false;
      if (statusFilter === 'draft' && (s.archived || !s.isDraft)) return false;
      if (statusFilter === 'active' && (s.archived || s.isDraft)) return false;
      const kind = resolveFulfillmentKind({ service: s });
      if (kindFilter !== 'all' && kind !== kindFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        (s.category ?? '').toLowerCase().includes(q) ||
        (s.sku ?? '').toLowerCase().includes(q) ||
        (s.brand ?? '').toLowerCase().includes(q)
      );
    });
  }, [data.services, search, kindFilter, statusFilter]);

  const productCount = useMemo(
    () =>
      data.services.filter(
        (s) => !s.archived && resolveFulfillmentKind({ service: s }) === 'product'
      ).length,
    [data.services]
  );
  const serviceCount = useMemo(
    () =>
      data.services.filter(
        (s) => !s.archived && resolveFulfillmentKind({ service: s }) === 'service'
      ).length,
    [data.services]
  );
  const promoCount = useMemo(
    () => data.services.filter((s) => !s.archived && Boolean(s.bundleConfig?.isPromoBundle)).length,
    [data.services]
  );

  const handleWizardSave = (item: SalonService, isNew: boolean) => {
    onUpdateData((prev) => ({
      ...prev,
      services: isNew
        ? [...prev.services, item]
        : prev.services.map((x) => (x.id === item.id ? item : x)),
    }));
    setWizardModal(null);
    onNotify(
      item.isDraft
        ? `Saved "${item.name}" as draft.`
        : isNew
        ? `Published "${item.name}".`
        : `Updated "${item.name}".`
    );
  };

  const navItems: Array<{ id: HubTab; label: string }> = [
    { id: 'all', label: `All items (${activeItems.length})` },
    { id: 'catalog', label: 'Products & price tiers' },
    { id: 'promos', label: promoCount > 0 ? `Promo packages (${promoCount})` : 'Promo packages' },
    { id: 'variants', label: 'Variants & stock' },
    { id: 'stock', label: 'Stock control' },
    { id: 'import_woo', label: 'CSV & Woo export' },
    { id: 'wizard', label: 'Setup wizard' },
  ];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-white border border-[#E4E7EC] rounded-xl p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="flex-1 min-w-0 space-y-1">
            <h1 className="font-display text-xl sm:text-2xl font-semibold text-[#0F172A] tracking-tight">
              Products &amp; services
            </h1>
            <p className="text-sm text-[#475569] max-w-xl">
              Manage your services, products, price tiers, promo packages, and stock in one place.
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs text-[#64748B] font-mono tabular-nums">
              <span>{serviceCount} services</span>
              <span>·</span>
              <span>{productCount} products</span>
              <span>·</span>
              <span>{draftItems.length} drafts</span>
              <span>·</span>
              <span>
                Currency: <strong className="text-[#0F172A]">{activeCurrency}</strong>{' '}
                <button
                  type="button"
                  onClick={onOpenSetupCurrency}
                  className="font-sans font-medium text-[#0F5C4D] hover:underline cursor-pointer"
                >
                  Change
                </button>
              </span>
            </div>
          </div>

          <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 shrink-0">
            {onOpenTicketsWizard && (
              <button
                type="button"
                onClick={onOpenTicketsWizard}
                className="h-9 px-3 text-xs font-medium text-[#334155] bg-white border border-[#D0D5DD] hover:border-[#0F5C4D] hover:text-[#0F5C4D] rounded-lg cursor-pointer whitespace-nowrap shrink-0"
              >
                Tickets wizard
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('intake')}
              className="h-9 px-3 text-xs font-medium text-[#334155] bg-white border border-[#D0D5DD] hover:border-[#0F5C4D] hover:text-[#0F5C4D] rounded-lg cursor-pointer whitespace-nowrap shrink-0"
            >
              Intake forms
            </button>
            <button
              type="button"
              onClick={() => setTab(tab === 'wizard' ? 'all' : 'wizard')}
              className={`h-9 px-3.5 text-xs font-semibold rounded-lg border inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                tab === 'wizard'
                  ? 'border-[#0F5C4D] bg-[#EAF3F1] text-[#0F5C4D]'
                  : 'border-[#D0D5DD] bg-white text-[#334155] hover:border-[#0F5C4D] hover:text-[#0F5C4D]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              {tab === 'wizard' ? 'Back to catalog' : 'Setup wizard'}
            </button>
            <button
              type="button"
              onClick={() => setWizardModal({ mode: 'create' })}
              className="h-9 px-4 text-xs font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B4A3E] rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Add item
            </button>
          </div>
        </div>

        {/* Module Navigation Tabs */}
        <div className="mt-5 pt-4 border-t border-[#E4E7EC] flex flex-wrap items-center gap-1.5 overflow-x-auto">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`h-8 px-3 rounded-lg text-xs font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                tab === item.id
                  ? 'bg-[#0F172A] text-white'
                  : 'bg-[#F2F4F7] text-[#334155] hover:bg-[#E4E7EC]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tab Content */}
      {tab === 'wizard' ? (
        <ProductsServicesWizard
          data={data}
          onUpdateData={onUpdateData}
          onBackToHub={() => setTab('all')}
          onNavigate={onNavigate}
          onNotify={onNotify}
        />
      ) : tab === 'stock' ? (
        <div className="bg-white border border-[#E4E7EC] rounded-xl p-5 sm:p-6">
          <StockControlPanel data={data} onUpdateData={onUpdateData} onNotify={onNotify} />
        </div>
      ) : tab !== 'all' ? (
        <div className="bg-white border border-[#E4E7EC] rounded-xl p-5 sm:p-6">
          <ProductsCatalogManager
            key={tab}
            data={data}
            initialSubTab={tab}
            onUpdateData={onUpdateData}
            onEditItem={(item) => setWizardModal({ mode: 'edit', item })}
            onDuplicateItem={(item) => setWizardModal({ mode: 'duplicate', item })}
            onCreateProduct={() => setWizardModal({ mode: 'create', defaultType: 'product' })}
            onNotify={onNotify}
          />
        </div>
      ) : (
        <section className="bg-white border border-[#E4E7EC] rounded-xl p-5 sm:p-6 space-y-4">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, category, brand, or SKU..."
                  className="w-full h-9 pl-9 pr-3 text-xs bg-white border border-[#D0D5DD] rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                />
              </div>

              <select
                value={kindFilter}
                onChange={(e) =>
                  setKindFilter(e.target.value as 'all' | OfferingFulfillmentKind)
                }
                aria-label="Filter by item type"
                className="h-9 px-2.5 text-xs bg-white border border-[#D0D5DD] rounded-lg text-[#0F172A] cursor-pointer"
              >
                <option value="all">All types</option>
                {FULFILLMENT_ORDER.map((k) => (
                  <option key={k} value={k}>
                    {FULFILLMENT_META[k].shortLabel}
                  </option>
                ))}
              </select>

              <div className="inline-flex items-center gap-1 p-1 bg-[#F2F4F7] rounded-lg">
                {(
                  [
                    { id: 'active', label: `Active (${activeItems.length})` },
                    { id: 'draft', label: `Drafts (${draftItems.length})` },
                    { id: 'archived', label: `Archived (${archivedItems.length})` },
                  ] as const
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setStatusFilter(st.id)}
                    className={`h-7 px-2.5 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap transition-colors ${
                      statusFilter === st.id
                        ? 'bg-white text-[#0F172A] shadow-xs'
                        : 'text-[#475569]'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setWizardModal({ mode: 'create', defaultType: 'product' })}
                className="h-9 px-3 text-xs font-medium text-[#334155] bg-white border border-[#D0D5DD] hover:border-[#0F5C4D] hover:text-[#0F5C4D] rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Layers className="w-3.5 h-3.5" />
                New product
              </button>
            </div>
          </div>

          {/* Items list */}
          <div className="divide-y divide-[#E4E7EC] border-t border-b border-[#E4E7EC]">
            {filteredItems.length === 0 ? (
              <div className="py-12 text-center space-y-3">
                <p className="text-sm font-medium text-[#0F172A]">
                  {data.services.length === 0
                    ? 'No products or services yet'
                    : 'No matching items'}
                </p>
                <p className="text-xs text-[#64748B] max-w-md mx-auto">
                  {data.services.length === 0
                    ? 'Launch the guided Setup wizard to import ready-made templates in seconds, or click Add item to create your first listing.'
                    : 'Try adjusting your search or filter, or switch between Active, Drafts, and Archived.'}
                </p>
                {data.services.length === 0 && (
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setTab('wizard')}
                      className="h-9 px-4 text-xs font-semibold text-[#0F5C4D] bg-[#EAF3F1] hover:bg-[#DCECE8] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      Open setup wizard
                    </button>
                    <button
                      type="button"
                      onClick={() => setWizardModal({ mode: 'create' })}
                      className="h-9 px-4 text-xs font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B4A3E] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add item
                    </button>
                  </div>
                )}
              </div>
            ) : (
              filteredItems.map((s) => {
                const kind = resolveFulfillmentKind({ service: s });
                const meta = FULFILLMENT_META[kind] ?? FULFILLMENT_META.service;
                const isOpen = expandedItemId === s.id;
                const isConfirming = confirmRemoveId === s.id;
                const isServiceOnly =
                  kind === 'service' && (s.serviceLocation ?? 'salon') === 'salon';
                const bookingCount = bookingCounts[s.id] ?? 0;
                const c = s.commerce;
                const assignedStaffNames =
                  s.staffIds && s.staffIds.length > 0
                    ? s.staffIds
                        .map((id) => data.staff.find((st) => st.id === id)?.name)
                        .filter(Boolean)
                        .join(', ')
                    : '';
                const activeHints = [
                  c?.allowLayBy ? `Lay-by ${c.layByDepositPercent ?? 25}%` : '',
                  c?.allowDeposit ? `Deposit ${c.depositPercent ? `${c.depositPercent}%` : 'on'}` : '',
                  c?.allowMobileMoney ? 'MoMo' : '',
                  !isServiceOnly && c?.enablePickup ? 'Pickup' : '',
                  !isServiceOnly && c?.enablePinDelivery
                    ? `Pin delivery${c.pinDeliveryFee ? ` ${formatMoney(c.pinDeliveryFee, activeCurrency)}` : ''}`
                    : '',
                ].filter(Boolean);

                return (
                  <div key={s.id} className="py-3.5 space-y-2.5 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-medium text-[#0F172A]">{s.name}</p>
                          <span
                            className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${
                              s.archived
                                ? 'bg-[#F2F4F7] text-[#475569]'
                                : s.isDraft
                                ? 'bg-[#FEF3C7] text-[#92400E]'
                                : 'bg-[#EAF3F1] text-[#0F5C4D]'
                            }`}
                          >
                            {s.archived ? 'Archived' : s.isDraft ? 'Draft' : 'Active'}
                          </span>
                          {s.sku && (
                            <span className="text-[11px] text-[#64748B] font-mono">
                              {s.sku}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#64748B] font-mono tabular-nums mt-0.5">
                          {kind === 'product'
                            ? `${s.productStock ?? 0} in stock`
                            : `${s.durationMinutes} min`}{' '}
                          · Deposit {formatMoney(s.depositAmount, activeCurrency)} ·{' '}
                          <span className="font-sans">{meta.outcomeLabel}</span>
                          {kind !== 'product' && (
                            <span className="font-sans">
                              {' '}
                              · {assignedStaffNames || 'Any available'}
                            </span>
                          )}
                          {s.category && (
                            <span className="font-sans"> · {s.category}</span>
                          )}
                          {activeHints.length > 0 && (
                            <span className="font-sans text-[#0F5C4D]">
                              {' '}
                              · {activeHints.join(' · ')}
                            </span>
                          )}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {!s.archived ? (
                          <>
                            <button
                              type="button"
                              onClick={() => setExpandedItemId(isOpen ? null : s.id)}
                              className={`h-8 px-2.5 rounded-lg border text-xs font-medium cursor-pointer whitespace-nowrap ${
                                isOpen
                                  ? 'border-[#0F5C4D] bg-[#EAF3F1] text-[#0F5C4D]'
                                  : 'border-[#D0D5DD] bg-white text-[#334155] hover:border-[#0F5C4D]'
                              }`}
                            >
                              {isOpen
                                ? 'Done'
                                : isServiceOnly
                                ? 'Payment options'
                                : 'Pay & delivery'}
                            </button>
                            <select
                              value={kind}
                              onChange={(e) => {
                                const nextKind = e.target.value as OfferingFulfillmentKind;
                                onUpdateData((prev) => ({
                                  ...prev,
                                  services: prev.services.map((x) =>
                                    x.id === s.id ? { ...x, fulfillmentKind: nextKind } : x
                                  ),
                                }));
                              }}
                              aria-label={`Item type for ${s.name}`}
                              className="h-8 px-2.5 rounded-lg border border-[#D0D5DD] bg-white text-xs text-[#0F172A] cursor-pointer"
                            >
                              {FULFILLMENT_ORDER.map((k) => (
                                <option key={k} value={k}>
                                  {FULFILLMENT_META[k].shortLabel}
                                </option>
                              ))}
                            </select>
                            <span className="font-mono tabular-nums font-semibold text-[#0F172A] min-w-[68px] text-right">
                              {s.commerce?.priceMode === 'quote'
                                ? 'Quote'
                                : `${s.commerce?.priceMode === 'from' ? 'From ' : ''}${formatMoney(s.price, activeCurrency)}`}
                            </span>
                            <button
                              type="button"
                              onClick={() => setWizardModal({ mode: 'edit', item: s })}
                              className="p-1.5 text-[#475569] hover:text-[#0F5C4D] cursor-pointer"
                              aria-label={`Edit ${s.name}`}
                              title="Edit"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setWizardModal({ mode: 'duplicate', item: s })}
                              className="p-1.5 text-[#475569] hover:text-[#0F5C4D] cursor-pointer"
                              aria-label={`Duplicate ${s.name}`}
                              title="Duplicate"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRemoveId(isConfirming ? null : s.id)}
                              className="p-1.5 text-[#64748B] hover:text-[#B91C1C] cursor-pointer"
                              aria-label={`Delete or archive ${s.name}`}
                              title={bookingCount > 0 ? 'Archive item' : 'Delete item'}
                            >
                              {bookingCount > 0 ? (
                                <Archive className="w-4 h-4" />
                              ) : (
                                <Trash2 className="w-4 h-4" />
                              )}
                            </button>
                          </>
                        ) : (
                          <>
                            <span className="font-mono tabular-nums font-semibold text-[#64748B] min-w-[68px] text-right">
                              {formatMoney(s.price, activeCurrency)}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                onUpdateData((prev) => ({
                                  ...prev,
                                  services: prev.services.map((x) =>
                                    x.id === s.id ? { ...x, archived: false } : x
                                  ),
                                }));
                                onNotify(`Restored "${s.name}".`);
                              }}
                              className="h-8 px-2.5 rounded-lg border border-[#D0D5DD] bg-white text-xs font-medium text-[#0F5C4D] hover:border-[#0F5C4D] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              Restore
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {isConfirming && (
                      <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] flex flex-wrap items-center justify-between gap-3 text-xs">
                        <p className="text-[#991B1B]">
                          {bookingCount > 0
                            ? `"${s.name}" already has ${bookingCount} booking${bookingCount === 1 ? '' : 's'}. Archive it to keep past records intact.`
                            : `Delete "${s.name}"? You can also archive it instead.`}
                        </p>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveId(null)}
                            className="px-2.5 py-1.5 rounded-md border border-[#D0D5DD] bg-white text-[#334155] font-medium cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onUpdateData((prev) => ({
                                ...prev,
                                services: prev.services.map((x) =>
                                  x.id === s.id ? { ...x, archived: true } : x
                                ),
                              }));
                              setConfirmRemoveId(null);
                              onNotify(`Archived "${s.name}".`);
                            }}
                            className="px-2.5 py-1.5 rounded-md bg-[#0F5C4D] text-white font-semibold cursor-pointer"
                          >
                            Archive
                          </button>
                          {bookingCount === 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                onUpdateData((prev) => ({
                                  ...prev,
                                  services: prev.services.filter((x) => x.id !== s.id),
                                }));
                                setConfirmRemoveId(null);
                                onNotify(`Deleted "${s.name}".`);
                              }}
                              className="px-2.5 py-1.5 rounded-md bg-[#B91C1C] text-white font-semibold cursor-pointer"
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {isOpen && (
                      <ItemCommerceEditor
                        itemName={s.name}
                        country={settings.country}
                        value={s.commerce}
                        defaultDepositAmount={s.depositAmount}
                        hasMobileMoneyConfigured={Boolean(settings.payments.mobileMoneyNumber)}
                        fulfillmentKind={kind}
                        serviceLocation={s.serviceLocation}
                        onOpenPayments={onOpenPayments}
                        onChange={(nextCommerce) =>
                          onUpdateData((prev) => ({
                            ...prev,
                            services: prev.services.map((x) =>
                              x.id === s.id ? { ...x, commerce: nextCommerce } : x
                            ),
                          }))
                        }
                      />
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>
      )}

      {wizardModal && (
        <AddItemWizardModal
          mode={wizardModal.mode}
          initialItem={wizardModal.item}
          defaultType={wizardModal.defaultType}
          data={data}
          onSave={handleWizardSave}
          onClose={() => setWizardModal(null)}
        />
      )}
    </div>
  );
};
