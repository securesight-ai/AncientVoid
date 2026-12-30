import { describe, expect, it } from "vitest";
import {
  appHash,
  attachmentHash,
  browserHash,
  chatHash,
  codeHash,
  filetreeHash,
  projectFileHash,
  isAppId,
  isToolPage,
  pageHash,
  PAGE_SLUG,
  parseAppHash,
  redirectLegacyStatHash,
  sessionAttachmentHash,
  sessionHash,
  sessionLoadFailure,
  type ListPage,
} from "../../src/app/route.ts";

describe("Browser-Route (EPIC-P39 T39.3)", () => {
  it("round-trips lokal und auf einem anderen Host; die Session-Route bleibt unberührt", () => {
    expect(browserHash("s1")).toBe("#/sessions/s1/browser");
    expect(parseAppHash(browserHash("s1"))).toEqual({ view: "tail", sessionId: "s1", browser: true });
    expect(parseAppHash(browserHash("s2", "h2"))).toEqual({ view: "tail", sessionId: "s2", hostId: "h2", browser: true });
    expect(parseAppHash("#/sessions/s1")).toEqual({ view: "tail", sessionId: "s1" });
    expect(parseAppHash("#/sessions/s1/graph")).toEqual({ view: "tail", sessionId: "s1", tab: "graph" });
    // Fundstelle in der Adresse: der Sitzungsfilter und die Suche hängen /seq/<n>
    // an, damit die Sitzung an der richtigen Nachricht aufgeht.
    expect(parseAppHash("#/sessions/s1/seq/474")).toEqual({ view: "tail", sessionId: "s1", seq: 474 });
    expect(parseAppHash("#/hosts/h1/sessions/s1/seq/12")).toEqual({ view: "tail", hostId: "h1", sessionId: "s1", seq: 12 });
    expect(parseAppHash("#/hosts/h1/sessions/s1/seq/12")).toEqual({ view: "tail", hostId: "h1", sessionId: "s1", seq: 12 });
  });
});

describe("session hash route (AC-P5-5)", () => {
  it("round-trips a session id", () => {
    const hash = sessionHash("abc/def");
    expect(parseAppHash(hash)).toEqual({ view: "tail", sessionId: "abc/def" });
  });

  it("treats an empty hash as the list", () => {
    expect(parseAppHash("")).toEqual({ view: "list", page: "dashboard" });
    expect(parseAppHash("#/settings")).toEqual({ view: "list", page: "dashboard" });
  });

  it("T8.1: every page round-trips through its hash", () => {
    for (const page of ["dashboard", "new", "settings", "approvals", "status"] as const) expect(parseAppHash(pageHash(page))).toEqual({ view: "list", page });
    expect(pageHash("new")).toBe("#/neu");
    // EPIC-P47 §3.4: `#/gefunden` ist kein eigener Page-Slug mehr, sondern ein Alias auf die Übersicht.
    expect(parseAppHash("#/gefunden")).toEqual({ view: "list", page: "dashboard" });
    expect(parseAppHash("#/gefunden/")).toEqual({ view: "list", page: "dashboard" });
  });

  it("T7.6: a code line round-trips, paths with slashes and special characters included", () => {
    const hash = codeHash("s1", "src/a b/ä.ts", 42, "gpubox");
    expect(parseAppHash(hash)).toEqual({ view: "tail", hostId: "gpubox", sessionId: "s1", code: { path: "src/a b/ä.ts", line: 42 } });
    expect(parseAppHash(codeHash("s1", "README.md", null))).toEqual({ view: "tail", sessionId: "s1", code: { path: "README.md", line: null } });
  });
});

