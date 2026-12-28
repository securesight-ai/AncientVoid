/**
 * EPIC-P110 T110.6: datenorte.yaml-Format und Build aus Vault-SSOT.
 * Liest und schreibt die datenorte.yaml-Datei.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml, stringify as stringifyYaml } from "yaml";

/** Ein Datenort. */
export interface Datenort {
  /** ID des Datenorts. */
  id: string;
  /** Pfad zum Datenort. */
  pfad: string;
  /** Typ des Datenorts (backup, vault, etc.). */
  typ: string;
  /** Ob der Datenort erreichbar ist. */
  erreichbar: boolean;
  /** Letzte Prüfung. */
  letztePruefung: string | null;
}

/**
 * Port für den Zugriff auf den Vault (SSOT).
 */
export interface VaultPort {
  /** Liest eine Datei aus dem Vault. */
  lies(dateipfad: string): Promise<string | null>;
  /** Schreibt eine Datei in das Vault. */
  schreibe(dateipfad: string, inhalt: string): Promise<void>;
}

/**
 * Liest die datenorte.yaml-Datei.
 */
export function liesDatenorteYaml(pfad: string): readonly Datenort[] {
  if (!existsSync(pfad)) {
    return [];
  }

  const inhalt = readFileSync(pfad, "utf8");
  const daten = parseYaml(inhalt) as { datenorte?: Array<Record<string, unknown>> };

  if (!daten.datenorte || !Array.isArray(daten.datenorte)) {
    return [];
  }

  return daten.datenorte.map((ort) => ({
    id: String(ort.id ?? ""),
    pfad: String(ort.pfad ?? ""),
    typ: String(ort.typ ?? ""),
    erreichbar: Boolean(ort.erreichbar ?? false),
    letztePruefung: ort.letztePruefung ? String(ort.letztePruefung) : null,
  }));
}

/**
 * Schreibt die datenorte.yaml-Datei.
 */
export function schreibeDatenorteYaml(pfad: string, datenorte: readonly Datenort[]): void {
  const daten = {
    datenorte: datenorte.map((ort) => ({
      id: ort.id,
      pfad: ort.pfad,
      typ: ort.typ,
      erreichbar: ort.erreichbar,
      letztePruefung: ort.letztePruefung,
    })),
  };

  const inhalt = stringifyYaml(daten, { indent: 2 });
  writeFileSync(pfad, inhalt, "utf8");
}

/**
 * Erstellt einen Datenorte-Sammler.
 */
export function createDatenorteSammler(vaultPort: VaultPort, pfad: string) {
  return {
    async sammle(): Promise<readonly Datenort[]> {
      // Versuche, die Datei aus dem Vault zu lesen
      const inhalt = await vaultPort.lies(join("50_journal", "netz", "datenorte.yaml"));
      if (inhalt) {
        const daten = parseYaml(inhalt) as { datenorte?: Array<Record<string, unknown>> };
        if (daten.datenorte && Array.isArray(daten.datenorte)) {
          return daten.datenorte.map((ort) => ({
            id: String(ort.id ?? ""),
            pfad: String(ort.pfad ?? ""),
            typ: String(ort.typ ?? ""),
            erreichbar: Boolean(ort.erreichbar ?? false),
            letztePruefung: ort.letztePruefung ? String(ort.letztePruefung) : null,
          }));
        }
      }

      // Fallback: lokale Datei lesen
      return liesDatenorteYaml(pfad);
    },

    async schreibe(datenorte: readonly Datenort[]): Promise<void> {
      const daten = {
        datenorte: datenorte.map((ort) => ({
          id: ort.id,
          pfad: ort.pfad,
          typ: ort.typ,
          erreichbar: ort.erreichbar,
          letztePruefung: ort.letztePruefung,
        })),
      };

      const inhalt = stringifyYaml(daten, { indent: 2 });
      await vaultPort.schreibe(join("50_journal", "netz", "datenorte.yaml"), inhalt);
    },
  };
}