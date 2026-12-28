import { randomBytes } from "node:crypto";
import { DISPLAY_ANSWER_CAPABILITY, KIOSK_COMPANION_CAPABILITY, TOKEN_CAPABILITIES, actorKind } from "@ancientvoid/contracts";
import type { IdentityDb } from "../application/ports.ts";
import type { IssuedToken, TokenServiceApi } from "../application/api.ts";
import { hashToken } from "../application/token-hash.ts";

function readCapabilities(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((c): c is string => typeof c === "string") : [];
  } catch {
    // Unlesbar = keine Fähigkeit: nie mehr Rechte aus kaputten Daten.
    return [];
  }
}

/** Genauigkeit von `last_used_at`. */
const LAST_USED_EVERY_MS = 60_000;

/** SQLITE_BUSY (errcode 5, „database is locked“): eine andere Verbindung hält die Schreibsperre. */
function istSperrkonflikt(err: unknown): boolean {
  return typeof err === "object" && err !== null && "errcode" in err && err.errcode === 5;
}

/**
 * EPIC-P106 T106.42: der Datenbankzugriff ist ein Hafen (siehe `application/ports.ts`). Der frühere
 * `get database()` ist weg: die Composition besitzt die eine Hub-Datenbank und reicht sie weiter
 * (Weg B1 — fleet teilt sich denselben Zugriff, kein Zweitexemplar).
 */
export class TokenService implements TokenServiceApi {
  private readonly db: IdentityDb;

  constructor(db: IdentityDb) {
    this.db = db;
  }

  /** Issue a new device token. The plaintext is returned exactly once. */
  issue(label: string, capabilities: readonly string[] = []): IssuedToken {
    // ADR-0066: Fähigkeiten sind eine geschlossene Liste und an den Akteur gebunden.
    for (const c of capabilities) {
      if (!TOKEN_CAPABILITIES.includes(c)) throw new Error(`unknown token capability: ${c}`);
    }
    if (capabilities.includes(KIOSK_COMPANION_CAPABILITY) && actorKind(label) !== "companion") {
      throw new Error(`${KIOSK_COMPANION_CAPABILITY} is only valid for companion tokens`);
    }
    if (capabilities.includes(DISPLAY_ANSWER_CAPABILITY) && actorKind(label) !== "display") {
      throw new Error(`${DISPLAY_ANSWER_CAPABILITY} is only valid for display tokens`);
    }
    // EPIC-P62 T62.2: erkennbares Präfix — ein geleaktes Device-Token ist in
    // Text und Screenshot-OCR deterministisch findbar (check:media). Präfix
    // ist Teil des Plaintext; gespeichert bleibt wie bisher nur der sha256.
    const token = `avt_${randomBytes(24).toString("base64url")}`;
    this.db
      .prepare("INSERT INTO device_tokens (token_hash, label, created_at, capabilities) VALUES (?, ?, ?, ?)")
      .run(hashToken(token), label, new Date().toISOString(), capabilities.length > 0 ? JSON.stringify([...new Set(capabilities)]) : null);
    return { token, label };
  }

  /** When this process last wrote `last_used_at`, per token hash. */
  private readonly lastTouch = new Map<string, number>();

  /** Constant-time-ish verification; records last_used_at, at most once per LAST_USED_EVERY_MS. */
  verify(token: string): boolean {
    const row = this.db
      .prepare("SELECT token_hash FROM device_tokens WHERE token_hash = ?")
      .get(hashToken(token)) as { token_hash: string } | undefined;
    if (!row) return false;
    // Jeder Schreibzugriff wartet auf fsync und hält den Hauptthread an; angezeigt wird nur „gemeldet vor …“ (sim/P0017).
    const now = Date.now();
    if (now - (this.lastTouch.get(row.token_hash) ?? 0) < LAST_USED_EVERY_MS) return true;
    try {
      this.db
        .prepare("UPDATE device_tokens SET last_used_at = ? WHERE token_hash = ?")
        .run(new Date(now).toISOString(), row.token_hash);
      this.lastTouch.set(row.token_hash, now);
    } catch (err) {
      // BUG-0389: last_used_at ist Telemetrie — ein fremder Schreiber (hubctl token … --db) darf die Prüfung nicht kosten.
      if (!istSperrkonflikt(err)) throw err;
    }
    return true;
  }

  /** Revocation check without retaining the raw token or updating last_used_at. */
  hasHash(hash: string): boolean {
    return this.db.prepare("SELECT 1 FROM device_tokens WHERE token_hash = ?").get(hash) !== undefined;
  }

  /** T2.4: like `verify()`, but returns the matched token's label instead
   * of a bare boolean — used to attribute an approval decision to a real
   * device (`ApprovalRequest.decidedByLabel`) without ever persisting the
   * raw token itself. */
  identify(token: string): { label: string; capabilities: string[] } | null {
    const row = this.db
      .prepare("SELECT label, capabilities FROM device_tokens WHERE token_hash = ?")
      .get(hashToken(token)) as { label: string; capabilities: string | null } | undefined;
    return row ? { label: row.label, capabilities: readCapabilities(row.capabilities) } : null;
  }

  list(): { label: string; createdAt: string; lastUsedAt: string | null; capabilities: string[] }[] {
    const rows = this.db
      .prepare("SELECT label, created_at, last_used_at, capabilities FROM device_tokens ORDER BY created_at")
      .all() as unknown as { label: string; created_at: string; last_used_at: string | null; capabilities: string | null }[];
    // Spaltennamen mappen, nicht nur casten — sonst ist lastUsedAt immer undefined (aufgefallen am Verbindungs-Status).
    return rows.map((r) => ({ label: r.label, createdAt: r.created_at, lastUsedAt: r.last_used_at, capabilities: readCapabilities(r.capabilities) }));
  }

  revoke(label: string): number {
    const res = this.db.prepare("DELETE FROM device_tokens WHERE label = ?").run(label);
    return Number(res.changes);
  }
}
