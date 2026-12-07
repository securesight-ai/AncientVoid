/**
 * EPIC-P106 T106.74: das Labeln läuft als Hintergrund durch die Modell-Pforte
 * (BUG-0272) — es wartet hinter laufenden Zügen, statt sie im KV zu verdrängen.
 * Die Pforte selbst bleibt in `modules/inference`; das Feature kennt nur das,
 * was es braucht, und bekommt die Instanz über die Composition (Weg B1).
 */
interface ModellPforteGesuch {
  readonly endpoint: string;
  readonly inhaber: string;
  readonly warum: string;
  /** Erwartete Prompt-Größe; null = unbekannt (dann kein Budget-Block). */
  readonly promptToken: number | null;
  readonly maxToken: number | null;
}

export interface ModellPforte {
  /** Zu welchem Pforten-Eintrag ein Modell/eine URL gehört (null = ungeöffnet). */
  schluessel(endpoint: string): string | null;
  /** Lässt `fn` nur auf einem freien Platz laufen; lehnt sichtbar ab, sonst nie. */
  durchlassen<T>(gesuch: ModellPforteGesuch & { priorität: "hintergrund" }, fn: () => Promise<T>): Promise<T>;
}
