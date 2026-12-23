import { getLocale, getTranslations } from "next-intl/server";
import type { PriceChangeEvent } from "@/lib/products/history";
import { Card, CaptionLabel } from "@/components/ui";

/**
 * Left-to-right stock level over time: a step chart drawn as inline
 * SVG (no client JS). X advances one step per movement — not real
 * time — so quiet months don't flatten the story. Amber ticks mark
 * price changes.
 */
export async function StockLevelChart({
  series,
  priceChanges,
}: {
  series: Array<{ t: Date; units: number }>;
  priceChanges: PriceChangeEvent[];
}) {
  if (series.length < 2) return null;

  const t = await getTranslations("productHistory");
  const locale = await getLocale();

  const W = 640;
  const H = 120;
  const PAD_T = 10;
  const PAD_B = 20;
  const plotH = H - PAD_T - PAD_B;

  const max = Math.max(...series.map((p) => p.units), 1);
  const n = series.length;
  const x = (i: number) => (i / (n - 1)) * W;
  const y = (units: number) => PAD_T + plotH - (units / max) * plotH;

  // Step-after path: hold the level until the next event, then jump.
  let d = `M 0 ${y(0).toFixed(1)}`;
  let prevUnits = 0;
  series.forEach((p, i) => {
    const xi = x(i).toFixed(1);
    d += ` L ${xi} ${y(prevUnits).toFixed(1)} L ${xi} ${y(p.units).toFixed(1)}`;
    prevUnits = p.units;
  });
  d += ` L ${W} ${y(prevUnits).toFixed(1)}`;
  const area = `${d} L ${W} ${H - PAD_B} L 0 ${H - PAD_B} Z`;

  // Price-change ticks: nearest series index by time.
  const times = series.map((p) => p.t.getTime());
  const ticks = priceChanges
    .map((ev) => {
      const at = ev.at.getTime();
      if (at < times[0]!) return null;
      if (at > times[n - 1]!) return W - 2;
      let best = 0;
      for (let i = 0; i < n; i++) {
        if (Math.abs(times[i]! - at) < Math.abs(times[best]! - at)) best = i;
      }
      return x(best);
    })
    .filter((v): v is number => v !== null);

  const dateFmt = new Intl.DateTimeFormat(locale === "rw" ? "rw-RW" : "en-GB", {
    day: "numeric",
    month: "short",
  });
  const first = series[0]!;
  const last = series[n - 1]!;

  return (
    <Card className="px-3.5 pb-2 pt-3" data-tour="product-history-chart">
      <div className="flex items-baseline justify-between">
        <CaptionLabel>{t("chartTitle")}</CaptionLabel>
        <span className="num text-[10px] font-semibold text-ink-2">
          {t("chartMax", { count: max })}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="mt-1 block w-full"
        role="img"
        aria-label={t("chartTitle")}
        preserveAspectRatio="none"
      >
        <line
          x1="0"
          y1={y(0)}
          x2={W}
          y2={y(0)}
          stroke="#e2e8f0"
          strokeWidth="1"
        />
        {ticks.map((tx, i) => (
          <line
            key={i}
            x1={tx}
            y1={PAD_T}
            x2={tx}
            y2={H - PAD_B}
            stroke="#f59e0b"
            strokeWidth="1.5"
            strokeDasharray="3 3"
          />
        ))}
        <path d={area} fill="rgba(17,119,158,0.09)" />
        <path
          d={d}
          fill="none"
          stroke="#11779e"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        />
        <circle
          cx={W}
          cy={y(last.units)}
          r="4"
          fill="#11779e"
          stroke="#ffffff"
          strokeWidth="1.5"
        />
      </svg>
      <div className="flex items-baseline justify-between">
        <span className="num text-[10px] text-ink-2">
          {dateFmt.format(first.t)}
        </span>
        <span className="num text-[10px] font-bold text-primary">
          {t("chartNow", { count: last.units })}
        </span>
      </div>
    </Card>
  );
}
