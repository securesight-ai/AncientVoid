import { describe, expect, it } from "vitest";
import { checkEmbedUrl, checkHttpsUrl, judgeEntry, parseEmbedOrigins } from "../../../src/features/apps/domain/target.ts";
import type { AppEntry, EmbedAppEntry, ObsidianAppEntry } from "../../../src/features/apps/domain/types.ts";

/** EPIC-P115 T115.2: Zielprüfung als reine Funktion — dieselbe vor Speichern, Vorschau und Öffnen. */
const ALLOWED = ["https://draw.example"];
const HUB = "https://hub.example";

describe("parseEmbedOrigins (EPIC-P115)", () => {
  it("liest kommagetrennte HTTPS-Ursprünge", () => {
    expect(parseEmbedOrigins(" https://draw.example , https://draw2.example:8443, ")).toEqual({
      origins: ["https://draw.example", "https://draw2.example:8443"],
      problems: [],
    });
  });

  it("meldet ungültige Einträge einzeln und überspringt sie", () => {
    expect(parseEmbedOrigins("http://plain.example, https://draw.example/path, https://user@x.example, keine-url, https://dup.example, https://dup.example")).toEqual({
      origins: ["https://dup.example"],
      problems: ["http://plain.example", "https://draw.example/path", "https://user@x.example", "keine-url"],
    });
  });

  it("ohne Freigabe bleibt die Liste leer", () => {
    expect(parseEmbedOrigins(undefined)).toEqual({ origins: [], problems: [] });
    expect(parseEmbedOrigins("")).toEqual({ origins: [], problems: [] });
    expect(parseEmbedOrigins(" , ")).toEqual({ origins: [], problems: [] });
  });
});

describe("checkHttpsUrl (EPIC-P115)", () => {
  it("akzeptiert HTTPS ohne Zugangsdaten", () => {
    const result = checkHttpsUrl("https://a.example/pfad?q=1#teil");
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.url.href).toBe("https://a.example/pfad?q=1#teil");
  });

  it("lehnt aktive Schemata, Klartext-HTTP, Zugangsdaten und Steuerzeichen ab", () => {
    const active = ["javascript:alert(1)", "data:text/html,x", "file:///etc/passwd", "obsidian://new", "JAVASCRIPT:alert(1)"];
    for (const bad of active) expect(checkHttpsUrl(bad), bad).toEqual({ ok: false, reason: "scheme" });
    expect(checkHttpsUrl("http://a.example/")).toEqual({ ok: false, reason: "scheme" });
    expect(checkHttpsUrl("https://u:p@a.example/")).toEqual({ ok: false, reason: "userinfo" });
    expect(checkHttpsUrl("https://user@a.example/")).toEqual({ ok: false, reason: "userinfo" });
    expect(checkHttpsUrl("https://a.example/\n")).toEqual({ ok: false, reason: "control" });
    expect(checkHttpsUrl("https://a.exa\tmple/")).toEqual({ ok: false, reason: "control" });
    expect(checkHttpsUrl("https://")).toEqual({ ok: false, reason: "host" });
    expect(checkHttpsUrl("keine adresse")).toEqual({ ok: false, reason: "host" });
  });
});

describe("checkEmbedUrl (EPIC-P115)", () => {
  it("akzeptiert nur die freigegebene Ursprung mit Startpfad /", () => {
    for (const ok of ["https://draw.example/", "https://draw.example", " https://draw.example/ "]) {
      expect(checkEmbedUrl(ok, ALLOWED, HUB), ok).toEqual({ ok: true, url: expect.any(URL) });
    }
  });

  it("Prüfdaten des Epics: anderer Host, anderer Port, Hub-Ursprung, Userinfo scheitern", () => {
    expect(checkEmbedUrl("https://draw.example.evil/", ALLOWED, HUB)).toEqual({ ok: false, reason: "not-allowed" });
    expect(checkEmbedUrl("https://draw.example:8443/", ALLOWED, HUB)).toEqual({ ok: false, reason: "not-allowed" });
    expect(checkEmbedUrl("https://hub.example/", ALLOWED, HUB)).toEqual({ ok: false, reason: "hub" });
    expect(checkEmbedUrl("https://u:p@draw.example/", ALLOWED, HUB)).toEqual({ ok: false, reason: "userinfo" });
  });

  it("Query, Anker und ein Pfad außer / scheitern, auch bei freigegebener Ursprung", () => {
    expect(checkEmbedUrl("https://draw.example/?x=1", ALLOWED, HUB)).toEqual({ ok: false, reason: "query" });
    expect(checkEmbedUrl("https://draw.example/#teil", ALLOWED, HUB)).toEqual({ ok: false, reason: "fragment" });
    expect(checkEmbedUrl("https://draw.example/app", ALLOWED, HUB)).toEqual({ ok: false, reason: "path" });
  });

  it("ohne Freigabe scheitert jede Einbettung", () => {
    expect(checkEmbedUrl("https://draw.example/", [], HUB)).toEqual({ ok: false, reason: "not-allowed" });
  });

  it("die Hub-Ursprung zählt nie als freigegeben, auch wenn die Liste sie nennt", () => {
    expect(checkEmbedUrl("https://hub.example/", [...ALLOWED, HUB], HUB)).toEqual({ ok: false, reason: "hub" });
  });
});

describe("judgeEntry (EPIC-P115)", () => {
  const base = { id: "11111111-1111-4111-8111-111111111111", name: "Zeichnung", icon: "browser", visible: true };
  const embed: EmbedAppEntry = { ...base, kind: "embed", template: "excalidraw", url: "https://draw.example/" };
  const external: AppEntry = { ...base, kind: "external", url: "https://a.example/" };
  const obsidian: ObsidianAppEntry = { ...base, kind: "obsidian", vault: "Mein Team" };

  it("benennt die Öffnungsart: hier eingebettet, extern, App auf diesem Gerät", () => {
    expect(judgeEntry(embed, { embedOrigins: ALLOWED, hubOrigin: HUB })).toEqual({ kind: "embed" });
    expect(judgeEntry(external, { embedOrigins: ALLOWED, hubOrigin: HUB })).toEqual({ kind: "external" });
    expect(judgeEntry(obsidian, { embedOrigins: ALLOWED, hubOrigin: HUB })).toEqual({ kind: "device" });
  });

  it("ohne Freigabe ist die Einbettung verwehrt, der externe Link bleibt", () => {
    expect(judgeEntry(embed, { embedOrigins: [], hubOrigin: HUB })).toEqual({ kind: "embed", problem: "not-allowed" });
    expect(judgeEntry(embed, { embedOrigins: [], hubOrigin: HUB }).problem).toBe("not-allowed");
  });

  it("ein externer Eintrag mit unzulässiger Adresse trägt das Problem", () => {
    expect(judgeEntry({ ...external, url: "http://a.example/" }, { embedOrigins: ALLOWED, hubOrigin: HUB })).toEqual({ kind: "external", problem: "scheme" });
  });
});
