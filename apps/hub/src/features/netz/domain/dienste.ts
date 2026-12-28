import type { NetzDienstStatus } from "@ancientvoid/contracts";
import { meldungen, type Abzug, type ContainerZustand, type NetzDienstStand, type Socket, type UnitZustand } from "./abzug.ts";

const LAUFEND: readonly string[] = ["active", "activating", "reloading", "deactivating"];

/**
 * Zustand einer Unit nach `ActiveState`: `failed` ist fehlgeschlagen, die laufenden Zustände laufen,
 * alles andere kennt der Hub nicht — die Sonde listet nur laufende und fehlgeschlagene Units.
 */
export function unitStatus(active: string): NetzDienstStatus {
  if (active === "failed") return "failed";
  return LAUFEND.includes(active) ? "running" : "unknown";
}

/**
 * Zustand eines Containers nach Dockers `State` und Exit-Code: was mit einem Fehler endete oder sich
 * mit einem Fehler neu startet, ist fehlgeschlagen; `exited (0)`, `created`, `dead` und `paused` stehen still.
 */
export function containerStatus(zustand: string, exitCode: number | null): NetzDienstStatus {
  if (zustand === "running") return "running";
  if (zustand === "restarting" && (exitCode ?? 0) === 0) return "running";
  return exitCode !== null && exitCode !== 0 ? "failed" : "stopped";
}

/** Dienste eines Abzugs als Stand — `seit` nehmen Units und Container vom Host, sonst vom Abzug (`ts`). */
export function dienststaende(einheiten: readonly UnitZustand[], container: readonly ContainerZustand[], ts: number): NetzDienstStand[] {
  const units: NetzDienstStand[] = einheiten.map((unit) => {
    const status = unitStatus(unit.active);
    const vomHost = status === "failed" ? (unit.inaktivSeitMs ?? unit.aktivSeitMs) : unit.aktivSeitMs;
    return {
      id: unit.unit,
      art: unit.art,
      name: unit.beschreibung,
      status,
      seitMs: vomHost ?? ts,
      ramBytes: unit.ramBytes,
      cpuPercent: null,
      exitCode: null,
      beendetMs: null,
    };
  });
  const behaelter: NetzDienstStand[] = container.map((c) => {
    const status = containerStatus(c.zustand, c.exitCode);
    return {
      id: c.name,
      art: "container",
      name: c.name,
      status,
      seitMs: (status === "running" ? (c.gestartetMs ?? c.erstelltMs) : c.beendetMs) ?? ts,
      ramBytes: null,
      cpuPercent: null,
      exitCode: c.exitCode,
      beendetMs: c.beendetMs,
    };
  });
  return [...units, ...behaelter];
}

/** Wie ein Soll-Dienst auf seinem Host erkannt wird (ADR-0173): eine Unit des Systems oder des Benutzers, ein Port oder ein Container. */
export interface SollPruefung {
  readonly unit?: string | undefined;
  readonly userUnit?: string | undefined;
  readonly port?: number | undefined;
  readonly container?: string | undefined;
}

/** Der Teil eines Soll-Dienstes, den die Zuordnung braucht. */
export interface SollEintrag {
  readonly name: string;
  readonly pruefung: SollPruefung;
}

/**
 * Soll/Ist eines Dienstes gegen einen Abzug (ADR-0154 §2, ADR-0173): `laeuft`, wenn eine Angabe der Prüfung
 * zutrifft; `fehlt`, wenn keine zutrifft und der Abzug jede Quelle der Prüfung lesen konnte; `unbekannt`,
 * wenn eine stumm blieb — aus ihr folgt kein Fehlen.
 */
export function sollIst(pruefung: SollPruefung, dienste: readonly NetzDienstStand[], sockets: readonly Socket[], abzug: Abzug): "laeuft" | "fehlt" | "unbekannt" {
  const laeuft = (art: "unit" | "user-unit" | "container", name: string | undefined): boolean =>
    name !== undefined && dienste.some((d) => d.art === art && d.id === name && d.status === "running");
  if (
    laeuft("unit", pruefung.unit) ||
    laeuft("user-unit", pruefung.userUnit) ||
    laeuft("container", pruefung.container) ||
    (pruefung.port !== undefined && sockets.some((s) => s.protokoll === "tcp" && s.port === pruefung.port))
  ) {
    return "laeuft";
  }
  const stumm = (abschnitt: string): boolean => meldungen(abzug, abschnitt).length > 0;
  // „kein Docker“ heißt: der Container kann dort nicht laufen. Eine andere Meldung heißt: nicht lesbar.
  const containerStumm = meldungen(abzug, "dienste/container").some((m) => m !== "kein Docker");
  const lesbar =
    (pruefung.unit === undefined || !stumm("dienste/unit")) &&
    (pruefung.userUnit === undefined || !stumm("dienste/user-unit")) &&
    (pruefung.container === undefined || !containerStumm) &&
    (pruefung.port === undefined || !stumm("ports"));
  return lesbar ? "fehlt" : "unbekannt";
}

/** Name des Soll-Dienstes, zu dem ein gelesener Dienst gehört — über Unit, Benutzer-Unit oder Container; sonst null. */
export function sollName(soll: readonly SollEintrag[], dienst: NetzDienstStand): string | null {
  const passt = (art: "unit" | "user-unit" | "container", name: string | undefined): boolean => dienst.art === art && name === dienst.id;
  return soll.find((s) => passt("unit", s.pruefung.unit) || passt("user-unit", s.pruefung.userUnit) || passt("container", s.pruefung.container))?.name ?? null;
}
