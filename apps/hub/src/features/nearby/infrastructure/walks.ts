import type { WalkSource } from "../application/ports.ts";
import { getJson, type Fetch } from "./get-json.ts";

const at = (one: { lat: number; lon: number }): string => `${one.lon.toFixed(6)},${one.lat.toFixed(6)}`;

/** Fußwege vom Routendienst des FOSSGIS e. V., alle Ziele in einer Anfrage. */
export function osrmWalks(doFetch: Fetch): WalkSource {
  return {
    id: "routing.openstreetmap.de",
    async walks(from, to, signal) {
      const table = await getJson<{ code: string; distances?: (number | null)[][]; durations?: (number | null)[][] }>(doFetch, `https://routing.openstreetmap.de/routed-foot/table/v1/foot/${[from, ...to].map(at).join(";")}?sources=0&annotations=distance,duration`, signal);
      const [meters, seconds] = [table.distances?.[0], table.durations?.[0]];
      if (table.code !== "Ok" || !meters || !seconds) throw new Error(`Routendienst: ${table.code}`);
      return to.map((_, i) => {
        const [m, s] = [meters[i + 1], seconds[i + 1]];
        return typeof m === "number" && typeof s === "number" ? { meters: m, seconds: s } : null;
      });
    },
  };
}

/** Dieselbe Auskunft von einem zweiten Rechenweg (Valhalla). */
export function valhallaWalks(doFetch: Fetch): WalkSource {
  return {
    id: "valhalla1.openstreetmap.de",
    async walks(from, to, signal) {
      const point = ({ lat, lon }: { lat: number; lon: number }) => ({ lat, lon });
      const answer = await getJson<{ sources_to_targets?: { distance: number | null; time: number | null }[][] }>(doFetch, "https://valhalla1.openstreetmap.de/sources_to_targets", signal, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sources: [point(from)], targets: to.map(point), costing: "pedestrian", units: "kilometers" }),
      });
      const row = answer.sources_to_targets?.[0];
      if (!row) throw new Error("Routendienst: keine Tabelle");
      return row.map(({ distance, time }) => (distance === null || time === null ? null : { meters: distance * 1000, seconds: time }));
    },
  };
}
