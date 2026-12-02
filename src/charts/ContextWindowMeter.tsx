import * as React from "react";
import { formatTokens } from "../core/format";
import { normalizeUsage } from "../core/normalize";
import { Frame, Legend, TipRow, TipTitle, type BaseChartProps } from "../internal/Frame";
import { levelFor, LEVEL_LABEL, SegmentedBar, StatusIcon } from "../internal/Segmented";
import { TooltipAt } from "../internal/StackedColumns";
import { ink, series } from "../internal/theme";

export interface ContextSegment {
  label: string;
  tokens: number;
  color?: string;
}

export interface ContextWindowMeterProps extends BaseChartProps {
  /** The model's context window in tokens, e.g. 200_000. */
  limit: number;
  /**
   * What fills the window, e.g. system prompt, tools, history, latest message, files.
   * Alternatively pass `usage` from the last call.
   */
  segments?: ContextSegment[];
  /** Raw usage from the last call (any provider shape); input tokens are what's in context. */
  usage?: unknown;
  /** Tokens to keep free for the reply (max output). Drawn as a reserved block. */
  reserveOutput?: number;
  /** Fraction where the meter turns to a warning. Default 0.75. */
  warnAt?: number;
  /** Optional model name for the header. */
  model?: string;
}

/**
 * How full a conversation's context window is, and with what — so users (and you)
 * can see when it's time to compact or start a new thread.
 */
export function ContextWindowMeter({ limit, segments, usage, reserveOutput = 0, warnAt = 0.75, model, hideLegend, ...rest }: ContextWindowMeterProps) {
  const [hover, setHover] = React.useState<string | null>(null);
  const segs = React.useMemo<ContextSegment[]>(() => {
    if (segments) return segments;
    if (usage !== undefined) {
      const u = normalizeUsage(usage);
      return [
        { label: "Cached", tokens: u.cachedInput + u.cacheWrite },
        { label: "New input", tokens: u.input },
      ].filter((s) => s.tokens > 0);
    }
    return [];
  }, [segments, usage]);
  const used = segs.reduce((a, s) => a + s.tokens, 0);
  const frac = limit > 0 ? (used + reserveOutput) / limit : 0;
  const level = levelFor(frac, warnAt, Math.min(0.95, warnAt + 0.15));
  const parts = segs.map((s, i) => ({ key: `${i}`, label: s.label, value: s.tokens, color: s.color ?? series(i) }));
  if (reserveOutput > 0) parts.push({ key: "reserve", label: "Reserved for output", value: reserveOutput, color: ink.other });
  const free = Math.max(0, limit - used - reserveOutput);

  return (
    <Frame
      {...rest}
      defaultAria={`Context window ${Math.round(frac * 100)}% full: ${formatTokens(used)} of ${formatTokens(limit)} tokens`}
      table={{
        columns: ["Part", "Tokens", "Share of window"],
        rows: [...parts.map((p) => [p.label, formatTokens(p.value), `${((p.value / limit) * 100).toFixed(1)}%`]), ["Free", formatTokens(free), `${((free / limit) * 100).toFixed(1)}%`]],
      }}
    >
      {(width) => (
        <div style={{ position: "relative" }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
            <span style={{ fontSize: 22, fontWeight: 600 }}>{formatTokens(used + reserveOutput)}</span>
            <span style={{ fontSize: 13, color: ink.secondary }}>
              of {formatTokens(limit)} tokens{model ? ` · ${model}` : ""}
            </span>
            <span style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12 }}>
              <StatusIcon level={level} />
              {Math.round(frac * 100)}% full{level !== "good" ? ` · ${LEVEL_LABEL[level]}` : ""}
            </span>
          </div>
          <SegmentedBar
            segments={parts}
            width={width}
            total={limit}
            trackColor="var(--tc-track, #eef4fc)"
            labelFor={(s) => formatTokens(s.value)}
            hovered={hover}
            onHover={setHover}
          />
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: ink.secondary, marginTop: 4 }}>
            <span>0</span>
            <span>{formatTokens(free)} free</span>
          </div>
          {!hideLegend && parts.length > 0 && (
            <div style={{ marginTop: 6 }}>
              <Legend items={parts.map((p) => ({ label: p.label, color: p.color }))} />
            </div>
          )}
          {hover != null && (() => {
            const p = parts.find((x) => x.key === hover);
            if (!p) return null;
            return (
              <TooltipAt x={width / 2} y={36} width={width}>
                <TipTitle>{p.label}</TipTitle>
                <TipRow color={p.color} label="Tokens" value={formatTokens(p.value)} />
                <TipRow label="Of window" value={`${((p.value / limit) * 100).toFixed(1)}%`} />
              </TooltipAt>
            );
          })()}
        </div>
      )}
    </Frame>
  );
}
