import type {
  CleaningBooking,
  CleaningClientRollup,
  CleaningJobStatus,
  CleaningOpsState,
  CleaningSettings,
  ParsedExtraRow,
  ParsedServiceRow,
} from '../types/cleaningOps';
import { CLEANING_HOME_SIZES } from '../types/cleaningOps';
import type { OmniGrowData } from '../types/omnigrow';

export const DEFAULT_CLEANING_SERVICES = [
  'Spring cleaning|500|650|850|1050|1300|-',
  'Deep cleaning|1200|1500|2000|2500|3000|-',
  'Move in|1200|1500|2000|2500|3000|-',
  'Move out|1200|1500|2000|2500|3000|-',
  'Monthly plan, 1 visit a week|-|1000|1200|1600|2000|2500',
  'Monthly plan, 2 visits a week|-|1800|2200|2800|3600|4500',
  'Monthly plan, 3 visits a week|-|2500|3000|3500|4500|5500',
].join('\n');

export const DEFAULT_CLEANING_EXTRAS = [
  'Fridge cleaning|100',
  'Oven cleaning|150',
  'Inside cabinets|100',
  'Wardrobes|100',
  'Wall washing|200',
  'Bed linen change|50',
].join('\n');

export const DEFAULT_CLEANING_WINDOWS = 'External windows|120|220|320|420|520|-';

export const DEFAULT_CLEANING_POLICY = [
  'A 50% deposit secures your booking.',
  'Cancel 48 hours ahead: full refund. 24 hours ahead: 30% deducted. Same day: deposit not refunded.',
  'Prices may change with the condition of the property. Heavily soiled homes may cost extra.',
].join('\n');

export const DEFAULT_CLEANING_CHECKLIST = [
  'Whole house: skirtings, ceilings, vents and fans, mirrors and lights, floors, walls, window coverings',
  'Kitchen: cupboard fronts, bins, extractor hood, appliance surfaces',
  'Bathrooms: shower and bath, toilet, basin, counters',
  'Bedrooms: dust furniture, tidy cupboards and drawers',
  'Living room: dust furniture, TV screen, couch surfaces',
].join('\n');

export function createDefaultCleaningSettings(notificationEmail = ''): CleaningSettings {
  return {
    services: DEFAULT_CLEANING_SERVICES,
    extras: DEFAULT_CLEANING_EXTRAS,
    windows: DEFAULT_CLEANING_WINDOWS,
    policy: DEFAULT_CLEANING_POLICY,
    paymentInstructions: '',
    checklist: DEFAULT_CLEANING_CHECKLIST,
    notificationEmail,
    perSlot: 2,
    workDays: [1, 2, 3, 4, 5],
    startTime: '09:00',
    endTime: '17:00',
    gapMinutes: 120,
    closedDates: '',
    categorySlug: '',
    products: [
      { id: 'cln_prod_degreaser', name: 'Heavy-Duty Kitchen Degreaser (1L)', priceCents: 12500, stock: 25, sku: 'CLN-DG1' },
      { id: 'cln_prod_microfiber', name: 'Colour-Coded Microfibre Cloth Pack (5x)', priceCents: 9500, stock: 40, sku: 'CLN-MF5' },
      { id: 'cln_prod_multi', name: 'Citrus Multi-Surface Spray (750ml)', priceCents: 6500, stock: 50, sku: 'CLN-MS7' },
    ],
  };
}

export function createDefaultCleaningOps(data?: Pick<OmniGrowData, 'settings'>): CleaningOpsState {
  return {
    settings: createDefaultCleaningSettings(data?.settings.businessEmail ?? ''),
    bookings: [],
    crmMeta: {},
  };
}

export function getCleaningOps(data: OmniGrowData): CleaningOpsState {
  if (data.cleaningOps) {
    return {
      settings: {
        ...createDefaultCleaningSettings(data.settings.businessEmail ?? ''),
        ...data.cleaningOps.settings,
        workDays:
          Array.isArray(data.cleaningOps.settings?.workDays) && data.cleaningOps.settings.workDays.length > 0
            ? data.cleaningOps.settings.workDays
            : [1, 2, 3, 4, 5],
        products: Array.isArray(data.cleaningOps.settings?.products)
          ? data.cleaningOps.settings.products
          : [],
      },
      bookings: Array.isArray(data.cleaningOps.bookings) ? data.cleaningOps.bookings : [],
      crmMeta: data.cleaningOps.crmMeta ?? {},
    };
  }
  return createDefaultCleaningOps(data);
}

export function toCents(amount: number): number {
  return Math.round((Number.isFinite(amount) ? amount : 0) * 100);
}

