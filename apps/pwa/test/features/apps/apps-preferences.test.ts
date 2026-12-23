import { describe, expect, it } from "vitest";
import { moveEntry, sameTarget, upsertEntry } from "../../../src/features/apps/domain/entries.ts";
import type { ExternalAppEntry } from "../../../src/features/apps/domain/types.ts";
import { APPS_KEY, createAppsStorage } from "../../../src/features/apps/infrastructure/apps-storage.ts";
import { parseApps, serializeApps } from "../../../src/features/apps/domain/parse.ts";

/** EPIC-P115 T115.2: Geräteliste der Apps in localStorage — ungültige Einträge, Speicherfehler, fremde Fenster. */
const ICONS = ["browser", "code"];
const link = (name: string, url = "https://a.example/"): ExternalAppEntry => ({
  id: crypto.randomUUID(), name, icon: "browser", visible: true, kind: "external", url,
});
const document = (entries: unknown[]) => JSON.stringify({ version: 1, entries });

function fakeStorage(initial: string | null = null) {
  const data = new Map<string, string>();
  if (initial !== null) data.set(APPS_KEY, initial);
  const listeners = new Set<(key: string | null) => void>();
  let writeError: Error | null = null;
  let readError: Error | null = null;
  const storage = createAppsStorage({
    icons: ICONS,
    read: () => {
      if (readError) throw readError;
      return data.get(APPS_KEY) ?? null;
    },
    write: (raw) => {
      if (writeError) throw writeError;
      data.set(APPS_KEY, raw);
    },
    watch: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  });
  return {
    data, storage, listeners,
    failWrite: (error: Error) => { writeError = error; },
    failRead: (error: Error) => { readError = error; },
    raw: () => data.get(APPS_KEY) ?? null,
  };
}

describe("parseApps (EPIC-P115)", () => {
  it("fehlender Schlüssel ergibt eine leere Liste ohne Meldung", () => {
    expect(parseApps(null, { icons: ICONS })).toEqual({ status: "ok", entries: [], defects: [], notices: [] });
  });

  it("beschädigte Einträge werden einzeln übersprungen und gemeldet, die übrigen bleiben in Reihenfolge", () => {
    const first = link("Alpha");
    const last = link("Omega");
    const raw = document([
      first,
      { ...link(""), name: "   " },
      { ...link("Intern"), kind: "internal" },
      { ...link("Altes Symbol"), icon: "gibt-es-nicht" },
      { ...link("Ohne Adresse"), url: "javascript:alert(1)" },
      { ...link("Klon"), id: first.id },
      last,
    ]);
    const result = parseApps(raw, { icons: ICONS });
    expect(result.status).toBe("ok");
    expect(result.entries.map((entry) => entry.name)).toEqual(["Alpha", "Altes Symbol", "Omega"]);
    expect(result.defects).toEqual([
      { index: 1, reason: "name" },
      { index: 2, reason: "kind" },
      { index: 4, reason: "url" },
      { index: 5, reason: "duplicate" },
    ]);
    expect(result.notices).toEqual([{ index: 3, reason: "icon" }]);
    expect(result.entries[1]?.icon).toBe("browser");
  });

  it("ein Eintrag mit Feldern zweier Varianten ist beschädigt", () => {
    const mixed = { ...link("Gemischt"), vault: "Mein Team" };
    expect(parseApps(document([mixed]), { icons: ICONS }).defects).toEqual([{ index: 0, reason: "field" }]);
  });

  it("kaputtes JSON und die falsche Form melden invalid", () => {
    expect(parseApps("{kaputt", { icons: ICONS }).status).toBe("invalid");
    expect(parseApps("[1,2]", { icons: ICONS }).status).toBe("invalid");
    expect(parseApps(JSON.stringify({ version: 1, entries: "keine Liste" }), { icons: ICONS }).status).toBe("invalid");
  });

  it("eine unbekannte Version gilt als unverändert zu lassen", () => {
    expect(parseApps(JSON.stringify({ version: 2, entries: [] }), { icons: ICONS })).toEqual({ status: "unsupported", entries: [], defects: [], notices: [] });
  });

  it("serializeApps schreibt {version:1, entries} und lehnt Ungültiges ab", () => {
    const entry = link("Alpha");
    expect(JSON.parse(serializeApps([entry], { icons: ICONS }) ?? "null")).toEqual({ version: 1, entries: [entry] });
    expect(serializeApps([{ ...entry, name: "  " }], { icons: ICONS })).toBeNull();
    // Wie beim Lesen: ein unbekanntes Symbol wird ersetzt, nicht verworfen.
    const replaced = JSON.parse(serializeApps([{ ...entry, icon: "gibt-es-nicht" }], { icons: ICONS }) ?? "null");
    expect(replaced.entries[0]).toMatchObject({ name: "Alpha", icon: "browser" });
  });
});

