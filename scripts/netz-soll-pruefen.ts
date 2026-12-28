/**
 * EPIC-P110 T110.6: die eigene Soll-Datei gegen den Vertrag `NetzDatenorte` prüfen, bevor sie der Hub liest.
 *
 *   node scripts/netz-soll-pruefen.ts <Datei>
 *
 * Endet mit 0, wenn die Datei die Form hat, die `liesDatenorte` liest — derselbe Vertrag, mit dem der Hub
 * startet; mit 1 und dem Grund auf stderr, wenn nicht; mit 2 ohne Datei. Geschrieben wird nichts.
 *
 * `sudo av-zugang-edit netz` (apps/broker/install/edit.sh) ruft das Skript als das Konto des Hubs auf,
 * nachdem der Editor eine Wurzel-Kopie geändert hat, und übernimmt die Datei nur bei Exit 0: Was der Hub
 * nicht lesen kann, kommt nie an seinen Platz (ADR-0139 — die Form prüft der Hub-Code, nicht der Vermittler,
 * der allein die Node-Standardbibliothek nutzt).
 */
import { readFileSync } from "node:fs";
import { liesDatenorte } from "../apps/hub/src/features/netz/infrastructure/datenorte.ts";

const datei = process.argv[2];
if (!datei || process.argv.length !== 3) {
  console.error("Nutzung: node scripts/netz-soll-pruefen.ts <Datei>");
  process.exit(2);
}

let text: string;
try {
  text = readFileSync(datei, "utf8");
} catch (error) {
  console.error(`netz-soll: nicht lesbar: ${datei}: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}

try {
  const gelesen = liesDatenorte(text);
  const dienste = gelesen.services.length;
  console.log(`netz-soll: gültig — Stand ${gelesen.stand}, ${gelesen.hosts.length} Hosts, ${dienste} Dienste, ${gelesen.backups.length} Backups, ${gelesen.dataStores.length} Datenorte`);
} catch (error) {
  // Der Grund nennt Feld und Meldung des Vertrags, nie den Inhalt der Datei.
  console.error(`netz-soll: ungültig: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
