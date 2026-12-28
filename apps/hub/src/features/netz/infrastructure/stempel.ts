/**
 * EPIC-P110 T110.4 (ADR-0154): Sammler für Backup-Stempel.
 * Liest Stempel-Dateien der Vault-Skripte, Restic-Snapshots und Dump-Daten.
 */

/**
 * Port für den Backup-Sammler: liest Stempel der letzten erfolgreichen Durchläufe.
 * Implementierung: über Datei-System-Zugriff oder SSH-Proben.
 */
export interface NetzStempelPort {
  /** Zeit in ms seit der Epoche; null = nicht gemeldet. */
  lastOk(host: string, backup: string): number | null;
}

/**
 * Stempel-Datei der Vault-Skripte: `.last-content-hash` oder `.last-head`.
 * Format: ISO 8601-Zeitstempel oder Hash.
 */
export interface VaultStempel {
  pfad: string;
  zeitMs: number | null;
}

/**
 * Restic-Snapshot: listet Snapshots eines Repos.
 * Format: JSON mit `time` (ISO 8601) und `id`.
 */
export interface ResticSnapshot {
  id: string;
  time: string;
  paths: string[];
  hostname: string;
}

/**
 * Liest einen Vault-Stempel aus einer Datei.
 * Die Datei enthält entweder einen ISO 8601-Zeitstempel oder einen Hash (dann null).
 */
export function liesVaultStempel(zeitStr: string | null): number | null {
  if (!zeitStr) return null;
  const zeit = Date.parse(zeitStr.trim());
  return Number.isNaN(zeit) ? null : zeit;
}

/**
 * Parst die Ausgabe von `restic snapshots --json`.
 * Format: JSON-Array mit Snapshots.
 */
export function parseResticSnapshots(ausgabe: string): readonly ResticSnapshot[] {
  try {
    const snapshots = JSON.parse(ausgabe);
    if (!Array.isArray(snapshots)) return [];
    return snapshots.map((s: Record<string, unknown>) => ({
      id: (s.id ?? s.short_id ?? "") as string,
      time: (s.time ?? "") as string,
      paths: (s.paths ?? []) as string[],
      hostname: (s.hostname ?? "") as string,
    }));
  } catch {
    return [];
  }
}

/**
 * Findet den letzten erfolgreichen Snapshot für einen Pfad.
 */
export function letzterSnapshot(snapshots: readonly ResticSnapshot[], pfad: string): ResticSnapshot | null {
  const passende = snapshots
    .filter((s) => s.paths.includes(pfad))
    .sort((a, b) => Date.parse(b.time) - Date.parse(a.time));
  return passende[0] ?? null;
}

/**
 * Erstellt einen Stempel-Port über eine Datei-Quelle.
 * Liest Stempel-Dateien von lokalen oder gemounteten Pfaden.
 */
export function createNetzStempelPortDatei(
  _liesDatei: (pfad: string) => Promise<string | null>,
  _basisPfad: string,
): NetzStempelPort {
  const cache = new Map<string, number | null>();

  return {
    lastOk(host: string, backup: string): number | null {
      const cacheKey = `${host}:${backup}`;
      if (cache.has(cacheKey)) return cache.get(cacheKey)!;

      // Stempel-Datei: <basisPfad>/<host>/<backup>/.last-content-hash
      // Für jetzt: Platzhalter — würde asynchron lesen
      const zeitMs = null;
      cache.set(cacheKey, zeitMs);
      return zeitMs;
    },
  };
}

/**
 * Erstellt einen Stempel-Port über eine SSH-Quelle.
 * Führt `cat <pfad>` auf dem Remote-Host aus.
 */
export function createNetzStempelPortSSH(
  _sshAusfuehren: (host: string, befehl: string) => Promise<string>,
  _basisPfad: string,
): NetzStempelPort {
  const cache = new Map<string, number | null>();

  return {
    lastOk(host: string, backup: string): number | null {
      const cacheKey = `${host}:${backup}`;
      if (cache.has(cacheKey)) return cache.get(cacheKey)!;

      // Stempel-Datei: <basisPfad>/<host>/<backup>/.last-content-hash
      // Für jetzt: Platzhalter — würde asynchron lesen
      const zeitMs = null;
      cache.set(cacheKey, zeitMs);
      return zeitMs;
    },
  };
}

/**
 * Erstellt einen Stempel-Port über Restic.
 * Führt `restic snapshots --json` aus und findet den letzten Snapshot für einen Pfad.
 */
export function createNetzStempelPortRestic(
  _sshAusfuehren: (host: string, befehl: string) => Promise<string>,
  _repo: string,
): NetzStempelPort {
  const cache = new Map<string, number | null>();

  return {
    lastOk(host: string, backup: string): number | null {
      const cacheKey = `${host}:${backup}`;
      if (cache.has(cacheKey)) return cache.get(cacheKey)!;

      // Restic-Snapshots lesen
      // Für jetzt: Platzhalter — würde asynchron lesen
      const zeitMs = null;
      cache.set(cacheKey, zeitMs);
      return zeitMs;
    },
  };
}