import type {
  CanonicalLifecycleStatus,
  LifecycleBackboneStepKey,
  SalonBooking,
  SalonStage,
} from '../types/omnigrow';

export type BackboneSectorKey =
  | 'bnb'
  | 'salon'
  | 'cleaning'
  | 'travel'
  | 'events'
  | 'property_rental';

export interface CanonicalStatusMeta {
  id: CanonicalLifecycleStatus;
  canonicalLabel: string;
  shortLabel: string;
  tone: 'slate' | 'amber' | 'teal' | 'blue' | 'emerald' | 'red';
  isTerminal?: boolean;
}

export const CANONICAL_LIFECYCLE_STATUSES: CanonicalStatusMeta[] = [
  { id: 'new', canonicalLabel: 'New', shortLabel: 'New', tone: 'slate' },
  {
    id: 'awaiting_payment',
    canonicalLabel: 'Awaiting payment',
    shortLabel: 'Awaiting pay',
    tone: 'amber',
  },
  { id: 'confirmed', canonicalLabel: 'Confirmed', shortLabel: 'Confirmed', tone: 'teal' },
  { id: 'in_progress', canonicalLabel: 'In progress', shortLabel: 'In progress', tone: 'blue' },
  {
    id: 'completed',
    canonicalLabel: 'Completed',
    shortLabel: 'Completed',
    tone: 'emerald',
    isTerminal: true,
  },
  {
    id: 'cancelled',
    canonicalLabel: 'Cancelled',
    shortLabel: 'Cancelled',
    tone: 'red',
    isTerminal: true,
  },
  {
    id: 'no_show',
    canonicalLabel: 'No-show',
    shortLabel: 'No-show',
    tone: 'red',
    isTerminal: true,
  },
];

export const LIFECYCLE_BACKBONE_ORDER: Array<{
  key: LifecycleBackboneStepKey;
  label: string;
}> = [
  { key: 'enquire', label: 'Enquire' },
  { key: 'book', label: 'Book' },
  { key: 'pay', label: 'Pay' },
  { key: 'prepare', label: 'Prepare' },
  { key: 'deliver', label: 'Deliver' },
  { key: 'close', label: 'Close' },
];

export interface SectorExceptionTemplate {
  code: string;
  label: string;
  severity: 'info' | 'warning' | 'critical';
  playbook: string;
  suggestedStatus?: CanonicalLifecycleStatus;
  supportsFee?: boolean;
}

export interface SectorLifecyclePlaybook {
  key: BackboneSectorKey;
  displayName: string;
  steps: Record<LifecycleBackboneStepKey, string>;
  statusLabels: Record<CanonicalLifecycleStatus, string>;
  exceptions: SectorExceptionTemplate[];
}

