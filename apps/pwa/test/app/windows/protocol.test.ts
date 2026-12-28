import { describe, expect, it } from "vitest";
import { applyWindowMessage, parseWindowMessage, popoutUrl, pruneWindows, targetKey, WINDOW_TTL_MS, windowFor, windowName } from "../../../src/app/windows/protocol.ts";

const session = { kind: "session", sessionId: "s1" } as const;
const remote = { kind: "session", sessionId: "s2", hostId: "h2" } as const;
const tool = { kind: "tool", page: "status" } as const;

describe("Fensterprotokoll (EPIC-P34 T34.10)", () => {
  it("die URL nutzt die vorhandene Hash-Route und trägt nie ein Token", () => {
    expect(popoutUrl(session)).toBe("/?window=1#/sessions/s1");
    expect(popoutUrl(remote)).toBe("/?window=1#/hosts/h2/sessions/s2");
    expect(popoutUrl(tool)).toBe("/?window=1#/status");
    for (const t of [session, remote, tool]) expect(popoutUrl(t)).not.toMatch(/token/i);
  });

  it("targetKey unterscheidet Host, Session und Werkzeug", () => {
    expect(new Set([targetKey(session), targetKey(remote), targetKey(tool)]).size).toBe(3);
    expect(targetKey({ kind: "session", sessionId: "s1" })).toBe(targetKey(session));
  });

  it("BUG-0245: windowName ist ein stabiler Browsing-Context-Name ohne Sonderzeichen", () => {
    expect(windowName(session)).toMatch(/^av_[a-zA-Z0-9_-]+$/);
    expect(windowName(session)).toBe(windowName({ kind: "session", sessionId: "s1" }));
    expect(windowName(remote)).not.toBe(windowName(session));
  });

  it("BUG-0245: bye mit Target bleibt gültig; ohne Target ebenfalls (alte Fenster)", () => {
    expect(parseWindowMessage({ type: "bye", id: "w1", target: session })).toEqual({ type: "bye", id: "w1", target: session });
    expect(parseWindowMessage({ type: "bye", id: "w1" })).toEqual({ type: "bye", id: "w1" });
    expect(parseWindowMessage({ type: "bye", id: "w1", target: { kind: "session" } })).toBeNull();
  });

  it("EPIC-P39 T39.3: das Browser-Fenster hat eine eigene Route, einen eigenen Schlüssel und trägt nie ein Token", () => {
    const browser = { kind: "browser", sessionId: "s1" } as const;
    const browserRemote = { kind: "browser", sessionId: "s2", hostId: "h2" } as const;
    expect(popoutUrl(browser)).toBe("/?window=1#/sessions/s1/browser");
    expect(popoutUrl(browserRemote)).toBe("/?window=1#/hosts/h2/sessions/s2/browser");
    for (const t of [browser, browserRemote]) expect(popoutUrl(t)).not.toMatch(/token/i);
    // Session-Fenster und Browser-Fenster derselben Session sind verschiedene Ziele.
    expect(new Set([targetKey(session), targetKey(browser), targetKey(browserRemote)]).size).toBe(3);
    expect(parseWindowMessage({ type: "hello", id: "w9", target: browser })).toEqual({ type: "hello", id: "w9", target: browser });
    expect(parseWindowMessage({ type: "hello", id: "w9", target: browserRemote })).toEqual({ type: "hello", id: "w9", target: browserRemote });
    expect(parseWindowMessage({ type: "hello", id: "w9", target: { kind: "browser" } })).toBeNull();
  });

  it("parseWindowMessage nimmt nur gültige Nachrichten an", () => {
    expect(parseWindowMessage({ type: "hello", id: "w1", target: session })).toEqual({ type: "hello", id: "w1", target: session });
    expect(parseWindowMessage({ type: "heartbeat", id: "w1" })).toEqual({ type: "heartbeat", id: "w1" });
    expect(parseWindowMessage({ type: "ping" })).toEqual({ type: "ping" });
    for (const bad of [null, "x", {}, { type: "hello" }, { type: "hello", id: "w", target: { kind: "tool", page: "dashboard" } }, { type: "hello", id: "", target: session }, { type: "unbekannt", id: "w" }, { type: "return", id: "w1" }]) {
      expect(parseWindowMessage(bad)).toBeNull();
    }
  });

  it("hello trägt ein, heartbeat hält am Leben, bye und return entfernen", () => {
    let reg = applyWindowMessage({}, { type: "hello", id: "w1", target: session }, 1000);
    expect(windowFor(reg, session)).toMatchObject({ id: "w1" });
    reg = applyWindowMessage(reg, { type: "heartbeat", id: "w1" }, 5000);
    expect(reg.w1!.lastSeen).toBe(5000);
    expect(applyWindowMessage(reg, { type: "bye", id: "w1" }, 6000)).toEqual({});
    expect(applyWindowMessage(reg, { type: "return", id: "w1", target: session }, 6000)).toEqual({});
  });

  it("ein heartbeat ohne hello ist unbekannt und wird ignoriert (kein Phantomfenster)", () => {
    expect(applyWindowMessage({}, { type: "heartbeat", id: "x" }, 1)).toEqual({});
  });

  it("Fenster ohne Lebenszeichen fallen nach der TTL heraus", () => {
    const reg = applyWindowMessage(applyWindowMessage({}, { type: "hello", id: "a", target: session }, 0), { type: "hello", id: "b", target: tool }, WINDOW_TTL_MS);
    expect(Object.keys(pruneWindows(reg, WINDOW_TTL_MS + 1))).toEqual(["b"]);
    expect(Object.keys(pruneWindows(reg, WINDOW_TTL_MS))).toEqual(["a", "b"]);
  });

  it("ein zweites hello für dasselbe Ziel ersetzt das alte Fenster (Reload eines Fensters)", () => {
    let reg = applyWindowMessage({}, { type: "hello", id: "alt", target: session }, 0);
    reg = applyWindowMessage(reg, { type: "hello", id: "neu", target: session }, 10);
    expect(windowFor(reg, session)).toMatchObject({ id: "neu" });
    expect(Object.keys(reg)).toEqual(["neu"]);
  });
});

