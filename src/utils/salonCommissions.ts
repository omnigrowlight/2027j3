import type { OmniGrowData, SalonBooking, SalonClient, SalonStaff } from '../types/omnigrow';
import type {
  SalonClientRollup,
  SalonCommissionEntry,
  SalonCommissionRule,
  SalonCommissionsState,
} from '../types/salonCommissions';

export function emptySalonCommissions(): SalonCommissionsState {
  return {
    rules: [],
    entries: [],
    runs: [],
    referralByBooking: {},
  };
}

export function getSalonCommissions(data: OmniGrowData): SalonCommissionsState {
  const s = data.salonCommissions;
  return {
    rules: Array.isArray(s?.rules) ? s.rules : [],
    entries: Array.isArray(s?.entries) ? s.entries : [],
    runs: Array.isArray(s?.runs) ? s.runs : [],
    referralByBooking: s?.referralByBooking ?? {},
  };
}

export function toCents(amount: number): number {
  return Math.round((Number.isFinite(amount) ? amount : 0) * 100);
}

export function formatRuleValue(type: 'percent' | 'fixed', value: number, currencySymbol: string): string {
  if (type === 'percent') {
    const pct = value / 100;
    return `${Number.isInteger(pct) ? pct : pct.toFixed(2)}%`;
  }
  return `${currencySymbol}${(value / 100).toFixed(2)} each`;
}

/**
 * Matches OneGate Salon Commissions rule priority:
 * A service-specific rule beats a general ("All services") rule,
 * then the latest startDate <= bookingDate wins.
 */
export function pickCommissionRule(
  rules: SalonCommissionRule[],
  staffId: string,
  serviceId: string | undefined,
  bookingDate: string,
  staffFallback?: SalonStaff,
  defaultRatePercent?: number
): { type: 'percent' | 'fixed'; value: number } | null {
  const eligible = rules
    .filter(
      (r) =>
        r.staffId === staffId &&
        (!r.serviceId || r.serviceId === serviceId) &&
        r.startDate <= bookingDate
    )
    .sort((a, b) => {
      const aSpec = a.serviceId ? 1 : 0;
      const bSpec = b.serviceId ? 1 : 0;
      if (aSpec !== bSpec) return bSpec - aSpec;
      if (a.startDate !== b.startDate) return b.startDate.localeCompare(a.startDate);
      return b.createdAt.localeCompare(a.createdAt);
    });
  if (eligible.length > 0) {
    return { type: eligible[0].type, value: eligible[0].value };
  }
  const fallbackPct = staffFallback?.commissionRate ?? defaultRatePercent ?? 0;
  if (fallbackPct > 0 && staffFallback?.arrangement === 'commission') {
    return { type: 'percent', value: Math.round(fallbackPct * 100) };
  }
  return null;
}

/**
 * Prevent self-referral commissions when the booking client's email matches the earner's email.
 */
export function isSelfReferral(
  staff: SalonStaff | undefined,
  client: SalonClient | undefined
): boolean {
  if (!staff || !client) return false;
  const clientEmail = (client.email || '').trim().toLowerCase();
  if (!clientEmail) return false;
  const staffEmails = [staff.loginEmail, staff.businessEmail]
    .filter(Boolean)
    .map((e) => String(e).trim().toLowerCase());
  return staffEmails.includes(clientEmail);
}

/**
 * Delta-only reconciliation ported from OneGate Salon Commissions:
 * Only writes the difference between what is currently owed and what is already recorded,
 * so re-running never double-pays and cancellations/refunds append exact reversal entries.
 */
