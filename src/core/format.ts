/** 1234 → "1.2K", 1_250_000 → "1.25M". */
export function formatTokens(value: number, digits = 1): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  const fmt = (v: number, suffix: string) => {
    const d = v >= 100 ? 0 : v >= 10 ? Math.min(digits, 1) : digits;
    return sign + trimZeros(v.toFixed(d)) + suffix;
  };
  if (abs >= 1e12) return fmt(abs / 1e12, "T");
  if (abs >= 1e9) return fmt(abs / 1e9, "B");
  if (abs >= 1e6) return fmt(abs / 1e6, "M");
  if (abs >= 1e4) return fmt(abs / 1e3, "K");
  return sign + Math.round(abs).toLocaleString("en-US");
}

function trimZeros(s: string): string {
  return s.includes(".") ? s.replace(/\.?0+$/, "") : s;
}

export interface FormatCostOptions {
  currency?: string;
  locale?: string;
  /** Use 1.2K / 3.4M above 10,000. Default true. */
  compact?: boolean;
}

/**
 * Money formatter tuned for LLM costs, where single calls are often fractions of a cent:
 * $0.00042 → "$0.00042", $0.031 → "$0.031", $12.5 → "$12.50", $48200 → "$48.2K".
 */
export function formatCost(value: number, opts: FormatCostOptions = {}): string {
  const { currency = "USD", locale = "en-US", compact = true } = opts;
  const abs = Math.abs(value);
  let maxFrac = 2;
  let minFrac = 2;
  if (abs > 0 && abs < 0.01) {
    maxFrac = Math.min(8, Math.max(3, 1 - Math.floor(Math.log10(abs)) + 1));
    minFrac = 0;
  } else if (abs > 0 && abs < 1) {
    maxFrac = 3;
    minFrac = 2;
  }
  if (compact && abs >= 10_000) {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      notation: "compact",
      maximumFractionDigits: 1,
    }).format(value);
  }
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: minFrac,
    maximumFractionDigits: maxFrac,
  }).format(value);
}

export function formatPercent(value: number, digits = 0): string {
  return `${(value * 100).toFixed(digits)}%`;
}

/** 850 → "850 ms", 1530 → "1.53 s", 92000 → "1m 32s". */
export function formatDuration(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${trimZeros((ms / 1000).toFixed(2))} s`;
  const m = Math.floor(ms / 60_000);
  const s = Math.round((ms % 60_000) / 1000);
  return `${m}m ${s}s`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Short date label in UTC, matching how provider dashboards bucket usage. */
export function formatDate(d: Date, granularity: "hour" | "day" | "week" | "month" = "day"): string {
  const mon = MONTHS[d.getUTCMonth()];
  if (granularity === "month") return `${mon} ${d.getUTCFullYear()}`;
  if (granularity === "hour") return `${String(d.getUTCHours()).padStart(2, "0")}:00`;
  return `${mon} ${d.getUTCDate()}`;
}
