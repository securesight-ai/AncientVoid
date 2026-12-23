import { describe, expect, it } from "vitest";
import { MAX_WINDOWS, close, closeAll, emptyWindows, followHash, hashOf, neighbour, parseWindows, pin, subjectOf, type PhoneWindows } from "../../../src/app/windows/phone-windows.ts";

const at = (hash: string): PhoneWindows => ({ ...emptyWindows(), mainHash: hash });

describe("Fenster am Handy — Modell", () => {
  it("subjectOf: Reiter und Fundstellen bleiben dieselbe Ansicht, andere Session/Seite/Swarm nicht", () => {
    expect(subjectOf("#/sessions/abc")).toBe(subjectOf("#/sessions/abc/graph"));
    expect(subjectOf("#/sessions/abc/seq/12")).toBe(subjectOf("#/sessions/abc"));
    expect(subjectOf("#/sessions/abc")).not.toBe(subjectOf("#/sessions/xyz"));
    // EPIC-P119 T119.7: der Browser ist ein eigenes Fenster, nicht die Session.
    expect(subjectOf("#/sessions/abc/browser")).not.toBe(subjectOf("#/sessions/abc"));
    expect(subjectOf("#/sessions/abc/browser")).not.toBe(subjectOf("#/hosts/h1/sessions/abc/browser"));
    expect(subjectOf("#/statistik/metriken")).toBe(subjectOf("#/statistik"));
    expect(subjectOf("#/swarms?swarm=s1")).not.toBe(subjectOf("#/swarms?swarm=s2"));
    expect(subjectOf("#/swarms?swarm=s1")).not.toBe(subjectOf("#/swarms"));
  });

  it("subjectOf: eine App-Seite ist ihr eigenes Fenster; ein Ziel in der Adresse gehört zur Übersicht (EPIC-P115)", () => {
    const app = "#/apps/3f2a9c1e-7b4d-4e6a-9f10-2c8d5b7a1e90";
    expect(subjectOf(app)).toBe(`app:3f2a9c1e-7b4d-4e6a-9f10-2c8d5b7a1e90`);
    expect(subjectOf(app)).not.toBe(subjectOf("#/apps/4c9e3d81-0d5a-4b26-9f58-2e4d0c7b1f33"));
    expect(subjectOf(app)).not.toBe(subjectOf("#/"));
    expect(subjectOf("#/apps/https%3A%2F%2Fdraw.example.evil%2F")).toBe(subjectOf("#/"));
    const pinned = pin(at(app), app, "w1", 1);
    expect(pinned.windows.map((w) => w.id)).toEqual(["w1"]);
    expect(pinned.mainHash).toBe("#/");
  });

  it("pin: legt ab und macht aktiv; das Hauptfenster geht zur Übersicht zurück", () => {
    const s = pin(at("#/sessions/abc"), "#/sessions/abc", "w1", 1);
    expect(s.windows.map((w) => w.hash)).toEqual(["#/sessions/abc"]);
    expect(s.active).toBe("w1");
    expect(s.mainHash).toBe("#/");
  });

  it("pin: Browser bleibt eigenes Fenster, die Session bleibt Hauptfenster", () => {
    let s = pin(at("#/sessions/abc"), "#/sessions/abc/browser", "w1", 1);
    expect(s.windows.map((w) => w.hash)).toEqual(["#/sessions/abc/browser"]);
    expect(s.active).toBe("w1");
    expect(s.mainHash).toBe("#/sessions/abc");
    s = followHash(s, "#/sessions/abc");
    expect(s.active).toBeNull();
    expect(hashOf(s, "w1")).toBe("#/sessions/abc/browser");
  });

  it("pin: dieselbe Ansicht ein zweites Mal öffnet kein zweites Fenster", () => {
    let s = pin(at("#/sessions/abc"), "#/sessions/abc", "w1", 1);
    s = pin(s, "#/sessions/abc/graph", "w2", 2);
    expect(s.windows).toHaveLength(1);
    expect(s.windows[0]).toMatchObject({ id: "w1", hash: "#/sessions/abc/graph" });
  });

  it(`pin: höchstens ${MAX_WINDOWS} Fenster — das älteste weicht`, () => {
    let s = emptyWindows();
    for (let i = 0; i < MAX_WINDOWS + 2; i++) s = pin(s, `#/sessions/s${i}`, `w${i}`, i);
    expect(s.windows).toHaveLength(MAX_WINDOWS);
    expect(s.windows[0]!.id).toBe("w2");
    expect(s.active).toBe(`w${MAX_WINDOWS + 1}`);
  });

  it("followHash: Reiterwechsel bleibt im Fenster, fremde Navigation gehört dem Hauptfenster", () => {
    let s = pin(at("#/sessions/abc"), "#/sessions/abc", "w1", 1);
    s = followHash(s, "#/sessions/abc/graph");
    expect(s.active).toBe("w1");
    expect(hashOf(s, "w1")).toBe("#/sessions/abc/graph");
    s = followHash(s, "#/terminal");
    expect(s.active).toBeNull();
    expect(s.mainHash).toBe("#/terminal");
    expect(hashOf(s, "w1")).toBe("#/sessions/abc/graph");
  });

  it("followHash: Link auf eine abgelegte Ansicht springt in ihr Fenster", () => {
    let s = pin(at("#/swarms?swarm=s1"), "#/swarms?swarm=s1", "w1", 1);
    s = followHash(s, "#/");
    expect(s.active).toBeNull();
    s = followHash(s, "#/swarms?swarm=s1");
    expect(s.active).toBe("w1");
  });

  it("neighbour: Hauptfenster zuerst, kein Umlauf an den Enden", () => {
    let s = pin(at("#/sessions/a"), "#/sessions/a", "w1", 1);
    s = pin({ ...s, active: null }, "#/terminal", "w2", 2);
    expect(neighbour({ ...s, active: null }, 1)).toBe("w1");
    expect(neighbour({ ...s, active: null }, -1)).toBeUndefined();
    expect(neighbour({ ...s, active: "w2" }, 1)).toBeUndefined();
    expect(neighbour({ ...s, active: "w2" }, -1)).toBe("w1");
    expect(neighbour(emptyWindows(), 1)).toBeUndefined();
  });

  it("close: aktives Fenster zu → Nachbar links, sonst Hauptfenster; closeAll leert", () => {
    let s = pin(at("#/sessions/a"), "#/sessions/a", "w1", 1);
    s = pin({ ...s, active: null }, "#/terminal", "w2", 2);
    expect(close(s, "w2").active).toBe("w1");
    expect(close({ ...s, active: "w1" }, "w1").active).toBeNull();
    expect(close(s, "nope")).toBe(s);
    expect(closeAll(s)).toMatchObject({ windows: [], active: null });
  });

  it("parseWindows: kaputter oder fremder Speicher ergibt nie ein leeres Fenster", () => {
    expect(parseWindows(null)).toEqual(emptyWindows());
    expect(parseWindows("{kaputt")).toEqual(emptyWindows());
    const s = parseWindows(JSON.stringify({ windows: [{ id: "a", hash: "#/terminal", openedAt: 1 }, { id: "b", hash: "javascript:x", openedAt: 2 }, null], active: "b", mainHash: "http://x" }));
    expect(s.windows.map((w) => w.id)).toEqual(["a"]);
    expect(s.active).toBeNull();
    expect(s.mainHash).toBe("#/");
  });
});
