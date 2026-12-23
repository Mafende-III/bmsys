import type { PaymentMethod, StockMoveReason } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/**
 * Product history: the full stock ledger of one product with a running
 * balance, sale context (amount + payment method) on sale rows, and
 * price-change events extracted from the audit log.
 *
 * The running balance is computed over ALL movements regardless of the
 * active filter — a filtered row still shows the true stock level at
 * that moment.
 */

export type HistoryFilter = "all" | "in" | "sales" | "losses" | "counts";

const FILTER_REASONS: Record<Exclude<HistoryFilter, "all">, StockMoveReason[]> =
  {
    in: ["PURCHASE", "RETURN"],
    sales: ["SALE_UNIT", "SALE_CARTON", "CARTON_OPEN"],
    losses: [
      "ADJUSTMENT_BREAKAGE",
      "ADJUSTMENT_EXPIRY",
      "ADJUSTMENT_PERSONAL",
      "ADJUSTMENT_THEFT",
      "ADJUSTMENT_SAMPLE",
    ],
    counts: ["STOCKTAKE_VARIANCE"],
  };

export type HistoryRow = {
  id: string;
  createdAt: Date;
  reason: StockMoveReason;
  qtyUnits: number;
  note: string | null;
  userName: string;
  /** Stock level immediately after this movement (all movements counted). */
  balanceAfter: number;
  refType: string | null;
  refId: string | null;
  /** Present on SALE_UNIT / SALE_CARTON rows when the sale still exists. */
  sale?: {
    id: string;
    paymentMethod: PaymentMethod;
    /** This product's money on that sale (matching lines' totals). */
    lineTotal: number;
  };
};

export type PriceChangeEvent = {
  at: Date;
  userName: string | null;
  changes: Array<{
    field: "unitPrice" | "cartonPrice" | "costPerCarton";
    from: number;
    to: number;
  }>;
};

export type ProductHistory = {
  rows: HistoryRow[];
  page: number;
  pageCount: number;
  totalRows: number;
  currentUnits: number;
  priceChanges: PriceChangeEvent[];
  /**
   * Stock level after each movement, oldest first (starts at 0 before
   * the first movement) — feeds the left-to-right level chart.
   * Downsampled to at most ~240 points for long ledgers.
   */
  series: Array<{ t: Date; units: number }>;
};

const PAGE_SIZE = 30;

export async function getProductHistory(
  productId: string,
  opts: { filter?: HistoryFilter; page?: number } = {},
): Promise<ProductHistory> {
  const filter = opts.filter ?? "all";
  const page = Math.max(1, opts.page ?? 1);

  // One lightweight pass over the whole ledger for the running balance.
  // A single product's ledger is small (id + int per row).
  const allMoves = await prisma.stockMove.findMany({
    where: { productId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true, qtyUnits: true, createdAt: true },
  });

  let running = allMoves.reduce((s, m) => s + m.qtyUnits, 0);
  const currentUnits = running;
  const balanceAfterById = new Map<string, number>();
  for (const m of allMoves) {
    balanceAfterById.set(m.id, running);
    running -= m.qtyUnits;
  }

  // Chronological level series for the chart (zero-moves add nothing).
  const fullSeries: Array<{ t: Date; units: number }> = [];
  for (let i = allMoves.length - 1; i >= 0; i--) {
    const m = allMoves[i];
    if (!m || m.qtyUnits === 0) continue;
    fullSeries.push({ t: m.createdAt, units: balanceAfterById.get(m.id) ?? 0 });
  }
  const MAX_POINTS = 240;
  const stride = Math.max(1, Math.ceil(fullSeries.length / MAX_POINTS));
  const series =
    stride === 1
      ? fullSeries
      : fullSeries.filter(
          (_, i) => i % stride === 0 || i === fullSeries.length - 1,
        );

  const where =
    filter === "all"
      ? { productId }
      : { productId, reason: { in: FILTER_REASONS[filter] } };

  const totalRows =
    filter === "all" ? allMoves.length : await prisma.stockMove.count({ where });
  const pageCount = Math.max(1, Math.ceil(totalRows / PAGE_SIZE));

  const moves = await prisma.stockMove.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (Math.min(page, pageCount) - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
    include: { user: { select: { name: true } } },
  });

  // Enrich sale rows with the sale's payment method and this product's
  // line total on that sale.
  const saleIds = [
    ...new Set(
      moves
        .filter((m) => m.refType === "sale" && m.refId)
        .map((m) => m.refId as string),
    ),
  ];
  const [sales, saleLines] =
    saleIds.length > 0
      ? await Promise.all([
          prisma.sale.findMany({
            where: { id: { in: saleIds } },
            select: { id: true, paymentMethod: true },
          }),
          prisma.saleLine.findMany({
            where: { saleId: { in: saleIds }, productId },
            select: { saleId: true, saleUnit: true, lineTotal: true },
          }),
        ])
      : [[], []];
  const saleById = new Map(sales.map((s) => [s.id, s]));

  const rows: HistoryRow[] = moves.map((m) => {
    const base: HistoryRow = {
      id: m.id,
      createdAt: m.createdAt,
      reason: m.reason,
      qtyUnits: m.qtyUnits,
      note: m.note,
      userName: m.user.name,
      balanceAfter: balanceAfterById.get(m.id) ?? 0,
      refType: m.refType,
      refId: m.refId,
    };
    if (
      m.refType === "sale" &&
      m.refId &&
      (m.reason === "SALE_UNIT" || m.reason === "SALE_CARTON")
    ) {
      const sale = saleById.get(m.refId);
      if (sale) {
        const wantUnit = m.reason === "SALE_UNIT" ? "UNIT" : "CARTON";
        const lineTotal = saleLines
          .filter((l) => l.saleId === m.refId && l.saleUnit === wantUnit)
          .reduce((s, l) => s + l.lineTotal, 0);
        base.sale = { id: sale.id, paymentMethod: sale.paymentMethod, lineTotal };
      }
    }
    return base;
  });

  const priceChanges = await getPriceChanges(productId);

  return {
    rows,
    page: Math.min(page, pageCount),
    pageCount,
    totalRows,
    currentUnits,
    priceChanges,
    series,
  };
}

/**
 * Price-change events for a product, newest first, extracted from the
 * audit log's before/after snapshots of product updates. Product edits
 * are rare, so this reads all of them for the product.
 */
async function getPriceChanges(productId: string): Promise<PriceChangeEvent[]> {
  const entries = await prisma.auditLog.findMany({
    where: { tableName: "products", recordId: productId, action: "UPDATE" },
    orderBy: { createdAt: "desc" },
    select: {
      createdAt: true,
      changes: true,
      user: { select: { name: true } },
    },
  });

  const FIELDS = ["unitPrice", "cartonPrice", "costPerCarton"] as const;
  const events: PriceChangeEvent[] = [];
  for (const e of entries) {
    const c = e.changes as unknown;
    if (typeof c !== "object" || c === null) continue;
    const before = (c as Record<string, unknown>).before;
    const after = (c as Record<string, unknown>).after;
    if (
      typeof before !== "object" || before === null ||
      typeof after !== "object" || after === null
    ) {
      continue;
    }
    const b = before as Record<string, unknown>;
    const a = after as Record<string, unknown>;
    const changes: PriceChangeEvent["changes"] = [];
    for (const field of FIELDS) {
      const from = b[field];
      const to = a[field];
      if (typeof from === "number" && typeof to === "number" && from !== to) {
        changes.push({ field, from, to });
      }
    }
    if (changes.length > 0) {
      events.push({ at: e.createdAt, userName: e.user?.name ?? null, changes });
    }
  }
  return events;
}
