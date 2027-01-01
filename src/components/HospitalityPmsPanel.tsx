import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Calendar,
  CalendarRange,
  Copy,
  CreditCard,
  Download,
  LogIn,
  LogOut,
  Mail,
  Plus,
  RefreshCw,
  Settings,
  Trash2,
} from 'lucide-react';
import { formatMoney } from '../data/countryConfig';
import { uid } from '../store/storage';
import type { OmniGrowData } from '../types/omnigrow';
import type {
  PmsBooking,
  PmsBookingExtraLine,
  PmsEstate,
  PmsExtra,
  PmsExtraPricingBasis,
  PmsOpsState,
  PmsRatePlan,
  PmsRoom,
} from '../types/pmsOps';
import {
  addDaysIso,
  applyEarlyCheckout,
  buildGuestMessagePreview,
  buildOccupancyGrid,
  computeExtraLine,
  defaultCurrencyForCountry,
  findNextAvailableRange,
  getFreeUnits,
  getPmsOps,
  getScheduledExtraRemaining,
  isOccupyingBooking,
  quotePmsStay,
  todayDateStr,
} from '../utils/pmsOps';
import { getAuthToken } from '../utils/saasApi';
import { PmsChannelsTab, PmsOrdersTab, PmsSettingsTab } from './pms/PmsChannelsAndPayments';

interface HospitalityPmsPanelProps {
  data: OmniGrowData;
  onUpdateData: (updater: (prev: OmniGrowData) => OmniGrowData) => void;
  onNotify: (msg: string) => void;
}

type PmsTab = 'desk' | 'book' | 'orders' | 'inventory' | 'channels' | 'settings';

