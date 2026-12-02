import * as React from "react";
import { costBreakdown, findPricing } from "../core/cost";
import { formatCost, formatTokens } from "../core/format";
import { addUsage, emptyUsage, normalizeUsage } from "../core/normalize";
import { TOKEN_KINDS, type CostBreakdown, type TokenKind, type TokenUsage } from "../core/types";
import { Frame, Legend, TipRow, TipTitle, type BaseChartProps } from "../internal/Frame";
import { SegmentedBar } from "../internal/Segmented";
import { TooltipAt } from "../internal/StackedColumns";
import { ink, TOKEN_KIND_COLOR, TOKEN_KIND_LABEL } from "../internal/theme";
import type { CurrencyProps, DataProps } from "./common";

export interface TokenBreakdownChartProps extends BaseChartProps, Partial<DataProps>, CurrencyProps {
  /** Alternatively pass a single usage object (any provider's shape). */
  usage?: unknown;
  /** Model id for pricing a single `usage`. */
  model?: string;
  /** Rows to draw. Default: tokens, plus cost when pricing or costs are available. */
  rows?: Array<"tokens" | "cost">;
}

/**
 * Where tokens — and money — go, as tall segmented bars. Putting the two rows
 * together shows the classic surprise: output is a small share of tokens but a
 * big share of cost.
 */
export function TokenBreakdownChart({ data, pricing, usage, model, rows, currency, locale, hideLegend, ...rest }: TokenBreakdownChartProps) {
  const [hover, setHover] = React.useState<{ row: string; key: string } | null>(null);
  const { tokens, cost } = React.useMemo(() => {
    if (usage !== undefined) {
      const u = normalizeUsage(usage);
      const p = model ? findPricing(pricing, model) : undefined;
      return { tokens: u, cost: p ? costBreakdown(u, p) : undefined };
    }
    let t: TokenUsage = emptyUsage();
    let c: CostBreakdown | undefined;
    let priced = false;
    for (const r of data ?? []) {
      t = addUsage(t, r.usage);
      const p = findPricing(pricing, r.model);
      if (p) {
        priced = true;
        const b = costBreakdown(r.usage, p);
        c = c ? (Object.fromEntries(Object.keys(b).map((k) => [k, c![k as keyof CostBreakdown] + b[k as keyof CostBreakdown]])) as unknown as CostBreakdown) : b;
      }
    }
    return { tokens: t, cost: priced ? c : undefined };
  }, [data, pricing, usage, model]);

  const kinds = TOKEN_KINDS.filter((k) => tokens[k] > 0);
  const show = rows ?? (cost ? ["tokens", "cost"] : ["tokens"]);
  const fmtCost = (v: number) => formatCost(v, { currency, locale });
  const rowDefs = show.map((row) => ({
    row,
    title: row === "tokens" ? "Tokens" : "Cost",
    total: row === "tokens" ? kinds.reduce((a, k) => a + tokens[k], 0) : cost?.total ?? 0,
    fmt: row === "tokens" ? (v: number) => formatTokens(v) : fmtCost,
    segs: kinds.map((k) => ({ key: k, label: TOKEN_KIND_LABEL[k], color: TOKEN_KIND_COLOR[k], value: row === "tokens" ? tokens[k] : cost?.[k as TokenKind] ?? 0 })),
  }));

  return (
    <Frame
      {...rest}
      hideLegend
      defaultAria="Token and cost breakdown by token type"
      table={{
        columns: ["Token type", "Tokens", ...(cost ? ["Cost"] : [])],
        rows: kinds.map((k) => [TOKEN_KIND_LABEL[k], formatTokens(tokens[k]), ...(cost ? [fmtCost(cost[k])] : [])]),
      }}
    >
      {(width) => (
        <div>
          {!hideLegend && <Legend items={kinds.map((k) => ({ label: TOKEN_KIND_LABEL[k], color: TOKEN_KIND_COLOR[k] }))} />}
          {rowDefs.map((r, ri) => (
            <div key={r.row} style={{ marginTop: ri ? 14 : 4, position: "relative" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 6 }}>
                <span style={{ color: ink.secondary }}>{r.title}</span>
                <span style={{ fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{r.fmt(r.total)}</span>
              </div>
              <SegmentedBar
                segments={r.segs}
                width={width}
                hovered={hover?.row === r.row ? hover.key : null}
                onHover={(key) => setHover(key ? { row: r.row, key } : null)}
              />
              {hover?.row === r.row && (
                <TooltipAt x={width / 2} y={30} width={width}>
                  <TipTitle>{TOKEN_KIND_LABEL[hover.key as TokenKind]}</TipTitle>
                  <TipRow color={TOKEN_KIND_COLOR[hover.key as TokenKind]} label="Tokens" value={`${formatTokens(tokens[hover.key as TokenKind])} (${pct(tokens[hover.key as TokenKind], rowDefs[0]!.row === "tokens" ? rowDefs[0]!.total : 0)})`} />
                  {cost && <TipRow label="Cost" value={`${fmtCost(cost[hover.key as TokenKind])} (${pct(cost[hover.key as TokenKind], cost.total)})`} />}
                </TooltipAt>
              )}
            </div>
          ))}
        </div>
      )}
    </Frame>
  );
}

const pct = (v: number, t: number) => (t > 0 ? `${((v / t) * 100).toFixed(1)}%` : "—");
