import type { ApproverRole, Sector, StaffRoleKey, WorkspaceSettings, WorkspaceTab } from '../types/omnigrow';
import { getRecordLabelPlural, getSectorCopy } from './sectorCopy';

export interface RoleDefinition {
  key: StaffRoleKey;
  label: string;
  shortLabel: string;
  shortDesc: string;
  summary: string;
  apRole: ApproverRole;
  homeTab: WorkspaceTab;
  allowedTabs: WorkspaceTab[];
}

const SCHOOL_OWNER_TABS: WorkspaceTab[] = [
  'checklist',
  'wizard',
  'intake',
  'crm',
  'attendance',
  'invoices',
  'customer_ledger',
  'accounting',
  'billing_engine',
  'payment_gateways',
  'embedded_finance',
  'rewards',
  'payables',
  'finance_intel',
  'reservations',
  'catalog',
  'pos',
  'memberships',
  'portals',
  'import',
  'share',
  'docs',
  'kyc',
  'contracts',
  'card_studio',
  'dam',
  'ai',
  'site',
  'integrations',
  'workflows',
  'setup',
  'config_wizards',
  'plans',
];

const SCHOOL_MANAGER_TABS: WorkspaceTab[] = [
  'checklist',
  'wizard',
  'intake',
  'crm',
  'attendance',
  'invoices',
  'customer_ledger',
  'accounting',
  'billing_engine',
  'payment_gateways',
  'embedded_finance',
  'rewards',
  'payables',
  'finance_intel',
  'reservations',
  'catalog',
  'pos',
  'memberships',
  'portals',
  'import',
  'share',
  'docs',
  'kyc',
  'contracts',
  'card_studio',
  'dam',
  'ai',
  'site',
  'integrations',
  'workflows',
  'setup',
  'config_wizards',
];

const SCHOOL_CLERK_TABS: WorkspaceTab[] = [
  'wizard',
  'intake',
  'crm',
  'attendance',
  'invoices',
  'rewards',
  'payables',
  'reservations',
  'catalog',
  'pos',
  'memberships',
  'share',
  'docs',
  'kyc',
  'contracts',
  'card_studio',
  'dam',
  'ai',
];

const SCHOOL_STAFF_TABS: WorkspaceTab[] = ['wizard', 'intake', 'crm', 'attendance', 'reservations', 'docs', 'card_studio', 'dam'];

const SALON_OWNER_TABS: WorkspaceTab[] = [
  'checklist',
  'wizard',
  'intake',
  'crm',
  'schedule',
  'reservations',
  'catalog',
  'pos',
  'memberships',
  'chairs',
  'customer_ledger',
  'accounting',
  'billing_engine',
  'payment_gateways',
  'embedded_finance',
  'rewards',
  'payables',
  'finance_intel',
  'portals',
  'import',
  'share',
  'docs',
  'kyc',
  'contracts',
  'card_studio',
  'dam',
  'ai',
  'site',
  'integrations',
  'workflows',
  'setup',
  'config_wizards',
  'plans',
];

const SALON_MANAGER_TABS: WorkspaceTab[] = [
  'checklist',
  'wizard',
  'intake',
  'crm',
  'schedule',
  'reservations',
  'catalog',
  'pos',
  'memberships',
  'chairs',
  'customer_ledger',
  'accounting',
  'billing_engine',
  'payment_gateways',
  'embedded_finance',
  'rewards',
  'payables',
  'finance_intel',
  'portals',
  'import',
  'share',
  'docs',
  'kyc',
  'contracts',
  'card_studio',
  'dam',
  'ai',
  'site',
  'integrations',
  'workflows',
  'setup',
  'config_wizards',
];

const SALON_CLERK_TABS: WorkspaceTab[] = [
  'wizard',
  'intake',
  'crm',
  'schedule',
  'reservations',
  'catalog',
  'pos',
  'memberships',
  'rewards',
  'payables',
  'share',
  'docs',
  'kyc',
  'contracts',
  'card_studio',
  'dam',
  'ai',
];

const SALON_STAFF_TABS: WorkspaceTab[] = [
  'wizard',
  'intake',
  'crm',
  'schedule',
  'chairs',
  'docs',
  'card_studio',
  'dam',
];