export const SECTOR_LIFECYCLE_PLAYBOOKS: Record<BackboneSectorKey, SectorLifecyclePlaybook> = {
  bnb: {
    key: 'bnb',
    displayName: 'Hotel & BnB',
    steps: {
      enquire: 'Check dates, guests & room availability',
      book: 'Dates and room',
      pay: 'Deposit, balance at check-in',
      prepare: 'Assign room, send arrival info',
      deliver: 'Check in, stay, extras',
      close: 'Check out, final invoice, housekeeping, review',
    },
    statusLabels: {
      new: 'Enquiry',
      awaiting_payment: 'Awaiting deposit',
      confirmed: 'Reserved',
      in_progress: 'Checked in',
      completed: 'Checked out',
      cancelled: 'Cancelled',
      no_show: 'No-show',
    },
    exceptions: [
      {
        code: 'overbooking',
        label: 'Overbooking',
        severity: 'critical',
        playbook: 'Upgrade to equivalent/higher room or relocate to partner property and record rate cover.',
      },
      {
        code: 'no_show',
        label: 'No-show',
        severity: 'warning',
        playbook: 'Hold room per policy cut-off, release inventory, and apply retained deposit/no-show fee.',
        suggestedStatus: 'no_show',
        supportsFee: true,
      },
      {
        code: 'early_departure',
        label: 'Early departure',
        severity: 'info',
        playbook: 'Update check-out date, settle nights stayed + applicable early-departure fee, trigger housekeeping.',
        suggestedStatus: 'completed',
        supportsFee: true,
      },
    ],
  },
  salon: {
    key: 'salon',
    displayName: 'Salon & spa',
    steps: {
      enquire: 'Style enquiry, duration & stylist availability',
      book: 'Service, stylist, time slot',
      pay: 'Deposit',
      prepare: 'Reminder, consultation or consent form',
      deliver: 'Mark arrived, treatment',
      close: 'Pay balance, offer rebooking',
    },
    statusLabels: {
      new: 'New request',
      awaiting_payment: 'Awaiting deposit',
      confirmed: 'Booked',
      in_progress: 'In chair',
      completed: 'Done & rebook',
      cancelled: 'Cancelled',
      no_show: 'No-show',
    },
    exceptions: [
      {
        code: 'late_arrival',
        label: 'Late arrival',
        severity: 'info',
        playbook: 'Adjust treatment scope or shift slot to avoid delaying the next client.',
      },
      {
        code: 'no_show_fee',
        label: 'No-show fee',
        severity: 'warning',
        playbook: 'Apply salon no-show fee or retain deposit per booking policy before rebooking.',
        suggestedStatus: 'no_show',
        supportsFee: true,
      },
      {
        code: 'stylist_sick',
        label: 'Stylist off sick',
        severity: 'critical',
        playbook: 'Reassign to available stylist or offer priority reschedule / deposit refund.',
      },
    ],
  },
  cleaning: {
    key: 'cleaning',
    displayName: 'Cleaning',
    steps: {
      enquire: 'Property size, rooms & cleaning frequency',
      book: 'Property details, package, date',
      pay: 'Quote if needed, then deposit',
      prepare: 'Assign crew, collect access notes',
      deliver: 'Arrive, checklist, before and after photos',
      close: 'Client sign-off, balance, repeat schedule',
    },
    statusLabels: {
      new: 'Quote requested',
      awaiting_payment: 'Awaiting deposit',
      confirmed: 'Scheduled',
      in_progress: 'Crew arrived',
      completed: 'Signed off',
      cancelled: 'Cancelled',
      no_show: 'No access',
    },
    exceptions: [
      {
        code: 'no_access',
        label: 'No access',
        severity: 'warning',
        playbook: 'Log gate/key attempt photo + timestamp, contact client, and apply call-out fee if rescheduling.',
        suggestedStatus: 'no_show',
        supportsFee: true,
      },
      {
        code: 'bigger_job',
        label: 'Bigger job than quoted',
        severity: 'info',
        playbook: 'Pause extra work, document photos, send revised quote for client approval before billing.',
        supportsFee: true,
      },
      {
        code: 'complaint_reclean',
        label: 'Complaint & re-clean',
        severity: 'critical',
        playbook: 'Log snag areas with photos, book priority re-clean slot, and record sign-off once resolved.',
      },
    ],
  },
  travel: {
    key: 'travel',
    displayName: 'Travel',
    steps: {
      enquire: 'Enquiry, destination, dates',
      book: 'Enquiry, destination, dates',
      pay: 'Quote accepted, then deposit',
      prepare: 'Passports, supplier bookings, itinerary',
      deliver: 'eSIM, vouchers, duty desk support',
      close: 'Final balance (usually before travel), feedback',
    },
    statusLabels: {
      new: 'Enquiry',
      awaiting_payment: 'Awaiting deposit',
      confirmed: 'Confirmed',
      in_progress: 'Travelling',
      completed: 'Returned',
      cancelled: 'Cancelled',
      no_show: 'No-show',
    },
    exceptions: [
      {
        code: 'supplier_cancels',
        label: 'Supplier cancels',
        severity: 'critical',
        playbook: 'Notify traveller immediately, rebook equivalent supplier or issue refund / travel credit.',
      },
      {
        code: 'visa_refused',
        label: 'Visa refused',
        severity: 'warning',
        playbook: 'Collect refusal letter, check supplier waiver terms, and process eligible refund or date shift.',
        suggestedStatus: 'cancelled',
      },
      {
        code: 'fx_change',
        label: 'Exchange rate changes',
        severity: 'info',
        playbook: 'Recalculate unpaid supplier balance at spot rate and send updated quote before final payment.',
        supportsFee: true,
      },
    ],
  },
  events: {
    key: 'events',
    displayName: 'Events',
    steps: {
      enquire: 'Event dates, ticket tiers & capacity check',
      book: 'Ticket type, attendee details',
      pay: 'Full payment',
      prepare: 'QR ticket, reminders',
      deliver: 'Scan at door, live voting',
      close: 'Survey, certificates, attendance report',
    },
    statusLabels: {
      new: 'Registered',
      awaiting_payment: 'Awaiting payment',
      confirmed: 'Ticket issued',
      in_progress: 'Checked in',
      completed: 'Attended',
      cancelled: 'Cancelled',
      no_show: 'No-show',
    },
    exceptions: [
      {
        code: 'sold_out_waitlist',
        label: 'Sold out & waitlist',
        severity: 'info',
        playbook: 'Hold attendee on waitlist; auto-offer next released ticket with a time-limited payment link.',
      },
      {
        code: 'ticket_transfer',
        label: 'Ticket transfer',
        severity: 'info',
        playbook: 'Void old QR code, issue new QR under replacement attendee name & email, keep audit trail.',
      },
      {
        code: 'duplicate_scan',
        label: 'Duplicate scan',
        severity: 'critical',
        playbook: 'Flag gate alert with first scan timestamp, verify attendee ID, and approve/deny entry manually.',
      },
    ],
  },
  property_rental: {
    key: 'property_rental',
    displayName: 'Property rental',
    steps: {
      enquire: 'Vacant unit enquiry, rent, deposit & criteria',
      book: 'Unit application, ID, payslips & consent',
      pay: 'Screening fee (once docs complete), then deposit',
      prepare: 'Credit report, affordability, reference & lease',
      deliver: 'Move-in inspection photos & monthly rent',
      close: 'Move-out inspection, trust deposit refund (7/14/21d)',
    },
    statusLabels: {
      new: 'Applied',
      awaiting_payment: 'Awaiting fee / deposit',
      confirmed: 'Approved',
      in_progress: 'Active lease',
      completed: 'Moved out',
      cancelled: 'Withdrawn / Declined',
      no_show: 'Missed viewing',
    },
    exceptions: [
      {
        code: 'missing_docs',
        label: 'Incomplete documents',
        severity: 'info',
        playbook: 'Pause screening fee charge until ID, payslip/bank statement, and consent are complete.',
      },
      {
        code: 'arrears_flag',
        label: 'Rent arrears',
        severity: 'warning',
        playbook: 'Send formal reminder, log payment arrangement or notice date per lease agreement.',
        supportsFee: true,
      },
      {
        code: 'deposit_dispute',
        label: 'Deposit dispute',
        severity: 'critical',
        playbook: 'Attach move-in vs move-out inspection photos and quotes before releasing remaining trust balance.',
      },
    ],
  },
};