describe("Werkzeugseiten (EPIC-P34 T34.2)", () => {
  it("Einstellungen, Medien, PC und Status füllen die Detailspalte; Übersicht, Neu und Freigaben bleiben in der Liste (Entdeckt ist seit EPIC-P47 ein Übersichtszustand)", () => {
    const tools: ListPage[] = ["settings", "media", "analyse", "pc", "status", "statistics", "pentest"];
    const listed: ListPage[] = ["dashboard", "new", "approvals"];
    for (const page of tools) expect(isToolPage(page), page).toBe(true);
    for (const page of listed) expect(isToolPage(page), page).toBe(false);
  });

  it("die Direktlinks #/pc und #/medien bleiben gültig (AC-P34-1)", () => {
    expect(parseAppHash("#/pc")).toEqual({ view: "list", page: "pc" });
    expect(parseAppHash("#/medien")).toEqual({ view: "list", page: "media" });
    expect(parseAppHash("#/statistik")).toEqual({ view: "list", page: "statistics" });
  });

  it("die Analyse ist eine eigene Seite (Nutzerauftrag 04.12., P104-Runde 2)", () => {
    expect(parseAppHash("#/analyse")).toEqual({ view: "list", page: "analyse" });
    expect(isToolPage("analyse")).toBe(true);
  });
});

describe("App-Seite (EPIC-P115)", () => {
  const APP = "3f2a9c1e-7b4d-4e6a-9f10-2c8d5b7a1e90";

  it("#/apps/<kennung> ist eine eigene Ansicht und führt zur selben Adresse zurück", () => {
    expect(appHash(APP)).toBe(`#/apps/${APP}`);
    expect(parseAppHash(`#/apps/${APP}`)).toEqual({ view: "app", appId: APP });
    expect(parseAppHash(`#/apps/${APP}/`)).toEqual({ view: "app", appId: APP });
    expect(isAppId(APP)).toBe(true);
  });

  it("ein Link oder ein natives Ziel in der Adresse ist keine Kennung und öffnet nichts", () => {
    // Regel 4 des Epics: In der Adresse steht nur die Kennung, nie das Ziel.
    for (const hash of [
      "#/apps/https%3A%2F%2Fdraw.example.evil%2F",
      "#/apps/draw.example.evil",
      "#/apps/obsidian%3A%2F%2Fopen%3Fvault%3Dx",
      "#/apps/javascript%3Aalert(1)",
      `#/apps/${APP}/code/x`,
      "#/apps/",
      "#/apps",
    ]) {
      expect(parseAppHash(hash), hash).toEqual({ view: "list", page: "dashboard" });
    }
    expect(isAppId("3f2a9c1e-7b4d-4e6a-9f10-2c8d5b7a1e9")).toBe(false);
    expect(isAppId(undefined)).toBe(false);
  });
});

describe("Analyse-Seite mit Tabs (BUG-0257)", () => {
  it("die drei Ansichten sind ein Reiter-Hash auf einer Seite", () => {
    expect(parseAppHash("#/statistik")).toEqual({ view: "list", page: "statistics" });
    expect(parseAppHash("#/statistik/hosts")).toEqual({ view: "list", page: "statistics", statTab: "hosts" });
    expect(parseAppHash("#/statistik/hosts/evox2")).toEqual({ view: "list", page: "statistics", statTab: "hosts" });
    expect(parseAppHash("#/statistik/metriken")).toEqual({ view: "list", page: "statistics", statTab: "metriken" });
    expect(parseAppHash("#/statistik/inferenz")).toEqual({ view: "list", page: "statistics", statTab: "inferenz" });
    expect(parseAppHash("#/statistik/statistik/")).toEqual({ view: "list", page: "statistics" });
  });

  it("Altlinks #/metriken und #/inferenz leiten permanent auf die Tabs um", () => {
    expect(redirectLegacyStatHash("#/metriken")).toBe("#/statistik/metriken");
    expect(redirectLegacyStatHash("#/metriken/")).toBe("#/statistik/metriken");
    expect(redirectLegacyStatHash("#/inferenz")).toBe("#/statistik/inferenz");
    expect(redirectLegacyStatHash("#/statistik")).toBeNull();
    expect(redirectLegacyStatHash("#/sessions/s1")).toBeNull();
  });

  it("es gibt genau einen Analyse-Navigations-Eintrag: statistics ist Tool-Seite, aimetrics/inference existieren nicht mehr", () => {
    expect(isToolPage("statistics")).toBe(true);
    expect(PAGE_SLUG.statistics).toBe("statistik");
    expect("aimetrics" in PAGE_SLUG).toBe(false);
    expect("inference" in PAGE_SLUG).toBe(false);
  });
});