export const HospitalityPmsPanel: React.FC<HospitalityPmsPanelProps> = ({
  data,
  onUpdateData,
  onNotify,
}) => {
  const ops = useMemo(() => getPmsOps(data), [data]);
  const currency = defaultCurrencyForCountry(data.settings.country);
  const fmtCents = (c: number) => formatMoney(c / 100, data.settings.country);
  const today = todayDateStr(0);

  const [tab, setTab] = useState<PmsTab>('desk');
  const [serverStatus, setServerStatus] = useState<{
    oneGateConfigured: boolean;
    zodomusConfigured: boolean;
  } | null>(null);

  useEffect(() => {
    const token = getAuthToken();
    if (!token) return;
    fetch('/api/pms/status', { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (json && typeof json.oneGateConfigured === 'boolean') {
          setServerStatus({
            oneGateConfigured: json.oneGateConfigured,
            zodomusConfigured: Boolean(json.zodomusConfigured),
          });
        }
      })
      .catch(() => {});
  }, []);

  const mutatePms = (updater: (prev: PmsOpsState) => PmsOpsState) => {
    onUpdateData((prev) => ({
      ...prev,
      pmsOps: updater(getPmsOps(prev)),
    }));
  };

  // KPI calculations
  const monthPrefix = today.slice(0, 7);
  const monthStays = ops.bookings.filter(
    (b) => b.checkIn.startsWith(monthPrefix) && b.status !== 'cancelled' && b.status !== 'cancelled_desk'
  ).length;
  const confirmedValueCents = ops.bookings
    .filter((b) => (b.status === 'confirmed' || b.status === 'checked_in' || b.status === 'checked_out') && b.source !== 'ical')
    .reduce((sum, b) => sum + b.totalCents, 0);
  const totalUnits = ops.rooms.filter((r) => !r.isBuyout).reduce((s, r) => s + Math.max(1, r.units), 0) || 1;
  const occupiedTonight = ops.bookings.filter(
    (b) => isOccupyingBooking(b) && b.checkIn <= today && b.checkOut > today
  ).length;
  const occupancyPct = Math.min(100, Math.round((occupiedTonight / totalUnits) * 100));
  const openHoldsOrAlerts = ops.bookings.filter(
    (b) =>
      b.status === 'hold' ||
      b.problemTxnIds.length > 0 ||
      b.verifiedTxns.some((t) => t.unknownRefund)
  ).length;

  // Occupancy Grid (14 days)
  const gridDays = useMemo(() => Array.from({ length: 14 }, (_, i) => addDaysIso(today, i)), [today]);
  const occupancyGrid = useMemo(
    () => buildOccupancyGrid(ops.rooms, ops.bookings, today, 14),
    [ops.rooms, ops.bookings, today]
  );

  // Today front-desk lists
  const arrivalsToday = ops.bookings.filter(
    (b) => b.checkIn === today && b.status === 'confirmed'
  );
  const departuresToday = ops.bookings.filter(
    (b) => b.status === 'checked_in' && b.checkOut <= today
  );
  const inHouseNow = ops.bookings.filter((b) => b.status === 'checked_in');

  // Booking / quote form state
  const [selectedEstateId, setSelectedEstateId] = useState(ops.estates[0]?.id ?? '');
  const estateRooms = ops.rooms.filter((r) => !selectedEstateId || r.estateId === selectedEstateId);
  const [selectedRoomId, setSelectedRoomId] = useState(ops.rooms[0]?.id ?? '');
  const activeRoom = estateRooms.find((r) => r.id === selectedRoomId) ?? estateRooms[0] ?? ops.rooms[0];
  const [checkIn, setCheckIn] = useState(todayDateStr(1));
  const [checkOut, setCheckOut] = useState(todayDateStr(3));
  const [guests, setGuests] = useState(2);
  const [ratePlanId, setRatePlanId] = useState(ops.ratePlans[0]?.id ?? '');
  const [extraSelections, setExtraSelections] = useState<
    Record<string, { qty: number; date: string; hour: string }>
  >({});
  const [guestName, setGuestName] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [guestNotes, setGuestNotes] = useState('');
  const [bookingSource, setBookingSource] = useState<'direct' | 'walk_in'>('direct');
  const [cancelStepBookingId, setCancelStepBookingId] = useState<string | null>(null);
  const [msgPreview, setMsgPreview] = useState<{ subject: string; body: string } | null>(null);

  const activeRatePlan = ops.ratePlans.find((rp) => rp.id === ratePlanId);
  const availableExtras = ops.extras.filter(
    (ex) => ex.active && (!ex.estateId || !selectedEstateId || ex.estateId === selectedEstateId)
  );

  const computedExtraLines: PmsBookingExtraLine[] = useMemo(() => {
    const n = Math.max(
      1,
      Math.round((Date.parse(`${checkOut}T00:00:00Z`) - Date.parse(`${checkIn}T00:00:00Z`)) / 86_400_000) || 1
    );
    return availableExtras
      .map((ex) => {
        const sel = extraSelections[ex.id];
        if (!sel || sel.qty <= 0) return null;
        return computeExtraLine(ex, n, guests, sel.qty, sel.date || checkIn, sel.hour || '10:00');
      })
      .filter((x): x is PmsBookingExtraLine => Boolean(x));
  }, [availableExtras, extraSelections, checkIn, checkOut, guests]);

  const quote = useMemo(() => {
    if (!activeRoom) return null;
    return quotePmsStay({
      room: activeRoom,
      checkIn,
      checkOut,
      guests,
      ratePlan: activeRatePlan,
      extras: computedExtraLines,
      settings: ops.settings,
    });
  }, [activeRoom, checkIn, checkOut, guests, activeRatePlan, computedExtraLines, ops.settings]);

  const freeUnitsForDates = useMemo(() => {
    if (!activeRoom || !checkIn || !checkOut || checkOut <= checkIn) return 0;
    return getFreeUnits(activeRoom.id, checkIn, checkOut, ops.rooms, ops.bookings);
  }, [activeRoom, checkIn, checkOut, ops.rooms, ops.bookings]);

  // 2-month availability calendar strip (60 days)
  const calendarDays = useMemo(() => Array.from({ length: 60 }, (_, i) => addDaysIso(today, i)), [today]);

  const handleFindNextAvailable = () => {
    if (!activeRoom) return;
    const found = findNextAvailableRange(activeRoom, activeRoom.minStay || 2, ops.rooms, ops.bookings, checkIn);
    if (!found) {
      onNotify(`No open dates found in the next 90 days for ${activeRoom.name}.`);
      return;
    }
    setCheckIn(found.checkIn);
    setCheckOut(found.checkOut);
    onNotify(`Next open dates: ${found.checkIn} → ${found.checkOut}`);
  };

  const handleCreateBooking = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRoom || !quote || !quote.valid) {
      onNotify(quote?.error || 'Check dates and occupancy first.');
      return;
    }
    if (freeUnitsForDates <= 0) {
      onNotify(`${activeRoom.name} is sold out or blocked by a related villa buyout on those dates.`);
      return;
    }
    // Check scheduled extra capacities
    for (const line of computedExtraLines) {
      if (line.pricingBasis === 'scheduled' && line.scheduledDate && line.scheduledHour) {
        const ex = ops.extras.find((x) => x.id === line.extraId);
        if (ex) {
          const rem = getScheduledExtraRemaining(ex, line.scheduledDate, line.scheduledHour, ops.bookings);
          if (line.qty > rem) {
            onNotify(`${ex.name} only has ${rem} slot(s) left at ${line.scheduledHour} on ${line.scheduledDate}.`);
            return;
          }
        }
      }
    }
    if (!guestName.trim()) {
      onNotify('Enter the guest name.');
      return;
    }
    const nowIso = new Date().toISOString();
    const isDirectHold = bookingSource === 'direct';
    const holdExpiresAt = isDirectHold
      ? new Date(Date.now() + ops.settings.holdMinutes * 60_000).toISOString()
      : undefined;

    mutatePms((prev) => {
      const orderNumber = prev.settings.nextOrderNumber;
      const newBooking: PmsBooking = {
        id: uid('pmsb'),
        orderNumber,
        orderKey: uid('k'),
        estateId: activeRoom.estateId,
        roomId: activeRoom.id,
        checkIn,
        checkOut,
        guests,
        guestName: guestName.trim(),
        guestEmail: guestEmail.trim(),
        guestPhone: guestPhone.trim(),
        notes: guestNotes.trim(),
        ratePlanId: activeRatePlan?.id ?? '',
        ratePlanName: activeRatePlan?.name ?? 'Standard',
        cancellationDeadline: quote.cancellationDeadline,
        extras: computedExtraLines,
        nightsCount: quote.nightsCount,
        roomSubtotalCents: quote.roomSubtotalCents,
        discountCents: quote.discountCents,
        cleaningFeeCents: quote.cleaningFeeCents,
        extrasTotalCents: quote.extrasTotalCents,
        taxCents: quote.taxCents,
        totalCents: quote.totalCents,
        depositDueCents: quote.depositDueCents,
        balanceDueCents: quote.totalCents,
        paidCents: 0,
        refundedCents: 0,
        currency,
        taxRatePercent: prev.settings.taxRatePercent,
        taxInclusive: prev.settings.taxInclusive,
        source: bookingSource,
        status: isDirectHold ? 'hold' : 'confirmed',
        holdExpiresAt,
        paymentAttempts: [],
        verifiedTxns: [],
        problemTxnIds: [],
        paymentNotes: [
          {
            id: uid('pn'),
            at: nowIso,
            kind: 'info',
            message: isDirectHold
              ? `Direct booking created (${prev.settings.holdMinutes}-min hold awaiting deposit).`
              : 'Walk-in / phone booking confirmed at front desk.',
          },
        ],
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      return {
        ...prev,
        settings: { ...prev.settings, nextOrderNumber: orderNumber + 1 },
        bookings: [newBooking, ...prev.bookings],
      };
    });

    setGuestName('');
    setGuestEmail('');
    setGuestPhone('');
    setGuestNotes('');
    setExtraSelections({});
    onNotify(
      isDirectHold
        ? `Created hold booking for ${activeRoom.name} (${ops.settings.holdMinutes}-min hold).`
        : `Confirmed walk-in stay for ${activeRoom.name}.`
    );
    setTab('orders');
  };

  // Inventory CRUD state
  const [newEstateName, setNewEstateName] = useState('');
  const [newEstateTaxNo, setNewEstateTaxNo] = useState('');
  const [newRoomName, setNewRoomName] = useState('');
  const [newRoomBuyout, setNewRoomBuyout] = useState(false);
  const [newRoomUnits, setNewRoomUnits] = useState('1');
  const [newRoomWeekRate, setNewRoomWeekRate] = useState('1500');
  const [newRoomWeekendRate, setNewRoomWeekendRate] = useState('1850');
  const [seasonDraft, setSeasonDraft] = useState<Record<string, { start: string; end: string; rate: string }>>({});
  const [newExtraName, setNewExtraName] = useState('');
  const [newExtraPrice, setNewExtraPrice] = useState('250');
  const [newExtraBasis, setNewExtraBasis] = useState<PmsExtraPricingBasis>('stay');
  const [newExtraCap, setNewExtraCap] = useState('2');
  const [newPlanName, setNewPlanName] = useState('');
  const [newPlanDiscount, setNewPlanDiscount] = useState('10');
  const [newPlanMinNights, setNewPlanMinNights] = useState('2');
  const [newPlanCancelDays, setNewPlanCancelDays] = useState('7');

  const toggleBuyoutLink = (roomId: string, otherId: string) => {
    mutatePms((prev) => {
      const target = prev.rooms.find((r) => r.id === roomId);
      const already = (target?.blocksRoomIds || []).includes(otherId);
      return {
        ...prev,
        rooms: prev.rooms.map((r) => {
          if (r.id === roomId) {
            const list = new Set(r.blocksRoomIds || []);
            if (already) list.delete(otherId);
            else list.add(otherId);
            return { ...r, blocksRoomIds: Array.from(list) };
          }
          if (r.id === otherId) {
            // Keep conflict link bidirectional
            const list = new Set(r.blocksRoomIds || []);
            if (already) list.delete(roomId);
            else list.add(roomId);
            return { ...r, blocksRoomIds: Array.from(list) };
          }
          return r;
        }),
      };
    });
  };

  const handleAddEstate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEstateName.trim()) return;
    const est: PmsEstate = {
      id: uid('est'),
      name: newEstateName.trim(),
      legalName: newEstateName.trim(),
      taxNumber: newEstateTaxNo.trim(),
      address: '',
      checkInTime: '14:00',
      checkOutTime: '10:00',
      contactPhone: '',
      contactEmail: '',
      directions: '',
    };
    mutatePms((prev) => ({ ...prev, estates: [...prev.estates, est] }));
    setNewEstateName('');
    setNewEstateTaxNo('');
    onNotify(`Added estate: ${est.name}`);
  };

  const handleAddRoom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoomName.trim()) return;
    const rm: PmsRoom = {
      id: uid('rm'),
      estateId: ops.estates[0]?.id ?? 'est_main',
      name: newRoomName.trim(),
      isBuyout: newRoomBuyout,
      units: Math.max(1, Number(newRoomUnits) || 1),
      maxGuests: newRoomBuyout ? 10 : 2,
      bedrooms: newRoomBuyout ? 4 : 1,
      bathrooms: newRoomBuyout ? 3 : 1,
      beds: newRoomBuyout ? 5 : 1,
      sizeSqm: newRoomBuyout ? 280 : 40,
      amenities: ['Wi-Fi'],
      weeknightRateCents: Math.round(Math.max(0, Number(newRoomWeekRate) || 0) * 100),
      weekendRateCents: Math.round(Math.max(0, Number(newRoomWeekendRate) || 0) * 100),
      cleaningFeeCents: 0,
      minStay: 1,
      maxStay: 60,
      noticeDays: 0,
      seasonalRates: [],
      blocksRoomIds: [],
    };
    mutatePms((prev) => ({ ...prev, rooms: [...prev.rooms, rm] }));
    setNewRoomName('');
    onNotify(`Added room: ${rm.name}`);
  };

  const handleAddSeasonalRate = (roomId: string) => {
    const d = seasonDraft[roomId];
    if (!d?.start || !d?.end || d.end < d.start || !Number(d.rate)) {
      onNotify('Enter valid seasonal start date, end date, and nightly rate.');
      return;
    }
    mutatePms((prev) => ({
      ...prev,
      rooms: prev.rooms.map((r) =>
        r.id === roomId
          ? {
              ...r,
              seasonalRates: [
                ...r.seasonalRates,
                {
                  id: uid('sea'),
                  startDate: d.start,
                  endDate: d.end,
                  nightlyRateCents: Math.round(Number(d.rate) * 100),
                },
              ],
            }
          : r
      ),
    }));
    setSeasonDraft((prev) => ({ ...prev, [roomId]: { start: '', end: '', rate: '' } }));
    onNotify('Added seasonal rate override.');
  };

  const handleAddExtra = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newExtraName.trim()) return;
    const ex: PmsExtra = {
      id: uid('ex'),
      estateId: '',
      name: newExtraName.trim(),
      priceCents: Math.round(Math.max(0, Number(newExtraPrice) || 0) * 100),
      pricingBasis: newExtraBasis,
      slotCapacity: Math.max(1, Number(newExtraCap) || 1),
      active: true,
    };
    mutatePms((prev) => ({ ...prev, extras: [...prev.extras, ex] }));
    setNewExtraName('');
    onNotify(`Added extra: ${ex.name}`);
  };

  const handleAddRatePlan = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlanName.trim()) return;
    const rp: PmsRatePlan = {
      id: uid('rp'),
      name: newPlanName.trim(),
      discountPercent: Math.max(0, Math.min(80, Number(newPlanDiscount) || 0)),
      minNights: Math.max(1, Number(newPlanMinNights) || 1),
      terms: '',
      freeCancelDays: newPlanCancelDays === '' ? null : Math.max(0, Number(newPlanCancelDays)),
    };
    mutatePms((prev) => ({ ...prev, ratePlans: [...prev.ratePlans, rp] }));
    setNewPlanName('');
    onNotify(`Added rate plan: ${rp.name}`);
  };

  return (
    <div className="space-y-5">
      {/* Header strip */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white border border-[#E4E7EC] rounded-xl p-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#0F5C4D]">
            Hospitality PMS · Multi-Estate, Buyouts, Channels &amp; OneGate v2
          </p>
          <h2 className="font-display text-lg font-bold text-[#0F172A] mt-0.5">
            Front desk, 14-day occupancy grid, iCal / Zodomus sync &amp; hardened payments
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Runs natively inside OmniGrow using workspace currency ({currency}) &amp; {ops.settings.taxLabel} ({ops.settings.taxRatePercent}%).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText('[braham_booking]').catch(() => {});
              onNotify('Copied [braham_booking] WordPress shortcode.');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#334155] bg-[#F8FAFC] hover:bg-[#F1F5F9] border border-[#E4E7EC] rounded-lg cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            Copy shortcode
          </button>
          <a
            href="/assets/aistudio/braham-pms-booking_c5af559d.php"
            download="braham-pms-booking.php"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B473C] rounded-lg"
          >
            <Download className="w-3.5 h-3.5" />
            WP plugin (.php)
          </a>
        </div>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 bg-white border border-[#E4E7EC] rounded-xl">
          <p className="text-xs text-[#64748B]">Stays this month</p>
          <p className="font-display text-2xl font-bold font-mono-num text-[#0F172A] mt-1">{monthStays}</p>
        </div>
        <div className="p-4 bg-white border border-[#E4E7EC] rounded-xl">
          <p className="text-xs text-[#64748B]">Confirmed booking value</p>
          <p className="font-display text-2xl font-bold font-mono-num text-[#0F5C4D] mt-1">{fmtCents(confirmedValueCents)}</p>
        </div>
        <div className="p-4 bg-white border border-[#E4E7EC] rounded-xl">
          <p className="text-xs text-[#64748B]">Occupancy tonight</p>
          <p className="font-display text-2xl font-bold font-mono-num text-[#0F172A] mt-1">
            {occupancyPct}% <span className="text-xs font-normal text-[#64748B]">({occupiedTonight}/{totalUnits})</span>
          </p>
        </div>
        <div className="p-4 bg-white border border-[#E4E7EC] rounded-xl">
          <p className="text-xs text-[#64748B]">Open holds &amp; alerts</p>
          <p className={`font-display text-2xl font-bold font-mono-num mt-1 ${openHoldsOrAlerts > 0 ? 'text-amber-700' : 'text-[#0F172A]'}`}>
            {openHoldsOrAlerts}
          </p>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="flex border-b border-[#E4E7EC] gap-1 overflow-x-auto">
        {(
          [
            { id: 'desk', label: 'Front desk & grid', icon: CalendarRange },
            { id: 'book', label: 'Direct booking & quote', icon: Calendar },
            { id: 'orders', label: `Orders & OneGate (${ops.bookings.length})`, icon: CreditCard },
            { id: 'inventory', label: `Estates & rooms (${ops.rooms.length})`, icon: Building2 },
            { id: 'channels', label: `Channels (${ops.icalChannels.length + ops.zodomusConnections.length})`, icon: RefreshCw },
            { id: 'settings', label: 'Settings', icon: Settings },
          ] as Array<{ id: PmsTab; label: string; icon: React.ComponentType<{ className?: string }> }>
        ).map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold border-b-2 -mb-px whitespace-nowrap cursor-pointer ${
                tab === item.id
                  ? 'border-[#0F5C4D] text-[#0F5C4D]'
                  : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: FRONT DESK & 14-DAY OCCUPANCY GRID */}
      {tab === 'desk' && (
        <div className="space-y-5">
          {/* Today cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white border border-[#E4E7EC] rounded-xl p-4 space-y-2">
              <p className="text-xs font-bold text-[#0F172A] flex items-center gap-1.5">
                <LogIn className="w-3.5 h-3.5 text-[#0F5C4D]" /> Arrivals today ({arrivalsToday.length})
              </p>
              {arrivalsToday.length === 0 ? (
                <p className="text-xs text-[#64748B]">No arrivals due today.</p>
              ) : (
                arrivalsToday.map((b) => (
                  <div key={b.id} className="p-2.5 bg-[#F8FAFC] border border-[#E4E7EC] rounded-lg flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold truncate">{b.guestName}</p>
                      <p className="text-[11px] text-[#64748B] truncate">{ops.rooms.find((r) => r.id === b.roomId)?.name}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        mutatePms((prev) => ({
                          ...prev,
                          bookings: prev.bookings.map((x) => (x.id === b.id ? { ...x, status: 'checked_in' } : x)),
                        }));
                        onNotify(`Checked in ${b.guestName}.`);
                      }}
                      className="px-2.5 py-1 bg-[#0F5C4D] text-white font-semibold rounded cursor-pointer shrink-0"
                    >
                      Check in
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="bg-white border border-[#E4E7EC] rounded-xl p-4 space-y-2">
              <p className="text-xs font-bold text-[#0F172A] flex items-center gap-1.5">
                <LogOut className="w-3.5 h-3.5 text-amber-700" /> Departures due ({departuresToday.length})
              </p>
              {departuresToday.length === 0 ? (
                <p className="text-xs text-[#64748B]">No departures due today.</p>
              ) : (
                departuresToday.map((b) => (
                  <div key={b.id} className="p-2.5 bg-[#F8FAFC] border border-[#E4E7EC] rounded-lg flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold truncate">{b.guestName}</p>
                      <p className="text-[11px] text-[#64748B] truncate">{ops.rooms.find((r) => r.id === b.roomId)?.name}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        mutatePms((prev) => ({
                          ...prev,
                          bookings: prev.bookings.map((x) => (x.id === b.id ? { ...x, status: 'checked_out' } : x)),
                        }));
                        onNotify(`Checked out ${b.guestName}.`);
                      }}
                      className="px-2.5 py-1 bg-amber-600 text-white font-semibold rounded cursor-pointer shrink-0"
                    >
                      Check out
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="bg-white border border-[#E4E7EC] rounded-xl p-4 space-y-2">
              <p className="text-xs font-bold text-[#0F172A]">In house ({inHouseNow.length})</p>
              {inHouseNow.length === 0 ? (
                <p className="text-xs text-[#64748B]">No guests checked in right now.</p>
              ) : (
                inHouseNow.map((b) => (
                  <div key={b.id} className="p-2.5 bg-[#F8FAFC] border border-[#E4E7EC] rounded-lg flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold truncate">{b.guestName}</p>
                      <p className="text-[11px] text-[#64748B] font-mono-num">Out {b.checkOut}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        mutatePms((prev) => ({
                          ...prev,
                          bookings: prev.bookings.map((x) => (x.id === b.id ? applyEarlyCheckout(x, today) : x)),
                        }));
                        onNotify(`Early check-out completed for ${b.guestName}. Remaining nights reopened.`);
                      }}
                      className="px-2 py-1 border border-amber-300 bg-amber-50 text-amber-900 font-semibold rounded cursor-pointer shrink-0 text-[11px]"
                      title="Trims check-out to today so remaining nights become bookable immediately"
                    >
                      Early out
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* 14-day Color-Coded Occupancy Grid */}
          <div className="bg-white border border-[#E4E7EC] rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#0F172A]">14-day occupancy grid</h3>
                <p className="text-xs text-[#64748B]">Shows used/total physical units and mutual whole-villa buyout blocks.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-emerald-100 border border-emerald-300 inline-block" /> Free</span>
                <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-amber-100 border border-amber-300 inline-block" /> Partial</span>
                <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-rose-100 border border-rose-300 inline-block" /> Full</span>
                <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-slate-200 border border-slate-400 inline-block" /> Buyout blocked</span>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-[11px]">
                <thead>
                  <tr className="text-[#64748B] border-b border-[#E4E7EC]">
                    <th className="py-2 pr-3 text-left font-semibold sticky left-0 bg-white min-w-[190px]">Room / Villa</th>
                    {gridDays.map((d) => (
                      <th key={d} className="py-2 px-1 text-center font-mono-num min-w-[44px]">
                        {d.slice(8)}/{d.slice(5, 7)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {ops.rooms.map((room) => (
                    <tr key={room.id}>
                      <td className="py-2 pr-3 font-medium text-[#0F172A] sticky left-0 bg-white">
                        {room.name}
                        {room.isBuyout && (
                          <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 font-semibold">
                            Buyout
                          </span>
                        )}
                      </td>
                      {(occupancyGrid[room.id] ?? []).map((cell) => {
                        const cls =
                          cell.status === 'buyout_blocked'
                            ? 'bg-slate-200 text-slate-700'
                            : cell.status === 'full'
                              ? 'bg-rose-100 text-rose-800 font-bold'
                              : cell.status === 'partial'
                                ? 'bg-amber-100 text-amber-800 font-semibold'
                                : 'bg-emerald-50 text-emerald-800';
                        return (
                          <td key={cell.date} className="p-0.5 text-center">
                            <div
                              className={`py-1.5 rounded font-mono-num ${cls}`}
                              title={`${room.name} · ${cell.date}: ${cell.blockedByRelated ? 'Blocked by related villa/room booking' : `${cell.used}/${cell.units} used`}`}
                            >
                              {cell.blockedByRelated ? 'BLK' : `${cell.used}/${cell.units}`}
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Message Preview + GET-safe Self-Cancel Demo */}
          {ops.bookings.length > 0 && (
            <div className="bg-white border border-[#E4E7EC] rounded-xl p-4 space-y-3 text-xs">
              <h3 className="text-sm font-bold text-[#0F172A]">Guest lifecycle emails &amp; scanner-safe cancellation</h3>
              <div className="flex flex-wrap gap-2 items-center">
                {(() => {
                  const latest = ops.bookings[0];
                  const est = ops.estates.find((e) => e.id === latest.estateId);
                  return (
                    <>
                      <span className="text-[#475569]">Latest booking: <strong>#{latest.orderNumber}</strong> ({latest.guestName})</span>
                      {(['balance', 'arrival', 'review'] as const).map((kind) => (
                        <button
                          key={kind}
                          type="button"
                          onClick={() => setMsgPreview(buildGuestMessagePreview(kind, latest, est, ops.settings, fmtCents))}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#D0D5DD] hover:bg-[#F8FAFC] rounded-md cursor-pointer"
                        >
                          <Mail className="w-3 h-3" /> Preview {kind} email
                        </button>
                      ))}
                      {latest.status !== 'cancelled' && latest.status !== 'cancelled_desk' && (
                        cancelStepBookingId === latest.id ? (
                          <div className="inline-flex items-center gap-1.5 bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-md">
                            <span className="text-rose-800 font-semibold">Confirm cancel?</span>
                            <button
                              type="button"
                              onClick={() => {
                                mutatePms((prev) => ({
                                  ...prev,
                                  bookings: prev.bookings.map((b) =>
                                    b.id === latest.id ? { ...b, status: 'cancelled_desk' } : b
                                  ),
                                }));
                                setCancelStepBookingId(null);
                                onNotify(`Cancelled #${latest.orderNumber} and released inventory.`);
                              }}
                              className="px-2 py-0.5 bg-rose-600 text-white rounded font-semibold cursor-pointer"
                            >
                              POST Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => setCancelStepBookingId(null)}
                              className="text-[#475569] cursor-pointer"
                            >
                              Keep
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setCancelStepBookingId(latest.id)}
                            className="px-2.5 py-1.5 border border-rose-200 text-rose-700 rounded-md cursor-pointer hover:bg-rose-50"
                            title="Two-step GET-safe confirmation prevents email scanners from auto-cancelling stays"
                          >
                            Guest cancel link (2-step)
                          </button>
                        )
                      )}
                    </>
                  );
                })()}
              </div>
              {msgPreview && (
                <div className="p-3 bg-[#F8FAFC] border border-[#E4E7EC] rounded-lg space-y-1">
                  <div className="flex justify-between">
                    <p className="font-bold text-[#0F172A]">{msgPreview.subject}</p>
                    <button type="button" onClick={() => setMsgPreview(null)} className="text-[#64748B] cursor-pointer">Close</button>
                  </div>
                  <p className="whitespace-pre-line text-[#334155]">{msgPreview.body}</p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: DIRECT BOOKING & QUOTE */}
      {tab === 'book' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <form onSubmit={handleCreateBooking} className="lg:col-span-7 bg-white border border-[#E4E7EC] rounded-xl p-5 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#0F172A]">New stay booking (single-estate guard)</h3>
              <div className="inline-flex bg-[#F1F5F9] p-0.5 rounded-lg">
                <button
                  type="button"
                  onClick={() => setBookingSource('direct')}
                  className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${bookingSource === 'direct' ? 'bg-white text-[#0F5C4D] shadow-xs' : 'text-[#64748B]'}`}
                >
                  Direct ({ops.settings.holdMinutes}m hold)
                </button>
                <button
                  type="button"
                  onClick={() => setBookingSource('walk_in')}
                  className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${bookingSource === 'walk_in' ? 'bg-white text-[#0F5C4D] shadow-xs' : 'text-[#64748B]'}`}
                >
                  Walk-in / phone
                </button>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="font-medium text-[#475569]">Estate / property</span>
                <select
                  value={selectedEstateId}
                  onChange={(e) => {
                    setSelectedEstateId(e.target.value);
                    const first = ops.rooms.find((r) => r.estateId === e.target.value);
                    if (first) setSelectedRoomId(first.id);
                  }}
                  className="mt-1 w-full px-3 py-2 border border-[#D0D5DD] rounded-lg bg-white"
                >
                  {ops.estates.map((est) => (
                    <option key={est.id} value={est.id}>{est.name}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="font-medium text-[#475569]">Room / Villa</span>
                <select
                  value={activeRoom?.id ?? ''}
                  onChange={(e) => setSelectedRoomId(e.target.value)}
                  className="mt-1 w-full px-3 py-2 border border-[#D0D5DD] rounded-lg bg-white"
                >
                  {estateRooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} {r.isBuyout ? '(Whole-villa buyout)' : `(${r.units} unit${r.units === 1 ? '' : 's'})`} · max {r.maxGuests}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid sm:grid-cols-4 gap-3 items-end">
              <label className="block">
                <span className="font-medium text-[#475569]">Check-in</span>
                <input
                  type="date"
                  value={checkIn}
                  onChange={(e) => {
                    setCheckIn(e.target.value);
                    if (checkOut <= e.target.value) setCheckOut(addDaysIso(e.target.value, activeRoom?.minStay || 1));
                  }}
                  className="mt-1 w-full px-3 py-2 border border-[#D0D5DD] rounded-lg"
                />
              </label>
              <label className="block">
                <span className="font-medium text-[#475569]">Check-out</span>
                <input
                  type="date"
                  min={addDaysIso(checkIn, 1)}
                  value={checkOut}
                  onChange={(e) => setCheckOut(e.target.value)}
                  className="mt-1 w-full px-3 py-2 border border-[#D0D5DD] rounded-lg"
                />
              </label>
              <label className="block">
                <span className="font-medium text-[#475569]">Guests</span>
                <input
                  type="number"
                  min={1}
                  max={activeRoom?.maxGuests || 20}
                  value={guests}
                  onChange={(e) => setGuests(Math.max(1, Number(e.target.value) || 1))}
                  className="mt-1 w-full px-3 py-2 border border-[#D0D5DD] rounded-lg font-mono-num"
                />
              </label>
              <button
                type="button"
                onClick={handleFindNextAvailable}
                className="px-3 py-2 border border-[#0F5C4D] text-[#0F5C4D] hover:bg-[#EAF3F1] font-semibold rounded-lg cursor-pointer h-[36px]"
              >
                Next open dates
              </button>
            </div>

            <label className="block">
              <span className="font-medium text-[#475569]">Rate plan (cancellation policy snapshotted at booking)</span>
              <select
                value={ratePlanId}
                onChange={(e) => setRatePlanId(e.target.value)}
                className="mt-1 w-full px-3 py-2 border border-[#D0D5DD] rounded-lg bg-white"
              >
                {ops.ratePlans.map((rp) => (
                  <option key={rp.id} value={rp.id}>
                    {rp.name} {rp.discountPercent > 0 ? `(-${rp.discountPercent}%)` : ''} · min {rp.minNights}n ·{' '}
                    {rp.freeCancelDays === null ? 'Non-refundable' : `Free cancel ${rp.freeCancelDays}d prior`}
                  </option>
                ))}
              </select>
            </label>

            {/* 5-basis extras */}
            {availableExtras.length > 0 && (
              <div className="space-y-2 border-t border-[#F1F5F9] pt-3">
                <p className="font-semibold text-[#334155]">Extras &amp; scheduled services</p>
                {availableExtras.map((ex) => {
                  const sel = extraSelections[ex.id] ?? { qty: 0, date: checkIn, hour: '10:00' };
                  const rem =
                    ex.pricingBasis === 'scheduled'
                      ? getScheduledExtraRemaining(ex, sel.date, sel.hour, ops.bookings)
                      : null;
                  return (
                    <div key={ex.id} className="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-[#F8FAFC] border border-[#E4E7EC] rounded-lg">
                      <div>
                        <p className="font-medium text-[#0F172A]">{ex.name}</p>
                        <p className="text-[11px] text-[#64748B]">
                          {fmtCents(ex.priceCents)} / {ex.pricingBasis.replace('_', ' ')}
                          {rem !== null ? ` · ${rem}/${ex.slotCapacity} open` : ''}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {ex.pricingBasis === 'scheduled' && sel.qty > 0 && (
                          <>
                            <input
                              type="date"
                              value={sel.date}
                              onChange={(e) =>
                                setExtraSelections((p) => ({ ...p, [ex.id]: { ...sel, date: e.target.value } }))
                              }
                              className="px-2 py-1 border border-[#D0D5DD] rounded bg-white text-[11px]"
                            />
                            <input
                              type="time"
                              value={sel.hour}
                              onChange={(e) =>
                                setExtraSelections((p) => ({ ...p, [ex.id]: { ...sel, hour: e.target.value } }))
                              }
                              className="px-2 py-1 border border-[#D0D5DD] rounded bg-white text-[11px]"
                            />
                          </>
                        )}
                        <input
                          type="number"
                          min={0}
                          max={20}
                          value={sel.qty}
                          onChange={(e) =>
                            setExtraSelections((p) => ({
                              ...p,
                              [ex.id]: { ...sel, qty: Math.max(0, Number(e.target.value) || 0) },
                            }))
                          }
                          className="w-16 px-2 py-1 border border-[#D0D5DD] rounded font-mono-num bg-white"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="grid sm:grid-cols-3 gap-3 border-t border-[#F1F5F9] pt-3">
              <input
                required
                placeholder="Guest full name *"
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                className="px-3 py-2 border border-[#D0D5DD] rounded-lg"
              />
              <input
                type="email"
                placeholder="Guest email"
                value={guestEmail}
                onChange={(e) => setGuestEmail(e.target.value)}
                className="px-3 py-2 border border-[#D0D5DD] rounded-lg"
              />
              <input
                type="tel"
                placeholder="Phone / WhatsApp"
                value={guestPhone}
                onChange={(e) => setGuestPhone(e.target.value)}
                className="px-3 py-2 border border-[#D0D5DD] rounded-lg"
              />
            </div>
            <textarea
              rows={2}
              placeholder="Special requests, ETA, dietary needs..."
              value={guestNotes}
              onChange={(e) => setGuestNotes(e.target.value)}
              className="w-full px-3 py-2 border border-[#D0D5DD] rounded-lg"
            />
            <button
              type="submit"
              disabled={!quote?.valid || freeUnitsForDates <= 0}
              className="w-full py-2.5 bg-[#0F5C4D] hover:bg-[#0B473C] text-white font-bold rounded-lg cursor-pointer disabled:opacity-50"
            >
              {bookingSource === 'direct' ? 'Create booking hold' : 'Confirm walk-in stay'}
            </button>
          </form>

          {/* Right column: Quote + 60-day room availability */}
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-[#EAF3F1] border border-[#B8D7CE] rounded-xl p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#0F172A]">Stay quote</h3>
                <span
                  className={`text-[11px] font-bold px-2 py-0.5 rounded ${
                    freeUnitsForDates > 0 ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                  }`}
                >
                  {freeUnitsForDates > 0 ? `${freeUnitsForDates} unit(s) free` : 'Unavailable / blocked'}
                </span>
              </div>
              {quote && !quote.valid ? (
                <p className="text-rose-700 font-medium flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0" /> {quote.error}
                </p>
              ) : quote ? (
                <div className="space-y-1.5 font-mono-num">
                  <div className="flex justify-between">
                    <span>{quote.nightsCount} night(s) room subtotal</span>
                    <span>{fmtCents(quote.roomSubtotalCents)}</span>
                  </div>
                  {quote.discountCents > 0 && (
                    <div className="flex justify-between text-emerald-800">
                      <span>{activeRatePlan?.name} discount</span>
                      <span>-{fmtCents(quote.discountCents)}</span>
                    </div>
                  )}
                  {quote.cleaningFeeCents > 0 && (
                    <div className="flex justify-between">
                      <span>Cleaning fee</span>
                      <span>{fmtCents(quote.cleaningFeeCents)}</span>
                    </div>
                  )}
                  {quote.extrasTotalCents > 0 && (
                    <div className="flex justify-between">
                      <span>Extras &amp; services</span>
                      <span>{fmtCents(quote.extrasTotalCents)}</span>
                    </div>
                  )}
                  {ops.settings.taxRatePercent > 0 && (
                    <div className="flex justify-between text-[#475569]">
                      <span>{ops.settings.taxInclusive ? 'Includes' : 'Plus'} {ops.settings.taxLabel} ({ops.settings.taxRatePercent}%)</span>
                      <span>{fmtCents(quote.taxCents)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-sm font-bold text-[#0F172A] pt-2 border-t border-[#B8D7CE]">
                    <span>Total</span>
                    <span>{fmtCents(quote.totalCents)}</span>
                  </div>
                  <div className="flex justify-between text-[#0F5C4D] font-bold">
                    <span>Deposit due ({ops.settings.depositPercent}%)</span>
                    <span>{fmtCents(quote.depositDueCents)}</span>
                  </div>
                  <div className="flex justify-between text-[#475569]">
                    <span>Balance due later</span>
                    <span>{fmtCents(quote.balanceDueCents)}</span>
                  </div>
                  <p className="text-[11px] font-sans text-[#334155] pt-1">
                    Cancellation deadline snapshot: <strong>{quote.cancellationDeadline === 'none' ? 'Non-refundable' : quote.cancellationDeadline || 'Manual'}</strong>
                  </p>
                </div>
              ) : null}
            </div>

            {activeRoom && (
              <div className="bg-white border border-[#E4E7EC] rounded-xl p-4 space-y-2.5">
                <p className="text-xs font-bold text-[#0F172A]">2-month availability — {activeRoom.name}</p>
                <div className="grid grid-cols-10 gap-1">
                  {calendarDays.map((d) => {
                    const free = getFreeUnits(activeRoom.id, d, addDaysIso(d, 1), ops.rooms, ops.bookings);
                    const inSelected = d >= checkIn && d < checkOut;
                    return (
                      <button
                        key={d}
                        type="button"
                        onClick={() => {
                          setCheckIn(d);
                          setCheckOut(addDaysIso(d, activeRoom.minStay || 1));
                        }}
                        title={`${d}: ${free} free`}
                        className={`text-[10px] font-mono-num py-1 rounded border cursor-pointer ${
                          inSelected
                            ? 'bg-[#0F5C4D] text-white border-[#0F5C4D] font-bold'
                            : free > 0
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:border-[#0F5C4D]'
                              : 'bg-rose-50 text-rose-400 border-rose-200 line-through'
                        }`}
                      >
                        {d.slice(8)}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: ORDERS & ONEGATE V2 */}
      {tab === 'orders' && (
        <PmsOrdersTab
          data={data}
          ops={ops}
          mutatePms={mutatePms}
          onNotify={onNotify}
          serverStatus={serverStatus}
        />
      )}

      {/* TAB 4: ESTATES, ROOMS, BUYOUT CONFLICTS, SEASONAL RATES, EXTRAS & RATE PLANS */}
      {tab === 'inventory' && (
        <div className="space-y-5 text-xs">
          {/* Estates */}
          <div className="bg-white border border-[#E4E7EC] rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#0F172A]">Estates / properties</h3>
            <div className="grid sm:grid-cols-2 gap-3">
              {ops.estates.map((est) => (
                <div key={est.id} className="p-3 border border-[#E4E7EC] rounded-lg space-y-1.5">
                  <p className="font-bold text-[#0F172A]">{est.name}</p>
                  <p className="text-[11px] text-[#64748B]">
                    Check-in {est.checkInTime} · Check-out {est.checkOutTime}
                    {est.taxNumber ? ` · ${ops.settings.taxLabel}: ${est.taxNumber}` : ''}
                  </p>
                  <input
                    value={est.taxNumber}
                    onChange={(e) =>
                      mutatePms((prev) => ({
                        ...prev,
                        estates: prev.estates.map((x) => (x.id === est.id ? { ...x, taxNumber: e.target.value } : x)),
                      }))
                    }
                    placeholder={`${ops.settings.taxLabel} registration number (optional)`}
                    className="w-full px-2.5 py-1 border border-[#D0D5DD] rounded text-[11px]"
                  />
                </div>
              ))}
            </div>
            <form onSubmit={handleAddEstate} className="flex flex-wrap gap-2">
              <input
                value={newEstateName}
                onChange={(e) => setNewEstateName(e.target.value)}
                placeholder="New estate name"
                className="px-3 py-1.5 border border-[#D0D5DD] rounded-lg"
              />
              <input
                value={newEstateTaxNo}
                onChange={(e) => setNewEstateTaxNo(e.target.value)}
                placeholder="Tax / VAT number"
                className="px-3 py-1.5 border border-[#D0D5DD] rounded-lg"
              />
              <button type="submit" className="px-3 py-1.5 bg-[#0F5C4D] text-white font-semibold rounded-lg cursor-pointer inline-flex items-center gap-1">
                <Plus className="w-3.5 h-3.5" /> Add estate
              </button>
            </form>
          </div>

          {/* Rooms & buyout conflict graph */}
          <div className="bg-white border border-[#E4E7EC] rounded-xl p-5 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-[#0F172A]">Rooms, seasonal rates &amp; buyout conflict links</h3>
              <p className="text-[#64748B]">Ticking a room under a whole-villa buyout automatically blocks both directions when checking availability.</p>
            </div>
            <form onSubmit={handleAddRoom} className="grid grid-cols-2 sm:grid-cols-6 gap-2 items-end">
              <input value={newRoomName} onChange={(e) => setNewRoomName(e.target.value)} placeholder="Room / villa name" className="col-span-2 px-3 py-1.5 border border-[#D0D5DD] rounded-lg" />
              <input type="number" min={1} value={newRoomUnits} onChange={(e) => setNewRoomUnits(e.target.value)} placeholder="Units" className="px-2.5 py-1.5 border border-[#D0D5DD] rounded-lg" />
              <input type="number" min={0} value={newRoomWeekRate} onChange={(e) => setNewRoomWeekRate(e.target.value)} placeholder="Weeknight" className="px-2.5 py-1.5 border border-[#D0D5DD] rounded-lg" />
              <input type="number" min={0} value={newRoomWeekendRate} onChange={(e) => setNewRoomWeekendRate(e.target.value)} placeholder="Fri/Sat" className="px-2.5 py-1.5 border border-[#D0D5DD] rounded-lg" />
              <button type="submit" className="px-3 py-1.5 bg-[#0F5C4D] text-white font-semibold rounded-lg cursor-pointer">Add room</button>
              <label className="col-span-2 inline-flex items-center gap-1.5 text-[11px] cursor-pointer">
                <input type="checkbox" checked={newRoomBuyout} onChange={(e) => setNewRoomBuyout(e.target.checked)} className="accent-[#0F5C4D]" />
                Whole-villa buyout room type
              </label>
            </form>

            <div className="space-y-3">
              {ops.rooms.map((r) => {
                const sd = seasonDraft[r.id] ?? { start: '', end: '', rate: '' };
                return (
                  <div key={r.id} className="border border-[#E4E7EC] rounded-lg p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-bold text-[#0F172A]">
                          {r.name} {r.isBuyout && <span className="ml-1 text-[10px] px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700">Buyout</span>}
                        </p>
                        <p className="text-[11px] text-[#64748B] font-mono-num">
                          {r.units} unit(s) · {fmtCents(r.weeknightRateCents)}/nt week · {fmtCents(r.weekendRateCents)}/nt Fri–Sat · Cleaning {fmtCents(r.cleaningFeeCents)} · Min {r.minStay}n
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => mutatePms((prev) => ({ ...prev, rooms: prev.rooms.filter((x) => x.id !== r.id) }))}
                        className="text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Bidirectional conflict links */}
                    <div className="flex flex-wrap gap-2 items-center pt-1">
                      <span className="text-[11px] font-semibold text-[#475569]">Mutually blocks:</span>
                      {ops.rooms
                        .filter((other) => other.id !== r.id)
                        .map((other) => {
                          const linked = (r.blocksRoomIds || []).includes(other.id);
                          return (
                            <label key={other.id} className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#E4E7EC] bg-[#F8FAFC] cursor-pointer text-[11px]">
                              <input
                                type="checkbox"
                                checked={linked}
                                onChange={() => toggleBuyoutLink(r.id, other.id)}
                                className="accent-[#0F5C4D]"
                              />
                              {other.name}
                            </label>
                          );
                        })}
                    </div>

                    {/* Seasonal rate overrides */}
                    <div className="flex flex-wrap gap-2 items-center pt-1">
                      <span className="text-[11px] font-semibold text-[#475569]">Seasonal overrides:</span>
                      {r.seasonalRates.map((sr) => (
                        <span key={sr.id} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-900 font-mono-num text-[11px]">
                          {sr.startDate}→{sr.endDate}: {fmtCents(sr.nightlyRateCents)}
                          <button
                            type="button"
                            onClick={() =>
                              mutatePms((prev) => ({
                                ...prev,
                                rooms: prev.rooms.map((x) =>
                                  x.id === r.id
                                    ? { ...x, seasonalRates: x.seasonalRates.filter((s) => s.id !== sr.id) }
                                    : x
                                ),
                              }))
                            }
                            className="text-rose-700 font-bold cursor-pointer ml-1"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                      <input type="date" value={sd.start} onChange={(e) => setSeasonDraft((p) => ({ ...p, [r.id]: { ...sd, start: e.target.value } }))} className="px-2 py-1 border border-[#D0D5DD] rounded text-[11px]" />
                      <input type="date" value={sd.end} onChange={(e) => setSeasonDraft((p) => ({ ...p, [r.id]: { ...sd, end: e.target.value } }))} className="px-2 py-1 border border-[#D0D5DD] rounded text-[11px]" />
                      <input type="number" placeholder="Rate" value={sd.rate} onChange={(e) => setSeasonDraft((p) => ({ ...p, [r.id]: { ...sd, rate: e.target.value } }))} className="w-20 px-2 py-1 border border-[#D0D5DD] rounded text-[11px] font-mono-num" />
                      <button type="button" onClick={() => handleAddSeasonalRate(r.id)} className="px-2 py-1 border border-[#0F5C4D] text-[#0F5C4D] rounded font-semibold cursor-pointer text-[11px]">+ Season</button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Rate plans & Extras */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white border border-[#E4E7EC] rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-bold text-[#0F172A]">Rate plans</h3>
              {ops.ratePlans.map((rp) => (
                <div key={rp.id} className="flex items-center justify-between p-2.5 border border-[#E4E7EC] rounded-lg">
                  <div>
                    <p className="font-semibold text-[#0F172A]">{rp.name} ({rp.discountPercent}% off)</p>
                    <p className="text-[11px] text-[#64748B]">Min {rp.minNights}n · {rp.freeCancelDays === null ? 'Non-refundable' : `Free cancel ${rp.freeCancelDays}d prior`}</p>
                  </div>
                  <button type="button" onClick={() => mutatePms((p) => ({ ...p, ratePlans: p.ratePlans.filter((x) => x.id !== rp.id) }))} className="text-rose-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              ))}
              <form onSubmit={handleAddRatePlan} className="grid grid-cols-2 gap-2">
                <input value={newPlanName} onChange={(e) => setNewPlanName(e.target.value)} placeholder="Plan name" className="px-2.5 py-1.5 border border-[#D0D5DD] rounded-md" />
                <input type="number" value={newPlanDiscount} onChange={(e) => setNewPlanDiscount(e.target.value)} placeholder="Discount %" className="px-2.5 py-1.5 border border-[#D0D5DD] rounded-md" />
                <input type="number" value={newPlanMinNights} onChange={(e) => setNewPlanMinNights(e.target.value)} placeholder="Min nights" className="px-2.5 py-1.5 border border-[#D0D5DD] rounded-md" />
                <input type="number" value={newPlanCancelDays} onChange={(e) => setNewPlanCancelDays(e.target.value)} placeholder="Cancel days (blank=none)" className="px-2.5 py-1.5 border border-[#D0D5DD] rounded-md" />
                <button type="submit" className="col-span-2 py-1.5 bg-[#0F5C4D] text-white font-semibold rounded-md cursor-pointer">Add rate plan</button>
              </form>
            </div>

            <div className="bg-white border border-[#E4E7EC] rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-bold text-[#0F172A]">Extras &amp; scheduled services</h3>
              {ops.extras.map((ex) => (
                <div key={ex.id} className="flex items-center justify-between p-2.5 border border-[#E4E7EC] rounded-lg">
                  <div>
                    <p className="font-semibold text-[#0F172A]">{ex.name}</p>
                    <p className="text-[11px] text-[#64748B] font-mono-num">{fmtCents(ex.priceCents)} / {ex.pricingBasis.replace('_', ' ')}{ex.pricingBasis === 'scheduled' ? ` · cap ${ex.slotCapacity}/hr` : ''}</p>
                  </div>
                  <button type="button" onClick={() => mutatePms((p) => ({ ...p, extras: p.extras.filter((x) => x.id !== ex.id) }))} className="text-rose-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              ))}
              <form onSubmit={handleAddExtra} className="grid grid-cols-2 gap-2">
                <input value={newExtraName} onChange={(e) => setNewExtraName(e.target.value)} placeholder="Extra name" className="px-2.5 py-1.5 border border-[#D0D5DD] rounded-md" />
                <input type="number" value={newExtraPrice} onChange={(e) => setNewExtraPrice(e.target.value)} placeholder="Price" className="px-2.5 py-1.5 border border-[#D0D5DD] rounded-md" />
                <select value={newExtraBasis} onChange={(e) => setNewExtraBasis(e.target.value as PmsExtraPricingBasis)} className="px-2.5 py-1.5 border border-[#D0D5DD] rounded-md bg-white">
                  <option value="stay">Per stay</option>
                  <option value="night">Per night</option>
                  <option value="guest_night">Per guest / night</option>
                  <option value="unit">Per unit</option>
                  <option value="scheduled">Scheduled hourly</option>
                </select>
                <input type="number" min={1} value={newExtraCap} onChange={(e) => setNewExtraCap(e.target.value)} placeholder="Hourly capacity" className="px-2.5 py-1.5 border border-[#D0D5DD] rounded-md" />
                <button type="submit" className="col-span-2 py-1.5 bg-[#0F5C4D] text-white font-semibold rounded-md cursor-pointer">Add extra</button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: CHANNELS (iCal & Zodomus) */}
      {tab === 'channels' && (
        <PmsChannelsTab
          data={data}
          ops={ops}
          mutatePms={mutatePms}
          onNotify={onNotify}
          serverStatus={serverStatus}
        />
      )}

      {/* TAB 6: SETTINGS */}
      {tab === 'settings' && (
        <PmsSettingsTab
          data={data}
          ops={ops}
          mutatePms={mutatePms}
          onNotify={onNotify}
          serverStatus={serverStatus}
        />
      )}
    </div>
  );
};
