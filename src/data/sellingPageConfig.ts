export const SELLING_SALON_IMAGES = {
  hero: '/src/assets/images/selling_salon_hero_1798737839104.jpg',
  braids: '/src/assets/images/selling_salon_braids_1798737837629.jpg',
  silkPress: '/src/assets/images/selling_salon_silkpress_1798737839042.jpg',
  treatment: '/src/assets/images/selling_salon_treatment_1798737840999.jpg',
} as const;

export const LANDING_SECTOR_IMAGES = {
  propertyRental: '/src/assets/images/landing_property_rental_1798747308876.jpg',
  conventions: '/src/assets/images/landing_convention_summit_1798747309478.jpg',
  school: '/src/assets/images/landing_school_campus_1798747307872.jpg',
  hospitality: '/src/assets/images/landing_hospitality_suite_1798747310611.jpg',
  salon: SELLING_SALON_IMAGES.hero,
} as const;

export interface LandingShowcaseItem {
  id: 'rentals' | 'conventions' | 'salons' | 'schools' | 'hospitality';
  tabLabel: string;
  templateId: string;
  baseSector: 'salon' | 'school';
  url: string;
  categoryMeta: string;
  heroEyebrow: string;
  heroTitle: string;
  heroSubtitle: string;
  headline: string;
  startingLabel: string;
  startingPrices: { USD: string; ZAR: string; UGX: string };
  image: string;
  imageAlt: string;
  imageFallbackLabel: string;
  ctaLabel: string;
  workflowSummary: string;
  highlights: string[];
  offerings: Array<{
    name: string;
    detail: string;
    price: { USD: string; ZAR: string; UGX: string };
  }>;
}