export function getAvailableRoles(sector: Sector): RoleDefinition[] {
  if (sector === 'school') {
    return [
      {
        key: 'owner',
        label: 'Owner / Principal',
        shortLabel: 'Owner',
        shortDesc: 'Full access to enrolments, fees, approvals, docs, website, and plans.',
        summary: 'Full access to enrolments, fee billing, approvals, documents, website, and plans.',
        apRole: 'Owner',
        homeTab: 'checklist',
        allowedTabs: SCHOOL_OWNER_TABS,
      },
      {
        key: 'manager',
        label: 'Bursar / Admin Manager',
        shortLabel: 'Bursar',
        shortDesc: 'Manages learners, invoicing, supplier bills, approvals, and contracts.',
        summary: 'Manages learners, invoicing, supplier bills, approvals, contracts, and integrations.',
        apRole: 'Bursar / Manager',
        homeTab: 'wizard',
        allowedTabs: SCHOOL_MANAGER_TABS,
      },
      {
        key: 'clerk',
        label: 'Admissions Clerk',
        shortLabel: 'Clerk',
        shortDesc: 'Captures enquiries, issues invoices, logs receipts, and scans paperwork.',
        summary: 'Captures enquiries, issues invoices, records receipts, and scans paperwork.',
        apRole: 'Front desk / Clerk',
        homeTab: 'wizard',
        allowedTabs: SCHOOL_CLERK_TABS,
      },
      {
        key: 'staff',
        label: 'Teacher / Staff',
        shortLabel: 'Staff',
        shortDesc: 'Focused view for class records, enquiries, bookings, and approved docs.',
        summary: 'Focused view for class records, enquiries, bookings, and approved documents.',
        apRole: 'Front desk / Clerk',
        homeTab: 'wizard',
        allowedTabs: SCHOOL_STAFF_TABS,
      },
    ];
  }
  return [
    {
      key: 'owner',
      label: 'Salon Owner',
      shortLabel: 'Owner',
      shortDesc: 'Full access to bookings, chair rent, commissions, bills, rewards, and site.',
      summary: 'Full access to bookings, chair rent, commissions, bills, rewards, website, and plans.',
      apRole: 'Owner',
      homeTab: 'checklist',
      allowedTabs: SALON_OWNER_TABS,
    },
    {
      key: 'manager',
      label: 'Salon Manager',
      shortLabel: 'Manager',
      shortDesc: 'Runs the floor diary, services, chair renters, supplier bills, and promos.',
      summary: 'Runs the floor diary, services, chair renters, supplier bills, and promotions.',
      apRole: 'Bursar / Manager',
      homeTab: 'wizard',
      allowedTabs: SALON_MANAGER_TABS,
    },
    {
      key: 'clerk',
      label: 'Front Desk / Reception',
      shortLabel: 'Reception',
      shortDesc: 'Books clients, tracks deposits, redeems vouchers, and handles waivers.',
      summary: 'Books clients, tracks deposits, redeems vouchers, and handles waivers.',
      apRole: 'Front desk / Clerk',
      homeTab: 'wizard',
      allowedTabs: SALON_CLERK_TABS,
    },
    {
      key: 'staff',
      label: 'Stylist / Chair Renter',
      shortLabel: 'Stylist',
      shortDesc: 'Own diary, own clients, chair details, and client consent slips.',
      summary: 'Own diary, own clients, chair details, and client consent slips.',
      apRole: 'Front desk / Clerk',
      homeTab: 'wizard',
      allowedTabs: SALON_STAFF_TABS,
    },
  ];
}

export function getRoleDefinition(sector: Sector, role?: StaffRoleKey): RoleDefinition {
  const roles = getAvailableRoles(sector);
  const resolved = role ?? 'owner';
  return roles.find((r) => r.key === resolved) ?? roles[0];
}

export function canAccessTab(sector: Sector, role: StaffRoleKey, tab: WorkspaceTab): boolean {
  const def = getRoleDefinition(sector, role);
  return def.allowedTabs.includes(tab);
}

export function isRoleEnabledForSettings(settings: WorkspaceSettings, role: StaffRoleKey): boolean {
  if (role === 'owner') return true;
  if (!settings.enabledRoles) return true;
  return settings.enabledRoles[role] !== false;
}

