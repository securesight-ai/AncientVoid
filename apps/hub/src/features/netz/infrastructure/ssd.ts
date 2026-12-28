/**
 * EPIC-P110 T110.21 (ADR-0154): Sammler für SSD-Lesemuster und Lesegeschwindigkeit.
 * Erkennt große Dateien (> 10 GB), die häufig gelesen werden, und misst die Lesegeschwindigkeit.
 */
import type { NetzSSDDatei } from "@ancientvoid/contracts";

/**
 * Port für den SSD-Sammler: liest große Dateien und misst Lesegeschwindigkeit.
 */
export interface NetzSSDPort {
  /** Große Dateien eines Hosts mit Lesemuster und Geschwindigkeit. */
  ssdDateien(host: string): readonly NetzSSDDatei[] | Promise<readonly NetzSSDDatei[]>;
}

/**
 * Schwellen für die SSD-Beobachtung (EPIC-P110 §3.5).
 */
export const SSD_SCHWELLEN = {
  /** Minimale Dateigröße in Bytes (10 GB). */
  minGroesseBytes: 10 * 1024 * 1024 * 1024,
  /** Minimale Lesevorgänge pro Woche für Alarm. */
  minLesungenProWoche: 50,
  /** Degradation in Prozent für Alarm. */
  degradationProzent: 30,
  /** Takt für Refresh in Tagen. */
  refreshTaktTage: 30,
} as const;

/**
 * Parst die Ausgabe von `find <pfad> -type f -size +10G -printf '%s %A@ %p\n'`.
 * Format: `SIZE ATIME PATH`
 */
export function parseFindAusgabe(ausgabe: string): readonly { groesseBytes: number; atime: number; pfad: string }[] {
  const zeilen = ausgabe.split("\n").filter((z) => z.trim().length > 0);
  return zeilen.map((zeile) => {
    const [groesseStr = "", atimeStr = "", ...pfadTeile] = zeile.split(" ");
    const pfad = pfadTeile.join(" ");
    return {
      groesseBytes: Number.parseInt(groesseStr, 10) || 0,
      atime: Number.parseInt(atimeStr, 10) || 0,
      pfad,
    };
  }).filter((e) => e.groesseBytes > 0 && e.pfad.length > 0);
}

/**
 * Schätzt die Anzahl der Lesevorgänge pro Woche basierend auf dem Zugriffsalter.
 * Diese Schätzung ist grob und basiert auf der Annahme, dass häufig gelesene Dateien
 * ein jüngeres atime haben.
 */
export function schatzLesungenProWoche(atime: number, jetzt: number): number {
  const alterTage = (jetzt - atime) / (24 * 60 * 60 * 1000);
  // Grobe Schätzung: je jünger das atime, desto häufiger die Lesevorgänge
  // Diese Formel ist ein Platzhalter und sollte durch echte Messungen ersetzt werden
  if (alterTage < 1) return 100; // Sehr häufig gelesen
  if (alterTage < 7) return 50; // Häufig gelesen
  if (alterTage < 30) return 10; // Gelegentlich gelesen
  return 1; // Selten gelesen
}

/**
 * Berechnet die Degradation in Prozent.
 */
export function berechneDegradation(aktuell: number, vor30Tagen: number | null): number | null {
  if (vor30Tagen === null || vor30Tagen === 0) return null;
  return ((vor30Tagen - aktuell) / vor30Tagen) * 100;
}

/**
 * Erstellt einen SSD-Sammler über eine SSH-Quelle.
 * Führt `find` und `fio` auf dem Remote-Host aus.
 */
