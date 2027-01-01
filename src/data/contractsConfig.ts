import type {
  ContractBillingCycle,
  ContractCategory,
  ContractRecord,
  ContractStatus,
  CountryCode,
  Sector,
  WorkspaceSettings,
} from '../types/omnigrow';
import { getSectorCopy, getSectorModuleCopy } from './sectorCopy';

export const CONTRACT_STATUS_LABELS: Record<ContractStatus, string> = {
  draft: 'Draft',
  under_review: 'Under review',
  awaiting_signature: 'Awaiting signature',
  active: 'Active',
  expired: 'Expired',
  terminated: 'Terminated',
};

export const CONTRACT_CYCLE_LABELS: Record<ContractBillingCycle, string> = {
  once_off: 'Once-off',
  monthly: 'Monthly',
  termly: 'Termly',
  annual: 'Annual',
};

export const CONTRACT_CATEGORY_LABELS: Record<ContractCategory, string> = {
  enrolment_agreement: 'Enrolment agreement',
  consent_agreement: 'Consent & waiver',
  staff_employment: 'Staff employment',
  chair_lease: 'Chair rental lease',
  stylist_commission: 'Stylist commission',
  supplier_sla: 'Supplier SLA',
  facility_hire: 'Facility hire',
  event_booking: 'Event booking',
  payment_plan: 'Fee payment plan',
  custom: 'Custom agreement',
};

export interface ContractTemplateDef {
  id: string;
  title: string;
  shortDesc: string;
  category: ContractCategory;
  counterpartyRoleLabel: string;
  defaultBillingCycle: ContractBillingCycle;
  defaultDurationMonths: number;
  defaultNoticeDays: number;
  sectors: Sector[];
  bodyTemplate: string;
}

const CONTRACT_TEMPLATES: ContractTemplateDef[] = [
  {
    id: 'tpl-school-enrolment',
    title: 'Learner Enrolment & Fee Agreement',
    shortDesc: 'Tuition terms, notice period & privacy consent',
    category: 'enrolment_agreement',
    counterpartyRoleLabel: 'Parent / Legal Guardian',
    defaultBillingCycle: 'termly',
    defaultDurationMonths: 12,
    defaultNoticeDays: 30,
    sectors: ['school'],
    bodyTemplate: [
      'ENROLMENT & FEE AGREEMENT',
      '',
      'Between {{businessName}} ("the School") and {{counterpartyName}} ("the Guardian").',
      '',
      '1. Fees & Billing',
      'Tuition and agreed levies are payable {{billingCycle}} at {{value}} per billing cycle.',
      '',
      '2. Term & Notice',
      'This agreement runs from {{startDate}} to {{endDate}}. Written notice of {{noticePeriodDays}} days is required prior to withdrawal.',
      '',
      '3. Data Protection & Consent',
      'Personal information is collected and retained strictly for learner administration and statutory compliance under {{privacyLaw}}.',
    ].join('\n'),
  },
  {
    id: 'tpl-school-payment-plan',
    title: 'Fee Instalment Payment Plan',
    shortDesc: 'Structured monthly catch-up or split payment terms',
    category: 'payment_plan',
    counterpartyRoleLabel: 'Fee Payer / Guardian',
    defaultBillingCycle: 'monthly',
    defaultDurationMonths: 6,
    defaultNoticeDays: 14,
    sectors: ['school'],
    bodyTemplate: [
      'FEE PAYMENT PLAN AGREEMENT',
      '',
      'Between {{businessName}} and {{counterpartyName}}.',
      'Agreed instalment: {{value}} ({{billingCycle}}) from {{startDate}} to {{endDate}}.',
      'Notice period for changes: {{noticePeriodDays}} days.',
      'Records are protected under {{privacyLaw}}.',
    ].join('\n'),
  },
  {
    id: 'tpl-salon-chair-lease',
    title: 'Independent Chair Rental Lease',
    shortDesc: 'Chair rent schedule, notice & client portability',
    category: 'chair_lease',
    counterpartyRoleLabel: 'Independent Stylist / Chair Renter',
    defaultBillingCycle: 'monthly',
    defaultDurationMonths: 12,
    defaultNoticeDays: 30,
    sectors: ['salon'],
    bodyTemplate: [
      'CHAIR RENTAL AGREEMENT',
      '',
      'Between {{businessName}} ("the Host Salon") and {{counterpartyName}} ("the Stylist").',
      '',
      '1. Chair Rent',
      'Agreed rental is {{value}} payable {{billingCycle}} from {{startDate}} to {{endDate}}.',
      '',
      '2. Client Ownership & Data Portability',
      'Clients sourced directly by the Stylist remain the Stylist’s clients and may be exported upon exit with {{noticePeriodDays}} days written notice.',
      '',
      '3. Compliance',
      'Client records and consultation notes are handled under {{privacyLaw}}.',
    ].join('\n'),
  },
  {
    id: 'tpl-salon-consent',
    title: 'Client Chemical & Patch-Test Waiver',
    shortDesc: 'Allergy disclosure & treatment consent slip',
    category: 'consent_agreement',
    counterpartyRoleLabel: 'Salon Client',
    defaultBillingCycle: 'once_off',
    defaultDurationMonths: 12,
    defaultNoticeDays: 0,
    sectors: ['salon'],
    bodyTemplate: [
      'TREATMENT CONSENT & PATCH-TEST WAIVER',
      '',
      'Salon: {{businessName}}',
      'Client: {{counterpartyName}}',
      'Effective: {{startDate}} to {{endDate}}',
      '',
      'I confirm that I have disclosed known allergies, sensitivities, or prior chemical treatments. My information is stored securely under {{privacyLaw}}.',
    ].join('\n'),
  },
  {
    id: 'tpl-shared-supplier',
    title: 'Supplier Service Level Agreement',
    shortDesc: 'Vendor terms, billing cycle & cancellation notice',
    category: 'supplier_sla',
    counterpartyRoleLabel: 'Vendor / Supplier',
    defaultBillingCycle: 'monthly',
    defaultDurationMonths: 12,
    defaultNoticeDays: 30,
    sectors: ['school', 'salon'],
    bodyTemplate: [
      'SUPPLIER SERVICE LEVEL AGREEMENT',
      '',
      'Between {{businessName}} and {{counterpartyName}}.',
      'Estimated value: {{value}} ({{billingCycle}}), from {{startDate}} to {{endDate}}.',
      'Cancellation notice: {{noticePeriodDays}} days. Privacy obligations comply with {{privacyLaw}}.',
    ].join('\n'),
  },
];

