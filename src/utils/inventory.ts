// Stock on hand lives on the product (productStock) or its sizes (variantRows[].stockCount).
// Every change made here is also written to data.stockMovements.
import type { OmniGrowData, ProductStockStatus, SalonService } from '../types/omnigrow';
import { resolveFulfillmentKind } from './bookingFulfillment';

export const LOW_STOCK_LEVEL = 5;
const MAX_MOVEMENTS = 2000;

export type StockReason = 'sale' | 'received' | 'return' | 'count' | 'damaged' | 'adjustment';

export interface StockMovement {
  id: string;
  at: string;
  productId: string;
  variantId?: string;
  name: string;
  delta: number;
  balance: number;
  reason: StockReason;
  note?: string;
  online?: boolean;
}

export interface StockRow {
  productId: string;
  variantId?: string;
  name: string;
  sku?: string;
  onHand: number;
}

const isProduct = (s: SalonService) =>
  Boolean(s.variantRows?.length) || resolveFulfillmentKind({ service: s }) === 'product';

const statusFor = (n: number): ProductStockStatus =>
  n <= 0 ? 'out_of_stock' : n <= LOW_STOCK_LEVEL ? 'low_stock' : 'in_stock';

/** Products with a recorded quantity. Services, and products with no quantity yet, are not tracked. */
export function stockRows(data: OmniGrowData): StockRow[] {
  const rows: StockRow[] = [];
  for (const s of data.services) {
    if (s.archived || s.bundleConfig?.isPromoBundle || !isProduct(s)) continue;
    if (s.variantRows?.length) {
      for (const v of s.variantRows) {
        rows.push({ productId: s.id, variantId: v.id, name: `${s.name} (${v.size})`, sku: s.sku, onHand: v.stockCount || 0 });
      }
    } else if (typeof s.productStock === 'number') {
      rows.push({ productId: s.id, name: s.name, sku: s.sku, onHand: s.productStock });
    }
  }
  return rows;
}

export function changeStock(
  data: OmniGrowData,
  productId: string,
  variantId: string | undefined,
  delta: number,
  reason: StockReason,
  note?: string
): OmniGrowData {
  let movement: StockMovement | null = null;
  const services = data.services.map((p) => {
    if (p.id !== productId) return p;
    let name = p.name;
    let before = p.productStock ?? 0;
    let variantRows = p.variantRows;
    if (variantRows?.length) {
      const v = variantRows.find((x) => x.id === variantId);
      if (!v) return p;
      name = `${p.name} (${v.size})`;
      before = v.stockCount || 0;
    }
    const balance = Math.max(0, before + Math.trunc(delta));
    if (balance === before) return p;
    movement = {
      id: `stk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
      at: new Date().toISOString(),
      productId,
      variantId: p.variantRows?.length ? variantId : undefined,
      name,
      delta: balance - before,
      balance,
      reason,
      note: note?.trim() || undefined,
    };
    let total = balance;
    if (variantRows?.length) {
      variantRows = variantRows.map((x) =>
        x.id === variantId ? { ...x, stockCount: balance, stockStatus: statusFor(balance) } : x
      );
      total = variantRows.reduce((sum, x) => sum + (x.stockCount || 0), 0);
    }
    return { ...p, variantRows, productStock: total, stockStatus: statusFor(total) };
  });
  if (!movement) return data;
  return { ...data, services, stockMovements: [movement, ...(data.stockMovements ?? [])].slice(0, MAX_MOVEMENTS) };
}

interface SaleLine {
  id: string;
  kind: string;
  name: string;
  qty: number;
}

/** Quantities a ticket takes out of stock, including products inside promo packages. */
function demand(data: OmniGrowData, items: SaleLine[]) {
  const need = new Map<string, { productId: string; variantId?: string; name: string; qty: number; onHand: number }>();
  const problems: string[] = [];
  const rows = stockRows(data);
  const add = (productId: string, variantId: string | undefined, qty: number) => {
    const row = rows.find((r) => r.productId === productId && r.variantId === variantId);
    if (!row) return;
    const key = `${productId}::${variantId ?? ''}`;
    const prev = need.get(key);
    need.set(key, { productId, variantId, name: row.name, onHand: row.onHand, qty: (prev?.qty ?? 0) + qty });
  };
  const find = (id: string) =>
    data.services.find((s) => s.id === id) ?? data.services.find((s) => `svc_${s.id}` === id);

  for (const item of items) {
    if (item.kind !== 'service') continue;
    const [baseId, variantId] = item.id.split('::');
    const product = find(baseId);
    if (!product) continue;
    if (product.bundleConfig?.isPromoBundle) {
      for (const part of product.bundleConfig.includedProducts ?? []) {
        const inner = part.productId ? find(part.productId) : undefined;
        if (!inner) continue;
        const v = inner.variantRows?.find((x) => x.size === part.variantLabel);
        if (inner.variantRows?.length && !v) {
          problems.push(`${product.name}: choose a size for ${inner.name} in the package settings.`);
          continue;
        }
        add(inner.id, v?.id, part.quantity * item.qty);
      }
    } else if (product.variantRows?.length && !variantId) {
      problems.push(`${product.name}: please choose a size.`);
    } else {
      add(product.id, variantId, item.qty);
    }
  }
  return { lines: [...need.values()], problems };
}

/** Returns a message if the ticket cannot be filled, otherwise an empty string. */
export function stockProblem(data: OmniGrowData, items: SaleLine[]): string {
  const { lines, problems } = demand(data, items);
  const short = lines
    .filter((l) => l.qty > l.onHand)
    .map((l) => `${l.name}: ${l.onHand} in stock, ${l.qty} needed.`);
  return [...problems, ...short].join(' ');
}

export function deductSale(data: OmniGrowData, items: SaleLine[], reference: string): OmniGrowData {
  return demand(data, items).lines.reduce(
    (acc, l) => changeStock(acc, l.productId, l.variantId, -l.qty, 'sale', reference),
    data
  );
}

/** Online orders reserve stock as soon as they are placed, paid or not. */
export function deductOnlineSale(data: OmniGrowData, items: SaleLine[], reference: string): OmniGrowData {
  const before = new Set((data.stockMovements ?? []).map((m) => m.id));
  const next = deductSale(data, items, reference);
  return {
    ...next,
    stockMovements: (next.stockMovements ?? []).map((m) => (before.has(m.id) ? m : { ...m, online: true })),
  };
}

/** A staff screen opened before an online order must not put that stock back when it saves. */
export function keepOnlineSales(saved: OmniGrowData, incoming: OmniGrowData): OmniGrowData {
  const mine = incoming.stockMovements ?? [];
  const known = new Set(mine.map((m) => m.id));
  const oldest = mine.length >= MAX_MOVEMENTS ? mine[mine.length - 1].at : '';
  const missing = (saved.stockMovements ?? []).filter((m) => m.online && !known.has(m.id) && m.at > oldest);
  return missing.reverse().reduce((acc, m) => {
    const next = changeStock(acc, m.productId, m.variantId, m.delta, m.reason, m.note);
    // Keep the original record (and its id) so it is recognised next time.
    const rest = next === acc ? acc.stockMovements ?? [] : (next.stockMovements ?? []).slice(1);
    return { ...next, stockMovements: [m, ...rest].slice(0, MAX_MOVEMENTS) };
  }, incoming);
}