export function createNetzSSDPort(
  sshAusfuehren: (host: string, befehl: string) => Promise<string>,
  basisPfade: readonly string[],
): NetzSSDPort {
  const cache = new Map<string, { zeit: number; dateien: readonly NetzSSDDatei[] }>();
  const CACHE_TTL_MS = 60 * 60 * 1000; // 1 Stunde

  return {
    async ssdDateien(host: string): Promise<readonly NetzSSDDatei[]> {
      const jetzt = Date.now();
      const cacheKey = host;
      const cached = cache.get(cacheKey);
      if (cached && jetzt - cached.zeit < CACHE_TTL_MS) {
        return cached.dateien;
      }

      const dateien: NetzSSDDatei[] = [];
      const minGroesseGB = SSD_SCHWELLEN.minGroesseBytes / (1024 * 1024 * 1024);

      for (const basisPfad of basisPfade) {
        try {
          // Große Dateien finden
          const findBefehl = `find ${basisPfad} -type f -size +${minGroesseGB}G -printf '%s %A@ %p\\n' 2>/dev/null`;
          const findAusgabe = await sshAusfuehren(host, findBefehl).catch(() => "");
          const gefundene = parseFindAusgabe(findAusgabe);

          for (const datei of gefundene) {
            // Lesegeschwindigkeit messen (falls möglich)
            const fioBefehl = `fio --name=readtest --rw=read --bs=1M --size=1G --filename=${datei.pfad} --direct=1 --output-format=json 2>/dev/null`;
            const fioAusgabe = await sshAusfuehren(host, fioBefehl).catch(() => "");
            let lesegeschwindigkeitMBs = 0;
            try {
              const fio = JSON.parse(fioAusgabe);
              lesegeschwindigkeitMBs = (fio?.fio?.files?.[0]?.read?.bandwidth ?? 0) / 1024; // KB/s -> MB/s
            } catch {
              // Bei Fehlern: 0
            }

            // Lesevorgänge schätzen
            const lesungenProWoche = schatzLesungenProWoche(datei.atime * 1000, jetzt);

            // Degradation berechnen (falls historische Daten verfügbar)
            // TODO: Historische Daten aus EventStore oder Datenbank laden
            const degradationProzent = null;

            dateien.push({
              pfad: datei.pfad,
              groesseBytes: datei.groesseBytes,
              lesungenProWoche,
              lesegeschwindigkeitMBs,
              lesegeschwindigkeitVor30TagenMBs: null, // TODO: Aus historischen Daten
              degradationProzent,
              letzterRefresh: null, // TODO: Aus EventStore oder Datenbank
            });
          }
        } catch {
          // Bei Fehlern: weiter zum nächsten Pfad
        }
      }

      cache.set(cacheKey, { zeit: jetzt, dateien });
      return dateien;
    },
  };
}

/**
 * Erstellt einen SSD-Sammler über lokale Dateisystem-Zugriffe.
 * Für den Host, auf dem der Hub läuft.
 */
export function createNetzSSDPortLokal(
  liesDatei: (pfad: string) => Promise<{ size: number; atime: Date } | null>,
  findeDateien: (pfad: string, minGroesseBytes: number) => Promise<readonly string[]>,
  basisPfade: readonly string[],
): NetzSSDPort & { sammleSync(host: string): readonly NetzSSDDatei[] } {
  const cache = new Map<string, { zeit: number; dateien: readonly NetzSSDDatei[] }>();
  const CACHE_TTL_MS = 60 * 60 * 1000; // 1 Stunde

  return {
    async ssdDateien(host: string): Promise<readonly NetzSSDDatei[]> {
      const jetzt = Date.now();
      const cacheKey = host;
      const cached = cache.get(cacheKey);
      if (cached && jetzt - cached.zeit < CACHE_TTL_MS) {
        return cached.dateien;
      }

      const dateien: NetzSSDDatei[] = [];

      for (const basisPfad of basisPfade) {
        try {
          const dateiPfade = await findeDateien(basisPfad, SSD_SCHWELLEN.minGroesseBytes);

          for (const pfad of dateiPfade) {
            const stat = await liesDatei(pfad);
            if (!stat) continue;

            // Lesevorgänge schätzen
            const lesungenProWoche = schatzLesungenProWoche(stat.atime.getTime(), jetzt);

            // Lesegeschwindigkeit: TODO durch echten Test ersetzen
            const lesegeschwindigkeitMBs = 0;

            dateien.push({
              pfad,
              groesseBytes: stat.size,
              lesungenProWoche,
              lesegeschwindigkeitMBs,
              lesegeschwindigkeitVor30TagenMBs: null,
              degradationProzent: null,
              letzterRefresh: null,
            });
          }
        } catch {
          // Bei Fehlern: weiter zum nächsten Pfad
        }
      }

      cache.set(cacheKey, { zeit: jetzt, dateien });
      return dateien;
    },

    sammleSync(host: string): readonly NetzSSDDatei[] {
      const cached = cache.get(host);
      if (cached) {
        return cached.dateien;
      }
      return [];
    },
  };
}
/**
 * Type-Alias für den SSD-Sammler (für state.ts).
 */
export type SsdSammler = NetzSSDPort & { sammleSync?(host: string): readonly NetzSSDDatei[] };
