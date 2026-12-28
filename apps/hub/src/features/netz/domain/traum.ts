/**
 * EPIC-P110 T110.10: die Prüfreihen des Traumzyklus als reine Funktion. Disk, Dienste, Backups und SSD kommen
 * aus den Alarmen des Zustandsberichts — eine Bewertung, nicht zwei (ADR-0154); Logs, tote Dateien und lange
 * beendete Container aus den Abzügen.
 */
import type { NetzAlarm, NetzAlarmKind, NetzTraumBefund, NetzTraumReihe } from "@ancientvoid/contracts";
import type { Nachtlauf, NetzDienstStand } from "./abzug.ts";

const JOURNAL_GRENZE = 1024 ** 3;
const CONTAINER_ALT_MS = 7 * 86_400_000;

const AUS_ALARM: Record<NetzAlarmKind, { reihe: NetzTraumReihe; befund: string }> = {
  disk_used: { reihe: "disk", befund: "Dateisystem voll" },
  swap_used: { reihe: "disk", befund: "Swap voll" },
  raid_degraded: { reihe: "disk", befund: "RAID ohne Redundanz" },
  service_failed: { reihe: "dienste", befund: "Unit fehlgeschlagen" },
  service_drift: { reihe: "dienste", befund: "Dienst des Solls läuft nicht" },
  backup_stale: { reihe: "backups", befund: "Backup veraltet" },
  read_slow: { reihe: "ssd", befund: "liest dauerhaft langsam (Read Disturb) – neu schreiben" },
};

const FEHLT: Record<"unit" | "timer" | "cron", string> = {
  unit: "Unit startet eine Datei, die es nicht gibt",
  timer: "Timer zeigt auf eine Unit, die es nicht gibt",
  cron: "Cron-Zeile ruft eine Datei, die es nicht gibt",
};

export interface TraumHost {
  readonly host: string;
  readonly alarme: readonly NetzAlarm[];
  readonly dienste: readonly NetzDienstStand[];
  readonly nacht: Nachtlauf | null;
  /** Datenorte der Soll-Datei auf diesem Host, die kein Backup sichert (ohne die Klasse `kalt`). */
  readonly ohneKopie: readonly { readonly id: string; readonly pfad: string }[];
}

/** Ein Argument für die Shell, gleich welche Zeichen der Pfad trägt. */
const alsArgument = (wert: string): string => `'${wert.replaceAll("'", `'\\''`)}'`;

export function traumBefunde(h: TraumHost, jetztMs: number): NetzTraumBefund[] {
  const befunde: NetzTraumBefund[] = h.alarme.map((a) => ({
    ...AUS_ALARM[a.kind],
    host: h.host,
    stufe: a.level,
    gegenstand: a.subject,
    // Ein gekürzter Pfad („…“) benennt keine Datei: dann ohne Kommando.
    vorschlag: a.kind === "read_slow" && a.subject.startsWith("/") ? `scripts/dream/ssd-refresh.sh ${alsArgument(a.subject)}` : null,
  }));
  const dazu = (reihe: NetzTraumReihe, gegenstand: string, befund: string, vorschlag: string | null = null): void => {
    befunde.push({ reihe, host: h.host, stufe: "info", gegenstand: gegenstand.slice(0, 600), befund, vorschlag });
  };
  for (const d of h.dienste) {
    if (d.art === "container" && d.status !== "running" && d.beendetMs !== null && jetztMs - d.beendetMs > CONTAINER_ALT_MS) dazu("dienste", d.name, "Container seit über 7 Tagen beendet");
  }
  for (const ort of h.ohneKopie) befunde.push({ reihe: "backups", host: h.host, stufe: "warn", gegenstand: ort.pfad.slice(0, 600), befund: "Datenort ohne zweite Kopie", vorschlag: null });
  if (!h.nacht) return befunde;
  const { journalBytes, logs, tmp, bak } = h.nacht;
  if (journalBytes !== null && journalBytes > JOURNAL_GRENZE) dazu("logs", "journal", "Journal über 1 GB", "journalctl --vacuum-size=1G");
  for (const d of logs) dazu("logs", d.pfad, "Log-Datei über 1 GB");
  for (const d of tmp) dazu("tote_dateien", d.pfad, "Arbeitsordner in /tmp älter als 2 Tage");
  for (const d of bak) dazu("tote_dateien", d.pfad, "alte Sicherungskopie oder leeres Archiv");
  const { fstab, mounts, fehlkonfig } = h.nacht;
  if (mounts.length > 0) {
    for (const ziel of fstab) if (!mounts.includes(ziel)) dazu("drift", ziel, "steht in /etc/fstab, ist aber nicht eingehängt");
  }
  for (const f of fehlkonfig) dazu("fehlkonfig", `${f.name} → ${f.fehlt}`, FEHLT[f.art]);
  return befunde;
}
