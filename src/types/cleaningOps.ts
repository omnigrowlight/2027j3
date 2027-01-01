export const CLEANING_HOME_SIZES = [
  'Bachelor',
  '1 bedroom',
  '2 bedrooms',
  '3 bedrooms',
  '4 bedrooms',
  '5+ bedrooms',
] as const;

export const CLEANING_WEEKDAYS = [
  { iso: 1, label: 'Monday', short: 'Mon' },
  { iso: 2, label: 'Tuesday', short: 'Tue' },
  { iso: 3, label: 'Wednesday', short: 'Wed' },
  { iso: 4, label: 'Thursday', short: 'Thu' },
  { iso: 5, label: 'Friday', short: 'Fri' },
  { iso: 6, label: 'Saturday', short: 'Sat' },
  { iso: 7, label: 'Sunday', short: 'Sun' },
] as const;

export const CLEANING_CRM_STAGES = [
  'New',
  'Contacted',
  'Confirmed',
  'Completed',
  'Regular',
  'Lost',
] as const;

export type CleaningCrmStage = (typeof CLEANING_CRM_STAGES)[number];

export const CLEANING_JOB_STATUSES = [
  'To assign',
  'Assigned',
  'On the way',
  'In progress',
  'Quality check',
  'Done',
] as const;

export type CleaningJobStatus = (typeof CLEANING_JOB_STATUSES)[number];

export type CleaningPaymentStatus =
  | 'pending_deposit'
  | 'deposit_paid'
  | 'check_payment'
  | 'cancelled'
  | 'refunded';

export type CleaningDepositMethod = 'link' | 'cash' | 'eft';

export interface CleaningProductItem {
  id: string;
  name: string;
  priceCents: number;
  stock: number;
  sku?: string;
}

export interface CleaningSettings {
  /** Pipe-delimited rows: Service|Bachelor|1 bed|2 bed|3 bed|4 bed|5+ bed (use - if unavailable). */
  services: string;
  /** Pipe-delimited rows: Name|Price. */
  extras: string;
  /** Pipe-delimited rows: Name|Bachelor|1 bed|2 bed|3 bed|4 bed|5+ bed. */
  windows: string;
  policy: string;
  paymentInstructions: string;
  checklist: string;
  notificationEmail: string;
  /** Number of teams / bookings allowed per time slot. */
  perSlot: number;
  /** ISO weekdays: 1 = Monday .. 7 = Sunday. */
  workDays: number[];
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  gapMinutes: number;
  /** YYYY-MM-DD dates, one per line. */
  closedDates: string;
  categorySlug: string;
  products: CleaningProductItem[];
}

export interface CleaningBookingProductLine {
  productId: string;
  name: string;
  qty: number;
  unitPriceCents: number;
  totalCents: number;
}

export interface CleaningJobRecord {
  slot: string; // "YYYY-MM-DD HH:MM"
  date: string; // "YYYY-MM-DD"
  time: string; // "HH:MM"
  staffId: string;
  status: CleaningJobStatus;
  completedStepIndexes: number[];
  note: string;
  balanceReceived: boolean;
  updatedAt: string;
}

export interface CleaningBooking {
  id: string;
  reference: string;
  serviceName: string;
  sizeIndex: number;
  sizeLabel: string;
  visitsPerWeek: number;
  weeklyDays: number[]; // ISO weekdays 1..7
  visitDates: string[]; // YYYY-MM-DD
  time: string; // HH:MM
  selectedExtras: string[];
  includeWindows: boolean;
  ownSuppliesDiscount: boolean;
  products: CleaningBookingProductLine[];
  estimateCents: number;
  depositCents: number;
  balanceCents: number;
  productsCents: number;
  payTodayCents: number;
  clientName: string;
  clientPhone: string;
  clientEmail: string;
  clientAddress: string;
  consentGiven: boolean;
  marketingOptIn: boolean;
  bookedByStaff: boolean;
  bookedByName?: string;
  depositMethod: CleaningDepositMethod;
  holdHours: number;
  paymentStatus: CleaningPaymentStatus;
  createdAt: string;
  jobs: Record<string, CleaningJobRecord>; // keyed by slot "YYYY-MM-DD HH:MM"
}

export interface CleaningClientCrmMeta {
  stage: CleaningCrmStage;
  followUpDate: string;
  notes: string;
  updatedAt: string;
}

export interface CleaningOpsState {
  settings: CleaningSettings;
  bookings: CleaningBooking[];
  crmMeta: Record<string, CleaningClientCrmMeta>; // keyed by normalized lower-case email
}

export interface CleaningClientRollup {
  key: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  marketingOptIn: boolean;
  confirmedBookings: number;
  totalValueCents: number;
  latestRef: string;
  latestSlot: string;
  crm: CleaningClientCrmMeta;
}

export interface ParsedServiceRow {
  name: string;
  /** Null when marked "-" or non-numeric for that home size. */
  pricesCents: Array<number | null>;
}

export interface ParsedExtraRow {
  name: string;
  priceCents: number;
}
