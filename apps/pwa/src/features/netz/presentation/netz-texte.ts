import type { NetzAlarmKind, NetzDienstArt, NetzDienstStatus, NetzKlasse, NetzTraumBefund, NetzTraumReihe } from "@ancientvoid/contracts";
import { sttLocale } from "../../../shared/i18n/index.ts";
import { alterMs, gemeldet, type HostStufe } from "../domain/netz-model.ts";
import { tNetz, type NetzI18nKey } from "../i18n.ts";

const ALARM: Record<NetzAlarmKind, NetzI18nKey> = {
  disk_used: "netz.alarm_disk_used",
  swap_used: "netz.alarm_swap_used",
  backup_stale: "netz.alarm_backup_stale",
  service_failed: "netz.alarm_service_failed",
  service_drift: "netz.alarm_service_drift",
  raid_degraded: "netz.alarm_raid_degraded",
  read_slow: "netz.alarm_read_slow",
};
const AMPEL: Record<HostStufe, NetzI18nKey> = { unbekannt: "netz.ampel_unbekannt", ok: "netz.ampel_ok", warn: "netz.ampel_warn", crit: "netz.ampel_crit" };
const STATUS: Record<NetzDienstStatus, NetzI18nKey> = { running: "netz.status_running", failed: "netz.status_failed", stopped: "netz.status_stopped", unknown: "netz.status_unknown" };
const ART: Record<NetzDienstArt, NetzI18nKey> = { unit: "netz.art_unit", "user-unit": "netz.art_user_unit", container: "netz.art_container" };
const KLASSE: Record<NetzKlasse, NetzI18nKey> = { heiss: "netz.klasse_heiss", warm: "netz.klasse_warm", kalt: "netz.klasse_kalt" };
const REIHE: Record<NetzTraumReihe, NetzI18nKey> = {
  disk: "netz.reihe_disk",
  tote_dateien: "netz.reihe_tote_dateien",
  dienste: "netz.tab_dienste",
  logs: "netz.reihe_logs",
  backups: "netz.tab_backups",
  ssd: "netz.reihe_ssd",
  drift: "netz.reihe_drift",
  fehlkonfig: "netz.reihe_fehlkonfig",
};
const STUFE_TEXT: Record<NetzTraumBefund["stufe"], NetzI18nKey> = { info: "netz.stufe_info", warn: "netz.ampel_warn", crit: "netz.ampel_crit" };
const VORHABEN: Record<string, NetzI18nKey> = {
  "datei-neu-schreiben": "netz.fix_neu_schreiben",
  "unit-neustart": "netz.fix_neustart",
  "datei-loeschen": "netz.fix_loeschen",
  "journal-kuerzen": "netz.fix_journal",
  "tmp-aufraeumen": "netz.fix_tmp",
};
const ZUSTAND: Record<string, NetzI18nKey> = {
  offen: "netz.lauf_offen",
  pending: "netz.lauf_offen",
  laeuft: "netz.lauf_laeuft",
  erledigt: "netz.lauf_erledigt",
  gescheitert: "netz.status_failed",
  rejected: "netz.lauf_abgelehnt",
  timed_out: "netz.lauf_verfallen",
};
const QUELLE: Record<string, NetzI18nKey> = {
  messwerte: "netz.quelle_messwerte",
  peers: "netz.quelle_peers",
  stempel: "netz.quelle_stempel",
  abzug: "netz.quelle_abzug",
  restic: "netz.quelle_restic",
};

export const alarmText = (kind: NetzAlarmKind): string => tNetz(ALARM[kind]);
export const ampelText = (level: HostStufe): string => tNetz(AMPEL[level]);
export const statusText = (status: NetzDienstStatus): string => tNetz(STATUS[status]);
export const artText = (art: NetzDienstArt): string => tNetz(ART[art]);
export const klasseText = (klasse: NetzKlasse): string => tNetz(KLASSE[klasse]);

export const reiheText = (reihe: NetzTraumReihe): string => tNetz(REIHE[reihe]);
export const stufeText = (stufe: NetzTraumBefund["stufe"]): string => tNetz(STUFE_TEXT[stufe]);
/** Vorhaben und Zustand kommen als Text aus dem Protokoll: Unbekanntes steht mit seinem Namen da. */
export const vorhabenText = (art: string): string => (art in VORHABEN ? tNetz(VORHABEN[art]!) : art);
export const zustandText = (zustand: string): string => (zustand in ZUSTAND ? tNetz(ZUSTAND[zustand]!) : zustand);

