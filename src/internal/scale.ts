export type Scale = ((v: number) => number) & { domain: [number, number]; range: [number, number]; ticks: number[] };

/** "Nice" round tick values from 0 (or min) to at least max. */
export function niceTicks(min: number, max: number, count = 5): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1];
  if (max === min) max = min + (min === 0 ? 1 : Math.abs(min));
  const span = max - min;
  const raw = span / Math.max(1, count);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
  const start = Math.floor(min / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= max + step * 0.5 && ticks.length < 50; v += step) ticks.push(round(v));
  if (ticks[ticks.length - 1]! < max) ticks.push(round(ticks[ticks.length - 1]! + step));
  return ticks;
}

const round = (v: number) => Number.parseFloat(v.toPrecision(12));

export function linearScale(domain: [number, number], range: [number, number], nice = true, tickCount = 5): Scale {
  const ticks = nice ? niceTicks(domain[0], domain[1], tickCount) : [domain[0], domain[1]];
  const d0 = nice ? ticks[0]! : domain[0];
  const d1 = nice ? ticks[ticks.length - 1]! : domain[1];
  const k = d1 === d0 ? 0 : (range[1] - range[0]) / (d1 - d0);
  const f = ((v: number) => range[0] + (v - d0) * k) as Scale;
  f.domain = [d0, d1];
  f.range = range;
  f.ticks = ticks;
  return f;
}

/** Evenly spaced bands with an inner gap, like d3.scaleBand. */
export function bandScale(n: number, range: [number, number], paddingInner = 0.3, paddingOuter = 0.15) {
  const total = range[1] - range[0];
  const step = total / Math.max(1, n - paddingInner + paddingOuter * 2);
  const bandwidth = step * (1 - paddingInner);
  const offset = range[0] + step * paddingOuter;
  return { step, bandwidth, x: (i: number) => offset + i * step };
}

/** Pick ~maxLabels evenly spaced indices from n items (always includes the last). */
export function thinIndices(n: number, maxLabels: number): number[] {
  if (n <= maxLabels) return Array.from({ length: n }, (_, i) => i);
  const every = Math.ceil(n / maxLabels);
  const out: number[] = [];
  for (let i = 0; i < n; i += every) out.push(i);
  const lastShown = out[out.length - 1]!;
  if (lastShown !== n - 1) {
    if (n - 1 - lastShown >= every * 0.75) out.push(n - 1);
    else out[out.length - 1] = n - 1;
  }
  return out;
}
