import * as React from "react";
import { bucketByTime, bucketStart, toDate } from "../core/aggregate";
import { recordCost } from "../core/cost";
import { formatCost, formatPercent, formatTokens } from "../core/format";
import { wasteReason, wasteSummary, WASTE_REASONS, type WasteReason } from "../core/waste";
import { TipRow, type BaseChartProps } from "../internal/Frame";
import { StackedColumns } from "../internal/StackedColumns";
import { ink, series, status } from "../internal/theme";
import { axisTimeLabel, timeLabel, type CurrencyProps, type DataProps, type TimeProps } from "./common";

export interface WasteChartProps extends BaseChartProps, DataProps, TimeProps, CurrencyProps {
  /** Rename the reasons, e.g. `{ truncated: "Hit max_tokens" }`. */
  labels?: Partial<Record<WasteReason, string>>;
}

export const WASTE_COLOR: Record<WasteReason, string> = {
  error: status.critical,
  cancelled: series(6),
  truncated: series(1),
};
const WASTE_LABEL: Record<WasteReason, string> = { error: "Failed but billed", cancelled: "Cancelled", truncated: "Cut off at max tokens" };

/**
 * Spend that bought nothing: billed errors, cancelled streams and replies cut off
 * at the token limit, per time bucket, with the total and its share of spend.
 * Set `status` (and `attempt` for retries) on your records.
 */
export function WasteChart({ data, pricing, granularity = "day", start, end, formatTime, labels, currency, locale, ...rest }: WasteChartProps) {
  const fmt = (v: number) => formatCost(v, { currency, locale });
  const sum = React.useMemo(() => wasteSummary(data, pricing), [data, pricing]);
  const buckets = React.useMemo(() => bucketByTime(data, { granularity, pricing, start, end }), [data, pricing, granularity, start, end]);
  const values = React.useMemo(() => {
    const idx = new Map(buckets.map((b, i) => [b.start.getTime(), i]));
    const v = Object.fromEntries(WASTE_REASONS.map((w) => [w, buckets.map(() => 0)])) as Record<WasteReason, number[]>;
    for (const r of data) {
      const why = wasteReason(r);
      if (!why) continue;
      const i = idx.get(bucketStart(toDate(r.timestamp), granularity).getTime());
      if (i != null) v[why][i]! += recordCost(r, pricing);
    }
    return v;
  }, [data, pricing, buckets, granularity]);
  const shown = WASTE_REASONS.filter((w) => sum.byReason[w].requests > 0);
  const label = (w: WasteReason) => labels?.[w] ?? WASTE_LABEL[w];

  const header = (
    <div style={{ margin: "0 0 10px", display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: "4px 18px", fontSize: 13, color: ink.secondary }}>
      <span>
        <span style={{ fontSize: 22, fontWeight: 600, color: sum.wastedCost > 0 ? status.critical : ink.primary, marginRight: 6, fontVariantNumeric: "tabular-nums" }}>
          {fmt(sum.wastedCost)}
        </span>
        wasted · {formatPercent(sum.wasteRate, 1)} of spend
      </span>
      {sum.wastedRequests > 0 && <span>{sum.wastedRequests.toLocaleString("en-US")} calls · {formatTokens(sum.wastedTokens)} tokens</span>}
      {sum.retries.requests > 0 && (
        <span>
          Retries: {sum.retries.requests.toLocaleString("en-US")} calls, {fmt(sum.retries.cost)}
        </span>
      )}
    </div>
  );

  return (
    <StackedColumns
      {...rest}
      header={header}
      defaultAria="Wasted spend over time"
      categories={buckets.map((b) => (formatTime ? formatTime(b.start) : timeLabel(b.start, granularity)))}
      axisLabels={buckets.map((b) => (formatTime ? formatTime(b.start) : axisTimeLabel(b.start, granularity)))}
      series={(shown.length ? shown : WASTE_REASONS).map((w) => ({ key: w, label: label(w), color: WASTE_COLOR[w], values: values[w] }))}
      format={fmt}
      axisFormat={(v) => formatCost(v, { currency, locale }).replace(/\.00$/, "")}
      totalLabel="Wasted"
      extraTip={(i) => {
        const wasted = WASTE_REASONS.reduce((a, w) => a + values[w][i]!, 0);
        const b = buckets[i]!;
        return <TipRow label="Share of spend" value={b.cost ? formatPercent(wasted / b.cost, 1) : "—"} />;
      }}
    />
  );
}