describe("Herauslösen überall (EPIC-P43 T43.7, ADR-0068)", () => {
  const changes = { kind: "changes", sessionId: "s1" } as const;
  const remoteReport = { kind: "report", sessionId: "s2", hostId: "h2" } as const;

  it("Ansichten tragen die Art im Query, die Hash-Route bleibt die der Session", () => {
    expect(popoutUrl(changes)).toBe("/?window=1&view=changes#/sessions/s1");
    expect(popoutUrl(remoteReport)).toBe("/?window=1&view=report#/hosts/h2/sessions/s2");
    expect(popoutUrl({ kind: "queue" })).toBe("/?window=1&view=queue#/");
    expect(popoutUrl({ kind: "nyx" })).toBe("/?window=1&view=nyx#/");
  });

  it("je Ansicht und Session ein eigener Schlüssel — getrennt von der Session selbst", () => {
    const keys = new Set([targetKey(session), targetKey(changes), targetKey({ kind: "files", sessionId: "s1" }), targetKey({ ...changes, hostId: "h2" }), targetKey({ kind: "queue" }), targetKey({ kind: "nyx" })]);
    expect(keys.size).toBe(6);
  });

  it("parseWindowMessage nimmt Ansichtsziele und recall an, Unbekanntes nicht", () => {
    expect(parseWindowMessage({ type: "hello", id: "w", target: changes })).toEqual({ type: "hello", id: "w", target: changes });
    expect(parseWindowMessage({ type: "hello", id: "w", target: { kind: "queue" } })).toEqual({ type: "hello", id: "w", target: { kind: "queue" } });
    expect(parseWindowMessage({ type: "hello", id: "w", target: { kind: "changes" } })).toBeNull();
    expect(parseWindowMessage({ type: "hello", id: "w", target: { kind: "kaputt", sessionId: "s1" } })).toBeNull();
    expect(parseWindowMessage({ type: "recall", id: "w" })).toEqual({ type: "recall", id: "w" });
    expect(parseWindowMessage({ type: "recall" })).toBeNull();
  });

  it("recall ändert das Register nicht — erst das return des Fensters trägt aus", () => {
    const reg = applyWindowMessage({}, { type: "hello", id: "w", target: changes }, 1);
    expect(applyWindowMessage(reg, { type: "recall", id: "w" }, 2)).toBe(reg);
    expect(windowFor(applyWindowMessage(reg, { type: "return", id: "w", target: changes }, 3), changes)).toBeNull();
  });
});

describe("Dateibaum-Fenster (BUG-0128)", () => {
  const filetree = { kind: "filetree" } as const;

  it("genau ein Ziel für die gebündelte Seitenleiste — nie Einzeldatei-Fenster", () => {
    expect(popoutUrl(filetree)).toBe("/?window=1#/dateibaum");
    expect(targetKey(filetree)).toBe("filetree");
    expect(targetKey({ kind: "filetree" })).not.toBe(targetKey({ kind: "files", sessionId: "s1" }));
    expect(parseWindowMessage({ type: "hello", id: "w9", target: filetree })).toEqual({ type: "hello", id: "w9", target: filetree });
  });
});