describe("Liste ändern (EPIC-P115)", () => {
  it("moveEntry tauscht mit dem Nachbarn und lässt die Liste am Rand in Ruhe", () => {
    expect(moveEntry(["a", "b", "c"], 1, -1)).toEqual(["b", "a", "c"]);
    expect(moveEntry(["a", "b", "c"], 2, 1)).toEqual(["a", "b", "c"]);
    expect(moveEntry(["a", "b", "c"], 0, -1)).toEqual(["a", "b", "c"]);
    expect(moveEntry(["a", "b", "c"], 5, 1)).toEqual(["a", "b", "c"]);
  });

  it("upsertEntry ersetzt an der alten Stelle oder hängt an", () => {
    const alpha = link("Alpha");
    const beta = link("Beta");
    expect(upsertEntry([alpha, beta], { ...alpha, visible: false })).toEqual([{ ...alpha, visible: false }, beta]);
    expect(upsertEntry([alpha], beta)).toEqual([alpha, beta]);
  });

  it("sameTarget: gleiche Variante und Adresse; Name und Sichtbarkeit zählen nicht", () => {
    const alpha = link("Alpha");
    expect(sameTarget(alpha, { ...alpha, name: "Anders", visible: false })).toBe(true);
    expect(sameTarget(alpha, { ...alpha, url: "https://b.example/" })).toBe(false);
    expect(sameTarget(alpha, { ...alpha, kind: "embed", template: "excalidraw", url: alpha.url })).toBe(false);
  });
});

describe("createAppsStorage (EPIC-P115)", () => {
  it("Speichern legt das Dokument unter ancientvoid.apps.v1 ab, Lesen gibt es in Reihenfolge zurück", () => {
    const f = fakeStorage();
    const a = link("Alpha");
    const b = link("Beta", "https://b.example/");
    expect(f.storage.save([a, b])).toEqual({ ok: true });
    expect(f.raw()).toBe(document([a, b]));
    expect(f.storage.load()).toEqual({ status: "ok", entries: [a, b], defects: [], notices: [] });
  });

  it("bei Schreibfehler bleibt der letzte gespeicherte Stand aktiv", () => {
    const f = fakeStorage(document([link("Alpha"), link("Beta")]));
    const before = f.raw();
    let called = 0;
    f.storage.subscribe(() => { called++; });
    f.failWrite(new Error("QuotaExceededError"));
    expect(f.storage.save([link("Neu")])).toEqual({ ok: false, reason: "write" });
    expect(f.raw()).toBe(before);
    expect(f.storage.load().entries).toHaveLength(2);
    expect(called, "nichts hat sich geändert, niemand wird gerufen").toBe(0);
  });

  it("ungültige Einträge werden nicht gespeichert", () => {
    const before = document([link("Alpha")]);
    const f = fakeStorage(before);
    expect(f.storage.save([link("   ")])).toEqual({ ok: false, reason: "invalid" });
    expect(f.raw()).toBe(before);
  });

  it("unbekannte Version bleibt unverändert: kein Speichern, kein Zurücksetzen", () => {
    const raw = JSON.stringify({ version: 7, entries: [{ egal: true }] });
    const f = fakeStorage(raw);
    expect(f.storage.load().status).toBe("unsupported");
    expect(f.storage.save([])).toEqual({ ok: false, reason: "unsupported" });
    expect(f.storage.reset()).toEqual({ ok: false, reason: "unsupported" });
    expect(f.raw()).toBe(raw);
  });

  it("kaputtes Dokument: Speichern geht nicht, Zurücksetzen schreibt eine leere Liste", () => {
    const f = fakeStorage("{kaputt");
    expect(f.storage.load()).toEqual({ status: "invalid", entries: [], defects: [], notices: [] });
    expect(f.storage.save([link("Alpha")])).toEqual({ ok: false, reason: "invalid" });
    expect(f.storage.reset()).toEqual({ ok: true });
    expect(f.raw()).toBe(document([]));
  });

  it("unlesbarer Speicher meldet unavailable und nimmt nichts an", () => {
    const f = fakeStorage();
    f.failRead(new Error("SecurityError"));
    expect(f.storage.load().status).toBe("unavailable");
    expect(f.storage.save([link("Alpha")])).toEqual({ ok: false, reason: "unavailable" });
    expect(f.storage.reset()).toEqual({ ok: false, reason: "unavailable" });
  });

  it("ein anderes Fenster ändert den Schlüssel: Abonnenten werden gerufen, bei fremden Schlüsseln nicht", () => {
    const f = fakeStorage();
    const seen: string[] = [];
    const off = f.storage.subscribe(() => { seen.push("gerufen"); });
    for (const listener of f.listeners) listener("ancientvoid.theme");
    expect(seen).toEqual([]);
    for (const listener of f.listeners) listener(APPS_KEY);
    for (const listener of f.listeners) listener(null);
    expect(seen).toEqual(["gerufen", "gerufen"]);
    off();
    seen.length = 0;
    for (const listener of f.listeners) listener(APPS_KEY);
    expect(seen, "nach Abbestellen ruft niemand mehr").toEqual([]);
  });

  it("Speichern im selben Fenster meldet den neuen Stand ohne Speicherereignis", () => {
    const f = fakeStorage();
    let loads = 0;
    f.storage.subscribe(() => { loads++; });
    expect(f.storage.save([link("Alpha")])).toEqual({ ok: true });
    expect(loads).toBe(1);
    expect(f.storage.reset()).toEqual({ ok: true });
    expect(loads).toBe(2);
  });
});
