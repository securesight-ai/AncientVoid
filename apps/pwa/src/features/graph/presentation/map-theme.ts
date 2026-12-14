import type { GraphGroup } from "@ancientvoid/contracts";

function cssVar(name: string, fallback: string): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

/** BUG-0231: aktueller UI-Zoom (root.style.zoom, gespiegelt in --ui-zoom). */
export function uiZoom(): number {
  const v = parseFloat(cssVar("--ui-zoom", "1"));
  return Number.isFinite(v) && v > 0 ? v : 1;
}

/** Farben und Schrift zur Laufzeit aus CSS. */
export function mapTheme() {
    const colors: Record<GraphGroup, string> = {
      doc: cssVar("--accent", "#7aa2f7"),
      code: cssVar("--graph-code", "#9ece6a"),
      config: cssVar("--graph-config", "#e0af68"),
      other: cssVar("--graph-other", "#a9b1d6"),
    };
    const errColor = cssVar("--err", "#f7768e");
    const fg = cssVar("--fg", "#c0caf5");
    const font = cssVar("--font-ui", "system-ui, sans-serif");

  return { colors, errColor, fg, font };
}
