import type { NetzDiensteReport, NetzDatenorteReport, NetzKlasse, NetzStateReport, NetzTraeumeReport, NetzTraumReport } from "@ancientvoid/contracts";

/** Port: die Les-Routen des Netz-Cockpits (ADR-0154, ADR-0173) — immer der eigene Hub. */
export interface NetzApi {
  zustand(): Promise<NetzStateReport>;
  dienste(): Promise<NetzDiensteReport>;
  /** `klasse` null = alle; die Route ist Menschenfläche (Agenten-Token lesen 403). */
  datenorte(klasse: NetzKlasse | null): Promise<NetzDatenorteReport>;
  /** Die Befunde des Prüflaufs und das Protokoll der Traumläufe — beides Menschenfläche. */
  traum(): Promise<NetzTraumReport>;
  traeume(): Promise<NetzTraeumeReport>;
}

/** Was die Seite im Browser behält — der Filter über die Reiter (P66). Ablage ist Komfort, nie Pflicht. */
export interface NetzStore {
  read(key: string): string | null;
  write(key: string, value: string): void;
}
