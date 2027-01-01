import type { Sector, WorkspaceSettings, WorkspaceTab } from '../types/omnigrow';

export type ModuleGroup =
  | 'Core'
  | 'Front office'
  | 'Finance'
  | 'Documents & access'
  | 'Growth';

export type ModulePresetId = 'essentials' | 'operations' | 'full';

export interface AppModuleDef {
  id: WorkspaceTab;
  label: string;
  description: string;
  group: ModuleGroup;
  locked?: boolean;
  sectors: Sector[];
  presets: ModulePresetId[];
}

export interface ModulePresetDef {
  id: ModulePresetId;
  label: string;
  description: string;
}

export const MODULE_PRESETS: ModulePresetDef[] = [
  {
    id: 'essentials',
    label: 'Essentials',
    description: 'Core day-one setup: intake form, CRM pipeline, billing/bookings, share links, and ledger.',
  },
  {
    id: 'operations',
    label: 'Operations',
    description: 'Adds AP bills, multi-currency billing, documents/OCR, KYC, ID cards, embedded finance, and portals.',
  },
  {
    id: 'full',
    label: 'Full suite',
    description: 'Every module enabled including AI workbench, website studio, integrations, pitch deck, and API docs.',
  },
];

const ALL_MODULES: AppModuleDef[] = [
  {
    id: 'checklist',
    label: 'Launch checklist',
    description: 'Guided setup tracker for day-one readiness.',
    group: 'Core',
    locked: true,
    sectors: ['school', 'salon'],
    presets: ['essentials', 'operations', 'full'],
  },
  {
    id: 'wizard',
    label: 'Role home',
    description: 'Quick-action home tailored to the active staff role.',
    group: 'Core',
    sectors: ['school', 'salon'],
    presets: ['operations', 'full'],
  },
  {
    id: 'crm',
    label: 'CRM pipeline',
    description: 'Linked learners/guardians or salon clients across workflow stages.',
    group: 'Core',
    locked: true,
    sectors: ['school', 'salon'],
    presets: ['essentials', 'operations', 'full'],
  },
  {
    id: 'attendance',
    label: 'Class attendance',
    description: 'Daily roll call, roster CSV uploads, paper register AI scanning, and parent absence alerts.',
    group: 'Front office',
    sectors: ['school'],
    presets: ['essentials', 'operations', 'full'],
  },
  {
    id: 'intake',
    label: 'Intake form designer',
    description: 'Public enrolment or booking form with custom fields.',
    group: 'Front office',
    locked: true,
    sectors: ['school', 'salon'],
    presets: ['essentials', 'operations', 'full'],
  },
  {
    id: 'schedule',
    label: 'Appointments',
    description: 'Daily salon diary, working days, and confirmations.',
    group: 'Front office',
    sectors: ['salon'],
    presets: ['essentials', 'operations', 'full'],
  },
  {
    id: 'reservations',
    label: 'Reservation engine',
    description: 'Multi-resource bookings for halls, consultations, chairs, or events.',
    group: 'Front office',
    sectors: ['school', 'salon'],
    presets: ['operations', 'full'],
  },
  {
    id: 'catalog',
    label: 'Products & services',
    description: 'Standalone catalog for services, retail products, price tiers, promo packages, stock, and setup wizard.',
    group: 'Front office',
    locked: true,
    sectors: ['school', 'salon'],
    presets: ['essentials', 'operations', 'full'],
  },
  {
    id: 'pos',
    label: 'POS & terminal',
    description: 'Point-of-sale register and virtual terminal for walk-in sales, phone orders, open bookings, cash change, tips, eWallet, and receipts.',
    group: 'Front office',
    locked: true,
    sectors: ['school', 'salon'],
    presets: ['essentials', 'operations', 'full'],
  },
  {
    id: 'memberships',
    label: 'Membership tiers',
    description: 'Configurable monthly & annual plans, automatic certificates, and booking & invoice sync.',
    group: 'Front office',
    sectors: ['school', 'salon'],
    presets: ['essentials', 'operations', 'full'],
  },
  {
    id: 'chairs',
    label: 'Chairs & renters',
    description: 'Chair rent tracking, commissions, and stylist subdomains.',
    group: 'Front office',
    sectors: ['salon'],
    presets: ['essentials', 'operations', 'full'],
  },
  {
    id: 'share',
    label: 'Share, embeds & QR',
    description: 'One-line embeds for Shopify, WordPress, and Wix plus WhatsApp links and QR posters.',
    group: 'Front office',
    sectors: ['school', 'salon'],
    presets: ['essentials', 'operations', 'full'],
  },
  {
    id: 'import',
    label: 'CSV import & export',
    description: 'Import SA-SAMS, EMIS, or client spreadsheets cleanly.',
    group: 'Front office',
    sectors: ['school', 'salon'],
    presets: ['essentials', 'operations', 'full'],
  },
  {
    id: 'invoices',
    label: 'Fee invoices & AR',
    description: 'Term/monthly tuition invoices, part payments, and reminders.',
    group: 'Finance',
    sectors: ['school'],
    presets: ['essentials', 'operations', 'full'],
  },
  {
    id: 'customer_ledger',
    label: 'Customer Credits & Ledger',
    description: 'Whole-cents usage charges, prepaid session packs, itemized invoices, FIFO/manual allocations, and credit notes.',
    group: 'Finance',
    sectors: ['school', 'salon'],
    presets: ['essentials', 'operations', 'full'],
  },
  {
    id: 'accounting',
    label: 'Accounting ledger (Double-entry)',
    description: 'Chart of accounts, balanced debit/credit journals, reversals, trial balance, P&L, and balance sheet.',
    group: 'Finance',
    sectors: ['school', 'salon'],
    presets: ['essentials', 'operations', 'full'],
  },
  {
    id: 'billing_engine',
    label: 'Global billing engine',
    description: 'Multi-currency invoicing, tax regimes, discounts, and instalments.',
    group: 'Finance',
    sectors: ['school', 'salon'],
    presets: ['operations', 'full'],
  },
  {
    id: 'payables',
    label: 'Bills & AP',
    description: 'Supplier invoices, direct expenses, and role-based approvals.',
    group: 'Finance',
    sectors: ['school', 'salon'],
    presets: ['operations', 'full'],
  },
  {
    id: 'finance_intel',
    label: 'Finance intelligence',
    description: 'Fee vs. agreement audits, duplicate bill alerts, renewal radar, budgets & cash flow forecast.',
    group: 'Finance',
    sectors: ['school', 'salon'],
    presets: ['operations', 'full'],
  },
  {
    id: 'rewards',
    label: 'Loyalty & vouchers',
    description: 'Promotions, coupons, vouchers, loyalty points, and discounts.',
    group: 'Finance',
    sectors: ['school', 'salon'],
    presets: ['operations', 'full'],
  },
  {
    id: 'embedded_finance',
    label: 'Cards & transfers',
    description: 'Business accounts, virtual staff cards, and transfers.',
    group: 'Finance',
    sectors: ['school', 'salon'],
    presets: ['operations', 'full'],
  },
  {
    id: 'docs',
    label: 'Forms to sign',
    description: 'Upload documents, send consent packs, and scan files.',
    group: 'Documents & access',
    sectors: ['school', 'salon'],
    presets: ['operations', 'full'],
  },
  {
    id: 'payment_gateways',
    label: 'Payment gateways',
    description: 'Standalone hub for EFT, Mobile Money, Paystack, Flutterwave, Checkout & Verto cards.',
    group: 'Finance',
    locked: true,
    sectors: ['school', 'salon'],
    presets: ['essentials', 'operations', 'full'],
  },
  {
    id: 'workflows',
    label: 'Workflows',
    description: 'Guided automation wizard linking bookings, payments, KYC checks, WhatsApp & commissions.',
    group: 'Growth',
    locked: true,
    sectors: ['school', 'salon'],
    presets: ['essentials', 'operations', 'full'],
  },
  {
    id: 'kyc',
    label: 'KYC & ID checks',
    description: 'Standalone ID verification desk with guided setup wizard, portal & embed tools.',
    group: 'Documents & access',
    locked: true,
    sectors: ['school', 'salon'],
    presets: ['operations', 'full'],
  },
  {
    id: 'contracts',
    label: 'Agreements',
    description: 'Agreements, leases, consent packs, and signing links.',
    group: 'Documents & access',
    sectors: ['school', 'salon'],
    presets: ['operations', 'full'],
  },
  {
    id: 'card_studio',
    label: 'ID cards & tickets',
    description: 'ID cards, certificates, e-tickets, and badges with Canva graphics and QR verification.',
    group: 'Documents & access',
    sectors: ['school', 'salon'],
    presets: ['operations', 'full'],
  },
  {
    id: 'dam',
    label: 'Files & Canva assets',
    description: 'Shared media library, Canva artwork, exports, and storage quotas.',
    group: 'Documents & access',
    sectors: ['school', 'salon'],
    presets: ['operations', 'full'],
  },
  {
    id: 'portals',
    label: 'Roles & portals',
    description: 'Preview parent, client, and stylist portals plus staff permissions.',
    group: 'Documents & access',
    sectors: ['school', 'salon'],
    presets: ['operations', 'full'],
  },
  {
    id: 'ai',
    label: 'AI workbench',
    description: 'Structured briefings, WhatsApp drafts, document triage, and bill audits.',
    group: 'Growth',
    sectors: ['school', 'salon'],
    presets: ['full'],
  },
  {
    id: 'site',
    label: 'Website, domain & hosting',
    description: 'Free subdomain, custom domain DNS, domain registration, managed hosting, and WordPress theme studio.',
    group: 'Growth',
    sectors: ['school', 'salon'],
    presets: ['full'],
  },
  {
    id: 'integrations',
    label: 'Integrations & events',
    description: 'One job per system: Canva, WordPress, WooCommerce, Shopify, Wix, Moodle, n8n, and signed webhooks.',
    group: 'Growth',
    sectors: ['school', 'salon'],
    presets: ['full'],
  },
  {
    id: 'setup',
    label: 'Workspace setup',
    description: 'Business profile, classes/services, bank details, and modules.',
    group: 'Core',
    locked: true,
    sectors: ['school', 'salon'],
    presets: ['essentials', 'operations', 'full'],
  },
  {
    id: 'config_wizards',
    label: 'Quick setup wizards',
    description: 'Step-by-step setup for fees, bookings, catalog, hours, and domains.',
    group: 'Core',
    sectors: ['school', 'salon'],
    presets: ['operations', 'full'],
  },
  {
    id: 'plans',
    label: 'Plans & wallet',
    description: 'Subscriptions, prepaid usage wallet, and add-on retainers.',
    group: 'Growth',
    sectors: ['school', 'salon'],
    presets: ['operations', 'full'],
  },
  {
    id: 'pitch',
    label: 'Pitch deck (PDF)',
    description: 'Exportable investor and partner overview deck.',
    group: 'Growth',
    sectors: ['school', 'salon'],
    presets: ['full'],
  },
  {
    id: 'devdocs',
    label: 'Backend docs',
    description: 'OpenAPI reference, schema guide, and webhook specs.',
    group: 'Growth',
    sectors: ['school', 'salon'],
    presets: ['full'],
  },
];

