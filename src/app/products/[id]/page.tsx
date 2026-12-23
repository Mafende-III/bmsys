import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { requireOwner } from "@/lib/auth-guards";
import { ProductForm } from "../_components/ProductForm";
import { HistoryList } from "./_components/HistoryList";
import {
  getCategoriesForPicker,
  getProduct,
} from "@/lib/products/queries";
import { getProductHistory } from "@/lib/products/history";

const PREVIEW_ROWS = 8;

export default async function EditProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireOwner();

  const { id } = await params;
  const [product, categories, history, t] = await Promise.all([
    getProduct(id),
    getCategoriesForPicker(),
    getProductHistory(id, { page: 1 }),
    getTranslations("productHistory"),
  ]);

  if (!product) notFound();

  return (
    <main className="mx-auto max-w-2xl p-4 sm:p-6">
      <header className="mb-4 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <Link
            href="/products"
            className="text-[13px] font-semibold text-ink-2"
          >
            ← {t("backToStock")}
          </Link>
          <h1 className="mt-1 truncate text-2xl font-bold text-ink">
            {product.name}
          </h1>
          <p className="num text-xs text-ink-2">{product.sku}</p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Link
            href={`/products/${id}/prices`}
            className="flex h-9 items-center rounded-full bg-surface px-3.5 text-[13px] font-bold text-primary ring-1 ring-inset ring-rule"
          >
            {t("channelPrices")}
          </Link>
          {product.active && (
            <Link
              href={`/products/${id}/archive`}
              className="flex h-9 items-center rounded-full bg-surface px-3.5 text-[13px] font-bold text-error ring-1 ring-inset ring-rule"
            >
              {t("archive")}
            </Link>
          )}
        </div>
      </header>

      <ProductForm
        mode={{ kind: "edit", id, product }}
        categories={categories}
      />

      <section className="mt-8" data-tour="product-history-preview">
        <div className="mb-2 flex items-end justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-ink">{t("recentTitle")}</h2>
            <p className="mt-0.5 text-xs text-ink-2">{t("recentHint")}</p>
          </div>
          <Link
            href={`/products/${id}/history`}
            className="flex h-9 shrink-0 items-center rounded-full bg-surface px-3.5 text-[13px] font-bold text-primary ring-1 ring-inset ring-rule"
          >
            {t("fullHistory")} →
          </Link>
        </div>
        <HistoryList
          rows={history.rows.slice(0, PREVIEW_ROWS)}
          priceChanges={history.priceChanges}
          unitsPerCarton={product.unitsPerCarton}
          showNewerMarkers
        />
      </section>
    </main>
  );
}
