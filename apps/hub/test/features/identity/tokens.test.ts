import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { DISPLAY_ANSWER_CAPABILITY } from "@ancientvoid/contracts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";
import { hashToken } from "../../../src/features/identity/application/token-hash.ts";

/** EPIC-P43 T43.10 (ADR-0066): Fähigkeiten hängen am einzelnen Token, Standard aus. */
describe("token capabilities (ADR-0066)", () => {
  it("a token has no capabilities unless they were given at issue", () => {
    const tokens = new TokenService(new HubDatabase(":memory:"));
    const plain = tokens.issue("display:nyx").token;
    const able = tokens.issue("display:kiosk", [DISPLAY_ANSWER_CAPABILITY]).token;
    expect(tokens.identify(plain)).toEqual({ label: "display:nyx", capabilities: [] });
    expect(tokens.identify(able)).toEqual({ label: "display:kiosk", capabilities: [DISPLAY_ANSWER_CAPABILITY] });
    expect(tokens.list().find((t) => t.label === "display:kiosk")?.capabilities).toEqual([DISPLAY_ANSWER_CAPABILITY]);
  });

  it("refuses the answer capability for anything but a display, and unknown capabilities", () => {
    const tokens = new TokenService(new HubDatabase(":memory:"));
    expect(() => tokens.issue("pixel", [DISPLAY_ANSWER_CAPABILITY])).toThrow(/only valid for display/);
    expect(() => tokens.issue("agent:mcp", [DISPLAY_ANSWER_CAPABILITY])).toThrow(/only valid for display/);
    expect(() => tokens.issue("display:nyx", ["approvals.everything"])).toThrow(/unknown token capability/);
    expect(tokens.list()).toHaveLength(0);
  });

  it("unreadable stored capabilities mean none — never more rights from broken data", () => {
    const db = new HubDatabase(":memory:");
    const tokens = new TokenService(db);
    const t = tokens.issue("display:nyx", [DISPLAY_ANSWER_CAPABILITY]).token;
    db.prepare("UPDATE device_tokens SET capabilities = ?").run("{kaputt");
    expect(tokens.identify(t)?.capabilities).toEqual([]);
  });
});

/** BUG-0389: `verify` schreibt `last_used_at`; hält ein zweiter Prozess (hubctl token … --db) die
 * Schreibsperre, kam „database is locked“ und der Request endete mit 500. Echte Datei, zwei Verbindungen. */
describe("token verify unter fremder Schreibsperre (BUG-0389)", () => {
  it("entscheidet aus dem SELECT, wirft nicht, und schreibt nach dem Freigeben wieder", () => {
    const dir = mkdtempSync(join(tmpdir(), "av-bug-0389-"));
    const pfad = join(dir, "hub.db");
    const hub = new HubDatabase(pfad);
    const fremd = new DatabaseSync(pfad);
    try {
      const tokens = new TokenService(hub);
      const { token } = tokens.issue("pixel");
      fremd.exec("BEGIN IMMEDIATE");

      expect(tokens.verify(token)).toBe(true);
      expect(tokens.verify("avt_unbekannt")).toBe(false);
      expect(tokens.list()[0]?.lastUsedAt).toBeNull();

      fremd.exec("ROLLBACK");
      expect(tokens.verify(token)).toBe(true);
      expect(tokens.list()[0]?.lastUsedAt).not.toBeNull();
    } finally {
      fremd.close();
      hub.close();
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });
});

/** sim/P0017: jeder Schreibzugriff wartet auf fsync — `last_used_at` nur einmal je Minute. */
describe("last_used_at wird höchstens einmal je Minute geschrieben", () => {
  it("lässt den Wert innerhalb der Minute stehen und zieht ihn danach nach", () => {
    vi.useFakeTimers({ now: Date.parse("2026-01-01T10:00:00Z"), toFake: ["Date"] });
    try {
      const tokens = new TokenService(new HubDatabase(":memory:"));
      const { token } = tokens.issue("pixel");
      const used = () => tokens.list()[0]?.lastUsedAt;

      tokens.verify(token);
      vi.setSystemTime(Date.parse("2026-01-01T10:00:59Z"));
      expect(tokens.verify(token)).toBe(true);
      expect(used()).toBe("2026-01-01T10:00:00.000Z");

      vi.setSystemTime(Date.parse("2026-01-01T10:01:00Z"));
      tokens.verify(token);
      expect(used()).toBe("2026-01-01T10:01:00.000Z");
    } finally {
      vi.useRealTimers();
    }
  });

  it("weist ein widerrufenes Token auch innerhalb der Minute ab", () => {
    const tokens = new TokenService(new HubDatabase(":memory:"));
    const { token } = tokens.issue("pixel");
    tokens.verify(token);
    tokens.revoke("pixel");
    expect(tokens.verify(token)).toBe(false);
  });
});

/** EPIC-P62 T62.2: Device-Tokens tragen das erkennbare Präfix `avt_` — ein
 * Leak ist in Text und Screenshot-OCR deterministisch findbar (check:media).
 * Gespeichert bleibt weiter nur der sha256; Alt-Tokens ohne Präfix gelten
 * unverändert (verify/identify hashen den Plaintext wie zuvor). */
describe("token prefix (EPIC-P62 T62.2)", () => {
  it("issue() vergibt das avt_-Präfix; verify/identify laufen über den vollen Plaintext", () => {
    const tokens = new TokenService(new HubDatabase(":memory:"));
    const { token, label } = tokens.issue("pixel");
    expect(token.startsWith("avt_")).toBe(true);
    expect(token.length).toBeGreaterThan(30);
    expect(tokens.verify(token)).toBe(true);
    expect(tokens.identify(token)?.label).toBe(label);
    // Präfix abgeschneiden = anderes Token: Der Hash kennt keine Normalize-Regel.
    expect(tokens.verify(token.slice(4))).toBe(false);
  });

  it("Alt-Token ohne Präfix bleibt gültig (Hash-Kompatibilität)", () => {
    const db = new HubDatabase(":memory:");
    const tokens = new TokenService(db);
    const legacy = "ohnepraefix-abc123";
    db.prepare("INSERT INTO device_tokens (token_hash, label, created_at) VALUES (?, ?, ?)").run(
      createHash("sha256").update(legacy).digest("hex"),
      "altgeraet",
      new Date().toISOString(),
    );
    expect(tokens.verify(legacy)).toBe(true);
    expect(tokens.identify(legacy)?.label).toBe("altgeraet");
  });
});

/** Aus `packages/core/test/platform/db.test.ts` herübergezogen (T106.42): die Tabelle speichert
 *  nie den Klartext — der Kern des Token-Schutzes. */
describe("device_tokens: Speichert nur Hashes", () => {
  it("vergleicht den gespeicherten Wert mit hashToken und hält den Klartext draußen", () => {
    const db = new HubDatabase(":memory:");
    const tokens = new TokenService(db);
    const { token } = tokens.issue("phone");
    const stored = db.prepare("SELECT token_hash FROM device_tokens").all() as { token_hash: string }[];
    expect(stored[0]!.token_hash).toBe(hashToken(token));
    expect(stored[0]!.token_hash).not.toContain(token);
    db.close();
  });
});
