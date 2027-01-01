export type CommissionRuleType = 'percent' | 'fixed';

export interface SalonCommissionRule {
  id: string;
  staffId: string;
  /** Empty / undefined means "All services" (default rule for the stylist). */
  serviceId?: string;
  type: CommissionRuleType;
  /**
   * Stored strictly as whole integers:
   * - percent: basis points x100 (e.g., 40% => 4000, 37.5% => 3750)
   * - fixed: integer cents per booking/unit (e.g., R150 => 15000)
   */
  value: number;
  startDate: string; // YYYY-MM-DD
  createdAt: string;
}

export type CommissionEntryType = 'percent' | 'fixed' | 'manual';

export interface SalonCommissionEntry {
  id: string;
  staffId: string;
  bookingId?: string;
  serviceName?: string;
  type: CommissionEntryType;
  /** Original rule value (percent x100 or fixed cents) so later rate changes never rewrite history. */
  ruleValue: number;
  /** Positive = owed to stylist, Negative = reversal or deduction (integer cents). */
  amountCents: number;
  note: string;
  /** Empty / undefined means not yet assigned to a pay run. */
  runId?: string;
  /** Set once paid (bank EFT ref or OneGate reference). Blocks double-payment. */
  paidRef?: string;
  paidAt?: string;
  createdBy: string;
  createdAt: string;
}

export type SalonPayRunStatus = 'draft' | 'approved';

export interface SalonPayRun {
  id: string;
  runNumber: number;
  status: SalonPayRunStatus;
  createdBy: string;
  approvedBy?: string;
  approvedAt?: string;
  createdAt: string;
}

export interface SalonCommissionsState {
  rules: SalonCommissionRule[];
  entries: SalonCommissionEntry[];
  runs: SalonPayRun[];
  /** Optional affiliate/referral attribution tag keyed by bookingId -> earner staffId. */
  referralByBooking?: Record<string, string>;
}

export interface SalonClientRollup {
  key: string;
  name: string;
  email: string;
  phone: string;
  visits: number;
  spentCents: number;
  lastVisit: string;
  bookings: Array<{
    id: string;
    date: string;
    serviceName: string;
    staffName: string;
    stage: string;
    amountCents: number;
  }>;
}
