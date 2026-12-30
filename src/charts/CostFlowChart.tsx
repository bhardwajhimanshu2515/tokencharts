import * as React from "react";
import { keyOf, type GroupKey } from "../core/aggregate";
import { costBreakdown, findPricing, recordCost } from "../core/cost";
import { formatCost } from "../core/format";
import { totalTokens } from "../core/normalize";
import { TOKEN_KINDS, type TokenKind } from "../core/types";
import { Empty, Frame, TipRow, TipTitle, type BaseChartProps } from "../internal/Frame";
import { TooltipAt } from "../internal/StackedColumns";
import { colorScale, ink, TOKEN_KIND_COLOR, TOKEN_KIND_LABEL } from "../internal/theme";
import type { CurrencyProps, DataProps } from "./common";

/** A level of the flow: a group key, or `"tokenKind"` (input, cached input, output…) as the last level. */
export type FlowLevel = GroupKey | "tokenKind";

export interface CostFlowChartProps extends BaseChartProps, DataProps, CurrencyProps {
  /** Columns from left to right. Default `["tag:team", "model", "tokenKind"]` (without the tag when records have none). */
  levels?: FlowLevel[];
  /** Max nodes per column; the rest fold into "Other". Default 7. */
  limit?: number;
  colors?: Record<string, string>;
}

interface FlowNode {
  id: string;
  level: number;
  key: string;
  label: string;
  value: number;
  color: string;
  y: number;
  h: number;
  x0: number;
  x1: number;
}
interface FlowLink {
  source: FlowNode;
  target: FlowNode;
  value: number;
  sy: number;
  ty: number;
  color: string;
}

/**
 * Sankey diagram of spend: e.g. feature → model → token type, so you can follow a
 * dollar from the team that spent it to the tokens it bought.
 */