function parseAmountToCents(raw: string | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '-') return null;
  const parsed = Number(trimmed.replace(/,/g, ''));
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return Math.round(parsed * 100);
}

export function parsePipeRows(raw: string): string[][] {
  return raw
    .split(/\r?\n/)
    .map((line) => line.split('|').map((cell) => cell.trim()))
    .filter((parts) => parts[0] !== '' && parts.length > 1);
}

export function parseCleaningServices(raw: string): ParsedServiceRow[] {
  return parsePipeRows(raw).map((parts) => ({
    name: parts[0],
    pricesCents: CLEANING_HOME_SIZES.map((_, idx) => parseAmountToCents(parts[idx + 1])),
  }));
}

export function parseCleaningExtras(raw: string): ParsedExtraRow[] {
  return parsePipeRows(raw)
    .map((parts) => {
      const priceCents = parseAmountToCents(parts[1]);
      return priceCents === null ? null : { name: parts[0], priceCents };
    })
    .filter((item): item is ParsedExtraRow => item !== null);
}

export function parseCleaningWindows(raw: string): ParsedServiceRow | null {
  const row = parseCleaningServices(raw)[0];
  return row ?? null;
}

export function parseVisitsPerWeek(serviceName: string): number {
  const match = serviceName.match(/(\d+)\s+visits?\s+a\s+week/i);
  if (!match) return 0;
  return Math.min(5, Math.max(0, Number(match[1]) || 0));
}

function hhmmToMinutes(hhmm: string): number {
  const m = hhmm.match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  if (!m) return 0;
  return Number(m[1]) * 60 + Number(m[2]);
}

function minutesToHhmm(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function getStartTimesForSettings(settings: CleaningSettings): string[] {
  const start = hhmmToMinutes(settings.startTime || '09:00');
  const end = hhmmToMinutes(settings.endTime || '17:00');
  const gap = Math.max(30, Math.min(720, Math.round(settings.gapMinutes || 120)));
  const out: string[] = [];
  for (let t = start; t + gap <= end; t += gap) {
    out.push(minutesToHhmm(t));
  }
  return out;
}

export function getClosedDatesSet(settings: CleaningSettings): Set<string> {
  return new Set(
    (settings.closedDates || '')
      .split(/\s+/)
      .map((s) => s.trim())
      .filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s))
  );
}

export function isoWeekdayFromYmd(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return 1;
  const jsDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return jsDay === 0 ? 7 : jsDay;
}

export function addDaysYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

/** Matches ogc_visit_dates(): 4 visits per chosen weekday, shifting closed dates forward. */
export function buildVisitDates(
  startDate: string,
  weeklyDays: number[],
  settings: CleaningSettings
): string[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return [];
  const validDays = weeklyDays.filter((d) => settings.workDays.includes(d));
  if (validDays.length === 0) return [];
  const closed = getClosedDatesSet(settings);
  const targetCount = 4 * validDays.length;
  const out: string[] = [];
  let cursor = startDate;
  for (let i = 0; i < 120 && out.length < targetCount; i++) {
    if (validDays.includes(isoWeekdayFromYmd(cursor)) && !closed.has(cursor)) {
      out.push(cursor);
    }
    cursor = addDaysYmd(cursor, 1);
  }
  return out;
}

export function isBookingHoldingSlot(booking: CleaningBooking, nowMs = Date.now()): boolean {
  if (booking.paymentStatus === 'cancelled' || booking.paymentStatus === 'refunded') {
    return false;
  }
  if (booking.paymentStatus === 'deposit_paid' || booking.paymentStatus === 'check_payment') {
    return true;
  }
  const createdMs = Date.parse(booking.createdAt);
  if (!Number.isFinite(createdMs)) return true;
  const holdHours = booking.holdHours || (booking.bookedByStaff ? 24 : 2);
  return nowMs - createdMs <= holdHours * 60 * 60 * 1000;
}

export function isBookingConfirmed(booking: CleaningBooking): boolean {
  return booking.paymentStatus === 'deposit_paid';
}

export function countSlotUsage(bookings: CleaningBooking[], slot: string, nowMs = Date.now()): number {
  let count = 0;
  for (const b of bookings) {
    if (!isBookingHoldingSlot(b, nowMs)) continue;
    if (b.visitDates.some((d) => `${d} ${b.time}` === slot)) {
      count++;
    }
  }
  return count;
}

