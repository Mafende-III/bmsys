import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { requireOwner } from "@/lib/auth-guards";
import { getProduct } from "@/lib/products/queries";
import {
  getProductHistory,
  type HistoryFilter,
} from "@/lib/products/history";
import { formatUnitsAsCartons } from "@/lib/format";
import { cn } from "@/lib/cn";
import { HistoryList } from "../_components/HistoryList";
import { StockLevelChart } from "../_components/StockLevelChart";

const FILTERS: HistoryFilter[] = ["all", "in", "sales", "losses", "counts"];

export default async function ProductHistoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ f?: string; p?: string }>;
}) {
  await requireOwner();

  const { id } = await params;
  const sp = await searchParams;
  const filter = FILTERS.includes(sp.f as HistoryFilter)
    ? (sp.f as HistoryFilter)
    : "all";
  const pageNum = Math.max(1, parseInt(sp.p ?? "1", 10) || 1);

  const product = await getProduct(id);
  if (!product) notFound();

  const history = await getProductHistory(id, { filter, page: pageNum });
  const t = await getTranslations("productHistory");

  const chipHref = (f: HistoryFilter) =>
    f === "all" ? `/products/${id}/history` : `/products/${id}/history?f=${f}`;
  const pageHref = (p: number) =>
    `/products/${id}/history?${new URLSearchParams({
      ...(filter !== "all" ? { f: filter } : {}),
      ...(p > 1 ? { p: String(p) } : {}),
    }).toString()}`.replace(/\?$/, "");

  const labels: Record<HistoryFilter, string> = {
    all: t("filterAll"),
    in: t("filterIn"),
    sales: t("filterSales"),
    losses: t("filterLosses"),
    counts: t("filterCounts"),
  };

  return (
    <main
      className="mx-auto max-w-2xl space-y-3 p-4 sm:p-6"
      data-tour="product-history"
    >
      <header className="flex items-end justify-between gap-2">
        <div className="min-w-0">
          <Link
            href={`/products/${id}`}
            className="text-[13px] font-semibold text-ink-2"
          >
            ← {product.name}
          </Link>
          <h1 className="mt-0.5 text-xl font-bold text-ink">{t("title")}</h1>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-2">
            {t("stockNow")}
          </p>
          <p className="num text-lg font-bold text-ink">
            {formatUnitsAsCartons(
              history.currentUnits,
              product.unitsPerCarton,
              t("ctn"),
            )}
          </p>
          <p className="num text-[10px] text-ink-2">
            {t("unitsTotal", { count: history.currentUnits })}
          </p>
        </div>
      </header>

      <StockLevelChart
        series={history.series}
        priceChanges={history.priceChanges}
      />

      <div className="flex gap-2 overflow-x-auto pb-0.5">
        {FILTERS.map((f) => (
          <Link
            key={f}
            href={chipHref(f)}
            className={cn(
              "shrink-0 rounded-full px-4 py-2 text-[13px]",
              filter === f
                ? "bg-ink font-bold text-white"
                : "bg-surface font-semibold text-ink-2 ring-1 ring-inset ring-rule",
            )}
          >
            {labels[f]}
          </Link>
        ))}
      </div>

      <HistoryList
        rows={history.rows}
        priceChanges={filter === "all" ? history.priceChanges : []}
        unitsPerCarton={product.unitsPerCarton}
        showNewerMarkers={history.page === 1}
      />

      {history.pageCount > 1 && (
        <nav className="flex items-center justify-between">
          {history.page > 1 ? (
            <Link
              href={pageHref(history.page - 1)}
              className="rounded-full bg-surface px-4 py-2 text-[13px] font-bold text-primary ring-1 ring-inset ring-rule"
            >
              {t("newer")}
            </Link>
          ) : (
            <span />
          )}
          <span className="num text-[11px] font-semibold text-ink-2">
            {t("pageOf", { page: history.page, pages: history.pageCount })}
          </span>
          {history.page < history.pageCount ? (
            <Link
              href={pageHref(history.page + 1)}
              className="rounded-full bg-surface px-4 py-2 text-[13px] font-bold text-primary ring-1 ring-inset ring-rule"
            >
              {t("older")}
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </main>
  );
}
