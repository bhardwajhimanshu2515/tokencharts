import * as React from "react";
import { bucketByTime } from "../core/aggregate";
import { formatTokens } from "../core/format";
import { totalTokens } from "../core/normalize";
import { TOKEN_KINDS, type TokenKind } from "../core/types";
import type { BaseChartProps } from "../internal/Frame";
import { TipRow } from "../internal/Frame";
import { StackedColumns } from "../internal/StackedColumns";
import { TOKEN_KIND_COLOR, TOKEN_KIND_LABEL } from "../internal/theme";
import { axisTimeLabel, timeLabel, timeMarks, type DataProps, type MarkProps, type TimeProps } from "./common";

export interface TokenUsageChartProps extends BaseChartProps, Omit<DataProps, "pricing">, TimeProps, MarkProps {
  /** Which token kinds to stack. Defaults to every kind that has data. */
  kinds?: TokenKind[];
  /** Rename token kinds, e.g. `{ output: "Completion" }`. */
  labels?: Partial<Record<TokenKind, string>>;
}

/**
 * Stacked columns of tokens per time bucket, split into input, cached input,
 * cache write, output and reasoning — the "Tokens" chart every provider console has.
 */
export function TokenUsageChart({
  data, granularity = "day", start, end, kinds, labels, formatTime,
  annotations, spikes, previous, previousLabel, onRangeSelect, selectedRange, ...rest
}: TokenUsageChartProps) {
  const buckets = React.useMemo(() => bucketByTime(data, { granularity, start, end }), [data, granularity, start, end]);
  const marks = timeMarks(buckets.map((b) => b.start), granularity, {
    data, metric: "tokens", format: (v) => formatTokens(v), start, end, annotations, spikes, previous, previousLabel, onRangeSelect, selectedRange,
    previousValues: (prev) => bucketByTime(prev, { granularity }).map((b) => totalTokens(b.usage)),
  });
  const shown = kinds ?? TOKEN_KINDS.filter((k) => buckets.some((b) => b.usage[k] > 0));
  const series = shown.map((k) => ({
    key: k,
    label: labels?.[k] ?? TOKEN_KIND_LABEL[k],
    color: TOKEN_KIND_COLOR[k],
    values: buckets.map((b) => b.usage[k]),
  }));
  return (
    <StackedColumns
      {...rest}
      defaultAria="Token usage over time"
      categories={buckets.map((b) => (formatTime ? formatTime(b.start) : timeLabel(b.start, granularity)))}
      axisLabels={buckets.map((b) => (formatTime ? formatTime(b.start) : axisTimeLabel(b.start, granularity)))}
      series={series}
      format={(v) => formatTokens(v)}
      totalLabel="Total tokens"
      extraTip={(i) => <TipRow label="Requests" value={buckets[i]!.requests.toLocaleString("en-US")} />}
      markers={marks.markers}
      overlay={marks.overlay}
      onRangeSelect={marks.onRangeSelect}
      selected={marks.selected}
      // keep the total visible in the table even if some kinds are hidden
      ariaLabel={rest.ariaLabel ?? `Token usage per ${granularity}, ${formatTokens(buckets.reduce((a, b) => a + totalTokens(b.usage), 0))} tokens in total`}
    />
  );
}