describe("Wissen-Tab-Route (BUG-0275)", () => {
  it("#/notizen/wissen bleibt die Vault-Seite mit dem Wissen-Reiter — nicht die Übersicht", () => {
    expect(parseAppHash("#/notizen/wissen")).toEqual({ view: "list", page: "vault", vaultTab: "wissen" });
    expect(parseAppHash("#/notizen/wissen/")).toEqual({ view: "list", page: "vault", vaultTab: "wissen" });
    // Ohne Reiter bleibt die Datei-Ansicht unberührt.
    expect(parseAppHash("#/notizen")).toEqual({ view: "list", page: "vault" });
  });
});

describe("host-qualified session links (EPIC-P6)", () => {
  it("round-trips host and session", () => {
    const hash = sessionHash("abc", "home-server");
    expect(hash).toBe("#/hosts/home-server/sessions/abc");
    expect(parseAppHash(hash)).toEqual({ view: "tail", hostId: "home-server", sessionId: "abc" });
  });

  it("keeps old links without a host working", () => {
    expect(parseAppHash("#/sessions/abc")).toEqual({ view: "tail", sessionId: "abc" });
  });
});

describe("Dateibaum-Fenster-Route (BUG-0128)", () => {
  it("#/dateibaum markiert das Fensterziel; vergleichbar mit #/geraete", () => {
    expect(filetreeHash()).toBe("#/dateibaum");
    expect(parseAppHash(filetreeHash())).toEqual({ view: "filetree" });
    expect(parseAppHash("#/dateibaum/")).toEqual({ view: "filetree" });
  });
});


describe("Projekt-Datei-Route (EPIC-P46 T46.8)", () => {
  it("projektFileHash und parseAppHash kehren sich um — ohne und mit Host", () => {
    expect(projectFileHash("/srv/projekt", "src/a.md")).toBe("#/datei/projekt/%2Fsrv%2Fprojekt/src/a.md");
    expect(projectFileHash("/srv/projekt", "src/a.md", "h2")).toBe("#/hosts/h2/datei/projekt/%2Fsrv%2Fprojekt/src/a.md");
    expect(parseAppHash("#/datei/projekt/%2Fsrv%2Fprojekt/src/a.md")).toEqual({ view: "projectfile", projectPath: "/srv/projekt", file: "src/a.md" });
    expect(parseAppHash("#/hosts/h2/datei/projekt/%2Fsrv%2Fprojekt/tief%20gelegt/a.md")).toEqual({ view: "projectfile", projectPath: "/srv/projekt", file: "tief gelegt/a.md", hostId: "h2" });
  });
});

