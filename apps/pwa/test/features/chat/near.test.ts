import { describe, expect, it } from "vitest";
import { routesAsLinks } from "../../../src/features/chat/domain/map-links.ts";
import { asksNearby } from "../../../src/features/chat/domain/near.ts";

describe("Fragt jemand nach etwas in seiner Nähe?", () => {
  it.each([
    "Die besten Restaurants in der Nähe", "Wo gibt es hier den geilsten Döner der Stadt?", "bester döner", "Welche Apotheke hat offen?", "nächster Geldautomat",
    "Ich suche ein Café in meiner Nähe", "Was kann man zu Fuß erreichen?", "Wo bin ich gerade?", "where is the closest pharmacy", "good coffee near me", "Wo ist die nächste Toilette",
  ])("ja: „%s“", (draft) => expect(asksNearby(draft)).toBe(true));

  it.each([
    "", "Wie macht man Döner selbst?", "Beste Restaurants in Köln", "Schreib mir eine Bewertung für ein Restaurant", "Was steht hier im Text?", "nächste Woche Urlaub planen",
    "Die beste Bank zum Geld anlegen in Deutschland ist welche Aktie", "Erklär mir Apothekenpreise", "Wo finde ich meinen Entwurf?", "Barbecue am Samstag, welche Beilagen?",
  ])("nein: „%s“", (draft) => expect(asksNearby(draft)).toBe(false));
});

describe("Fußweg in der Antwort", () => {
  const url = "https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=Level%20Up%20Kebab%2C%20M%C3%BCnster";
  it("macht aus der nackten Adresse einen Verweis mit Worten", () => {
    expect(routesAsLinks(`**1. Level Up**\n${url}\n\nGuten Appetit`, "Fußweg")).toBe(`**1. Level Up**\n[Fußweg](${url})\n\nGuten Appetit`);
  });
  it("lässt fertige Verweise und andere Adressen in Ruhe", () => {
    const text = `[Fußweg](${url}) und https://example.org/maps/dir/?x=1`;
    expect(routesAsLinks(text, "Karte")).toBe(text);
  });
});
