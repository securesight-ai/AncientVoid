// ADR-0146 (Regel 7): Spiegel der Plattform-Form — das Feature importiert nicht nach `core`,
// die Komposition reicht die echte Implementierung durch dieselbe Form ins Feature.

/** Minimale DB-Oberfläche (HubDatabase-kompatibel). */
export interface MediaDb {
  prepare(sql: string): {
    get(...params: unknown[]): unknown;
    all(...params: unknown[]): unknown;
    run(...params: unknown[]): { changes: number | bigint };
  };
  exec(sql: string): void;
}

interface MediaPforteGesuch {
  readonly endpoint: string;
  readonly inhaber: string;
  readonly warum: string;
  /** Erwartete Prompt-Größe; null = unbekannt (dann kein Budget-Block). */
  readonly promptToken: number | null;
  readonly maxToken: number | null;
}

/** Minimale Pforten-Oberfläche (inference/pforte-kompatibel, Muster: gatekeeper/ports). */
export interface MediaPforte {
  /** Zu welchem Pforten-Eintrag ein Modell/eine URL gehört (null = ungeöffnet). */
  schluessel(endpoint: string): string | null;
  /** Lässt `fn` nur auf einem freien Platz laufen; lehnt sichtbar ab, sonst nie. */
  durchlassen<T>(gesuch: MediaPforteGesuch & { priorität: "hintergrund" }, fn: () => Promise<T>): Promise<T>;
}

/** Minimale Einstellungs-Oberfläche (SettingsStore-kompatibel). */
export interface MediaSettings {
  gemini(): { apiKey: string; model: string } | undefined;
}

/** Doppelgang aus inference/pforte (Regel 7: kopieren statt `core`-Import): Hintergrundanfrage durch die Pforte. */
export function hintergrundAnfrage<T>(
  pforte: MediaPforte | undefined,
  modell: string | undefined,
  url: string,
  inhaber: string,
  warum: string,
  fn: () => Promise<T>,
): Promise<T> {
  if (!pforte) return fn();
  const endpoint = modell != null && pforte.schluessel(modell) != null ? modell : url;
  return pforte.durchlassen({ endpoint, inhaber, priorität: "hintergrund", warum, promptToken: null, maxToken: null }, fn);
}
