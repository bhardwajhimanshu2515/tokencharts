import * as React from "react";
import { bucketByTime } from "../core/aggregate";
import { cacheSavings, findPricing } from "../core/cost";
import { formatCost, formatPercent, formatTokens } from "../core/format";
import { cacheHitRate } from "../core/normalize";
import type { BaseChartProps } from "../internal/Frame";
import { TipRow } from "../internal/Frame";
import { StackedColumns } from "../internal/StackedColumns";
import { ink, TOKEN_KIND_COLOR } from "../internal/theme";
import { axisTimeLabel, timeLabel, type CurrencyProps, type DataProps, type TimeProps } from "./common";

export interface CacheEfficiencyChartProps extends BaseChartProps, DataProps, TimeProps, CurrencyProps {}

/**
 * Prompt-cache effectiveness: input tokens per bucket split into cache reads, cache
 * writes and uncached input, with the overall hit rate and money saved up top.
 */
export function CacheEfficiencyChart({ data, pricing, granularity = "day", start, end, currency, locale, formatTime, ...rest }: CacheEfficiencyChartProps) {
  const buckets = bucketByTime(data, { granularity, start, end });
  const savingsPerBucket = React.useMemo(() => {
    if (!pricing) return undefined;
    const bs = buckets.map(() => 0);
    const idx = new Map(buckets.map((b, i) => [b.start.getTime(), i]));
    for (const r of data) {
      const p = findPricing(pricing, r.model);
      if (!p) continue;
      const b = bucketByTime([r], { granularity, fill: false })[0];
      const i = b ? idx.get(b.start.getTime()) : undefined;
      if (i != null) bs[i]! += cacheSavings(r.usage, p);
    }
    return bs;
  }, [data, pricing, buckets, granularity]);

  const totals = buckets.reduce(
    (a, b) => ({ cached: a.cached + b.usage.cachedInput, write: a.write + b.usage.cacheWrite, input: a.input + b.usage.input }),
    { cached: 0, write: 0, input: 0 },
  );
  const allInput = totals.cached + totals.write + totals.input;
  const hit = allInput ? totals.cached / allInput : 0;
  const saved = savingsPerBucket?.reduce((a, b) => a + b, 0);
  const fmtCost = (v: number) => formatCost(v, { currency, locale });

  const header = (
    <div style={{ display: "flex", gap: 28, margin: "0 0 10px", flexWrap: "wrap" }}>
      <Stat label="Cache hit rate" value={formatPercent(hit, 1)} />
      {saved != null && <Stat label="Saved by caching" value={fmtCost(saved)} />}
      <Stat label="Tokens from cache" value={formatTokens(totals.cached)} />
    </div>
  );

  return (
    <StackedColumns
      {...rest}
      header={header}
      defaultAria={`Prompt cache efficiency, ${formatPercent(hit, 1)} hit rate`}
      categories={buckets.map((b) => (formatTime ? formatTime(b.start) : timeLabel(b.start, granularity)))}
      axisLabels={buckets.map((b) => (formatTime ? formatTime(b.start) : axisTimeLabel(b.start, granularity)))}
      series={[
        { key: "cached", label: "Cache read", color: TOKEN_KIND_COLOR.cachedInput, values: buckets.map((b) => b.usage.cachedInput) },
        { key: "write", label: "Cache write", color: TOKEN_KIND_COLOR.cacheWrite, values: buckets.map((b) => b.usage.cacheWrite) },
        { key: "input", label: "Uncached input", color: TOKEN_KIND_COLOR.input, values: buckets.map((b) => b.usage.input) },
      ].filter((s) => s.values.some((v) => v > 0))}
      format={(v) => formatTokens(v)}
      totalLabel="Input tokens"
      extraTip={(i) => (
        <>
          <TipRow label="Hit rate" value={formatPercent(cacheHitRate(buckets[i]!.usage), 1)} />
          {savingsPerBucket && <TipRow label="Saved" value={fmtCost(savingsPerBucket[i]!)} />}
        </>
      )}
    />
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div style={{ fontSize: 12, color: ink.secondary }}>{label}</div>
      <div style={{ fontSize: 20, fontWeight: 600 }}>{value}</div>
    </div>
  );
}
