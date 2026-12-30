import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SharedPosition } from "@ancientvoid/contracts";
import { Nearby } from "../../../src/features/nearby/application/nearby.ts";
import type { FoundPlace, NearbyDeps, PlaceSource, ReverseSource, WalkSource } from "../../../src/features/nearby/application/ports.ts";

const JETZT = new Date("2026-12-30T12:30:00Z");
const HIER: SharedPosition = { lat: 51.963417, lon: 7.625698, accuracyM: 12, at: "2026-12-30T13:29:30+01:00" };
const ort = (name: string, nord: number, more: Partial<FoundPlace> = {}): FoundPlace => ({ name, lat: 51.9634 + nord / 111_320, lon: 7.6257, address: null, openingHours: null, website: null, ...more });
const viele = (n: number): FoundPlace[] => Array.from({ length: n }, (_, i) => ort(`Laden ${i + 1}`, 100 * (i + 1)));
const quelle = (id: string, find: PlaceSource["find"], byTags = false): PlaceSource => ({ id, find: vi.fn(find), ...(byTags ? { byTags: true } : {}) });
const rueckwaerts = (id: string, addressAt: ReverseSource["addressAt"]): ReverseSource => ({ id, addressAt: vi.fn(addressAt) });
const wege = (id: string, walks: WalkSource["walks"]): WalkSource => ({ id, walks: vi.fn(walks) });
const doppelt: WalkSource["walks"] = async (_from, to) => to.map((one) => ({ meters: Math.round((one.lat - 51.9634) * 111_320 * 2), seconds: 600 }));
const kaputt = async (): Promise<never> => { throw new Error("HTTP 504"); };

function nearby(more: Partial<NearbyDeps> = {}) {
  const warn = vi.fn();
  const deps: NearbyDeps = { places: [quelle("karte", async () => viele(9))], addresses: [], walks: [wege("weg", doppelt)], areas: [{ id: "gegend", area: async () => "Altstadt, Münster" }], reverses: [], now: () => JETZT, warn, ...more };
  const one = new Nearby(deps);
  one.share("s1", HIER);
  return { one, deps, warn };
}

describe("Orte in der Nähe (ADR-0193)", () => {
  it("liefert Orte mit echtem Fußweg, nächste zuerst, und offene Zeiten nach der Uhr am Gerät", async () => {
    const { one } = nearby({ places: [quelle("karte", async () => [ort("Weit", 900), ort("Nah", 300, { address: "Bült 2, Münster", openingHours: "Mo-Su 11:00-14:00", website: "https://nah.example/" }), ...viele(8)])] });
    const { status, places, text } = await one.search("s1", { what: ["Döner"] }, "hubctl");
    expect(status).toBe("ready");
    expect(places.find((place) => place.name === "Nah")).toEqual({
      name: "Nah", address: "Bült 2, Münster", meters: 600, minutes: 10, estimated: false, open: "open", hours: "bis 14:00", website: "https://nah.example/",
      directions: "https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=Nah%2C%20B%C3%BClt%202%2C%20M%C3%BCnster",
    });
    expect(places.map((place) => place.meters)).toEqual(places.map((place) => place.meters).toSorted((a, b) => a - b));
    expect(text).toContain("Standort: Altstadt, Münster (auf 10 m genau)");
    expect(text).toContain("Nah · 0,60 km, 10 Min. zu Fuß · geöffnet bis 14:00 · Bült 2, Münster · [Fußweg](https://");
    expect(text).toContain("hubctl umkreis s1");
  });

  it("gibt den genauen Standort dem Wegedienst und der Adresssuche, der Ortssuche und der KI nur die Gegend", async () => {
    const { one, deps } = nearby();
    const { text } = await one.search("s1", { what: ["Döner"] }, "hubctl");
    expect(vi.mocked(deps.places[0]!.find).mock.calls[0]![0].center).toEqual({ lat: 51.963, lon: 7.626 });
    expect(vi.mocked(deps.walks[0]!.walks).mock.calls[0]![0]).toMatchObject({ lat: 51.963417, lon: 7.625698 });
    expect(text + (await one.hint("s1", "hubctl"))).not.toMatch(/51\.9634|7\.6256/);
    expect(await one.hint("s1", "hubctl")).toContain("entsteht keine Notiz");
    expect(text).toContain("Schreib zu dieser Frage nichts in Stand, Notizen");
  });

  it("sucht weiter, bis genug zur Wahl steht, und hält einen vorgegebenen Umkreis ein", async () => {
    const karte = quelle("karte", async ({ radiusM }) => (radiusM < 3000 ? viele(2) : viele(12)));
    const { one } = nearby({ places: [karte] });
    expect((await one.search("s1", { what: ["Döner"] }, "hubctl")).places).toHaveLength(12);
    expect(vi.mocked(karte.find).mock.calls.map(([query]) => query.radiusM)).toEqual([1000, 3000]);
    expect((await one.search("s1", { what: ["Döner"], radiusM: 500 }, "hubctl")).places).toHaveLength(2);
  });

  it("findet genannte Läden auch weiter weg und hört auf, wenn alle da sind", async () => {
    const karte = quelle("karte", async () => [ort("Kulti Kebab", 3500)]);
    const { one } = nearby({ places: [karte] });
    expect((await one.search("s1", { what: ["Kulti Kebab"] }, "hubctl")).places).toMatchObject([{ name: "Kulti Kebab" }]);
    expect(vi.mocked(karte.find).mock.calls.map(([query]) => query.radiusM)).toEqual([4000]);
  });

  it("misst den Weg auch zu einer Adresse, wenn die Karte den Laden nicht kennt", async () => {
    const locate = vi.fn(async (text: string) => (text.startsWith("Groner") ? { ...ort("Groner-Tor-Straße 29", 500), address: "Groner-Tor-Straße 29, Göttingen" } : { ...ort("Ganz weit", 90_000) }));
    const { one } = nearby({ places: [quelle("karte", async () => [ort("Kulti Kebab", 300)])], addresses: [{ id: "adresse", locate }] });
    const { places } = await one.search("s1", { what: ["Kulti Kebab", "Groner-Tor-Straße 29, Göttingen", "Laden in Rom"] }, "hubctl");
    expect(places).toMatchObject([{ name: "Kulti Kebab" }, { name: "Groner-Tor-Straße 29", meters: 1000, estimated: false }]);
    expect(locate.mock.calls.map(([text]) => text)).toEqual(["Groner-Tor-Straße 29, Göttingen", "Laden in Rom"]);
  });

  it("nennt einen Laden, der als Punkt und als Gebäude in der Karte steht, einmal und mit seinen Zeiten", async () => {
    const { one } = nearby({ places: [quelle("karte", async () => [ort("Butts", 100), ort("BUTTS", 120, { openingHours: "24/7" }), ort("Butts", 900), ...viele(8)])] });
    const { places } = await one.search("s1", { what: ["Döner"] }, "hubctl");
    expect(places.filter((place) => /butts/i.test(place.name))).toMatchObject([{ hours: "rund um die Uhr" }, { meters: 1800 }]);
  });
});

