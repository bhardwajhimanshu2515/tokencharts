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
    <tc.TraceWaterfall spans={[]} />,
    <tc.CostSimulatorChart data={empty} scenarios={[{ cacheHitRate: 0.5 }]} />,
    <tc.CostTreemap data={empty} />,
    <tc.CostFlowChart data={empty} />,
    <tc.WasteChart data={empty} />,
    <tc.LiveUsageChart data={empty} now={0} />,
    <tc.CostOverTimeChart data={empty} spikes previous={empty} annotations={[{ at: 0, label: "x" }]} />,
    <tc.LatencyChart data={empty} metric="throughput" />,
  ];
  cases.forEach((el, i) =>
    it(`case ${i}`, () => {
      expect(() => renderToStaticMarkup(el)).not.toThrow();
    }),
  );
});

describe("interactive props render on the server", () => {
  const recs: tc.UsageRecord[] = Array.from({ length: 20 }, (_, i) => ({
    timestamp: Date.UTC(2026, 0, 1 + i),
    model: i % 2 ? "a" : "b",
    usage: { input: 1000 * (i === 15 ? 20 : 1), cachedInput: 0, cacheWrite: 0, output: 100, reasoning: 0 },
    status: i === 3 ? "error" : "ok",
  }));
  const pricing = { "*": { input: 1, output: 2 } };
  it("spikes, annotations, previous and selection show up", () => {
    const html = renderToStaticMarkup(
      <tc.CostOverTimeChart
        data={recs}
        pricing={pricing}
        spikes
        previous={recs}
        annotations={[{ at: Date.UTC(2026, 0, 5), label: "Deploy v2" }]}
        selectedRange={{ start: Date.UTC(2026, 0, 3), end: Date.UTC(2026, 0, 6) }}
        onRangeSelect={() => {}}
      />,
    );
    expect(html).toContain("tc-spike");
    expect(html).toContain("Deploy v2");
    expect(html).toContain("Previous period");
    expect(html).not.toContain("NaN");
  });
  it("dashboard with a controlled filter", () => {
    const html = renderToStaticMarkup(
      <tc.UsageDashboard data={recs} pricing={pricing} filter={{ range: { start: new Date(Date.UTC(2026, 0, 3)), end: new Date(Date.UTC(2026, 0, 8)) }, model: "a" }} />,
    );
    expect(html).toContain("Model: a");
    expect(html).toContain("Jan 3 – Jan 7");
    expect(html).toContain("Wasted spend");
  });
});
