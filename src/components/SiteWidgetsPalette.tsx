import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Briefcase,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  Crown,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  GripVertical,
  Image as ImageIcon,
  MessageSquare,
  Plus,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { OmniGrowData, WorkspaceTab } from '../types/omnigrow';
import type {
  SiteModuleWidgetType,
  SiteWidgetInstance,
  WpThemeVibeConfig,
} from '../types/wpVibe';
import {
  SITE_WIDGET_CATALOG,
  createWidgetInstance,
  getModuleItemCount,
  getWidgetCatalogEntry,
  getWidgetSetupTarget,
  resolveEventItems,
  resolvePublicForms,
  type PublicLiveModulesSnapshot,
} from '../utils/siteWidgets';

export const WIDGET_DRAG_NEW_MIME = 'application/x-omnigrow-widget-new';
export const WIDGET_DRAG_MOVE_MIME = 'application/x-omnigrow-widget-move';

export function getWidgetIcon(type: SiteModuleWidgetType) {
  switch (type) {
    case 'services':
      return Briefcase;
    case 'products':
      return ShoppingBag;
    case 'memberships':
      return Crown;
    case 'events':
      return CalendarDays;
    case 'forms':
      return FileSpreadsheet;
    case 'trust':
      return Sparkles;
    case 'gallery':
      return ImageIcon;
    case 'enquiry':
      return MessageSquare;
    default:
      return FileSpreadsheet;
  }
}

interface SiteWidgetsPaletteProps {
  data: OmniGrowData;
  vibe: WpThemeVibeConfig;
  widgets: SiteWidgetInstance[];
  live?: PublicLiveModulesSnapshot;
  onWidgetsChange: (next: SiteWidgetInstance[]) => void;
  onVibeChange: (next: WpThemeVibeConfig) => void;
  onDragStartNew: (type: SiteModuleWidgetType) => void;
  onDragStartMove: (widgetId: string) => void;
  onDragEnd: () => void;
  onNavigate?: (tab: WorkspaceTab) => void;
  onNotify?: (msg: string) => void;
}