export const LANDING_SHOWCASE_MODES: LandingShowcaseItem[] = [
  {
    id: 'rentals',
    tabLabel: 'Rentals',
    templateId: 'tpl_property_rental',
    baseSector: 'school',
    url: 'oakridge.omnigrow365.com',
    categoryMeta: 'Property rentals · Global',
    heroEyebrow: 'Property rentals & landlords',
    heroTitle: 'Screen tenants, sign leases, and collect rent from one link.',
    heroSubtitle: 'Give applicants separate viewing and application links with rent, deposit, and criteria up front—then manage ID checks, payslips, trust deposits, and monthly rent billing in one workspace.',
    headline: 'Tenant screening, leases, and monthly rent collection',
    startingLabel: 'Screening fee',
    startingPrices: { USD: '$20', ZAR: 'R350', UGX: 'UGX 80,000' },
    image: LANDING_SECTOR_IMAGES.propertyRental,
    imageAlt: 'Sunlit modern apartment living room ready for rental viewing and tenant application',
    imageFallbackLabel: 'Property Rental Workspace',
    ctaLabel: 'Start with Rental template',
    workflowSummary: 'Applicant uploads ID & payslip · KYC & lease e-sign · Recurring rent invoices & arrears reminders',
    highlights: ['Separate viewing & apply links', 'ID, payslip & credit consent slots', 'Trust deposit & rent ledger', 'Automated arrears reminders'],
    offerings: [
      { name: 'Monthly rent (2-Bed)', detail: 'Recurring billing', price: { USD: '$520/mo', ZAR: 'R9,500/mo', UGX: 'UGX 1.85M' } },
      { name: 'Security deposit', detail: 'Refundable hold', price: { USD: '$520', ZAR: 'R9,500', UGX: 'UGX 1.85M' } },
      { name: 'Tenant screening', detail: 'ID & affordability', price: { USD: '$20', ZAR: 'R350', UGX: 'UGX 80K' } },
    ],
  },
  {
    id: 'conventions',
    tabLabel: 'Conventions',
    templateId: 'tpl_conventions_summits',
    baseSector: 'salon',
    url: 'summit.omnigrow365.com',
    categoryMeta: 'Summits & global networks · Multi-currency',
    heroEyebrow: 'Conventions, summits & networks',
    heroTitle: 'Register delegates, sell tables, and issue QR badges in one flow.',
    heroSubtitle: 'Collect delegate details, passport uploads, sponsor MOUs, and multi-currency payments from one branded link—with automated QR check-in passes and attendance tracking.',
    headline: 'Delegate registration, gala tables, sponsors, and QR badges',
    startingLabel: 'From',
    startingPrices: { USD: '$79', ZAR: 'R1,400', UGX: 'UGX 320,000' },
    image: LANDING_SECTOR_IMAGES.conventions,
    imageAlt: 'Modern timber-paneled international convention plenary hall prepared for keynote delegates',
    imageFallbackLabel: 'Conventions & Summits Workspace',
    ctaLabel: 'Start with Conventions template',
    workflowSummary: 'Delegate passport & bio upload · Sponsor MOUs · QR lanyard badges & attendance certificates',
    highlights: ['Multi-currency ticket tiers', 'Gala tables & sponsor MOUs', 'QR lanyard badges', 'Automated delegate receipts'],
    offerings: [
      { name: 'Delegate pass', detail: 'Full multi-day summit', price: { USD: '$99', ZAR: 'R1,850', UGX: 'UGX 420K' } },
      { name: 'VIP & gala pass', detail: 'Protocol & banquet', price: { USD: '$245', ZAR: 'R4,500', UGX: 'UGX 1.05M' } },
      { name: 'Gala table (10)', detail: 'Hosted delegation', price: { USD: '$890', ZAR: 'R16,500', UGX: 'UGX 3.8M' } },
    ],
  },
  {
    id: 'salons',
    tabLabel: 'Salons',
    templateId: 'tpl_salon_default',
    baseSector: 'salon',
    url: 'studio.omnigrow365.com',
    categoryMeta: 'Appointments & services · Global',
    heroEyebrow: 'Appointments & service studios',
    heroTitle: 'Turn booking links into confirmed, deposit-backed appointments.',
    heroSubtitle: 'Let clients pick services, staff or chairs, and live time slots from one link—collecting upfront deposits, waivers, and WhatsApp reminders automatically.',
    headline: 'Booking links that collect deposits and cut no-shows',
    startingLabel: 'From',
    startingPrices: { USD: '$18', ZAR: 'R320', UGX: 'UGX 65,000' },
    image: LANDING_SECTOR_IMAGES.salon,
    imageAlt: 'Contemporary sunlit salon studio with styling chairs and minimalist mirrors',
    imageFallbackLabel: 'Salon & Service Workspace',
    ctaLabel: 'Start with Salon template',
    workflowSummary: 'Slot & stylist selection · Upfront booking deposit · Client diary, waivers & WhatsApp reminders',
    highlights: ['Live staff & chair slots', 'Upfront booking deposits', 'Split payouts for renters', 'No-show reminders'],
    offerings: [
      { name: 'Knotless braids', detail: '25% deposit online', price: { USD: '$52', ZAR: 'R950', UGX: 'UGX 150K' } },
      { name: 'Silk press & trim', detail: '90 min session', price: { USD: '$25', ZAR: 'R450', UGX: 'UGX 90K' } },
      { name: 'Deep treatment', detail: 'Add-on or solo', price: { USD: '$18', ZAR: 'R320', UGX: 'UGX 65K' } },
    ],
  },
  {
    id: 'schools',
    tabLabel: 'Schools',
    templateId: 'tpl_school_default',
    baseSector: 'school',
    url: 'campus.omnigrow365.com',
    categoryMeta: 'Schools & academies · Global',
    heroEyebrow: 'Schools, academies & crèches',
    heroTitle: 'Run admissions, attendance, and tuition billing from one workspace.',
    heroSubtitle: 'Replace paper admissions and scattered spreadsheets with online enrolment, guardian-linked tuition plans, part-payment tracking, and a dedicated family portal.',
    headline: 'Admissions intake, tuition invoicing, attendance, and parent portal',
    startingLabel: 'Starter',
    startingPrices: { USD: '$0', ZAR: 'R0', UGX: 'UGX 0' },
    image: LANDING_SECTOR_IMAGES.school,
    imageAlt: 'Modern sunlit school courtyard and glass-and-timber classroom pavilion',
    imageFallbackLabel: 'School & Academy Workspace',
    ctaLabel: 'Start with School template',
    workflowSummary: 'Birth cert & report OCR · Guardian-linked tuition plans · Daily roll call & part-payment tracking',
    highlights: ['Online admissions & OCR', 'Guardian-linked billing', 'Daily roll call register', 'Parent self-service portal'],
    offerings: [
      { name: 'Term tuition', detail: 'Recurring billing', price: { USD: '$155', ZAR: 'R2,800', UGX: 'UGX 550K' } },
      { name: 'Enrolment intake', detail: 'Parent self-service', price: { USD: 'Included', ZAR: 'Included', UGX: 'Included' } },
      { name: 'Campus tour', detail: 'Online booking', price: { USD: 'Free', ZAR: 'Free', UGX: 'Free' } },
    ],
  },
  {
    id: 'hospitality',
    tabLabel: 'Stays & Tours',
    templateId: 'tpl_direct_lodge_villas',
    baseSector: 'salon',
    url: 'lodge.omnigrow365.com',
    categoryMeta: 'Direct-booking lodges, villas & tours · Global',
    heroEyebrow: 'Hospitality, villas & tour operators',
    heroTitle: 'Take direct, commission-free bookings for stays and itineraries.',
    heroSubtitle: 'Publish suites, whole villas, and add-on transfers on one direct link—collecting guest IDs, deposits, waivers, and arrival updates without marketplace fees.',
    headline: 'Commission-free villa stays, suites, extended apartments, and tours',
    startingLabel: 'From',
    startingPrices: { USD: '$65', ZAR: 'R1,150', UGX: 'UGX 260,000' },
    image: LANDING_SECTOR_IMAGES.hospitality,
    imageAlt: 'Boutique guesthouse suite opening onto a sunlit garden terrace',
    imageFallbackLabel: 'Hospitality & Travel Workspace',
    ctaLabel: 'Start with Hospitality template',
    workflowSummary: 'Direct commission-free bookings · Guest ID & waiver upload · Folios, add-ons & arrival updates',
    highlights: ['0% direct booking fee', 'Multi-night & group rates', 'Guest ID & waiver vault', 'Transfers & tour add-ons'],
    offerings: [
      { name: 'Garden suite (B&B)', detail: 'Per night · 2 guests', price: { USD: '$90', ZAR: 'R1,650', UGX: 'UGX 390K' } },
      { name: 'Standard room', detail: 'Per night · breakfast', price: { USD: '$65', ZAR: 'R1,150', UGX: 'UGX 260K' } },
      { name: 'Airport transfer', detail: 'Private pickup', price: { USD: '$30', ZAR: 'R550', UGX: 'UGX 130K' } },
    ],
  },
];

