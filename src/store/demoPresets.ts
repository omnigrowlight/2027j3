import type { OmniGrowData } from '../types/omnigrow';

export type SamplePreset =
  | 'ZA_SCHOOL'
  | 'UG_SCHOOL'
  | 'SALON'
  | 'BNB'
  | 'ASSOCIATION'
  | 'CONVENTIONS';

export interface DemoPresetMeta {
  id: SamplePreset;
  label: string;
  shortLabel: string;
  badge: string;
  directNote: string;
}

export const DEMO_PRESET_CARDS: DemoPresetMeta[] = [
  {
    id: 'BNB',
    label: 'BnB & Villas',
    shortLabel: 'BnB & Villas',
    badge: '0% OTA fee',
    directNote: 'Guests pay your bank or card merchant directly.',
  },
  {
    id: 'ASSOCIATION',
    label: 'Association Mgmt',
    shortLabel: 'Association',
    badge: '0% dues cut',
    directNote: 'Annual dues & renewals settle straight to your account.',
  },
  {
    id: 'CONVENTIONS',
    label: 'Events & Conventions',
    shortLabel: 'Conventions',
    badge: '0% ticket cut',
    directNote: 'Delegate passes & gala tables settle directly to you.',
  },
  {
    id: 'SALON',
    label: 'Salon & Chairs',
    shortLabel: 'Salon',
    badge: 'Direct deposits',
    directNote: 'Stylists & salon keep 100% of bookings.',
  },
  {
    id: 'ZA_SCHOOL',
    label: 'School (ZA)',
    shortLabel: 'School (ZA)',
    badge: 'Direct fees',
    directNote: 'Parents pay tuition straight to school bank.',
  },
  {
    id: 'UG_SCHOOL',
    label: 'School (UG)',
    shortLabel: 'School (UG)',
    badge: 'MoMo direct',
    directNote: 'Collect tuition via bank or Mobile Money.',
  },
];

interface DemoHelpers {
  createFreshWorkspace: (opts: {
    sector: 'school' | 'salon';
    businessName: string;
    whatsappNumber: string;
    country: 'ZA' | 'UG';
  }) => OmniGrowData;
  normalizePhone: (phone: string, cc: string) => string;
  todayIso: (offsetDays?: number) => string;
  uid: (prefix: string) => string;
}

