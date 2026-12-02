import { formatDuration, formatTokens } from "../core/format";
import { Frame, type BaseChartProps } from "../internal/Frame";
import { levelFor, LEVEL_LABEL, MeterBar, StatusIcon } from "../internal/Segmented";
import { ink, series, status } from "../internal/theme";

export interface RateLimit {
  /** e.g. "Tokens per minute", "Requests per minute", "Tokens per day". */
  label: string;
  used: number;
  limit: number;
  /** Milliseconds until the window resets (from provider headers). */
  resetsInMs?: number;
  /** Format numbers; defaults to compact token formatting. */
  format?: (v: number) => string;
}

export interface RateLimitMeterProps extends BaseChartProps {
  limits: RateLimit[];
  /** Fraction where a meter turns to a warning. Default 0.75. */
  warnAt?: number;
}

/**
 * Rate-limit headroom (TPM, RPM, daily tokens…) as a stack of meters. Feed it the
 * `x-ratelimit-*` / `anthropic-ratelimit-*` response headers.
 */
export function RateLimitMeter({ limits, warnAt = 0.75, ...rest }: RateLimitMeterProps) {
  return (
    <Frame
      {...rest}
      defaultAria="Rate limit usage"
      table={{
        columns: ["Limit", "Used", "Max", "Used %"],
        rows: limits.map((l) => [l.label, (l.format ?? formatTokens)(l.used), (l.format ?? formatTokens)(l.limit), `${Math.round((l.used / l.limit) * 100)}%`]),
      }}
    >
      {(width) => (
        <div style={{ display: "grid", gap: 14 }}>
          {limits.map((l) => {
            const f = l.format ?? ((v: number) => formatTokens(v));
            const frac = l.limit > 0 ? l.used / l.limit : 0;
            const level = levelFor(frac, warnAt, Math.min(0.95, warnAt + 0.15));
            return (
              <div key={l.label}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, marginBottom: 6 }}>
                  <span style={{ color: ink.primary, fontWeight: 500 }}>{l.label}</span>
                  {level !== "good" && (
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, color: ink.secondary }}>
                      <StatusIcon level={level} />
                      {LEVEL_LABEL[level]}
                    </span>
                  )}
                  <span style={{ marginLeft: "auto", fontVariantNumeric: "tabular-nums" }}>
                    <b>{f(l.used)}</b>
                    <span style={{ color: ink.secondary }}> / {f(l.limit)}</span>
                    {l.resetsInMs != null && <span style={{ color: ink.secondary }}> · resets in {formatDuration(l.resetsInMs)}</span>}
                  </span>
                </div>
                <MeterBar value={l.used} max={l.limit} width={width} color={level === "good" ? series(0) : status[level]} height={8} />
              </div>
            );
          })}
        </div>
      )}
    </Frame>
  );
}
