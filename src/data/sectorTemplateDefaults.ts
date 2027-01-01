import type { WorkspaceTab } from '../types/omnigrow';
import type {
  SectorTemplate,
  SectorTemplateCategory,
  SectorTemplateInput,
  SectorTemplateRoleConfig,
} from '../types/sectorTemplates';

export interface TemplateModuleCatalogItem {
  id: WorkspaceTab;
  label: string;
  description: string;
  group: 'Core' | 'Front office' | 'Finance' | 'Documents & access' | 'Growth';
  locked?: boolean;
}

export const TEMPLATE_MODULE_CATALOG: TemplateModuleCatalogItem[] = [
  { id: 'checklist', label: 'Launch checklist', description: 'Guided day-one setup tracker.', group: 'Core', locked: true },
  { id: 'wizard', label: 'Role home', description: 'Quick-action dashboard per role.', group: 'Core' },
  { id: 'crm', label: 'CRM pipeline', description: 'Leads, contacts, bookings & workflow stages.', group: 'Core', locked: true },
  { id: 'attendance', label: 'Class attendance', description: 'Daily roll call, roster CSV upload, paper register AI scan & parent alerts.', group: 'Front office' },
  { id: 'config_wizards', label: 'Quick setup wizards', description: 'Step-by-step setup for fees, bookings, catalog & domains.', group: 'Core' },
  { id: 'setup', label: 'Workspace setup', description: 'Business profile, bank details & settings.', group: 'Core', locked: true },

  { id: 'intake', label: 'Intake form designer', description: 'Public booking, registration or enquiry form.', group: 'Front office', locked: true },
  { id: 'reservations', label: 'Reservation engine', description: 'Multi-resource bookings (rooms, tours, venues, slots).', group: 'Front office' },
  { id: 'schedule', label: 'Calendar / diary', description: 'Daily bookings, shifts & availability.', group: 'Front office' },
  { id: 'chairs', label: 'Chairs & renters', description: 'Dedicated stations, commissions & subdomains.', group: 'Front office' },
  { id: 'share', label: 'Share, embeds & QR', description: 'One-line Shopify, WordPress & Wix embeds plus WhatsApp & QR links.', group: 'Front office' },
  { id: 'import', label: 'CSV import & export', description: 'Bulk upload contacts, rosters or bookings.', group: 'Front office' },

  { id: 'invoices', label: 'Invoices', description: 'Recurring tuition/fee invoices & part payments.', group: 'Finance' },
  { id: 'billing_engine', label: 'Invoices & tax', description: 'Multi-currency invoicing, taxes, tickets & pledges.', group: 'Finance' },
  { id: 'embedded_finance', label: 'Cards & transfers', description: 'Business accounts, virtual staff cards & transfers.', group: 'Finance' },
  { id: 'payables', label: 'Bills & expenses', description: 'Supplier bills, reimbursements & approvals.', group: 'Finance' },
  { id: 'rewards', label: 'Loyalty & vouchers', description: 'Promotions, vouchers, loyalty & discounts.', group: 'Finance' },

  { id: 'docs', label: 'Forms to sign', description: 'Upload documents, send consent packs & scan files.', group: 'Documents & access' },
  { id: 'kyc', label: 'ID checks', description: 'Verify customer or business identity documents.', group: 'Documents & access' },
  { id: 'contracts', label: 'Agreements', description: 'Agreements, permits, waivers & signing links.', group: 'Documents & access' },
  { id: 'card_studio', label: 'ID cards & tickets', description: 'ID cards, certificates, e-tickets & badges with Canva art and QR.', group: 'Documents & access' },
  { id: 'dam', label: 'Files & Canva assets', description: 'Shared media library, Canva artwork, exports & storage.', group: 'Documents & access' },
  { id: 'portals', label: 'Client portal', description: 'Self-service portals & staff roles.', group: 'Documents & access' },

  { id: 'ai', label: 'Smart helper', description: 'Drafts, document checks & quick summaries.', group: 'Growth' },
  { id: 'site', label: 'Website, domain & hosting', description: 'Free subdomain, custom DNS, domain registration & managed hosting.', group: 'Growth' },
  { id: 'integrations', label: 'Integrations & events', description: 'One job per system: Canva, WordPress, WooCommerce, Shopify, Moodle & n8n.', group: 'Growth' },
  { id: 'plans', label: 'Plan & usage', description: 'Your plan, credits & optional extras.', group: 'Growth' },
  { id: 'pitch', label: 'Pitch deck (PDF)', description: 'Shareable partner or donor overview deck.', group: 'Growth' },
  { id: 'devdocs', label: 'Backend docs', description: 'API schema & webhook reference.', group: 'Growth' },
];

export const LOCKED_TEMPLATE_MODULES: WorkspaceTab[] = TEMPLATE_MODULE_CATALOG
  .filter((m) => m.locked)
  .map((m) => m.id);

export function buildModulesSelection(enabledIds: WorkspaceTab[]): Partial<Record<WorkspaceTab, boolean>> {
  const set = new Set<WorkspaceTab>([...LOCKED_TEMPLATE_MODULES, ...enabledIds]);
  const out: Partial<Record<WorkspaceTab, boolean>> = {};
  for (const mod of TEMPLATE_MODULE_CATALOG) {
    out[mod.id] = set.has(mod.id);
  }
  return out;
}

const FULL_TABS: WorkspaceTab[] = TEMPLATE_MODULE_CATALOG.map((m) => m.id);

function makeRole(
  key: SectorTemplateRoleConfig['key'],
  label: string,
  shortLabel: string,
  summary: string,
  allowedTabs: WorkspaceTab[],
  options?: { enabled?: boolean; locked?: boolean; homeTab?: WorkspaceTab }
): SectorTemplateRoleConfig {
  const uniqueTabs = Array.from(new Set<WorkspaceTab>(allowedTabs));
  const homeTab = options?.homeTab && uniqueTabs.includes(options.homeTab)
    ? options.homeTab
    : uniqueTabs.includes('wizard')
      ? 'wizard'
      : uniqueTabs[0] ?? 'checklist';
  return {
    key,
    label,
    shortLabel,
    summary,
    enabled: key === 'owner' ? true : (options?.enabled ?? true),
    locked: key === 'owner',
    homeTab,
    allowedTabs: uniqueTabs,
  };
}

