/**
 * EPIC-P95 T95.5 (AC-P95-5, AC-P95-11): Strom statt Kontingent für lokale Engines. Die einzige Quelle ist der
 * P81-Verlauf des Rechners, auf dem die Engine läuft; Lücken bleiben Lücken (die gemessene Zeit steht daneben),
 * und wer keinem Rechner zuzuordnen ist, bekommt keinen geborgten Wert vom Hub.
 */

export interface PowerHost { id: string; label: string; kind: string }

const LOOPBACK = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

/**
 * Rechner einer Engine aus ihrer Adresse: Loopback ist der Hub selbst, sonst muss der erste Namensteil der Adresse
 * die Kennung oder den Namen eines gemessenen Rechners enthalten („evox2-securesight.netbird…“ → „evox2“).
 * Eine nackte IP-Adresse ordnet nichts zu — lieber „nicht zugeordnet“ als der falsche Rechner.
 */
export function engineHost(url: string | null, hosts: readonly PowerHost[]): PowerHost | null {
  if (!url) return null;
  let name: string;
  try {
    name = new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
  if (LOOPBACK.has(name)) return hosts.find((h) => h.kind === "hub") ?? null;
  if (/^[\d.]+$/.test(name) || name.includes(":")) return null;
  const first = name.split(".")[0] ?? "";
  const matches = (key: string) => key.length >= 3 && first.includes(key.toLowerCase());
  return hosts.find((h) => matches(h.id)) ?? hosts.find((h) => matches(h.label)) ?? null;
}

export interface PowerWindow {
  /** Mittel der gemessenen Schritte, nicht über die ganze Fensterlänge verteilt. */
  watts: number;
  kwh: number;
  /** Gemessene Zeit im Fenster; kürzer als das Fenster heißt: Lücken. */
  coveredSec: number;
  windowSec: number;
}

/** Ø-Watt und Energie eines Fensters aus Verlaufspunkten [ms, Mittel, Min, Max] mit fester Schrittweite. */
export function powerWindow(
  history: { stepSec: number; points: readonly (readonly [number, number, number, number])[] },
  windowSec: number,
  now: number,
): PowerWindow | null {
  const from = now - windowSec * 1000;
  const inside = history.points.filter(([ms]) => ms >= from && ms <= now);
  if (inside.length === 0 || history.stepSec <= 0) return null;
  const coveredSec = Math.min(windowSec, inside.length * history.stepSec);
  const wattSeconds = inside.reduce((sum, [, mean]) => sum + mean * history.stepSec, 0);
  return { watts: wattSeconds / (inside.length * history.stepSec), kwh: wattSeconds / 3_600_000, coveredSec, windowSec };
}