export function getSectorModules(sector: Sector): AppModuleDef[] {
  return ALL_MODULES.filter((m) => m.sectors.includes(sector));
}

export function buildPresetModulesMap(
  sector: Sector,
  presetId: ModulePresetId
): Partial<Record<WorkspaceTab, boolean>> {
  const map: Partial<Record<WorkspaceTab, boolean>> = {};
  for (const mod of getSectorModules(sector)) {
    map[mod.id] = Boolean(mod.locked || mod.presets.includes(presetId));
  }
  return map;
}

export function isModuleEnabled(settings: WorkspaceSettings, tab: WorkspaceTab): boolean {
  const mod = ALL_MODULES.find((m) => m.id === tab);
  if (mod?.locked) return true;
  if (!settings.enabledAppModules) return true;
  const val = settings.enabledAppModules[tab];
  return val !== false;
}

export function getEnabledModuleCounts(settings: WorkspaceSettings): {
  enabled: number;
  total: number;
} {
  const mods = getSectorModules(settings.sector);
  const enabled = mods.filter((m) => isModuleEnabled(settings, m.id)).length;
  return { enabled, total: mods.length };
}

export function detectActivePreset(settings: WorkspaceSettings): ModulePresetId | 'custom' {
  const mods = getSectorModules(settings.sector);
  for (const preset of MODULE_PRESETS) {
    const matches = mods.every((m) => {
      const expected = Boolean(m.locked || m.presets.includes(preset.id));
      return isModuleEnabled(settings, m.id) === expected;
    });
    if (matches) return preset.id;
  }
  return 'custom';
}