function getSectorDefaultRoleMeta(
  settings: WorkspaceSettings,
  key: StaffRoleKey
): Pick<RoleDefinition, 'label' | 'shortLabel' | 'shortDesc' | 'summary'> | null {
  const copy = getSectorCopy(settings);
  if (settings.sector === 'school' && copy.categoryKey === 'school') return null;
  if (copy.categoryKey === 'salon') return null;

  const custPlural = copy.customerLabelPlural.toLowerCase();
  const resPlural = copy.resourcePlural.toLowerCase();
  const bookPlural = getRecordLabelPlural(copy);

  const byCategory: Record<
    string,
    Partial<Record<StaffRoleKey, { label: string; shortLabel: string; desc: string }>>
  > = {
    events_ticketing: {
      owner: {
        label: 'Event Producer / Owner',
        shortLabel: 'Owner',
        desc: 'Full access to registrations, venues, supplier bills, Verto cards, rewards, and site.',
      },
      manager: {
        label: 'Event Manager',
        shortLabel: 'Manager',
        desc: 'Approves supplier bills, manages passes, venues, crew, virtual cards, and promos.',
      },
      clerk: {
        label: 'Registration Desk',
        shortLabel: 'Desk',
        desc: 'Captures registrations, deposits, scanned receipts, and supplier bills for approval.',
      },
      staff: {
        label: 'Event Crew / Vendor',
        shortLabel: 'Crew',
        desc: 'Focused view for event schedules, attendee check-ins, and signed briefs.',
      },
    },
    conventions: {
      owner: {
        label: 'Convention Director',
        shortLabel: 'Director',
        desc: 'Full control over summit program, global chapters, VIP protocol, sponsors, badges, site, and payouts.',
      },
      manager: {
        label: 'Summit & Protocol Manager',
        shortLabel: 'Protocol',
        desc: 'Manages halls, delegate tables, sponsor MOUs, partner invoices, budgets, and lanyard badges.',
      },
      clerk: {
        label: 'Registration & Hospitality Desk',
        shortLabel: 'Registration',
        desc: 'Checks in delegates, scans QR passes, logs gala tables, and issues receipts.',
      },
      staff: {
        label: 'Delegation Liaison / Crew',
        shortLabel: 'Liaison',
        desc: 'Focused view for daily program schedules, VIP arrival lists, seating, and protocol docs.',
      },
    },
    bnb: {
      owner: {
        label: 'Property Owner',
        shortLabel: 'Owner',
        desc: 'Full access to stays, rooms, supplier bills, Verto cards, rewards, and website.',
      },
      manager: {
        label: 'Property Manager',
        shortLabel: 'Manager',
        desc: 'Approves supplier bills, runs housekeeping & maintenance budgets, and manages stays.',
      },
      clerk: {
        label: 'Front Desk / Reception',
        shortLabel: 'Reception',
        desc: 'Logs check-ins, deposits, guest IDs, and supplier bills for approval.',
      },
      staff: {
        label: 'Host / Housekeeping',
        shortLabel: 'Staff',
        desc: 'Focused view for room schedules, guest notes, and property docs.',
      },
    },
    property_rental: {
      owner: {
        label: 'Landlord / Portfolio Owner',
        shortLabel: 'Owner',
        desc: 'Full access to units, tenant screening approvals, leases, rent ledger, arrears, and payouts.',
      },
      manager: {
        label: 'Property Manager / Agent',
        shortLabel: 'Agent',
        desc: 'Screens applicants, issues leases, collects monthly rent, tracks arrears, and approves maintenance.',
      },
      clerk: {
        label: 'Leasing & Collections Clerk',
        shortLabel: 'Collections',
        desc: 'Logs applications, records rent receipts, uploads payslips/IDs, and follows up on overdue balances.',
      },
      staff: {
        label: 'Caretaker / Maintenance',
        shortLabel: 'Caretaker',
        desc: 'Focused view for unit viewings, move-in inspections, meter photos, and property docs.',
      },
    },
    cleaning: {
      owner: {
        label: 'Cleaning Business Owner',
        shortLabel: 'Owner',
        desc: 'Full control over home-size pricing, deposits, recurring plans, teams, checklists, and website.',
      },
      manager: {
        label: 'Operations & Dispatch',
        shortLabel: 'Dispatch',
        desc: 'Assigns cleaning crews, monitors quality checks, tracks balances, and approves supplies bills.',
      },
      clerk: {
        label: 'Office / Booking Desk',
        shortLabel: 'Office',
        desc: 'Takes bookings for clients with 24h payment links, cash or EFT deposits, and CRM follow-ups.',
      },
      staff: {
        label: 'Cleaner',
        shortLabel: 'Cleaner',
        desc: 'Sees only assigned visits, room checklists, and damage notes with pricing hidden.',
      },
    },
    travel: {
      owner: {
        label: 'Agency Owner',
        shortLabel: 'Owner',
        desc: 'Full access to departures, fleet, supplier bills, Verto cards, rewards, and website.',
      },
      manager: {
        label: 'Operations Manager',
        shortLabel: 'Manager',
        desc: 'Approves supplier & guide bills, manages itineraries, vehicles, and virtual cards.',
      },
      clerk: {
        label: 'Bookings Coordinator',
        shortLabel: 'Desk',
        desc: 'Captures bookings, deposits, passports, and supplier invoices for approval.',
      },
      staff: {
        label: 'Guide / Driver',
        shortLabel: 'Guide',
        desc: 'Focused view for assigned departures, traveller notes, and permits.',
      },
    },
  };

  const specific = byCategory[copy.categoryKey]?.[key];
  if (specific) {
    return {
      label: specific.label,
      shortLabel: specific.shortLabel,
      shortDesc: specific.desc,
      summary: specific.desc,
    };
  }

  const fallback: Record<StaffRoleKey, { label: string; shortLabel: string; desc: string }> = {
    owner: {
      label: 'Workspace Owner',
      shortLabel: 'Owner',
      desc: `Full access to ${custPlural}, ${bookPlural}, supplier bills, Verto cards, rewards, and website.`,
    },
    manager: {
      label: 'Operations Manager',
      shortLabel: 'Manager',
      desc: `Approves supplier bills, manages ${resPlural}, budgets, virtual cards, and contracts.`,
    },
    clerk: {
      label: 'Front Desk / Admin Clerk',
      shortLabel: 'Clerk',
      desc: `Captures ${custPlural}, payments, scanned receipts, and supplier bills for approval.`,
    },
    staff: {
      label: 'Team Member',
      shortLabel: 'Staff',
      desc: `Focused view for ${resPlural}, ${custPlural}, schedules, and approved documents.`,
    },
  };
  const chosen = fallback[key];
  return {
    label: chosen.label,
    shortLabel: chosen.shortLabel,
    shortDesc: chosen.desc,
    summary: chosen.desc,
  };
}