/** Die fehlenden Quellen in Lesetext; eine Quelle, die diese Oberfläche nicht kennt, steht mit ihrem Namen da (fail loud). */
export const quellenText = (quellen: readonly string[]): string => quellen.map((q) => (q in QUELLE ? tNetz(QUELLE[q]!) : q)).join(", ");

type Einheit = "min" | "h" | "d";
const VOR: Record<Einheit, NetzI18nKey> = { min: "netz.vor_minuten", h: "netz.vor_stunden", d: "netz.vor_tagen" };
const SEIT: Record<Einheit, NetzI18nKey> = { min: "netz.seit_minuten", h: "netz.seit_stunden", d: "netz.seit_tage" };

/** Eine Zeitspanne in Minuten, Stunden (bis zwei Tage) oder Tagen; null ohne gemeldeten Zeitpunkt. */
function dauer(iso: string | null, jetztMs: number): { n: number; einheit: Einheit } | null {
  const ms = alterMs(iso, jetztMs);
  if (ms === null) return null;
  const minuten = Math.round(ms / 60_000);
  if (minuten < 60) return { n: minuten, einheit: "min" };
  const stunden = Math.round(minuten / 60);
  return stunden < 48 ? { n: stunden, einheit: "h" } : { n: Math.round(stunden / 24), einheit: "d" };
}

/** „vor 2 h“ — das Alter eines Stempels; ohne gemeldeten Zeitpunkt „nie“. */
export function alterText(iso: string | null, jetztMs: number): string {
  const d = dauer(iso, jetztMs);
  return d === null ? tNetz("netz.nie") : tNetz(VOR[d.einheit], { n: d.n });
}

/** „seit 2 h“ — der Anfang eines Zustands, wie er im Alarm steht (Ruhe, ADR-0154); ohne Zeitpunkt „nie“. */
export function seitText(iso: string | null, jetztMs: number): string {
  const d = dauer(iso, jetztMs);
  return d === null ? tNetz("netz.nie") : tNetz(SEIT[d.einheit], { n: d.n });
}

export const uhrzeit = (iso: string): string => new Date(iso).toLocaleString(sttLocale(), { dateStyle: "short", timeStyle: "short" });

/** Bytes in der nächsten vollen Einheit: „12 MB“, „1,4 GB“; ohne Wert ein leerer Text. */
export function grossText(bytes: number | null): string {
  if (bytes === null) return "";
  const einheiten = ["B", "KB", "MB", "GB", "TB"];
  let wert = bytes;
  let stufe = 0;
  while (wert >= 1000 && stufe < einheiten.length - 1) {
    wert /= 1000;
    stufe++;
  }
  return `${wert.toLocaleString(sttLocale(), { maximumFractionDigits: stufe > 0 && wert < 10 ? 1 : 0 })} ${einheiten[stufe]}`;
}

/** Die erste Zeile jedes Analyse-Auftrags — an ihr erkennt das Formular einen früheren. */
export const analyseKopf = (): string => tNetz("netz.auftrag_kopf");

/**
 * Der vorbereitete Auftrag „Fehler analysieren“: was wo gemeldet ist, als Daten gekennzeichnet, und wie
 * vorzugehen ist. Er wird nur vorbefüllt — starten muss ihn der Mensch.
 */
export function analyseAuftrag(host: { id: string; label: string }, fehler: string, gegenstand: string, seit: string | null): string {
  return [
    analyseKopf(),
    "",
    tNetz("netz.auftrag_daten"),
    `- ${tNetz("netz.host")}: ${gemeldet(host.label)} (${gemeldet(host.id)})`,
    `- ${tNetz("netz.auftrag_fehler")}: ${gemeldet(fehler)}`,
    ...(gegenstand ? [`- ${tNetz("netz.auftrag_gegenstand")}: ${gemeldet(gegenstand)}`] : []),
    ...(seit ? [`- ${tNetz("netz.seit_spalte")}: ${gemeldet(seit)}`] : []),
    "",
    tNetz("netz.auftrag_vorgehen"),
  ].join("\n");
}
