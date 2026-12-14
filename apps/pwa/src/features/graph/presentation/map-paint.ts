import type { GraphGroup, GraphReport } from "@ancientvoid/contracts";
import type { GalaxyLayout } from "../domain/galaxy-layout.ts";
import type { detailLevel, PlacedLabel } from "../domain/galaxy-view.ts";
import type { MapGeometry } from "../domain/geometry.ts";
import type { mapTheme } from "./map-theme.ts";

const LABEL_FONT_PX = 11;
const SYSTEM_FONT_PX = 13;

/** Alles, was ein Bild braucht. */
export interface Paint {
  ctx: CanvasRenderingContext2D;
  report: GraphReport;
  layout: GalaxyLayout;
  geo: MapGeometry;
  theme: ReturnType<typeof mapTheme>;
  detail: ReturnType<typeof detailLevel>;
  scale: number;
  px: number;
  /** Ausschnitt in Weltkoordinaten. */
  box: { x0: number; y0: number; x1: number; y1: number };
  inView: (i: number) => boolean;
}

export function paintNebulae({ ctx, layout, geo, theme, box }: Paint): void {
  const { x0: vx0, y0: vy0, x1: vx1, y1: vy1 } = box;
  const { colors } = theme;
  const { sysGroup } = geo;
  layout.systems.forEach((s, si) => {
    if (s.x + s.radius < vx0 || s.x - s.radius > vx1 || s.y + s.radius < vy0 || s.y - s.radius > vy1) return;
    const g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, s.radius * 1.1);
    g.addColorStop(0, colors[sysGroup[si]]);
    g.addColorStop(1, "transparent");
    ctx.globalAlpha = 0.07;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.radius * 1.1, 0, Math.PI * 2);
    ctx.fill();
  });
}

