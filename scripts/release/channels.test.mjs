import { describe, expect, it } from "vitest";
import { emptyState, entryFromManifest, rollback, setChannel } from "./channels.mjs";
import { buildCompat, checkCompat } from "./compat.mjs";

const SHA = (c) => c.repeat(40);
const D = (c) => c.repeat(64);
const entry = (tag, c, extra = {}) => ({ tag, sha: SHA(c), version: "0.2.0", manifestSha256: D(c), dbSchemaSha256: D("d"), at: "2026-12-21T10:00:00Z", by: "t", reason: "Test", ...extra });
const green = { ok: true, problems: [], unverified: [], accepted: [] };

describe("setChannel", () => {
  it("preview braucht keine Prüfung und ist idempotent", () => {
    const a = setChannel(emptyState(), "preview", entry("main@aaaaaaaaaaaa", "a"));
    expect(a.channels.preview.current.sha).toBe(SHA("a"));
    expect(setChannel(a, "preview", entry("main@aaaaaaaaaaaa", "a"))).toBe(a);
  });
  it("prüft Kanal, Tag-Form, Commit, Digest und Grund", () => {
    expect(() => setChannel(emptyState(), "nightly", entry("x", "a"))).toThrow(/Unbekannter Kanal/);
    expect(() => setChannel(emptyState(), "beta", entry("v1.0.0", "a"), { compat: green })).toThrow(/rc\.N/);
    expect(() => setChannel(emptyState(), "stable", entry("v1.0.0-rc.1", "a"), { compat: green })).toThrow(/Freigabe-Tag/);
    expect(() => setChannel(emptyState(), "preview", { ...entry("main@aaaaaaaaaaaa", "a"), sha: "zz" })).toThrow(/Commit/);
    expect(() => setChannel(emptyState(), "preview", { ...entry("main@aaaaaaaaaaaa", "a"), reason: "" })).toThrow(/Grund/);
  });
  it("beta und stable wechseln ohne grüne Prüfung nie (AC-P116-6)", () => {
    expect(() => setChannel(emptyState(), "beta", entry("v1.0.0-rc.1", "a"))).toThrow(/Verträglichkeitsprüfung/);
    expect(() => setChannel(emptyState(), "beta", entry("v1.0.0-rc.1", "a"), { compat: { ok: false, problems: ["Echoes: Tour-Protokoll 2"], unverified: [], accepted: [] } })).toThrow(/Tour-Protokoll 2/);
    expect(() => setChannel(emptyState(), "beta", entry("v1.0.0-rc.1", "a"), { compat: { ok: true, problems: [], unverified: ["echoes"], accepted: [] } })).toThrow(/Nicht geprüft: echoes/);
  });
  it("stable befördert nur den Digest, der als rc in beta lief — kein Neubau", () => {
    let s = setChannel(emptyState(), "beta", entry("v1.0.0-rc.1", "a"), { compat: green });
    expect(() => setChannel(s, "stable", entry("v1.0.0", "b"), { compat: green })).toThrow(/lief noch nicht/);
    s = setChannel(s, "stable", entry("v1.0.0", "a"), { compat: green });
    expect(s.channels.stable.current.tag).toBe("v1.0.0");
  });
});