export const SELLING_TAGLINES = [
  {
    id: 'one-link',
    text: 'Your business in one link.',
    note: 'Clear value proposition for any sector worldwide',
  },
  {
    id: 'dm-to-paid',
    text: 'From enquiry to paid.',
    note: 'Speaks directly to teams closing bookings and invoices online',
  },
  {
    id: 'post-share-paid',
    text: 'Share it, verify it, get paid.',
    note: 'Action-first hook for multi-sector intake and billing',
  },
] as const;

export interface SellingNicheItem {
  id: string;
  name: string;
  group: 'bookings' | 'recurring';
  status: string;
  summary: string;
  mainButton: string;
  exampleOffer: string;
  featured?: boolean;
  templateId?: string;
  baseSector?: 'salon' | 'school';
}

export const SELLING_NICHES: SellingNicheItem[] = [
  {
    id: 'property-rental',
    name: 'Property rentals & landlords',
    group: 'recurring',
    status: 'Ready-made template',
    summary: 'Separate viewing and apply links, ID & payslip checks, digital leases, and automated monthly rent.',
    mainButton: 'Apply & screen',
    exampleOffer: 'Screening · Leases · Rent ledger',
    featured: true,
    templateId: 'tpl_property_rental',
    baseSector: 'school',
  },
  {
    id: 'conventions',
    name: 'Conventions, summits & networks',
    group: 'bookings',
    status: 'Ready-made template',
    summary: 'Delegate passes, gala tables, sponsor MOUs, Canva flyers, and scannable QR lanyard badges.',
    mainButton: 'Register delegate',
    exampleOffer: 'Passes · Gala tables · QR badges',
    featured: true,
    templateId: 'tpl_conventions_summits',
    baseSector: 'salon',
  },
  {
    id: 'salons',
    name: 'Salons & service studios',
    group: 'bookings',
    status: 'Ready-made template',
    summary: 'Clear service menu, staff or chair slots, upfront deposits, and automated WhatsApp reminders.',
    mainButton: 'Book & pay deposit',
    exampleOffer: 'Appointments · Chair rent · Retail',
    featured: true,
    templateId: 'tpl_salon_default',
    baseSector: 'salon',
  },
  {
    id: 'schools',
    name: 'Schools, academies & crèches',
    group: 'recurring',
    status: 'Ready-made template',
    summary: 'Online admissions, daily attendance, guardian-linked tuition plans, and optional Moodle sync.',
    mainButton: 'Enrol learner',
    exampleOffer: 'Admissions · Tuition · Parent portal',
    featured: true,
    templateId: 'tpl_school_default',
    baseSector: 'school',
  },
  {
    id: 'bnb',
    name: 'Lodges, villas & BnBs',
    group: 'bookings',
    status: 'Ready-made template',
    summary: 'Commission-free direct stays with guest ID uploads, deposits, transfers, and tour add-ons.',
    mainButton: 'Book direct',
    exampleOffer: 'Suites · Villas · Extended stays',
    templateId: 'tpl_direct_lodge_villas',
    baseSector: 'salon',
  },
  {
    id: 'travel',
    name: 'Travel & tour operators',
    group: 'bookings',
    status: 'Ready-made template',
    summary: 'Multi-day itineraries, seat capacity, passport vault, supplier bills, and deposit links.',
    mainButton: 'Reserve departure',
    exampleOffer: 'Day tours · Safaris · Transfers',
    templateId: 'tpl_travel_tours',
    baseSector: 'salon',
  },
  {
    id: 'events',
    name: 'Events & ticketing',
    group: 'bookings',
    status: 'Ready-made template',
    summary: 'Drop in your Canva poster, sell tiered passes, and auto-issue QR check-in tickets once paid.',
    mainButton: 'Reserve tickets',
    exampleOffer: 'Ticket tiers · Booths · QR passes',
    templateId: 'tpl_events_ticketing',
    baseSector: 'salon',
  },
  {
    id: 'ngo',
    name: 'NGOs & non-profits',
    group: 'recurring',
    status: 'Ready-made template',
    summary: 'Donor pledges, tax-exempt receipts, grant approvals, and signed compliance packs.',
    mainButton: 'Submit pledge',
    exampleOffer: 'Pledges · Grants · Beneficiaries',
    templateId: 'tpl_ngo_nonprofit',
    baseSector: 'school',
  },
  {
    id: 'sellers',
    name: 'Independent sellers & pros',
    group: 'bookings',
    status: 'Adaptable setup',
    summary: 'Simple booking, quote, and invoicing links for caterers, coaches, clinics, and trades.',
    mainButton: 'Launch workspace',
    exampleOffer: 'Quotes · Call-outs · Retainers',
    templateId: '',
    baseSector: 'salon',
  },
];

