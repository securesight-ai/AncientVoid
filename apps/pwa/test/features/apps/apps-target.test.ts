import { describe, expect, it } from "vitest";
import { checkAppUrl, checkEmbedUrl, judgeEntry, parseEmbedOrigins, sharesSiteWithHub } from "../../../src/features/apps/domain/target.ts";
import type { AppEntry, EmbedAppEntry, ObsidianAppEntry } from "../../../src/features/apps/domain/types.ts";

/** EPIC-P115 T115.2: Zielprüfung als reine Funktion — dieselbe vor Speichern, Vorschau und Öffnen. */
const ALLOWED = ["https://draw.example"];
const HUB = "https://hub.example";
/** T115.7: Klartext nur zu diesem Rechner. */
const LOCAL = "http://127.0.0.1:5020";
const LOCAL_HUB = "http://127.0.0.1:7373";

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

  it("die Freigabe nimmt eine Schleife-Adresse mit Klartext auf, den Klartext im Netz nicht", () => {
    expect(parseEmbedOrigins(`${LOCAL}, http://plain.example , https://draw.example`)).toEqual({
      origins: [LOCAL, "https://draw.example"],
      problems: ["http://plain.example"],
    });
  });

  it("ohne Freigabe bleibt die Liste leer", () => {
    expect(parseEmbedOrigins(undefined)).toEqual({ origins: [], problems: [] });
    expect(parseEmbedOrigins("")).toEqual({ origins: [], problems: [] });
    expect(parseEmbedOrigins(" , ")).toEqual({ origins: [], problems: [] });
  });
});

describe("checkAppUrl (EPIC-P115)", () => {
  it("akzeptiert HTTPS ohne Zugangsdaten", () => {
    const result = checkAppUrl("https://a.example/pfad?q=1#teil");
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.url.href).toBe("https://a.example/pfad?q=1#teil");
  });

  it("lehnt aktive Schemata, Zugangsdaten und Steuerzeichen ab", () => {
    const active = ["javascript:alert(1)", "data:text/html,x", "file:///etc/passwd", "obsidian://new", "JAVASCRIPT:alert(1)"];
    for (const bad of active) expect(checkAppUrl(bad), bad).toEqual({ ok: false, reason: "scheme" });
    expect(checkAppUrl("https://u:p@a.example/")).toEqual({ ok: false, reason: "userinfo" });
    expect(checkAppUrl("https://user@a.example/")).toEqual({ ok: false, reason: "userinfo" });
    expect(checkAppUrl("https://a.example/\n")).toEqual({ ok: false, reason: "control" });
    expect(checkAppUrl("https://a.exa\tmple/")).toEqual({ ok: false, reason: "control" });
    expect(checkAppUrl("https://")).toEqual({ ok: false, reason: "host" });
    expect(checkAppUrl("keine adresse")).toEqual({ ok: false, reason: "host" });
  });
});

describe("Klartext nur zu diesem Rechner (EPIC-P115 T115.7, AC-P115-8)", () => {
  it("HTTP ist nur zu 127.0.0.1, localhost und [::1] eine Adresse", () => {
    for (const ok of [`${LOCAL}/`, "http://localhost:5020/", "http://[::1]:5020/", ` ${LOCAL} `, "http://LOCALHOST:5020/"]) {
      expect(checkAppUrl(ok), ok).toEqual({ ok: true, url: expect.any(URL) });
    }
    // Kurzformen der Schleife schreibt der URL-Parser zu 127.0.0.1 um — sie sind derselbe Rechner, gespeichert wird die umgeschriebene Adresse.
    for (const short of ["http://127.1:5020/", "http:127.0.0.1:5020", "http://127.0.0.1:5020/zeichnung"]) {
      const parsed = checkAppUrl(short);
      expect(parsed.ok && parsed.url.origin, short).toBe(LOCAL);
    }
  });

  it("jedes andere HTTP-Ziel bleibt abgewiesen: im Netz, im lokalen Netz, andere Schleifen-Adressen, Nachahmer", () => {
    const refused: [string, "scheme" | "userinfo" | "host"][] = [
      ["http://a.example/", "scheme"],
      ["http://192.168.1.5:5020/", "scheme"],
      ["http://10.0.0.2/", "scheme"],
      ["http://127.0.0.2/", "scheme"],
      ["http://0.0.0.0:5020/", "scheme"],
      ["http://[::ffff:127.0.0.1]:5020/", "scheme"],
      ["http://127.0.0.1.evil/", "scheme"],
      ["http://127.0.0.1.evil:5020/", "scheme"],
      ["http://localhost.evil/", "scheme"],
      ["http://localhost./", "scheme"],
      // Zugangsdaten vor einem Schleifen-Namen machen den Rechner zum Täuschkörper.
      ["http://127.0.0.1:5020@evil.example/", "scheme"],
      ["http://user@127.0.0.1:5020/", "userinfo"],
      ["http://[::1", "host"],
    ];
    for (const [bad, reason] of refused) expect(checkAppUrl(bad), bad).toEqual({ ok: false, reason });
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

  it("eine freigegebene Schleife-Adresse bettet sich ein; der Hub daneben auf demselben Rechner bleibt ausgesperrt", () => {
    expect(checkEmbedUrl(`${LOCAL}/`, [LOCAL], LOCAL_HUB)).toEqual({ ok: true, url: expect.any(URL) });
    expect(checkEmbedUrl(`${LOCAL}/`, [], LOCAL_HUB)).toEqual({ ok: false, reason: "not-allowed" });
    expect(checkEmbedUrl(`${LOCAL_HUB}/`, [LOCAL, LOCAL_HUB], LOCAL_HUB)).toEqual({ ok: false, reason: "hub" });
  });
});

describe("gleiche Site wie der Hub (EPIC-P115 T115.7)", () => {
  it("Schema und Rechner gleich: geteilter Browserspeicher; Port, anderer Name oder anderes Schema: getrennt", () => {
    expect(sharesSiteWithHub(new URL(`${LOCAL}/`), LOCAL_HUB)).toBe(true);
    expect(sharesSiteWithHub(new URL(`${LOCAL}/`), "http://127.0.0.1")).toBe(true);
    expect(sharesSiteWithHub(new URL(`${LOCAL}/`), "https://127.0.0.1:7373")).toBe(false);
    expect(sharesSiteWithHub(new URL("http://localhost:5020/"), LOCAL_HUB)).toBe(false);
    expect(sharesSiteWithHub(new URL("https://draw.example/"), LOCAL_HUB)).toBe(false);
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

  it("eine Schleife-Adresse mit Klartext ist ein gültiger Weblink", () => {
    expect(judgeEntry({ ...external, url: "http://127.0.0.1:5020/" }, { embedOrigins: ALLOWED, hubOrigin: HUB })).toEqual({ kind: "external" });
  });
});