export function CostFlowChart({ data, pricing, levels, limit = 7, colors, currency, locale, ...rest }: CostFlowChartProps) {
  const lv: FlowLevel[] = levels ?? (data.some((r) => r.tags?.team) ? ["tag:team", "model", "tokenKind"] : ["model", "tokenKind"]);
  const height = rest.height ?? 320;
  const fmt = (v: number) => formatCost(v, { currency, locale });
  const [hover, setHover] = React.useState<{ kind: "node"; n: FlowNode } | { kind: "link"; l: FlowLink } | null>(null);

  const flows = React.useMemo(() => {
    // value per path (one entry per record, split by token kind when that level is present)
    const paths: Array<{ keys: string[]; value: number }> = [];
    const kindIdx = lv.indexOf("tokenKind");
    for (const r of data) {
      const base = lv.map((l, i) => (i === kindIdx ? "" : keyOf(r, l as GroupKey)));
      if (kindIdx < 0) {
        paths.push({ keys: base, value: recordCost(r, pricing) });
        continue;
      }
      const cost = recordCost(r, pricing);
      const p = findPricing(pricing, r.model);
      const parts: Record<TokenKind, number> = p
        ? costBreakdown(r.usage, p)
        : (Object.fromEntries(TOKEN_KINDS.map((k) => [k, totalTokens(r.usage) ? (r.usage[k] / totalTokens(r.usage)) * cost : 0])) as Record<TokenKind, number>);
      const sum = TOKEN_KINDS.reduce((a, k) => a + parts[k], 0);
      for (const k of TOKEN_KINDS) {
        const v = sum ? (parts[k] / sum) * cost : 0;
        if (v > 0) paths.push({ keys: base.map((b, i) => (i === kindIdx ? k : b)), value: v });
      }
    }
    // fold small nodes per level
    const kept = lv.map((_, i) => {
      const tot = new Map<string, number>();
      for (const p of paths) tot.set(p.keys[i]!, (tot.get(p.keys[i]!) ?? 0) + p.value);
      const sorted = [...tot.entries()].sort((a, b) => b[1] - a[1]);
      return new Set(sorted.length > limit ? sorted.slice(0, limit - 1).map(([k]) => k) : sorted.map(([k]) => k));
    });
    for (const p of paths) p.keys = p.keys.map((k, i) => (kept[i]!.has(k) ? k : "Other"));
    return paths;
  }, [data, pricing, lv.join("|"), limit]);

  const total = flows.reduce((a, p) => a + p.value, 0);
  const firstKeys = [...new Set(flows.map((p) => p.keys[0]!))];
  const firstColor = colorScale(firstKeys, colors);

  return (
    <Frame
      {...rest}
      defaultAria={`Cost flow: ${lv.map((l) => (l === "tokenKind" ? "token type" : typeof l === "string" ? l.replace("tag:", "") : "group")).join(" → ")}`}
      table={{
        columns: [...lv.map((l) => (l === "tokenKind" ? "Token type" : typeof l === "string" ? l.replace("tag:", "") : "Group")), "Cost"],
        rows: aggregatePaths(flows).map((p) => [...p.keys.map((k, i) => (lv[i] === "tokenKind" ? TOKEN_KIND_LABEL[k as TokenKind] ?? k : k)), fmt(p.value)]),
      }}
    >
      {(width) => {
        if (!total || lv.length < 2) return <Empty width={width} height={height} />;
        const { nodes, links } = layout(flows, lv, width, height, firstColor, (k) => (k in TOKEN_KIND_LABEL ? TOKEN_KIND_LABEL[k as TokenKind] : k));
        const nodeW = 10;
        const isHot = (l: FlowLink) =>
          !hover ? true : hover.kind === "link" ? hover.l === l : hover.n === l.source || hover.n === l.target;
        return (
          <>
            <svg width={width} height={height} style={{ display: "block", overflow: "visible" }} className="tc-plot" onPointerLeave={() => setHover(null)}>
              {links.map((l, i) => {
                const x0 = l.source.x1;
                const x1 = l.target.x0;
                const w = Math.max(1, (l.value / total) * nodesScale(height, lv, flows));
                const mx = (x0 + x1) / 2;
                return (
                  <path
                    key={i}
                    d={`M${x0},${l.sy + w / 2}C${mx},${l.sy + w / 2} ${mx},${l.ty + w / 2} ${x1},${l.ty + w / 2}`}
                    fill="none"
                    stroke={l.color}
                    strokeWidth={w}
                    strokeOpacity={isHot(l) ? 0.38 : 0.08}
                    onPointerMove={() => setHover({ kind: "link", l })}
                  />
                );
              })}
              {nodes.map((n) => (
                <g key={n.id} onPointerMove={() => setHover({ kind: "node", n })}>
                  <rect x={n.x0} y={n.y} width={nodeW} height={Math.max(1, n.h)} rx={2} fill={n.color} />
                  {n.h >= 11 && (
                    <text
                      x={n.level === lv.length - 1 ? n.x0 - 6 : n.x1 + 6}
                      y={n.y + n.h / 2}
                      dy="0.35em"
                      textAnchor={n.level === lv.length - 1 ? "end" : "start"}
                      fontSize={11}
                      fill={ink.primary}
                      stroke={ink.surface}
                      strokeWidth={3}
                      paintOrder="stroke"
                      strokeLinejoin="round"
                      pointerEvents="none"
                    >
                      {n.label} <tspan fill={ink.secondary}>{fmt(n.value)}</tspan>
                    </text>
                  )}
                </g>
              ))}
            </svg>
            {hover && (
              <TooltipAt
                x={hover.kind === "node" ? hover.n.x1 : (hover.l.source.x1 + hover.l.target.x0) / 2}
                y={hover.kind === "node" ? hover.n.y : (hover.l.sy + hover.l.ty) / 2}
                width={width}
              >
                {hover.kind === "node" ? (
                  <>
                    <TipTitle>{hover.n.label}</TipTitle>
                    <TipRow color={hover.n.color} label="Cost" value={fmt(hover.n.value)} />
                    <TipRow label="Share" value={`${((hover.n.value / total) * 100).toFixed(1)}%`} />
                  </>
                ) : (
                  <>
                    <TipTitle>
                      {hover.l.source.label} → {hover.l.target.label}
                    </TipTitle>
                    <TipRow color={hover.l.color} label="Cost" value={fmt(hover.l.value)} />
                    <TipRow label="Share" value={`${((hover.l.value / total) * 100).toFixed(1)}%`} />
                  </>
                )}
              </TooltipAt>
            )}
          </>
        );
      }}
    </Frame>
  );
}

function aggregatePaths(paths: Array<{ keys: string[]; value: number }>) {
  const m = new Map<string, { keys: string[]; value: number }>();
  for (const p of paths) {
    const id = p.keys.join("\u0000");
    const e = m.get(id) ?? { keys: p.keys, value: 0 };
    e.value += p.value;
    m.set(id, e);
  }
  return [...m.values()].sort((a, b) => b.value - a.value);
}