export function buildBuiltInSectorTemplates(): SectorTemplate[] {
  const now = '2026-01-01T00:00:00.000Z';

  return [
    {
      id: 'tpl_travel_tours',
      slug: 'travel-tours',
      name: 'Travel & Tour Agency',
      category: 'travel',
      tagline: 'Itineraries, safari packages, transfers & deposit bookings',
      description:
        'Pre-configured workspace for tour operators, travel agencies, and DMCs managing itineraries, multi-guest deposits, supplier payables, waivers, and WooCommerce package sales.',
      baseSector: 'salon',
      enabled: true,
      isBuiltIn: true,
      terminology: {
        entityLabel: 'Trip / Package',
        customerLabel: 'Traveller',
        offeringLabel: 'Tour / Transfer',
        resourceLabel: 'Vehicle / Guide',
        invoiceLabel: 'Booking Invoice',
        bookingLabel: 'Departure',
      },
      reservationConfig: {
        resourceLabel: 'Vehicle / Guide',
        offeringLabel: 'Tour / Transfer',
        guestLabel: 'Traveller',
        defaultDurationMinutes: 240,
        defaultDepositPercent: 30,
        allowOverbooking: false,
        resources: [
          { name: '4x4 Safari Cruiser A', kind: 'Vehicle', capacity: 7, location: 'Airport Hub' },
          { name: 'Coastal Shuttle Van', kind: 'Vehicle', capacity: 14, location: 'City Depot' },
          { name: 'Senior Tour Guide', kind: 'Guide', capacity: 12, location: 'Regional' },
        ],
        offerings: [
          { name: 'Full-Day City & Cultural Tour', durationMinutes: 480, priceZar: 1450, priceUgx: 320000, depositPercent: 30, description: 'Guided full-day itinerary with lunch stop.' },
          { name: 'Private Airport Transfer', durationMinutes: 90, priceZar: 650, priceUgx: 150000, depositPercent: 50, description: 'Meet-and-greet private sedan or van transfer.' },
          { name: '3-Day Safari Deposit', durationMinutes: 1440, priceZar: 4800, priceUgx: 1100000, depositPercent: 35, description: 'Per-traveller deposit for 3-day lodge & game drive.' },
        ],
      },
      billingConfig: {
        defaultCountry: 'ZA',
        taxLabel: 'VAT',
        invoicePrefix: 'TRV',
        paymentTermsDays: 7,
        lateFeeEnabled: false,
        catalog: [
          { sku: 'TRV-DAY-01', name: 'Full-Day Cultural Tour', category: 'Tours', unitPriceZar: 1450, unitPriceUgx: 320000, billingCycle: 'one_time', description: 'Per adult guest including transfers.' },
          { sku: 'TRV-TRF-01', name: 'Airport Shuttle Transfer', category: 'Transfers', unitPriceZar: 650, unitPriceUgx: 150000, billingCycle: 'one_time', description: 'One-way private airport pickup.' },
          { sku: 'TRV-SAF-03', name: '3-Day Safari Package', category: 'Packages', unitPriceZar: 8900, unitPriceUgx: 2100000, billingCycle: 'one_time', description: 'Accommodation, park fees & guided drives.' },
        ],
      },
      enabledModules: buildModulesSelection([
        'checklist', 'wizard', 'crm', 'intake', 'reservations', 'schedule', 'share', 'import',
        'billing_engine', 'embedded_finance', 'payables', 'rewards', 'docs', 'kyc', 'contracts', 'dam', 'portals',
        'ai', 'site', 'integrations', 'setup', 'config_wizards', 'plans',
      ]),
      roles: [
        makeRole('owner', 'Agency Director', 'Director', 'Full control over tours, pricing, supplier payouts, site & plans.', FULL_TABS, { homeTab: 'checklist' }),
        makeRole('manager', 'Reservations Manager', 'Reservations', 'Runs departures, guide assignments, invoices & partner bills.', [
          'checklist', 'wizard', 'crm', 'intake', 'reservations', 'schedule', 'billing_engine', 'payables', 'rewards', 'docs', 'contracts', 'dam', 'share', 'import', 'site', 'integrations', 'config_wizards',
        ]),
        makeRole('clerk', 'Booking Consultant', 'Consultant', 'Captures enquiries, confirms deposits, issues vouchers & waivers.', [
          'wizard', 'crm', 'intake', 'reservations', 'schedule', 'billing_engine', 'rewards', 'share', 'docs', 'contracts', 'ai',
        ]),
        makeRole('staff', 'Field Guide / Driver', 'Guide', 'Views daily departures, guest manifests & indemnity forms.', [
          'wizard', 'crm', 'reservations', 'schedule', 'docs', 'dam',
        ]),
      ],
      wizardSteps: [
        { id: 'ws_trv_1', title: 'Add vehicles, guides & pickup hubs', description: 'Configure capacity per vehicle or lead guide.', targetTab: 'reservations', enabled: true, order: 1 },
        { id: 'ws_trv_2', title: 'Set tour packages & deposit rules', description: 'Add multi-day safaris, transfers & seasonal pricing.', targetTab: 'billing_engine', enabled: true, order: 2 },
        { id: 'ws_trv_3', title: 'Publish traveller enquiry & waiver form', description: 'Collect passport refs, dietary notes & indemnity consent.', targetTab: 'intake', enabled: true, order: 3 },
        { id: 'ws_trv_4', title: 'Connect WooCommerce package checkout', description: 'Sync tour deposits directly to your website shop.', targetTab: 'integrations', enabled: true, order: 4 },
      ],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'tpl_bnb_guesthouse',
      slug: 'bnb-guesthouse',
      name: 'BnB & Guesthouse',
      category: 'bnb',
      tagline: 'Rooms, suites, check-in schedules & breakfast add-ons',
      description:
        'Built for boutique BnBs, lodges, guesthouses, and short-stay villas managing room inventory, guest deposits, check-in waivers, housekeeping schedules, and direct bookings.',
      baseSector: 'salon',
      enabled: true,
      isBuiltIn: true,
      terminology: {
        entityLabel: 'Stay / Room',
        customerLabel: 'Guest',
        offeringLabel: 'Room Rate / Add-on',
        resourceLabel: 'Room / Suite',
        invoiceLabel: 'Guest Folio',
        bookingLabel: 'Stay',
      },
      reservationConfig: {
        resourceLabel: 'Room / Suite',
        offeringLabel: 'Room Type',
        guestLabel: 'Guest',
        defaultDurationMinutes: 1440,
        defaultDepositPercent: 50,
        allowOverbooking: false,
        resources: [
          { name: 'Garden Suite 1', kind: 'Suite', capacity: 2, location: 'Ground Floor' },
          { name: 'Family Cottage 2', kind: 'Cottage', capacity: 4, location: 'Courtyard' },
          { name: 'Executive King 3', kind: 'Room', capacity: 2, location: 'Upper Deck' },
        ],
        offerings: [
          { name: 'Nightly Bed & Breakfast', durationMinutes: 1440, priceZar: 1350, priceUgx: 310000, depositPercent: 50, description: 'Includes full morning breakfast for 2 guests.' },
          { name: 'Late Check-out Pass (15:00)', durationMinutes: 240, priceZar: 350, priceUgx: 85000, depositPercent: 100, description: 'Extend suite access until 3pm.' },
          { name: 'Private Airport Pickup', durationMinutes: 60, priceZar: 550, priceUgx: 130000, depositPercent: 50, description: 'Direct transfer from airport to guesthouse.' },
        ],
      },
      billingConfig: {
        defaultCountry: 'ZA',
        taxLabel: 'VAT',
        invoicePrefix: 'BNB',
        paymentTermsDays: 1,
        lateFeeEnabled: false,
        catalog: [
          { sku: 'BNB-STD-01', name: 'Standard Room (B&B)', category: 'Rooms', unitPriceZar: 1150, unitPriceUgx: 260000, billingCycle: 'one_time', description: 'Per night including breakfast.' },
          { sku: 'BNB-STE-02', name: 'Garden Suite (B&B)', category: 'Rooms', unitPriceZar: 1650, unitPriceUgx: 390000, billingCycle: 'one_time', description: 'King suite with patio access.' },
          { sku: 'BNB-ADD-BRK', name: 'Extra Guest Breakfast', category: 'Add-ons', unitPriceZar: 185, unitPriceUgx: 42000, billingCycle: 'one_time', description: 'Cooked & continental breakfast.' },
        ],
      },
      enabledModules: buildModulesSelection([
        'checklist', 'wizard', 'crm', 'intake', 'reservations', 'schedule', 'share', 'import',
        'billing_engine', 'embedded_finance', 'payables', 'rewards', 'docs', 'kyc', 'contracts', 'dam', 'portals',
        'site', 'integrations', 'setup', 'config_wizards', 'plans',
      ]),
      roles: [
        makeRole('owner', 'Host / Property Owner', 'Host', 'Full control over rooms, rates, payouts, direct site & policies.', FULL_TABS, { homeTab: 'checklist' }),
        makeRole('manager', 'Guesthouse Manager', 'Manager', 'Manages guest stays, folios, supplier bills & staff rosters.', [
          'checklist', 'wizard', 'crm', 'intake', 'reservations', 'schedule', 'billing_engine', 'payables', 'rewards', 'docs', 'contracts', 'dam', 'share', 'site', 'config_wizards',
        ]),
        makeRole('clerk', 'Front Desk / Reception', 'Reception', 'Handles check-ins, room keys, add-ons & registration cards.', [
          'wizard', 'crm', 'intake', 'reservations', 'schedule', 'billing_engine', 'rewards', 'share', 'docs', 'contracts',
        ]),
        makeRole('staff', 'Housekeeping / Maintenance', 'Housekeeping', 'Sees turnovers, arrival times & room checklists only.', [
          'wizard', 'reservations', 'schedule', 'docs',
        ]),
      ],
      wizardSteps: [
        { id: 'ws_bnb_1', title: 'Configure rooms, cottages & capacities', description: 'Add each suite and max guest occupancy.', targetTab: 'reservations', enabled: true, order: 1 },
        { id: 'ws_bnb_2', title: 'Set nightly rates & breakfast add-ons', description: 'Create room SKUs and seasonal deposit rules.', targetTab: 'billing_engine', enabled: true, order: 2 },
        { id: 'ws_bnb_3', title: 'Set up guest check-in & house rules form', description: 'Collect ID details, ETA & POPIA/DPPA consent.', targetTab: 'contracts', enabled: true, order: 3 },
        { id: 'ws_bnb_4', title: 'Launch direct booking WordPress site', description: 'Avoid OTA commissions with direct WooCommerce booking.', targetTab: 'site', enabled: true, order: 4 },
      ],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'tpl_direct_lodge_villas',
      slug: 'direct-lodge-villas',
      name: 'Direct-Booking Lodge, Villas & Apartments',
      category: 'bnb',
      tagline: 'Commission-free direct bookings for multi-property villas, suites, extended stays & tours',
      description:
        'Built for boutique lodges, serviced villas, and furnished apartments that advertise on Booking.com or Airbnb for discovery while driving repeat, corporate, and group guests to a branded direct-booking site with deposits, security holds, ID/KYC screening, house-rules e-sign, airport transfers, and curated tours.',
      baseSector: 'salon',
      enabled: true,
      isBuiltIn: true,
      terminology: {
        entityLabel: 'Stay / Property',
        customerLabel: 'Guest',
        offeringLabel: 'Villa / Suite / Tour',
        resourceLabel: 'Property / Villa',
        invoiceLabel: 'Guest Folio',
        bookingLabel: 'Direct Reservation',
      },
      reservationConfig: {
        resourceLabel: 'Property / Villa',
        offeringLabel: 'Accommodation / Experience',
        guestLabel: 'Guest / Group',
        defaultDurationMinutes: 1440,
        defaultDepositPercent: 50,
        allowOverbooking: false,
        resources: [
          { name: 'The Octave — Full 6-Bed Villa', kind: 'Villa', capacity: 12, location: 'Main Estate · Pool & Terrace' },
          { name: 'The Metaphor — Serviced Residence', kind: 'Residence', capacity: 6, location: 'Central Block · Self-Catering' },
          { name: 'Executive En-Suite Apartment', kind: 'Apartment', capacity: 2, location: 'East Wing · Extended Stay' },
          { name: 'Poolside Event & Retreat Garden', kind: 'Venue', capacity: 30, location: 'Courtyard & Terrace' },
        ],
        offerings: [
          { name: 'Direct Villa Full-House Buyout', durationMinutes: 1440, priceZar: 8900, priceUgx: 2100000, depositPercent: 50, description: 'Exclusive multi-bedroom villa stay for families, retreats, or corporate groups.' },
          { name: 'Serviced Apartment (Nightly)', durationMinutes: 1440, priceZar: 1850, priceUgx: 420000, depositPercent: 50, description: 'Furnished self-catering suite with Wi-Fi, kitchen, and daily servicing.' },
          { name: 'Private Airport Transfer', durationMinutes: 60, priceZar: 650, priceUgx: 150000, depositPercent: 100, description: 'Meet-and-greet chauffeur pickup directly to your property.' },
          { name: 'Curated City & Safari Day Tour', durationMinutes: 480, priceZar: 1650, priceUgx: 380000, depositPercent: 30, description: 'Optional guided sightseeing or game drive booked direct with your stay.' },
        ],
      },
      billingConfig: {
        defaultCountry: 'ZA',
        taxLabel: 'VAT',
        invoicePrefix: 'LDG',
        paymentTermsDays: 1,
        lateFeeEnabled: false,
        catalog: [
          { sku: 'LDG-VLA-01', name: 'Full-House Luxury Villa (Per Night)', category: 'Villas', unitPriceZar: 8900, unitPriceUgx: 2100000, billingCycle: 'one_time', description: 'Whole-property booking for up to 12 guests.' },
          { sku: 'LDG-APT-NT', name: 'Serviced Apartment (Nightly)', category: 'Apartments', unitPriceZar: 1850, unitPriceUgx: 420000, billingCycle: 'one_time', description: 'Short-stay self-catering apartment.' },
          { sku: 'LDG-APT-MO', name: 'Extended-Stay Apartment (Monthly)', category: 'Extended Stay', unitPriceZar: 24500, unitPriceUgx: 5600000, billingCycle: 'monthly', taxExempt: true, description: 'Fully furnished corporate or relocation stay.' },
          { sku: 'LDG-DEP-01', name: 'Refundable Security & Key Deposit', category: 'Deposits', unitPriceZar: 2500, unitPriceUgx: 600000, billingCycle: 'one_time', taxExempt: true, description: 'Held prior to key handover and refunded after checkout inspection.' },
          { sku: 'LDG-TRF-01', name: 'Private Airport Transfer', category: 'Transfers', unitPriceZar: 650, unitPriceUgx: 150000, billingCycle: 'one_time', description: 'One-way private vehicle transfer.' },
          { sku: 'LDG-TUR-01', name: 'Curated Day Tour / Safari Add-on', category: 'Tours', unitPriceZar: 1650, unitPriceUgx: 380000, billingCycle: 'one_time', description: 'Per-guest sightseeing or safari excursion.' },
        ],
      },
      enabledModules: buildModulesSelection([
        'checklist', 'wizard', 'crm', 'intake', 'reservations', 'schedule', 'share', 'import',
        'invoices', 'billing_engine', 'embedded_finance', 'payables', 'rewards', 'docs', 'kyc', 'contracts',
        'card_studio', 'dam', 'portals', 'ai', 'site', 'integrations', 'setup', 'config_wizards', 'plans',
      ]),
      roles: [
        makeRole('owner', 'Hospitality Director / Owner', 'Owner', 'Controls properties, direct-booking rates, promo codes, deposits, website & payouts.', FULL_TABS, { homeTab: 'checklist' }),
        makeRole('manager', 'Lodge & Reservations Manager', 'Reservations', 'Coordinates direct & repeat bookings, extended stays, tours, supplier bills & calendar checks.', [
          'checklist', 'wizard', 'crm', 'intake', 'reservations', 'schedule', 'invoices', 'billing_engine', 'payables', 'rewards', 'docs', 'kyc', 'contracts', 'dam', 'portals', 'share', 'import', 'ai', 'site', 'integrations', 'config_wizards',
        ]),
        makeRole('clerk', 'Guest Concierge & Check-in', 'Concierge', 'Verifies guest IDs, collects deposits & transfers, logs check-ins & sends welcome packs.', [
          'wizard', 'crm', 'intake', 'reservations', 'schedule', 'invoices', 'billing_engine', 'rewards', 'share', 'docs', 'kyc', 'contracts', 'ai',
        ]),
        makeRole('staff', 'Housekeeping & Maintenance', 'Housekeeping', 'Tracks turnovers, full-house prep, maintenance logs & arrival notes.', [
          'wizard', 'reservations', 'schedule', 'docs', 'dam',
        ]),
      ],
      wizardSteps: [
        { id: 'ws_ldg_1', title: 'List villas, suites & extended-stay apartments', description: 'Set capacity, whole-house buyout options, and check-in rules per property.', targetTab: 'reservations', enabled: true, order: 1 },
        { id: 'ws_ldg_2', title: 'Set direct rates, deposits & tour/transfer add-ons', description: 'Create nightly, monthly corporate, security deposit, and upsell SKUs.', targetTab: 'billing_engine', enabled: true, order: 2 },
        { id: 'ws_ldg_3', title: 'Create repeat-guest direct discount codes', description: 'Reward returning guests with promo codes for booking direct on your site.', targetTab: 'rewards', enabled: true, order: 3 },
        { id: 'ws_ldg_4', title: 'Enable guest ID/KYC & e-signed house rules', description: 'Verify passports/IDs and collect indemnity consent before key release.', targetTab: 'kyc', enabled: true, order: 4 },
        { id: 'ws_ldg_5', title: 'Publish your direct-booking site & WhatsApp link', description: 'Share your branded link across social bios, Google profile & checkout cards.', targetTab: 'site', enabled: true, order: 5 },
      ],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'tpl_property_rental',
      slug: 'property-rental',
      name: 'Property Rental & Tenant Screening',
      category: 'property_rental',
      tagline: 'Tenant screening, digital leases, monthly rent collection & arrears',
      description:
        'Built for landlords, estate managers, and rental portfolios focused on fast tenant screening (ID/KYC, payslip & bank-statement OCR), e-signed leases, recurring monthly rent invoicing, deposits, utilities recovery, late fees, and arrears reminders.',
      baseSector: 'school',
      enabled: true,
      isBuiltIn: true,
      terminology: {
        entityLabel: 'Lease / Unit',
        customerLabel: 'Applicant / Tenant',
        offeringLabel: 'Unit',
        resourceLabel: 'Unit / Property',
        invoiceLabel: 'Rent Invoice',
        bookingLabel: 'Application',
      },
      reservationConfig: {
        resourceLabel: 'Unit / Property',
        offeringLabel: 'Unit',
        guestLabel: 'Applicant / Tenant',
        defaultDurationMinutes: 45,
        defaultDepositPercent: 100,
        allowOverbooking: false,
        resources: [
          { name: 'Studio 1A — City Block', kind: 'Unit', capacity: 2, location: 'Block A · 1st Floor' },
          { name: 'Apt 2B — 2-Bed Flat', kind: 'Unit', capacity: 4, location: 'Block B · 2nd Floor' },
          { name: 'Townhouse 4 — 3-Bed', kind: 'Unit', capacity: 6, location: 'Garden Court' },
        ],
        offerings: [
          { name: 'Studio 1A — 1-Bed Apartment', durationMinutes: 45, priceZar: 6500, priceUgx: 1200000, depositPercent: 100, description: 'Vacant 1-bed unit. Deposit held in interest-bearing trust account.' },
          { name: 'Apt 2B — 2-Bed Flat', durationMinutes: 45, priceZar: 9500, priceUgx: 1850000, depositPercent: 100, description: 'Vacant 2-bed unit. Deposit held in interest-bearing trust account.' },
          { name: 'Townhouse 4 — 3-Bed Garden Unit', durationMinutes: 45, priceZar: 13500, priceUgx: 2600000, depositPercent: 100, description: 'Vacant 3-bed unit. Deposit held in interest-bearing trust account.' },
        ],
      },
      billingConfig: {
        defaultCountry: 'ZA',
        taxLabel: 'VAT',
        invoicePrefix: 'RNT',
        paymentTermsDays: 5,
        lateFeeEnabled: true,
        catalog: [
          { sku: 'RNT-1B-MO', name: 'Monthly Rent (Studio / 1-Bed)', category: 'Rent', unitPriceZar: 6500, unitPriceUgx: 1200000, billingCycle: 'monthly', taxExempt: true, description: 'Recurring monthly residential rent.' },
          { sku: 'RNT-2B-MO', name: 'Monthly Rent (2-Bed Apartment)', category: 'Rent', unitPriceZar: 9500, unitPriceUgx: 1850000, billingCycle: 'monthly', taxExempt: true, description: 'Recurring monthly 2-bed unit rent.' },
          { sku: 'RNT-DEP-01', name: 'Security Deposit (1 Month — Trust Account)', category: 'Deposits', unitPriceZar: 9500, unitPriceUgx: 1850000, billingCycle: 'one_time', taxExempt: true, description: 'Refundable lease deposit earning interest for the tenant (7/14/21-day refund rules).' },
          { sku: 'RNT-UTL-MO', name: 'Water, Refuse & Utilities Recovery', category: 'Utilities', unitPriceZar: 650, unitPriceUgx: 150000, billingCycle: 'monthly', description: 'Monthly metered water, refuse, or levy recovery.' },
          { sku: 'RNT-SCR-01', name: 'Tenant Screening & Credit Check Fee', category: 'Screening', unitPriceZar: 250, unitPriceUgx: 60000, billingCycle: 'one_time', description: 'Charged only when unit is available & docs are complete. Reusable for 30 days.' },
        ],
      },
      enabledModules: buildModulesSelection([
        'checklist', 'wizard', 'crm', 'intake', 'reservations', 'schedule', 'share', 'import',
        'invoices', 'billing_engine', 'payables', 'docs', 'kyc', 'contracts', 'dam', 'portals',
        'ai', 'site', 'integrations', 'setup', 'config_wizards', 'plans',
      ]),
      roles: [
        makeRole('owner', 'Landlord / Portfolio Owner', 'Owner', 'Full control over units, screening approvals, leases, rent ledger & payouts.', FULL_TABS, { homeTab: 'checklist' }),
        makeRole('manager', 'Property Manager / Agent', 'Agent', 'Screens applicants, sends leases, collects rent, tracks arrears & approves repairs.', [
          'checklist', 'wizard', 'crm', 'intake', 'reservations', 'schedule', 'invoices', 'billing_engine', 'payables', 'docs', 'kyc', 'contracts', 'dam', 'portals', 'share', 'import', 'ai', 'site', 'integrations', 'config_wizards',
        ]),
        makeRole('clerk', 'Leasing & Collections Clerk', 'Collections', 'Processes applications, logs rent receipts, uploads payslips & chases arrears.', [
          'wizard', 'crm', 'intake', 'reservations', 'schedule', 'invoices', 'billing_engine', 'share', 'docs', 'kyc', 'contracts', 'ai',
        ]),
        makeRole('staff', 'Caretaker / Maintenance', 'Caretaker', 'Handles viewings, move-in inspections, meter photos & maintenance docs.', [
          'wizard', 'crm', 'reservations', 'schedule', 'docs', 'dam',
        ]),
      ],
      wizardSteps: [
        { id: 'ws_rnt_1', title: 'Add rental units & properties', description: 'List apartments, houses, studios, or commercial bays with occupancy details.', targetTab: 'reservations', enabled: true, order: 1 },
        { id: 'ws_rnt_2', title: 'Set monthly rent, deposits & late fees', description: 'Configure recurring rent plans, utility recoveries, and screening fees.', targetTab: 'invoices', enabled: true, order: 2 },
        { id: 'ws_rnt_3', title: 'Publish tenant application & intake form', description: 'Collect applicant details, employer references & move-in dates online.', targetTab: 'intake', enabled: true, order: 3 },
        { id: 'ws_rnt_4', title: 'Enable ID/KYC screening & payslip OCR', description: 'Run identity checks and scan IDs, payslips, and 3-month bank statements.', targetTab: 'kyc', enabled: true, order: 4 },
        { id: 'ws_rnt_5', title: 'Send digital leases & rent reminders', description: 'Issue e-sign lease agreements and schedule arrears follow-ups.', targetTab: 'contracts', enabled: true, order: 5 },
      ],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'tpl_ngo_nonprofit',
      slug: 'ngo-nonprofit',
      name: 'NGO & Non-Profit',
      category: 'ngo',
      tagline: 'Donors, grant pledges, programs & compliance docs',
      description:
        'Designed for charities, foundations, and community NGOs managing donor CRM, tax-exempt pledges, grant expenses, signed beneficiary consent packs, and board/impact reporting.',
      baseSector: 'school',
      enabled: true,
      isBuiltIn: true,
      terminology: {
        entityLabel: 'Program / Beneficiary',
        customerLabel: 'Donor / Partner',
        offeringLabel: 'Pledge / Grant Tier',
        resourceLabel: 'Field Team / Venue',
        invoiceLabel: 'Pledge Receipt',
        bookingLabel: 'Session / Workshop',
      },
      reservationConfig: {
        resourceLabel: 'Venue / Coordinator',
        offeringLabel: 'Workshop / Visit',
        guestLabel: 'Beneficiary / Partner',
        defaultDurationMinutes: 120,
        defaultDepositPercent: 0,
        allowOverbooking: true,
        resources: [
          { name: 'Community Training Hall', kind: 'Hall', capacity: 80, location: 'Main Centre' },
          { name: 'Mobile Outreach Team', kind: 'Team', capacity: 25, location: 'District Field' },
        ],
        offerings: [
          { name: 'Donor Site Visit', durationMinutes: 90, priceZar: 0, priceUgx: 0, depositPercent: 0, description: 'Hosted walkthrough with program lead.' },
          { name: 'Community Skills Workshop', durationMinutes: 180, priceZar: 0, priceUgx: 0, depositPercent: 0, description: 'Open registration training session.' },
        ],
      },
      billingConfig: {
        defaultCountry: 'UG',
        taxLabel: 'Tax-Exempt',
        invoicePrefix: 'DON',
        paymentTermsDays: 30,
        lateFeeEnabled: false,
        catalog: [
          { sku: 'NGO-DON-MO', name: 'Monthly Impact Supporter', category: 'Donations', unitPriceZar: 350, unitPriceUgx: 85000, billingCycle: 'monthly', taxExempt: true, description: 'Recurring monthly community pledge.' },
          { sku: 'NGO-GRT-01', name: 'Program Sponsorship Pack', category: 'Grants', unitPriceZar: 5000, unitPriceUgx: 1200000, billingCycle: 'one_time', taxExempt: true, description: 'Sponsor one full beneficiary cohort.' },
          { sku: 'NGO-EVN-01', name: 'Fundraiser Table / Ticket', category: 'Fundraising', unitPriceZar: 1200, unitPriceUgx: 280000, billingCycle: 'one_time', taxExempt: true, description: 'Annual gala seat supporting youth programs.' },
        ],
      },
      enabledModules: buildModulesSelection([
        'checklist', 'wizard', 'crm', 'intake', 'reservations', 'share', 'import',
        'invoices', 'billing_engine', 'embedded_finance', 'payables', 'docs', 'kyc', 'contracts', 'dam', 'portals',
        'ai', 'site', 'integrations', 'setup', 'config_wizards', 'plans', 'pitch',
      ]),
      roles: [
        makeRole('owner', 'Executive Director', 'Director', 'Full oversight of donors, grants, compliance, board decks & site.', FULL_TABS, { homeTab: 'checklist' }),
        makeRole('manager', 'Program & Grants Manager', 'Grants Mgr', 'Tracks grant budgets, supplier bills, approvals & donor pledges.', [
          'checklist', 'wizard', 'crm', 'intake', 'invoices', 'billing_engine', 'payables', 'reservations', 'docs', 'contracts', 'dam', 'portals', 'import', 'share', 'ai', 'pitch', 'config_wizards',
        ]),
        makeRole('clerk', 'Donor Relations Officer', 'Donor Desk', 'Logs pledges, issues tax receipts & manages volunteer intake.', [
          'wizard', 'crm', 'intake', 'invoices', 'billing_engine', 'reservations', 'share', 'docs', 'contracts', 'ai',
        ]),
        makeRole('staff', 'Field Officer / Volunteer', 'Field Team', 'Captures beneficiary intake & views SOPs and consent packs.', [
          'wizard', 'crm', 'intake', 'reservations', 'docs', 'dam',
        ]),
      ],
      wizardSteps: [
        { id: 'ws_ngo_1', title: 'Add donation tiers & grant lines', description: 'Configure tax-exempt pledges and recurring supporters.', targetTab: 'billing_engine', enabled: true, order: 1 },
        { id: 'ws_ngo_2', title: 'Publish beneficiary / volunteer intake form', description: 'Capture consent and regional compliance fields.', targetTab: 'intake', enabled: true, order: 2 },
        { id: 'ws_ngo_3', title: 'Upload compliance & board SOP vault', description: 'Store registrations, audited reports & donor MOUs.', targetTab: 'dam', enabled: true, order: 3 },
        { id: 'ws_ngo_4', title: 'Enable partner bill approvals', description: 'Require director approval on grant disbursements.', targetTab: 'payables', enabled: true, order: 4 },
      ],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'tpl_association_mgmt',
      slug: 'association-management',
      name: 'Association Management',
      category: 'ngo',
      tagline: 'Member dues, chapters, AGM tickets, certificates & direct bank settlement',
      description:
        'Built for professional bodies, alumni networks, trade chambers, and clubs collecting annual dues, running AGMs and CPD workshops, issuing verifiable digital certificates, and settling payments directly into the association account with 0% middleman fees.',
      baseSector: 'salon',
      enabled: true,
      isBuiltIn: true,
      terminology: {
        entityLabel: 'Member / Chapter',
        customerLabel: 'Member',
        offeringLabel: 'Membership / Event',
        resourceLabel: 'Chapter / Hall',
        invoiceLabel: 'Dues Invoice',
        bookingLabel: 'Renewal / Registration',
      },
      reservationConfig: {
        resourceLabel: 'Chapter / Hall',
        offeringLabel: 'Membership / Event',
        guestLabel: 'Member',
        defaultDurationMinutes: 120,
        defaultDepositPercent: 100,
        allowOverbooking: false,
        resources: [
          { name: 'National Secretariat', kind: 'Chapter', capacity: 500, location: 'Head Office' },
          { name: 'AGM Plenary Hall', kind: 'Hall', capacity: 300, location: 'Main Venue' },
          { name: 'CPD Training Room', kind: 'Room', capacity: 60, location: 'Boardroom' },
        ],
        offerings: [
          { name: 'Annual Chartered Membership', durationMinutes: 60, priceZar: 2400, priceUgx: 520000, depositPercent: 100, description: 'Full voting membership with digital certificate — 0% middleman fee.' },
          { name: 'Associate Membership', durationMinutes: 60, priceZar: 1200, priceUgx: 260000, depositPercent: 100, description: 'Directory listing, newsletters & chapter access.' },
          { name: 'AGM & Networking Pass', durationMinutes: 300, priceZar: 450, priceUgx: 95000, depositPercent: 100, description: 'QR check-in pass, AGM voting pack & catering.' },
        ],
      },
      billingConfig: {
        defaultCountry: 'ZA',
        taxLabel: 'VAT',
        invoicePrefix: 'ASC',
        paymentTermsDays: 14,
        lateFeeEnabled: false,
        catalog: [
          { sku: 'ASC-MEM-IND', name: 'Associate Membership (Annual)', category: 'Membership', unitPriceZar: 1200, unitPriceUgx: 260000, billingCycle: 'annual', taxExempt: true, description: 'Direct bank or card settlement.' },
          { sku: 'ASC-MEM-CHR', name: 'Chartered Membership (Annual)', category: 'Membership', unitPriceZar: 2400, unitPriceUgx: 520000, billingCycle: 'annual', taxExempt: true, description: 'Includes voting rights & digital badge.' },
          { sku: 'ASC-MEM-CRP', name: 'Corporate Chapter Partner', category: 'Membership', unitPriceZar: 9500, unitPriceUgx: 2100000, billingCycle: 'annual', taxExempt: true, description: 'Up to 10 staff seats & AGM table.' },
          { sku: 'ASC-AGM-01', name: 'AGM & Networking Ticket', category: 'Events', unitPriceZar: 450, unitPriceUgx: 95000, billingCycle: 'one_time', description: 'QR pass settled straight to association.' },
        ],
      },
      enabledModules: buildModulesSelection([
        'checklist', 'wizard', 'crm', 'intake', 'memberships', 'reservations', 'schedule', 'share', 'import',
        'invoices', 'accounting', 'billing_engine', 'embedded_finance', 'payables', 'rewards', 'docs', 'kyc',
        'contracts', 'card_studio', 'dam', 'portals', 'ai', 'site', 'integrations', 'setup', 'config_wizards', 'plans',
      ]),
      roles: [
        makeRole('owner', 'Secretary General', 'Sec Gen', 'Full control over chapters, dues, AGMs, governance & direct payouts.', FULL_TABS, { homeTab: 'checklist' }),
        makeRole('manager', 'Membership & Finance Manager', 'Finance Mgr', 'Manages renewals, member approvals, dues ledger & AGM bills.', [
          'checklist', 'wizard', 'crm', 'intake', 'memberships', 'reservations', 'invoices', 'accounting', 'billing_engine', 'payables', 'docs', 'contracts', 'card_studio', 'dam', 'portals', 'share', 'import', 'site', 'integrations', 'config_wizards',
        ]),
        makeRole('clerk', 'Membership Desk', 'Member Desk', 'Checks in AGM attendees, approves applications & issues certificates.', [
          'wizard', 'crm', 'intake', 'memberships', 'reservations', 'billing_engine', 'card_studio', 'share', 'docs',
        ]),
        makeRole('staff', 'Chapter Coordinator', 'Coordinator', 'Views chapter directory, events & SOP vault.', [
          'wizard', 'crm', 'memberships', 'reservations', 'docs', 'dam',
        ]),
      ],
      wizardSteps: [
        { id: 'ws_asc_1', title: 'Set membership tiers & renewal cycles', description: 'Configure Associate, Chartered & Corporate annual dues.', targetTab: 'memberships', enabled: true, order: 1 },
        { id: 'ws_asc_2', title: 'Connect direct bank or card rails', description: 'Collect dues directly with 0% middleman commission.', targetTab: 'setup', enabled: true, order: 2 },
        { id: 'ws_asc_3', title: 'Publish member application & AGM form', description: 'Capture chapter, ID verification & consent online.', targetTab: 'intake', enabled: true, order: 3 },
        { id: 'ws_asc_4', title: 'Issue digital member cards & certificates', description: 'Send verifiable QR badges automatically after payment.', targetTab: 'card_studio', enabled: true, order: 4 },
      ],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'tpl_events_ticketing',
      slug: 'events-ticketing',
      name: 'Events & Ticketing',
      category: 'events_ticketing',
      tagline: 'Venues, ticket tiers, sponsors & QR check-in passes',
      description:
        'Tailored for concerts, conferences, festivals, and workshops selling Early Bird/GA/VIP tickets, managing vendor invoices, sponsor contracts, and QR check-in passes.',
      baseSector: 'salon',
      enabled: true,
      isBuiltIn: true,
      terminology: {
        entityLabel: 'Event / Session',
        customerLabel: 'Attendee / Sponsor',
        offeringLabel: 'Ticket Tier',
        resourceLabel: 'Venue / Stage',
        invoiceLabel: 'Ticket Order',
        bookingLabel: 'Pass / Seat',
      },
      reservationConfig: {
        resourceLabel: 'Venue / Stage',
        offeringLabel: 'Ticket Session',
        guestLabel: 'Attendee',
        defaultDurationMinutes: 180,
        defaultDepositPercent: 100,
        allowOverbooking: false,
        resources: [
          { name: 'Main Auditorium / Stage', kind: 'Venue', capacity: 500, location: 'Hall A' },
          { name: 'VIP Networking Lounge', kind: 'Lounge', capacity: 80, location: 'Mezzanine' },
          { name: 'Exhibitor Booth Bay', kind: 'Booth', capacity: 25, location: 'Foyer' },
        ],
        offerings: [
          { name: 'General Admission Pass', durationMinutes: 360, priceZar: 250, priceUgx: 55000, depositPercent: 100, description: 'Full-day access to main stage sessions.' },
          { name: 'VIP All-Access Ticket', durationMinutes: 360, priceZar: 950, priceUgx: 220000, depositPercent: 100, description: 'Front-row seating, lounge & catering.' },
          { name: 'Exhibitor Booth Booking', durationMinutes: 480, priceZar: 3500, priceUgx: 850000, depositPercent: 50, description: '3x3m vendor stall with power point.' },
        ],
      },
      billingConfig: {
        defaultCountry: 'ZA',
        taxLabel: 'VAT',
        invoicePrefix: 'TKT',
        paymentTermsDays: 1,
        lateFeeEnabled: false,
        catalog: [
          { sku: 'EVT-EB-01', name: 'Early Bird Ticket', category: 'Tickets', unitPriceZar: 180, unitPriceUgx: 40000, billingCycle: 'one_time', description: 'Limited discounted entry pass.' },
          { sku: 'EVT-GA-01', name: 'General Admission Ticket', category: 'Tickets', unitPriceZar: 290, unitPriceUgx: 65000, billingCycle: 'one_time', description: 'Standard single-day event entry.' },
          { sku: 'EVT-VIP-01', name: 'VIP Hospitality Pass', category: 'Tickets', unitPriceZar: 1100, unitPriceUgx: 250000, billingCycle: 'one_time', description: 'Priority entry, lounge & dinner.' },
          { sku: 'EVT-SPN-GLD', name: 'Gold Sponsor Package', category: 'Sponsorship', unitPriceZar: 15000, unitPriceUgx: 3600000, billingCycle: 'one_time', description: 'Stage branding, booth & 10 VIP passes.' },
        ],
      },
      enabledModules: buildModulesSelection([
        'checklist', 'wizard', 'crm', 'intake', 'reservations', 'schedule', 'share', 'import',
        'billing_engine', 'embedded_finance', 'payables', 'rewards', 'docs', 'kyc', 'contracts', 'dam', 'portals',
        'ai', 'site', 'integrations', 'setup', 'config_wizards', 'plans', 'pitch',
      ]),
      roles: [
        makeRole('owner', 'Event Producer', 'Producer', 'Full control over venues, ticket tiers, sponsors, payouts & site.', FULL_TABS, { homeTab: 'checklist' }),
        makeRole('manager', 'Ticketing Manager', 'Ticketing', 'Manages capacity, promo codes, sponsor billing & vendor AP.', [
          'checklist', 'wizard', 'crm', 'intake', 'reservations', 'schedule', 'billing_engine', 'payables', 'rewards', 'share', 'import', 'docs', 'contracts', 'dam', 'site', 'integrations', 'config_wizards',
        ]),
        makeRole('clerk', 'Box Office & Check-in', 'Box Office', 'Issues walk-in tickets, validates QR passes & redeems vouchers.', [
          'wizard', 'crm', 'intake', 'reservations', 'schedule', 'rewards', 'share', 'docs',
        ]),
        makeRole('staff', 'Event Crew / Usher', 'Crew', 'Checks guest lists, schedules & venue safety docs.', [
          'wizard', 'reservations', 'schedule', 'docs',
        ]),
      ],
      wizardSteps: [
        { id: 'ws_evt_1', title: 'Add venues, stages & capacity limits', description: 'Prevent overselling with exact seat/booth caps.', targetTab: 'reservations', enabled: true, order: 1 },
        { id: 'ws_evt_2', title: 'Configure ticket tiers & promo codes', description: 'Create Early Bird, GA, VIP & sponsor packages.', targetTab: 'rewards', enabled: true, order: 2 },
        { id: 'ws_evt_3', title: 'Generate QR posters & registration links', description: 'Share mobile tickets and WhatsApp pass links.', targetTab: 'share', enabled: true, order: 3 },
        { id: 'ws_evt_4', title: 'Sync tickets to WooCommerce checkout', description: 'Sell passes directly online with instant callbacks.', targetTab: 'integrations', enabled: true, order: 4 },
      ],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'tpl_conventions_summits',
      slug: 'conventions-summits',
      name: 'Events, Conventions & Summits',
      category: 'conventions',
      tagline: 'International conventions, delegate passes, gala banquets, sponsors & awards',
      description:
        'Built for multi-chapter networks, associations, and cultural/heritage summits hosting annual conventions, delegate & VIP registrations, gala banquets, awards nights, exhibitor pavilions, sponsor MOUs, lanyard badges, certificates, and international guest coordination.',
      baseSector: 'salon',
      enabled: true,
      isBuiltIn: true,
      terminology: {
        entityLabel: 'Delegation / Session',
        customerLabel: 'Delegate / VIP',
        offeringLabel: 'Pass / Package',
        resourceLabel: 'Hall / Pavilion',
        invoiceLabel: 'Registration Invoice',
        bookingLabel: 'Registration / Table',
      },
      reservationConfig: {
        resourceLabel: 'Hall / Pavilion',
        offeringLabel: 'Convention Track / Event',
        guestLabel: 'Delegate',
        defaultDurationMinutes: 480,
        defaultDepositPercent: 50,
        allowOverbooking: false,
        resources: [
          { name: 'Main Plenary Hall', kind: 'Hall', capacity: 600, location: 'Convention Centre' },
          { name: 'Gala Banquet & Awards Ballroom', kind: 'Ballroom', capacity: 350, location: 'East Wing' },
          { name: 'VIP & Dignitary Lounge', kind: 'Lounge', capacity: 80, location: 'Protocol Suite' },
          { name: 'Cultural & Exhibitor Pavilion', kind: 'Pavilion', capacity: 40, location: 'Atrium' },
        ],
        offerings: [
          { name: 'Full Convention Delegate Pass', durationMinutes: 1440, priceZar: 1850, priceUgx: 420000, depositPercent: 50, description: 'Multi-day plenary sessions, breakout forums & delegate pack.' },
          { name: 'VIP / Dignitary & Gala Pass', durationMinutes: 1440, priceZar: 4500, priceUgx: 1050000, depositPercent: 100, description: 'Priority plenary seating, VIP lounge & Royal/Awards Gala dinner.' },
          { name: 'Gala Banquet Table (10 Seats)', durationMinutes: 300, priceZar: 16500, priceUgx: 3800000, depositPercent: 50, description: 'Reserved corporate or delegation table of 10 with stage recognition.' },
          { name: 'Exhibitor / Heritage Stand', durationMinutes: 1440, priceZar: 5500, priceUgx: 1250000, depositPercent: 50, description: '3x3m exhibition pavilion stand for partners and chapters.' },
        ],
      },
      billingConfig: {
        defaultCountry: 'UG',
        taxLabel: 'VAT',
        invoicePrefix: 'CNV',
        paymentTermsDays: 7,
        lateFeeEnabled: false,
        catalog: [
          { sku: 'CNV-DEL-EB', name: 'Early Bird Delegate Pass', category: 'Passes', unitPriceZar: 1400, unitPriceUgx: 320000, billingCycle: 'one_time', description: 'Discounted multi-day convention access.' },
          { sku: 'CNV-DEL-STD', name: 'Standard Delegate Pass', category: 'Passes', unitPriceZar: 1850, unitPriceUgx: 420000, billingCycle: 'one_time', description: 'Full summit access, materials & lunches.' },
          { sku: 'CNV-VIP-01', name: 'VIP / Dignitary All-Access Pass', category: 'Passes', unitPriceZar: 4500, unitPriceUgx: 1050000, billingCycle: 'one_time', description: 'Protocol seating, lounge & Awards Banquet.' },
          { sku: 'CNV-GAL-TBL', name: 'Awards Gala Table (10 Guests)', category: 'Banquet', unitPriceZar: 16500, unitPriceUgx: 3800000, billingCycle: 'one_time', description: 'Hosted dinner table for chapter or sponsor.' },
          { sku: 'CNV-SPN-GLD', name: 'Gold Summit Partner Package', category: 'Sponsorship', unitPriceZar: 28000, unitPriceUgx: 6500000, billingCycle: 'one_time', description: 'Stage branding, pavilion stand, keynote slot & 10 VIP seats.' },
          { sku: 'CNV-MEM-ANN', name: 'Annual Chapter Membership', category: 'Membership', unitPriceZar: 950, unitPriceUgx: 220000, billingCycle: 'annual', taxExempt: true, description: 'Global network membership & member directory listing.' },
        ],
      },
      enabledModules: buildModulesSelection([
        'checklist', 'wizard', 'crm', 'intake', 'reservations', 'schedule', 'share', 'import',
        'invoices', 'billing_engine', 'embedded_finance', 'payables', 'rewards', 'docs', 'kyc', 'contracts',
        'card_studio', 'dam', 'portals', 'ai', 'site', 'integrations', 'setup', 'config_wizards', 'plans', 'pitch',
      ]),
      roles: [
        makeRole('owner', 'Convention Director', 'Director', 'Full control over summit program, global chapters, VIP protocol, sponsors, site & payouts.', FULL_TABS, { homeTab: 'checklist' }),
        makeRole('manager', 'Summit & Protocol Manager', 'Protocol', 'Manages halls, delegate tables, sponsor MOUs, partner invoices, budgets & badges.', [
          'checklist', 'wizard', 'crm', 'intake', 'reservations', 'schedule', 'invoices', 'billing_engine', 'payables', 'rewards', 'docs', 'kyc', 'contracts', 'card_studio', 'dam', 'portals', 'share', 'import', 'ai', 'site', 'integrations', 'pitch', 'config_wizards',
        ]),
        makeRole('clerk', 'Registration & Hospitality Desk', 'Registration', 'Checks in delegates, scans QR badges, logs group tables & issues receipts.', [
          'wizard', 'crm', 'intake', 'reservations', 'schedule', 'invoices', 'billing_engine', 'rewards', 'share', 'docs', 'kyc', 'card_studio', 'ai',
        ]),
        makeRole('staff', 'Delegation Liaison / Crew', 'Liaison', 'Views daily program schedules, VIP arrival lists, seating & safety docs.', [
          'wizard', 'crm', 'reservations', 'schedule', 'card_studio', 'docs', 'dam',
        ]),
      ],
      wizardSteps: [
        { id: 'ws_cnv_1', title: 'Configure halls, tracks & seating caps', description: 'Set capacity for plenary halls, gala banquets, VIP lounges & pavilions.', targetTab: 'reservations', enabled: true, order: 1 },
        { id: 'ws_cnv_2', title: 'Set delegate passes, tables & sponsor tiers', description: 'Add Early Bird, VIP, gala table, exhibitor & membership packages.', targetTab: 'billing_engine', enabled: true, order: 2 },
        { id: 'ws_cnv_3', title: 'Publish delegate registration & passport form', description: 'Collect country/chapter, dietary needs, travel dates & ID/passport uploads.', targetTab: 'intake', enabled: true, order: 3 },
        { id: 'ws_cnv_4', title: 'Design QR lanyard badges & certificates', description: 'Issue verifiable delegate ID badges, e-tickets & attendance certificates.', targetTab: 'card_studio', enabled: true, order: 4 },
        { id: 'ws_cnv_5', title: 'Issue sponsor MOUs & launch convention site', description: 'Send e-sign partner agreements and share your summit pitch deck & microsite.', targetTab: 'contracts', enabled: true, order: 5 },
      ],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'tpl_school_default',
      slug: 'school-education',
      name: 'School & Crèche',
      category: 'education',
      tagline: 'Admissions, termly tuition, parent portal & Moodle events',
      description:
        'Ready-made education setup for admissions, termly tuition, fee reminders, POPIA/DPPA compliance docs, and optional Moodle/n8n events without duplicate accounting.',
      baseSector: 'school',
      enabled: true,
      isBuiltIn: true,
      terminology: {
        entityLabel: 'Learner',
        customerLabel: 'Guardian',
        offeringLabel: 'Fee Plan',
        resourceLabel: 'Classroom / Hall',
        invoiceLabel: 'Fee Invoice',
        bookingLabel: 'Campus Tour',
      },
      reservationConfig: {
        resourceLabel: 'Room / Venue',
        offeringLabel: 'Session',
        guestLabel: 'Family / Guest',
        defaultDurationMinutes: 45,
        defaultDepositPercent: 0,
        allowOverbooking: false,
        resources: [
          { name: 'Admissions Office', kind: 'Room', capacity: 6, location: 'Admin Block' },
          { name: 'School Hall', kind: 'Hall', capacity: 120, location: 'Main Campus' },
        ],
        offerings: [
          { name: 'Admissions Campus Tour', durationMinutes: 45, priceZar: 0, priceUgx: 0, depositPercent: 0, description: 'Guided tour with admissions clerk.' },
          { name: 'Community Hall Hire', durationMinutes: 180, priceZar: 1500, priceUgx: 350000, depositPercent: 50, description: 'Half-day event hire.' },
        ],
      },
      billingConfig: {
        defaultCountry: 'ZA',
        taxLabel: 'Tax-Exempt',
        invoicePrefix: 'INV',
        paymentTermsDays: 14,
        lateFeeEnabled: false,
        catalog: [
          { sku: 'SCH-TUI-01', name: 'Term Tuition (Day)', category: 'Tuition', unitPriceZar: 2800, unitPriceUgx: 550000, billingCycle: 'termly', taxExempt: true },
          { sku: 'SCH-UNI-01', name: 'School Uniform Pack', category: 'Uniforms', unitPriceZar: 680, unitPriceUgx: 95000, billingCycle: 'one_time', taxExempt: false },
        ],
      },
      enabledModules: buildModulesSelection([
        'checklist', 'wizard', 'crm', 'attendance', 'intake', 'reservations', 'share', 'import',
        'invoices', 'billing_engine', 'embedded_finance', 'payables', 'rewards', 'docs', 'kyc', 'contracts', 'dam', 'portals',
        'ai', 'site', 'integrations', 'setup', 'config_wizards', 'plans', 'pitch', 'devdocs',
      ]),
      roles: [
        makeRole('owner', 'Owner / Principal', 'Owner', 'Full access to enrolments, fees, approvals, docs, website & plans.', FULL_TABS, { homeTab: 'checklist' }),
        makeRole('manager', 'Bursar / Admin Manager', 'Bursar', 'Manages learners, invoicing, supplier bills, approvals & contracts.', [
          'checklist', 'wizard', 'intake', 'crm', 'attendance', 'invoices', 'billing_engine', 'rewards', 'payables', 'reservations', 'portals', 'import', 'share', 'docs', 'contracts', 'dam', 'ai', 'site', 'integrations', 'setup', 'config_wizards',
        ]),
        makeRole('clerk', 'Admissions Clerk', 'Clerk', 'Captures enquiries, issues invoices, logs receipts & scans paperwork.', [
          'wizard', 'intake', 'crm', 'attendance', 'invoices', 'rewards', 'payables', 'reservations', 'share', 'docs', 'contracts', 'dam', 'ai',
        ]),
        makeRole('staff', 'Teacher / Staff', 'Staff', 'Focused view for class records, enquiries, bookings & approved docs.', [
          'wizard', 'intake', 'crm', 'attendance', 'reservations', 'docs', 'dam',
        ]),
      ],
      wizardSteps: [
        { id: 'ws_sch_1', title: 'Set grades, classes & term dates', description: 'Structure your academic intake and fee cycles.', targetTab: 'setup', enabled: true, order: 1 },
        { id: 'ws_sch_2', title: 'Configure tuition & uniform items', description: 'Build fee plans and recurring term invoices.', targetTab: 'invoices', enabled: true, order: 2 },
        { id: 'ws_sch_3', title: 'Claim subdomain, embed or custom domain', description: 'Launch free subdomain, connect school DNS, or embed in WordPress.', targetTab: 'site', enabled: true, order: 3 },
        { id: 'ws_sch_4', title: 'Share enrolment link & connect events', description: 'Publish QR posters and optional Moodle/n8n webhooks.', targetTab: 'integrations', enabled: true, order: 4 },
      ],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'tpl_salon_default',
      slug: 'salon-beauty',
      name: 'Hair & Beauty Salon',
      category: 'beauty',
      tagline: 'Appointments, chair rentals, deposits & Canva-ready pages',
      description:
        'Ready-made salon setup with floor diary, stylist chair rent, Canva graphics, WhatsApp booking links, and Shopify/WooCommerce checkout embeds.',
      baseSector: 'salon',
      enabled: true,
      isBuiltIn: true,
      terminology: {
        entityLabel: 'Appointment',
        customerLabel: 'Client',
        offeringLabel: 'Service',
        resourceLabel: 'Chair / Room',
        invoiceLabel: 'Receipt / Folio',
        bookingLabel: 'Booking',
      },
      reservationConfig: {
        resourceLabel: 'Chair / Room',
        offeringLabel: 'Service',
        guestLabel: 'Client',
        defaultDurationMinutes: 90,
        defaultDepositPercent: 25,
        allowOverbooking: false,
        resources: [
          { name: 'Chair 1 — Main Floor', kind: 'Chair', capacity: 1, location: 'Main Floor' },
          { name: 'Chair 2 — Braiding Bay', kind: 'Chair', capacity: 1, location: 'Braiding Bay' },
        ],
        offerings: [
          { name: 'Silk Press & Trim', durationMinutes: 90, priceZar: 450, priceUgx: 90000, depositPercent: 25, description: 'Wash, blow-out, press & trim.' },
          { name: 'Knotless Braids', durationMinutes: 180, priceZar: 950, priceUgx: 150000, depositPercent: 25, description: 'Medium waist-length braids.' },
        ],
      },
      billingConfig: {
        defaultCountry: 'ZA',
        taxLabel: 'VAT',
        invoicePrefix: 'SAL',
        paymentTermsDays: 1,
        lateFeeEnabled: false,
        catalog: [
          { sku: 'SAL-BR01', name: 'Knotless Braids', category: 'Services', unitPriceZar: 950, unitPriceUgx: 150000, billingCycle: 'one_time' },
          { sku: 'SAL-CH01', name: 'Chair Rental (Monthly)', category: 'Rentals', unitPriceZar: 4800, unitPriceUgx: 900000, billingCycle: 'monthly' },
        ],
      },
      enabledModules: buildModulesSelection([
        'checklist', 'wizard', 'crm', 'intake', 'schedule', 'reservations', 'chairs', 'share', 'import',
        'billing_engine', 'embedded_finance', 'payables', 'rewards', 'docs', 'kyc', 'contracts', 'dam', 'portals',
        'ai', 'site', 'integrations', 'setup', 'config_wizards', 'plans', 'pitch', 'devdocs',
      ]),
      roles: [
        makeRole('owner', 'Salon Owner', 'Owner', 'Full access to bookings, chair rent, commissions, bills & site.', FULL_TABS, { homeTab: 'checklist' }),
        makeRole('manager', 'Salon Manager', 'Manager', 'Runs the floor diary, services, chair renters & promotions.', [
          'checklist', 'wizard', 'intake', 'crm', 'schedule', 'reservations', 'chairs', 'billing_engine', 'rewards', 'payables', 'portals', 'import', 'share', 'docs', 'contracts', 'dam', 'ai', 'site', 'integrations', 'setup', 'config_wizards',
        ]),
        makeRole('clerk', 'Front Desk / Reception', 'Reception', 'Books clients, tracks deposits, vouchers & waivers.', [
          'wizard', 'intake', 'crm', 'schedule', 'reservations', 'rewards', 'payables', 'share', 'docs', 'contracts', 'dam', 'ai',
        ]),
        makeRole('staff', 'Stylist / Chair Renter', 'Stylist', 'Own diary, own clients, chair details & consent slips.', [
          'wizard', 'intake', 'crm', 'schedule', 'chairs', 'docs', 'dam',
        ]),
      ],
      wizardSteps: [
        { id: 'ws_sal_1', title: 'Add services, prices & deposits', description: 'Configure durations and booking deposit percentages.', targetTab: 'setup', enabled: true, order: 1 },
        { id: 'ws_sal_2', title: 'Assign stylists & rental chairs', description: 'Set commissions, chair rents & working days.', targetTab: 'chairs', enabled: true, order: 2 },
        { id: 'ws_sal_3', title: 'Drop in Canva art & pick domain', description: 'Go live on a free subdomain or connect your custom domain.', targetTab: 'site', enabled: true, order: 3 },
        { id: 'ws_sal_4', title: 'Embed on Shopify/WordPress & share', description: 'Paste one snippet or share your QR booking link on WhatsApp.', targetTab: 'share', enabled: true, order: 4 },
      ],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'tpl_cleaning_services',
      slug: 'cleaning-services',
      name: 'Cleaning Services',
      category: 'cleaning',
      tagline: 'Home-size pricing, 50% deposits, recurring visits & cleaner checklists',
      description:
        'Built for residential & commercial cleaning teams managing Bachelor to 5+ bedroom price matrices, extras, external windows, 10% own-supplies discounts, 4-week recurring plans, team slot caps, client CRM, and enforced room-by-room job checklists.',
      baseSector: 'salon',
      enabled: true,
      isBuiltIn: true,
      terminology: {
        entityLabel: 'Cleaning Job',
        customerLabel: 'Client',
        offeringLabel: 'Clean / Plan',
        resourceLabel: 'Team / Cleaner',
        invoiceLabel: 'Booking Invoice',
        bookingLabel: 'Clean',
      },
      reservationConfig: {
        resourceLabel: 'Team / Cleaner',
        offeringLabel: 'Clean / Plan',
        guestLabel: 'Client',
        defaultDurationMinutes: 120,
        defaultDepositPercent: 50,
        allowOverbooking: false,
        resources: [
          { name: 'Cleaning Team A', kind: 'Team', capacity: 1, location: 'Mobile Crew' },
          { name: 'Cleaning Team B', kind: 'Team', capacity: 1, location: 'Mobile Crew' },
        ],
        offerings: [
          { name: 'Spring cleaning (2 bedrooms)', durationMinutes: 120, priceZar: 850, priceUgx: 190000, depositPercent: 50, description: 'Full-home spring clean with checklist.' },
          { name: 'Deep cleaning (2 bedrooms)', durationMinutes: 180, priceZar: 2000, priceUgx: 450000, depositPercent: 50, description: 'Intensive deep clean for kitchens, baths & floors.' },
          { name: 'Move in / Move out (2 bedrooms)', durationMinutes: 180, priceZar: 2000, priceUgx: 450000, depositPercent: 50, description: 'Empty-home handover clean.' },
          { name: 'Monthly plan (1 visit/week · 2 bed)', durationMinutes: 120, priceZar: 1200, priceUgx: 270000, depositPercent: 50, description: '4 visits over 4 weeks.' },
        ],
      },
      billingConfig: {
        defaultCountry: 'ZA',
        taxLabel: 'VAT',
        invoicePrefix: 'CLN',
        paymentTermsDays: 1,
        lateFeeEnabled: false,
        catalog: [
          { sku: 'CLN-SPR-2B', name: 'Spring cleaning (2 bedrooms)', category: 'Cleans', unitPriceZar: 850, unitPriceUgx: 190000, billingCycle: 'one_time', description: '50% deposit secures booking.' },
          { sku: 'CLN-DEP-2B', name: 'Deep cleaning (2 bedrooms)', category: 'Cleans', unitPriceZar: 2000, unitPriceUgx: 450000, billingCycle: 'one_time', description: 'Heavy-duty kitchen, bath & living areas.' },
          { sku: 'CLN-MVO-2B', name: 'Move out clean (2 bedrooms)', category: 'Cleans', unitPriceZar: 2000, unitPriceUgx: 450000, billingCycle: 'one_time', description: 'End-of-lease inspection clean.' },
          { sku: 'CLN-MON-1W', name: 'Monthly plan (1 visit a week · 2 bed)', category: 'Monthly Plans', unitPriceZar: 1200, unitPriceUgx: 270000, billingCycle: 'monthly', description: '4 recurring visits over 4 weeks.' },
          { sku: 'CLN-EXT-OVN', name: 'Oven cleaning add-on', category: 'Extras', unitPriceZar: 150, unitPriceUgx: 35000, billingCycle: 'one_time' },
          { sku: 'CLN-EXT-WIN', name: 'External windows (2 bedrooms)', category: 'Extras', unitPriceZar: 320, unitPriceUgx: 75000, billingCycle: 'one_time' },
        ],
      },
      enabledModules: buildModulesSelection([
        'checklist', 'wizard', 'crm', 'intake', 'reservations', 'schedule', 'share', 'import',
        'billing_engine', 'embedded_finance', 'payables', 'rewards', 'docs', 'kyc', 'contracts', 'dam', 'portals',
        'ai', 'site', 'integrations', 'setup', 'config_wizards', 'plans',
      ]),
      roles: [
        makeRole('owner', 'Cleaning Business Owner', 'Owner', 'Full access to prices, bookings, teams, balances, WordPress plugin & site.', FULL_TABS, { homeTab: 'reservations' }),
        makeRole('manager', 'Operations & Dispatch', 'Dispatch', 'Assigns cleaners, checks quality checklists, tracks deposits & supplier bills.', [
          'checklist', 'wizard', 'crm', 'intake', 'reservations', 'schedule', 'billing_engine', 'payables', 'rewards', 'docs', 'contracts', 'dam', 'share', 'import', 'ai', 'site', 'integrations', 'config_wizards',
        ]),
        makeRole('clerk', 'Office / Booking Desk', 'Office', 'Captures phone & WhatsApp bookings for clients with 24h deposit links, cash or EFT.', [
          'wizard', 'crm', 'intake', 'reservations', 'schedule', 'billing_engine', 'rewards', 'share', 'docs', 'contracts', 'ai',
        ]),
        makeRole('staff', 'Cleaner', 'Cleaner', 'Sees assigned visits, address details & mandatory checklists (pricing hidden).', [
          'wizard', 'reservations', 'schedule', 'docs',
        ]),
      ],
      wizardSteps: [
        { id: 'ws_cln_1', title: 'Set home-size prices, extras & windows', description: 'Customize Bachelor to 5+ bedroom rates, 10% own-supplies discount & products.', targetTab: 'reservations', enabled: true, order: 1 },
        { id: 'ws_cln_2', title: 'Configure working days, hours & team caps', description: 'Set slot intervals, public holidays & bookings allowed per time slot.', targetTab: 'reservations', enabled: true, order: 2 },
        { id: 'ws_cln_3', title: 'Review deposit policy & room checklist', description: 'Set 50% deposit rules and required items before jobs can be marked Done.', targetTab: 'reservations', enabled: true, order: 3 },
        { id: 'ws_cln_4', title: 'Download or embed WordPress booking plugin', description: 'Drop [cleaning_booking] into WordPress or share your online booking link.', targetTab: 'share', enabled: true, order: 4 },
      ],
      createdAt: now,
      updatedAt: now,
    },
  ];
}

