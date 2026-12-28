import { describe, expect, it, afterEach, vi } from "vitest";
import { contentHash, parseContent, warVorwaertsSchritt } from "../../../src/app/workspace/content.ts";
import { onWorkspaceOpen, openWorkspaceContent } from "../../../src/app/workspace/open-content.ts";
import { PAGE_SLUG } from "../../../src/app/route.ts";

afterEach(() => vi.unstubAllGlobals());
describe("Karten-Ziele", () => {
  it("kennt jede Inhaltsseite und verwirft unbekannte gespeicherte Ziele", () => {
    for (const page of Object.keys(PAGE_SLUG).filter((p) => p !== "dashboard")) expect(parseContent({ kind: "page", page })).toEqual({ kind: "page", page });
    for (const raw of [null, {}, { kind: "page", page: "unknown" }, { kind: "session", tab: "unknown" }]) expect(parseContent(raw)).toBeUndefined();
  });
  it("berechnet den Hash aus dem Ziel der jeweiligen Karte", () => {
    expect(contentHash({ sessionId: "a" })).toBe("#/sessions/a");
    expect(contentHash({ sessionId: "a", content: { kind: "session", tab: "graph" } })).toBe("#/sessions/a/graph");
    expect(contentHash({ sessionId: "a", content: { kind: "session", tab: "datei", file: "src/a.ts" } })).toBe("#/sessions/a/datei/src/a.ts");
    expect(contentHash({ sessionId: "", content: { kind: "page", page: "settings" } })).toBe("#/einstellungen");
    // Tabs ohne rekonstruierbare Route (Bericht/Diff/…) → Adresszeile `#/` (BUG-0249:
    // ContinueCard darf deshalb nicht location.href lesen).
    expect(contentHash({ sessionId: "a", content: { kind: "session", tab: "bericht" } })).toBe("#/");
    expect(contentHash({ sessionId: "a", content: { kind: "browser" } })).toBe("#/sessions/a/browser");
  });
  it("eine App-Karte trägt nur die Kennung; ihre Adresse ist die App-Seite (EPIC-P115)", () => {
    const appId = "3f2a9c1e-7b4d-4e6a-9f10-2c8d5b7a1e90";
    expect(parseContent({ kind: "app", appId })).toEqual({ kind: "app", appId });
    expect(contentHash({ sessionId: "", content: { kind: "app", appId } })).toBe(`#/apps/${appId}`);
    // Ein Ziel statt einer Kennung wird nie eine Karte.
    for (const raw of [{ kind: "app" }, { kind: "app", appId: "" }, { kind: "app", appId: 7 }, { kind: "app", appId: "https://draw.example.evil/" }])
      expect(parseContent(raw)).toBeUndefined();
  });
  it("lässt Handy und Popouts ihren Ablauf behalten; nur ein vorhandenes Grid übernimmt", () => {
    const ref = { sessionId: "a" };
    expect(openWorkspaceContent(ref)).toBe(false);
    const open = vi.fn().mockReturnValueOnce(false).mockReturnValue(true);
    const dispose = onWorkspaceOpen(open);
    expect(openWorkspaceContent(ref)).toBe(false);
    expect(openWorkspaceContent(ref)).toBe(true);
    expect(open).toHaveBeenCalledWith(ref);
    dispose();
    expect(openWorkspaceContent(ref)).toBe(false);
  });
});

describe("Vorwärtsschritt oder Fokus-Sprung (Nutzerfund 24.11.2026: Zurück warf aus der App)", () => {
  const sitzungA = { sessionId: "a", content: { kind: "session", tab: "chat" } };
  const sitzungB = { sessionId: "b", content: { kind: "session", tab: "chat" } };
  const notizen = { sessionId: "", content: { kind: "page", page: "notes" } };

  it("öffnet eine neue Sitzung in derselben Kachel: echter Vorwärtsschritt", () => {
    expect(warVorwaertsSchritt(1, 1, sitzungB, [sitzungA])).toBe(true);
  });
  it("springt auf eine Kachel, die dieselbe Ansicht schon hält: kein Schritt", () => {
    expect(warVorwaertsSchritt(2, 2, sitzungA, [sitzungB, sitzungA])).toBe(false);
  });
  it("Reiter mit eigener Adresse (Graph) ist ein Schritt, der without (Verlauf) nicht", () => {
    const verlauf = { sessionId: "a", content: { kind: "session", tab: "verlauf" } };
    const graph = { sessionId: "a", content: { kind: "session", tab: "graph" } };
    // Der Verlauf teilt sich die Adresse der Sitzung — es gibt nichts vorwärts zu setzen.
    expect(contentHash(verlauf)).toBe(contentHash(sitzungA));
    expect(warVorwaertsSchritt(1, 1, verlauf, [sitzungA])).toBe(false);
    expect(warVorwaertsSchritt(1, 1, graph, [sitzungA])).toBe(true);
  });
  it("schließt eine Kachel: kein Schritt, auch wenn der Inhalt ein anderer wird", () => {
    expect(warVorwaertsSchritt(2, 1, sitzungB, [sitzungA, sitzungB])).toBe(false);
  });
  it("bläst der Fokus-Tastatur (Alt+1/2/3) die Historie nicht auf", () => {
    const offen = [sitzungA, sitzungB, notizen];
    for (const ziel of offen) expect(warVorwaertsSchritt(3, 3, ziel, offen)).toBe(false);
  });
});

describe("Projekt-Root-Datei-Karten (EPIC-P46 T46.8)", () => {
  it("bekommen die eigene Hash-Route — Session-Wurzeln behalten ihre Rekonstruktion über die Session", () => {
    expect(contentHash({ sessionId: "", content: { kind: "file", target: "project=%2Fsrv%2Fprojekt", path: "src/a.md" } })).toBe("#/datei/projekt/%2Fsrv%2Fprojekt/src/a.md");
    expect(contentHash({ sessionId: "", content: { kind: "file", target: "project=%2Fsrv%2Fprojekt", path: "src/a.md" }, hostId: "h2" })).toBe("#/hosts/h2/datei/projekt/%2Fsrv%2Fprojekt/src/a.md");
    // Session-Wurzeln: unverändert — ihre Karten rekonstruieren über die Session, nicht über die neue Route.
    expect(contentHash({ sessionId: "a", content: { kind: "file", target: "session=a", path: "src/a.md" } })).toBe("#/");
  });
});

it("P129: erhält den Evaluation-Reiter beim Wiederherstellen der Kachel", () => {
  const page = { kind: "page", page: "statistics", statTab: "evaluation", hash: "#/statistik/evaluation" };
  expect(parseContent(page)).toEqual(page);
  expect(parseContent({ ...page, statTab: "other" })).not.toHaveProperty("statTab");
});
