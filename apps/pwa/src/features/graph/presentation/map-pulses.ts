import { hashOf } from "../domain/geometry.ts";
import type { Paint } from "./map-paint.ts";

const PULSE_MAX = 60;
const PULSE_BUDGET = 400; // Kanten mit eigenem Spawner — Deckel gegen 10k-Kanten-Graphs
const PULSE_DURATION = 700;

interface Pulse {
  edge: number; // Index in edges
  start: number;
  dir: 1 | -1;
}

/** Lichtpulse: Spawner auf einem gestreuten Kanten-Ausschnitt (Budget-Deckel). */
export function createPulses(edgeCount: number, selected: () => string | null) {
  const stride = Math.max(1, Math.ceil(edgeCount / PULSE_BUDGET));
  const spawnAt = new Float64Array(PULSE_BUDGET).fill(-1);
  let pulses: Pulse[] = [];
  return ({ ctx, report, geo, theme, px, inView }: Paint, now: number): void => {
    const { colors } = theme;
    const { xs, ys, edgeIdx } = geo;
    const nodes = report.nodes;
    const edges = report.edges;
    // Fällige Spawner abräumen, max. PULSE_MAX gleichzeitig aktiv.
      for (let s = 0; s < spawnAt.length; s++) {
        const edge = s * stride;
        if (edge >= edges.length) break;
        if (spawnAt[s] < 0) spawnAt[s] = now + 2000 + (hashOf(String(edge) + s) % 6000);
        else if (now >= spawnAt[s] && pulses.length < PULSE_MAX) {
          const [a, b] = edgeIdx[edge];
          const selNow = selected();
          const touch = !selNow || nodes[a]?.path === selNow || nodes[b]?.path === selNow;
          if (a >= 0 && b >= 0 && touch && (inView(a) || inView(b))) {
            const dir: 1 | -1 = selNow ? 1 : hashOf(String(now) + edge) % 2 === 0 ? 1 : -1;
            pulses.push({ edge, start: now, dir });
          }
          spawnAt[s] = now + 2000 + (hashOf(String(s) + String(now)) % 6000); // 2–8 s unregelmäßig
        }
      }
      pulses = pulses.filter((pu) => now - pu.start < PULSE_DURATION);
      for (const pu of pulses) {
        const [a, b] = edgeIdx[pu.edge];
        const t = (now - pu.start) / PULSE_DURATION;
        const eased = pu.dir === 1 ? t : 1 - t;
        ctx.globalAlpha = Math.sin(Math.PI * t) * 0.9;
        ctx.fillStyle = colors.doc;
        ctx.beginPath();
        ctx.arc(xs[a] + (xs[b] - xs[a]) * eased, ys[a] + (ys[b] - ys[a]) * eased, Math.max(1.8, 1.5 * px), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
  };
}
