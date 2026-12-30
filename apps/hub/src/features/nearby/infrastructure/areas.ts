import type { AddressSource, AreaSource, ReverseSource } from "../application/ports.ts";
import { getJson, plainText, type Fetch } from "./get-json.ts";

const label = (part: string | undefined, city: string | undefined): string | null => {
  const names = [plainText(part), plainText(city)].filter((name): name is string => name !== null);
  return names.length === 0 ? null : [...new Set(names)].join(", ");
};

export function photonArea(doFetch: Fetch): AreaSource {
  return {
    id: "photon.komoot.io",
    async area({ lat, lon }, signal) {
      const answer = await getJson<{ features?: { properties?: { district?: string; locality?: string; city?: string; county?: string; name?: string } }[] }>(doFetch, `https://photon.komoot.io/reverse?lat=${lat}&lon=${lon}&lang=de`, signal);
      const found = answer.features?.[0]?.properties;
      const area = found && label(found.district ?? found.locality, found.city ?? found.county);
      if (!area) throw new Error("keine Gegend zu diesem Punkt");
      return area;
    },
  };
}

export function nominatimArea(doFetch: Fetch): AreaSource {
  return {
    id: "nominatim.openstreetmap.org",
    async area({ lat, lon }, signal) {
      const { address } = await getJson<{ address?: { suburb?: string; city_district?: string; city?: string; town?: string; village?: string; county?: string } }>(doFetch, `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=jsonv2&zoom=14`, signal);
      const area = address && label(address.suburb ?? address.city_district, address.city ?? address.town ?? address.village ?? address.county);
      if (!area) throw new Error("keine Gegend zu diesem Punkt");
      return area;
    },
  };
}

interface PhotonAddress {
  geometry?: { coordinates?: [number, number] };
  properties?: { name?: string; street?: string; housenumber?: string; city?: string };
}

/** Adressen und Namen über Photon, mit Vorrang für die Umgebung. */
export function photonAddress(doFetch: Fetch): AddressSource {
  return {
    id: "photon.komoot.io",
    async locate(text, { lat, lon }, signal) {
      const query = new URLSearchParams({ q: text, lat: String(lat), lon: String(lon), limit: "1", lang: "de" });
      const { features } = await getJson<{ features?: PhotonAddress[] }>(doFetch, `https://photon.komoot.io/api/?${query}`, signal);
      const [far, high] = features?.[0]?.geometry?.coordinates ?? [];
      if (typeof far !== "number" || typeof high !== "number") return null;
      const { name, street, housenumber, city } = features![0]!.properties ?? {};
      const line = plainText([street ?? name, housenumber].filter(Boolean).join(" "));
      // Gezeigt wird, was gefunden wurde: Findet der Dienst nur die Straße, steht auch nur sie da.
      return line === null ? null : { name: plainText(street ? name : null) ?? line, lat: high, lon: far, address: [line, plainText(city)].filter(Boolean).join(", "), openingHours: null, website: null };
    },
  };
}

interface NominatimAddress {
  address?: { road?: string; house_number?: string; postcode?: string; city?: string; town?: string; village?: string; municipality?: string };
}

/** Die Adresse des Punkts: Straße, Hausnummer wo die Karte eine kennt, Postleitzahl und Ort. */
export function nominatimReverse(doFetch: Fetch): ReverseSource {
  return {
    id: "nominatim.openstreetmap.org/rueckwaerts",
    async addressAt({ lat, lon }, signal) {
      const answer = await getJson<NominatimAddress>(doFetch, `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=jsonv2&zoom=18&addressdetails=1`, signal);
      const { road, house_number: number, postcode, city, town, village, municipality } = answer.address ?? {};
      const street = plainText([plainText(road), plainText(number, 12)].filter(Boolean).join(" "));
      // Ohne Straße ist es keine Adresse, sondern höchstens der Ort — den nennt schon die Gegend.
      if (street === null) throw new Error("keine Adresse zu diesem Punkt");
      const place = plainText([postcode, plainText(city ?? town ?? village ?? municipality)].filter(Boolean).join(" "));
      return plainText([street, place].filter(Boolean).join(", "))!;
    },
  };
}

/** Ersatz bei einem anderen Betreiber: nennt mindestens die Straße, ohne Hausnummer. */
export function photonStreet(doFetch: Fetch): ReverseSource {
  return {
    id: "photon.komoot.io/rueckwaerts",
    async addressAt({ lat, lon }, signal) {
      const answer = await getJson<{ features?: { properties?: { street?: string; postcode?: string; city?: string; district?: string } }[] }>(doFetch, `https://photon.komoot.io/reverse?lat=${lat}&lon=${lon}&lang=de`, signal);
      const found = answer.features?.[0]?.properties;
      const line = plainText([plainText(found?.street), plainText([plainText(found?.postcode), plainText(found?.city ?? found?.district)].filter(Boolean).join(" "))].filter(Boolean).join(", "));
      if (line === null) throw new Error("keine Straße zu diesem Punkt");
      return line;
    },
  };
}
