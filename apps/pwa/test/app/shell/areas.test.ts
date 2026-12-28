import { expect, test } from "vitest";
import { AREAS, pagesOf } from "../../../src/app/shell/areas.ts";
import { parseSidebar } from "../../../src/app/shell/sidebar.ts";

test("sechs Bereiche in fester Folge, jedes Katalogziel genau einmal, Konto separat", () => {
  expect(AREAS).toEqual(["start", "sessions", "agents", "knowledge", "system", "apps"]);
  const ids = [...AREAS.flatMap(pagesOf), ...pagesOf("account")];
  expect(ids.sort()).toEqual([
    "dashboard", "swarms", "fabric", "automationen", "media", "analyse", "vault", "mockups",
    "statistics", "terminal", "releasenotes", "pentest", "status", "pc", "netz", "settings",
  ].sort());
  expect(pagesOf("agents")).toEqual(["swarms", "fabric", "automationen"]);
  expect(pagesOf("account")).toEqual(["settings"]);
  // EPIC-P115: Apps sind kein Katalog — ihre Einträge kommen aus der Geräteliste, nicht aus SIDEBAR_ENTRIES.
  expect(pagesOf("apps")).toEqual([]);
});

test("alte oder doppelte Schalter bleiben aus der Seitenliste", () => {
  const prefs = parseSidebar(JSON.stringify({ order: ["old", "new", "new", "terminal"], hidden: ["old", "media"] }));
  // Fassung 1 zeichnete in Bereichen: „Neue Session“ steht vorn in ihrem Bereich, nicht vor „Start“.
  expect(prefs.order.slice(0, 3)).toEqual(["dashboard", "sessions", "new"]);
  expect(prefs.hidden).toEqual(["media"]);
  expect(AREAS.flatMap(pagesOf)).not.toContain("depth3d");
});
