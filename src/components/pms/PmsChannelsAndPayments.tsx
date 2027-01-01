import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Lock,
  Printer,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { formatMoney } from '../../data/countryConfig';
import { uid } from '../../store/storage';
import type { OmniGrowData } from '../../types/omnigrow';
import type {
  PmsBooking,
  PmsIcalChannel,
  PmsIcalChannelPreset,
  PmsOneGatePaymentType,
  PmsOpsState,
  PmsZodomusConnection,
} from '../../types/pmsOps';
import {
  PMS_ICAL_PRESETS,
  applyVerifiedOneGateTransaction,
  assignSequentialInvoiceNumber,
  buildIcalFeedText,
  buildLedgerCsv,
  buildZodomusPushPayloadForRoom,
  defaultCurrencyForCountry,
  parseIcsDateBlocks,
  simpleDiffHash,
  todayDateStr,
} from '../../utils/pmsOps';
import { getAuthToken } from '../../utils/saasApi';

interface SharedProps {
  data: OmniGrowData;
  ops: PmsOpsState;
  mutatePms: (updater: (prev: PmsOpsState) => PmsOpsState) => void;
  onNotify: (msg: string) => void;
  serverStatus: { oneGateConfigured: boolean; zodomusConfigured: boolean } | null;
}

function authHeaders(): HeadersInit {
  const token = getAuthToken();
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

// ── Channels Sub-Tab (Two-way iCal + Zodomus Channel Manager) ──────────────
export const PmsChannelsTab: React.FC<SharedProps> = ({
  data,
  ops,
  mutatePms,
  onNotify,
  serverStatus,
}) => {
  const currency = defaultCurrencyForCountry(data.settings.country);
  const [newPreset, setNewPreset] = useState<PmsIcalChannelPreset>('airbnb');
  const [newChannelName, setNewChannelName] = useState('Airbnb');
  const [pullingKey, setPullingKey] = useState<string | null>(null);
  const [exportPreviewRoom, setExportPreviewRoom] = useState<string>('');
  const [exportPreviewSkip, setExportPreviewSkip] = useState<string>('');

  // Zodomus form
  const [zodChannelId, setZodChannelId] = useState('1');
  const [zodPropertyId, setZodPropertyId] = useState('');
  const [zodPriceModelId, setZodPriceModelId] = useState('1');
  const [zodEstateId, setZodEstateId] = useState(ops.estates[0]?.id ?? '');
  const [zodMarkup, setZodMarkup] = useState('15');
  const [zodSyncing, setZodSyncing] = useState<string | null>(null);

  const handleAddChannel = (e: React.FormEvent) => {
    e.preventDefault();
    const label =
      newChannelName.trim() ||
      PMS_ICAL_PRESETS.find((p) => p.id === newPreset)?.label ||
      'OTA Channel';
    const ch: PmsIcalChannel = {
      id: uid('ich'),
      preset: newPreset,
      name: label,
      roomUrls: {},
      syncStatus: {},
    };
    mutatePms((prev) => ({
      ...prev,
      icalChannels: [...prev.icalChannels, ch],
    }));
    onNotify(`Added iCal channel: ${label}`);
  };

  const handleUpdateRoomUrl = (channelId: string, roomId: string, url: string) => {
    mutatePms((prev) => {
      const target = prev.icalChannels.find((c) => c.id === channelId);
      const prevUrl = target?.roomUrls[roomId] ?? '';
      const removedOrChanged = prevUrl && prevUrl !== url.trim();
      const oldTag = prevUrl ? `ical:${simpleDiffHash(prevUrl)}` : '';
      return {
        ...prev,
        icalChannels: prev.icalChannels.map((c) =>
          c.id === channelId
            ? { ...c, roomUrls: { ...c.roomUrls, [roomId]: url.trim() } }
            : c
        ),
        // Remove imported blocks when a feed URL is removed or changed
        bookings: removedOrChanged
          ? prev.bookings.filter((b) => !(b.roomId === roomId && b.channelTag === oldTag && b.source === 'ical'))
          : prev.bookings,
      };
    });
  };

  const handlePullFeed = async (channel: PmsIcalChannel, roomId: string) => {
    const feedUrl = channel.roomUrls[roomId]?.trim();
    if (!feedUrl) {
      onNotify('Paste an external .ics URL first.');
      return;
    }
    const key = `${channel.id}:${roomId}`;
    setPullingKey(key);
    try {
      const resp = await fetch('/api/pms/ical/pull', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ url: feedUrl }),
      });
      const json = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        eventCount?: number;
        events?: Array<{ checkIn: string; checkOut: string; summary: string }>;
        syncedAt?: string;
      };
      if (!resp.ok || !json.ok) {
        // Keep previous blocks untouched when feed fails
        const msg = json.error || `Feed failed (HTTP ${resp.status}). Earlier blocks kept.`;
        mutatePms((prev) => ({
          ...prev,
          icalChannels: prev.icalChannels.map((c) =>
            c.id === channel.id
              ? {
                  ...c,
                  syncStatus: {
                    ...c.syncStatus,
                    [roomId]: { ok: false, message: msg, syncedAt: new Date().toISOString() },
                  },
                }
              : c
          ),
        }));
        onNotify(msg);
        return;
      }

      const tag = `ical:${simpleDiffHash(feedUrl)}`;
      const events = Array.isArray(json.events) ? json.events : [];
      const room = ops.rooms.find((r) => r.id === roomId);
      const nowIso = new Date().toISOString();

      mutatePms((prev) => {
        let nextOrder = prev.settings.nextOrderNumber;
        const kept = prev.bookings.filter(
          (b) => !(b.roomId === roomId && b.channelTag === tag && b.source === 'ical')
        );
        const imported: PmsBooking[] = events.map((ev) => {
          const orderNum = nextOrder;
          nextOrder += 1;
          return {
            id: uid('pmsb'),
            orderNumber: orderNum,
            orderKey: uid('k'),
            estateId: room?.estateId ?? prev.estates[0]?.id ?? 'est_main',
            roomId,
            checkIn: ev.checkIn,
            checkOut: ev.checkOut,
            guests: 1,
            guestName: `Channel: ${channel.name}`,
            guestEmail: '',
            guestPhone: '',
            notes: ev.summary || 'Imported via iCal',
            ratePlanId: '',
            ratePlanName: channel.name,
            cancellationDeadline: '',
            extras: [],
            nightsCount: Math.max(
              1,
              Math.round((Date.parse(`${ev.checkOut}T00:00:00Z`) - Date.parse(`${ev.checkIn}T00:00:00Z`)) / 86_400_000)
            ),
            roomSubtotalCents: 0,
            discountCents: 0,
            cleaningFeeCents: 0,
            extrasTotalCents: 0,
            taxCents: 0,
            totalCents: 0,
            depositDueCents: 0,
            balanceDueCents: 0,
            paidCents: 0,
            refundedCents: 0,
            currency,
            taxRatePercent: 0,
            taxInclusive: true,
            source: 'ical',
            channelTag: tag,
            status: 'confirmed',
            paymentAttempts: [],
            verifiedTxns: [],
            problemTxnIds: [],
            paymentNotes: [],
            createdAt: nowIso,
            updatedAt: nowIso,
          };
        });
        return {
          ...prev,
          settings: { ...prev.settings, nextOrderNumber: nextOrder },
          bookings: [...imported, ...kept],
          icalChannels: prev.icalChannels.map((c) =>
            c.id === channel.id
              ? {
                  ...c,
                  syncStatus: {
                    ...c.syncStatus,
                    [roomId]: {
                      ok: true,
                      message: `Synced ${events.length} block(s)`,
                      syncedAt: json.syncedAt || nowIso,
                    },
                  },
                }
              : c
          ),
        };
      });
      onNotify(`Synced ${channel.name}: ${events.length} future event(s) imported.`);
    } catch {
      onNotify('Network error pulling iCal feed. Earlier blocks kept.');
    } finally {
      setPullingKey(null);
    }
  };

  const handleCopyExportUrl = async (channel: PmsIcalChannel, roomId: string) => {
    const feedUrl = channel.roomUrls[roomId]?.trim();
    const skipTag = feedUrl ? `ical:${simpleDiffHash(feedUrl)}` : channel.id;
    try {
      const resp = await fetch('/api/pms/ical/token', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ roomId, skip: skipTag }),
      });
      const json = (await resp.json().catch(() => ({}))) as { exportPath?: string; error?: string };
      if (!resp.ok || !json.exportPath) {
        onNotify(json.error || 'Sign in to generate an export feed token.');
        return;
      }
      const fullUrl = `${window.location.origin}${json.exportPath}`;
      await navigator.clipboard?.writeText(fullUrl).catch(() => {});
      onNotify(`Copied echo-loop-safe export URL for ${channel.name} (skips its own nights).`);
    } catch {
      onNotify('Could not generate iCal export link.');
    }
  };

  const handleDownloadRoomIcs = (roomId: string, skipChannelTag?: string) => {
    const room = ops.rooms.find((r) => r.id === roomId);
    if (!room) return;
    const text = buildIcalFeedText({
      room,
      rooms: ops.rooms,
      bookings: ops.bookings,
      skipChannelTag,
    });
    const blob = new Blob([text], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${room.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.ics`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`Downloaded .ics calendar for ${room.name}.`);
  };

  // Sample import helper from pasted .ics text (offline-friendly)
  const [pasteRoomId, setPasteRoomId] = useState(ops.rooms[0]?.id ?? '');
  const [pasteText, setPasteText] = useState('');
  const handleImportPastedIcs = () => {
    if (!pasteRoomId || !pasteText.includes('END:VCALENDAR')) {
      onNotify('Paste valid RFC 5545 calendar content containing END:VCALENDAR.');
      return;
    }
    const blocks = parseIcsDateBlocks(pasteText);
    const room = ops.rooms.find((r) => r.id === pasteRoomId);
    const nowIso = new Date().toISOString();
    const tag = `ical:manual-${simpleDiffHash(pasteRoomId)}`;
    mutatePms((prev) => {
      let nextOrder = prev.settings.nextOrderNumber;
      const added: PmsBooking[] = blocks.map((ev) => {
        const orderNum = nextOrder;
        nextOrder += 1;
        return {
          id: uid('pmsb'),
          orderNumber: orderNum,
          orderKey: uid('k'),
          estateId: room?.estateId ?? prev.estates[0]?.id ?? 'est_main',
          roomId: pasteRoomId,
          checkIn: ev.checkIn,
          checkOut: ev.checkOut,
          guests: 1,
          guestName: ev.summary || 'Manual iCal Block',
          guestEmail: '',
          guestPhone: '',
          notes: 'Imported from pasted .ics',
          ratePlanId: '',
          ratePlanName: 'iCal Import',
          cancellationDeadline: '',
          extras: [],
          nightsCount: Math.max(
            1,
            Math.round((Date.parse(`${ev.checkOut}T00:00:00Z`) - Date.parse(`${ev.checkIn}T00:00:00Z`)) / 86_400_000)
          ),
          roomSubtotalCents: 0,
          discountCents: 0,
          cleaningFeeCents: 0,
          extrasTotalCents: 0,
          taxCents: 0,
          totalCents: 0,
          depositDueCents: 0,
          balanceDueCents: 0,
          paidCents: 0,
          refundedCents: 0,
          currency,
          taxRatePercent: 0,
          taxInclusive: true,
          source: 'ical',
          channelTag: tag,
          status: 'confirmed',
          paymentAttempts: [],
          verifiedTxns: [],
          problemTxnIds: [],
          paymentNotes: [],
          createdAt: nowIso,
          updatedAt: nowIso,
        };
      });
      return {
        ...prev,
        settings: { ...prev.settings, nextOrderNumber: nextOrder },
        bookings: [...added, ...prev.bookings],
      };
    });
    setPasteText('');
    onNotify(`Imported ${blocks.length} future date block(s).`);
  };

  // Zodomus connection CRUD + diff sync
  const handleAddZodomus = (e: React.FormEvent) => {
    e.preventDefault();
    const channelId = Math.max(1, Number(zodChannelId) || 1);
    const prop = zodPropertyId.trim();
    if (!prop) {
      onNotify('Enter the Zodomus Property ID.');
      return;
    }
    const key = `${channelId}-${prop}`;
    if (ops.zodomusConnections.some((c) => c.key === key)) {
      onNotify('That Zodomus connection already exists.');
      return;
    }
    const conn: PmsZodomusConnection = {
      key,
      channelId,
      propertyId: prop,
      priceModelId: Math.max(1, Number(zodPriceModelId) || 1),
      estateId: zodEstateId || ops.estates[0]?.id || 'est_main',
      markupPercent: Math.max(0, Number(zodMarkup) || 0),
      pushEnabled: true,
      lastHashes: {},
    };
    mutatePms((prev) => ({
      ...prev,
      zodomusConnections: [...prev.zodomusConnections, conn],
    }));
    setZodPropertyId('');
    onNotify(`Added Zodomus connection ${key}.`);
  };

  const handleSyncZodomus = async (conn: PmsZodomusConnection) => {
    setZodSyncing(conn.key);
    try {
      const targetRooms = ops.rooms.filter((r) => !conn.estateId || r.estateId === conn.estateId);
      const changedPayloads = [];
      const nextHashes: Record<string, { free?: string; price?: string }> = { ...conn.lastHashes };
      let skippedCount = 0;

      for (const room of targetRooms) {
        const diff = buildZodomusPushPayloadForRoom(
          room,
          ops.rooms,
          ops.bookings,
          conn.markupPercent,
          currency
        );
        const prevH = conn.lastHashes[room.id] ?? {};
        const freeChanged = prevH.free !== diff.availabilityHash;
        const priceChanged = prevH.price !== diff.rateHash;
        if (!freeChanged && !priceChanged) {
          skippedCount += 1;
          continue;
        }
        changedPayloads.push({
          roomId: room.id,
          roomName: room.name,
          zodRoomId: room.zodomusMap?.[conn.key]?.roomId ?? room.id,
          rateIds: room.zodomusMap?.[conn.key]?.rateIds ?? [],
          currency,
          availabilityRanges: freeChanged ? diff.availabilityRanges : [],
          rateRanges: priceChanged ? diff.rateRanges : [],
          availabilityHash: diff.availabilityHash,
          rateHash: diff.rateHash,
        });
        nextHashes[room.id] = { free: diff.availabilityHash, price: diff.rateHash };
      }

      const resp = await fetch('/api/pms/zodomus/sync', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          channelId: conn.channelId,
          propertyId: conn.propertyId,
          markupPercent: conn.markupPercent,
          pushEnabled: conn.pushEnabled,
          rooms: changedPayloads,
        }),
      });
      const json = (await resp.json().catch(() => ({}))) as {
        mode?: string;
        message?: string;
        error?: string;
        pushedAvailabilityCount?: number;
        pushedRateCount?: number;
        syncedAt?: string;
      };
      if (!resp.ok) {
        onNotify(json.error || 'Zodomus sync failed.');
        return;
      }
      const summary =
        json.mode === 'staged'
          ? `Staged diff: ${changedPayloads.length} room(s) changed, ${skippedCount} unchanged. (Set ZODOMUS_API_USER / ZODOMUS_API_PASSWORD for live push.)`
          : `Live sync OK: pushed ${json.pushedAvailabilityCount ?? 0} availability & ${json.pushedRateCount ?? 0} rate range(s).`;

      mutatePms((prev) => ({
        ...prev,
        zodomusConnections: prev.zodomusConnections.map((c) =>
          c.key === conn.key
            ? {
                ...c,
                lastHashes: json.mode === 'live' ? nextHashes : c.lastHashes,
                lastSyncMessage: summary,
                lastSyncAt: json.syncedAt || new Date().toISOString(),
              }
            : c
        ),
      }));
      onNotify(summary);
    } catch {
      onNotify('Network error during Zodomus sync.');
    } finally {
      setZodSyncing(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* iCal channels */}
      <div className="bg-white border border-[#E4E7EC] rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#0F172A]">Two-way iCal sync (OTAs)</h3>
            <p className="text-xs text-[#64748B]">
              Export feeds automatically exclude a channel&apos;s own imported nights to prevent echo loops. Failed pulls keep prior blocks intact.
            </p>
          </div>
          <span className="text-[11px] font-medium px-2.5 py-1 rounded-md bg-[#EAF3F1] text-[#0F5C4D] whitespace-nowrap">
            {ops.icalChannels.length} channel(s)
          </span>
        </div>

        <form onSubmit={handleAddChannel} className="flex flex-wrap gap-2 items-center">
          <select
            value={newPreset}
            onChange={(e) => {
              const p = e.target.value as PmsIcalChannelPreset;
              setNewPreset(p);
              const found = PMS_ICAL_PRESETS.find((x) => x.id === p);
              if (found) setNewChannelName(found.label);
            }}
            className="px-3 py-2 text-xs border border-[#D0D5DD] rounded-lg bg-white"
          >
            {PMS_ICAL_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={newChannelName}
            onChange={(e) => setNewChannelName(e.target.value)}
            placeholder="Channel label"
            className="px-3 py-2 text-xs border border-[#D0D5DD] rounded-lg flex-1 min-w-[160px]"
          />
          <button
            type="submit"
            className="px-3.5 py-2 text-xs font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B473C] rounded-lg cursor-pointer"
          >
            Add iCal channel
          </button>
        </form>

        {ops.icalChannels.length > 0 && (
          <div className="space-y-4">
            {ops.icalChannels.map((ch) => (
              <div key={ch.id} className="border border-[#E4E7EC] rounded-lg p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-[#0F172A]">{ch.name}</p>
                  <button
                    type="button"
                    onClick={() =>
                      mutatePms((prev) => ({
                        ...prev,
                        icalChannels: prev.icalChannels.filter((c) => c.id !== ch.id),
                      }))
                    }
                    className="text-xs text-rose-600 hover:text-rose-800 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Remove
                  </button>
                </div>
                <div className="space-y-2">
                  {ops.rooms.map((room) => {
                    const syncKey = `${ch.id}:${room.id}`;
                    const st = ch.syncStatus[room.id];
                    return (
                      <div key={room.id} className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center text-xs">
                        <span className="md:col-span-3 font-medium text-[#334155] truncate">
                          {room.name}
                        </span>
                        <input
                          type="url"
                          value={ch.roomUrls[room.id] ?? ''}
                          onChange={(e) => handleUpdateRoomUrl(ch.id, room.id, e.target.value)}
                          placeholder="https://.../calendar.ics"
                          className="md:col-span-5 px-2.5 py-1.5 border border-[#D0D5DD] rounded-md text-xs"
                        />
                        <div className="md:col-span-4 flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            disabled={pullingKey === syncKey}
                            onClick={() => handlePullFeed(ch, room.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#0F5C4D] text-white rounded-md font-medium cursor-pointer disabled:opacity-50"
                          >
                            <RefreshCw className={`w-3 h-3 ${pullingKey === syncKey ? 'animate-spin' : ''}`} />
                            Pull
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCopyExportUrl(ch, room.id)}
                            className="inline-flex items-center gap-1 px-2 py-1.5 border border-[#D0D5DD] text-[#334155] rounded-md cursor-pointer hover:bg-[#F8FAFC]"
                            title="Copy echo-loop-safe export URL"
                          >
                            <Copy className="w-3 h-3" /> Export URL
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleDownloadRoomIcs(
                                room.id,
                                ch.roomUrls[room.id] ? `ical:${simpleDiffHash(ch.roomUrls[room.id])}` : undefined
                              )
                            }
                            className="inline-flex items-center gap-1 px-2 py-1.5 border border-[#D0D5DD] text-[#334155] rounded-md cursor-pointer hover:bg-[#F8FAFC]"
                            title="Download .ics snapshot"
                          >
                            <Download className="w-3 h-3" />
                          </button>
                        </div>
                        {st && (
                          <p
                            className={`md:col-span-12 text-[11px] ${
                              st.ok ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {st.message} ({new Date(st.syncedAt).toLocaleString()})
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Paste / offline .ics importer & export preview */}
        <details className="border border-[#E4E7EC] rounded-lg p-3 bg-[#F8FAFC]">
          <summary className="text-xs font-semibold text-[#0F5C4D] cursor-pointer">
            Paste .ics calendar text or preview room export
          </summary>
          <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="space-y-2">
              <label className="block font-medium text-[#334155]">Import into room</label>
              <select
                value={pasteRoomId}
                onChange={(e) => setPasteRoomId(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-[#D0D5DD] rounded-md bg-white"
              >
                {ops.rooms.map((r) => (
                  <option key={r.id} value={r.id}>{r.name}</option>
                ))}
              </select>
              <textarea
                rows={4}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder={'BEGIN:VCALENDAR\nBEGIN:VEVENT\nDTSTART;VALUE=DATE:20270210\nDTEND;VALUE=DATE:20270213\nSUMMARY:Airbnb guest\nEND:VEVENT\nEND:VCALENDAR'}
                className="w-full px-2.5 py-1.5 border border-[#D0D5DD] rounded-md bg-white font-mono text-[11px]"
              />
              <button
                type="button"
                onClick={handleImportPastedIcs}
                className="px-3 py-1.5 bg-[#0F5C4D] text-white font-semibold rounded-md cursor-pointer"
              >
                Import date blocks
              </button>
            </div>
            <div className="space-y-2">
              <label className="block font-medium text-[#334155]">Preview echo-safe export (.ics)</label>
              <div className="flex gap-2">
                <select
                  value={exportPreviewRoom || ops.rooms[0]?.id || ''}
                  onChange={(e) => setExportPreviewRoom(e.target.value)}
                  className="flex-1 px-2.5 py-1.5 border border-[#D0D5DD] rounded-md bg-white"
                >
                  {ops.rooms.map((r) => (
                    <option key={r.id} value={r.id}>{r.name}</option>
                  ))}
                </select>
                <select
                  value={exportPreviewSkip}
                  onChange={(e) => setExportPreviewSkip(e.target.value)}
                  className="px-2.5 py-1.5 border border-[#D0D5DD] rounded-md bg-white"
                >
                  <option value="">No skip</option>
                  {ops.icalChannels.map((c) => (
                    <option key={c.id} value={c.id}>Skip {c.name}</option>
                  ))}
                </select>
              </div>
              <pre className="p-2 bg-white border border-[#E4E7EC] rounded-md text-[10px] font-mono max-h-36 overflow-auto whitespace-pre-wrap">
                {(() => {
                  const r = ops.rooms.find((x) => x.id === (exportPreviewRoom || ops.rooms[0]?.id));
                  if (!r) return 'No rooms configured.';
                  const ch = ops.icalChannels.find((c) => c.id === exportPreviewSkip);
                  const skipTag = ch && ch.roomUrls[r.id] ? `ical:${simpleDiffHash(ch.roomUrls[r.id])}` : undefined;
                  return buildIcalFeedText({ room: r, rooms: ops.rooms, bookings: ops.bookings, skipChannelTag: skipTag }).slice(0, 1200);
                })()}
              </pre>
            </div>
          </div>
        </details>
      </div>

      {/* Zodomus channel manager */}
      <div className="bg-white border border-[#E4E7EC] rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#0F172A]">Zodomus channel manager API</h3>
            <p className="text-xs text-[#64748B]">
              Pushes 365-day availability and 180-day rates with percentage markup using hash-based diffing and a sync lock.
            </p>
          </div>
          <span
            className={`text-[11px] font-semibold px-2.5 py-1 rounded-md border ${
              serverStatus?.zodomusConfigured
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            {serverStatus?.zodomusConfigured ? 'Live API keys active' : 'Staged diff mode (env keys unset)'}
          </span>
        </div>

        <form onSubmit={handleAddZodomus} className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs items-end">
          <label className="block">
            <span className="text-[11px] text-[#475569]">Channel ID</span>
            <input
              type="number"
              min={1}
              value={zodChannelId}
              onChange={(e) => setZodChannelId(e.target.value)}
              className="mt-1 w-full px-2.5 py-1.5 border border-[#D0D5DD] rounded-md"
            />
          </label>
          <label className="block">
            <span className="text-[11px] text-[#475569]">Property ID</span>
            <input
              value={zodPropertyId}
              onChange={(e) => setZodPropertyId(e.target.value)}
              placeholder="e.g. 123456"
              className="mt-1 w-full px-2.5 py-1.5 border border-[#D0D5DD] rounded-md"
            />
          </label>
          <label className="block">
            <span className="text-[11px] text-[#475569]">Price model</span>
            <input
              type="number"
              min={1}
              value={zodPriceModelId}
              onChange={(e) => setZodPriceModelId(e.target.value)}
              className="mt-1 w-full px-2.5 py-1.5 border border-[#D0D5DD] rounded-md"
            />
          </label>
          <label className="block">
            <span className="text-[11px] text-[#475569]">Estate</span>
            <select
              value={zodEstateId}
              onChange={(e) => setZodEstateId(e.target.value)}
              className="mt-1 w-full px-2.5 py-1.5 border border-[#D0D5DD] rounded-md bg-white"
            >
              {ops.estates.map((est) => (
                <option key={est.id} value={est.id}>{est.name}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-[11px] text-[#475569]">Markup %</span>
            <input
              type="number"
              step="0.5"
              min={0}
              value={zodMarkup}
              onChange={(e) => setZodMarkup(e.target.value)}
              className="mt-1 w-full px-2.5 py-1.5 border border-[#D0D5DD] rounded-md"
            />
          </label>
          <button
            type="submit"
            className="px-3 py-1.5 bg-[#0F5C4D] text-white font-semibold rounded-md cursor-pointer h-[34px]"
          >
            Connect
          </button>
        </form>

        {ops.zodomusConnections.length === 0 ? (
          <p className="text-xs text-[#64748B] py-4 text-center border border-dashed border-[#E4E7EC] rounded-lg">
            No Zodomus connections added yet.
          </p>
        ) : (
          <div className="space-y-3">
            {ops.zodomusConnections.map((conn) => (
              <div key={conn.key} className="border border-[#E4E7EC] rounded-lg p-3.5 text-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-bold text-[#0F172A]">
                      Channel {conn.channelId} · Property {conn.propertyId}
                    </p>
                    <p className="text-[11px] text-[#64748B]">
                      Markup: {conn.markupPercent}% · Estate:{' '}
                      {ops.estates.find((e) => e.id === conn.estateId)?.name ?? 'All'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 text-[11px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={conn.pushEnabled}
                        onChange={(e) =>
                          mutatePms((prev) => ({
                            ...prev,
                            zodomusConnections: prev.zodomusConnections.map((c) =>
                              c.key === conn.key ? { ...c, pushEnabled: e.target.checked } : c
                            ),
                          }))
                        }
                        className="accent-[#0F5C4D]"
                      />
                      Push rates &amp; availability
                    </label>
                    <button
                      type="button"
                      disabled={zodSyncing === conn.key}
                      onClick={() => handleSyncZodomus(conn)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#0F5C4D] text-white font-semibold rounded-md cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3 h-3 ${zodSyncing === conn.key ? 'animate-spin' : ''}`} />
                      Sync &amp; diff
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        mutatePms((prev) => ({
                          ...prev,
                          zodomusConnections: prev.zodomusConnections.filter((c) => c.key !== conn.key),
                        }))
                      }
                      className="text-rose-600 hover:text-rose-800 cursor-pointer px-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                {conn.lastSyncMessage && (
                  <p className="text-[11px] text-[#475569] bg-[#F8FAFC] border border-[#E4E7EC] rounded px-2.5 py-1.5">
                    {conn.lastSyncMessage}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

// ── Orders, OneGate v2 Payments, Refund Locks & Invoices Sub-Tab ──────────
export const PmsOrdersTab: React.FC<SharedProps> = ({
  data,
  ops,
  mutatePms,
  onNotify,
  serverStatus,
}) => {
  const fmtCents = (c: number) => formatMoney(c / 100, data.settings.country);
  const [fromDate, setFromDate] = useState(todayDateStr(-30));
  const [toDate, setToDate] = useState(todayDateStr(30));
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [refundInputs, setRefundInputs] = useState<Record<string, string>>({});
  const [invoiceOrderId, setInvoiceOrderId] = useState<string | null>(null);
  const [manualAmounts, setManualAmounts] = useState<Record<string, string>>({});

  const orderBookings = useMemo(
    () => [...ops.bookings].sort((a, b) => b.orderNumber - a.orderNumber),
    [ops.bookings]
  );

  const handleStartOneGate = async (booking: PmsBooking, isBalance: boolean) => {
    const dueCents = isBalance
      ? booking.balanceDueCents
      : booking.paidCents === 0 && booking.depositDueCents > 0
        ? booking.depositDueCents
        : booking.balanceDueCents;
    if (dueCents <= 0) {
      onNotify('No amount due on this booking.');
      return;
    }
    setBusyOrderId(booking.id);
    try {
      const resp = await fetch('/api/pms/onegate/payment-key', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          orderNumber: booking.orderNumber,
          amountCents: dueCents,
          currency: booking.currency,
          isBalance,
          paymentType: ops.settings.oneGatePaymentType,
        }),
      });
      const json = (await resp.json().catch(() => ({}))) as {
        mode?: string;
        merchantReference?: string;
        paymentKey?: string;
        checkoutUrl?: string;
        message?: string;
        error?: string;
      };
      if (!resp.ok || !json.paymentKey || !json.merchantReference) {
        onNotify(json.error || 'Could not create OneGate payment key.');
        return;
      }
      mutatePms((prev) => ({
        ...prev,
        bookings: prev.bookings.map((b) =>
          b.id === booking.id
            ? {
                ...b,
                paymentAttempts: [
                  ...b.paymentAttempts,
                  {
                    reference: json.merchantReference!,
                    paymentKey: json.paymentKey!,
                    amountCents: dueCents,
                    isBalance,
                    paymentType: prev.settings.oneGatePaymentType,
                    checkoutUrl: json.checkoutUrl,
                    createdAt: new Date().toISOString(),
                  },
                ],
                paymentNotes: [
                  {
                    id: uid('pn'),
                    at: new Date().toISOString(),
                    kind: 'info',
                    message:
                      json.mode === 'live'
                        ? `Created OneGate ${isBalance ? 'balance' : 'deposit'} key ${json.merchantReference} (${fmtCents(dueCents)}).`
                        : `Staged OneGate ${isBalance ? 'balance' : 'deposit'} ref ${json.merchantReference} (${fmtCents(dueCents)}). ${json.message || ''}`,
                  },
                  ...b.paymentNotes,
                ],
              }
            : b
        ),
      }));
      onNotify(
        json.mode === 'live'
          ? `OneGate payment key created: ${json.merchantReference}`
          : `Staged payment ref ${json.merchantReference} (configure OneGate env keys for live checkout).`
      );
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleReconcile = async (booking: PmsBooking) => {
    if (booking.paymentAttempts.length === 0) {
      onNotify('No OneGate payment attempts recorded on this booking yet.');
      return;
    }
    setBusyOrderId(booking.id);
    try {
      const resp = await fetch('/api/pms/onegate/reconcile', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          paymentKeys: booking.paymentAttempts.map((a) => a.paymentKey),
        }),
      });
      const json = (await resp.json().catch(() => ({}))) as {
        mode?: string;
        ok?: boolean;
        transactions?: Array<Record<string, unknown>>;
        message?: string;
        error?: string;
      };
      if (!resp.ok) {
        onNotify(json.error || 'OneGate reconciliation failed.');
        return;
      }
      if (json.mode === 'staged') {
        onNotify(json.message || 'OneGate env credentials not active.');
        return;
      }
      const txns = Array.isArray(json.transactions) ? json.transactions : [];
      mutatePms((prev) => ({
        ...prev,
        bookings: prev.bookings.map((b) => {
          if (b.id !== booking.id) return b;
          let updated = b;
          for (const raw of txns) {
            if (raw && typeof raw.id !== 'undefined' && typeof raw.merchant_reference === 'string') {
              updated = applyVerifiedOneGateTransaction(
                updated,
                {
                  id: String(raw.id),
                  merchant_reference: raw.merchant_reference,
                  payment_key: typeof raw.payment_key === 'string' ? raw.payment_key : undefined,
                  amount: Number(raw.amount) || 0,
                  currency: typeof raw.currency === 'string' ? raw.currency : undefined,
                  successful: Boolean(raw.successful),
                  refunded_amount: Number(raw.refunded_amount) || 0,
                  is_demo_transaction: Boolean(raw.is_demo_transaction),
                },
                prev.settings.allowDemoTransactions
              );
            }
          }
          return updated;
        }),
      }));
      onNotify(`Reconciled #${booking.orderNumber}: ${txns.length} transaction(s) checked.`);
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleExpireOverdueHolds = async () => {
    const now = Date.now();
    const overdue = ops.bookings.filter(
      (b) => b.status === 'hold' && b.holdExpiresAt && Date.parse(b.holdExpiresAt) < now
    );
    if (overdue.length === 0) {
      onNotify('No overdue unpaid holds right now.');
      return;
    }
    let cancelled = 0;
    for (const b of overdue) {
      if (b.paymentAttempts.some((a) => !a.paymentKey.startsWith('staged_'))) {
        await handleReconcile(b);
      }
      const stillHold = ops.bookings.find((x) => x.id === b.id)?.status === 'hold';
      if (stillHold) cancelled += 1;
    }
    mutatePms((prev) => ({
      ...prev,
      bookings: prev.bookings.map((b) =>
        b.status === 'hold' && b.holdExpiresAt && Date.parse(b.holdExpiresAt) < now
          ? {
              ...b,
              status: 'cancelled',
              paymentNotes: [
                {
                  id: uid('pn'),
                  at: new Date().toISOString(),
                  kind: 'info',
                  message: 'Hold expired after reconciliation check; dates released.',
                },
                ...b.paymentNotes,
              ],
            }
          : b
      ),
    }));
    onNotify(`Checked ${overdue.length} overdue hold(s); released ${cancelled}.`);
  };

  const handleRecordOfflinePayment = (booking: PmsBooking, method: 'EFT' | 'Cash') => {
    const raw = manualAmounts[booking.id];
    const defaultAmt = booking.paidCents === 0 ? booking.depositDueCents : booking.balanceDueCents;
    const amtCents = raw ? Math.round(Math.max(0, Number(raw) || 0) * 100) : defaultAmt;
    if (amtCents <= 0) {
      onNotify('Enter a positive payment amount.');
      return;
    }
    const nowIso = new Date().toISOString();
    const txnId = `MAN-${Date.now().toString().slice(-6)}`;
    mutatePms((prev) => ({
      ...prev,
      bookings: prev.bookings.map((b) => {
        if (b.id !== booking.id) return b;
        const nextPaid = b.paidCents + amtCents;
        const nextBal = Math.max(0, b.totalCents - nextPaid);
        return {
          ...b,
          status: b.status === 'hold' ? 'confirmed' : b.status,
          paidCents: nextPaid,
          balanceDueCents: nextBal,
          paidAt: b.paidAt || nowIso,
          verifiedTxns: [
            ...b.verifiedTxns,
            {
              id: txnId,
              reference: `MANUAL-${method}`,
              amountCents: amtCents,
              refundedCents: 0,
              currency: b.currency,
              isBalance: b.paidCents > 0,
              isDemo: false,
              method,
              verifiedAt: nowIso,
            },
          ],
          paymentNotes: [
            {
              id: uid('pn'),
              at: nowIso,
              kind: 'info',
              message: `Recorded ${method} payment of ${fmtCents(amtCents)}.`,
            },
            ...b.paymentNotes,
          ],
          updatedAt: nowIso,
        };
      }),
    }));
    setManualAmounts((prev) => ({ ...prev, [booking.id]: '' }));
    onNotify(`Recorded ${method} payment on #${booking.orderNumber}.`);
  };

  const handleRefundTxn = async (booking: PmsBooking, txnId: string, remainingCents: number) => {
    const key = `${booking.id}:${txnId}`;
    const raw = refundInputs[key];
    const amtCents = Math.round((Number(raw) || remainingCents / 100) * 100);
    if (amtCents <= 0 || amtCents > remainingCents) {
      onNotify('Enter a refund amount up to the remaining balance on that transaction.');
      return;
    }
    const isManual = txnId.startsWith('MAN-');
    if (isManual) {
      const nowIso = new Date().toISOString();
      mutatePms((prev) => ({
        ...prev,
        bookings: prev.bookings.map((b) => {
          if (b.id !== booking.id) return b;
          const nextTxns = b.verifiedTxns.map((t) =>
            t.id === txnId ? { ...t, refundedCents: t.refundedCents + amtCents } : t
          );
          return {
            ...b,
            verifiedTxns: nextTxns,
            refundedCents: nextTxns.reduce((s, t) => s + t.refundedCents, 0),
            paymentNotes: [
              {
                id: uid('pn'),
                at: nowIso,
                kind: 'refund',
                message: `Recorded manual refund of ${fmtCents(amtCents)} on ${txnId}.`,
              },
              ...b.paymentNotes,
            ],
          };
        }),
      }));
      onNotify(`Manual refund recorded on ${txnId}.`);
      return;
    }

    setBusyOrderId(booking.id);
    try {
      const resp = await fetch('/api/pms/onegate/refund', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ transactionId: txnId, amountCents: amtCents }),
      });
      const json = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        inProgress?: boolean;
        unknownOutcome?: boolean;
        error?: string;
      };
      const nowIso = new Date().toISOString();
      if (!resp.ok || !json.ok) {
        if (json.unknownOutcome) {
          mutatePms((prev) => ({
            ...prev,
            bookings: prev.bookings.map((b) =>
              b.id === booking.id
                ? {
                    ...b,
                    verifiedTxns: b.verifiedTxns.map((t) =>
                      t.id === txnId
                        ? { ...t, unknownRefund: true, unknownReason: json.error }
                        : t
                    ),
                    paymentNotes: [
                      {
                        id: uid('pn'),
                        at: nowIso,
                        kind: 'alert',
                        message: `REFUND UNKNOWN LOCK on txn ${txnId}: ${json.error}`,
                      },
                      ...b.paymentNotes,
                    ],
                  }
                : b
            ),
          }));
        }
        onNotify(json.error || 'Refund failed.');
        return;
      }

      mutatePms((prev) => ({
        ...prev,
        bookings: prev.bookings.map((b) => {
          if (b.id !== booking.id) return b;
          const nextTxns = b.verifiedTxns.map((t) =>
            t.id === txnId ? { ...t, refundedCents: t.refundedCents + amtCents } : t
          );
          return {
            ...b,
            verifiedTxns: nextTxns,
            refundedCents: nextTxns.reduce((s, t) => s + t.refundedCents, 0),
            paymentNotes: [
              {
                id: uid('pn'),
                at: nowIso,
                kind: 'refund',
                message: `OneGate accepted refund of ${fmtCents(amtCents)} on txn ${txnId}.`,
              },
              ...b.paymentNotes,
            ],
          };
        }),
      }));
      onNotify(`Refund of ${fmtCents(amtCents)} accepted by OneGate.`);
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleIssueInvoice = (booking: PmsBooking) => {
    let assigned = booking.invoiceNumber;
    mutatePms((prev) => {
      const res = assignSequentialInvoiceNumber(prev.settings, booking.invoiceNumber);
      assigned = res.invoiceNumber;
      return {
        ...prev,
        settings: res.nextSettings,
        bookings: prev.bookings.map((b) =>
          b.id === booking.id ? { ...b, invoiceNumber: res.invoiceNumber } : b
        ),
      };
    });
    setInvoiceOrderId(booking.id);
    if (!booking.invoiceNumber && assigned) {
      onNotify(`Assigned sequential invoice ${assigned}.`);
    }
  };

  const handleDownloadCsv = () => {
    const csv = buildLedgerCsv(ops.bookings, fromDate, toDate);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pms-ledger-${fromDate}-${toDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Downloaded formula-safe CSV ledger.');
  };

  const activeInvoiceBooking = ops.bookings.find((b) => b.id === invoiceOrderId);
  const activeInvoiceEstate = activeInvoiceBooking
    ? ops.estates.find((e) => e.id === activeInvoiceBooking.estateId)
    : undefined;

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-[#E4E7EC] rounded-xl p-4">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-[#334155]">Ledger range:</span>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="px-2.5 py-1.5 border border-[#D0D5DD] rounded-md"
          />
          <span className="text-[#64748B]">to</span>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="px-2.5 py-1.5 border border-[#D0D5DD] rounded-md"
          />
          <button
            type="button"
            onClick={handleDownloadCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#F8FAFC] hover:bg-[#F1F5F9] border border-[#D0D5DD] rounded-md font-semibold text-[#0F172A] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV (formula-safe)
          </button>
        </div>
        <button
          type="button"
          onClick={handleExpireOverdueHolds}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-semibold rounded-md cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Expire overdue holds (reconcile first)
        </button>
      </div>

      {/* Status Banner */}
      {!serverStatus?.oneGateConfigured && (
        <div className="flex items-start gap-2.5 p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <p>
            <strong>OneGate API v2 staged mode:</strong> Live hosted keys require <code className="font-mono">ONEGATE_ORG_ID</code> and <code className="font-mono">ONEGATE_API_SALT</code> in server environment variables. Manual EFT/Cash recording, sequential invoices, and formula-safe CSV exports work immediately.
          </p>
        </div>
      )}

      {/* Orders list */}
      {orderBookings.length === 0 ? (
        <div className="bg-white border border-[#E4E7EC] rounded-xl p-10 text-center text-xs text-[#64748B]">
          No PMS orders yet. Create a direct booking or walk-in stay to test deposits, balance links, reconciliation, refund locks, and tax invoices.
        </div>
      ) : (
        <div className="space-y-3">
          {orderBookings.map((b) => {
            const room = ops.rooms.find((r) => r.id === b.roomId);
            const hasAlerts =
              b.problemTxnIds.length > 0 ||
              b.verifiedTxns.some((t) => t.unknownRefund) ||
              b.paymentNotes.some((n) => n.kind === 'duplicate');
            const isBusy = busyOrderId === b.id;
            return (
              <div
                key={b.id}
                className={`bg-white border rounded-xl p-4 space-y-3 ${
                  hasAlerts ? 'border-rose-300' : 'border-[#E4E7EC]'
                }`}
              >
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-num text-sm font-bold text-[#0F172A]">
                        #{b.orderNumber}
                      </span>
                      <span className="text-xs font-semibold text-[#334155]">{b.guestName}</span>
                      <span className="text-[10px] uppercase font-semibold px-2 py-0.5 rounded border border-[#E4E7EC] bg-[#F8FAFC] text-[#475569]">
                        {b.status.replace('_', ' ')}
                      </span>
                      <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-[#EAF3F1] text-[#0F5C4D]">
                        {b.source}
                      </span>
                      {b.invoiceNumber && (
                        <span className="text-[10px] font-mono-num font-semibold px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200">
                          {b.invoiceNumber}
                        </span>
                      )}
                      {hasAlerts && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200">
                          <ShieldAlert className="w-3 h-3" /> Needs review
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#64748B]">
                      {room?.name ?? 'Room'} · <span className="font-mono-num">{b.checkIn} → {b.checkOut}</span> ({b.nightsCount}n · {b.guests} guest{b.guests === 1 ? '' : 's'})
                      {b.cancellationDeadline ? ` · Free cancel: ${b.cancellationDeadline}` : ''}
                    </p>
                  </div>
                  <div className="text-right font-mono-num text-xs shrink-0 space-y-0.5">
                    <p className="font-bold text-[#0F172A] text-sm">Total {fmtCents(b.totalCents)}</p>
                    <p className="text-emerald-700">Paid {fmtCents(b.paidCents)}</p>
                    <p className={b.balanceDueCents > 0 ? 'text-amber-700 font-semibold' : 'text-[#64748B]'}>
                      Balance {fmtCents(b.balanceDueCents)}
                    </p>
                    {b.refundedCents > 0 && (
                      <p className="text-rose-700">Refunded {fmtCents(b.refundedCents)}</p>
                    )}
                  </div>
                </div>

                {/* Action row */}
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#F1F5F9] text-xs">
                  {b.totalCents > 0 && b.balanceDueCents > 0 && (
                    <>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleStartOneGate(b, b.paidCents > 0)}
                        className="px-2.5 py-1.5 bg-[#0F5C4D] text-white font-semibold rounded-md cursor-pointer disabled:opacity-50"
                      >
                        {b.paidCents > 0 ? 'Create balance link' : `OneGate deposit (${fmtCents(b.depositDueCents)})`}
                      </button>
                      <div className="inline-flex items-center gap-1">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder={((b.paidCents === 0 ? b.depositDueCents : b.balanceDueCents) / 100).toFixed(2)}
                          value={manualAmounts[b.id] ?? ''}
                          onChange={(e) => setManualAmounts((p) => ({ ...p, [b.id]: e.target.value }))}
                          className="w-24 px-2 py-1.5 border border-[#D0D5DD] rounded-md font-mono-num"
                        />
                        <button
                          type="button"
                          onClick={() => handleRecordOfflinePayment(b, 'EFT')}
                          className="px-2 py-1.5 border border-[#D0D5DD] hover:bg-[#F8FAFC] rounded-md font-medium cursor-pointer"
                        >
                          Record EFT
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRecordOfflinePayment(b, 'Cash')}
                          className="px-2 py-1.5 border border-[#D0D5DD] hover:bg-[#F8FAFC] rounded-md font-medium cursor-pointer"
                        >
                          Cash
                        </button>
                      </div>
                    </>
                  )}
                  {b.paymentAttempts.length > 0 && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleReconcile(b)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#0F5C4D] text-[#0F5C4D] hover:bg-[#EAF3F1] rounded-md font-semibold cursor-pointer"
                    >
                      <RefreshCw className={`w-3 h-3 ${isBusy ? 'animate-spin' : ''}`} />
                      Check with OneGate
                    </button>
                  )}
                  {b.totalCents > 0 && (
                    <button
                      type="button"
                      onClick={() => handleIssueInvoice(b)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#D0D5DD] text-[#334155] hover:bg-[#F8FAFC] rounded-md font-medium cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      {b.invoiceNumber ? 'View invoice' : 'Issue tax invoice'}
                    </button>
                  )}
                </div>

                {/* Verified transactions + partial refund with UNKNOWN lock */}
                {b.verifiedTxns.length > 0 && (
                  <div className="bg-[#F8FAFC] border border-[#E4E7EC] rounded-lg p-2.5 space-y-2 text-xs">
                    <p className="text-[11px] font-semibold text-[#475569]">Transactions &amp; partial refunds</p>
                    {b.verifiedTxns.map((t) => {
                      const remaining = Math.max(0, t.amountCents - t.refundedCents);
                      const rKey = `${b.id}:${t.id}`;
                      return (
                        <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 bg-white border border-[#E4E7EC] rounded p-2">
                          <div className="font-mono-num text-[11px]">
                            <span className="font-bold text-[#0F172A]">{t.id}</span> · {t.method} · {fmtCents(t.amountCents)}
                            {t.refundedCents > 0 ? ` (refunded ${fmtCents(t.refundedCents)})` : ''}
                            {t.isDemo && <span className="ml-1 text-amber-700">[DEMO]</span>}
                          </div>
                          {t.unknownRefund ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-1 rounded">
                              <Lock className="w-3 h-3" /> Refund UNKNOWN — locked
                            </span>
                          ) : remaining > 0 ? (
                            <div className="inline-flex items-center gap-1.5">
                              <input
                                type="number"
                                step="0.01"
                                min="0.01"
                                max={(remaining / 100).toFixed(2)}
                                placeholder={(remaining / 100).toFixed(2)}
                                value={refundInputs[rKey] ?? ''}
                                onChange={(e) => setRefundInputs((p) => ({ ...p, [rKey]: e.target.value }))}
                                className="w-24 px-2 py-1 border border-[#D0D5DD] rounded text-[11px] font-mono-num"
                              />
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleRefundTxn(b, t.id, remaining)}
                                className="px-2 py-1 text-[11px] font-semibold text-rose-700 border border-rose-200 bg-rose-50 hover:bg-rose-100 rounded cursor-pointer"
                              >
                                Refund
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-[#64748B]">Fully refunded</span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Audit notes */}
                {b.paymentNotes.length > 0 && (
                  <div className="space-y-1 text-[11px]">
                    {b.paymentNotes.slice(0, 4).map((n) => (
                      <p
                        key={n.id}
                        className={
                          n.kind === 'duplicate' || n.kind === 'mismatch' || n.kind === 'alert'
                            ? 'text-rose-700 font-semibold'
                            : n.kind === 'refund'
                              ? 'text-amber-800'
                              : 'text-[#64748B]'
                        }
                      >
                        {new Date(n.at).toLocaleString()} — {n.message}
                      </p>
                    ))}
                  </div>
                )}

                {/* Hosted checkout links */}
                {b.paymentAttempts.some((a) => a.checkoutUrl) && (
                  <div className="flex flex-wrap gap-2 text-[11px]">
                    {b.paymentAttempts
                      .filter((a) => a.checkoutUrl)
                      .map((a) => (
                        <a
                          key={a.reference}
                          href={a.checkoutUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[#0F5C4D] underline"
                        >
                          Open OneGate checkout ({a.reference}) <ExternalLink className="w-3 h-3" />
                        </a>
                      ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Printable Tax Invoice Modal */}
      {activeInvoiceBooking && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-[#E4E7EC] max-w-xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between border-b border-[#E4E7EC] pb-3">
              <div>
                <h3 className="font-display text-lg font-bold text-[#0F172A]">
                  {activeInvoiceEstate?.taxNumber ? 'Tax Invoice' : 'Invoice'}{' '}
                  {activeInvoiceBooking.invoiceNumber || 'DRAFT'}
                </h3>
                <p className="text-xs text-[#64748B]">
                  Order #{activeInvoiceBooking.orderNumber} · {activeInvoiceBooking.createdAt.slice(0, 10)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInvoiceOrderId(null)}
                className="text-xs font-semibold text-[#64748B] hover:text-[#0F172A] cursor-pointer"
              >
                Close
              </button>
            </div>
            <div className="grid grid-cols-2 gap-4 text-xs">
              <div>
                <p className="font-bold text-[#0F172A]">{activeInvoiceEstate?.legalName || activeInvoiceEstate?.name}</p>
                <p className="text-[#475569]">{activeInvoiceEstate?.address}</p>
                {activeInvoiceEstate?.taxNumber && (
                  <p className="text-[#475569]">{ops.settings.taxLabel} No: {activeInvoiceEstate.taxNumber}</p>
                )}
              </div>
              <div className="text-right">
                <p className="font-bold text-[#0F172A]">{activeInvoiceBooking.guestName}</p>
                <p className="text-[#475569]">{activeInvoiceBooking.guestEmail}</p>
                <p className="text-[#475569]">{activeInvoiceBooking.guestPhone}</p>
              </div>
            </div>
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#E4E7EC] text-left text-[#64748B]">
                  <th className="py-2">Description</th>
                  <th className="py-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                <tr>
                  <td className="py-2">
                    {ops.rooms.find((r) => r.id === activeInvoiceBooking.roomId)?.name} ({activeInvoiceBooking.checkIn} → {activeInvoiceBooking.checkOut}, {activeInvoiceBooking.nightsCount} nights)
                  </td>
                  <td className="py-2 text-right font-mono-num">
                    {fmtCents(activeInvoiceBooking.roomSubtotalCents - activeInvoiceBooking.discountCents)}
                  </td>
                </tr>
                {activeInvoiceBooking.cleaningFeeCents > 0 && (
                  <tr>
                    <td className="py-2">Cleaning fee</td>
                    <td className="py-2 text-right font-mono-num">{fmtCents(activeInvoiceBooking.cleaningFeeCents)}</td>
                  </tr>
                )}
                {activeInvoiceBooking.extras.map((ex, i) => (
                  <tr key={i}>
                    <td className="py-2">{ex.name} × {ex.qty}</td>
                    <td className="py-2 text-right font-mono-num">{fmtCents(ex.totalCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="border-t border-[#E4E7EC] pt-3 text-xs font-mono-num space-y-1 text-right">
              <p className="font-bold text-sm text-[#0F172A]">Total: {fmtCents(activeInvoiceBooking.totalCents)}</p>
              {activeInvoiceBooking.taxRatePercent > 0 && (
                <p className="text-[#475569]">
                  {activeInvoiceBooking.taxInclusive ? 'Includes' : 'Plus'} {ops.settings.taxLabel} ({activeInvoiceBooking.taxRatePercent}%): {fmtCents(activeInvoiceBooking.taxCents)}
                </p>
              )}
              <p className="text-emerald-700">Paid: {fmtCents(activeInvoiceBooking.paidCents)}</p>
              <p className="font-semibold text-[#0F172A]">Balance due: {fmtCents(activeInvoiceBooking.balanceDueCents)}</p>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0F5C4D] text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" /> Print / Save PDF
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ── OneGate & PMS Settings Sub-Tab ──────────────────────────────────────────
export const PmsSettingsTab: React.FC<SharedProps> = ({
  ops,
  mutatePms,
  onNotify,
  serverStatus,
}) => {
  const s = ops.settings;
  const updateSettings = (patch: Partial<PmsOpsState['settings']>) =>
    mutatePms((prev) => ({ ...prev, settings: { ...prev.settings, ...patch } }));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      <div className="bg-white border border-[#E4E7EC] rounded-xl p-5 space-y-4 text-xs">
        <h3 className="text-sm font-bold text-[#0F172A]">OneGate API v2 payment rules</h3>
        <div className="flex flex-wrap gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border font-semibold ${
              serverStatus?.oneGateConfigured
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            {serverStatus?.oneGateConfigured ? 'OneGate keys active on server' : 'OneGate keys not set in env'}
          </span>
        </div>
        <p className="text-[11px] text-[#64748B]">
          Secrets stay exclusively on the server: <code className="font-mono">ONEGATE_ORG_ID</code> and <code className="font-mono">ONEGATE_API_SALT</code>. Never stored in browser storage.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="font-medium text-[#475569]">Default deposit %</span>
            <input
              type="number"
              min={0}
              max={100}
              value={s.depositPercent}
              onChange={(e) => updateSettings({ depositPercent: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })}
              className="mt-1 w-full px-3 py-2 border border-[#D0D5DD] rounded-lg font-mono-num"
            />
          </label>
          <label className="block">
            <span className="font-medium text-[#475569]">Unpaid hold expiry (min)</span>
            <input
              type="number"
              min={5}
              max={1440}
              value={s.holdMinutes}
              onChange={(e) => updateSettings({ holdMinutes: Math.max(5, Number(e.target.value) || 30) })}
              className="mt-1 w-full px-3 py-2 border border-[#D0D5DD] rounded-lg font-mono-num"
            />
          </label>
        </div>
        <label className="block">
          <span className="font-medium text-[#475569]">Payment method</span>
          <select
            value={s.oneGatePaymentType}
            onChange={(e) => updateSettings({ oneGatePaymentType: e.target.value as PmsOneGatePaymentType })}
            className="mt-1 w-full px-3 py-2 border border-[#D0D5DD] rounded-lg bg-white"
          >
            <option value="credit_card">Credit &amp; debit card (credit_card)</option>
            <option value="eft_v2">Pay by Bank (eft_v2 — max 20-char ref)</option>
            <option value="all">Every enabled OneGate method (all)</option>
          </select>
        </label>
        <label className="flex items-center gap-2 cursor-pointer text-[#334155]">
          <input
            type="checkbox"
            checked={s.allowDemoTransactions}
            onChange={(e) => updateSettings({ allowDemoTransactions: e.target.checked })}
            className="accent-[#0F5C4D]"
          />
          Accept demo transactions (turn OFF on live properties)
        </label>
        <div className="p-3 bg-[#F8FAFC] border border-[#E4E7EC] rounded-lg text-[11px] space-y-1">
          <p className="font-semibold text-[#334155]">Webhook verification endpoint</p>
          <code className="font-mono text-[#0F5C4D]">POST /api/webhooks/onegate/callpay</code>
          <p className="text-[#64748B]">Never trusts the webhook body directly — always verifies transaction ID against OneGate API v2.</p>
        </div>
      </div>

      <div className="bg-white border border-[#E4E7EC] rounded-xl p-5 space-y-4 text-xs">
        <h3 className="text-sm font-bold text-[#0F172A]">Tax, invoicing &amp; guest emails</h3>
        <div className="grid grid-cols-3 gap-3">
          <label className="block">
            <span className="font-medium text-[#475569]">Tax label</span>
            <input
              value={s.taxLabel}
              onChange={(e) => updateSettings({ taxLabel: e.target.value })}
              className="mt-1 w-full px-3 py-2 border border-[#D0D5DD] rounded-lg"
            />
          </label>
          <label className="block">
            <span className="font-medium text-[#475569]">Tax rate %</span>
            <input
              type="number"
              step="0.1"
              min={0}
              max={50}
              value={s.taxRatePercent}
              onChange={(e) => updateSettings({ taxRatePercent: Math.max(0, Number(e.target.value) || 0) })}
              className="mt-1 w-full px-3 py-2 border border-[#D0D5DD] rounded-lg font-mono-num"
            />
          </label>
          <label className="block">
            <span className="font-medium text-[#475569]">Tax mode</span>
            <select
              value={s.taxInclusive ? 'inc' : 'exc'}
              onChange={(e) => updateSettings({ taxInclusive: e.target.value === 'inc' })}
              className="mt-1 w-full px-3 py-2 border border-[#D0D5DD] rounded-lg bg-white"
            >
              <option value="inc">Inclusive</option>
              <option value="exc">Exclusive</option>
            </select>
          </label>
        </div>
        <label className="block">
          <span className="font-medium text-[#475569]">Post-checkout review link</span>
          <input
            type="url"
            value={s.reviewUrl}
            onChange={(e) => updateSettings({ reviewUrl: e.target.value })}
            placeholder="https://g.page/r/..."
            className="mt-1 w-full px-3 py-2 border border-[#D0D5DD] rounded-lg"
          />
        </label>
        <label className="block">
          <span className="font-medium text-[#475569]">Default arrival directions</span>
          <textarea
            rows={3}
            value={s.arrivalDirectionsNote}
            onChange={(e) => updateSettings({ arrivalDirectionsNote: e.target.value })}
            className="mt-1 w-full px-3 py-2 border border-[#D0D5DD] rounded-lg"
          />
        </label>
        <button
          type="button"
          onClick={() => onNotify('PMS settings saved automatically to workspace.')}
          className="px-4 py-2 bg-[#0F5C4D] text-white font-semibold rounded-lg cursor-pointer"
        >
          Confirm saved
        </button>
      </div>
    </div>
  );
};