const PAD = 8;
/** Pixels per unit of total value, shared by node heights and link widths. */
function nodesScale(height: number, lv: FlowLevel[], flows: Array<{ keys: string[] }>): number {
  const maxNodes = Math.max(...lv.map((_, i) => new Set(flows.map((f) => f.keys[i])).size));
  return height - PAD * (maxNodes - 1) - 4;
}

type Placed = FlowNode;

function layout(
  flows: Array<{ keys: string[]; value: number }>,
  lv: FlowLevel[],
  width: number,
  height: number,
  firstColor: (k: string) => string,
  labelOf: (k: string) => string,
): { nodes: Placed[]; links: Array<FlowLink & { source: Placed; target: Placed }> } {
  const total = flows.reduce((a, f) => a + f.value, 0);
  const px = nodesScale(height, lv, flows) / total;
  const xLeft = 2;
  const xRight = width - 12;
  const usable = Math.max(40, xRight - xLeft);
  const colX = (i: number) => (lv.length === 1 ? xLeft : xLeft + (i / (lv.length - 1)) * usable) - (i === lv.length - 1 ? 10 : 0);

  const nodes: Placed[] = [];
  const byId = new Map<string, Placed>();
  lv.forEach((level, i) => {
    const tot = new Map<string, number>();
    for (const f of flows) tot.set(f.keys[i]!, (tot.get(f.keys[i]!) ?? 0) + f.value);
    const keys = [...tot.keys()].sort((a, b) =>
      level === "tokenKind" ? TOKEN_KINDS.indexOf(a as TokenKind) - TOKEN_KINDS.indexOf(b as TokenKind) : a === "Other" ? 1 : b === "Other" ? -1 : tot.get(b)! - tot.get(a)!,
    );
    const used = keys.reduce((a, k) => a + tot.get(k)! * px, 0) + PAD * (keys.length - 1);
    let y = (height - used) / 2;
    for (const k of keys) {
      const h = tot.get(k)! * px;
      const color = level === "tokenKind" ? TOKEN_KIND_COLOR[k as TokenKind] ?? ink.other : i === 0 ? firstColor(k) : k === "Other" ? ink.other : ink.secondary;
      const n: Placed = { id: `${i}:${k}`, level: i, key: k, label: labelOf(k), value: tot.get(k)!, color, y, h, x0: colX(i), x1: colX(i) + 10 };
      nodes.push(n);
      byId.set(n.id, n);
      y += h + PAD;
    }
  });

  // links between consecutive columns: the first hop keeps the colour of the node it
  // came from; later hops merge and take the token-type colour (or neutral grey)
  const linkMap = new Map<string, { s: Placed; t: Placed; value: number; color: string; order: string }>();
  for (const f of flows) {
    for (let i = 0; i < lv.length - 1; i++) {
      const s = byId.get(`${i}:${f.keys[i]}`)!;
      const t = byId.get(`${i + 1}:${f.keys[i + 1]}`)!;
      const id = `${s.id}>${t.id}`;
      const color = i === 0 ? s.color : lv[i + 1] === "tokenKind" ? t.color : ink.other;
      const e = linkMap.get(id) ?? { s, t, value: 0, color, order: f.keys[0]! };
      e.value += f.value;
      linkMap.set(id, e);
    }
  }
  const list = [...linkMap.values()];
  const order = (n: Placed) => nodes.indexOf(n);
  const sOff = new Map<string, number>();
  const tOff = new Map<string, number>();
  const links = list
    .sort((a, b) => order(a.s) - order(b.s) || order(a.t) - order(b.t))
    .map((e) => {
      const so = sOff.get(e.s.id) ?? 0;
      sOff.set(e.s.id, so + e.value * px);
      return { e, sy: e.s.y + so };
    })
    .sort((a, b) => order(a.e.t) - order(b.e.t) || order(a.e.s) - order(b.e.s))
    .map(({ e, sy }) => {
      const to = tOff.get(e.t.id) ?? 0;
      tOff.set(e.t.id, to + e.value * px);
      return { source: e.s, target: e.t, value: e.value, sy, ty: e.t.y + to, color: e.color };
    });
  return { nodes, links };
}
