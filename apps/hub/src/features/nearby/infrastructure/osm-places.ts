import type { FoundPlace, PlaceQuery, PlaceSource } from "../application/ports.ts";
import { getJson, plainText, webAddress, type Fetch } from "./get-json.ts";

type Tags = Record<string, string | undefined>;

const addressOf = (street: string | null, number: string | null, city: string | null): string | null => (street ? [[street, number].filter(Boolean).join(" "), city].filter(Boolean).join(", ") : null);

function placeOf(name: string | undefined, lat: number | undefined, lon: number | undefined, tags: Tags, address: string | null): FoundPlace[] {
  const shown = plainText(name);
  if (shown === null || typeof lat !== "number" || typeof lon !== "number") return [];
  // Dauerhaft geschlossene Läden bleiben oft in der Karte stehen.
  if (tags.opening_hours === "off" || tags.opening_hours === "closed" || tags["disused:amenity"]) return [];
  return [{ name: shown, lat, lon, address, openingHours: plainText(tags.opening_hours, 240), website: webAddress(tags.website ?? tags["contact:website"]) }];
}

interface OverpassAnswer {
  remark?: string;
  elements: { lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Tags }[];
}

/** Kartendaten mit Merkmalen: findet Sorten („cuisine“) und kennt Öffnungszeiten. */
export function overpassSource(doFetch: Fetch, host: string): PlaceSource {
  return {
    id: host,
    byTags: true,
    async find({ center, radiusM, filters }, signal) {
      const around = `(around:${radiusM},${center.lat},${center.lon})`;
      const query = `[out:json][timeout:8];(${filters.map((filter) => `nwr${around}${filter}[name];`).join("")});out center tags 600;`;
      const answer = await getJson<OverpassAnswer>(doFetch, `https://${host}/api/interpreter`, signal, { method: "POST", body: new URLSearchParams({ data: query }) });
      // Überlastet antwortet der Dienst mit 200, halber Liste und dieser Bemerkung.
      if (answer.remark?.includes("error")) throw new Error(answer.remark.slice(0, 120));
      return answer.elements.flatMap(({ lat, lon, center: middle, tags = {} }) =>
        placeOf(tags.name, lat ?? middle?.lat, lon ?? middle?.lon, tags, addressOf(plainText(tags["addr:street"]), plainText(tags["addr:housenumber"], 12), plainText(tags["addr:city"]))));
    },
  };
}

interface NominatimPlace {
  name?: string;
  lat: string;
  lon: string;
  extratags?: Tags | null;
  address?: { road?: string; house_number?: string; city?: string; town?: string; village?: string };
}

/** Ersatz mit anderem Betreiber: sucht mit den Wörtern selbst und findet weniger Sorten. */
export function nominatimSource(doFetch: Fetch): PlaceSource {
  return {
    id: "nominatim.openstreetmap.org",
    async find({ center, radiusM, what }: PlaceQuery, signal) {
      const high = radiusM / 111_320;
      const wide = high / Math.max(0.05, Math.cos((center.lat * Math.PI) / 180));
      const box = [center.lon - wide, center.lat + high, center.lon + wide, center.lat - high].map((one) => one.toFixed(4)).join(",");
      const found: FoundPlace[] = [];
      // Nacheinander: Der Dienst erlaubt eine Anfrage je Sekunde.
      for (const word of what.slice(0, 3)) {
        const query = new URLSearchParams({ q: word, format: "jsonv2", limit: "40", bounded: "1", viewbox: box, extratags: "1", addressdetails: "1" });
        for (const one of await getJson<NominatimPlace[]>(doFetch, `https://nominatim.openstreetmap.org/search?${query}`, signal)) {
          const { road, house_number: number, city, town, village } = one.address ?? {};
          found.push(...placeOf(one.name, Number(one.lat), Number(one.lon), one.extratags ?? {}, addressOf(plainText(road), plainText(number, 12), plainText(city ?? town ?? village))));
        }
      }
      return found;
    },
  };
}