describe("Orte in der Nähe, wenn etwas ausfällt", () => {
  beforeEach(() => vi.useFakeTimers({ now: JETZT }));
  afterEach(() => vi.useRealTimers());

  it("nimmt die nächste Quelle, wenn eine ausfällt, und schreibt es ins Protokoll", async () => {
    const { one, warn } = nearby({ places: [quelle("erste", kaputt), quelle("zweite", async () => viele(8))], walks: [wege("a", kaputt), wege("b", doppelt)] });
    const { places } = await one.search("s1", { what: ["Döner"] }, "hubctl");
    expect(places).toHaveLength(8);
    expect(places.every((place) => !place.estimated)).toBe(true);
    expect(warn.mock.calls.map(([, fields]) => (fields as { source: string }).source)).toEqual(["erste", "a"]);
  });

  it("wartet auf eine trödelnde Quelle nicht, sondern fragt daneben die nächste", async () => {
    let abgebrochen = false;
    const lahm = quelle("lahm", (_query, signal) => new Promise(() => signal.addEventListener("abort", () => (abgebrochen = true))));
    const { one } = nearby({ places: [lahm, quelle("flink", async () => viele(8))] });
    const antwort = one.search("s1", { what: ["Döner"] }, "hubctl");
    await vi.advanceTimersByTimeAsync(3100);
    expect((await antwort).places).toHaveLength(8);
    expect(abgebrochen).toBe(true);
  });

  it("kommt auch an drei stummen Quellen vorbei", async () => {
    const stumm: PlaceSource["find"] = () => new Promise(() => undefined);
    const { one, warn } = nearby({ places: [quelle("a", stumm), quelle("b", stumm), quelle("c", stumm)] });
    const antwort = one.search("s1", { what: ["Döner"] }, "hubctl");
    await vi.advanceTimersByTimeAsync(3000 + 3000 + 9000);
    expect((await antwort).status).toBe("unavailable");
    expect(warn).toHaveBeenCalledTimes(3);
  });

  it("schätzt den Weg ohne Wegedienst und sagt es", async () => {
    const { one } = nearby({ walks: [wege("a", kaputt), wege("b", kaputt)] });
    const { places, text } = await one.search("s1", { what: ["Döner"] }, "hubctl");
    expect(places[0]).toMatchObject({ meters: 127, minutes: 2, estimated: true });
    expect(text).toContain("geschätzt 0,13 km, 2 Min. zu Fuß");
    expect(text).toContain("Sag das dazu.");
  });

  it("sagt ohne Kartendienst, dass Entfernungen fehlen, statt welche zu erfinden", async () => {
    const { one } = nearby({ places: [quelle("erste", kaputt), quelle("zweite", kaputt)] });
    expect(await one.search("s1", { what: ["Döner"] }, "hubctl")).toMatchObject({ status: "unavailable", places: [], text: expect.stringContaining("Erfinde keine") });
  });

  it("hält die Frage nicht auf, wenn die Gegend nicht zu erfahren ist", async () => {
    const { one } = nearby({ areas: [{ id: "stumm", area: () => new Promise(() => undefined) }] });
    const zeile = one.hint("s1", "hubctl");
    await vi.advanceTimersByTimeAsync(1600);
    expect(await zeile).toContain("Gegend unbekannt");
  });
});