export function getEffectiveRoles(settings: WorkspaceSettings): RoleDefinition[] {
  const base = getAvailableRoles(settings.sector);
  return base
    .filter((r) => isRoleEnabledForSettings(settings, r.key))
    .map((r) => {
      const sectorMeta = getSectorDefaultRoleMeta(settings, r.key);
      const merged = sectorMeta ? { ...r, ...sectorMeta } : r;
      const override = settings.roleOverrides?.[r.key];
      if (!override) return merged;
      const mergedTabs = (() => {
        if (!Array.isArray(override.allowedTabs) || override.allowedTabs.length === 0) {
          return merged.allowedTabs;
        }
        if (r.key !== 'owner' && r.key !== 'manager' && r.key !== 'clerk') {
          return override.allowedTabs;
        }
        const next = [...override.allowedTabs];
        if (!next.includes('catalog')) next.push('catalog' as WorkspaceTab);
        if (!next.includes('pos')) next.push('pos' as WorkspaceTab);
        return next;
      })();
      return {
        ...merged,
        label: override.label || merged.label,
        shortLabel: override.shortLabel || merged.shortLabel,
        summary: override.summary || merged.summary,
        shortDesc: override.summary || merged.shortDesc,
        homeTab: override.homeTab || merged.homeTab,
        allowedTabs: mergedTabs,
      };
    });
}

export function getApRoleLabel(settings: WorkspaceSettings, apRole: ApproverRole): string {
  const roles = getEffectiveRoles(settings);
  const matching =
    apRole === 'Owner'
      ? roles.find((r) => r.key === 'owner')
      : apRole === 'Bursar / Manager'
      ? roles.find((r) => r.key === 'manager')
      : roles.find((r) => r.key === 'clerk') ?? roles.find((r) => r.key === 'staff');
  return matching?.label ?? apRole;
}

export function getEffectiveRoleDefinition(
  settings: WorkspaceSettings,
  role?: StaffRoleKey
): RoleDefinition {
  const roles = getEffectiveRoles(settings);
  const resolved = role ?? 'owner';
  return roles.find((r) => r.key === resolved) ?? roles[0] ?? getRoleDefinition(settings.sector, 'owner');
}

export function canSettingsRoleAccessTab(
  settings: WorkspaceSettings,
  role: StaffRoleKey,
  tab: WorkspaceTab
): boolean {
  const def = getEffectiveRoleDefinition(settings, role);
  return def.allowedTabs.includes(tab);
}
