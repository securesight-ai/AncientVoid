import type { GraphGroup, GraphNode, GraphReport } from "@ancientvoid/contracts";
import type { GalaxyLayout } from "./galaxy-layout.ts";
import { ROOT_CATEGORY } from "./galaxy-query.ts";
import type { Camera } from "./galaxy-view.ts";

export interface MapSize {
  w: number;
  h: number;
}

/** Was gerade hervorgehoben oder gefiltert ist. */
export interface MapFocus {
  selected: string | null;
  bright: Set<string> | null;
  system: string | null;
  groups: GraphGroup[];
  cats: string[];
  deadOnly: boolean;
  errorOnly: boolean;
}

export function hashOf(path: string): number {
  let h = 5381;
  for (let i = 0; i < path.length; i++) h = (Math.imul(h, 33) ^ path.charCodeAt(i)) >>> 0;
  return h;
}

/** Sterne als flache Felder — Draw und Hit-Test laufen pro Bild über alle Dateien. */
export function buildGeometry(report: GraphReport, layout: GalaxyLayout) {
    const nodes = report.nodes;
    const xs = new Float64Array(nodes.length);
    const ys = new Float64Array(nodes.length);
    const radii = new Float32Array(nodes.length);
    const core = new Uint8Array(nodes.length);
    const sysOf = new Int32Array(nodes.length).fill(-1);
    const sysIndex = new Map(layout.systems.map((s, i) => [s.id, i]));
    let maxDeg = 1;
    for (const n of nodes) maxDeg = Math.max(maxDeg, n.in + n.out);
    const groupCount = layout.systems.map(() => ({ doc: 0, code: 0, config: 0, other: 0 }) as Record<GraphGroup, number>);
    nodes.forEach((n, i) => {
      const star = layout.stars.get(n.path);
      if (!star) return;
      xs[i] = star.x;
      ys[i] = star.y;
      core[i] = star.core ? 1 : 0;
      radii[i] = 2.5 + 3.5 * Math.sqrt((n.in + n.out) / maxDeg);
      const s = sysIndex.get(star.system) ?? -1;
      sysOf[i] = s;
      if (s >= 0) groupCount[s][n.group]++;
    });
    const sysGroup = groupCount.map((c) => (Object.keys(c) as GraphGroup[]).reduce((a, b) => (c[b] > c[a] ? b : a)));
    const indexOf = new Map(nodes.map((n, i) => [n.path, i]));
    const edgeIdx = report.edges.map((e) => [indexOf.get(e.from) ?? -1, indexOf.get(e.to) ?? -1] as const);
    return { xs, ys, radii, core, sysOf, sysGroup, edgeIdx };
}

export type MapGeometry = ReturnType<typeof buildGeometry>;

export function isDimmed(f: MapFocus, n: GraphNode, layout: GalaxyLayout, hasError: boolean): boolean {
    if (f.bright && !f.bright.has(n.path)) return true;
    if (f.system) {
      const star = layout.stars.get(n.path);
      if (star && star.system !== f.system) return true;
    }
    if (f.groups.length > 0 && !f.groups.includes(n.group)) return true;
    if (f.cats.length > 0 && !f.cats.includes(n.category ?? ROOT_CATEGORY)) return true;
    if (f.deadOnly && !(n.in === 0 && !n.entry)) return true;
    if (f.errorOnly && !hasError) return true;
    return false;
}

/** Index der Datei unter einem Bildschirmpunkt, sonst -1. */
export function hitTest(report: GraphReport, geo: MapGeometry, camera: Camera, mx: number, my: number): number {
    const { scale, tx, ty } = camera;
    const wx = (mx - tx) / scale;
    const wy = (my - ty) / scale;
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < report.nodes.length; i++) {
      if (geo.sysOf[i] < 0) continue;
      const d = (geo.xs[i] - wx) ** 2 + (geo.ys[i] - wy) ** 2;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    if (best < 0) return -1;
    const limit = geo.radii[best] + 4 / scale;
    return bestD <= limit * limit ? best : -1;
}

export function countNodes(nodes: readonly GraphNode[]) {
    const c: Record<GraphGroup, number> = { doc: 0, code: 0, config: 0, other: 0 };
    let dead = 0;
    for (const n of nodes) {
      c[n.group]++;
      if (n.in === 0 && !n.entry) dead++;
    }
    return { c, dead };
}

/** DOM-Hit-Flächen für E2E/Tastatur: die ~400 grad-stärksten Knoten im Ausschnitt. */
export function hitBoxes(report: GraphReport, geo: MapGeometry, camera: Camera, size: MapSize, errorByPath: ReadonlyMap<string, number>) {
    const { scale, tx, ty } = camera;
    const inside = (i: number) => {
      const x = geo.xs[i] * scale + tx, y = geo.ys[i] * scale + ty;
      return geo.sysOf[i] >= 0 && x >= -10 && x <= size.w + 10 && y >= -10 && y <= size.h + 10;
    };
    return report.nodes
      .map((n, i) => ({ n, i, deg: n.in + n.out }))
      .filter(({ i }) => inside(i))
      .sort((a, b) => b.deg - a.deg)
      .slice(0, 400)
      .map(({ n, i }) => {
        // BUG-0231: Deckel — bei tiefem Zoom würden die Knöpfe sonst halbe Karte überlappen.
        const side = Math.min(120, Math.max(10, (geo.radii[i] + 4) * scale));
        return {
          path: n.path,
          dead: n.in === 0 && !n.entry,
          hasError: errorByPath.has(n.path),
          style: { left: `${geo.xs[i] * scale + tx - side / 2}px`, top: `${geo.ys[i] * scale + ty - side / 2}px`, width: `${side}px`, height: `${side}px` },
        };
      });
}