describe("Was die erste Antwort über den Ort weiß", () => {
  it("nennt Adresse und nächste genannte Orte, damit niemand nachfragen muss", async () => {
    const karte = quelle("karte", async () => [ort("Kiosk", 30), ort("Apotheke", 120), ort("Café Knut", 200), ort("Friseur", 250), ort("Bank", 260)], true);
    const adresse = rueckwaerts("adr", async () => "Rathausstraße 7, 59555 Lippstadt");
    const { one } = nearby({ places: [karte], reverses: [adresse] });
    const text = await one.hint("s1", "hubctl");
    expect(text).toContain("In der Karte ist das: Rathausstraße 7, 59555 Lippstadt");
    const nachbarschaft = /Direkte Nachbarschaft, Luftlinie: [^.]*\./.exec(text)![0];
    expect(nachbarschaft).toContain("Kiosk");
    expect(nachbarschaft.indexOf("Kiosk")).toBeLessThan(nachbarschaft.indexOf("Café Knut"));
    expect(nachbarschaft).not.toContain("Bank");
    expect(text).toContain("Auf „Wo bin ich?“");
    // Enger Kreis um den gerundeten Punkt, Adresse am genauen Punkt — und beides nur einmal je Ort.
    expect(vi.mocked(karte.find).mock.calls[0]![0]).toMatchObject({ radiusM: 300, center: { lat: 51.963, lon: 7.626 } });
    expect(vi.mocked(adresse.addressAt).mock.calls[0]![0]).toEqual({ lat: 51.9634, lon: 7.6257 });
    await one.hint("s1", "hubctl");
    expect(vi.mocked(karte.find).mock.calls).toHaveLength(1);
    expect(vi.mocked(adresse.addressAt).mock.calls).toHaveLength(1);
  });

  it("bleibt bei der Gegend, wenn Adressdienst und Kartendienst nicht antworten", async () => {
    const { one } = nearby({ places: [quelle("karte", kaputt, true)], reverses: [rueckwaerts("adr", kaputt)] });
    const text = await one.hint("s1", "hubctl");
    expect(text).toContain("Der Mensch teilt seinen Standort: Altstadt, Münster");
    expect(text).not.toContain("In der Karte ist das");
    expect(text).not.toContain("Direkte Nachbarschaft");
  });

  it("lässt eine Frage nicht warten, wenn der Kartendienst trödelt", async () => {
    vi.useFakeTimers();
    const karte = quelle("karte", () => new Promise<FoundPlace[]>(() => undefined), true);
    const { one } = nearby({ places: [karte] });
    const zeile = one.hint("s1", "hubctl");
    await vi.advanceTimersByTimeAsync(2300);
    expect(await zeile).not.toContain("Direkte Nachbarschaft");
    expect(await zeile).toContain("Altstadt, Münster");
    vi.useRealTimers();
  });
});

describe("Freigegebener Standort", () => {
  it("gilt nur im eigenen Gespräch, nach dem Ausschalten und nach zwei Stunden nicht mehr", async () => {
    let jetzt = JETZT;
    const { one } = nearby({ now: () => jetzt });
    expect((await one.search("s2", { what: ["Döner"] }, "hubctl")).status).toBe("no_position");
    expect(await one.hint("s2", "hubctl")).toContain("Nimm keinen Ort aus Notizen");
    jetzt = new Date("2026-12-30T14:00:00Z");
    expect((await one.search("s1", { what: ["Döner"] }, "hubctl")).text).toContain("90 Minuten alt");
    jetzt = new Date("2026-12-30T14:31:00Z");
    expect((await one.search("s1", { what: ["Döner"] }, "hubctl")).status).toBe("no_position");
    jetzt = JETZT;
    one.share("s1", { ...HIER, at: "2026-12-29T01:00:00+01:00" });
    // Eine falsch gehende Uhr am Handy macht den Standort nicht alt.
    expect((await one.search("s1", { what: ["Döner"] }, "hubctl")).status).toBe("ready");
    one.share("s1", null);
    expect((await one.search("s1", { what: ["Döner"] }, "hubctl")).status).toBe("no_position");
  });

  it("nennt einen ungenauen Standort ungenau", async () => {
    const { one } = nearby();
    one.share("s1", { ...HIER, accuracyM: 1800 });
    expect(await one.hint("s1", "hubctl")).toContain("nur auf 1,80 km genau");
    expect((await one.search("s1", { what: ["Döner"] }, "hubctl")).text).toContain("Nenne die Wege als ungefähr");
  });
});
