import { computeCost, findPricing, recordCost } from "./cost";
import type { PricingTable, TokenUsage, UsageRecord } from "./types";

/**
 * A "what if" change to replay your real traffic against. Combine any fields.
 */
export interface Scenario {
  /** Name shown in charts, e.g. "Move 60% of gpt-4.1 to mini". */
  label?: string;
  /**
   * Switch models: `{ "gpt-4.1": "gpt-4.1-mini" }` (keys match the model id exactly
   * or as a prefix, like pricing tables), or a function returning the new model
   * (or `undefined` to leave a call alone).
   */
  switchModel?: Record<string, string> | ((r: UsageRecord) => string | undefined);
  /** Fraction of the matching calls to switch, 0–1. Default 1 (all of them). */
  share?: number;
  /** Raise the prompt-cache hit rate (cache reads ÷ all input) of every call to at least this, 0–1. */
  cacheHitRate?: number;
  /** Multiply output and reasoning tokens, e.g. 0.8 for shorter answers. */
  outputScale?: number;
  /** A different price list, e.g. a negotiated discount or a new provider. Default: the current one. */
  pricing?: PricingTable;
  /** Only change calls that pass this test. */
  filter?: (r: UsageRecord) => boolean;
}

export interface SimulationResult {
  label: string;
  baseline: number;
  simulated: number;
  /** baseline − simulated (negative when the scenario costs more). */
  savings: number;
  /** savings ÷ baseline. */
  savingsRate: number;
  /** Spend per model before and after, sorted by baseline spend. Switched spend counts toward the new model. */
  byModel: Array<{ model: string; baseline: number; simulated: number }>;
  /** Models the scenario needed a price for but the table didn't have. Their calls keep their current cost. */
  missingPricing: string[];
}

function matchKey(map: Record<string, string>, model: string): string | undefined {
  if (map[model]) return map[model];
  let best: string | undefined;
  for (const k of Object.keys(map)) if (model.startsWith(k) && (!best || k.length > best.length)) best = k;
  return best ? map[best] : undefined;
}

function adjustUsage(u: TokenUsage, s: Scenario): TokenUsage {
  let { input, cachedInput } = u;
  if (s.cacheHitRate != null) {
    const all = u.input + u.cachedInput + u.cacheWrite;
    const target = Math.min(1, Math.max(0, s.cacheHitRate)) * all;
    if (cachedInput < target) {
      const move = Math.min(input, target - cachedInput);
      input -= move;
      cachedInput += move;
    }
  }
  const k = s.outputScale ?? 1;
  return { input, cachedInput, cacheWrite: u.cacheWrite, output: u.output * k, reasoning: u.reasoning * k };
}

/**
 * Re-price your real usage under a scenario: switch models, raise the cache hit
 * rate, shorten outputs or change prices, and see what it would have cost.
 *
 * ```ts
 * simulateCost(records, pricing, { switchModel: { "gpt-4.1": "gpt-4.1-mini" }, share: 0.6 })
 * // → { baseline: 1840, simulated: 1012, savings: 828, savingsRate: 0.45, … }
 * ```
 */
export function simulateCost(records: UsageRecord[], pricing: PricingTable | undefined, scenario: Scenario): SimulationResult {
  const share = Math.min(1, Math.max(0, scenario.share ?? 1));
  const newPricing = scenario.pricing ?? pricing;
  const changesUsage = scenario.cacheHitRate != null || (scenario.outputScale != null && scenario.outputScale !== 1);
  const missing = new Set<string>();
  const models = new Map<string, { baseline: number; simulated: number }>();
  const add = (m: string, k: "baseline" | "simulated", v: number) => {
    const e = models.get(m) ?? { baseline: 0, simulated: 0 };
    e[k] += v;
    models.set(m, e);
  };
  const priced = (model: string, usage: TokenUsage): number | undefined => {
    const p = findPricing(newPricing, model);
    if (!p) missing.add(model);
    return p ? computeCost(usage, p) : undefined;
  };

  let baseline = 0;
  let simulated = 0;
  for (const r of records) {
    const base = recordCost(r, pricing);
    baseline += base;
    add(r.model, "baseline", base);
    const applies = !scenario.filter || scenario.filter(r);
    const target = applies && scenario.switchModel
      ? typeof scenario.switchModel === "function"
        ? scenario.switchModel(r)
        : matchKey(scenario.switchModel, r.model)
      : undefined;
    const usage = applies && changesUsage ? adjustUsage(r.usage, scenario) : r.usage;
    const repriced = applies && (changesUsage || scenario.pricing != null);

    // the part that stays on its model
    const stay = repriced ? (priced(r.model, usage) ?? base) : base;
    if (target && target !== r.model && share > 0) {
      const moved = priced(target, usage);
      if (moved == null) {
        simulated += stay;
        add(r.model, "simulated", stay);
      } else {
        simulated += stay * (1 - share) + moved * share;
        add(r.model, "simulated", stay * (1 - share));
        add(target, "simulated", moved * share);
      }
    } else {
      simulated += stay;
      add(r.model, "simulated", stay);
    }
  }
  const byModel = [...models.entries()]
    .map(([model, v]) => ({ model, ...v }))
    .sort((a, b) => b.baseline - a.baseline || b.simulated - a.simulated);
  return {
    label: scenario.label ?? "Scenario",
    baseline,
    simulated,
    savings: baseline - simulated,
    savingsRate: baseline ? (baseline - simulated) / baseline : 0,
    byModel,
    missingPricing: [...missing].sort(),
  };
}