export const AFTER_CLICK_STEPS = [
  {
    index: '01',
    title: 'Pick a template & drop in Canva art',
    detail: 'Start with a ready-made sector template, upload your flyer or logo from Canva, and go live on a free subdomain in minutes.',
  },
  {
    index: '02',
    title: 'Share one link or embed anywhere',
    detail: 'Paste a single snippet into WordPress, Shopify, or Wix—or share your booking, rental, or ticket link on WhatsApp and Instagram.',
  },
  {
    index: '03',
    title: 'CRM, billing & documents stay synced',
    detail: 'Every submission creates a linked record, checks uploaded IDs or slips, issues invoices or deposits, and prepares e-sign agreements.',
  },
  {
    index: '04',
    title: 'Portals & events fire automatically',
    detail: 'Clients get a self-service portal and QR passes while signed webhooks notify Moodle, n8n, or your accounting tools.',
  },
] as const;

export const PAGE_BLUEPRINT_ORDER = [
  { step: '1', label: 'Free subdomain or custom domain with Canva-ready design' },
  { step: '2', label: 'One clear action: Book, Apply, Register, or Pay' },
  { step: '3', label: 'Smart document upload (IDs, payslips, passports, consent)' },
  { step: '4', label: 'Master CRM, recurring billing, contracts & QR credentials' },
  { step: '5', label: 'Self-service portal & signed webhooks to connected apps' },
] as const;

export interface SystemJobItem {
  id: string;
  system: string;
  role: string;
  description: string;
}

