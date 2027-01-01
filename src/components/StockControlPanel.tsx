import React, { useMemo, useState } from 'react';
import type { OmniGrowData } from '../types/omnigrow';
import { LOW_STOCK_LEVEL, changeStock, stockRows, type StockReason } from '../utils/inventory';

interface Props {
  data: OmniGrowData;
  onUpdateData: (updater: (prev: OmniGrowData) => OmniGrowData) => void;
  onNotify: (msg: string) => void;
}

const ACTIONS: Array<{ id: StockReason; label: string }> = [
  { id: 'received', label: 'Receive stock' },
  { id: 'return', label: 'Customer return' },
  { id: 'damaged', label: 'Damaged / lost' },
  { id: 'count', label: 'Stock count (set total)' },
];

const field = 'h-9 px-3 text-sm bg-white border border-[#D0D5DD] rounded-lg';

export const StockControlPanel: React.FC<Props> = ({ data, onUpdateData, onNotify }) => {
  const rows = useMemo(() => stockRows(data), [data]);
  const [key, setKey] = useState('');
  const [reason, setReason] = useState<StockReason>('received');
  const [qty, setQty] = useState('');
  const [note, setNote] = useState('');
  const [lowOnly, setLowOnly] = useState(false);

  const keyOf = (r: { productId: string; variantId?: string }) => `${r.productId}::${r.variantId ?? ''}`;
  const low = rows.filter((r) => r.onHand <= LOW_STOCK_LEVEL);
  const movements = data.stockMovements ?? [];

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const row = rows.find((r) => keyOf(r) === key);
    const n = Number(qty);
    if (!row || !Number.isInteger(n) || n < 0 || (reason !== 'count' && n === 0)) {
      onNotify('Choose a product and enter a whole number.');
      return;
    }
    if (reason === 'damaged' && n > row.onHand) {
      onNotify(`Only ${row.onHand} in stock.`);
      return;
    }
    const delta = reason === 'count' ? n - row.onHand : reason === 'damaged' ? -n : n;
    onUpdateData((prev) => changeStock(prev, row.productId, row.variantId, delta, reason, note));
    setQty('');
    setNote('');
    onNotify(`${row.name}: ${row.onHand + delta} in stock.`);
  };

  return (
    <div className="space-y-5">
      <form onSubmit={save} className="flex flex-wrap items-center gap-2">
        <select value={key} onChange={(e) => setKey(e.target.value)} className={field} aria-label="Product">
          <option value="">Choose product…</option>
          {rows.map((r) => (
            <option key={keyOf(r)} value={keyOf(r)}>{r.name}</option>
          ))}
        </select>
        <select value={reason} onChange={(e) => setReason(e.target.value as StockReason)} className={field} aria-label="Action">
          {ACTIONS.map((a) => (
            <option key={a.id} value={a.id}>{a.label}</option>
          ))}
        </select>
        <input type="number" min="0" step="1" value={qty} onChange={(e) => setQty(e.target.value)} placeholder="Quantity" className={`${field} w-28`} />
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (supplier, reason)" className={`${field} flex-1 min-w-40`} />
        <button type="submit" className="h-9 px-4 text-xs font-semibold text-white bg-[#0F5C4D] rounded-lg cursor-pointer">Save</button>
      </form>

      <label className="inline-flex items-center gap-2 text-xs text-[#475569] cursor-pointer">
        <input type="checkbox" checked={lowOnly} onChange={(e) => setLowOnly(e.target.checked)} />
        Show low stock only ({low.length} at {LOW_STOCK_LEVEL} or fewer)
      </label>

      <div className="divide-y divide-[#E4E7EC] text-sm">
        {(lowOnly ? low : rows).map((r) => (
          <div key={keyOf(r)} className="py-2 flex justify-between gap-3">
            <span>{r.name}</span>
            <span className={`font-mono tabular-nums ${r.onHand <= LOW_STOCK_LEVEL ? 'text-[#B91C1C] font-semibold' : ''}`}>{r.onHand}</span>
          </div>
        ))}
        {rows.length === 0 && <p className="py-3 text-[#64748B]">No products with a stock quantity yet.</p>}
      </div>

      <div>
        <h3 className="text-sm font-semibold text-[#0F172A] mb-2">Recent stock changes</h3>
        <div className="divide-y divide-[#E4E7EC] text-xs text-[#475569]">
          {movements.slice(0, 50).map((m) => (
            <div key={m.id} className="py-2 flex flex-wrap justify-between gap-2">
              <span>{new Date(m.at).toLocaleString()} · {m.name} · {m.reason}{m.note ? ` · ${m.note}` : ''}</span>
              <span className="font-mono tabular-nums">{m.delta > 0 ? `+${m.delta}` : m.delta} → {m.balance}</span>
            </div>
          ))}
          {movements.length === 0 && <p className="py-2">No changes recorded yet.</p>}
        </div>
      </div>
    </div>
  );
};
