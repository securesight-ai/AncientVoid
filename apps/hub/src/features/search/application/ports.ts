// ADR-0146 (Regel 7): Spiegel der Plattform-Form — das Feature importiert nicht nach `core`,
// die Komposition reicht die echte Implementierung durch dieselbe Form ins Feature.

/** Minimale DB-Oberfläche (HubDatabase-kompatibel). */
export interface SearchDb {
  prepare(sql: string): {
    get(...params: unknown[]): unknown;
    all(...params: unknown[]): unknown;
    run(...params: unknown[]): { changes: number | bigint };
  };
  exec(sql: string): void;
}