export function paintLinks({ ctx, layout, geo, theme, detail, px, inView }: Paint): void {
  const { fg } = theme;
  const { xs, ys, edgeIdx } = geo;
  const sysPos = new Map(layout.systems.map((s) => [s.id, [s.x, s.y] as const]));
  ctx.strokeStyle = fg;
  if (detail === "far") {
    // Filamente: gebündelte Kanten zwischen Systemen, Stärke nach Anzahl.
    for (const l of layout.links) {
      const a = sysPos.get(l.a), b = sysPos.get(l.b);
      if (!a || !b) continue;
      ctx.globalAlpha = Math.min(0.35, 0.08 + 0.04 * Math.log2(1 + l.count));
      ctx.lineWidth = (0.8 + Math.log2(1 + l.count) * 0.6) * px;
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();
    }
  } else {
    ctx.lineWidth = px;
    ctx.globalAlpha = detail === "near" ? 0.22 : 0.12;
    ctx.beginPath();
    for (const [a, b] of edgeIdx) {
      if (a < 0 || b < 0 || (!inView(a) && !inView(b))) continue;
      ctx.moveTo(xs[a], ys[a]);
      ctx.lineTo(xs[b], ys[b]);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

export function paintSelectionEdges({ ctx, report, geo, theme, detail, px }: Paint, sel: string | null): void {
  const { colors } = theme;
  const { xs, ys, radii, edgeIdx } = geo;
  const edges = report.edges;
  // Fokus: Kanten der Auswahl mit Pfeilspitze in Kantenrichtung. Farbe ist nur ein Kanal.
  if (sel && detail !== "far") {
    for (let ei = 0; ei < edges.length; ei++) {
      const e = edges[ei];
      if (!e || (e.from !== sel && e.to !== sel)) continue;
      const pair = edgeIdx[ei];
      if (!pair) continue;
      const [a, b] = pair;
      if (a < 0 || b < 0) continue;
      const incoming = e.to === sel;
      ctx.strokeStyle = incoming ? colors.doc : colors.code;
      ctx.fillStyle = incoming ? colors.doc : colors.code;
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = 1.6 * px;
      ctx.beginPath();
      ctx.moveTo(xs[a], ys[a]);
      ctx.lineTo(xs[b], ys[b]);
      ctx.stroke();
      const len = Math.hypot(xs[b] - xs[a], ys[b] - ys[a]) || 1;
      const ux = (xs[b] - xs[a]) / len;
      const uy = (ys[b] - ys[a]) / len;
      const tipR = Math.max(radii[b], 2 * px) + 3 * px;
      const tipX = xs[b] - ux * tipR;
      const tipY = ys[b] - uy * tipR;
      const head = 7 * px;
      ctx.beginPath();
      ctx.moveTo(tipX, tipY);
      ctx.lineTo(tipX - ux * head - uy * head * 0.45, tipY - uy * head + ux * head * 0.45);
      ctx.lineTo(tipX - ux * head + uy * head * 0.45, tipY - uy * head - ux * head * 0.45);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

export function paintStars(
  { ctx, report, geo, theme, detail, scale, px, inView }: Paint,
  errIdx: ReadonlySet<number>,
  fade: (i: number, alpha: number) => number,
  pulse: { now: number; speeds: Float32Array; phases: Float32Array } | null,
): void {
  const { colors, errColor } = theme;
  const { xs, ys, radii, core, sysOf } = geo;
  const nodes = report.nodes;
  for (let i = 0; i < nodes.length; i++) {
    if (sysOf[i] < 0 || !inView(i)) continue;
    const dead = nodes[i].in === 0 && !nodes[i].entry;
    const isErr = errIdx.has(i);
    ctx.fillStyle = isErr ? errColor : colors[nodes[i].group];
    if (detail === "far" && !core[i] && !isErr) {
      // Armsterne von fern als Staub — ein Pixel, kein Pfad.
      ctx.globalAlpha = fade(i, dead ? 0.35 : 0.75);
      ctx.fillRect(xs[i] - px * 0.75, ys[i] - px * 0.75, px * 1.5, px * 1.5);
      continue;
    }
    const r = Math.max(radii[i], 1.2 * px);
    if (pulse) {
      const { now, speeds, phases } = pulse;
      const speed = isErr ? speeds[i] * 2.2 : speeds[i];
      const osc = 0.5 + 0.5 * Math.sin((now / 1000) * speed * Math.PI * 2 + phases[i]);
      ctx.globalAlpha = fade(i, dead ? 0.55 : 0.55 + 0.45 * osc);
      ctx.beginPath();
      ctx.arc(xs[i], ys[i], r + osc * 1.2 * Math.min(1, scale), 0, Math.PI * 2);
    } else {
      ctx.globalAlpha = fade(i, dead ? 0.55 : 0.85);
      ctx.beginPath();
      ctx.arc(xs[i], ys[i], r, 0, Math.PI * 2);
    }
    // Leuchten nur für Doc-Kernsterne — shadowBlur ist pro Stern teuer.
    if (nodes[i].group === "doc" && core[i] && !dead) {
      ctx.shadowBlur = 8;
      ctx.shadowColor = colors.doc;
    }
    ctx.fill();
    ctx.shadowBlur = 0;
  }
  ctx.globalAlpha = 1;
}

export function paintSelectionRing({ ctx, report, geo, theme, px }: Paint, sel: string | null): void {
  const { fg } = theme;
  const { xs, ys, radii } = geo;
  const nodes = report.nodes;
  if (sel) {
    for (let i = 0; i < nodes.length; i++) {
      if (nodes[i].path !== sel) continue;
      ctx.strokeStyle = fg;
      ctx.globalAlpha = 1;
      ctx.lineWidth = 1.5 * px;
      ctx.beginPath();
      ctx.arc(xs[i], ys[i], Math.max(radii[i], 1.2 * px) + 4 * px, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
  }
  ctx.globalAlpha = 1;
}

export function paintLabels(ctx: CanvasRenderingContext2D, labels: readonly PlacedLabel[], theme: Paint["theme"]): void {
  const { fg, font } = theme;
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  for (const l of labels) {
    const isSystem = l.priority >= 1e9;
    ctx.font = `${isSystem ? SYSTEM_FONT_PX : LABEL_FONT_PX}px ${font}`;
    ctx.globalAlpha = isSystem ? 0.85 : 0.7;
    ctx.fillStyle = fg;
    ctx.fillText(l.text, l.x, l.y);
  }
  ctx.globalAlpha = 1;
}
