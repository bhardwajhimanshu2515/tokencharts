import type { TokenKind } from "../core/types";

/**
 * Every colour is a CSS variable with a light-mode fallback, so charts look right
 * without importing `tokencharts/styles.css`. Import the stylesheet to get dark
 * mode, or override any `--tc-*` variable to match your brand.
 */
const SERIES_LIGHT = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];

export const series = (i: number): string => `var(--tc-series-${(i % 8) + 1}, ${SERIES_LIGHT[i % 8]})`;

export const ink = {
  primary: "var(--tc-text-primary, #191919)",
  secondary: "var(--tc-text-secondary, #666666)",
  grid: "var(--tc-grid, #e7e7e7)",
  axis: "var(--tc-axis, #c2c2c2)",
  surface: "var(--tc-surface, #ffffff)",
  track: "var(--tc-track, #eef4fc)",
  other: "var(--tc-other, #9c9c9c)",
};

export const status = {
  good: "var(--tc-status-good, #0aac23)",
  warning: "var(--tc-status-warning, #fbb315)",
  serious: "var(--tc-status-serious, #f18a59)",
  critical: "var(--tc-status-critical, #dc3c3d)",
};

/** Fixed colour per token kind, in stack order (validated as an adjacent set). */
export const TOKEN_KIND_COLOR: Record<TokenKind, string> = {
  input: series(0),
  cachedInput: series(1),
  cacheWrite: series(2),
  output: series(3),
  reasoning: series(4),
};

export const TOKEN_KIND_LABEL: Record<TokenKind, string> = {
  input: "Input",
  cachedInput: "Cached input",
  cacheWrite: "Cache write",
  output: "Output",
  reasoning: "Reasoning",
};

/** Text placed inside a filled mark: near-black on the yellow slot, white elsewhere. */
export const onFill = (color: string): string =>
  color.includes("series-4") || color.includes("warning") ? "#0b0b0b" : "#ffffff";

export const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

/**
 * Stable colour assignment for categories (models, teams…): the same key always
 * gets the same slot within one chart, regardless of its rank. Pass `colors` to
 * pin keys to colours across charts.
 */
export function colorScale(keys: string[], colors?: Record<string, string>, otherKey = "Other"): (key: string) => string {
  const sorted = [...new Set(keys)].filter((k) => k !== otherKey).sort();
  return (key: string) => {
    if (colors?.[key]) return colors[key]!;
    if (key === otherKey) return ink.other;
    const i = sorted.indexOf(key);
    return series(i < 0 ? 0 : i);
  };
}
