import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { examples } from "../scripts/examples";
import * as tc from "../src";

describe("every example renders on the server", () => {
  for (const ex of examples) {
    it(ex.id, () => {
      const html = renderToStaticMarkup(ex.element);
      expect(html.length).toBeGreaterThan(200);
      expect(html).not.toContain("NaN");
    });
  }
});

describe("charts survive empty data", () => {
  const empty: tc.UsageRecord[] = [];
  const cases = [
    <tc.TokenUsageChart data={empty} />,
    <tc.CostOverTimeChart data={empty} />,
    <tc.CostOverTimeChart data={empty} cumulative budget={10} />,
    <tc.CostByModelChart data={empty} />,
    <tc.TokenBreakdownChart data={empty} />,
    <tc.BudgetGauge budget={0} />,
    <tc.ContextWindowMeter limit={0} />,
    <tc.RateLimitMeter limits={[]} />,
    <tc.CostHistogram data={empty} />,
    <tc.LatencyChart data={empty} />,
    <tc.UnitCostChart data={empty} />,
    <tc.ModelComparisonChart data={empty} />,
    <tc.CacheEfficiencyChart data={empty} />,
    <tc.UsageHeatmap data={empty} />,
    <tc.Sparkline values={[]} />,
    <tc.UsageSummary data={empty} />,
    <tc.UsageDashboard data={empty} />,
  ];
  cases.forEach((el, i) =>
    it(`case ${i}`, () => {
      expect(() => renderToStaticMarkup(el)).not.toThrow();
    }),
  );
});