describe("rollback (AC-P116-7, AC-P116-12)", () => {
  const two = (db2) => {
    let s = setChannel(emptyState(), "preview", entry("main@aaaaaaaaaaaa", "a"));
    return setChannel(s, "preview", entry("main@bbbbbbbbbbbb", "b", { dbSchemaSha256: D(db2) }));
  };
  it("stellt den vorigen Stand ohne Neubau wieder her und hält den Verlauf", () => {
    const r = rollback(two("d"), "preview", { reason: "Fehler", at: "t", by: "x" });
    expect(r.channels.preview.current).toMatchObject({ tag: "main@aaaaaaaaaaaa", sha: SHA("a"), rollback: true, rolledBackFrom: "main@bbbbbbbbbbbb" });
    expect(r.channels.preview.history).toHaveLength(3);
  });
  it("ohne früheren Stand oder Grund bricht es ab", () => {
    expect(() => rollback(setChannel(emptyState(), "preview", entry("main@aaaaaaaaaaaa", "a")), "preview", { reason: "x", at: "t", by: "x" })).toThrow(/keinen früheren Stand/);
    expect(() => rollback(two("d"), "preview", { at: "t", by: "x" })).toThrow(/ohne Grund/);
  });
  it("ändert sich das DB-Schema, verlangt es die Backup-Angabe", () => {
    expect(() => rollback(two("e"), "preview", { reason: "x", at: "t", by: "x" })).toThrow(/migriert nur vorwärts/);
    const r = rollback(two("e"), "preview", { reason: "x", at: "t", by: "x", backup: "backup-2026-12-21.tar" });
    expect(r.channels.preview.current.backup).toBe("backup-2026-12-21.tar");
  });
});

describe("Manifest → Eintrag", () => {
  it("übernimmt Commit, Version, DB-Schema und hasht die Manifest-Datei", () => {
    const text = JSON.stringify({ sha: SHA("a"), version: "0.2.0", contracts: { dbSchemaSha256: D("d") } });
    const e = entryFromManifest(text, { tag: "main@aaaaaaaaaaaa", at: "t", by: "x", reason: "r" });
    expect(e).toMatchObject({ sha: SHA("a"), version: "0.2.0", dbSchemaSha256: D("d") });
    expect(e.manifestSha256).toHaveLength(64);
  });
});

describe("checkCompat (AC-P116-6)", () => {
  const candidate = { sha: SHA("a"), version: "0.2.0", tourProtocol: 1, dbSchemaSha256: D("d"), routeInventorySha256: D("r") };
  const vw = (over = {}) => ({ pin: SHA("c"), protocolVersion: 1, pinIsAncestor: true, guards: [{ file: "packages/contracts/src/a.ts", deleted: 0 }], ...over });
  it("grün, wenn Pin Vorfahre, Verträge additiv und Tour-Protokoll gleich", () => {
    expect(checkCompat({ candidate, vw: vw(), echoes: { pinCommit: SHA("e"), tourProtocol: 1 } })).toMatchObject({ ok: true, problems: [], unverified: [] });
  });
  it("rot bei verlierender Wächter-Datei, falschem Pin-Vorfahren und anderem Tour-Protokoll", () => {
    const r = checkCompat({ candidate, vw: vw({ guards: [{ file: "packages/contracts/src/a.ts", deleted: 3 }] }), echoes: { pinCommit: SHA("e"), tourProtocol: 2 } });
    expect(r.ok).toBe(false);
    expect(r.problems.join("\n")).toMatch(/verliert seit dem Pin 3 Zeile/);
    expect(r.problems.join("\n")).toMatch(/Tour-Protokoll 2, Kandidat 1/);
    expect(checkCompat({ candidate, vw: vw({ pinIsAncestor: false }), echoes: null }).problems[0]).toMatch(/kein Vorfahre/);
  });
  it("Unlesbares ist „nicht geprüft“ und nur mit ausdrücklicher Annahme akzeptiert", () => {
    expect(checkCompat({ candidate, vw: vw(), echoes: null })).toMatchObject({ ok: true, unverified: ["echoes"] });
    expect(checkCompat({ candidate, vw: vw(), echoes: null, accept: ["echoes"] })).toMatchObject({ unverified: [], accepted: ["echoes"] });
  });
  it("compat.json trägt Befund und Pins", () => {
    const result = checkCompat({ candidate, vw: vw(), echoes: { pinCommit: SHA("e"), tourProtocol: 1 } });
    expect(JSON.parse(buildCompat({ candidate, vw: vw(), echoes: { pinCommit: SHA("e"), tourProtocol: 1 }, result }))).toMatchObject({ voidwarden: { protocolVersion: 1 }, echoes: { tourProtocol: 1 }, result: { ok: true } });
  });
});
