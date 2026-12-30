import { describe, expect, it } from "vitest";
import { wantedOf } from "../../../src/features/nearby/domain/categories.ts";
import { coarse, estimatedWalk, measuredWalk, straightMeters } from "../../../src/features/nearby/domain/geo.ts";
import { localTime, openState } from "../../../src/features/nearby/domain/opening-hours.ts";

const DOM = { lat: 51.963, lon: 7.6256 };
const BAHNHOF = { lat: 51.9566, lon: 7.6349 };

describe("Fußweg", () => {
  it("nimmt den gemessenen Weg und schätzt nur ohne ihn", () => {
    expect(Math.round(straightMeters(DOM, BAHNHOF))).toBe(955);
    expect(measuredWalk(DOM, BAHNHOF, 1180, 930)).toEqual({ meters: 1180, minutes: 16, estimated: false });
    expect(measuredWalk(DOM, BAHNHOF, null, null)).toEqual({ meters: 1242, minutes: 16, estimated: true });
    expect(estimatedWalk(DOM, DOM)).toMatchObject({ meters: 0, minutes: 1 });
  });

  it("glaubt keinem Weg, der kürzer ist als die Luftlinie", () => {
    expect(measuredWalk(DOM, BAHNHOF, 120, 90)).toMatchObject({ meters: 1242, estimated: true });
    // Ein paar Meter Unterschied entstehen, weil der Weg an der Straße beginnt.
    expect(measuredWalk(DOM, { lat: 51.9632, lon: 7.626 }, 20, 15)).toMatchObject({ meters: 20, estimated: false });
  });

  it("gibt für die Ortssuche nur die Gegend her", () => {
    expect(coarse({ lat: 51.963417, lon: 7.625698 })).toEqual({ lat: 51.963, lon: 7.626 });
  });
});

describe("Suchwort", () => {
  it.each([
    ["Döner", "kebab|doner|döner"],
    ["bester Döner in der Nähe", "kebab|doner|döner"],
    ["Apotheke", "pharmacy"],
    ["CAFÉ", "cafe"],
    ["geoeffnete Geldautomat", "atm|bank"],
  ])("übersetzt „%s“", (what, values) => {
    const wanted = wantedOf(what.replace("geoeffnete", "offener"))!;
    expect(wanted.known).toBe(true);
    expect(wanted.filters[0]).toContain(values);
  });

  it("sucht unbekannte Wörter und Eigennamen im Namen", () => {
    expect(wantedOf("Kulti Kebab")).toMatchObject({ filters: ['["name"~"Kulti.*Kebab",i]'], known: false });
    expect(wantedOf("Kulti Kebab")!.named("KULTI-KEBAB Münster")).toBe(true);
    expect(wantedOf("König´s Grill")!.filters).toEqual(['["name"~"König.*s.*Grill",i]']);
  });

  it("lässt nichts in die Abfrage, was kein Buchstabe ist", () => {
    expect(wantedOf('x"];out;>;[".*')!.filters).toEqual(['["name"~"x.*out",i]']);
    expect(wantedOf("in der Nähe")).toBeNull();
    expect(wantedOf('"];')).toBeNull();
  });
});

describe("Öffnungszeiten", () => {
  // Mittwoch, 13:30
  const mi = { day: 2, minute: 13 * 60 + 30 };
  it.each([
    ["Mo-Sa 11:30-21:00", mi, "open", "bis 21:00"],
    ["Tu-Fr 18:30-24:00; Sa 12:00-15:00,18:30-24:00; PH off", mi, "closed", "öffnet 18:30"],
    ["Mo-Su 12:00-15:00,17:30-23:00", { day: 2, minute: 16 * 60 }, "closed", "öffnet 17:30"],
    ["Mo-Su 11:00-22:00; We off", mi, "closed", "heute nicht mehr"],
    ["24/7", mi, "open", "rund um die Uhr"],
    ["10:00-20:00", mi, "open", "bis 20:00"],
    ["Mo,We,Th 11:00-24:00, Tu 11:00-02:00, Fr,Sa 11:00-05:00, Su 12:30-24:00", mi, "open", "bis 00:00"],
    // Nachts um eins zählt noch der Dienstag.
    ["Mo,We,Th 11:00-24:00, Tu 11:00-02:00", { day: 2, minute: 60 }, "open", "bis 02:00"],
    ["Fr-Mo 09:00-12:00", { day: 6, minute: 600 }, "open", "bis 12:00"],
  ] as const)("„%s“", (raw, now, open, hours) => {
    expect(openState(raw, now)).toEqual({ open, hours });
  });

  it.each(["Mo-Fr nach Vereinbarung", "sunrise-sunset", "Apr-Oct: Mo-Su 10:00-18:00"])("rät nicht bei „%s“", (raw) => {
    expect(openState(raw, mi)).toEqual({ open: "unknown", hours: raw });
  });

  it("rechnet in der Zeit am Gerät", () => {
    expect(localTime(new Date("2026-12-30T23:30:00Z"), "2026-12-31T00:29:00+01:00")).toEqual({ day: 3, minute: 30 });
    expect(localTime(new Date("2026-12-30T02:00:00Z"), "2026-12-29T21:00:00-05:00")).toEqual({ day: 1, minute: 21 * 60 });
    expect(openState(null, mi)).toEqual({ open: "unknown", hours: null });
  });
});