export function resolveBackboneSectorKey(
  categoryKey?: string,
  templateName?: string
): BackboneSectorKey {
  const cat = (categoryKey || '').toLowerCase();
  const name = (templateName || '').toLowerCase();
  if (cat === 'cleaning' || /clean|maid|housekeep|janitor|laundry/.test(name)) return 'cleaning';
  if (cat === 'bnb' || cat === 'hospitality' || /hotel|lodge|villa|bnb|guest/.test(name)) return 'bnb';
  if (cat === 'travel' || /travel|tour|safari|agency/.test(name)) return 'travel';
  if (cat === 'events_ticketing' || cat === 'conventions' || /event|summit|conference|convention|ticket/.test(name)) {
    return 'events';
  }
  if (cat === 'property_rental' || /property|rental|lease|landlord|tenant/.test(name)) {
    return 'property_rental';
  }
  return 'salon';
}

export function getLifecyclePlaybook(
  categoryKey?: string,
  templateName?: string
): SectorLifecyclePlaybook {
  return SECTOR_LIFECYCLE_PLAYBOOKS[resolveBackboneSectorKey(categoryKey, templateName)];
}

export function getBookingCanonicalStatus(booking: SalonBooking): CanonicalLifecycleStatus {
  if (booking.lifecycleStatus) return booking.lifecycleStatus;
  if (booking.stage === 'rebook') return 'completed';
  if (booking.stage === 'visited') return 'in_progress';
  if (booking.stage === 'confirmed') return 'confirmed';
  if (booking.depositRequired > 0 && booking.depositStatus !== 'paid') {
    return 'awaiting_payment';
  }
  return 'new';
}

export function canonicalToLegacyStage(status: CanonicalLifecycleStatus): SalonStage {
  switch (status) {
    case 'confirmed':
      return 'confirmed';
    case 'in_progress':
      return 'visited';
    case 'completed':
      return 'rebook';
    default:
      return 'booked';
  }
}

export function getLifecycleToneClasses(tone: CanonicalStatusMeta['tone']): string {
  switch (tone) {
    case 'amber':
      return 'bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]';
    case 'teal':
      return 'bg-[#EAF3F1] text-[#0F5C4D] border-[#C6DDD7]';
    case 'blue':
      return 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]';
    case 'emerald':
      return 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]';
    case 'red':
      return 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]';
    default:
      return 'bg-[#F2F4F7] text-[#475569] border-[#E4E7EC]';
  }
}