export function reconcileBookingsToEntries(
  data: OmniGrowData,
  actorLabel: string
): { newEntries: SalonCommissionEntry[]; skippedSelf: number; skippedNoRule: number } {
  const state = getSalonCommissions(data);
  const staffMap = new Map((data.staff ?? []).map((s) => [s.id, s]));
  const clientMap = new Map((data.clients ?? []).map((c) => [c.id, c]));

  const existingByKey = new Map<string, { sumCents: number; first: SalonCommissionEntry }>();
  for (const e of state.entries) {
    if (!e.bookingId) continue;
    const key = `${e.bookingId}:${e.staffId}`;
    const curr = existingByKey.get(key);
    if (curr) {
      curr.sumCents += e.amountCents;
    } else {
      existingByKey.set(key, { sumCents: e.amountCents, first: e });
    }
  }

  const wanted = new Map<
    string,
    { staffId: string; booking: SalonBooking; type: 'percent' | 'fixed'; ruleValue: number; amountCents: number }
  >();

  let skippedSelf = 0;
  let skippedNoRule = 0;

  for (const bk of data.bookings ?? []) {
    const referredBy = state.referralByBooking?.[bk.id];
    const earnerId = referredBy || bk.staffId;
    if (!earnerId) continue;
    const staff = staffMap.get(earnerId);
    if (!staff) continue;
    // Chair renters keep 100% of their own service payments unless credited via a referral link
    if (!referredBy && staff.arrangement === 'chair_renter') continue;

    const client = clientMap.get(bk.clientId);
    if (referredBy && isSelfReferral(staff, client)) {
      skippedSelf += 1;
      continue;
    }

    const stage = String(bk.stage || '').toLowerCase();
    const isCancelled = stage === 'cancelled' || stage === 'no_show' || stage === 'refunded';
    const isVisited = stage === 'visited' || stage === 'rebook' || stage === 'completed';
    const isPaidOrDone =
      isVisited ||
      bk.depositStatus === 'paid' ||
      (bk.payments ?? []).length > 0;
    const hasExisting = existingByKey.has(`${bk.id}:${earnerId}`);

    if (isCancelled || (!isPaidOrDone && !hasExisting)) {
      continue;
    }

    const key = `${bk.id}:${earnerId}`;
    const prior = existingByKey.get(key)?.first;
    // Preserve the original rate once recorded so future rate edits never rewrite history.
    const rule =
      prior && (prior.type === 'percent' || prior.type === 'fixed')
        ? { type: prior.type, value: prior.ruleValue }
        : pickCommissionRule(
            state.rules,
            earnerId,
            bk.serviceId,
            bk.date || new Date().toISOString().slice(0, 10),
            staff,
            data.settings.commissionRate
          );
    if (!rule) {
      skippedNoRule += 1;
      continue;
    }

    const paidTotal = (bk.payments ?? []).reduce((s, p) => s + (Number(p.amount) || 0), 0);
    const basisAmount = paidTotal > 0 ? paidTotal : isVisited ? Number(bk.price || 0) : 0;
    const qty = Math.max(1, Number(bk.partySize || 1));
    const amountCents =
      rule.type === 'percent'
        ? Math.round(toCents(basisAmount) * rule.value / 10000)
        : Math.round(rule.value * qty);

    wanted.set(key, {
      staffId: earnerId,
      booking: bk,
      type: rule.type,
      ruleValue: rule.value,
      amountCents,
    });
  }

  const now = new Date().toISOString();
  const newEntries: SalonCommissionEntry[] = [];

  for (const [key, w] of wanted.entries()) {
    const have = existingByKey.get(key)?.sumCents ?? 0;
    const diff = w.amountCents - have;
    if (diff === 0) continue;
    newEntries.push({
      id: `sce_${Math.random().toString(36).slice(2, 10)}`,
      staffId: w.staffId,
      bookingId: w.booking.id,
      serviceName: w.booking.serviceName,
      type: w.type,
      ruleValue: w.ruleValue,
      amountCents: diff,
      note: existingByKey.has(key)
        ? `Adjustment — ${w.booking.serviceName}`
        : `Commission — ${w.booking.serviceName}`,
      createdBy: actorLabel,
      createdAt: now,
    });
  }

  for (const [key, ex] of existingByKey.entries()) {
    if (!wanted.has(key) && ex.sumCents !== 0) {
      newEntries.push({
        id: `sce_${Math.random().toString(36).slice(2, 10)}`,
        staffId: ex.first.staffId,
        bookingId: ex.first.bookingId,
        serviceName: ex.first.serviceName,
        type: ex.first.type,
        ruleValue: ex.first.ruleValue,
        amountCents: -ex.sumCents,
        note: `Reversal — cancelled, refunded, or reassigned (${ex.first.serviceName || 'booking'})`,
        createdBy: actorLabel,
        createdAt: now,
      });
    }
  }

  return { newEntries, skippedSelf, skippedNoRule };
}

/**
 * Matches OneGate Salon Clients key normalization:
 * Lowercase email when present, otherwise normalized phone digits
 * (converts +27XXXXXXXXX to 0XXXXXXXXX and strips formatting).
 */
export function normalizeClientKey(email?: string, phone?: string): string {
  const e = (email || '').trim().toLowerCase();
  if (e) return `e:${e}`;
  const digits = (phone || '').replace(/\D/g, '').replace(/^27(?=\d{9}$)/, '0');
  return digits ? `p:${digits}` : '';
}

export function buildClientRollups(data: OmniGrowData): SalonClientRollup[] {
  const map = new Map<string, SalonClientRollup>();

  for (const c of data.clients ?? []) {
    const key = normalizeClientKey(c.email, c.phone);
    if (!key) continue;
    if (!map.has(key)) {
      map.set(key, {
        key,
        name: c.fullName || 'Unnamed client',
        email: c.email || '',
        phone: c.phone || '',
        visits: 0,
        spentCents: 0,
        lastVisit: '',
        bookings: [],
      });
    }
  }

  const clientById = new Map((data.clients ?? []).map((c) => [c.id, c]));
  for (const bk of data.bookings ?? []) {
    const stage = String(bk.stage || '').toLowerCase();
    const client = clientById.get(bk.clientId);
    const key = normalizeClientKey(client?.email, client?.phone);
    if (!key) continue;
    let row = map.get(key);
    if (!row) {
      row = {
        key,
        name: client?.fullName || 'Unnamed client',
        email: client?.email || '',
        phone: client?.phone || '',
        visits: 0,
        spentCents: 0,
        lastVisit: '',
        bookings: [],
      };
      map.set(key, row);
    }
    const paidCents = (bk.payments ?? []).reduce((s, p) => s + toCents(Number(p.amount) || 0), 0);
    const amtCents = paidCents > 0 ? paidCents : toCents(Number(bk.price) || 0);
    if (stage === 'visited' || stage === 'rebook' || stage === 'completed') {
      row.visits += 1;
      row.spentCents += amtCents;
      if (!row.lastVisit || bk.date > row.lastVisit) row.lastVisit = bk.date;
    }
    row.bookings.push({
      id: bk.id,
      date: bk.date,
      serviceName: bk.serviceName,
      staffName: bk.staffName,
      stage: bk.stage,
      amountCents: amtCents,
    });
  }

  return Array.from(map.values()).sort(
    (a, b) => b.lastVisit.localeCompare(a.lastVisit) || a.name.localeCompare(b.name)
  );
}

export function buildOneGatePayoutRef(runNumber: number, staffId: string, attempt = 0): string {
  const shortStaff = staffId.replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase() || 'STF';
  return `OGSC${runNumber}S${shortStaff}T${attempt}`;
}
