export type GlAccountType = 'asset' | 'liability' | 'equity' | 'revenue' | 'expense';
export type GlNormalBalance = 'debit' | 'credit';
export type JournalEntryStatus = 'posted' | 'reversed';
export type JournalSourceType =
  | 'manual'
  | 'invoice'
  | 'payment'
  | 'bill'
  | 'bill_payment'
  | 'wallet'
  | 'reversal';

export interface GlAccount {
  id: string;
  tenantId: string;
  code: string;
  name: string;
  type: GlAccountType;
  normalBalance: GlNormalBalance;
  currency: string;
  description: string;
  isSystem: boolean;
  active: boolean;
  createdAt: string;
}

export interface GlAccountBalance extends GlAccount {
  debitTotalCents: number;
  creditTotalCents: number;
  balanceCents: number;
}

export interface JournalLine {
  id: string;
  entryId: string;
  accountId: string;
  accountCode: string;
  accountName: string;
  debitCents: number;
  creditCents: number;
  memo: string;
  contactRef?: string;
}

export interface JournalEntry {
  id: string;
  tenantId: string;
  entryNumber: string;
  entryDate: string; // YYYY-MM-DD
  memo: string;
  reference: string;
  sourceType: JournalSourceType;
  sourceId?: string;
  idempotencyKey?: string;
  currency: string;
  status: JournalEntryStatus;
  reversedByEntryId?: string;
  reversalOfEntryId?: string;
  createdBy: string;
  postedAt: string;
  totalDebitCents: number;
  totalCreditCents: number;
  lines: JournalLine[];
}

export interface AccountingOverview {
  storageMode: 'postgresql_normalized' | 'json_file_fallback';
  currency: string;
  accounts: GlAccountBalance[];
  entries: JournalEntry[];
  trialBalance: {
    totalDebitCents: number;
    totalCreditCents: number;
    differenceCents: number;
    balanced: boolean;
  };
  profitAndLoss: {
    revenueCents: number;
    expenseCents: number;
    netIncomeCents: number;
  };
  balanceSheet: {
    assetsCents: number;
    liabilitiesCents: number;
    equityCents: number; // includes current-period net income
    equationBalanced: boolean;
    equationDifferenceCents: number;
  };
  tables: string[];
}

export interface CreateGlAccountInput {
  code: string;
  name: string;
  type: GlAccountType;
  description?: string;
  currency?: string;
}

export interface CreateJournalLineInput {
  accountId: string;
  debitCents: number;
  creditCents: number;
  memo?: string;
  contactRef?: string;
}

export interface CreateJournalEntryInput {
  entryDate: string;
  memo: string;
  reference?: string;
  currency?: string;
  idempotencyKey?: string;
  sourceType?: JournalSourceType;
  sourceId?: string;
  lines: CreateJournalLineInput[];
}

export function normalBalanceForType(type: GlAccountType): GlNormalBalance {
  return type === 'asset' || type === 'expense' ? 'debit' : 'credit';
}

export const DEFAULT_CHART_OF_ACCOUNTS: Array<{
  code: string;
  name: string;
  type: GlAccountType;
  description: string;
}> = [
  { code: '1000', name: 'Cash & Bank', type: 'asset', description: 'Primary business bank account and cash on hand' },
  { code: '1020', name: 'Verto Virtual Wallet', type: 'asset', description: 'Prepaid wallet balance backing virtual staff cards and payouts' },
  { code: '1100', name: 'Accounts Receivable', type: 'asset', description: 'Unpaid customer and tuition invoices' },
  { code: '2000', name: 'Accounts Payable', type: 'liability', description: 'Approved supplier bills and reimbursements owed' },
  { code: '2100', name: 'Prepaid & Store Credits', type: 'liability', description: 'Customer credit packs and advance deposits' },
  { code: '2200', name: 'Tax / VAT Payable', type: 'liability', description: 'Collected sales tax or VAT payable to authorities' },
  { code: '3000', name: 'Owner Equity', type: 'equity', description: 'Owner contributions and opening capital' },
  { code: '3100', name: 'Retained Earnings', type: 'equity', description: 'Accumulated prior-period earnings' },
  { code: '4000', name: 'Service & Tuition Revenue', type: 'revenue', description: 'Primary operating income from bookings, classes, and fees' },
  { code: '4100', name: 'Product & Package Sales', type: 'revenue', description: 'Retail products, add-ons, and bundles' },
  { code: '4200', name: 'Chair & Space Rental Income', type: 'revenue', description: 'Booth, chair, hall, or room rental income' },
  { code: '5000', name: 'Operating Expenses', type: 'expense', description: 'General business operating costs' },
  { code: '5100', name: 'Staff & Driver Fuel / Travel', type: 'expense', description: 'Expenses from staff cards, fuel slips, and field travel' },
  { code: '5200', name: 'Supplies & Inventory', type: 'expense', description: 'Consumables, stock, and classroom materials' },
  { code: '5300', name: 'Software, Domains & Hosting', type: 'expense', description: 'OmniGrow subscriptions, Enhance hosting, and domains' },
  { code: '5400', name: 'Utilities & Facilities', type: 'expense', description: 'Rent, electricity, water, and internet' },
  { code: '5500', name: 'Bank & Payment Fees', type: 'expense', description: 'Card processing, transfer, and FX fees' },
];
