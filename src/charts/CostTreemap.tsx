import * as React from "react";
import { groupBy, keyOf, topGroups, type GroupKey } from "../core/aggregate";
import { formatCost, formatTokens } from "../core/format";
import { totalTokens } from "../core/normalize";
import type { UsageRecord } from "../core/types";
import { textWidth } from "../internal/axes";
import { Empty, Frame, TipRow, TipTitle, type BaseChartProps } from "../internal/Frame";
import { TooltipAt } from "../internal/StackedColumns";
import { colorScale, ink, onFill } from "../internal/theme";
import type { CurrencyProps, DataProps } from "./common";

export interface CostTreemapProps extends BaseChartProps, DataProps, CurrencyProps {
  /** Group by one key, or two for nested boxes, e.g. `["tag:team", "model"]`. Default `"tag:team"`… or `"model"` when records have no tags. */
  by?: GroupKey | [GroupKey, GroupKey];
  /** Box size. Default `"cost"`. */
  metric?: "cost" | "tokens";
  /** Max groups per level; the rest fold into "Other". Default 8 (outer) and 6 (inner). */
  limit?: number;
  colors?: Record<string, string>;
  /** Called with the group keys (outer, inner) when a box is clicked. */
  onSelect?: (keys: string[]) => void;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Squarified treemap layout (Bruls, Huizing & van Wijk). */
export function squarify<T>(items: Array<{ value: number; item: T }>, box: Rect): Array<Rect & { item: T; value: number }> {
  const total = items.reduce((a, i) => a + i.value, 0);
  const sorted = items.filter((i) => i.value > 0).sort((a, b) => b.value - a.value);
  const out: Array<Rect & { item: T; value: number }> = [];
  if (!total || box.w <= 0 || box.h <= 0) return out;
  const scale = (box.w * box.h) / total;
  let rest = { ...box };
  let row: typeof sorted = [];
  const worst = (r: typeof sorted, side: number) => {
    const areas = r.map((i) => i.value * scale);
    const s = areas.reduce((a, b) => a + b, 0);
    return Math.max(...areas.map((a) => Math.max((side * side * a) / (s * s), (s * s) / (side * side * a))));
  };
  const flush = () => {
    const s = row.reduce((a, i) => a + i.value * scale, 0);
    const horizontal = rest.w >= rest.h; // lay the row along the short side
    const thick = horizontal ? s / rest.h : s / rest.w;
    let off = 0;
    for (const i of row) {
      const len = (i.value * scale) / thick;
      out.push(horizontal ? { x: rest.x, y: rest.y + off, w: thick, h: len, item: i.item, value: i.value } : { x: rest.x + off, y: rest.y, w: len, h: thick, item: i.item, value: i.value });
      off += len;
    }
    rest = horizontal ? { x: rest.x + thick, y: rest.y, w: rest.w - thick, h: rest.h } : { x: rest.x, y: rest.y + thick, w: rest.w, h: rest.h - thick };
    row = [];
  };
  for (const it of sorted) {
    const side = Math.min(rest.w, rest.h);
    if (row.length && worst([...row, it], side) > worst(row, side)) flush();
    row.push(it);
  }
  if (row.length) flush();
  return out;
}

interface Node {
  keys: string[];
  value: number;
  cost: number;
  tokens: number;
  requests: number;
}

/**
 * Where the money goes, as nested boxes: e.g. teams, and the models each team
 * uses. Box area is cost (or tokens).
 */
export function CostTreemap({ data, pricing, by, metric = "cost", limit = 8, colors, onSelect, currency, locale, ...rest }: CostTreemapProps) {
  const levels: GroupKey[] = Array.isArray(by) ? by : [by ?? (data.some((r) => r.tags?.team) ? "tag:team" : "model")];
  const height = rest.height ?? 300;
  const fmt = (v: number) => formatCost(v, { currency, locale });
  const fmtV = metric === "cost" ? fmt : (v: number) => formatTokens(v);
  const [hover, setHover] = React.useState<{ node: Node; x: number; y: number } | null>(null);

  const tree = React.useMemo(() => {
    const val = (g: { cost: number; usage: UsageRecord["usage"] }) => (metric === "cost" ? g.cost : totalTokens(g.usage));
    const outer = topGroups(groupBy(data, levels[0]!, pricing), limit);
    const keep = new Set(outer.map((g) => g.key));
    return outer.map((g) => {
      let children: Node[] = [];
      if (levels[1]) {
        const recs = data.filter((r) => {
          const k = keyOf(r, levels[0]!);
          return g.key === "Other" ? !keep.has(k) : k === g.key;
        });
        children = topGroups(groupBy(recs, levels[1], pricing), 6).map((c) => ({
          keys: [g.key, c.key],
          value: val(c),
          cost: c.cost,
          tokens: totalTokens(c.usage),
          requests: c.requests,
        }));
      }
      return { node: { keys: [g.key], value: val(g), cost: g.cost, tokens: totalTokens(g.usage), requests: g.requests } as Node, children };
    });
  }, [data, pricing, metric, limit, levels.join("|")]);
  const total = tree.reduce((a, t) => a + t.node.value, 0);
  const color = colorScale(tree.map((t) => t.node.keys[0]!), colors);

  return (
    <Frame
      {...rest}
      defaultAria={`${metric === "cost" ? "Cost" : "Tokens"} by ${levels.map((l) => (typeof l === "string" ? l.replace("tag:", "") : "group")).join(" and ")}`}
      table={{
        columns: ["Group", metric === "cost" ? "Cost" : "Tokens", "Share"],
        rows: tree.flatMap((t) => [
          [t.node.keys[0]!, fmtV(t.node.value), `${((t.node.value / (total || 1)) * 100).toFixed(1)}%`],
          ...t.children.map((c) => [`${c.keys[0]} / ${c.keys[1]}`, fmtV(c.value), `${((c.value / (total || 1)) * 100).toFixed(1)}%`]),
        ]),
      }}
    >
      {(width) => {
        if (!total) return <Empty width={width} height={height} />;
        const outer = squarify(tree.map((t) => ({ value: t.node.value, item: t })), { x: 0, y: 0, w: width, h: height });
        const gap = 2;
        return (
          <>
            <svg width={width} height={height} style={{ display: "block", overflow: "visible" }} className="tc-plot" onPointerLeave={() => setHover(null)}>
              {outer.map((o) => {
                const c = color(o.item.node.keys[0]!);
                const header = o.item.children.length && o.h > 44 ? 20 : 0;
                const inner = o.item.children.length
                  ? squarify(o.item.children.map((ch) => ({ value: ch.value, item: ch })), { x: o.x + gap, y: o.y + header + gap, w: o.w - gap * 2, h: o.h - header - gap * 2 })
                  : [];
                return (
                  <g key={o.item.node.keys[0]}>
                    <rect
                      x={o.x + gap / 2}
                      y={o.y + gap / 2}
                      width={Math.max(0, o.w - gap)}
                      height={Math.max(0, o.h - gap)}
                      rx={4}
                      fill={c}
                      opacity={inner.length ? 0.28 : 1}
                      onPointerMove={() => setHover({ node: o.item.node, x: o.x + o.w / 2, y: o.y + 10 })}
                      onClick={onSelect ? () => onSelect(o.item.node.keys) : undefined}
                      style={{ cursor: onSelect ? "pointer" : undefined }}
                    />
                    {inner.map((r) => (
                      <g key={r.item.keys.join("/")}>
                        <rect
                          x={r.x + gap / 2}
                          y={r.y + gap / 2}
                          width={Math.max(0, r.w - gap)}
                          height={Math.max(0, r.h - gap)}
                          rx={3}
                          fill={c}
                          onPointerMove={() => setHover({ node: r.item, x: r.x + r.w / 2, y: r.y + 10 })}
                          onClick={onSelect ? () => onSelect(r.item.keys) : undefined}
                          style={{ cursor: onSelect ? "pointer" : undefined }}
                        />
                        <BoxLabel r={r} title={r.item.keys[1]!} value={fmtV(r.value)} color={onFill(c)} />
                      </g>
                    ))}
                    {inner.length ? (
                      header > 0 && (
                        <text x={o.x + 8} y={o.y + 14} fontSize={12} fontWeight={600} fill={ink.primary} pointerEvents="none">
                          {fit(`${o.item.node.keys[0]} · ${fmtV(o.item.node.value)}`, o.w - 14, 12)}
                        </text>
                      )
                    ) : (
                      <BoxLabel r={o} title={o.item.node.keys[0]!} value={`${fmtV(o.value)} · ${Math.round((o.value / total) * 100)}%`} color={onFill(c)} />
                    )}
                  </g>
                );
              })}
            </svg>
            {hover && (
              <TooltipAt x={hover.x} y={hover.y} width={width}>
                <TipTitle>{hover.node.keys.join(" / ")}</TipTitle>
                <TipRow label="Cost" value={fmt(hover.node.cost)} />
                <TipRow label="Share" value={`${((hover.node.value / total) * 100).toFixed(1)}%`} />
                <TipRow label="Tokens" value={formatTokens(hover.node.tokens)} />
                <TipRow label="Requests" value={hover.node.requests.toLocaleString("en-US")} />
              </TooltipAt>
            )}
          </>
        );
      }}
    </Frame>
  );
}

function BoxLabel({ r, title, value, color }: { r: Rect; title: string; value: string; color: string }) {
  if (r.w < 44 || r.h < 22) return null;
  const two = r.h >= 40;
  return (
    <g pointerEvents="none">
      <text x={r.x + 8} y={r.y + 16} fontSize={12} fontWeight={600} fill={color}>
        {fit(title, r.w - 14, 12)}
      </text>
      {two && (
        <text x={r.x + 8} y={r.y + 31} fontSize={11} fill={color} opacity={0.9} style={{ fontVariantNumeric: "tabular-nums" }}>
          {fit(value, r.w - 14, 11)}
        </text>
      )}
    </g>
  );
}

function fit(s: string, px: number, size: number): string {
  if (textWidth(s, size) <= px) return s;
  let out = s;
  while (out.length > 1 && textWidth(out + "…", size) > px) out = out.slice(0, -1);
  return out.length > 1 ? out + "…" : "";
}
