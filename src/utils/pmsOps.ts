import type { OmniGrowData } from '../types/omnigrow';
import type {
  PmsBooking,
  PmsBookingExtraLine,
  PmsEstate,
  PmsExtra,
  PmsIcalChannelPreset,
  PmsOccupancyCell,
  PmsOpsState,
  PmsQuoteResult,
  PmsRatePlan,
  PmsRoom,
  PmsSettings,
  PmsVerifiedTxn,
} from '../types/pmsOps';

export const PMS_ICAL_PRESETS: Array<{ id: PmsIcalChannelPreset; label: string }> = [
  { id: 'booking_com', label: 'Booking.com' },
  { id: 'airbnb', label: 'Airbnb' },
  { id: 'expedia', label: 'Expedia' },
  { id: 'agoda', label: 'Agoda' },
  { id: 'vrbo', label: 'VRBO' },
  { id: 'google_vr', label: 'Google Vacation Rentals' },
  { id: 'tripadvisor', label: 'Tripadvisor' },
  { id: 'custom', label: 'Custom .ics feed' },
];

export function defaultCurrencyForCountry(country: string): string {
  return country === 'UG' ? 'UGX' : 'ZAR';
}

export function defaultTaxForCountry(country: string): { ratePercent: number; inclusive: boolean; label: string } {
  if (country === 'UG') return { ratePercent: 18, inclusive: false, label: 'VAT' };
  return { ratePercent: 15, inclusive: true, label: 'VAT' };
}

