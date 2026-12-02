import * as React from "react";

/**
 * Hover state as an index, driven by pointer *and* keyboard:
 * focus the chart, then ←/→ (or ↑/↓) step through points, Home/End jump, Esc clears.
 */
export function useIndexHover(count: number) {
  const [index, setIndex] = React.useState<number | null>(null);
  const onKeyDown = React.useCallback(
    (e: React.KeyboardEvent) => {
      if (count === 0) return;
      const cur = index ?? -1;
      let next: number | null = cur;
      if (e.key === "ArrowRight" || e.key === "ArrowDown") next = Math.min(count - 1, cur + 1);
      else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = Math.max(0, cur < 0 ? count - 1 : cur - 1);
      else if (e.key === "Home") next = 0;
      else if (e.key === "End") next = count - 1;
      else if (e.key === "Escape") next = null;
      else return;
      e.preventDefault();
      setIndex(next);
    },
    [count, index],
  );
  const svgProps = {
    tabIndex: 0,
    onKeyDown,
    onBlur: () => setIndex(null),
    onPointerLeave: () => setIndex(null),
    style: { display: "block", outline: "none", overflow: "visible" } as React.CSSProperties,
    className: "tc-plot",
  };
  return { index, setIndex, svgProps };
}