describe("Anhang-Route (Bild-Link aus einer Agent-Nachricht)", () => {
  it("baut die Hashes — einzeln und innerhalb der Session", () => {
    expect(attachmentHash("a 1")).toBe("#/anhang/a%201");
    expect(sessionAttachmentHash("s1", "a1")).toBe("#/sessions/s1/anhang/a1");
    expect(sessionAttachmentHash("s1", "a1", "h2")).toBe("#/hosts/h2/sessions/s1/anhang/a1");
  });

  it("erkennt den Einzeln-Link als eigenes Bildfenster", () => {
    expect(parseAppHash("#/anhang/a1")).toEqual({ view: "attachment", attachmentId: "a1" });
    expect(parseAppHash("#/anhang/a%201")).toEqual({ view: "attachment", attachmentId: "a 1" });
  });

  it("erkennt den Link innerhalb der Session, ohne die Session-Route zu zerstoeren", () => {
    expect(parseAppHash(sessionAttachmentHash("s1", "a1"))).toEqual({ view: "tail", sessionId: "s1", attachment: "a1" });
    expect(parseAppHash(sessionAttachmentHash("s2", "a2", "h2"))).toEqual({ view: "tail", sessionId: "s2", hostId: "h2", attachment: "a2" });
    // Kombination aus Tab und Anhang ist bewusst nicht unterstuetzt: der Datei-Tab traegt
    // Pfade mit Schraegstrichen, ein zusaetzliches Segment waere mehrdeutig.
    expect(parseAppHash("#/sessions/s1/graph")).toEqual({ view: "tail", sessionId: "s1", tab: "graph" });
  });

  it("laesst die bestehenden Session-Routen unveraendert — auch Pfade mit Schrägstrichen", () => {
    expect(parseAppHash("#/sessions/s1/datei/src/a.ts")).toEqual({ view: "tail", sessionId: "s1", tab: "datei", file: "src/a.ts" });
    expect(parseAppHash("#/sessions/s1/browser")).toEqual({ view: "tail", sessionId: "s1", browser: true });
    expect(parseAppHash("#/hosts/h2/sessions/s1/code/src%2Fa.ts:L12")).toEqual({ view: "tail", hostId: "h2", sessionId: "s1", code: { path: "src/a.ts", line: 12 } });
  });

  it("ADR-0138: git- und forge-Hashes öffnen den Session-Tab", () => {
    expect(parseAppHash("#/sessions/s1/git")).toEqual({ view: "tail", sessionId: "s1", tab: "git" });
    expect(parseAppHash("#/sessions/s1/forge")).toEqual({ view: "tail", sessionId: "s1", tab: "forge" });
    expect(parseAppHash("#/hosts/h2/sessions/s1/forge")).toEqual({ view: "tail", hostId: "h2", sessionId: "s1", tab: "forge" });
  });
});

describe("Fehlschlag einer Session-Adresse (BUG-0426)", () => {
  it("404 heißt gelöscht, alles andere heißt nicht erreichbar — nie stumm Übersicht", () => {
    expect(sessionLoadFailure(Object.assign(new Error("Session nicht gefunden"), { status: 404 }))).toBe("gone");
    expect(sessionLoadFailure(Object.assign(new Error("Serverfehler"), { status: 500 }))).toBe("unreachable");
    expect(sessionLoadFailure(new TypeError("fetch failed"))).toBe("unreachable");
    expect(sessionLoadFailure(undefined)).toBe("unreachable");
  });
});

// Chat-Fassade WP2: die Chat-Fläche ist eine eigene Ansicht, keine Listen-Seite.
describe("Chat-Route (Chat-Fassade WP2)", () => {
  it("kennt die leere Fläche und eine einzelne Unterhaltung", () => {
    expect(parseAppHash("#/chat")).toEqual({ view: "chat" });
    expect(parseAppHash("#/chat/")).toEqual({ view: "chat" });
    expect(parseAppHash(chatHash("s1"))).toEqual({ view: "chat", sessionId: "s1" });
    expect(chatHash("s1", 42)).toBe("#/chat/s1/seq/42");
    expect(parseAppHash(chatHash("s1", 42))).toEqual({ view: "chat", sessionId: "s1", seq: 42 });
    expect(chatHash()).toBe("#/chat");
    expect(chatHash("s 1")).toBe("#/chat/s%201");
  });

  it("fällt bei einem unbekannten Weg unter #/chat nicht auf die Übersicht zurück", () => {
    expect(parseAppHash("#/chat/s1/irgendwas").view).not.toBe("chat");
    expect(parseAppHash("#/chat/s1/seq/x").view).not.toBe("chat");
  });
});

it("Entwurfslinks mit Session und Satz öffnen die Werkstatt", () => {
  expect(parseAppHash("#/entwuerfe?session=s1&set=demo")).toEqual({ view: "list", page: "mockups" });
});
