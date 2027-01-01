export type PmsCurrencyCode = string;

export type PmsExtraPricingBasis =
  | 'stay'
  | 'night'
  | 'guest_night'
  | 'unit'
  | 'scheduled';

export type PmsBookingStatus =
  | 'hold'
  | 'confirmed'
  | 'checked_in'
  | 'checked_out'
  | 'cancelled'
  | 'cancelled_desk'
  | 'refunded';

export type PmsBookingSource = 'direct' | 'walk_in' | 'ical' | 'zodomus';

export type PmsOneGatePaymentType = 'credit_card' | 'eft_v2' | 'all';

export type PmsIcalChannelPreset =
  | 'booking_com'
  | 'airbnb'
  | 'expedia'
  | 'agoda'
  | 'vrbo'
  | 'google_vr'
  | 'tripadvisor'
  | 'custom';

export interface PmsEstate {
  id: string;
  name: string;
  legalName: string;
  taxNumber: string; // VAT / TIN registration number
  address: string;
  checkInTime: string; // e.g. '14:00'
  checkOutTime: string; // e.g. '10:00'
  contactPhone: string;
  contactEmail: string;
  directions: string;
}

export interface PmsSeasonalRate {
  id: string;
  startDate: string; // YYYY-MM-DD inclusive
  endDate: string; // YYYY-MM-DD inclusive
  nightlyRateCents: number;
  label?: string;
}

export interface PmsRoom {
  id: string;
  estateId: string;
  name: string;
  isBuyout: boolean;
  units: number;
  maxGuests: number;
  bedrooms: number;
  bathrooms: number;
  beds: number;
  sizeSqm: number;
  amenities: string[];
  weeknightRateCents: number;
  weekendRateCents: number; // Fri & Sat nights
  cleaningFeeCents: number;
  minStay: number;
  maxStay: number;
  noticeDays: number;
  seasonalRates: PmsSeasonalRate[];
  /**
   * Bidirectional buyout conflict graph.
   * Linking a buyout villa to its individual rooms blocks both directions
   * when checking free units.
   */
  blocksRoomIds: string[];
  /** Zodomus mapping per connection key `${channelId}-${propertyId}` */
  zodomusMap?: Record<string, { roomId: string; rateIds: string[] }>;
}

export interface PmsRatePlan {
  id: string;
  name: string;
  discountPercent: number;
  minNights: number;
  terms: string;
  /** Days before check-in for free cancellation; null = non-refundable; undefined = manual */
  freeCancelDays: number | null;
}

export interface PmsExtra {
  id: string;
  /** Empty string applies to all estates */
  estateId: string;
  name: string;
  priceCents: number;
  pricingBasis: PmsExtraPricingBasis;
  /** Max concurrent bookings per hour for 'scheduled' services */
  slotCapacity: number;
  active: boolean;
}

export interface PmsBookingExtraLine {
  extraId: string;
  name: string;
  pricingBasis: PmsExtraPricingBasis;
  qty: number;
  unitPriceCents: number;
  totalCents: number;
  scheduledDate?: string; // YYYY-MM-DD
  scheduledHour?: string; // HH:00
}

export interface PmsPaymentAttempt {
  reference: string; // max 20 chars for Pay by Bank eft_v2
  paymentKey: string;
  amountCents: number;
  isBalance: boolean;
  paymentType: PmsOneGatePaymentType;
  checkoutUrl?: string;
  createdAt: string;
}

export interface PmsVerifiedTxn {
  id: string;
  reference: string;
  amountCents: number;
  refundedCents: number;
  currency: string;
  isBalance: boolean;
  isDemo: boolean;
  method: string;
  /** Locked when a refund hits 40002 or an uncertain 5xx error */
  unknownRefund?: boolean;
  unknownReason?: string;
  verifiedAt: string;
}

export interface PmsPaymentNote {
  id: string;
  at: string;
  kind: 'info' | 'alert' | 'duplicate' | 'mismatch' | 'refund';
  message: string;
}

