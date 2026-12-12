import { resolve } from "node:path";
import { darkFactoryIo } from "./io-defaults.ts";
import type { DarkConfigSchema, DarkFactoryConfig, DarkFactoryIo } from "./ports.ts";

export type DarkSettings = { ok: true; config: DarkFactoryConfig } | { ok: false; reason: string };

/**
 * ADR-0129 §4: der Abschnitt `darkFactory` frisch aus der Hub-Config — damit
 * greift der Not-Aus ohne Neustart. Alles Unlesbare heißt aus.
 */
export function readDarkSettings(configPath: string, schema: DarkConfigSchema, io: DarkFactoryIo = darkFactoryIo()): DarkSettings {
  let raw: unknown;
  try {
    raw = JSON.parse(io.readFileSyncUtf8(configPath));
  } catch (err) {
    return { ok: false, reason: `Hub-Config nicht lesbar (${err instanceof SyntaxError ? "kein gültiges JSON" : "Datei fehlt oder gesperrt"})` };
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return { ok: false, reason: "Hub-Config ist kein Objekt" };
  const parsed = schema.safeParse((raw as { darkFactory?: unknown }).darkFactory ?? {});
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return { ok: false, reason: `darkFactory ungültig: ${[first?.path.join("."), first?.message].filter(Boolean).join(" ")}`.slice(0, 200) };
  }
  return { ok: true, config: parsed.data };
}

/** Derselbe Ordner unter anderem Namen (Symlink, Schrägstrich) ist dasselbe Projekt. */
export function canonicalProject(path: string, io: DarkFactoryIo = darkFactoryIo()): string {
  try {
    return io.realpathSync(resolve(path));
  } catch {
    return resolve(path);
  }
}