export function getTemplatesForSector(
  sector: Sector,
  settings?: WorkspaceSettings
): ContractTemplateDef[] {
  if (!settings) {
    return CONTRACT_TEMPLATES.filter((t) => t.sectors.includes(sector));
  }
  const copy = getSectorCopy(settings);
  const modCopy = getSectorModuleCopy(copy);
  if (modCopy.isSchool || modCopy.isSalon) {
    return CONTRACT_TEMPLATES.filter((t) => t.sectors.includes(sector));
  }

  const cust = copy.customerLabel;
  const rec = copy.recordLabel;
  const offer = copy.offeringLabel;
  const res = copy.resourceLabel;
  const supplier = CONTRACT_TEMPLATES.find((t) => t.id === 'tpl-shared-supplier');

  const dynamicTemplates: ContractTemplateDef[] = [
    {
      id: `tpl-${copy.categoryKey}-primary`,
      title: `${cust} ${rec} & Payment Agreement`,
      shortDesc: `${offer} terms, deposit rules & ${copy.categoryKey === 'property_rental' ? 'notice period' : 'cancellation policy'}`,
      category: copy.categoryKey === 'events_ticketing' || copy.categoryKey === 'conventions' ? 'event_booking' : 'custom',
      counterpartyRoleLabel: cust,
      defaultBillingCycle: copy.categoryKey === 'property_rental' ? 'monthly' : 'once_off',
      defaultDurationMonths: copy.categoryKey === 'property_rental' ? 12 : 1,
      defaultNoticeDays: copy.categoryKey === 'property_rental' ? 30 : 7,
      sectors: [sector],
      bodyTemplate: [
        `${rec.toUpperCase()} & PAYMENT AGREEMENT`,
        '',
        `Between {{businessName}} and {{counterpartyName}} ("the ${cust}").`,
        '',
        `1. ${offer} & ${res}`,
        `Agreed amount: {{value}} payable {{billingCycle}} from {{startDate}} to {{endDate}}.`,
        '',
        '2. Notice & Cancellation',
        'Written notice of {{noticePeriodDays}} days is required prior to cancellation or renewal changes.',
        '',
        '3. Privacy & Compliance',
        `Personal information and supporting documents are processed strictly in line with {{privacyLaw}}.`,
      ].join('\n'),
    },
    {
      id: `tpl-${copy.categoryKey}-consent`,
      title: `${cust} Consent & Terms Waiver`,
      shortDesc: `Explicit privacy consent & ${rec.toLowerCase()} acknowledgement`,
      category: 'consent_agreement',
      counterpartyRoleLabel: cust,
      defaultBillingCycle: 'once_off',
      defaultDurationMonths: 12,
      defaultNoticeDays: 0,
      sectors: [sector],
      bodyTemplate: [
        `${cust.toUpperCase()} CONSENT & TERMS ACKNOWLEDGEMENT`,
        '',
        'Organisation: {{businessName}}',
        `${cust}: {{counterpartyName}}`,
        'Effective: {{startDate}} to {{endDate}}',
        '',
        `I confirm that all details provided for this ${rec.toLowerCase()} are accurate and consent to my records being stored securely under {{privacyLaw}}.`,
      ].join('\n'),
    },
  ];
  return supplier ? [...dynamicTemplates, supplier] : dynamicTemplates;
}

