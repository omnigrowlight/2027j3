import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpenCheck,
  CheckCircle2,
  AlertTriangle,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  X,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import type {
  AccountingOverview,
  GlAccountBalance,
  GlAccountType,
  JournalEntry,
} from '../types/accounting';
import { saasApi } from '../utils/saasApi';

interface AccountingLedgerViewProps {
  tenantId?: string;
  currency: 'ZAR' | 'UGX';
  businessName: string;
  onNotify: (msg: string) => void;
}

type SubTab = 'statements' | 'journals' | 'accounts' | 'trial_balance';

function fmtMoney(cents: number, currency: string): string {
  const value = cents / 100;
  try {
    return new Intl.NumberFormat(currency === 'UGX' ? 'en-UG' : 'en-ZA', {
      style: 'currency',
      currency: currency === 'UGX' ? 'UGX' : 'ZAR',
      minimumFractionDigits: currency === 'UGX' ? 0 : 2,
      maximumFractionDigits: currency === 'UGX' ? 0 : 2,
    }).format(value);
  } catch {
    return `${currency} ${value.toFixed(2)}`;
  }
}

function parseAmountToCents(raw: string): number {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.round(num * 100);
}

const ACCOUNT_TYPE_LABELS: Record<GlAccountType, string> = {
  asset: 'Assets',
  liability: 'Liabilities',
  equity: 'Equity',
  revenue: 'Revenue',
  expense: 'Expenses',
};

const ACCOUNT_TYPE_ORDER: GlAccountType[] = ['asset', 'liability', 'equity', 'revenue', 'expense'];

interface DraftLine {
  key: string;
  accountId: string;
  debit: string;
  credit: string;
  memo: string;
}

