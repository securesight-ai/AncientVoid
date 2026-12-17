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

/** Ampel eines Hosts: höchste Stufe seiner Alarme, ohne Alarm `ok`. */
export function ampel(alarme: readonly NetzAlarm[]): NetzLevel {
  if (alarme.some((a) => a.level === "crit")) return "crit";
  return alarme.length > 0 ? "warn" : "ok";
}
