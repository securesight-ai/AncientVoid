import { describe, expect, it } from "vitest";
import { parseSidebar, serializeSidebar, SIDEBAR_ENTRIES } from "../../../src/app/shell/sidebar.ts";
import { quickMatches } from "../../../src/features/commands/application/quick.ts";

const V1_DEFAULT = ["dashboard", "search", "projects", "new", "swarms", "fabric", "media", "analyse", "vault", "automationen", "settings", "statistics", "terminal", "releasenotes", "pentest", "status", "pc", "mockups"];
const visible = (prefs: { order: string[]; hidden: string[] }) => prefs.order.filter((id) => !prefs.hidden.includes(id) && id !== "settings");
const DEFAULT = ["dashboard", "sessions", "new", "search", "projects", "terminal", "vault", "mockups", "status", "automationen"];

describe("Seitenleiste (EPIC-P128 T128.2, AC-P128-1)", () => {
  it("zeigt einem frischen Profil die zehn Einträge der Vorgabe, am Handy bleibt alles im Blatt", () => {
    expect(visible(parseSidebar(null))).toEqual(DEFAULT);
    expect(parseSidebar(null).hidden).not.toContain("settings");
    expect(parseSidebar(null, true).hidden).toEqual([]);
  });
  it("gibt auch einem alten, nie angepassten Stand die neue Vorgabe und behält „minimiert“", () => {
    for (const raw of [{ minimized: true }, { order: V1_DEFAULT, hidden: [], minimized: true }]) {
      const prefs = parseSidebar(JSON.stringify(raw));
      expect(visible(prefs)).toEqual(DEFAULT);
      expect(prefs.minimized).toBe(true);
    }
  });
  it("übernimmt einen angepassten alten Stand so, wie die Leiste aussah — auch beim zweiten Start", () => {
    // Fassung 1 zeichnete in Bereichen: Terminal vorn in der Liste hieß vorn im Bereich „System“.
    const old = JSON.stringify({ order: ["terminal", ...V1_DEFAULT.filter((id) => id !== "terminal")], hidden: ["media", "fabric"], minimized: false });
    const first = parseSidebar(old);
    expect(visible(first)).toEqual(["dashboard", "sessions", "search", "projects", "new", "swarms", "automationen", "analyse", "vault", "mockups", "terminal", "statistics", "releasenotes", "pentest", "status", "pc", "netz"]);
    expect(first.hidden).toEqual(["media", "fabric"]);
    expect(parseSidebar(serializeSidebar(first))).toEqual(first);
  });
  it("hält nur Ausgeblendetes für angepasst", () => {
    expect(parseSidebar(JSON.stringify({ order: V1_DEFAULT, hidden: ["pc"] })).hidden).toEqual(["pc"]);
  });
  it("speichert die Vorgabe nicht mit, eine eigene Wahl schon", () => {
    expect(serializeSidebar(parseSidebar(null))).toBe('{"v":2,"minimized":false}');
    expect(serializeSidebar(parseSidebar(null, true), true)).toBe('{"v":2,"minimized":false}');
    const all = { ...parseSidebar(null), hidden: [] };
    expect(parseSidebar(serializeSidebar(all))).toEqual(all);
  });
  it("ergänzt neue Einträge und verwirft unbekannte und doppelte IDs", () => {
    const prefs = parseSidebar(JSON.stringify({ v: 2, order: ["terminal", "unknown", "terminal"], hidden: ["media", "unknown"], minimized: true }));
    expect(prefs.order[0]).toBe("terminal");
    expect(prefs.order).toHaveLength(SIDEBAR_ENTRIES.length);
    expect(prefs.hidden).toEqual(["media"]);
    expect(prefs.minimized).toBe(true);
  });
  it("übersteht beschädigte Werte, auch primitive JSON-Werte", () => {
    for (const raw of ["{", "null", "false", "42", '"string"', '{"order":null,"hidden":4}']) expect(parseSidebar(raw)).toEqual(parseSidebar(null));
  });
  it("jede verborgene Seite ist über die Schnellsuche erreichbar", () => {
    const found = (query: string) => quickMatches(query, { sessions: [], projects: [], here: null }).flatMap((item) => (item.target.kind === "werkzeug" ? [item.target.page] : []));
    for (const [page, query] of [["swarms", "Swarms"], ["fabric", "Fabric"], ["media", "Medien"], ["analyse", "Analyse"], ["statistics", "Statistik"], ["releasenotes", "Release"], ["pentest", "Pentest"], ["pc", "PC"], ["mockups", "Entwürfe"]])
      expect(found(query!), page).toContain(page);
  });
});