export function createTemplateDraftFromCategory(category: SectorTemplateCategory): SectorTemplateInput {
  const builtIns = buildBuiltInSectorTemplates();
  const match = builtIns.find((t) => t.category === category);
  if (match) {
    return {
      slug: `${match.slug}-custom`,
      name: `${match.name} (Custom)`,
      category: match.category,
      tagline: match.tagline,
      description: match.description,
      baseSector: match.baseSector,
      enabled: true,
      terminology: { ...match.terminology },
      reservationConfig: {
        ...match.reservationConfig,
        resources: match.reservationConfig.resources.map((r) => ({ ...r })),
        offerings: match.reservationConfig.offerings.map((o) => ({ ...o })),
      },
      billingConfig: {
        ...match.billingConfig,
        catalog: match.billingConfig.catalog.map((c) => ({ ...c })),
      },
      enabledModules: { ...match.enabledModules },
      roles: match.roles.map((r) => ({ ...r, allowedTabs: [...r.allowedTabs] })),
      wizardSteps: match.wizardSteps.map((s) => ({ ...s })),
    };
  }
  const baseSector = category === 'consulting' || category === 'custom' ? 'school' : 'salon';
  return {
    slug: `${category}-template`,
    name: `${category.charAt(0).toUpperCase() + category.slice(1).replace('_', ' ')} Workspace`,
    category,
    tagline: 'Custom sector configuration, modules & roles',
    description: 'Configure your sector terminology, booking setup, billing catalog, active modules, and staff roles.',
    baseSector,
    enabled: true,
    terminology: {
      entityLabel: 'Record',
      customerLabel: 'Customer',
      offeringLabel: 'Offering',
      resourceLabel: 'Resource',
      invoiceLabel: 'Invoice',
      bookingLabel: 'Booking',
    },
    reservationConfig: {
      resourceLabel: 'Resource',
      offeringLabel: 'Service',
      guestLabel: 'Customer',
      defaultDurationMinutes: 60,
      defaultDepositPercent: 25,
      allowOverbooking: false,
      resources: [{ name: 'Primary Resource', kind: 'Room', capacity: 4, location: 'Main Site' }],
      offerings: [{ name: 'Standard Booking', durationMinutes: 60, priceZar: 500, priceUgx: 120000, depositPercent: 25 }],
    },
    billingConfig: {
      defaultCountry: 'ZA',
      taxLabel: 'VAT',
      invoicePrefix: 'INV',
      paymentTermsDays: 14,
      lateFeeEnabled: false,
      catalog: [{ sku: 'STD-001', name: 'Standard Service', category: 'General', unitPriceZar: 500, unitPriceUgx: 120000, billingCycle: 'one_time' }],
    },
    enabledModules: buildModulesSelection([
      'checklist', 'wizard', 'crm', 'intake', 'reservations', 'share', 'import',
      'billing_engine', 'embedded_finance', 'payables', 'docs', 'kyc', 'contracts', 'dam', 'portals', 'setup', 'config_wizards', 'plans',
    ]),
    roles: [
      makeRole('owner', 'Owner / Director', 'Owner', 'Full workspace access and billing control.', FULL_TABS, { homeTab: 'checklist' }),
      makeRole('manager', 'Operations Manager', 'Manager', 'Manages bookings, billing, documents & staff.', [
        'checklist', 'wizard', 'crm', 'intake', 'reservations', 'billing_engine', 'embedded_finance', 'payables', 'docs', 'kyc', 'contracts', 'dam', 'share', 'config_wizards',
      ]),
      makeRole('clerk', 'Coordinator / Clerk', 'Clerk', 'Handles enquiries, bookings & receipts.', [
        'wizard', 'crm', 'intake', 'reservations', 'share', 'docs',
      ]),
      makeRole('staff', 'Field / Team Member', 'Staff', 'Views assigned records, bookings & documents.', [
        'wizard', 'crm', 'reservations', 'docs',
      ]),
    ],
    wizardSteps: [
      { id: 'ws_cst_1', title: 'Configure resources & capacities', description: 'Add rooms, venues, guides or stations.', targetTab: 'reservations', enabled: true, order: 1 },
      { id: 'ws_cst_2', title: 'Set offerings & billing catalog', description: 'Add prices, taxes and deposit rules.', targetTab: 'billing_engine', enabled: true, order: 2 },
      { id: 'ws_cst_3', title: 'Customize intake form & QR link', description: 'Publish your public booking/enquiry form.', targetTab: 'intake', enabled: true, order: 3 },
    ],
  };
}
