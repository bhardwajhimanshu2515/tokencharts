import type { CostBreakdown, ModelPricing, PricingTable, TokenUsage, UsageRecord } from "./types";

const PER = 1_000_000;

/** Look up pricing for a model: exact id, then the longest matching prefix, then `"*"`. */
export function findPricing(table: PricingTable | undefined, model: string): ModelPricing | undefined {
  if (!table) return undefined;
  if (table[model]) return table[model];
  let best: string | undefined;
  for (const key of Object.keys(table)) {
    if (key !== "*" && model.startsWith(key) && (!best || key.length > best.length)) best = key;
  }
  return best ? table[best] : table["*"];
}

/** Cost of one usage object, split by token kind. */
export function costBreakdown(usage: TokenUsage, pricing: ModelPricing): CostBreakdown {
  const input = (usage.input * pricing.input) / PER;
  const cachedInput = (usage.cachedInput * (pricing.cachedInput ?? pricing.input)) / PER;
  const cacheWrite = (usage.cacheWrite * (pricing.cacheWrite ?? pricing.input)) / PER;
  const output = (usage.output * pricing.output) / PER;
  const reasoning = (usage.reasoning * (pricing.reasoning ?? pricing.output)) / PER;
  return { input, cachedInput, cacheWrite, output, reasoning, total: input + cachedInput + cacheWrite + output + reasoning };
}

export function computeCost(usage: TokenUsage, pricing: ModelPricing): number {
  return costBreakdown(usage, pricing).total;
}

/**
 * Cost of a record: its own `cost` if set, else computed from the pricing table.
 * Returns 0 (and does not throw) when neither is available.
 */
export function recordCost(record: UsageRecord, pricing?: PricingTable): number {
  if (typeof record.cost === "number") return record.cost;
  const p = findPricing(pricing, record.model);
  return p ? computeCost(record.usage, p) : 0;
}

/** Returns a copy of the records with `cost` filled in wherever it was missing. */
export function withCosts(records: UsageRecord[], pricing?: PricingTable): UsageRecord[] {
  return records.map((r) => (typeof r.cost === "number" ? r : { ...r, cost: recordCost(r, pricing) }));
}

/**
 * Money saved by prompt caching: what the cached tokens would have cost at the full
 * input price, minus what they did cost (cache writes are charged as a premium, so
 * they reduce the savings when priced above input).
 */
export function cacheSavings(usage: TokenUsage, pricing: ModelPricing): number {
  const full = pricing.input;
  const read = pricing.cachedInput ?? full;
  const write = pricing.cacheWrite ?? full;
  return (usage.cachedInput * (full - read) - usage.cacheWrite * (write - full)) / PER;
}

/** Cost per 1M tokens (blended unit price). */
export function costPerMillion(cost: number, tokens: number): number {
  return tokens === 0 ? 0 : (cost / tokens) * PER;
}
