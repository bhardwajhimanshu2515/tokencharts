/**
 * A bar with a 4px rounded data-end and a square baseline.
 * `orientation` is the direction the bar grows.
 */
export function barPath(
  x: number,
  y: number,
  w: number,
  h: number,
  orientation: "up" | "right" = "up",
  radius = 4,
  roundEnd = true,
): string {
  if (w <= 0 || h <= 0) return "";
  const r = roundEnd ? Math.min(radius, orientation === "up" ? Math.min(w / 2, h) : Math.min(h / 2, w)) : 0;
  if (orientation === "up") {
    return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
  }
  return `M${x},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x}Z`;
}

/** Polyline path through points, skipping NaN gaps. */
export function linePath(points: Array<[number, number]>): string {
  let d = "";
  let pen = false;
  for (const [x, y] of points) {
    if (!Number.isFinite(y)) {
      pen = false;
      continue;
    }
    d += `${pen ? "L" : "M"}${x.toFixed(2)},${y.toFixed(2)}`;
    pen = true;
  }
  return d;
}

export function areaPath(points: Array<[number, number]>, baseline: number): string {
  const pts = points.filter(([, y]) => Number.isFinite(y));
  if (pts.length === 0) return "";
  return `${linePath(pts)}L${pts[pts.length - 1]![0].toFixed(2)},${baseline}L${pts[0]![0].toFixed(2)},${baseline}Z`;
}

/** SVG arc for a donut slice / gauge segment. Angles in radians, 0 = 12 o'clock, clockwise. */
export function arcPath(cx: number, cy: number, rOuter: number, rInner: number, a0: number, a1: number): string {
  const pt = (r: number, a: number) => [cx + r * Math.sin(a), cy - r * Math.cos(a)] as const;
  const large = a1 - a0 > Math.PI ? 1 : 0;
  const [x0, y0] = pt(rOuter, a0);
  const [x1, y1] = pt(rOuter, a1);
  const [x2, y2] = pt(rInner, a1);
  const [x3, y3] = pt(rInner, a0);
  return `M${x0},${y0}A${rOuter},${rOuter} 0 ${large} 1 ${x1},${y1}L${x2},${y2}A${rInner},${rInner} 0 ${large} 0 ${x3},${y3}Z`;
}
