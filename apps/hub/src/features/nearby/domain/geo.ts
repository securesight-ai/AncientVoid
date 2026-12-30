export interface Point {
  lat: number;
  lon: number;
}

const EARTH_M = 6_371_000;
const rad = (degrees: number): number => (degrees * Math.PI) / 180;

/** Luftlinie in Metern. */
export function straightMeters(a: Point, b: Point): number {
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * EARTH_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export interface Walk {
  meters: number;
  minutes: number;
  estimated: boolean;
}

/** Fußwege in Städten sind im Mittel gut ein Viertel länger als die Luftlinie. */
const DETOUR = 1.3;
/** 4,6 km/h, das Tempo, mit dem auch die Wegedienste rechnen. */
const METERS_PER_MINUTE = 4600 / 60;

export function estimatedWalk(a: Point, b: Point): Walk {
  const meters = straightMeters(a, b) * DETOUR;
  return { meters: Math.round(meters), minutes: Math.max(1, Math.round(meters / METERS_PER_MINUTE)), estimated: true };
}

/**
 * Ein gemessener Weg, falls er stimmen kann. Kennt der Wegedienst die Umgebung nicht, rechnet er ab der nächsten Straße, die
 * er kennt; dann ist der „Weg“ kürzer als die Luftlinie.
 */
export function measuredWalk(a: Point, b: Point, meters: number | null | undefined, seconds: number | null | undefined): Walk {
  const straight = straightMeters(a, b);
  if (typeof meters !== "number" || typeof seconds !== "number" || meters < straight * 0.9 - 40) return estimatedWalk(a, b);
  return { meters: Math.round(meters), minutes: Math.max(1, Math.round(seconds / 60)), estimated: false };
}

/** Auf rund 100 m gerundet: genug, um Orte und die Gegend zu finden, ohne den genauen Standort herzugeben. */
export const coarse = (point: Point): Point => ({ lat: Number(point.lat.toFixed(3)), lon: Number(point.lon.toFixed(3)) });