export function renderContractTemplate(
  template: string,
  vars: {
    businessName: string;
    counterpartyName: string;
    value: string;
    billingCycle: string;
    startDate: string;
    endDate: string;
    noticePeriodDays: number;
    privacyLaw: string;
  }
): string {
  return template
    .replaceAll('{{businessName}}', vars.businessName || 'Organisation')
    .replaceAll('{{counterpartyName}}', vars.counterpartyName || '[Counterparty Name]')
    .replaceAll('{{value}}', vars.value || '0')
    .replaceAll('{{billingCycle}}', vars.billingCycle || 'monthly')
    .replaceAll('{{startDate}}', vars.startDate || '')
    .replaceAll('{{endDate}}', vars.endDate || '')
    .replaceAll('{{noticePeriodDays}}', String(vars.noticePeriodDays ?? 30))
    .replaceAll('{{privacyLaw}}', vars.privacyLaw || 'POPIA');
}

export function addMonthsIso(dateIso: string, months: number): string {
  const base = dateIso ? new Date(`${dateIso}T00:00:00`) : new Date();
  base.setMonth(base.getMonth() + months);
  return base.toISOString().slice(0, 10);
}

export function getDaysUntil(dateIso: string): number {
  if (!dateIso) return 0;
  const target = new Date(`${dateIso}T00:00:00`).getTime();
  const today = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00`).getTime();
  return Math.ceil((target - today) / (1000 * 60 * 60 * 24));
}

export function createDefaultContracts(
  sector: Sector,
  country: CountryCode,
  businessName: string
): ContractRecord[] {
  const today = new Date().toISOString().slice(0, 10);
  const yearEnd = addMonthsIso(today, 12);
  const law = country === 'UG' ? 'Uganda DPPA' : 'POPIA';

  if (sector === 'school') {
    return [
      {
        id: 'ctr_school_01',
        referenceCode: 'CTR-101',
        title: 'Standard Learner Enrolment & Fee Agreement',
        category: 'enrolment_agreement',
        status: 'awaiting_signature',
        counterpartyName: country === 'UG' ? 'Sarah Namukasa' : 'Nomsa Ndlovu',
        counterpartyRole: 'Parent / Legal Guardian',
        counterpartyPhone: country === 'UG' ? '+256 772 555 021' : '+27 82 555 0114',
        value: country === 'UG' ? 550000 : 2800,
        billingCycle: 'termly',
        startDate: today,
        endDate: yearEnd,
        autoRenew: true,
        noticePeriodDays: 30,
        ownerName: businessName,
        bodyText: renderContractTemplate(CONTRACT_TEMPLATES[0].bodyTemplate, {
          businessName,
          counterpartyName: country === 'UG' ? 'Sarah Namukasa' : 'Nomsa Ndlovu',
          value: country === 'UG' ? 'UGX 550,000' : 'R2,800',
          billingCycle: 'Termly',
          startDate: today,
          endDate: yearEnd,
          noticePeriodDays: 30,
          privacyLaw: law,
        }),
        tags: ['enrolment', 'fees', law.toLowerCase()],
        auditTrail: [
          {
            id: 'aud_1',
            timestamp: new Date().toISOString(),
            actor: 'System',
            action: 'Draft created from standard school template',
          },
        ],
        createdAt: today,
        updatedAt: today,
      },
    ];
  }

  return [
    {
      id: 'ctr_salon_01',
      referenceCode: 'CTR-201',
      title: 'Chair 2 Independent Rental Lease',
      category: 'chair_lease',
      status: 'active',
      counterpartyName: 'Lindiwe Khumalo',
      counterpartyRole: 'Chair Renter / Stylist',
      counterpartyPhone: country === 'UG' ? '+256 772 555 088' : '+27 82 555 0188',
      value: country === 'UG' ? 250000 : 1200,
      billingCycle: 'monthly',
      depositAmount: country === 'UG' ? 250000 : 1200,
      startDate: today,
      endDate: yearEnd,
      autoRenew: true,
      noticePeriodDays: 30,
      ownerName: businessName,
      bodyText: renderContractTemplate(CONTRACT_TEMPLATES[2].bodyTemplate, {
        businessName,
        counterpartyName: 'Lindiwe Khumalo',
        value: country === 'UG' ? 'UGX 250,000' : 'R1,200',
        billingCycle: 'Monthly',
        startDate: today,
        endDate: yearEnd,
        noticePeriodDays: 30,
        privacyLaw: law,
      }),
      signedAt: today,
      signedByName: 'Lindiwe Khumalo',
      tags: ['chair-rent', 'stylist'],
      auditTrail: [
        {
          id: 'aud_s1',
          timestamp: new Date().toISOString(),
          actor: 'System',
          action: 'Seeded active chair lease example',
        },
      ],
      createdAt: today,
      updatedAt: today,
    },
  ];
}
