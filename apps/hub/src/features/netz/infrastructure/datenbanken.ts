/**
 * EPIC-P110 T110.5: Sammler für Datenbanken und Prometheus-Targets.
 * Liest Datenbank-Status und Prometheus-Targets.
 */

/** Eine Datenbank. */
export interface Datenbank {
  /** Name der Datenbank. */
  name: string;
  /** Typ der Datenbank (postgresql, mysql, sqlite, etc.). */
  typ: string;
  /** Ob die Datenbank erreichbar ist. */
  erreichbar: boolean;
  /** Größe der Datenbank in Bytes (falls verfügbar). */
  groesseBytes?: number;
  /** Anzahl der Verbindungen (falls verfügbar). */
  verbindungen?: number;
  /** Ob die Datenbank ein Backup hat. */
  backup?: boolean;
}

/** Ein Prometheus-Target. */
export interface PrometheusTarget {
  /** Name des Targets. */
  name: string;
  /** URL des Targets. */
  url: string;
  /** Ob das Target erreichbar ist. */
  erreichbar: boolean;
  /** Ob das Target gesund ist. */
  gesund: boolean;
  /** Letzte Fehlermeldung (falls nicht erreichbar). */
  fehler?: string;
}

/**
 * Port für den Zugriff auf Datenbank-Informationen.
 */
export interface DatenbankPort {
  /** Liest die Datenbanken eines Hosts. */
  lese(host: string): Promise<readonly Datenbank[]>;
}

/**
 * Port für den Zugriff auf Prometheus-Targets.
 */
export interface PrometheusPort {
  /** Liest die Prometheus-Targets. */
  lese(): Promise<readonly PrometheusTarget[]>;
}

/**
 * Parst die Ausgabe von `pg_isready` (PostgreSQL).
 */
export function parsePgIsready(ausgabe: string): boolean {
  return ausgabe.includes("accepting connections");
}

/**
 * Parst die Ausgabe von `mysqladmin ping`.
 */
export function parseMysqlAdminPing(ausgabe: string): boolean {
  return ausgabe.includes("mysqld is alive");
}

/**
 * Prüft, ob eine SQLite-Datenbank existiert und lesbar ist.
 */
export function pruefeSqlite(_pfad: string): boolean {
  // TODO: Implementierung
  return false;
}

/**
 * Liest die Größe einer PostgreSQL-Datenbank.
 */
export async function liesPgGroesse(_port: DatenbankPort, _name: string): Promise<number | null> {
  // TODO: Implementierung
  return null;
}

/**
 * Liest die Anzahl der Verbindungen zu einer PostgreSQL-Datenbank.
 */
export async function liesPgVerbindungen(_port: DatenbankPort, _name: string): Promise<number | null> {
  // TODO: Implementierung
  return null;
}

/**
 * Erstellt einen Datenbank-Sammler.
 */
export function createDatenbankSammler(port: DatenbankPort) {
  return {
    async sammle(host: string): Promise<readonly Datenbank[]> {
      return port.lese(host);
    },
  };
}

/**
 * Erstellt einen Prometheus-Sammler.
 */
export function createPrometheusSammler(port: PrometheusPort) {
  return {
    async sammle(): Promise<readonly PrometheusTarget[]> {
      return port.lese();
    },
  };
}