export function buildExtendedDemoWorkspace(
  preset: 'BNB' | 'ASSOCIATION' | 'CONVENTIONS',
  h: DemoHelpers
): OmniGrowData {
  const { createFreshWorkspace, normalizePhone, todayIso, uid } = h;

  if (preset === 'BNB') {
    const ws = createFreshWorkspace({
      sector: 'salon',
      businessName: 'Kloofview Boutique BnB & Villas',
      whatsappNumber: '+27 82 555 0240',
      country: 'ZA',
    });
    ws.settings.slug = 'kloofview-bnb';
    ws.settings.sectorTemplateId = 'tpl_bnb_guesthouse';
    ws.settings.sectorTemplateCategory = 'bnb';
    ws.settings.sectorTemplateName = 'BnB & Guesthouse';
    ws.settings.sectorTemplateTerminology = {
      entityLabel: 'Stay / Room',
      customerLabel: 'Guest',
      offeringLabel: 'Room Rate / Add-on',
      resourceLabel: 'Room / Suite',
      invoiceLabel: 'Guest Folio',
      bookingLabel: 'Stay',
    };
    ws.settings.payments = {
      bankName: 'First National Bank',
      accountName: 'Kloofview Hospitality (Pty) Ltd',
      accountNumber: '6291 4402 881',
      branchOrSwift: '250655',
      mobileMoneyNumber: '',
      mobileMoneyProvider: '',
      collectionMode: 'direct',
      gatewayStatus: { yoco: true, payfast: true, pawapay: false, onegate: true },
    };
    ws.settings.sharedLinkAt = todayIso(-2);
    ws.settings.setupReviewedAt = todayIso(-3);

    const svcSuite = {
      id: uid('svc'),
      name: 'Garden Suite (Bed & Breakfast)',
      durationMinutes: 1440,
      price: 1650,
      depositAmount: 825,
      category: 'Suites',
      fulfillmentKind: 'travel_package' as const,
      description: 'Direct-booking king suite with garden patio & full breakfast. 0% OTA commission.',
    };
    const svcCottage = {
      id: uid('svc'),
      name: 'Family Cottage (Self-Catering)',
      durationMinutes: 1440,
      price: 2450,
      depositAmount: 1225,
      category: 'Villas',
      fulfillmentKind: 'travel_package' as const,
      description: 'Sleeps 4 · Private braai deck, kitchen & parking. Paid direct to host.',
    };
    const svcTransfer = {
      id: uid('svc'),
      name: 'Private Airport Transfer',
      durationMinutes: 60,
      price: 650,
      depositAmount: 650,
      category: 'Add-ons',
      description: 'Direct meet-and-greet shuttle from airport to Kloofview.',
    };
    ws.services = [svcSuite, svcCottage, svcTransfer];

    const host = {
      id: uid('stf'),
      name: 'Zandi Mokoena',
      role: 'Host & Reservations Lead',
      commissionRate: 0,
      arrangement: 'commission' as const,
      chairLabel: 'Front Desk',
      workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
      loginEmail: 'host@kloofview-bnb.demo',
      businessEmail: 'bookings@kloofview-bnb.demo',
    };
    const housekeeping = {
      id: uid('stf'),
      name: 'Grace Sithole',
      role: 'Housekeeping Lead',
      commissionRate: 0,
      arrangement: 'commission' as const,
      chairLabel: 'Suites 1–6',
      workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    };
    ws.staff = [host, housekeeping];

    const g1 = {
      id: uid('cli'),
      fullName: 'Rohan Patel',
      phone: '+27 83 555 0144',
      normalizedPhone: normalizePhone('+27 83 555 0144', '27'),
      email: 'rohan.patel@example.com',
      notes: 'Direct booking repeat guest — avoided 18% OTA commission.',
      createdAt: todayIso(-9),
    };
    const g2 = {
      id: uid('cli'),
      fullName: 'Claire & Marc Botha',
      phone: '+27 72 555 0188',
      normalizedPhone: normalizePhone('+27 72 555 0188', '27'),
      email: 'claire.botha@example.com',
      notes: 'Anniversary weekend · late arrival 19:30.',
      createdAt: todayIso(-4),
    };
    ws.clients = [g1, g2];

    ws.bookings = [
      {
        id: uid('bkg'),
        clientId: g1.id,
        serviceId: svcSuite.id,
        serviceName: svcSuite.name,
        staffId: host.id,
        staffName: host.name,
        date: todayIso(2),
        endDate: todayIso(5),
        durationDays: 3,
        bookingMode: 'multi_day',
        partySize: 2,
        time: '14:00',
        price: 4950,
        depositRequired: 2475,
        depositStatus: 'paid',
        stage: 'confirmed',
        payments: [
          {
            id: uid('pay'),
            amount: 2475,
            method: 'eft',
            reference: 'DIRECT-BNB-1042',
            date: todayIso(-3),
            recordedAt: new Date().toISOString(),
          },
        ],
        createdAt: todayIso(-4),
      },
      {
        id: uid('bkg'),
        clientId: g2.id,
        serviceId: svcCottage.id,
        serviceName: svcCottage.name,
        staffId: host.id,
        staffName: host.name,
        date: todayIso(-3),
        endDate: todayIso(-1),
        durationDays: 2,
        bookingMode: 'multi_day',
        partySize: 4,
        time: '14:00',
        price: 4900,
        depositRequired: 2450,
        depositStatus: 'paid',
        stage: 'visited',
        payments: [
          {
            id: uid('pay'),
            amount: 4900,
            method: 'yoco',
            reference: 'YOCO-DIRECT-889',
            date: todayIso(-2),
            recordedAt: new Date().toISOString(),
          },
        ],
        createdAt: todayIso(-8),
      },
    ];

    ws.bills = [
      {
        id: uid('bill'),
        billNumber: 'EXP-BNB-011',
        supplierName: 'FreshBake Morning Provisions',
        category: 'Breakfast & kitchen',
        description: 'Weekly artisan bread, coffee beans & dairy',
        amount: 1450,
        dueDate: todayIso(4),
        status: 'pending_approval',
        capturedBy: 'Front desk / Clerk',
        payments: [],
        createdAt: todayIso(-1),
      },
      {
        id: uid('bill'),
        billNumber: 'EXP-BNB-010',
        supplierName: 'ClearCrisp Laundry Services',
        category: 'Housekeeping & linen',
        description: 'Turnaround linen press & towel laundering',
        amount: 1850,
        dueDate: todayIso(-2),
        status: 'paid',
        capturedBy: 'Bursar / Manager',
        approvedBy: 'Owner',
        approvedAt: todayIso(-3),
        payments: [
          {
            id: uid('pay'),
            amount: 1850,
            method: 'eft',
            reference: 'EFT-LAUND-44',
            date: todayIso(-2),
            recordedAt: new Date().toISOString(),
          },
        ],
        createdAt: todayIso(-5),
      },
    ];

    return ws;
  }

  if (preset === 'ASSOCIATION') {
    const ws = createFreshWorkspace({
      sector: 'salon',
      businessName: 'Ubuntu Professionals Association',
      whatsappNumber: '+27 82 555 0310',
      country: 'ZA',
    });
    ws.settings.slug = 'ubuntu-association';
    ws.settings.sectorTemplateId = 'tpl_association_mgmt';
    ws.settings.sectorTemplateCategory = 'ngo';
    ws.settings.sectorTemplateName = 'Association Management';
    ws.settings.sectorTemplateTerminology = {
      entityLabel: 'Member / Chapter',
      customerLabel: 'Member',
      offeringLabel: 'Membership / Event',
      resourceLabel: 'Chapter / Hall',
      invoiceLabel: 'Dues Invoice',
      bookingLabel: 'Renewal / Registration',
    };
    ws.settings.payments = {
      bankName: 'Standard Bank',
      accountName: 'Ubuntu Professionals Association NPC',
      accountNumber: '0192 884 3102',
      branchOrSwift: '051001',
      mobileMoneyNumber: '',
      mobileMoneyProvider: '',
      collectionMode: 'direct',
      gatewayStatus: { yoco: true, payfast: true, pawapay: false, onegate: true },
    };
    ws.settings.sharedLinkAt = todayIso(-2);
    ws.settings.setupReviewedAt = todayIso(-3);

    ws.membershipTiers = [
      {
        id: uid('tier'),
        name: 'Associate Member',
        description: 'Individual professionals · directory listing, newsletters & chapter access.',
        billingInterval: 'annual',
        monthlyFee: 120,
        annualFee: 1200,
        durationMonths: 12,
        autoIssueCertificate: true,
        certificatePrefix: 'UPA-A',
        graceDays: 14,
        discountPercent: 10,
        welcomePoints: 100,
        syncToBookings: true,
        active: true,
        createdAt: todayIso(-30),
        updatedAt: todayIso(-30),
      },
      {
        id: uid('tier'),
        name: 'Full Chartered Member',
        description: 'Voting rights, CPD workshops, digital member badge & AGM pass.',
        billingInterval: 'annual',
        monthlyFee: 240,
        annualFee: 2400,
        durationMonths: 12,
        autoIssueCertificate: true,
        certificatePrefix: 'UPA-C',
        graceDays: 30,
        discountPercent: 20,
        welcomePoints: 250,
        syncToBookings: true,
        active: true,
        createdAt: todayIso(-30),
        updatedAt: todayIso(-30),
      },
      {
        id: uid('tier'),
        name: 'Corporate Chapter Partner',
        description: 'Up to 10 staff seats, sponsor banner & priority AGM table.',
        billingInterval: 'annual',
        monthlyFee: 950,
        annualFee: 9500,
        durationMonths: 12,
        autoIssueCertificate: true,
        certificatePrefix: 'UPA-CORP',
        graceDays: 30,
        discountPercent: 25,
        welcomePoints: 1000,
        syncToBookings: true,
        active: true,
        createdAt: todayIso(-30),
        updatedAt: todayIso(-30),
      },
    ];

    const svcAnnual = {
      id: uid('svc'),
      name: 'Annual Membership Dues (Chartered)',
      durationMinutes: 60,
      price: 2400,
      depositAmount: 2400,
      category: 'Dues',
      fulfillmentKind: 'membership' as const,
      membershipDurationMonths: 12,
      description: 'Direct dues payment — 100% settles into association account with digital certificate.',
    };
    const svcAgm = {
      id: uid('svc'),
      name: 'Annual General Meeting & Networking',
      durationMinutes: 300,
      price: 450,
      depositAmount: 450,
      category: 'Events',
      fulfillmentKind: 'event' as const,
      description: 'QR check-in pass, AGM voting pack & lunch.',
    };
    const svcWorkshop = {
      id: uid('svc'),
      name: 'CPD Ethics & Governance Workshop',
      durationMinutes: 240,
      price: 850,
      depositAmount: 425,
      category: 'Training',
      fulfillmentKind: 'event' as const,
      description: 'Accredited 4-point session with verifiable attendance certificate.',
    };
    ws.services = [svcAnnual, svcAgm, svcWorkshop];

    const mgr = {
      id: uid('stf'),
      name: 'Thabo Molefe',
      role: 'Secretary General',
      commissionRate: 0,
      arrangement: 'commission' as const,
      chairLabel: 'National Secretariat',
      workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
      loginEmail: 'secretariat@ubuntu-assoc.demo',
    };
    ws.staff = [mgr];

    const m1 = {
      id: uid('cli'),
      fullName: 'Dr. Ayanda Nkosi',
      phone: '+27 82 555 0162',
      normalizedPhone: normalizePhone('+27 82 555 0162', '27'),
      email: 'ayanda.nkosi@example.com',
      notes: 'Johannesburg Chapter · Active voting member.',
      createdAt: todayIso(-20),
    };
    const m2 = {
      id: uid('cli'),
      fullName: 'Kgomotso Dube',
      phone: '+27 71 555 0199',
      normalizedPhone: normalizePhone('+27 71 555 0199', '27'),
      email: 'kgomotso.dube@example.com',
      notes: 'Cape Town Chapter · Renewal pending EFT confirmation.',
      createdAt: todayIso(-6),
    };
    ws.clients = [m1, m2];

    ws.bookings = [
      {
        id: uid('bkg'),
        clientId: m1.id,
        serviceId: svcAnnual.id,
        serviceName: svcAnnual.name,
        staffId: mgr.id,
        staffName: mgr.name,
        date: todayIso(-12),
        time: '09:00',
        price: 2400,
        depositRequired: 2400,
        depositStatus: 'paid',
        stage: 'visited',
        payments: [
          {
            id: uid('pay'),
            amount: 2400,
            method: 'eft',
            reference: 'DUES-UPA-2026-01',
            date: todayIso(-12),
            recordedAt: new Date().toISOString(),
          },
        ],
        createdAt: todayIso(-14),
      },
      {
        id: uid('bkg'),
        clientId: m2.id,
        serviceId: svcAgm.id,
        serviceName: svcAgm.name,
        staffId: mgr.id,
        staffName: mgr.name,
        date: todayIso(10),
        time: '08:30',
        price: 450,
        depositRequired: 450,
        depositStatus: 'paid',
        stage: 'confirmed',
        payments: [
          {
            id: uid('pay'),
            amount: 450,
            method: 'yoco',
            reference: 'AGM-PASS-302',
            date: todayIso(-2),
            recordedAt: new Date().toISOString(),
          },
        ],
        createdAt: todayIso(-3),
      },
    ];

    ws.bills = [
      {
        id: uid('bill'),
        billNumber: 'EXP-UPA-008',
        supplierName: 'Civic Conference Hall',
        category: 'Venue & AGM catering',
        description: 'Deposit for AGM auditorium & tea service',
        amount: 6500,
        dueDate: todayIso(7),
        status: 'pending_approval',
        capturedBy: 'Front desk / Clerk',
        payments: [],
        createdAt: todayIso(-2),
      },
    ];

    return ws;
  }

  // CONVENTIONS & EVENTS
  const ws = createFreshWorkspace({
    sector: 'salon',
    businessName: 'Pan-Africa Business Summit',
    whatsappNumber: '+27 82 555 0410',
    country: 'ZA',
  });
  ws.settings.slug = 'panafrica-summit';
  ws.settings.sectorTemplateId = 'tpl_conventions_summits';
  ws.settings.sectorTemplateCategory = 'conventions';
  ws.settings.sectorTemplateName = 'Events, Conventions & Summits';
  ws.settings.sectorTemplateTerminology = {
    entityLabel: 'Delegation / Session',
    customerLabel: 'Delegate / VIP',
    offeringLabel: 'Pass / Package',
    resourceLabel: 'Hall / Pavilion',
    invoiceLabel: 'Registration Invoice',
    bookingLabel: 'Registration / Table',
  };
  ws.settings.payments = {
    bankName: 'Nedbank',
    accountName: 'Pan-Africa Summit Events (Pty) Ltd',
    accountNumber: '1198 4420 551',
    branchOrSwift: '198765',
    mobileMoneyNumber: '',
    mobileMoneyProvider: '',
    collectionMode: 'direct',
    gatewayStatus: { yoco: true, payfast: true, pawapay: true, onegate: true },
  };
  ws.settings.sharedLinkAt = todayIso(-2);
  ws.settings.setupReviewedAt = todayIso(-3);

  const svcPass = {
    id: uid('svc'),
    name: 'Full Convention Delegate Pass',
    durationMinutes: 1440,
    price: 1850,
    depositAmount: 1850,
    category: 'Passes',
    fulfillmentKind: 'event' as const,
    eventVenue: 'Sandton Plenary Hall A',
    description: 'Direct ticket checkout — 0% ticketing platform fee, instant QR lanyard badge.',
  };
  const svcTable = {
    id: uid('svc'),
    name: 'Awards Gala Table (10 Guests)',
    durationMinutes: 300,
    price: 16500,
    depositAmount: 8250,
    category: 'Banquet',
    fulfillmentKind: 'event' as const,
    eventVenue: 'East Wing Ballroom',
    description: 'Hosted delegation table with branding & direct corporate EFT invoice.',
  };
  const svcBooth = {
    id: uid('svc'),
    name: 'Exhibitor Pavilion Stand (3x3m)',
    durationMinutes: 1440,
    price: 5500,
    depositAmount: 2750,
    category: 'Exhibitors',
    fulfillmentKind: 'event' as const,
    eventVenue: 'Atrium Pavilion',
    description: 'Power point, signage fascia & 2 exhibitor passes.',
  };
  ws.services = [svcPass, svcTable, svcBooth];

  const dir = {
    id: uid('stf'),
    name: 'Lerato Kgosana',
    role: 'Convention Director',
    commissionRate: 0,
    arrangement: 'commission' as const,
    chairLabel: 'Main Plenary',
    workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
    loginEmail: 'director@panafrica-summit.demo',
  };
  ws.staff = [dir];

  const d1 = {
    id: uid('cli'),
    fullName: 'Nadia Okafor (Apex Logistics)',
    phone: '+27 83 555 0771',
    normalizedPhone: normalizePhone('+27 83 555 0771', '27'),
    email: 'nadia.okafor@example.com',
    notes: 'Gold sponsor delegation · Gala Table #4.',
    createdAt: todayIso(-10),
  };
  const d2 = {
    id: uid('cli'),
    fullName: 'David Kamau',
    phone: '+27 76 555 0419',
    normalizedPhone: normalizePhone('+27 76 555 0419', '27'),
    email: 'david.kamau@example.com',
    notes: 'International delegate — paid directly online (no ticketing middleman).',
    createdAt: todayIso(-4),
  };
  ws.clients = [d1, d2];

  ws.bookings = [
    {
      id: uid('bkg'),
      clientId: d1.id,
      serviceId: svcTable.id,
      serviceName: svcTable.name,
      staffId: dir.id,
      staffName: dir.name,
      date: todayIso(14),
      time: '18:00',
      partySize: 10,
      price: 16500,
      depositRequired: 8250,
      depositStatus: 'paid',
      stage: 'confirmed',
      payments: [
        {
          id: uid('pay'),
          amount: 8250,
          method: 'eft',
          reference: 'GALA-TBL4-DIRECT',
          date: todayIso(-5),
          recordedAt: new Date().toISOString(),
        },
      ],
      createdAt: todayIso(-8),
    },
    {
      id: uid('bkg'),
      clientId: d2.id,
      serviceId: svcPass.id,
      serviceName: svcPass.name,
      staffId: dir.id,
      staffName: dir.name,
      date: todayIso(14),
      time: '08:00',
      partySize: 1,
      price: 1850,
      depositRequired: 1850,
      depositStatus: 'paid',
      stage: 'confirmed',
      payments: [
        {
          id: uid('pay'),
          amount: 1850,
          method: 'yoco',
          reference: 'PASS-DIRECT-901',
          date: todayIso(-2),
          recordedAt: new Date().toISOString(),
        },
      ],
      createdAt: todayIso(-3),
    },
  ];

  ws.bills = [
    {
      id: uid('bill'),
      billNumber: 'EXP-CNV-022',
      supplierName: 'StagePulse AV & Lighting',
      category: 'Audio, lighting & stage',
      description: 'LED backdrop, microphones & livestream desk deposit',
      amount: 18500,
      dueDate: todayIso(6),
      status: 'pending_approval',
      capturedBy: 'Bursar / Manager',
      payments: [],
      createdAt: todayIso(-2),
    },
  ];

  return ws;
}