describe("App-Fenster (EPIC-P115 T115.4)", () => {
  const APP = "3f2a9c1e-7b4d-4e6a-9f10-2c8d5b7a1e90";
  const app = { kind: "app", appId: APP } as const;

  it("URL, Schlüssel und Fenstername — die Adresse trägt nur die Kennung, nie das Ziel", () => {
    expect(popoutUrl(app)).toBe(`/?window=1#/apps/${APP}`);
    expect(popoutUrl(app)).not.toMatch(/token|http/i);
    expect(targetKey(app)).toBe(`app:${APP}`);
    expect(targetKey(app)).not.toBe(targetKey({ kind: "app", appId: "4c9e3d81-0d5a-4b26-9f58-2e4d0c7b1f33" }));
    expect(windowName(app)).toMatch(/^av_[a-zA-Z0-9_-]+$/);
    expect(windowName(app)).toBe(windowName({ ...app }));
  });

  it("parseTarget nimmt nur eine Kennung: ein Ziel an ihrer Stelle ist kein Fenster", () => {
    expect(parseWindowMessage({ type: "hello", id: "w", target: app })).toEqual({ type: "hello", id: "w", target: app });
    for (const target of [{ kind: "app" }, { kind: "app", appId: "" }, { kind: "app", appId: "https://draw.example.evil/" }, { kind: "app", appId: 7 }])
      expect(parseWindowMessage({ type: "hello", id: "w", target })).toBeNull();
  });

  it("der Reload eines App-Fensters ersetzt das alte; andere Fenster bleiben", () => {
    const now = Date.now();
    const first = applyWindowMessage({}, { type: "hello", id: "w1", target: app }, now);
    expect(windowFor(first, app)?.id).toBe("w1");
    const reloaded = applyWindowMessage(first, { type: "hello", id: "w2", target: app }, now + 1);
    expect(Object.keys(reloaded)).toEqual(["w2"]);
    expect(windowFor(reloaded, tool)).toBeNull();
  });
});

describe("Projekt-Datei-Fenster (EPIC-P46 T46.8)", () => {
  const pf = { kind: "file", project: "/srv/projekt", path: "src/a.md" } as const;
  const pfRemote = { kind: "file", project: "/srv/projekt", path: "src/a.md", hostId: "h2" } as const;
  const sf = { kind: "file", sessionId: "s1", path: "src/a.md" } as const;

  it("URL und Schlüssel — Projekt-Root-Dateien ohne Session, Hash-Route vorhanden", () => {
    expect(popoutUrl(pf)).toBe("/?window=1#/datei/projekt/%2Fsrv%2Fprojekt/src/a.md");
    expect(popoutUrl(pfRemote)).toBe("/?window=1#/hosts/h2/datei/projekt/%2Fsrv%2Fprojekt/src/a.md");
    expect(popoutUrl(pf)).not.toMatch(/token/i);
    expect(targetKey(pf)).toBe("file:|p:/srv/projekt|src/a.md");
    expect(targetKey(pf)).toBe(targetKey({ kind: "file", project: "/srv/projekt", path: "src/a.md" }));
    expect(targetKey(sf)).toBe("file:|s1|src/a.md");
    expect(new Set([targetKey(pf), targetKey(pfRemote), targetKey(sf)]).size).toBe(3);
    expect(windowName(pf)).toMatch(/^av_[a-zA-Z0-9_-]+$/);
    expect(windowName(pf)).toBe(windowName({ ...pf }));
  });

  it("parseTarget will sessionId oder Projekt — keins von beiden ist ungültig", () => {
    expect(parseWindowMessage({ type: "hello", id: "w", target: pf })).toEqual({ type: "hello", id: "w", target: pf });
    expect(parseWindowMessage({ type: "hello", id: "w", target: pfRemote })).toEqual({ type: "hello", id: "w", target: pfRemote });
    expect(parseWindowMessage({ type: "hello", id: "w", target: { kind: "file", path: "x.md" } })).toBeNull();
  });
});

describe("Bildschirme im Fensterprotokoll (EPIC-P128 T128.16)", () => {
  const good = [
    { type: "hello", id: "w", target: { kind: "desk", desk: 2 } },
    { type: "swap", id: "w", to: 2, want: { sessionId: "a" }, give: null },
    { type: "swap", id: "w", to: 1, want: { sessionId: "a", hostId: "h" }, give: { sessionId: "b", content: { kind: "session", tab: "diff" } } },
    { type: "put", id: "w", to: 3, ref: { sessionId: "a" } },
  ];
  it("gültige Nachrichten kommen unverändert an, die Adresse trägt nur die Nummer", () => {
    for (const msg of good) expect(parseWindowMessage(msg)).toEqual(msg);
    expect(popoutUrl({ kind: "desk", desk: 1 })).toBe("/");
    expect(popoutUrl({ kind: "desk", desk: 3 })).toBe("/?desk=3");
    expect(targetKey({ kind: "desk", desk: 3 })).toBe("desk:3");
  });
  it("falsche Nummern, fehlende Sessions und unbekannte Inhalte fallen weg", () => {
    for (const bad of [
      { ...good[0], target: { kind: "desk", desk: 0 } },
      { ...good[0], target: { kind: "desk", desk: "2" } },
      { ...good[1], to: 1.5 },
      { ...good[1], want: { sessionId: "" } },
      { ...good[1], give: undefined },
      { ...good[1], give: { sessionId: 7 } },
      { ...good[2], give: { sessionId: "b", content: { kind: "fremd" } } },
      { ...good[3], ref: null },
      { ...good[3], ref: { sessionId: "", content: { kind: "page", page: "vault" } } },
    ]) expect(parseWindowMessage(bad), JSON.stringify(bad)).toBeNull();
    // Unbekannte Felder wandern nicht mit.
    expect(parseWindowMessage({ ...good[1], token: "x", want: { sessionId: "a", token: "x" } })).toEqual(good[1]);
  });
});
