import Link from "next/link";
import { ChevronRight, Tag } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import type { HistoryRow, PriceChangeEvent } from "@/lib/products/history";
import { formatRWF, formatUnitsAsCartons } from "@/lib/format";
import { Card } from "@/components/ui";
import { cn } from "@/lib/cn";

type Item =
  | { kind: "move"; at: Date; row: HistoryRow }
  | { kind: "price"; at: Date; ev: PriceChangeEvent };

function rowHref(m: HistoryRow): string | null {
  if (m.refType === "sale" && m.refId) return `/sales/${m.refId}`;
  if (m.refType === "purchase" && m.refId) return `/purchases/${m.refId}`;
  return null;
}

/**
 * The movement list shared by the product page (preview) and the full
 * history page. Price-change events are interleaved chronologically
 * between the movements they fall between.
 */
export async function HistoryList({
  rows,
  priceChanges,
  unitsPerCarton,
  showNewerMarkers,
}: {
  rows: HistoryRow[];
  priceChanges: PriceChangeEvent[];
  unitsPerCarton: number;
  /** Include price changes newer than the first row (true on page 1). */
  showNewerMarkers: boolean;
}) {
  const t = await getTranslations("productHistory");
  const tr = await getTranslations("stockReasons");
  const locale = await getLocale();

  const newest = rows[0]?.createdAt.getTime() ?? Number.POSITIVE_INFINITY;
  const oldest = rows[rows.length - 1]?.createdAt.getTime() ?? 0;
  const markers = priceChanges.filter((ev) => {
    const at = ev.at.getTime();
    if (at < oldest) return false;
    if (at > newest) return showNewerMarkers;
    return true;
  });

  const items: Item[] = [
    ...rows.map((row) => ({ kind: "move" as const, at: row.createdAt, row })),
    ...markers.map((ev) => ({ kind: "price" as const, at: ev.at, ev })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime());

  const dateFmt = new Intl.DateTimeFormat(locale === "rw" ? "rw-RW" : "en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
  const ctn = t("ctn");
  const qty = (units: number) => formatUnitsAsCartons(units, unitsPerCarton, ctn);

  if (items.length === 0) {
    return (
      <Card className="px-4 py-8 text-center text-sm text-ink-2">
        {t("empty")}
      </Card>
    );
  }

  const fieldLabel = (f: PriceChangeEvent["changes"][number]["field"]) =>
    f === "unitPrice"
      ? t("fieldUnitPrice")
      : f === "cartonPrice"
        ? t("fieldCartonPrice")
        : t("fieldCostPerCarton");

  return (
    <Card className="overflow-hidden">
      <div className="relative">
        {/* the timeline rail */}
        <div
          aria-hidden
          className="absolute bottom-3 left-[17px] top-3 w-px bg-rule"
        />
        <ul>
          {items.map((item, i) => {
            if (item.kind === "price") {
              return (
                <li
                  key={`p-${i}`}
                  className={cn(
                    "relative bg-warning-wash py-2 pl-9 pr-3.5",
                    i > 0 && "border-t border-rule-hair",
                  )}
                >
                  <span className="absolute left-[13px] top-[15px] h-[9px] w-[9px] rounded-full bg-urgency ring-2 ring-surface" />
                  <div className="flex items-center gap-1.5 text-[12px] font-bold text-warning">
                    <Tag className="h-3.5 w-3.5 shrink-0" strokeWidth={2.2} />
                    {t("priceChange")}
                    <span className="ml-auto text-[10px] font-semibold">
                      {dateFmt.format(item.at)}
                    </span>
                  </div>
                  <p className="num mt-0.5 text-xs font-semibold text-warning">
                    {item.ev.changes
                      .map(
                        (c) =>
                          `${fieldLabel(c.field)}: ${formatRWF(c.from)} → ${formatRWF(c.to)}`,
                      )
                      .join(" · ")}
                  </p>
                </li>
              );
            }

          const m = item.row;
          const href = rowHref(m);
          const delta =
            m.qtyUnits === 0
              ? "—"
              : `${m.qtyUnits > 0 ? "+" : "−"}${qty(m.qtyUnits)}`;
          const before = m.balanceAfter - m.qtyUnits;
          const dot = (
            <span
              className={cn(
                "absolute left-[13px] top-[17px] h-[9px] w-[9px] rounded-full ring-2 ring-surface",
                m.qtyUnits > 0
                  ? "bg-success"
                  : m.qtyUnits < 0
                    ? "bg-error"
                    : "bg-rule",
              )}
            />
          );

          const body = (
            <>
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate text-sm font-semibold text-ink">
                  {tr(m.reason)}
                </span>
                <span
                  className={cn(
                    "num shrink-0 text-sm font-bold",
                    m.qtyUnits > 0
                      ? "text-success"
                      : m.qtyUnits < 0
                        ? "text-error"
                        : "text-ink-2",
                  )}
                >
                  {delta}
                </span>
              </div>
              <div className="mt-0.5 flex items-baseline justify-between gap-2">
                <span className="num truncate text-[11px] text-ink-2">
                  {dateFmt.format(m.createdAt)} · {t("by", { name: m.userName })}
                </span>
                <span className="num shrink-0 text-[11px] font-semibold text-ink-2">
                  {t("balance", { before: qty(before), after: qty(m.balanceAfter) })}
                </span>
              </div>
              {m.sale && (
                <div className="mt-1 flex items-center gap-1.5">
                  <span className="num text-xs font-bold text-primary">
                    {formatRWF(m.sale.lineTotal)}
                  </span>
                  <span className="rounded-full bg-surface-sunk px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-primary">
                    {t(`method${m.sale.paymentMethod}` as "methodCASH")}
                  </span>
                  <ChevronRight
                    className="ml-auto h-3.5 w-3.5 text-ink-2"
                    strokeWidth={2.2}
                  />
                </div>
              )}
              {m.note && (
                <p className="mt-0.5 truncate text-[11px] italic text-ink-2">
                  {m.note}
                </p>
              )}
            </>
          );

          const rowClass = cn(
            "block py-2.5 pl-9 pr-3.5",
            i > 0 && "border-t border-rule-hair",
          );
          return href ? (
            <li key={m.id} className="relative">
              {dot}
              <Link href={href} className={cn(rowClass, "active:bg-surface-sunk")}>
                {body}
              </Link>
            </li>
          ) : (
            <li key={m.id} className={cn(rowClass, "relative")}>
              {dot}
              {body}
            </li>
          );
        })}
        </ul>
      </div>
    </Card>
  );
}