export function AccountingLedgerView({
  tenantId,
  currency,
  businessName,
  onNotify,
}: AccountingLedgerViewProps) {
  const [subTab, setSubTab] = useState<SubTab>('statements');
  const [overview, setOverview] = useState<AccountingOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [expandedEntryId, setExpandedEntryId] = useState<string | null>(null);

  // New Journal Entry modal
  const [showEntryModal, setShowEntryModal] = useState(false);
  const [entryDate, setEntryDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [entryMemo, setEntryMemo] = useState('');
  const [entryRef, setEntryRef] = useState('');
  const [draftLines, setDraftLines] = useState<DraftLine[]>([]);
  const [posting, setPosting] = useState(false);

  // New Account modal
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [acctCode, setAcctCode] = useState('');
  const [acctName, setAcctName] = useState('');
  const [acctType, setAcctType] = useState<GlAccountType>('expense');
  const [acctDesc, setAcctDesc] = useState('');
  const [savingAccount, setSavingAccount] = useState(false);

  const loadOverview = useCallback(async () => {
    if (!tenantId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await saasApi.getAccountingOverview(tenantId);
      setOverview(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load accounting ledger.');
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const activeCurrency = overview?.currency || currency;

  const groupedAccounts = useMemo(() => {
    const map = new Map<GlAccountType, GlAccountBalance[]>();
    for (const t of ACCOUNT_TYPE_ORDER) map.set(t, []);
    for (const a of overview?.accounts ?? []) {
      const bucket = map.get(a.type) ?? [];
      bucket.push(a);
      map.set(a.type, bucket);
    }
    return map;
  }, [overview]);

  const filteredEntries = useMemo(() => {
    const list = overview?.entries ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (e) =>
        e.entryNumber.toLowerCase().includes(q) ||
        e.memo.toLowerCase().includes(q) ||
        e.reference.toLowerCase().includes(q) ||
        e.lines.some((l) => l.accountName.toLowerCase().includes(q) || l.accountCode.toLowerCase().includes(q))
    );
  }, [overview, search]);

  const openNewEntry = () => {
    const accts = (overview?.accounts ?? []).filter((a) => a.active);
    const first = accts[0]?.id ?? '';
    const second = accts.find((a) => a.type === 'revenue')?.id ?? accts[1]?.id ?? '';
    setEntryDate(new Date().toISOString().slice(0, 10));
    setEntryMemo('');
    setEntryRef('');
    setDraftLines([
      { key: `ln_${Date.now()}_1`, accountId: first, debit: '', credit: '', memo: '' },
      { key: `ln_${Date.now()}_2`, accountId: second, debit: '', credit: '', memo: '' },
    ]);
    setShowEntryModal(true);
  };

  const draftTotals = useMemo(() => {
    let debit = 0;
    let credit = 0;
    for (const l of draftLines) {
      debit += parseAmountToCents(l.debit);
      credit += parseAmountToCents(l.credit);
    }
    return { debit, credit, diff: debit - credit, balanced: debit > 0 && debit === credit };
  }, [draftLines]);

  const handleSyncWorkspace = async () => {
    if (!tenantId) return;
    setSyncing(true);
    try {
      const res = await saasApi.syncWorkspaceAccounting(tenantId);
      setOverview(res.overview);
      onNotify(
        res.postedCount > 0
          ? `Posted ${res.postedCount} balanced journal ${res.postedCount === 1 ? 'entry' : 'entries'} (${res.skippedCount} already synced).`
          : 'All workspace invoices, payments, and bills are already posted to the ledger.'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not sync workspace transactions.');
    } finally {
      setSyncing(false);
    }
  };

  const handlePostEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenantId || !draftTotals.balanced) return;
    setPosting(true);
    try {
      const lines = draftLines
        .map((l) => ({
          accountId: l.accountId,
          debitCents: parseAmountToCents(l.debit),
          creditCents: parseAmountToCents(l.credit),
          memo: l.memo.trim(),
        }))
        .filter((l) => l.debitCents > 0 || l.creditCents > 0);
      await saasApi.postJournalEntry(tenantId, {
        entryDate,
        memo: entryMemo.trim(),
        reference: entryRef.trim(),
        currency: activeCurrency,
        lines,
      });
      setShowEntryModal(false);
      onNotify('Posted balanced journal entry.');
      await loadOverview();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not post journal entry.');
    } finally {
      setPosting(false);
    }
  };

  const handleReverse = async (entry: JournalEntry) => {
    if (!tenantId) return;
    try {
      const res = await saasApi.reverseJournalEntry(tenantId, entry.id);
      onNotify(`Reversed ${entry.entryNumber} with ${res.entry.entryNumber}.`);
      await loadOverview();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not reverse entry.');
    }
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenantId) return;
    setSavingAccount(true);
    try {
      await saasApi.createGlAccount(tenantId, {
        code: acctCode.trim(),
        name: acctName.trim(),
        type: acctType,
        description: acctDesc.trim(),
        currency: activeCurrency,
      });
      setShowAccountModal(false);
      setAcctCode('');
      setAcctName('');
      setAcctDesc('');
      onNotify('Added account to chart of accounts.');
      await loadOverview();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not create account.');
    } finally {
      setSavingAccount(false);
    }
  };

  if (!tenantId) {
    return (
      <div className="bg-white border border-[#E4E7EC] rounded-xl p-8 text-center">
        <BookOpenCheck className="w-8 h-8 text-[#0F766E] mx-auto mb-3" />
        <h2 className="text-lg font-semibold text-[#0F172A]">Double-entry accounting ledger</h2>
        <p className="text-sm text-[#64748B] mt-1 max-w-md mx-auto">
          Sign into a workspace account to post balanced debit and credit journals, sync invoices and bills, and inspect your trial balance.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-[#0F172A]">Accounting ledger</h1>
            {overview && (
              <span
                className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full ${
                  overview.trialBalance.balanced
                    ? 'bg-[#F0FDFA] text-[#0F766E] border border-[#CCFBF1]'
                    : 'bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]'
                }`}
              >
                {overview.trialBalance.balanced ? (
                  <CheckCircle2 className="w-3 h-3" />
                ) : (
                  <AlertTriangle className="w-3 h-3" />
                )}
                {overview.trialBalance.balanced ? 'Balanced' : 'Out of balance'}
              </span>
            )}
          </div>
          <p className="text-sm text-[#64748B] mt-0.5">
            Double-entry general ledger for {businessName} — every journal enforces equal debits and credits in whole cents.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleSyncWorkspace()}
            disabled={syncing || loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-[#E4E7EC] text-[#0F172A] rounded-lg hover:bg-[#F8FAFC] disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Syncing…' : 'Sync invoices & bills'}
          </button>
          <button
            type="button"
            onClick={openNewEntry}
            disabled={!overview?.accounts.length}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#0F766E] text-white rounded-lg hover:bg-[#0D625C] disabled:opacity-50 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New journal entry
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-sm rounded-lg px-4 py-3 flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadOverview()}
            className="text-xs font-semibold underline cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E4E7EC] rounded-xl p-4">
          <div className="text-xs font-medium text-[#64748B]">Trial balance (DR / CR)</div>
          <div className="text-lg font-bold text-[#0F172A] mt-1 tabular-nums">
            {fmtMoney(overview?.trialBalance.totalDebitCents ?? 0, activeCurrency)}
          </div>
          <div className="text-[11px] text-[#64748B] mt-0.5 tabular-nums">
            Difference: {fmtMoney(overview?.trialBalance.differenceCents ?? 0, activeCurrency)}
          </div>
        </div>
        <div className="bg-white border border-[#E4E7EC] rounded-xl p-4">
          <div className="text-xs font-medium text-[#64748B]">Net income (P&amp;L)</div>
          <div
            className={`text-lg font-bold mt-1 tabular-nums ${
              (overview?.profitAndLoss.netIncomeCents ?? 0) >= 0 ? 'text-[#0F766E]' : 'text-[#B91C1C]'
            }`}
          >
            {fmtMoney(overview?.profitAndLoss.netIncomeCents ?? 0, activeCurrency)}
          </div>
          <div className="text-[11px] text-[#64748B] mt-0.5 tabular-nums">
            Rev {fmtMoney(overview?.profitAndLoss.revenueCents ?? 0, activeCurrency)} · Exp{' '}
            {fmtMoney(overview?.profitAndLoss.expenseCents ?? 0, activeCurrency)}
          </div>
        </div>
        <div className="bg-white border border-[#E4E7EC] rounded-xl p-4">
          <div className="text-xs font-medium text-[#64748B]">Total assets</div>
          <div className="text-lg font-bold text-[#0F172A] mt-1 tabular-nums">
            {fmtMoney(overview?.balanceSheet.assetsCents ?? 0, activeCurrency)}
          </div>
          <div className="text-[11px] text-[#64748B] mt-0.5">Cash, Verto wallet, receivables</div>
        </div>
        <div className="bg-white border border-[#E4E7EC] rounded-xl p-4">
          <div className="text-xs font-medium text-[#64748B]">Liabilities + equity</div>
          <div className="text-lg font-bold text-[#0F172A] mt-1 tabular-nums">
            {fmtMoney(
              (overview?.balanceSheet.liabilitiesCents ?? 0) + (overview?.balanceSheet.equityCents ?? 0),
              activeCurrency
            )}
          </div>
          <div className="text-[11px] text-[#0F766E] mt-0.5">
            {overview?.balanceSheet.equationBalanced ? 'A = L + E verified' : 'Check balancing entries'}
          </div>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-1 border-b border-[#E4E7EC]">
        {(
          [
            { id: 'statements', label: 'Statements' },
            { id: 'journals', label: `Journal entries (${overview?.entries.length ?? 0})` },
            { id: 'accounts', label: `Chart of accounts (${overview?.accounts.length ?? 0})` },
            { id: 'trial_balance', label: 'Trial balance' },
          ] as Array<{ id: SubTab; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSubTab(tab.id)}
            className={`px-3.5 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
              subTab === tab.id
                ? 'border-[#0F766E] text-[#0F766E]'
                : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading && !overview ? (
        <div className="bg-white border border-[#E4E7EC] rounded-xl p-8 text-sm text-[#64748B] text-center">
          Loading general ledger…
        </div>
      ) : subTab === 'statements' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-[#E4E7EC] rounded-xl p-5">
            <h2 className="text-sm font-semibold text-[#0F172A] mb-3">Income Statement (Profit &amp; Loss)</h2>
            <div className="space-y-2 text-sm">
              <div className="flex items-center justify-between py-1.5 border-b border-[#F1F5F9]">
                <span className="text-[#475569]">Total revenue</span>
                <span className="font-semibold tabular-nums text-[#0F172A]">
                  {fmtMoney(overview?.profitAndLoss.revenueCents ?? 0, activeCurrency)}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-[#F1F5F9]">
                <span className="text-[#475569]">Total expenses</span>
                <span className="font-semibold tabular-nums text-[#0F172A]">
                  {fmtMoney(overview?.profitAndLoss.expenseCents ?? 0, activeCurrency)}
                </span>
              </div>
              <div className="flex items-center justify-between pt-2 text-base">
                <span className="font-semibold text-[#0F172A]">Net income</span>
                <span
                  className={`font-bold tabular-nums ${
                    (overview?.profitAndLoss.netIncomeCents ?? 0) >= 0 ? 'text-[#0F766E]' : 'text-[#B91C1C]'
                  }`}
                >
                  {fmtMoney(overview?.profitAndLoss.netIncomeCents ?? 0, activeCurrency)}
                </span>
              </div>
            </div>
            {(overview?.entries.length ?? 0) === 0 && (
              <div className="mt-4 pt-4 border-t border-[#F1F5F9] text-xs text-[#64748B]">
                No journal entries posted yet. Click <strong>Sync invoices &amp; bills</strong> to post your existing workspace activity automatically, or create a manual entry.
              </div>
            )}
          </div>

          <div className="bg-white border border-[#E4E7EC] rounded-xl p-5">
            <h2 className="text-sm font-semibold text-[#0F172A] mb-3">Balance Sheet Summary</h2>
            <div className="space-y-2 text-sm">
              <div className="flex items-center justify-between py-1.5 border-b border-[#F1F5F9]">
                <span className="text-[#475569]">Assets</span>
                <span className="font-semibold tabular-nums text-[#0F172A]">
                  {fmtMoney(overview?.balanceSheet.assetsCents ?? 0, activeCurrency)}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-[#F1F5F9]">
                <span className="text-[#475569]">Liabilities</span>
                <span className="font-semibold tabular-nums text-[#0F172A]">
                  {fmtMoney(overview?.balanceSheet.liabilitiesCents ?? 0, activeCurrency)}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-[#F1F5F9]">
                <span className="text-[#475569]">Equity (incl. net income)</span>
                <span className="font-semibold tabular-nums text-[#0F172A]">
                  {fmtMoney(overview?.balanceSheet.equityCents ?? 0, activeCurrency)}
                </span>
              </div>
              <div className="flex items-center justify-between pt-2 text-xs text-[#0F766E]">
                <span className="font-medium">Accounting equation</span>
                <span className="font-semibold">
                  {overview?.balanceSheet.equationBalanced ? 'Assets = Liabilities + Equity ✓' : 'Out of balance'}
                </span>
              </div>
            </div>
          </div>
        </div>
      ) : subTab === 'journals' ? (
        <div className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
          <div className="p-4 border-b border-[#E4E7EC] flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search number, memo, or account…"
                className="w-full pl-9 pr-3 py-1.5 text-sm border border-[#E4E7EC] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
              />
            </div>
            <div className="text-xs text-[#64748B]">
              Posted entries are immutable. Use <strong>Reverse</strong> to correct an entry.
            </div>
          </div>

          {filteredEntries.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#64748B]">
              No journal entries match your view.
            </div>
          ) : (
            <div className="divide-y divide-[#E4E7EC]">
              {filteredEntries.map((entry) => {
                const expanded = expandedEntryId === entry.id;
                return (
                  <div key={entry.id} className="bg-white">
                    <button
                      type="button"
                      onClick={() => setExpandedEntryId(expanded ? null : entry.id)}
                      className="w-full px-4 py-3 flex items-center justify-between gap-4 hover:bg-[#F8FAFC] text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {expanded ? (
                          <ChevronDown className="w-4 h-4 text-[#64748B] shrink-0" />
                        ) : (
                          <ChevronRight className="w-4 h-4 text-[#64748B] shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-mono font-semibold text-[#0F172A]">
                              {entry.entryNumber}
                            </span>
                            <span className="text-xs text-[#64748B]">{entry.entryDate}</span>
                            <span className="text-[10px] uppercase tracking-wide font-medium px-1.5 py-0.5 rounded bg-[#F1F5F9] text-[#475569]">
                              {entry.sourceType.replace('_', ' ')}
                            </span>
                            {entry.status === 'reversed' && (
                              <span className="text-[10px] uppercase tracking-wide font-medium px-1.5 py-0.5 rounded bg-[#FEF3C7] text-[#B45309]">
                                Reversed
                              </span>
                            )}
                          </div>
                          <div className="text-sm text-[#334155] truncate mt-0.5">{entry.memo}</div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-sm font-semibold tabular-nums text-[#0F172A]">
                          {fmtMoney(entry.totalDebitCents, entry.currency)}
                        </div>
                        <div className="text-[11px] text-[#64748B]">{entry.lines.length} lines</div>
                      </div>
                    </button>

                    {expanded && (
                      <div className="px-4 pb-4 pt-1 bg-[#F8FAFC] border-t border-[#F1F5F9]">
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs">
                            <thead>
                              <tr className="text-[#64748B] border-b border-[#E4E7EC]">
                                <th className="py-2 text-left font-medium">Account</th>
                                <th className="py-2 text-left font-medium">Memo</th>
                                <th className="py-2 text-right font-medium">Debit</th>
                                <th className="py-2 text-right font-medium">Credit</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#E4E7EC]/60">
                              {entry.lines.map((l) => (
                                <tr key={l.id}>
                                  <td className="py-2 text-[#0F172A] font-medium">
                                    <span className="font-mono text-[#64748B] mr-1.5">{l.accountCode}</span>
                                    {l.accountName}
                                  </td>
                                  <td className="py-2 text-[#64748B]">{l.memo || '—'}</td>
                                  <td className="py-2 text-right tabular-nums text-[#0F172A]">
                                    {l.debitCents > 0 ? fmtMoney(l.debitCents, entry.currency) : '—'}
                                  </td>
                                  <td className="py-2 text-right tabular-nums text-[#0F172A]">
                                    {l.creditCents > 0 ? fmtMoney(l.creditCents, entry.currency) : '—'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        <div className="mt-3 flex items-center justify-between text-xs text-[#64748B]">
                          <span>Posted by {entry.createdBy || 'system'}</span>
                          {entry.status === 'posted' && entry.sourceType !== 'reversal' && (
                            <button
                              type="button"
                              onClick={() => void handleReverse(entry)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#B45309] bg-[#FEF3C7] hover:bg-[#FDE68A] rounded-md cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" />
                              Reverse entry
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : subTab === 'accounts' ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-sm text-[#64748B]">Standard double-entry accounts pre-configured for schools and service businesses.</p>
            <button
              type="button"
              onClick={() => setShowAccountModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white border border-[#E4E7EC] text-[#0F172A] rounded-lg hover:bg-[#F8FAFC] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add account
            </button>
          </div>
          {ACCOUNT_TYPE_ORDER.map((type) => {
            const list = groupedAccounts.get(type) ?? [];
            if (!list.length) return null;
            return (
              <div key={type} className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
                <div className="px-4 py-2.5 bg-[#F8FAFC] border-b border-[#E4E7EC] text-xs font-semibold uppercase tracking-wide text-[#475569]">
                  {ACCOUNT_TYPE_LABELS[type]}
                </div>
                <div className="divide-y divide-[#F1F5F9]">
                  {list.map((a) => (
                    <div key={a.id} className="px-4 py-2.5 flex items-center justify-between gap-4 text-sm">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs text-[#64748B]">{a.code}</span>
                          <span className="font-medium text-[#0F172A]">{a.name}</span>
                          {!a.active && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#F1F5F9] text-[#64748B]">
                              Inactive
                            </span>
                          )}
                        </div>
                        {a.description && (
                          <div className="text-xs text-[#64748B] truncate">{a.description}</div>
                        )}
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-semibold tabular-nums text-[#0F172A]">
                          {fmtMoney(a.balanceCents, activeCurrency)}
                        </div>
                        <div className="text-[10px] uppercase text-[#94A3B8]">
                          Normal {a.normalBalance}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#F8FAFC] border-b border-[#E4E7EC] text-xs text-[#64748B]">
                <tr>
                  <th className="px-4 py-3 text-left font-medium">Code</th>
                  <th className="px-4 py-3 text-left font-medium">Account</th>
                  <th className="px-4 py-3 text-left font-medium">Type</th>
                  <th className="px-4 py-3 text-right font-medium">Total Debits</th>
                  <th className="px-4 py-3 text-right font-medium">Total Credits</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {(overview?.accounts ?? []).map((a) => (
                  <tr key={a.id}>
                    <td className="px-4 py-2.5 font-mono text-xs text-[#64748B]">{a.code}</td>
                    <td className="px-4 py-2.5 text-[#0F172A] font-medium">{a.name}</td>
                    <td className="px-4 py-2.5 text-xs capitalize text-[#64748B]">{a.type}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-[#0F172A]">
                      {fmtMoney(a.debitTotalCents, activeCurrency)}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-[#0F172A]">
                      {fmtMoney(a.creditTotalCents, activeCurrency)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-[#F8FAFC] border-t-2 border-[#E4E7EC] font-semibold">
                <tr>
                  <td colSpan={3} className="px-4 py-3 text-[#0F172A]">
                    Totals ({overview?.trialBalance.balanced ? 'Balanced' : 'Mismatch'})
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-[#0F172A]">
                    {fmtMoney(overview?.trialBalance.totalDebitCents ?? 0, activeCurrency)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-[#0F172A]">
                    {fmtMoney(overview?.trialBalance.totalCreditCents ?? 0, activeCurrency)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* New Journal Entry Modal */}
      {showEntryModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handlePostEntry(e)}
            className="bg-white rounded-2xl shadow-xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-[#E4E7EC] flex items-center justify-between">
              <h2 className="text-base font-bold text-[#0F172A]">Post journal entry</h2>
              <button
                type="button"
                onClick={() => setShowEntryModal(false)}
                className="p-1.5 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block text-xs font-medium text-[#475569]">
                  Date
                  <input
                    type="date"
                    required
                    value={entryDate}
                    onChange={(e) => setEntryDate(e.target.value)}
                    className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
                  />
                </label>
                <label className="block text-xs font-medium text-[#475569] sm:col-span-2">
                  Memo / Description
                  <input
                    type="text"
                    required
                    value={entryMemo}
                    onChange={(e) => setEntryMemo(e.target.value)}
                    placeholder="e.g., Driver fuel card top-up from business bank"
                    className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
                  />
                </label>
              </div>
              <label className="block text-xs font-medium text-[#475569]">
                Reference (optional)
                <input
                  type="text"
                  value={entryRef}
                  onChange={(e) => setEntryRef(e.target.value)}
                  placeholder="Receipt or transfer ref"
                  className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
                />
              </label>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#334155]">Journal lines</span>
                  <button
                    type="button"
                    onClick={() =>
                      setDraftLines((curr) => [
                        ...curr,
                        {
                          key: `ln_${Date.now()}_${curr.length + 1}`,
                          accountId: overview?.accounts[0]?.id ?? '',
                          debit: '',
                          credit: '',
                          memo: '',
                        },
                      ])
                    }
                    className="text-xs font-medium text-[#0F766E] hover:underline cursor-pointer"
                  >
                    + Add line
                  </button>
                </div>
                {draftLines.map((line, idx) => (
                  <div key={line.key} className="grid grid-cols-12 gap-2 items-center">
                    <select
                      value={line.accountId}
                      onChange={(e) =>
                        setDraftLines((curr) =>
                          curr.map((row) =>
                            row.key === line.key ? { ...row, accountId: e.target.value } : row
                          )
                        )
                      }
                      className="col-span-5 px-2.5 py-2 text-xs border border-[#E4E7EC] rounded-lg bg-white"
                    >
                      {(overview?.accounts ?? [])
                        .filter((a) => a.active)
                        .map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.code} · {a.name}
                          </option>
                        ))}
                    </select>
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder="Debit"
                      value={line.debit}
                      onChange={(e) =>
                        setDraftLines((curr) =>
                          curr.map((row) =>
                            row.key === line.key
                              ? { ...row, debit: e.target.value, credit: e.target.value ? '' : row.credit }
                              : row
                          )
                        )
                      }
                      className="col-span-3 px-2.5 py-2 text-xs border border-[#E4E7EC] rounded-lg text-right tabular-nums"
                    />
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder="Credit"
                      value={line.credit}
                      onChange={(e) =>
                        setDraftLines((curr) =>
                          curr.map((row) =>
                            row.key === line.key
                              ? { ...row, credit: e.target.value, debit: e.target.value ? '' : row.debit }
                              : row
                          )
                        )
                      }
                      className="col-span-3 px-2.5 py-2 text-xs border border-[#E4E7EC] rounded-lg text-right tabular-nums"
                    />
                    <button
                      type="button"
                      disabled={draftLines.length <= 2}
                      onClick={() =>
                        setDraftLines((curr) => curr.filter((_, i) => i !== idx))
                      }
                      aria-label="Remove line"
                      className="col-span-1 p-2 text-[#94A3B8] hover:text-[#B91C1C] disabled:opacity-30 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="bg-[#F8FAFC] border border-[#E4E7EC] rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-4 tabular-nums">
                  <span>
                    Debits: <strong>{fmtMoney(draftTotals.debit, activeCurrency)}</strong>
                  </span>
                  <span>
                    Credits: <strong>{fmtMoney(draftTotals.credit, activeCurrency)}</strong>
                  </span>
                </div>
                <span
                  className={`font-semibold ${
                    draftTotals.balanced ? 'text-[#0F766E]' : 'text-[#B45309]'
                  }`}
                >
                  {draftTotals.balanced
                    ? 'Balanced — ready to post'
                    : `Difference: ${fmtMoney(Math.abs(draftTotals.diff), activeCurrency)}`}
                </span>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-[#E4E7EC] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowEntryModal(false)}
                className="px-4 py-2 text-sm text-[#475569] hover:text-[#0F172A] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={posting || !draftTotals.balanced || !entryMemo.trim()}
                className="px-4 py-2 text-sm font-semibold bg-[#0F766E] text-white rounded-lg hover:bg-[#0D625C] disabled:opacity-50 cursor-pointer"
              >
                {posting ? 'Posting…' : 'Post journal entry'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add GL Account Modal */}
      {showAccountModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleCreateAccount(e)}
            className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-[#E4E7EC] flex items-center justify-between">
              <h2 className="text-base font-bold text-[#0F172A]">Add ledger account</h2>
              <button
                type="button"
                onClick={() => setShowAccountModal(false)}
                className="p-1.5 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-3">
              <label className="block text-xs font-medium text-[#475569]">
                Account code
                <input
                  type="text"
                  required
                  value={acctCode}
                  onChange={(e) => setAcctCode(e.target.value)}
                  placeholder="e.g., 5150"
                  className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
                />
              </label>
              <label className="block text-xs font-medium text-[#475569]">
                Account name
                <input
                  type="text"
                  required
                  value={acctName}
                  onChange={(e) => setAcctName(e.target.value)}
                  placeholder="e.g., Delivery & Courier"
                  className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
                />
              </label>
              <label className="block text-xs font-medium text-[#475569]">
                Account type
                <select
                  value={acctType}
                  onChange={(e) => setAcctType(e.target.value as GlAccountType)}
                  className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg bg-white"
                >
                  {ACCOUNT_TYPE_ORDER.map((t) => (
                    <option key={t} value={t}>
                      {ACCOUNT_TYPE_LABELS[t]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-medium text-[#475569]">
                Description (optional)
                <input
                  type="text"
                  value={acctDesc}
                  onChange={(e) => setAcctDesc(e.target.value)}
                  placeholder="Short note on when to use this account"
                  className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
                />
              </label>
            </div>
            <div className="px-6 py-4 border-t border-[#E4E7EC] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAccountModal(false)}
                className="px-4 py-2 text-sm text-[#475569] hover:text-[#0F172A] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingAccount || !acctCode.trim() || !acctName.trim()}
                className="px-4 py-2 text-sm font-semibold bg-[#0F766E] text-white rounded-lg hover:bg-[#0D625C] disabled:opacity-50 cursor-pointer"
              >
                {savingAccount ? 'Saving…' : 'Save account'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
