/**
 * EPIC-P110 T110.11/T110.12: was der Traumzyklus tun kann — eine geschlossene Menge. `auto` steht auf der
 * Allowlist (EPIC-P110 §3.4) und läuft, wenn selbsttätige Fixes eingeschaltet sind; alles andere braucht eine
 * Freigabe mit Plan. Was hier nicht vorkommt, bleibt ein Befund im Bericht.
 */
import type { NetzTraumBefund } from "@ancientvoid/contracts";
import type { TraumHost } from "./traum.ts";

export type TraumFix =
  | { readonly art: "datei-neu-schreiben"; readonly pfad: string }
  | { readonly art: "unit-neustart"; readonly unit: string }
  | { readonly art: "datei-loeschen"; readonly pfad: string; readonly bytes: number; readonly mtimeSec: number }
  | { readonly art: "journal-kuerzen" }
  | { readonly art: "tmp-aufraeumen"; readonly pfad: string };

export interface TraumVorhaben {
  readonly fix: TraumFix;
  /** true = Allowlist: läuft ohne Freigabe. */
  readonly auto: boolean;
  /** Woran dasselbe Vorhaben in einem späteren Lauf wiedererkannt wird. */
  readonly ziel: string;
}

const JOURNAL_GRENZE = 1024 ** 3;
/** Ein Name, den `systemctl` nie als Option oder Muster liest. */
const UNIT = /^[A-Za-z0-9_][A-Za-z0-9_.@:-]{0,200}\.service$/;

/** Die Vorhaben für den eigenen Host: Fixes laufen nur dort, wo der Hub selbst läuft. */
export function traumVorhaben(h: Omit<TraumHost, "ohneKopie">): TraumVorhaben[] {
  const vorhaben: TraumVorhaben[] = [];
  for (const a of h.alarme) {
    // Ein gekürzter Pfad („…“) benennt keine Datei.
    if (a.kind === "read_slow" && a.subject.startsWith("/")) vorhaben.push({ fix: { art: "datei-neu-schreiben", pfad: a.subject }, auto: false, ziel: a.subject });
    // Nur Units des Benutzers: für die des Systems braucht es root.
    if (a.kind === "service_failed" && UNIT.test(a.subject) && h.dienste.some((d) => d.art === "user-unit" && d.id === a.subject)) {
      vorhaben.push({ fix: { art: "unit-neustart", unit: a.subject }, auto: false, ziel: a.subject });
    }
  }
  if (!h.nacht) return vorhaben;
  for (const d of h.nacht.bak) {
    if (d.bytes === null || d.zeitMs === null || !d.pfad.startsWith("/")) continue;
    vorhaben.push({ fix: { art: "datei-loeschen", pfad: d.pfad, bytes: d.bytes, mtimeSec: Math.floor(d.zeitMs / 1000) }, auto: false, ziel: d.pfad });
  }
  if (h.nacht.journalBytes !== null && h.nacht.journalBytes > JOURNAL_GRENZE) vorhaben.push({ fix: { art: "journal-kuerzen" }, auto: true, ziel: "journal" });
  for (const d of h.nacht.tmp) vorhaben.push({ fix: { art: "tmp-aufraeumen", pfad: d.pfad }, auto: true, ziel: d.pfad });
  return vorhaben;
}

/** Klasse der Freigabe: Löschen ist nicht rückholbar und braucht den Passkey (ADR-0007). */
export const freigabeKlasse = (fix: TraumFix): "write" | "destructive" => (fix.art === "datei-loeschen" ? "destructive" : "write");

/** Der Plan, der auf der Freigabe steht: Befehl, Rückweg, Risiko. */
export function freigabePlan(fix: TraumFix, host: string): string {
  const [befehl, rueckweg, risiko] =
    fix.art === "datei-neu-schreiben"
      ? [`${fix.pfad} neu schreiben (ssd-refresh.sh)`, "Das Original bleibt, bis die Kopie Byte für Byte gleich ist", "Schreibt die Dateigröße einmal neu und braucht so viel freien Platz"]
      : fix.art === "unit-neustart"
        ? [`systemctl --user restart ${fix.unit}`, "systemctl --user stop", "Der Dienst läuft kurz nicht"]
        : fix.art === "datei-loeschen"
          ? [`${fix.pfad} löschen (${fix.bytes} Bytes)`, "keiner — nur aus einem Backup", "Die Datei ist danach weg"]
          : fix.art === "journal-kuerzen"
            ? ["journalctl --vacuum-size=1G", "keiner", "Alte Journal-Einträge sind weg"]
            : [`${fix.pfad} löschen`, "keiner", "Der Ordner ist danach weg"];
  return `Traumlauf auf ${host}: ${befehl}. Rückweg: ${rueckweg}. Risiko: ${risiko}.`;
}

/** Fällig ist der Lauf ab der Stunde, wenn für diesen Kalendertag (Ortszeit) noch keiner steht. */
export function laufFaellig(jetzt: Date, stunde: number, letztesDatum: string | null): string | null {
  const zwei = (n: number): string => String(n).padStart(2, "0");
  const datum = `${jetzt.getFullYear()}-${zwei(jetzt.getMonth() + 1)}-${zwei(jetzt.getDate())}`;
  return jetzt.getHours() >= stunde && datum !== letztesDatum ? datum : null;
}

const zelle = (text: string): string => text.replaceAll("|", "\\|").replace(/\s+/g, " ");

/** Der Bericht als Notiz (T110.13): drei Sätze und eine Tabelle. */
export function berichtNotiz(datum: string, befunde: readonly NetzTraumBefund[], freigaben: number, ausgefuehrt: number, ungeprueft: readonly string[]): string {
  const zahl = (stufe: string): number => befunde.filter((b) => b.stufe === stufe).length;
  return [
    `# Traumlauf ${datum}`,
    "",
    `${befunde.length} Befunde, davon ${zahl("crit")} kritisch und ${zahl("warn")} Warnungen.`,
    `${freigaben} neue Freigaben warten, ${ausgefuehrt} Fixes liefen selbsttätig.`,
    ungeprueft.length === 0 ? "Alle Hosts hatten eine nächtliche Reihe." : `Ohne nächtliche Reihe, also teilweise ungeprüft: ${ungeprueft.join(", ")}.`,
    "",
    "| Stufe | Host | Reihe | Gegenstand | Befund |",
    "|---|---|---|---|---|",
    ...befunde.map((b) => `| ${b.stufe} | ${zelle(b.host)} | ${b.reihe} | ${zelle(b.gegenstand)} | ${zelle(b.befund)} |`),
    "",
  ].join("\n");
}
