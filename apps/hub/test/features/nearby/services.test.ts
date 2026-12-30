import { describe, expect, it, vi } from "vitest";
import { nominatimArea, nominatimReverse, photonAddress, photonStreet } from "../../../src/features/nearby/infrastructure/areas.ts";
import { plainText, webAddress } from "../../../src/features/nearby/infrastructure/get-json.ts";
import { nominatimSource, overpassSource } from "../../../src/features/nearby/infrastructure/osm-places.ts";
import { osrmWalks, valhallaWalks } from "../../../src/features/nearby/infrastructure/walks.ts";

const signal = new AbortController().signal;
const dienst = (body: unknown, status = 200) => vi.fn<typeof fetch>(async () => Response.json(body, { status }));
const frage = { center: { lat: 51.963, lon: 7.626 }, radiusM: 1000, what: ["Döner"], filters: ['["cuisine"~"kebab",i]'] };
const HIER = { lat: 51.9634, lon: 7.6257 };

describe("Kartendienste", () => {
  it("Overpass: eine halbe Liste mit Fehlerbemerkung ist ein Ausfall, kein Ergebnis", async () => {
    await expect(overpassSource(dienst({ elements: [], remark: "runtime error: Query timed out" }), "karte.example").find(frage, signal)).rejects.toThrow("timed out");
    await expect(overpassSource(dienst({}, 504), "karte.example").find(frage, signal)).rejects.toThrow("HTTP 504");
  });

  it("Nominatim springt mit den Wörtern selbst ein und bleibt im Umkreis", async () => {
    const holen = dienst([{ name: "King Döner", lat: "51.95", lon: "7.63", extratags: { opening_hours: "24/7", website: "https://king.example" }, address: { road: "Berliner Platz", house_number: "24", city: "Münster" } }, { name: "", lat: "1", lon: "1" }]);
    expect(await nominatimSource(holen).find(frage, signal)).toEqual([{ name: "King Döner", lat: 51.95, lon: 7.63, address: "Berliner Platz 24, Münster", openingHours: "24/7", website: "https://king.example/" }]);
    const url = new URL(String(holen.mock.calls[0]![0]));
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ q: "Döner", bounded: "1", viewbox: "7.6114,51.9720,7.6406,51.9540" });
  });

  it("beide Wegedienste liefern Meter und Sekunden, null ohne Weg und einen Fehler ohne Tabelle", async () => {
    const ziele = [{ lat: 51.96, lon: 7.63 }, { lat: 54, lon: 8 }];
    expect(await osrmWalks(dienst({ code: "Ok", distances: [[0, 518.4, null]], durations: [[0, 414.7, null]] })).walks(HIER, ziele, signal)).toEqual([{ meters: 518.4, seconds: 414.7 }, null]);
    expect(await valhallaWalks(dienst({ sources_to_targets: [[{ distance: 0.553, time: 416 }, { distance: null, time: null }]] })).walks(HIER, ziele, signal)).toEqual([{ meters: 553, seconds: 416 }, null]);
    await expect(osrmWalks(dienst({ code: "InvalidQuery" })).walks(HIER, ziele, signal)).rejects.toThrow("InvalidQuery");
    await expect(valhallaWalks(dienst({ error: "x" })).walks(HIER, ziele, signal)).rejects.toThrow("keine Tabelle");
  });

  it("Gegend und Adresse nennen, was gefunden wurde", async () => {
    expect(await nominatimArea(dienst({ address: { suburb: "Altstadt", city: "Münster" } })).area(HIER, signal)).toBe("Altstadt, Münster");
    await expect(nominatimArea(dienst({ error: "Unable to geocode" })).area(HIER, signal)).rejects.toThrow("keine Gegend");
    const adresse = (properties: unknown) => photonAddress(dienst({ features: [{ geometry: { coordinates: [9.93, 51.53] }, properties }] })).locate("x", HIER, signal);
    expect(await adresse({ street: "Groner-Tor-Straße", housenumber: "29a", city: "Göttingen" })).toMatchObject({ name: "Groner-Tor-Straße 29a", address: "Groner-Tor-Straße 29a, Göttingen", lat: 51.53, lon: 9.93 });
    expect(await adresse({ name: "Groner-Tor-Straße", city: "Göttingen" })).toMatchObject({ name: "Groner-Tor-Straße", address: "Groner-Tor-Straße, Göttingen" });
    expect(await photonAddress(dienst({ features: [] })).locate("x", HIER, signal)).toBeNull();
  });

  it("nennt sich gegenüber den Diensten und verrät dabei niemanden", async () => {
    const holen = dienst({ code: "Ok", distances: [[0, 1]], durations: [[0, 1]] });
    await osrmWalks(holen).walks(HIER, [HIER], signal);
    expect(holen.mock.calls[0]![1]!.headers).toMatchObject({ "user-agent": "hub-nearby/1.0" });
  });

  it("macht aus fremden Texten eine harmlose Zeile", () => {
    expect(plainText("Bar\n## Neu [klick](https://x) `rm`")).toBe("Bar Neu klick (https://x) rm");
    expect(plainText("  ")).toBeNull();
    expect(plainText("x".repeat(200))).toHaveLength(80);
    expect([webAddress("javascript:alert(1)"), webAddress("kein link"), webAddress("https://a.example/;https://b.example")]).toEqual([null, null, "https://a.example/"]);
  });
  it("fragt rückwärts nach der Adresse des Punkts: Straße, Nummer, Postleitzahl, Ort", async () => {
    const voll = dienst({ address: { road: "Rathausstraße", house_number: "7", postcode: "59555", city: "Lippstadt" } });
    expect(await nominatimReverse(voll).addressAt(HIER, signal)).toBe("Rathausstraße 7, 59555 Lippstadt");
    expect(Object.fromEntries(new URL(String(voll.mock.calls[0]![0])).searchParams)).toMatchObject({ lat: "51.9634", lon: "7.6257", zoom: "18", addressdetails: "1" });
    await expect(nominatimReverse(dienst({ address: { suburb: "Altstadt", city: "Münster" } })).addressAt(HIER, signal)).rejects.toThrow("keine Adresse");
    // Der Ersatz nennt mindestens die Straße — ohne Nummer, und das steht dann auch nur so da.
    expect(await photonStreet(dienst({ features: [{ properties: { street: "Rathausstraße", postcode: "59555", city: "Lippstadt" } }] })).addressAt(HIER, signal)).toBe("Rathausstraße, 59555 Lippstadt");
    await expect(photonStreet(dienst({ features: [] })).addressAt(HIER, signal)).rejects.toThrow("keine Straße");
  });

});