export function getOpenTimesForDates(
  dates: string[],
  settings: CleaningSettings,
  bookings: CleaningBooking[],
  options?: { allowTodayPastFilter?: boolean }
): string[] {
  if (dates.length === 0) return [];
  const closed = getClosedDatesSet(settings);
  const allTimes = getStartTimesForSettings(settings);
  const now = new Date();
  const nowYmd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const nowHm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const nowStamp = `${nowYmd} ${nowHm}`;
  const cap = Math.max(1, settings.perSlot || 1);

  let common: string[] | null = null;
  for (const date of dates) {
    const weekday = isoWeekdayFromYmd(date);
    if (closed.has(date) || !settings.workDays.includes(weekday)) {
      return [];
    }
    const free = allTimes.filter((t) => {
      if (options?.allowTodayPastFilter !== false && `${date} ${t}` <= nowStamp) return false;
      return countSlotUsage(bookings, `${date} ${t}`) < cap;
    });
    common = common === null ? free : common.filter((t) => free.includes(t));
    if (common.length === 0) return [];
  }
  return common ?? [];
}

export function buildCleaningChecklistSteps(settings: CleaningSettings): string[] {
  const roomLines = (settings.checklist || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  return [
    'Arrived and confirmed the scope with the client',
    ...roomLines,
    'Extras completed',
    'Walk-through done with the client',
  ];
}

export function calculateCleaningQuote(params: {
  service: ParsedServiceRow | undefined;
  sizeIndex: number;
  selectedExtraIndexes: number[];
  extras: ParsedExtraRow[];
  windowsRow: ParsedServiceRow | null;
  includeWindows: boolean;
  ownSupplies: boolean;
  productLines: Array<{ priceCents: number; qty: number }>;
}): {
  available: boolean;
  estimateCents: number;
  depositCents: number;
  balanceCents: number;
  productsCents: number;
  payTodayCents: number;
} {
  const base = params.service?.pricesCents[params.sizeIndex] ?? null;
  if (base === null) {
    return {
      available: false,
      estimateCents: 0,
      depositCents: 0,
      balanceCents: 0,
      productsCents: 0,
      payTodayCents: 0,
    };
  }
  let subtotal = base;
  for (const idx of new Set(params.selectedExtraIndexes)) {
    const extra = params.extras[idx];
    if (extra) subtotal += extra.priceCents;
  }
  if (params.includeWindows && params.windowsRow) {
    const winPrice = params.windowsRow.pricesCents[params.sizeIndex] ?? null;
    if (winPrice !== null) subtotal += winPrice;
  }
  const estimateCents = params.ownSupplies ? Math.round(subtotal * 0.9) : subtotal;
  const depositCents = Math.round(estimateCents / 2);
  const balanceCents = estimateCents - depositCents;
  const productsCents = params.productLines.reduce(
    (sum, line) => sum + line.priceCents * Math.max(0, Math.floor(line.qty || 0)),
    0
  );
  return {
    available: true,
    estimateCents,
    depositCents,
    balanceCents,
    productsCents,
    payTodayCents: depositCents + productsCents,
  };
}

export function enforceChecklistOnJobStatus(
  requestedStatus: CleaningJobStatus,
  completedStepIndexes: number[],
  totalSteps: number
): { status: CleaningJobStatus; downgraded: boolean } {
  const uniqueDone = new Set(completedStepIndexes.filter((idx) => idx >= 0 && idx < totalSteps));
  if (requestedStatus === 'Done' && uniqueDone.size < totalSteps) {
    return { status: 'Quality check', downgraded: true };
  }
  return { status: requestedStatus, downgraded: false };
}

export function buildCleaningClientRollups(state: CleaningOpsState): CleaningClientRollup[] {
  const map = new Map<string, CleaningClientRollup>();
  const sorted = [...state.bookings].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  for (const b of sorted) {
    const key = b.clientEmail.trim().toLowerCase() || b.clientPhone.trim();
    if (!key) continue;
    const latestSlot = b.visitDates[0] ? `${b.visitDates[0]} ${b.time}` : b.createdAt.slice(0, 10);
    let row = map.get(key);
    if (!row) {
      row = {
        key,
        name: b.clientName,
        phone: b.clientPhone,
        email: b.clientEmail,
        address: b.clientAddress,
        marketingOptIn: b.marketingOptIn,
        confirmedBookings: 0,
        totalValueCents: 0,
        latestRef: b.reference,
        latestSlot,
        crm: state.crmMeta[key] ?? {
          stage: 'New',
          followUpDate: '',
          notes: '',
          updatedAt: b.createdAt,
        },
      };
      map.set(key, row);
    }
    if (b.marketingOptIn) row.marketingOptIn = true;
    if (isBookingConfirmed(b)) {
      row.confirmedBookings += 1;
      row.totalValueCents += b.estimateCents + b.productsCents;
    }
  }
  return Array.from(map.values());
}

export function toWhatsAppDigits(phone: string, country: 'ZA' | 'UG'): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) {
    return `${country === 'UG' ? '256' : '27'}${digits.slice(1)}`;
  }
  return digits;
}