export interface PmsBooking {
  id: string;
  orderNumber: number; // starts at 500000001
  orderKey: string;
  estateId: string;
  roomId: string;
  checkIn: string; // YYYY-MM-DD
  checkOut: string; // YYYY-MM-DD
  guests: number;
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  notes: string;
  ratePlanId: string;
  ratePlanName: string;
  /** Snapshotted at booking time so later plan edits never rewrite history */
  cancellationDeadline: string | 'none' | '';
  extras: PmsBookingExtraLine[];
  nightsCount: number;
  roomSubtotalCents: number;
  discountCents: number;
  cleaningFeeCents: number;
  extrasTotalCents: number;
  taxCents: number;
  totalCents: number;
  depositDueCents: number;
  balanceDueCents: number;
  paidCents: number;
  refundedCents: number;
  currency: string;
  taxRatePercent: number;
  taxInclusive: boolean;
  source: PmsBookingSource;
  channelTag?: string; // e.g. ical:<hash> or zod:<key>:<resId>
  status: PmsBookingStatus;
  holdExpiresAt?: string; // ISO timestamp (30 min hold for direct online)
  invoiceNumber?: string; // sequential INV-YYYY-0001
  paidAt?: string;
  paymentAttempts: PmsPaymentAttempt[];
  verifiedTxns: PmsVerifiedTxn[];
  problemTxnIds: string[];
  paymentNotes: PmsPaymentNote[];
  createdAt: string;
  updatedAt: string;
}

export interface PmsIcalChannel {
  id: string;
  preset: PmsIcalChannelPreset;
  name: string;
  /** External .ics feed URLs keyed by roomId */
  roomUrls: Record<string, string>;
  /** Last pull sync message keyed by roomId */
  syncStatus: Record<string, { ok: boolean; message: string; syncedAt: string }>;
}

export interface PmsZodomusConnection {
  key: string; // `${channelId}-${propertyId}`
  channelId: number;
  propertyId: string;
  priceModelId: number;
  estateId: string;
  markupPercent: number;
  pushEnabled: boolean;
  lastHashes: Record<string, { free?: string; price?: string }>;
  lastSyncMessage?: string;
  lastSyncAt?: string;
}

export interface PmsSettings {
  depositPercent: number; // 0..100 (e.g. 50)
  holdMinutes: number; // default 30
  oneGatePaymentType: PmsOneGatePaymentType;
  allowDemoTransactions: boolean;
  taxRatePercent: number; // default from workspace country
  taxInclusive: boolean;
  taxLabel: string; // VAT / GST / Tax
  invoiceSeq: number;
  invoiceYear: number;
  nextOrderNumber: number;
  balanceReminderDays: number;
  reviewUrl: string;
  arrivalDirectionsNote: string;
}

export interface PmsOpsState {
  settings: PmsSettings;
  estates: PmsEstate[];
  rooms: PmsRoom[];
  ratePlans: PmsRatePlan[];
  extras: PmsExtra[];
  bookings: PmsBooking[];
  icalChannels: PmsIcalChannel[];
  zodomusConnections: PmsZodomusConnection[];
}

export interface PmsQuoteResult {
  valid: boolean;
  error?: string;
  nightsCount: number;
  nightlyBreakdown: Array<{ date: string; rateCents: number; kind: 'seasonal' | 'weekend' | 'weeknight' }>;
  roomSubtotalCents: number;
  discountCents: number;
  cleaningFeeCents: number;
  extrasTotalCents: number;
  taxCents: number;
  totalCents: number;
  depositDueCents: number;
  balanceDueCents: number;
  cancellationDeadline: string | 'none' | '';
}

export interface PmsOccupancyCell {
  date: string;
  used: number;
  units: number;
  blockedByRelated: boolean;
  status: 'free' | 'partial' | 'full' | 'buyout_blocked';
}
