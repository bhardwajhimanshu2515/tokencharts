import type { PricingTable, UsageRecord } from "../src/core/types";

/**
 * Deterministic fake usage for docs and screenshots.
 * Prices are ILLUSTRATIVE placeholders, not any provider's current rates.
 */
export const pricing: PricingTable = {
  "gpt-4.1": { input: 2, cachedInput: 0.5, output: 8 },
  "gpt-4.1-mini": { input: 0.4, cachedInput: 0.1, output: 1.6 },
  "o4-mini": { input: 1.1, cachedInput: 0.275, output: 4.4 },
  "claude-sonnet-4": { input: 3, cachedInput: 0.3, cacheWrite: 3.75, output: 15 },
  "claude-haiku-3.5": { input: 0.8, cachedInput: 0.08, cacheWrite: 1, output: 4 },
  "gemini-2.5-flash": { input: 0.3, cachedInput: 0.075, output: 2.5 },
};

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const MODELS = [
  { model: "claude-sonnet-4", share: 0.3, inMean: 9000, outMean: 900, cache: 0.62, write: 0.06, reasoning: 0, lat: 5200, ttft: 900 },
  { model: "gpt-4.1", share: 0.22, inMean: 5000, outMean: 700, cache: 0.35, write: 0, reasoning: 0, lat: 3800, ttft: 650 },
  { model: "gpt-4.1-mini", share: 0.2, inMean: 2500, outMean: 400, cache: 0.3, write: 0, reasoning: 0, lat: 1700, ttft: 380 },
  { model: "o4-mini", share: 0.1, inMean: 3500, outMean: 500, cache: 0.2, write: 0, reasoning: 2400, lat: 9500, ttft: 4200 },
  { model: "gemini-2.5-flash", share: 0.12, inMean: 6000, outMean: 600, cache: 0.25, write: 0, reasoning: 300, lat: 2300, ttft: 450 },
  { model: "claude-haiku-3.5", share: 0.06, inMean: 3000, outMean: 350, cache: 0.5, write: 0.05, reasoning: 0, lat: 1500, ttft: 350 },
];

const TEAMS = ["support-bot", "search", "code-review", "summaries"];

/** ~`perDay` calls a day for `days` days ending on `end` (UTC). Usage grows over the period. */
export function makeRecords({ days = 30, perDay = 60, end = Date.UTC(2026, 11, 1), seed = 7 } = {}): UsageRecord[] {
  const r = rng(seed);
  const out: UsageRecord[] = [];
  const lognorm = (mean: number) => mean * Math.exp((r() + r() + r() - 1.5) * 1.1);
  for (let d = 0; d < days; d++) {
    const dayStart = end - (days - d) * 86_400_000;
    const weekday = new Date(dayStart).getUTCDay();
    const growth = 0.6 + (d / days) * 0.8;
    const weekend = weekday === 0 || weekday === 6 ? 0.45 : 1;
    const n = Math.round(perDay * growth * weekend * (0.85 + r() * 0.3));
    for (let i = 0; i < n; i++) {
      let pick = r();
      const m = MODELS.find((x) => (pick -= x.share) < 0) ?? MODELS[0]!;
      const inputAll = Math.round(lognorm(m.inMean * 3));
      const cached = Math.round(inputAll * m.cache * (0.6 + r() * 0.8) * (d > days * 0.5 ? 1.15 : 0.85));
      const write = Math.round(inputAll * m.write * r() * 2);
      const cachedInput = Math.min(inputAll, cached);
      const cacheWrite = Math.min(inputAll - cachedInput, write);
      const output = Math.round(lognorm(m.outMean * 2));
      const reasoning = m.reasoning ? Math.round(lognorm(m.reasoning)) : 0;
      const hour = Math.floor(r() * 24);
      const latencyMs = Math.round(lognorm(m.lat) * (hour >= 14 && hour <= 18 ? 1.25 : 1));
      out.push({
        timestamp: dayStart + hour * 3_600_000 + Math.floor(r() * 3_600_000),
        model: m.model,
        usage: { input: inputAll - cachedInput - cacheWrite, cachedInput, cacheWrite, output, reasoning },
        latencyMs,
        ttftMs: Math.round(Math.min(latencyMs * 0.8, lognorm(m.ttft))),
        tags: { team: TEAMS[Math.floor(r() * TEAMS.length)]!, user: `user-${1 + Math.floor(r() * 40)}` },
      });
    }
  }
  return out.sort((a, b) => Number(a.timestamp) - Number(b.timestamp));
}
