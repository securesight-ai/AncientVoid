import type { NetzDiensteHost, NetzDienstArt, NetzDienstStatus, NetzStateHost } from "@ancientvoid/contracts";

/** Der Filter, der über die Reiter bleibt (P66): der gewählte Host; null = alle. */
export interface NetzFilter {
  host: string | null;
}

/** Fail-safe: kaputter oder fremder Speicher steht auf „alle Hosts“. */
export function parseNetzFilter(raw: string | null): NetzFilter {
  try {
    const data = JSON.parse(raw ?? "null") as { host?: unknown } | null;
    return { host: typeof data?.host === "string" ? data.host : null };
  } catch {
    return { host: null };
  }
}

export function hostsGefiltert<T extends { id: string }>(hosts: readonly T[], filter: NetzFilter): T[] {
  return filter.host === null ? [...hosts] : hosts.filter((h) => h.id === filter.host);
}

/** Millisekunden seit einem ISO-Zeitpunkt; null, wenn nichts gemeldet wurde oder kein Datum darin steht. */
export function alterMs(iso: string | null, jetztMs: number): number | null {
  if (iso === null) return null;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? null : Math.max(0, jetztMs - ms);
}

/** Zustand eines Backups: veraltet, wenn der Bericht dafür alarmiert; ohne Stempel, wenn er keinen Erfolg meldet. */
export type BackupZustand = "ok" | "veraltet" | "ohne";

export function backupZustand(host: NetzStateHost, backupId: string): BackupZustand {
  if (host.alarms.some((a) => a.kind === "backup_stale" && a.subject === backupId)) return "veraltet";
  return host.backups.find((b) => b.id === backupId)?.lastOk == null ? "ohne" : "ok";
}

export interface DiensteFilter {
  host: string | null;
  status: NetzDienstStatus | null;
  art: NetzDienstArt | null;
  suche: string;
}

/**
 * Dienste je Host nach dem Filter: Host, Zustand, Art und Wortteil in Kennung, Name oder Soll-Name.
 * Ein Host ohne Treffer fällt weg — außer sein Abzug fehlt: Dessen Meldung bleibt stehen, sonst würde
 * ein stillstehender Host aussehen wie ein gesunder (ADR-0173).
 */
export function diensteGefiltert(hosts: readonly NetzDiensteHost[], filter: DiensteFilter): NetzDiensteHost[] {
  const nadel = filter.suche.trim().toLowerCase();
  return hostsGefiltert(hosts, filter).flatMap((host) => {
    const dienste = host.dienste.filter(
      (d) =>
        (filter.status === null || d.status === filter.status) &&
        (filter.art === null || d.art === filter.art) &&
        (nadel === "" || [d.id, d.name, d.soll ?? ""].some((s) => s.toLowerCase().includes(nadel))),
    );
    return dienste.length === 0 && host.fehler === null ? [] : [{ ...host, dienste }];
  });
}

/** Die Stufe einer Plattenbelegung — dieselben Schwellen, nach denen der Hub alarmiert (ADR-0154: 80 warn, 90 crit). */
export function plattenStufe(usedPercent: number): "ok" | "warn" | "crit" {
  return usedPercent >= 90 ? "crit" : usedPercent >= 80 ? "warn" : "ok";
}

/** Die Ampel, wie die Seite sie zeigt: Ohne Alarm ist ein Host erst „in Ordnung“, wenn er auch gemessen wurde (ADR-0023). */
export type HostStufe = NetzStateHost["level"] | "unbekannt";

export function hostStufe(host: NetzStateHost): HostStufe {
  const ungemessen = host.disks.length === 0 && host.swapUsedPercent === null && host.backups.length === 0;
  return host.level === "ok" && (host.error !== null || ungemessen) ? "unbekannt" : host.level;
}

/**
 * Gemeldete Werte kommen auch von anderen Rechnern: eine Zeile, ohne Steuerzeichen, gekürzt — so kann ein
 * Unit-Name oder eine Fehlermeldung im Auftrag keinen eigenen Absatz mit Anweisungen aufmachen.
 */
export function gemeldet(wert: string): string {
  return wert.replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, " ").trim().slice(0, 200);
}

/**
 * Der Auftrag neben dem, was schon ungesendet im Formular steht: eigener Text bleibt, ein früherer
 * Analyse-Auftrag (erkennbar an `kopf`) wird ersetzt statt gestapelt.
 */
export function mitAuftrag(bisher: string, auftrag: string, kopf: string): string {
  const eigen = bisher.split(kopf)[0]!.trim();
  return eigen === "" ? auftrag : `${eigen}\n\n${auftrag}`;
}