export const SYSTEM_JOBS_OVERVIEW: SystemJobItem[] = [
  {
    id: 'canva',
    system: 'Canva',
    role: 'Visuals & flyers',
    description: 'Design event posters, hero banners, and brand graphics in Canva, then import them straight into your booking page or QR badges.',
  },
  {
    id: 'wordpress',
    system: 'WordPress',
    role: 'Content & pages',
    description: 'Run your marketing site, blog, and SEO pages while embedding OmniGrow booking and enquiry forms with one shortcode or block.',
  },
  {
    id: 'storefront',
    system: 'WooCommerce · Shopify · Wix',
    role: 'Online checkout',
    description: 'Sell physical products, uniforms, deposits, or paid courses through your existing shop—synced to OmniGrow without duplicate ledgers.',
  },
  {
    id: 'omnigrow',
    system: 'OmniGrow',
    role: 'Master books & ops',
    description: 'Single source of truth for contacts, bookings, fee/rent invoices, payables, KYC checks, contracts, QR passes, and client portals.',
  },
  {
    id: 'moodle',
    system: 'Moodle',
    role: 'Courses & learning',
    description: 'Deliver classes, lessons, and assessments while OmniGrow keeps tuition balances, guardians, and receipts cleanly separate.',
  },
  {
    id: 'events',
    system: 'n8n · Zapier · Webhooks',
    role: 'Events & automation',
    description: 'Signed webhook events (enrolled, booked, paid, overdue) trigger downstream apps safely with idempotency keys and zero duplicate billing.',
  },
];

export interface DomainHostingOption {
  id: 'subdomain' | 'connect' | 'register';
  title: string;
  priceLabel: string;
  summary: string;
  points: string[];
}

export const DOMAIN_HOSTING_OPTIONS: DomainHostingOption[] = [
  {
    id: 'subdomain',
    title: 'Free subdomain',
    priceLabel: '$0 · Instant',
    summary: 'Launch immediately on yourname.omnigrow365.com with SSL included and no DNS work.',
    points: [
      'Ready the moment you sign up',
      'Free SSL certificate & hosting included',
      'Upgrade to a custom domain anytime',
    ],
  },
  {
    id: 'connect',
    title: 'Connect your domain',
    priceLabel: 'No extra fee',
    summary: 'Point an existing root domain or subdomain (like events.yoursite.org) using Shopify-style DNS records.',
    points: [
      'Simple CNAME / A record verification',
      'Keep your current website host & email untouched',
      'Works for WordPress, Shopify, Wix & portals',
    ],
  },
  {
    id: 'register',
    title: 'Register domain & hosting',
    priceLabel: 'Annual or monthly',
    summary: 'Search and register a new domain paired with managed WordPress hosting, SSL, and DNS setup.',
    points: [
      'Supports .com, .co.za, .org.za, .co.ug & .ac.ug',
      'Managed SSL hosting & optional branded email',
      'One-click link to your OmniGrow workspace',
    ],
  },
];

export const EXPENSE_WALLET_FLOW_STEPS = [
  {
    index: '01',
    title: 'Issue a capped staff card',
    detail: 'Assign a Verto virtual wallet card to a driver, coordinator, or buyer with monthly and per-transaction limits.',
  },
  {
    index: '02',
    title: 'Pay & scan the receipt slip',
    detail: 'After fuel, parts, or supplies, staff snap the till slip or invoice—OCR extracts the supplier, VAT, and total automatically.',
  },
  {
    index: '03',
    title: 'Linked straight to Expenses',
    detail: 'Every Verto card charge and scanned slip attaches to the same bill in Bills & AP with role-based approval separation.',
  },
  {
    index: '04',
    title: 'Freeze, top up, or reconcile',
    detail: 'Pause cards in one click, top up from your payment gateway, and track real spend across every department.',
  },
] as const;


export function pickSalonServiceImage(name: string, index: number): string {
  const lower = name.toLowerCase();
  if (lower.includes('braid') || lower.includes('loc') || lower.includes('twist') || lower.includes('cornrow')) {
    return SELLING_SALON_IMAGES.braids;
  }
  if (lower.includes('silk') || lower.includes('press') || lower.includes('blow') || lower.includes('trim') || lower.includes('cut') || lower.includes('install') || lower.includes('wig')) {
    return SELLING_SALON_IMAGES.silkPress;
  }
  if (lower.includes('treat') || lower.includes('mask') || lower.includes('wash') || lower.includes('serum') || lower.includes('oil') || lower.includes('care') || lower.includes('shampoo') || lower.includes('voucher') || lower.includes('product')) {
    return SELLING_SALON_IMAGES.treatment;
  }
  const cycle = [
    SELLING_SALON_IMAGES.braids,
    SELLING_SALON_IMAGES.silkPress,
    SELLING_SALON_IMAGES.treatment,
  ];
  return cycle[index % cycle.length];
}