export function todayDateStr(offsetDays = 0): string {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y || 2027, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function diffNights(checkIn: string, checkOut: string): number {
  const a = Date.parse(`${checkIn}T00:00:00Z`);
  const b = Date.parse(`${checkOut}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return 0;
  return Math.round((b - a) / 86_400_000);
}

export function isWeekendNight(isoDate: string): boolean {
  const [y, m, d] = isoDate.split('-').map(Number);
  const day = new Date(Date.UTC(y || 2027, (m || 1) - 1, d || 1)).getUTCDay();
  // Friday (5) and Saturday (6) nights
  return day === 5 || day === 6;
}

export function generateShortRef(orderNumber: number, suffix?: string): string {
  const rand =
    suffix ||
    Math.random()
      .toString(36)
      .slice(2, 8)
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, 'X');
  // Pay by Bank (eft_v2) allows at most 20 chars
  return `B${orderNumber}-${rand}`.slice(0, 20);
}

export function createDefaultPmsOps(data?: Pick<OmniGrowData, 'settings'>): PmsOpsState {
  const country = data?.settings.country ?? 'ZA';
  const bizName = data?.settings.businessName?.trim() || 'Main Estate';
  const tax = defaultTaxForCountry(country);
  const year = new Date().getFullYear();

  const settings: PmsSettings = {
    depositPercent: 50,
    holdMinutes: 30,
    oneGatePaymentType: 'credit_card',
    allowDemoTransactions: false,
    taxRatePercent: tax.ratePercent,
    taxInclusive: tax.inclusive,
    taxLabel: tax.label,
    invoiceSeq: 0,
    invoiceYear: year,
    nextOrderNumber: 500_000_001,
    balanceReminderDays: 7,
    reviewUrl: '',
    arrivalDirectionsNote: 'Gate access code and parking bay details are sent 24 hours before check-in.',
  };

  const estateMain: PmsEstate = {
    id: 'est_main',
    name: bizName,
    legalName: bizName,
    taxNumber: '',
    address: '',
    checkInTime: '14:00',
    checkOutTime: '10:00',
    contactPhone: data?.settings.whatsappNumber || '',
    contactEmail: data?.settings.businessEmail || '',
    directions: 'Main reception entrance. Ask security for guest parking.',
  };

  const isUg = country === 'UG';
  const mult = isUg ? 230 : 1;

  const rooms: PmsRoom[] = [
    {
      id: 'rm_buyout',
      estateId: 'est_main',
      name: 'Whole Villa Exclusive Buyout',
      isBuyout: true,
      units: 1,
      maxGuests: 10,
      bedrooms: 4,
      bathrooms: 4,
      beds: 5,
      sizeSqm: 320,
      amenities: ['Private Pool', 'Full Kitchen', 'Braai / Patio', 'Wi-Fi', 'Solar Backup'],
      weeknightRateCents: Math.round(7800 * mult) * 100,
      weekendRateCents: Math.round(9200 * mult) * 100,
      cleaningFeeCents: Math.round(850 * mult) * 100,
      minStay: 2,
      maxStay: 30,
      noticeDays: 1,
      seasonalRates: [],
      blocksRoomIds: ['rm_garden', 'rm_family', 'rm_exec'],
    },
    {
      id: 'rm_garden',
      estateId: 'est_main',
      name: 'Garden Suite',
      isBuyout: false,
      units: 2,
      maxGuests: 2,
      bedrooms: 1,
      bathrooms: 1,
      beds: 1,
      sizeSqm: 42,
      amenities: ['King Bed', 'Garden Patio', 'Wi-Fi', 'Espresso Machine'],
      weeknightRateCents: Math.round(1450 * mult) * 100,
      weekendRateCents: Math.round(1750 * mult) * 100,
      cleaningFeeCents: Math.round(250 * mult) * 100,
      minStay: 1,
      maxStay: 60,
      noticeDays: 0,
      seasonalRates: [],
      blocksRoomIds: ['rm_buyout'],
    },
    {
      id: 'rm_family',
      estateId: 'est_main',
      name: 'Family Courtyard Cottage',
      isBuyout: false,
      units: 1,
      maxGuests: 4,
      bedrooms: 2,
      bathrooms: 1,
      beds: 3,
      sizeSqm: 78,
      amenities: ['Kitchenette', 'Courtyard View', 'Wi-Fi', 'Smart TV'],
      weeknightRateCents: Math.round(2400 * mult) * 100,
      weekendRateCents: Math.round(2850 * mult) * 100,
      cleaningFeeCents: Math.round(400 * mult) * 100,
      minStay: 1,
      maxStay: 60,
      noticeDays: 0,
      seasonalRates: [],
      blocksRoomIds: ['rm_buyout'],
    },
    {
      id: 'rm_exec',
      estateId: 'est_main',
      name: 'Executive Loft Suite',
      isBuyout: false,
      units: 1,
      maxGuests: 2,
      bedrooms: 1,
      bathrooms: 1,
      beds: 1,
      sizeSqm: 54,
      amenities: ['Work Desk', 'Balcony', 'Aircon', 'Wi-Fi'],
      weeknightRateCents: Math.round(1850 * mult) * 100,
      weekendRateCents: Math.round(2150 * mult) * 100,
      cleaningFeeCents: Math.round(300 * mult) * 100,
      minStay: 1,
      maxStay: 90,
      noticeDays: 0,
      seasonalRates: [],
      blocksRoomIds: ['rm_buyout'],
    },
  ];

  const ratePlans: PmsRatePlan[] = [
    {
      id: 'rp_flex',
      name: 'Flexible Rate',
      discountPercent: 0,
      minNights: 1,
      terms: 'Free cancellation up to 7 days before check-in.',
      freeCancelDays: 7,
    },
    {
      id: 'rp_nonref',
      name: 'Advance Saver (Non-refundable)',
      discountPercent: 12,
      minNights: 2,
      terms: 'Best direct rate. Non-refundable after confirmation.',
      freeCancelDays: null,
    },
    {
      id: 'rp_extended',
      name: 'Extended Stay (7+ nights)',
      discountPercent: 18,
      minNights: 7,
      terms: 'Discounted long-stay rate. Free cancellation up to 14 days prior.',
      freeCancelDays: 14,
    },
  ];

  const extras: PmsExtra[] = [
    {
      id: 'ex_airport',
      estateId: '',
      name: 'Private Airport Transfer',
      priceCents: Math.round(650 * mult) * 100,
      pricingBasis: 'stay',
      slotCapacity: 1,
      active: true,
    },
    {
      id: 'ex_breakfast',
      estateId: '',
      name: 'Full Farm Breakfast',
      priceCents: Math.round(185 * mult) * 100,
      pricingBasis: 'guest_night',
      slotCapacity: 1,
      active: true,
    },
    {
      id: 'ex_lateout',
      estateId: '',
      name: 'Late Check-out (15:00)',
      priceCents: Math.round(350 * mult) * 100,
      pricingBasis: 'unit',
      slotCapacity: 1,
      active: true,
    },
    {
      id: 'ex_spa',
      estateId: '',
      name: 'In-Suite Massage (60 min)',
      priceCents: Math.round(750 * mult) * 100,
      pricingBasis: 'scheduled',
      slotCapacity: 2,
      active: true,
    },
  ];

  return {
    settings,
    estates: [estateMain],
    rooms,
    ratePlans,
    extras,
    bookings: [],
    icalChannels: [],
    zodomusConnections: [],
  };
}

export function getPmsOps(data: OmniGrowData): PmsOpsState {
  const defaults = createDefaultPmsOps(data);
  if (!data.pmsOps) return defaults;
  return {
    settings: { ...defaults.settings, ...data.pmsOps.settings },
    estates: Array.isArray(data.pmsOps.estates) && data.pmsOps.estates.length > 0 ? data.pmsOps.estates : defaults.estates,
    rooms: Array.isArray(data.pmsOps.rooms) ? data.pmsOps.rooms : defaults.rooms,
    ratePlans: Array.isArray(data.pmsOps.ratePlans) && data.pmsOps.ratePlans.length > 0 ? data.pmsOps.ratePlans : defaults.ratePlans,
    extras: Array.isArray(data.pmsOps.extras) ? data.pmsOps.extras : defaults.extras,
    bookings: Array.isArray(data.pmsOps.bookings) ? data.pmsOps.bookings : [],
    icalChannels: Array.isArray(data.pmsOps.icalChannels) ? data.pmsOps.icalChannels : [],
    zodomusConnections: Array.isArray(data.pmsOps.zodomusConnections) ? data.pmsOps.zodomusConnections : [],
  };
}

/** Bookings currently occupying inventory (confirmed, checked_in, checked_out, or unexpired hold). */
export function isOccupyingBooking(booking: PmsBooking, nowMs = Date.now()): boolean {
  if (booking.status === 'confirmed' || booking.status === 'checked_in' || booking.status === 'checked_out') {
    return true;
  }
  if (booking.status === 'hold') {
    if (!booking.holdExpiresAt) return true;
    return Date.parse(booking.holdExpiresAt) > nowMs;
  }
  return false;
}

/**
 * Bidirectional buyout conflict graph:
 * If A blocks B, OR B blocks A, then A and B are mutually conflicting.
 */
export function getRelatedRoomIds(roomId: string, rooms: PmsRoom[]): string[] {
  const set = new Set<string>();
  const target = rooms.find((r) => r.id === roomId);
  if (target) {
    for (const id of target.blocksRoomIds || []) {
      if (id && id !== roomId) set.add(id);
    }
  }
  for (const r of rooms) {
    if (r.id !== roomId && (r.blocksRoomIds || []).includes(roomId)) {
      set.add(r.id);
    }
  }
  return Array.from(set);
}

export function getOverlappingBookings(
  bookings: PmsBooking[],
  checkIn: string,
  checkOut: string,
  roomId?: string,
  excludeBookingId?: string,
  nowMs = Date.now()
): PmsBooking[] {
  return bookings.filter((b) => {
    if (excludeBookingId && b.id === excludeBookingId) return false;
    if (roomId && b.roomId !== roomId) return false;
    if (!isOccupyingBooking(b, nowMs)) return false;
    return b.checkIn < checkOut && b.checkOut > checkIn;
  });
}

export function isRelatedRoomBusy(
  roomId: string,
  checkIn: string,
  checkOut: string,
  rooms: PmsRoom[],
  bookings: PmsBooking[],
  excludeBookingId?: string,
  nowMs = Date.now()
): boolean {
  const relatedIds = getRelatedRoomIds(roomId, rooms);
  if (relatedIds.length === 0) return false;
  const overlapping = getOverlappingBookings(bookings, checkIn, checkOut, undefined, excludeBookingId, nowMs);
  return overlapping.some((b) => relatedIds.includes(b.roomId));
}

/** Returns the lowest number of free physical units on any night of the stay. */
export function getFreeUnits(
  roomId: string,
  checkIn: string,
  checkOut: string,
  rooms: PmsRoom[],
  bookings: PmsBooking[],
  excludeBookingId?: string,
  nowMs = Date.now()
): number {
  const room = rooms.find((r) => r.id === roomId);
  if (!room) return 0;
  if (isRelatedRoomBusy(roomId, checkIn, checkOut, rooms, bookings, excludeBookingId, nowMs)) {
    return 0;
  }
  const overlapping = getOverlappingBookings(bookings, checkIn, checkOut, roomId, excludeBookingId, nowMs);
  const units = Math.max(1, room.units || 1);
  let peak = 0;
  for (let d = checkIn; d < checkOut; d = addDaysIso(d, 1)) {
    let used = 0;
    for (const b of overlapping) {
      if (b.checkIn <= d && b.checkOut > d) used += 1;
    }
    if (used > peak) peak = used;
  }
  return Math.max(0, units - peak);
}

/** Scans forward up to 90 days for the next open date range meeting minStay & noticeDays. */
export function findNextAvailableRange(
  room: PmsRoom,
  nights: number,
  rooms: PmsRoom[],
  bookings: PmsBooking[],
  startFrom?: string,
  maxScanDays = 90
): { checkIn: string; checkOut: string } | null {
  const minStart = todayDateStr(Math.max(0, room.noticeDays || 0));
  const baseStart = startFrom && startFrom > minStart ? startFrom : minStart;
  const stayNights = Math.max(room.minStay || 1, nights || 1);
  for (let offset = 0; offset <= maxScanDays; offset += 1) {
    const checkIn = addDaysIso(baseStart, offset);
    const checkOut = addDaysIso(checkIn, stayNights);
    if (getFreeUnits(room.id, checkIn, checkOut, rooms, bookings) > 0) {
      return { checkIn, checkOut };
    }
  }
  return null;
}

/** Checks scheduled hourly extra capacity across active bookings. */
export function getScheduledExtraRemaining(
  extra: PmsExtra,
  date: string,
  hour: string,
  bookings: PmsBooking[],
  excludeBookingId?: string
): number {
  const cap = Math.max(1, extra.slotCapacity || 1);
  const nowMs = Date.now();
  let used = 0;
  for (const b of bookings) {
    if (excludeBookingId && b.id === excludeBookingId) continue;
    if (!isOccupyingBooking(b, nowMs)) continue;
    for (const line of b.extras || []) {
      if (line.extraId === extra.id && line.scheduledDate === date && line.scheduledHour === hour) {
        used += Math.max(1, line.qty || 1);
      }
    }
  }
  return Math.max(0, cap - used);
}

export function getNightlyRate(room: PmsRoom, isoDate: string): { rateCents: number; kind: 'seasonal' | 'weekend' | 'weeknight' } {
  for (const season of room.seasonalRates || []) {
    if (season.startDate && season.endDate && isoDate >= season.startDate && isoDate <= season.endDate && season.nightlyRateCents > 0) {
      return { rateCents: season.nightlyRateCents, kind: 'seasonal' };
    }
  }
  if (isWeekendNight(isoDate) && room.weekendRateCents > 0) {
    return { rateCents: room.weekendRateCents, kind: 'weekend' };
  }
  return { rateCents: room.weeknightRateCents, kind: 'weeknight' };
}

export function computeExtraLine(
  extra: PmsExtra,
  nightsCount: number,
  guests: number,
  qty: number,
  scheduledDate?: string,
  scheduledHour?: string
): PmsBookingExtraLine {
  const safeQty = Math.max(1, Math.floor(qty || 1));
  let multiplier = safeQty;
  switch (extra.pricingBasis) {
    case 'night':
      multiplier = Math.max(1, nightsCount) * safeQty;
      break;
    case 'guest_night':
      multiplier = Math.max(1, nightsCount) * Math.max(1, guests) * safeQty;
      break;
    case 'unit':
    case 'stay':
    case 'scheduled':
    default:
      multiplier = safeQty;
      break;
  }
  return {
    extraId: extra.id,
    name: extra.name,
    pricingBasis: extra.pricingBasis,
    qty: safeQty,
    unitPriceCents: extra.priceCents,
    totalCents: extra.priceCents * multiplier,
    scheduledDate: extra.pricingBasis === 'scheduled' ? scheduledDate : undefined,
    scheduledHour: extra.pricingBasis === 'scheduled' ? scheduledHour : undefined,
  };
}

export function quotePmsStay(params: {
  room: PmsRoom;
  checkIn: string;
  checkOut: string;
  guests: number;
  ratePlan?: PmsRatePlan;
  extras: PmsBookingExtraLine[];
  settings: PmsSettings;
}): PmsQuoteResult {
  const { room, checkIn, checkOut, guests, ratePlan, extras, settings } = params;
  const nightsCount = diffNights(checkIn, checkOut);
  if (nightsCount <= 0) {
    return emptyQuoteError('Check-out must be after check-in.');
  }
  if (nightsCount < (room.minStay || 1)) {
    return emptyQuoteError(`Minimum stay for ${room.name} is ${room.minStay} night(s).`);
  }
  if (room.maxStay > 0 && nightsCount > room.maxStay) {
    return emptyQuoteError(`Maximum stay for ${room.name} is ${room.maxStay} night(s).`);
  }
  if (guests > room.maxGuests) {
    return emptyQuoteError(`Maximum occupancy for ${room.name} is ${room.maxGuests} guest(s).`);
  }
  if (ratePlan && nightsCount < ratePlan.minNights) {
    return emptyQuoteError(`${ratePlan.name} requires at least ${ratePlan.minNights} night(s).`);
  }

  const nightlyBreakdown: PmsQuoteResult['nightlyBreakdown'] = [];
  let roomSubtotalCents = 0;
  for (let d = checkIn; d < checkOut; d = addDaysIso(d, 1)) {
    const info = getNightlyRate(room, d);
    nightlyBreakdown.push({ date: d, ...info });
    roomSubtotalCents += info.rateCents;
  }

  const discountPct = ratePlan ? Math.max(0, Math.min(90, ratePlan.discountPercent)) : 0;
  const discountCents = Math.round((roomSubtotalCents * discountPct) / 100);
  const cleaningFeeCents = Math.max(0, room.cleaningFeeCents || 0);
  const extrasTotalCents = extras.reduce((sum, e) => sum + e.totalCents, 0);
  const netBeforeTax = Math.max(0, roomSubtotalCents - discountCents + cleaningFeeCents + extrasTotalCents);

  const taxRate = Math.max(0, settings.taxRatePercent || 0);
  let taxCents = 0;
  let totalCents = netBeforeTax;
  if (taxRate > 0) {
    if (settings.taxInclusive) {
      taxCents = Math.round((netBeforeTax * taxRate) / (100 + taxRate));
      totalCents = netBeforeTax;
    } else {
      taxCents = Math.round((netBeforeTax * taxRate) / 100);
      totalCents = netBeforeTax + taxCents;
    }
  }

  const depPct = Math.max(0, Math.min(100, settings.depositPercent));
  const depositDueCents = depPct > 0 && depPct < 100 ? Math.round((totalCents * depPct) / 100) : totalCents;
  const balanceDueCents = Math.max(0, totalCents - depositDueCents);

  let cancellationDeadline: string | 'none' | '' = '';
  if (ratePlan) {
    if (ratePlan.freeCancelDays === null) {
      cancellationDeadline = 'none';
    } else {
      cancellationDeadline = addDaysIso(checkIn, -Math.max(0, ratePlan.freeCancelDays));
    }
  }

  return {
    valid: true,
    nightsCount,
    nightlyBreakdown,
    roomSubtotalCents,
    discountCents,
    cleaningFeeCents,
    extrasTotalCents,
    taxCents,
    totalCents,
    depositDueCents,
    balanceDueCents,
    cancellationDeadline,
  };
}

function emptyQuoteError(error: string): PmsQuoteResult {
  return {
    valid: false,
    error,
    nightsCount: 0,
    nightlyBreakdown: [],
    roomSubtotalCents: 0,
    discountCents: 0,
    cleaningFeeCents: 0,
    extrasTotalCents: 0,
    taxCents: 0,
    totalCents: 0,
    depositDueCents: 0,
    balanceDueCents: 0,
    cancellationDeadline: '',
  };
}

export function buildOccupancyGrid(
  rooms: PmsRoom[],
  bookings: PmsBooking[],
  startDate: string,
  days = 14
): Record<string, PmsOccupancyCell[]> {
  const nowMs = Date.now();
  const out: Record<string, PmsOccupancyCell[]> = {};
  for (const room of rooms) {
    const row: PmsOccupancyCell[] = [];
    const units = Math.max(1, room.units || 1);
    for (let i = 0; i < days; i += 1) {
      const d = addDaysIso(startDate, i);
      const next = addDaysIso(d, 1);
      const relatedBlocked = isRelatedRoomBusy(room.id, d, next, rooms, bookings, undefined, nowMs);
      const used = getOverlappingBookings(bookings, d, next, room.id, undefined, nowMs).length;
      let status: PmsOccupancyCell['status'] = 'free';
      if (relatedBlocked) status = 'buyout_blocked';
      else if (used >= units) status = 'full';
      else if (used > 0) status = 'partial';
      row.push({ date: d, used, units, blockedByRelated: relatedBlocked, status });
    }
    out[room.id] = row;
  }
  return out;
}

/** Assigns sequential INV-YYYY-0001 number on demand. */
export function assignSequentialInvoiceNumber(
  settings: PmsSettings,
  existing?: string
): { invoiceNumber: string; nextSettings: PmsSettings } {
  if (existing) return { invoiceNumber: existing, nextSettings: settings };
  const year = new Date().getFullYear();
  const seq = settings.invoiceYear === year ? (settings.invoiceSeq || 0) + 1 : 1;
  const invoiceNumber = `INV-${year}-${String(seq).padStart(4, '0')}`;
  return {
    invoiceNumber,
    nextSettings: {
      ...settings,
      invoiceYear: year,
      invoiceSeq: seq,
    },
  };
}

/** Neutralizes spreadsheet formula injection (= + - @ \t \r). */
export function csvSafeCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildLedgerCsv(bookings: PmsBooking[], fromDate: string, toDate: string): string {
  const header = ['Date', 'Order #', 'Invoice', 'Guest', 'Source', 'Status', 'Currency', 'Total', 'Paid', 'Balance due', 'Refunded', 'Net received'];
  const rows: string[] = [header.map(csvSafeCell).join(',')];
  for (const b of bookings) {
    const refDate = (b.paidAt || b.createdAt || '').slice(0, 10);
    if (fromDate && refDate < fromDate) continue;
    if (toDate && refDate > toDate) continue;
    const net = (b.paidCents - b.refundedCents) / 100;
    const balance = Math.max(0, b.totalCents - b.paidCents) / 100;
    rows.push(
      [
        refDate,
        b.orderNumber,
        b.invoiceNumber || '',
        b.guestName,
        b.source,
        b.status,
        b.currency,
        (b.totalCents / 100).toFixed(2),
        (b.paidCents / 100).toFixed(2),
        balance.toFixed(2),
        (b.refundedCents / 100).toFixed(2),
        net.toFixed(2),
      ]
        .map(csvSafeCell)
        .join(',')
    );
  }
  return rows.join('\r\n');
}

/** Early check-out trims checkOut to today to free all remaining nights immediately. */
export function applyEarlyCheckout(booking: PmsBooking, today = todayDateStr(0)): PmsBooking {
  const trimmedOut = booking.checkOut > today && today >= booking.checkIn ? today : booking.checkOut;
  const newNights = Math.max(0, diffNights(booking.checkIn, trimmedOut));
  return {
    ...booking,
    checkOut: trimmedOut,
    nightsCount: newNights,
    status: 'checked_out',
    updatedAt: new Date().toISOString(),
  };
}

/** Simple deterministic hash (client-safe) for Zodomus diff previews. */
export function simpleDiffHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function collapseDayRanges<T>(
  days: number,
  startDay: string,
  valueFn: (isoDate: string) => T
): Array<{ dateFrom: string; dateTo: string; value: T }> {
  const out: Array<{ dateFrom: string; dateTo: string; value: T }> = [];
  let from = startDay;
  let lastVal = valueFn(from);
  for (let i = 1; i <= days; i += 1) {
    const nextDay = addDaysIso(startDay, i);
    const nextVal = i < days ? valueFn(nextDay) : (undefined as unknown as T);
    if (i === days || nextVal !== lastVal) {
      out.push({ dateFrom: from, dateTo: nextDay, value: lastVal });
      from = nextDay;
      lastVal = nextVal;
    }
  }
  return out;
}

export function buildZodomusPushPayloadForRoom(
  room: PmsRoom,
  rooms: PmsRoom[],
  bookings: PmsBooking[],
  markupPercent: number,
  currency: string,
  startDay = todayDateStr(0)
) {
  const units = Math.max(1, room.units || 1);
  const availRanges = collapseDayRanges(365, startDay, (d) => {
    const next = addDaysIso(d, 1);
    if (isRelatedRoomBusy(room.id, d, next, rooms, bookings)) return 0;
    const used = getOverlappingBookings(bookings, d, next, room.id).length;
    return Math.max(0, units - used);
  });
  const markupFactor = 1 + Math.max(0, markupPercent) / 100;
  const rateRanges = collapseDayRanges(180, startDay, (d) => {
    const base = getNightlyRate(room, d).rateCents / 100;
    return Number((base * markupFactor).toFixed(2));
  });
  return {
    roomId: room.id,
    roomName: room.name,
    currency,
    availabilityRanges: availRanges,
    availabilityHash: simpleDiffHash(JSON.stringify(availRanges)),
    rateRanges,
    rateHash: simpleDiffHash(JSON.stringify(rateRanges)),
  };
}

/**
 * Mirrors OneGate/Callpay API v2 verification checks from class-bpms-gateway.php:
 * - payment_key mismatch
 * - amount mismatch
 * - currency mismatch
 * - demo transaction guard
 * - duplicate payment alert
 */
export function applyVerifiedOneGateTransaction(
  booking: PmsBooking,
  txn: {
    id: string;
    merchant_reference: string;
    payment_key?: string;
    amount: number; // major currency units
    currency?: string;
    successful?: boolean;
    refunded_amount?: number;
    is_demo_transaction?: boolean;
    method?: string;
  },
  allowDemo: boolean
): PmsBooking {
  const attempt = booking.paymentAttempts.find((a) => a.reference === txn.merchant_reference);
  if (!attempt) return booking;
  const nowIso = new Date().toISOString();
  const txnId = String(txn.id);
  const existingIdx = booking.verifiedTxns.findIndex((t) => t.id === txnId);
  const refundedCents = Math.round(Math.max(0, Number(txn.refunded_amount) || 0) * 100);

  if (existingIdx >= 0) {
    const current = booking.verifiedTxns[existingIdx];
    if (refundedCents > current.refundedCents) {
      const nextTxns = booking.verifiedTxns.map((t, i) =>
        i === existingIdx
          ? { ...t, refundedCents, unknownRefund: false, unknownReason: undefined }
          : t
      );
      const totalRefunded = nextTxns.reduce((s, t) => s + t.refundedCents, 0);
      return {
        ...booking,
        verifiedTxns: nextTxns,
        refundedCents: totalRefunded,
        paymentNotes: [
          {
            id: `pn_${Date.now()}`,
            at: nowIso,
            kind: 'refund',
            message: `OneGate confirmed refund totaling ${(refundedCents / 100).toFixed(2)} ${current.currency} on txn ${txnId}.`,
          },
          ...booking.paymentNotes,
        ],
        updatedAt: nowIso,
      };
    }
    return booking;
  }

  if (!txn.successful) return booking;

  const txnAmountCents = Math.round(Number(txn.amount) * 100);
  const txnCurrency = (txn.currency || booking.currency).toUpperCase();
  let problem = '';
  if (txn.payment_key && txn.payment_key !== attempt.paymentKey) {
    problem = 'payment key mismatch';
  } else if (Math.abs(txnAmountCents - attempt.amountCents) > 1) {
    problem = `amount mismatch (got ${(txnAmountCents / 100).toFixed(2)}, expected ${(attempt.amountCents / 100).toFixed(2)})`;
  } else if (txnCurrency !== booking.currency.toUpperCase()) {
    problem = `currency mismatch (got ${txnCurrency}, expected ${booking.currency})`;
  } else if (txn.is_demo_transaction && !allowDemo) {
    problem = 'demo transaction blocked on live workspace';
  }

  if (problem) {
    if (booking.problemTxnIds.includes(txnId)) return booking;
    return {
      ...booking,
      problemTxnIds: [...booking.problemTxnIds, txnId],
      paymentNotes: [
        {
          id: `pn_${Date.now()}`,
          at: nowIso,
          kind: 'mismatch',
          message: `OneGate txn ${txnId} needs review: ${problem}.`,
        },
        ...booking.paymentNotes,
      ],
      updatedAt: nowIso,
    };
  }

  const isDuplicate = attempt.isBalance
    ? booking.balanceDueCents <= 0
    : booking.verifiedTxns.some((t) => !t.isBalance);

  const newTxn: PmsVerifiedTxn = {
    id: txnId,
    reference: txn.merchant_reference,
    amountCents: txnAmountCents,
    refundedCents,
    currency: txnCurrency,
    isBalance: attempt.isBalance,
    isDemo: Boolean(txn.is_demo_transaction),
    method: txn.method || attempt.paymentType,
    verifiedAt: nowIso,
  };

  if (isDuplicate) {
    return {
      ...booking,
      verifiedTxns: [...booking.verifiedTxns, newTxn],
      paymentNotes: [
        {
          id: `pn_${Date.now()}`,
          at: nowIso,
          kind: 'duplicate',
          message: `DUPLICATE payment detected on txn ${txnId} (${(txnAmountCents / 100).toFixed(2)} ${txnCurrency}). Refund it from this order.`,
        },
        ...booking.paymentNotes,
      ],
      updatedAt: nowIso,
    };
  }

  const nextPaid = booking.paidCents + txnAmountCents;
  const nextBalance = Math.max(0, booking.totalCents - nextPaid);
  const nextStatus =
    booking.status === 'hold' || booking.status === 'cancelled'
      ? 'confirmed'
      : booking.status;

  return {
    ...booking,
    status: nextStatus,
    paidCents: nextPaid,
    balanceDueCents: nextBalance,
    paidAt: booking.paidAt || nowIso,
    verifiedTxns: [...booking.verifiedTxns, newTxn],
    paymentNotes: [
      {
        id: `pn_${Date.now()}`,
        at: nowIso,
        kind: 'info',
        message: `${attempt.isBalance ? 'Balance' : 'Deposit/Full'} payment verified with OneGate (txn ${txnId}).`,
      },
      ...booking.paymentNotes,
    ],
    updatedAt: nowIso,
  };
}

/** Parses basic RFC 5545 VEVENT date blocks (YYYYMMDD) safely. */
export function parseIcsDateBlocks(icsText: string): Array<{ checkIn: string; checkOut: string; summary: string }> {
  const blocks: Array<{ checkIn: string; checkOut: string; summary: string }> = [];
  const today = todayDateStr(0);
  const seen = new Set<string>();
  const matches = icsText.match(/BEGIN:VEVENT[\s\S]*?END:VEVENT/g) ?? [];
  for (const ev of matches) {
    const startMatch = ev.match(/DTSTART[^:\r\n]*:(\d{8})/);
    const endMatch = ev.match(/DTEND[^:\r\n]*:(\d{8})/);
    if (!startMatch || !endMatch) continue;
    const rawIn = startMatch[1];
    const rawOut = endMatch[1];
    const checkIn = `${rawIn.slice(0, 4)}-${rawIn.slice(4, 6)}-${rawIn.slice(6, 8)}`;
    const checkOut = `${rawOut.slice(0, 4)}-${rawOut.slice(4, 6)}-${rawOut.slice(6, 8)}`;
    if (checkOut <= today || checkOut <= checkIn) continue;
    const key = `${checkIn}|${checkOut}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const sumMatch = ev.match(/SUMMARY[^:\r\n]*:([^\r\n]+)/);
    blocks.push({
      checkIn,
      checkOut,
      summary: (sumMatch?.[1] || 'Blocked').trim().slice(0, 120),
    });
  }
  return blocks;
}

/** Builds an echo-loop-safe iCal feed excluding nights imported solely by `skipChannelTag`. */
export function buildIcalFeedText(params: {
  room: PmsRoom;
  rooms: PmsRoom[];
  bookings: PmsBooking[];
  skipChannelTag?: string;
  startDay?: string;
}): string {
  const { room, rooms, bookings, skipChannelTag, startDay = todayDateStr(0) } = params;
  const units = Math.max(1, room.units || 1);
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//OmniGrow Hospitality PMS//EN',
  ];
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  for (let i = 0; i < 365; i += 1) {
    const day = addDaysIso(startDay, i);
    const next = addDaysIso(day, 1);
    const overlapping = getOverlappingBookings(bookings, day, next, room.id);
    const used = overlapping.length;
    const otherCount = skipChannelTag
      ? overlapping.filter((b) => b.channelTag !== skipChannelTag).length
      : used;
    const relatedBusy = isRelatedRoomBusy(room.id, day, next, rooms, bookings);
    if ((used >= units && otherCount > 0) || relatedBusy) {
      lines.push(
        'BEGIN:VEVENT',
        `UID:${room.id}-${day}@omnigrow-pms`,
        `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${day.replace(/-/g, '')}`,
        `DTEND;VALUE=DATE:${next.replace(/-/g, '')}`,
        'SUMMARY:Not available',
        'END:VEVENT'
      );
    }
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

export function buildGuestMessagePreview(
  kind: 'balance' | 'arrival' | 'review',
  booking: PmsBooking,
  estate: PmsEstate | undefined,
  settings: PmsSettings,
  formatMoneyFn: (cents: number) => string
): { subject: string; body: string } {
  const propName = estate?.name || 'our property';
  if (kind === 'balance') {
    return {
      subject: `Balance reminder — Booking #${booking.orderNumber} (${propName})`,
      body: `Hi ${booking.guestName},\n\nYour stay at ${propName} starts on ${booking.checkIn}. Remaining balance due: ${formatMoneyFn(booking.balanceDueCents)}.\n\nPlease settle using your secure booking link or reply if you need assistance.`,
    };
  }
  if (kind === 'arrival') {
    return {
      subject: `Arrival & directions — ${propName} (${booking.checkIn})`,
      body: `Hi ${booking.guestName},\n\nWe look forward to welcoming you on ${booking.checkIn}.\nCheck-in: ${estate?.checkInTime || '14:00'} · Check-out: ${estate?.checkOutTime || '10:00'}\nAddress: ${estate?.address || 'On confirmation'}\n\n${estate?.directions || settings.arrivalDirectionsNote}\n\nContact: ${estate?.contactPhone || ''} ${estate?.contactEmail || ''}`,
    };
  }
  return {
    subject: `Thank you for staying at ${propName}`,
    body: `Hi ${booking.guestName},\n\nThank you for staying with us (${booking.checkIn} to ${booking.checkOut}). We'd love to hear how your stay was!${settings.reviewUrl ? `\nLeave a review: ${settings.reviewUrl}` : ''}`,
  };
}
