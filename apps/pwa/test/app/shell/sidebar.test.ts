import { describe, expect, it } from "vitest";
import { inSidebar, parseSidebar, serializeSidebar, SIDEBAR_ENTRIES } from "../../../src/app/shell/sidebar.ts";
import { quickMatches } from "../../../src/features/commands/application/quick.ts";

const V1_DEFAULT = ["dashboard", "search", "projects", "new", "swarms", "fabric", "media", "analyse", "vault", "automationen", "settings", "statistics", "terminal", "releasenotes", "pentest", "status", "pc", "mockups"];
/** Was die Leiste zeigt: System-Seiten stehen nur unter „System“. */
const visible = (prefs: { order: string[]; hidden: string[] }) => prefs.order.filter((id) => !prefs.hidden.includes(id) && id !== "settings" && inSidebar(id));
const DEFAULT = ["dashboard", "sessions", "new", "search", "projects", "terminal", "vault", "mockups", "system", "automationen"];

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
  it("erkennt unberührte Stände früherer Kataloge, auch wenn Fassung 2 sie schon übernommen hat (BUG-0504)", () => {
    const late = (...ids: string[]) => [...V1_DEFAULT.filter((id) => !ids.includes(id)), ...ids];
    const orders = [
      late("status", "pc"), // zuletzt vor Status und PC gespeichert
      late("analyse", "status", "pc"),
      late("pentest", "swarms", "fabric", "mockups", "analyse", "status", "pc"), // jede Stufe einzeln gespeichert
      late("mockups", "fabric", "analyse", "status", "pc"),
      ["dashboard", "search", "projects", "new", "teams", "media", "vault", "automationen", "settings", "aimetrics", "statistics", "terminal", "releasenotes"],
    ];
    for (const order of orders) expect(visible(parseSidebar(JSON.stringify({ order, hidden: [], minimized: true }))), order.join()).toEqual(DEFAULT);
    // So stand der Altstand „vor Analyse“ nach dem ersten Speichern in Fassung 2.
    const migrated = ["dashboard", "sessions", "search", "projects", "new", "swarms", "fabric", "automationen", "media", "vault", "mockups", "analyse", "statistics", "terminal", "releasenotes", "pentest", "status", "pc", "settings"];
    expect(visible(parseSidebar(JSON.stringify({ v: 2, order: migrated, hidden: [], minimized: false })))).toEqual(DEFAULT);
    // Eine eigene Wahl bleibt: eine verschobene oder ausgeblendete Zeile genügt.
    expect(visible(parseSidebar(JSON.stringify({ v: 2, order: migrated, hidden: ["pc"] })))).toContain("swarms");
    expect(visible(parseSidebar(JSON.stringify({ order: ["dashboard", "new", ...V1_DEFAULT.filter((id) => id !== "dashboard" && id !== "new")], hidden: [] })))).toContain("swarms");
  });
  it("übernimmt einen angepassten alten Stand so, wie die Leiste aussah — auch beim zweiten Start", () => {
    // Fassung 1 zeichnete in Bereichen: Terminal vorn in der Liste hieß vorn im Bereich „System“.
    const old = JSON.stringify({ order: ["terminal", ...V1_DEFAULT.filter((id) => id !== "terminal")], hidden: ["media", "fabric"], minimized: false });
    const first = parseSidebar(old);
    // „System“ steht, wo die erste System-Seite stand; das Terminal bleibt davor für sich.
    expect(visible(first)).toEqual(["dashboard", "sessions", "search", "projects", "new", "swarms", "automationen", "analyse", "vault", "mockups", "terminal", "system"]);
    expect(first.hidden).toEqual(["media", "fabric"]);
    expect(parseSidebar(serializeSidebar(first))).toEqual(first);
  });
  it("eine eigene Anordnung ohne „System“: verborgen, wenn alle System-Seiten verborgen waren", () => {
    const own = ["dashboard", "terminal", "netz", "status", "vault"];
    expect(parseSidebar(JSON.stringify({ v: 2, order: own, hidden: [] })).order.slice(0, 5)).toEqual(["dashboard", "sessions", "terminal", "system", "netz"]);
    const hiddenAll = parseSidebar(JSON.stringify({ v: 2, order: own, hidden: ["status", "netz", "statistics", "pentest", "releasenotes", "pc"] }));
    expect(hiddenAll.hidden).toContain("system");
  });
  it("hält nur Ausgeblendetes für angepasst", () => {
    expect(parseSidebar(JSON.stringify({ order: V1_DEFAULT, hidden: ["pc"] })).hidden).toEqual(["pc"]);
  });
  it("holt „Sessions“ einmal unter „Start“ zurück und achtet danach jede eigene Wahl (P0044)", () => {
    const stored = { v: 2, order: ["dashboard", "new", "search", "sessions", "terminal"], hidden: ["media", "sessions"], minimized: false };
    const first = parseSidebar(JSON.stringify(stored));
    expect(visible(first).slice(0, 3)).toEqual(["dashboard", "sessions", "new"]);
    expect(first.hidden).toEqual(["media"]);
    const hiddenAgain = { ...first, hidden: [...first.hidden, "sessions"] };
    expect(parseSidebar(serializeSidebar(hiddenAgain))).toEqual(hiddenAgain);
  });
  it("speichert die Vorgabe nicht mit, eine eigene Wahl schon", () => {
    expect(serializeSidebar(parseSidebar(null))).toBe('{"v":2,"sessionsSeeded":true,"minimized":false}');
    expect(serializeSidebar(parseSidebar(null, true), true)).toBe('{"v":2,"sessionsSeeded":true,"minimized":false}');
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
