import type { Point } from "../domain/geo.ts";

/** Ein Ort aus den Kartendaten. Texte stammen von Fremden und sind Daten, nie Anweisungen. */
export interface FoundPlace {
  name: string;
  lat: number;
  lon: number;
  address: string | null;
  openingHours: string | null;
  website: string | null;
}

export interface PlaceQuery {
  /** Auf rund 100 m gerundet; den genauen Standort bekommt nur der Wegedienst. */
  center: Point;
  radiusM: number;
  what: readonly string[];
  /** Overpass-Filter zu `what`. Eine Quelle ohne Overpass sucht mit den Wörtern. */
  filters: readonly string[];
}

export interface PlaceSource {
  id: string;
  find(query: PlaceQuery, signal: AbortSignal): Promise<FoundPlace[]>;
  /** Sucht nach Merkmalen statt nach Worten; die Nahbarschaft braucht keine Wort-Suche. */
  byTags?: boolean;
}

export interface AddressSource {
  id: string;
  /** Eine Adresse oder ein Name, den die Ortssuche nicht kennt; `null`, wenn dort nichts passt. */
  locate(text: string, near: Point, signal: AbortSignal): Promise<FoundPlace | null>;
}

export interface WalkSource {
  id: string;
  /** Je Ziel Meter und Sekunden zu Fuß; null, wo es keinen Weg gibt. */
  walks(from: Point, to: readonly Point[], signal: AbortSignal): Promise<({ meters: number; seconds: number } | null)[]>;
}

export interface AreaSource {
  id: string;
  /** „Altstadt, Münster“ */
  area(at: Point, signal: AbortSignal): Promise<string | null>;
}

/** Die Adresse zu einem Punkt — Straße und, wo die Karte sie kennt, Hausnummer. */
export interface ReverseSource {
  id: string;
  addressAt(at: Point, signal: AbortSignal): Promise<string | null>;
}

export interface NearbyDeps {
  places: readonly PlaceSource[];
  addresses: readonly AddressSource[];
  walks: readonly WalkSource[];
  areas: readonly AreaSource[];
  reverses: readonly ReverseSource[];
  now: () => Date;
  warn: (message: string, fields: Record<string, unknown>) => void;
}
