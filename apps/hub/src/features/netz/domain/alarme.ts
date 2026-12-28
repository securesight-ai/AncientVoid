import type { NetzAlarm, NetzAlarmKind, NetzAlarmLevel, NetzLevel } from "@ancientvoid/contracts";
import { seitSchwelle, type Punkt } from "./reihe.ts";

/** Schwellenregel über eine Reihe in Prozent; `crit` schlägt vor `warn` zu. Ohne `warn` gibt es nur `crit`. */
export interface Schwelle {
  readonly warn: number | null;
  readonly crit: number;
}

/** Die Regeln des Netz-Zustands (ADR-0154) — die eine Regelquelle; Alertmanager wiederholt sie nicht. */
export const NETZ_SCHWELLEN = {
  /** Einhängepunkt: ab 80 % warn, ab 90 % crit. */
  platte: { warn: 80, crit: 90 },
  /** Swap: ab 80 % crit. */
  swap: { warn: null, crit: 80 },
  /** Backup: crit, sobald der letzte Erfolg älter als das Zweifache des Takts ist. */
  backupFaktor: 2,
} as const;

/** Ein Alarm trägt immer „seit wann“ (Ruhe): ohne Zeitanker bleibt es bei null. */
function alarm(kind: NetzAlarmKind, level: NetzAlarmLevel, subject: string, seitMs: number | null): NetzAlarm | null {
  return seitMs === null ? null : { kind, level, subject, since: new Date(seitMs).toISOString() };
}

/**
 * Alarm einer Schwellenregel: `ist` ist der laufende Messwert, `fenster` die Verlaufsfenster davor
 * (jüngstes zuerst) — gelesen erst, wenn der Messwert eine Schwelle hält. Ohne laufenden Messwert
 * keinen Alarm (Ruhe).
 */
export function schwellenAlarm(
  kind: NetzAlarmKind,
  subject: string,
  ist: Punkt | null,
  fenster: Iterable<readonly Punkt[]>,
  schwelle: Schwelle,
): NetzAlarm | null {
  if (!ist) return null;
  if (ist.value >= schwelle.crit) return alarm(kind, "crit", subject, seitSchwelle(ist, fenster, schwelle.crit));
  if (schwelle.warn !== null && ist.value >= schwelle.warn) return alarm(kind, "warn", subject, seitSchwelle(ist, fenster, schwelle.warn));
  return null;
}

/**
 * Backup (ADR-0154): crit, sobald der letzte Erfolg älter als das Zweifache des Takts ist —
 * seit letzter Erfolg + 2 × Takt. Ohne Stempel keinen Alarm (Ruhe); der Bericht zeigt `lastOk: null`.
 */
export function backupAlarm(id: string, lastOkMs: number | null, taktMs: number, jetztMs: number): NetzAlarm | null {
  if (lastOkMs === null) return null;
  const seitMs = lastOkMs + NETZ_SCHWELLEN.backupFaktor * taktMs;
  return jetztMs > seitMs ? alarm("backup_stale", "crit", id, seitMs) : null;
}

/**
 * Soll/Ist der Dienste (ADR-0154 §2, ADR-0173): eine fehlgeschlagene Unit ist crit, seit sie in diesem
 * Zustand ist. Container mit Fehlerende zählt der Traumzyklus — sie stehen still, sie stören nicht.
 */
export function dienstAlarme(dienste: readonly { readonly art: string; readonly id: string; readonly status: string; readonly seitMs: number | null }[]): NetzAlarm[] {
  const alarme: NetzAlarm[] = [];
  for (const d of dienste) {
    if (d.art === "container" || d.status !== "failed") continue;
    const gefundener = alarm("service_failed", "crit", d.id, d.seitMs);
    if (gefundener) alarme.push(gefundener);
  }
  return alarme;
}

/** Ein Dienst des Solls, der auf seinem Host nicht läuft: crit, seit dem ersten Abzug, der ihn fehlte. */
export function sollAlarm(name: string, fehltSeitMs: number | null): NetzAlarm | null {
  return alarm("service_drift", "crit", name, fehltSeitMs);
}

/** Ein RAID ohne Redundanz (NAS Volume1: RAID 1 mit einer Platte): crit, seit der erste Abzug es zeigte. */
export function raidAlarme(arrays: readonly { readonly name: string; readonly seitMs: number | null }[]): NetzAlarm[] {
  const alarme: NetzAlarm[] = [];
  for (const a of arrays) {
    const gefundener = alarm("raid_degraded", "crit", a.name, a.seitMs);
    if (gefundener) alarme.push(gefundener);
  }
  return alarme;
}

/**
 * Read Disturb (AC-P110-9): eine große Datei liest dauerhaft deutlich langsamer als zuvor oder als ihre Nachbarn.
 * warn — neu schreiben stellt die Geschwindigkeit wieder her. Von einem langen Pfad bleibt das Ende.
 */
export function leseAlarm(pfad: string, seitMs: number): NetzAlarm | null {
  return alarm("read_slow", "warn", pfad.length > 200 ? `…${pfad.slice(-199)}` : pfad, seitMs);
}

/** Ampel eines Hosts: höchste Stufe seiner Alarme, ohne Alarm `ok`. */
export function ampel(alarme: readonly NetzAlarm[]): NetzLevel {
  if (alarme.some((a) => a.level === "crit")) return "crit";
  return alarme.length > 0 ? "warn" : "ok";
}