export const SiteWidgetsPalette: React.FC<SiteWidgetsPaletteProps> = ({
  data,
  vibe,
  widgets,
  live,
  onWidgetsChange,
  onVibeChange,
  onDragStartNew,
  onDragStartMove,
  onDragEnd,
  onNavigate,
  onNotify,
}) => {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);

  const coreCatalog = SITE_WIDGET_CATALOG.filter((c) => c.isCoreModule);
  const layoutCatalog = SITE_WIDGET_CATALOG.filter((c) => !c.isCoreModule);
  const availableForms = resolvePublicForms(data.settings.slug, live);
  const availableEvents = resolveEventItems(data, live);

  const addWidgetAt = (type: SiteModuleWidgetType, index?: number) => {
    const def = getWidgetCatalogEntry(type);
    const created = createWidgetInstance(type, {
      formId: type === 'forms' ? availableForms[0]?.id : undefined,
      eventId: type === 'events' ? undefined : undefined,
    });
    const next = [...widgets];
    const insertAt = typeof index === 'number' ? Math.max(0, Math.min(index, next.length)) : next.length;
    next.splice(insertAt, 0, created);
    onWidgetsChange(next);
    setExpandedId(created.id);
    onNotify?.(`Added ${def.label} widget to your website.`);
  };

  const moveWidget = (fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex || fromIndex < 0 || fromIndex >= widgets.length) return;
    const bounded = Math.max(0, Math.min(toIndex, widgets.length - 1));
    const next = [...widgets];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(bounded, 0, moved);
    onWidgetsChange(next);
  };

  const handleDropOnList = (e: React.DragEvent, targetIdx: number) => {
    e.preventDefault();
    setDragOverIdx(null);
    const newType = e.dataTransfer.getData(WIDGET_DRAG_NEW_MIME) as SiteModuleWidgetType;
    if (newType && SITE_WIDGET_CATALOG.some((c) => c.type === newType)) {
      addWidgetAt(newType, targetIdx);
      onDragEnd();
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
        onWidgetsChange(next);
      }
      onDragEnd();
    }
  };

  const updateWidget = (id: string, patch: Partial<SiteWidgetInstance>) => {
    onWidgetsChange(widgets.map((w) => (w.id === id ? { ...w, ...patch } : w)));
  };

  const removeWidget = (id: string) => {
    const target = widgets.find((w) => w.id === id);
    onWidgetsChange(widgets.filter((w) => w.id !== id));
    if (expandedId === id) setExpandedId(null);
    if (target) {
      onNotify?.(`Removed ${getWidgetCatalogEntry(target.type).shortLabel} widget.`);
    }
  };

  const resetDefaultStack = () => {
    onVibeChange({ ...vibe, widgets: undefined });
    onNotify?.('Reset page widgets to default live module layout.');
  };

  return (
    <div className="space-y-4">
      {/* Module Palette */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold text-[#0F172A]">
              Live module widgets
            </p>
            <p className="text-[10px] text-[#64748B]">
              Drag onto the preview canvas on the right, or click + Add.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-1.5">
          {coreCatalog.map((entry) => {
            const Icon = getWidgetIcon(entry.type);
            const count = getModuleItemCount(entry.type, data, live);
            const setupTarget = getWidgetSetupTarget(entry.type, data.settings.sector);
            return (
              <div
                key={entry.type}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(WIDGET_DRAG_NEW_MIME, entry.type);
                  e.dataTransfer.effectAllowed = 'copy';
                  onDragStartNew(entry.type);
                }}
                onDragEnd={onDragEnd}
                className="group flex items-center gap-2.5 p-2.5 rounded-lg border border-[#E4E7EC] bg-[#FBFDFE] hover:border-[#0F5C4D] hover:bg-[#EAF3F1]/35 transition-colors cursor-grab active:cursor-grabbing"
              >
                <GripVertical className="w-3.5 h-3.5 text-[#94A3B8] group-hover:text-[#0F5C4D] shrink-0" />
                <div className="w-7 h-7 rounded-md bg-[#EAF3F1] text-[#0F5C4D] flex items-center justify-center shrink-0">
                  <Icon className="w-3.5 h-3.5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-[#0F172A] truncate">
                      {entry.label}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-white border border-[#E4E7EC] text-[9px] font-mono-num text-[#475569] shrink-0">
                      {count ?? 0} live
                    </span>
                  </div>
                  <p className="text-[10px] text-[#64748B] truncate">{entry.description}</p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {onNavigate && (
                    <button
                      type="button"
                      draggable={false}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        onNavigate(setupTarget.tab);
                      }}
                      title={`Open ${setupTarget.label} to add or edit items`}
                      className="px-2 py-1 text-[10px] font-medium text-[#475569] bg-white border border-[#E4E7EC] hover:border-[#0F5C4D] hover:text-[#0F5C4D] rounded-md inline-flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <ExternalLink className="w-2.5 h-2.5" />
                      Set up
                    </button>
                  )}
                  <button
                    type="button"
                    draggable={false}
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      addWidgetAt(entry.type);
                    }}
                    className="px-2 py-1 text-[10px] font-semibold text-[#0F5C4D] bg-white border border-[#CFE2DD] hover:bg-[#0F5C4D] hover:text-white rounded-md inline-flex items-center gap-0.5 cursor-pointer transition-colors"
                  >
                    <Plus className="w-3 h-3" />
                    Add
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Extra Layout Blocks */}
      <div className="space-y-1.5 pt-2 border-t border-[#F1F5F9]">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-[#64748B]">
          Content &amp; layout blocks
        </p>
        <div className="grid grid-cols-2 gap-1.5">
          {layoutCatalog.map((entry) => {
            const Icon = getWidgetIcon(entry.type);
            return (
              <div
                key={entry.type}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(WIDGET_DRAG_NEW_MIME, entry.type);
                  e.dataTransfer.effectAllowed = 'copy';
                  onDragStartNew(entry.type);
                }}
                onDragEnd={onDragEnd}
                className="flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-lg border border-[#E4E7EC] bg-white hover:border-[#0F5C4D] text-[11px] cursor-grab active:cursor-grabbing"
              >
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <Icon className="w-3 h-3 text-[#64748B] shrink-0" />
                  <span className="font-medium text-[#0F172A] truncate">{entry.shortLabel}</span>
                </span>
                <button
                  type="button"
                  onClick={() => addWidgetAt(entry.type)}
                  className="text-[#0F5C4D] hover:bg-[#EAF3F1] rounded p-0.5 cursor-pointer shrink-0"
                  aria-label={`Add ${entry.label}`}
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Placed Page Order List */}
      <div className="space-y-2 pt-3 border-t border-[#E4E7EC]">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] font-semibold text-[#0F172A]">
            Page sections ({widgets.length})
          </p>
          <button
            type="button"
            onClick={resetDefaultStack}
            className="text-[10px] font-medium text-[#64748B] hover:text-[#0F5C4D] inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            Default order
          </button>
        </div>

        <div className="space-y-1.5">
          {widgets.map((widget, idx) => {
            const def = getWidgetCatalogEntry(widget.type);
            const Icon = getWidgetIcon(widget.type);
            const isExpanded = expandedId === widget.id;
            const liveCount = getModuleItemCount(widget.type, data, live);

            return (
              <div key={widget.id}>
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverIdx(idx);
                  }}
                  onDragLeave={() => setDragOverIdx((curr) => (curr === idx ? null : curr))}
                  onDrop={(e) => handleDropOnList(e, idx)}
                  className={`h-1.5 rounded-full transition-colors mb-1 ${
                    dragOverIdx === idx ? 'bg-[#0F5C4D]' : 'bg-transparent'
                  }`}
                />
                <div
                  draggable={!isExpanded}
                  onDragStart={(e) => {
                    if (isExpanded) {
                      e.preventDefault();
                      return;
                    }
                    e.dataTransfer.setData(WIDGET_DRAG_MOVE_MIME, widget.id);
                    e.dataTransfer.effectAllowed = 'move';
                    onDragStartMove(widget.id);
                  }}
                  onDragEnd={() => {
                    setDragOverIdx(null);
                    onDragEnd();
                  }}
                  className={`rounded-lg border transition-colors ${
                    widget.enabled
                      ? 'border-[#E4E7EC] bg-white'
                      : 'border-dashed border-[#CBD5E1] bg-[#F8FAFC] opacity-75'
                  }`}
                >
                  <div className="flex items-center gap-1.5 px-2 py-2">
                    <GripVertical className="w-3.5 h-3.5 text-[#94A3B8] cursor-grab shrink-0" />
                    <Icon className="w-3.5 h-3.5 text-[#0F5C4D] shrink-0" />
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : widget.id)}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <span className="text-[11px] font-semibold text-[#0F172A] block truncate">
                        {widget.heading || def.label}
                      </span>
                      <span className="text-[9px] text-[#64748B] uppercase tracking-wide">
                        {def.shortLabel}
                        {liveCount !== null ? ` · ${liveCount} live` : ''}
                      </span>
                    </button>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveWidget(idx, idx - 1)}
                        className="p-1 text-[#64748B] hover:text-[#0F172A] disabled:opacity-30 cursor-pointer"
                        aria-label="Move widget up"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === widgets.length - 1}
                        onClick={() => moveWidget(idx, idx + 1)}
                        className="p-1 text-[#64748B] hover:text-[#0F172A] disabled:opacity-30 cursor-pointer"
                        aria-label="Move widget down"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => updateWidget(widget.id, { enabled: !widget.enabled })}
                        className="p-1 text-[#64748B] hover:text-[#0F5C4D] cursor-pointer"
                        title={widget.enabled ? 'Hide section' : 'Show section'}
                        aria-label={widget.enabled ? 'Hide section' : 'Show section'}
                      >
                        {widget.enabled ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : widget.id)}
                        className="p-1 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                        aria-label="Configure widget"
                      >
                        {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => removeWidget(widget.id)}
                        className="p-1 text-[#94A3B8] hover:text-rose-600 cursor-pointer"
                        aria-label="Remove widget"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="px-3 pb-3 pt-2 border-t border-[#F1F5F9] space-y-2 bg-[#FBFDFE] rounded-b-lg">
                      {widget.type !== 'trust' && (
                        <>
                          <input
                            type="text"
                            value={widget.heading ?? def.defaultHeading}
                            onChange={(e) => updateWidget(widget.id, { heading: e.target.value })}
                            placeholder="Section heading"
                            className="w-full h-7 px-2 text-[11px] border border-[#E4E7EC] rounded bg-white"
                          />
                          {widget.type !== 'about' && widget.type !== 'gallery' && (
                            <input
                              type="text"
                              value={widget.subheading ?? def.defaultSubheading}
                              onChange={(e) => updateWidget(widget.id, { subheading: e.target.value })}
                              placeholder="Short subtitle"
                              className="w-full h-7 px-2 text-[11px] border border-[#E4E7EC] rounded bg-white"
                            />
                          )}
                        </>
                      )}

                      {widget.type === 'forms' && (
                        <label className="block space-y-1">
                          <span className="text-[10px] text-[#64748B]">Published form from Forms Hub</span>
                          <select
                            value={widget.formId ?? ''}
                            onChange={(e) => {
                              const picked = availableForms.find((f) => f.id === e.target.value);
                              updateWidget(widget.id, {
                                formId: e.target.value || undefined,
                                heading: picked?.title || widget.heading,
                              });
                            }}
                            className="w-full h-7 px-2 text-[11px] border border-[#E4E7EC] rounded bg-white"
                          >
                            <option value="">Auto (first published form)</option>
                            {availableForms.map((f) => (
                              <option key={f.id} value={f.id}>
                                {f.title} ({f.fields.length} fields)
                              </option>
                            ))}
                          </select>
                        </label>
                      )}

                      {widget.type === 'events' && availableEvents.length > 0 && (
                        <label className="block space-y-1">
                          <span className="text-[10px] text-[#64748B]">Event filter</span>
                          <select
                            value={widget.eventId ?? ''}
                            onChange={(e) => updateWidget(widget.id, { eventId: e.target.value || undefined })}
                            className="w-full h-7 px-2 text-[11px] border border-[#E4E7EC] rounded bg-white"
                          >
                            <option value="">All upcoming events</option>
                            {availableEvents.map((ev) => (
                              <option key={ev.id} value={ev.id}>
                                {ev.title}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}

                      {(widget.type === 'services' || widget.type === 'products') && (
                        <input
                          type="text"
                          value={widget.categoryFilter ?? ''}
                          onChange={(e) => updateWidget(widget.id, { categoryFilter: e.target.value })}
                          placeholder="Filter by category (blank = show all)"
                          className="w-full h-7 px-2 text-[11px] border border-[#E4E7EC] rounded bg-white"
                        />
                      )}

                      {def.isCoreModule && widget.type !== 'forms' && (
                        <div className="grid grid-cols-3 gap-1.5">
                          <label className="space-y-0.5">
                            <span className="text-[9px] text-[#64748B] block">Max items</span>
                            <select
                              value={widget.limit ?? def.defaultLimit}
                              onChange={(e) => updateWidget(widget.id, { limit: Number(e.target.value) })}
                              className="w-full h-7 px-1.5 text-[11px] border border-[#E4E7EC] rounded bg-white"
                            >
                              {[2, 3, 4, 6, 8, 12].map((n) => (
                                <option key={n} value={n}>
                                  {n}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="space-y-0.5">
                            <span className="text-[9px] text-[#64748B] block">Columns</span>
                            <select
                              value={widget.columns ?? def.defaultColumns}
                              onChange={(e) =>
                                updateWidget(widget.id, {
                                  columns: Number(e.target.value) === 2 ? 2 : 3,
                                })
                              }
                              className="w-full h-7 px-1.5 text-[11px] border border-[#E4E7EC] rounded bg-white"
                            >
                              <option value={2}>2 col</option>
                              <option value={3}>3 col</option>
                            </select>
                          </label>
                          <label className="space-y-0.5">
                            <span className="text-[9px] text-[#64748B] block">Button</span>
                            <input
                              type="text"
                              value={widget.ctaLabel ?? def.defaultCta}
                              onChange={(e) => updateWidget(widget.id, { ctaLabel: e.target.value })}
                              className="w-full h-7 px-1.5 text-[11px] border border-[#E4E7EC] rounded bg-white"
                            />
                          </label>
                        </div>
                      )}

                      {widget.type === 'forms' && (
                        <input
                          type="text"
                          value={widget.ctaLabel ?? def.defaultCta}
                          onChange={(e) => updateWidget(widget.id, { ctaLabel: e.target.value })}
                          placeholder="Submit button label"
                          className="w-full h-7 px-2 text-[11px] border border-[#E4E7EC] rounded bg-white"
                        />
                      )}

                      {onNavigate && (() => {
                        const setupTarget = getWidgetSetupTarget(widget.type, data.settings.sector);
                        return (
                          <div className="pt-2 border-t border-[#E4E7EC] flex items-center justify-between gap-2">
                            <span className="text-[10px] text-[#64748B]">
                              Content comes from <strong className="text-[#0F172A]">{setupTarget.label}</strong>
                            </span>
                            <button
                              type="button"
                              draggable={false}
                              onMouseDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                onNavigate(setupTarget.tab);
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#EAF3F1] hover:bg-[#DCECE8] text-[#0F5C4D] text-[10px] font-semibold cursor-pointer shrink-0"
                            >
                              <ExternalLink className="w-2.5 h-2.5" />
                              Open module
                            </button>
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
          {/* Final drop zone at bottom of stack */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOverIdx(widgets.length);
            }}
            onDragLeave={() => setDragOverIdx((curr) => (curr === widgets.length ? null : curr))}
            onDrop={(e) => handleDropOnList(e, widgets.length)}
            className={`rounded-lg border-2 border-dashed py-3 text-center text-[10px] font-medium transition-colors ${
              dragOverIdx === widgets.length
                ? 'border-[#0F5C4D] bg-[#EAF3F1] text-[#0F5C4D]'
                : 'border-[#E4E7EC] text-[#94A3B8]'
            }`}
          >
            Drop a module widget here to append
          </div>
        </div>
      </div>

      {/* Fixed Chrome Toggles */}
      <div className="space-y-1.5 pt-2 border-t border-[#E4E7EC]">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-[#64748B]">
          Hero &amp; floating controls
        </p>
        <label className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border border-[#E4E7EC] text-[11px] cursor-pointer hover:bg-[#F7F8FA]">
          <span className="font-medium text-[#0F172A]">Hero glance rates card</span>
          <input
            type="checkbox"
            checked={vibe.showGlanceCard}
            onChange={(e) => onVibeChange({ ...vibe, showGlanceCard: e.target.checked })}
            className="accent-[#0F5C4D]"
          />
        </label>
        <label className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border border-[#E4E7EC] text-[11px] cursor-pointer hover:bg-[#F7F8FA]">
          <span className="font-medium text-[#0F172A]">Floating WhatsApp bar</span>
          <input
            type="checkbox"
            checked={vibe.showWhatsappBar}
            onChange={(e) => onVibeChange({ ...vibe, showWhatsappBar: e.target.checked })}
            className="accent-[#0F5C4D]"
          />
        </label>
      </div>
    </div>
  );
};
