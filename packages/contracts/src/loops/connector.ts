import type { Ack, AdapterContext, HealthReport, SessionHandle } from "../harness/adapter.ts";

/** Steuerbefehle, die ein Loop anbieten kann. Der Hub zeigt nur, was `capabilities().controls` nennt. */
export const LOOP_CONTROLS = ["pause", "resume", "setMode", "workNext"] as const;
export type LoopControl = (typeof LOOP_CONTROLS)[number];

export interface LoopOption {
  key: string;
  label: string;
  /** `model`: a model from the catalog of the adapter named by `of` (ADR-0140).
   * `target`: a target of the loop — typed, or picked from `listTargets()` (ADR-0142). */
  kind: "select" | "text" | "toggle" | "model" | "target";
  choices?: readonly { value: string; label: string }[];
  required?: boolean;
  /** ADR-0140: required only while the named option has no value (the command is owed only without an agent). */
  requiredUnless?: string;
  /** With `kind: "model"`: key of the option that names the adapter. */
  of?: string;
  placeholder?: string;
}

/** Wert einer Auswahl-Option, der in der Oberfläche „Neues Repo anbinden“ öffnet (siehe `LoopOnboarding`). */
export const LOOP_NEW = "+neu";

/** Onboarding-Feld: ein `LoopOption` plus semantischer Vorbelegung (ADR-0045).
 * `prefill: "project"` heißt: Die Oberfläche setzt den Projektpfad der im
 * Start-Dialog gewählten Auswahl ein (nur solange der Nutzer selbst nichts
 * getippt hat). Damit rät die PWA nicht aus Labels, sondern der Connector
 * erklärt sein Feld (BUG-0081-Folge: securesight „Projektpfad (absolut)“). */
export interface LoopOnboardingField extends LoopOption {
  prefill?: "project";
}

/**
 * Loops, die erst für ein Repo eingerichtet werden müssen (aSPARK: `factoryctl new`, securesight: `factory init`),
 * bieten ein Onboarding an: Felder plus optional ein Geheimnis (aSPARK: Repo-Token), das nur durchgereicht wird —
 * nie gespeichert, geloggt oder in Ereignissen. Loops ohne Geheimnis (securesight) lassen `secret` weg.
 */
export interface LoopOnboarding {
  /** Schlüssel der Option, deren Wert `LOOP_NEW` das Formular öffnet (z. B. "line"). */
  optionKey: string;
  label: string;
  fields: readonly LoopOnboardingField[];
  secret?: { label: string; hint?: string };
  /** Hinweiszeilen unter den Feldern (z. B. warum eine Wahl ausgeblendet bleibt, AC-P26-9). */
  notes?: readonly string[];
}

export interface LoopCapabilities {
  /** Wer die Agenten ausführt: "external" = das Loop-System selbst, "hub" = der Connector treibt Agenten über ctx.spawnWorker seiner eigenen Session (ADR-0110). */
  agents: "external" | "hub";
  /** Woher die Arbeit kommt. */
  intake: readonly ("prompt" | "issues" | "backlog")[];
  /** Eigene Betriebsarten, providereigene Namen (werden nicht vereinheitlicht, ADR-0033-Muster). */
  modes: readonly string[];
  /** Betriebsarten mit Außenwirkung (Merge, Commit): die Oberfläche fragt vor dem Start nach. */
  riskyModes: readonly string[];
  /** Wählbare Orchestratoren (securesight-factory: self | hermes). Leer = keine Wahl. */
  orchestrators: readonly string[];
  controls: readonly LoopControl[];
  /** Gates, die der Loop meldet (aSPARK dark: policy|review|ci|merge). Nur Anzeige. */
  gates: readonly string[];
  /** Fragen des Loops, die der Hub beantworten darf. */
  asks: "none" | "permission" | "permission+question";
  /** Felder des Start-Formulars über Betriebsart und Orchestrator hinaus. */
  options: readonly LoopOption[];
  /** Nur Loops mit Einrichtung pro Repo. */
  onboarding?: LoopOnboarding;
}

/**
 * ADR-0142: ein Dokument, das ein Loop als Ziel nimmt — der Loop listet es, niemand tippt eine Kennung.
 * Die Art ist der Wortschatz des Loops (ralph-hub: `task`, `epic`, `bug`, `adr`, `prd`).
 */
export interface LoopTarget {
  /** Was in die Ziel-Option kommt (z. B. `EPIC-P96`, `T96.1`, `BUG-0334`, `ADR-0141`). */
  id: string;
  kind: string;
  /** Titel für die Liste. */
  label: string;
  /** Pfad im Projekt. */
  path: string;
  /** Erledigt: wird gelistet, aber nicht für einen neuen Lauf nahegelegt. */
  done?: boolean;
}

/** Startauswahl, wie der Connector sie sieht (Projekt und Ziel kommen vom Hub). */
export interface LoopStartSpec {
  project: string;
  goal?: string;
  mode?: string;
  orchestrator?: string;
  options: Record<string, string>;
}

export type LoopOnboardResult =
  | { ok: true; /** Werte für die Startauswahl, z. B. { line: "web" }. */ options: Record<string, string>; detail?: string;
      /** Additiv (ADR-0043 §5, EPIC-P26): `false` = Einrichtung lief, das System meldet aber „nicht bereit“ — die Oberfläche startet dann keinen Lauf. Fehlt das Feld, gilt der Lauf als startbar. */
      ready?: boolean }
  | { ok: false; detail: string };

export type LoopControlInput =
  | { kind: "pause" }
  | { kind: "resume" }
  | { kind: "setMode"; mode: string }
  | { kind: "workNext"; text?: string };

/** Der Hub hält die Leseposition des Connectors (K7): beim Wiederanlauf kommt sie zurück. */
export interface LoopIo {
  /** Letzte gespeicherte Position oder null beim ersten Start. */
  resume: unknown;
  saveCursor(cursor: unknown): void;
  /** ADR-0113: weitere Loop-Session dieses Connectors starten (optional, hub-seitig implementiert). */
  startSession?: LoopSessionStarter;
  /** ADR-0129: Bremsen der Betriebsart `dark`, an diese Session gebunden. Ohne Tor startet `dark` nicht. */
  dark?: LoopDarkGate;
}

/** ADR-0129: Betriebsart ohne Menschen — vom Ziel bis zum Merge durch den Connector. */
export const LOOP_DARK_MODE = "dark";
export type LoopDarkGateName = "verify" | "review" | "ci" | "merge";

/** Was der Hub je Frage frisch aus seiner Config vorgibt. */
export interface LoopDarkLimits {
  baseBranch: string;
  /** Checks, die erfolgreich sein müssen, bevor der Connector mergen darf. */
  requiredChecks: readonly string[];
  maxDiffLines: number;
  ciTimeoutMs: number;
  reviewTimeoutMs: number;
  /** ADR-0133: so oft darf ein Lauf ein rotes Gate selbst reparieren (0 = nie). */
  maxRepairs: number;
  /**
   * EPIC-P96 T96.9: Promotion-Modus. `shadowed` erlaubt PR/Verdict, nie Merge.
   * Fehlt der Wert (ältere Hubs), gilt `auto`.
   */
  promotion?: "auto" | "shadowed" | "ask";
}

/** ADR-0133: ein Abnahmekriterium; nach dem Einfrieren prüft die Review genau diese. */
export interface LoopDarkCriterion {
  id: string;
  text: string;
}

/** ADR-0133: Arbeitsstand eines Laufs, den der Hub außerhalb des Projekts festhält. */
export interface LoopDarkBranch {
  branch: string;
  baseSha: string;
  /** Der Auftragstext, damit ein Nachfolger ihn nicht neu braucht. */
  requirement?: string;
  criteria?: readonly LoopDarkCriterion[];
}

/** ADR-0133: der letzte frühere Lauf am selben Ziel — Grundlage zum Weiterführen. */
export interface LoopDarkPrevious extends LoopDarkBranch {
  merged: boolean;
  gate?: LoopDarkGateName;
  reason?: string;
}

/** `mergeAuthorized`: Für diesen Lauf wurde schon ein Merge-Befehl freigegeben (K7) — auch wenn der Hub inzwischen ablehnt. Welcher PR, weiß der Connector (EPIC-P105). */
export type LoopDarkVerdict =
  | { ok: true; limits: LoopDarkLimits; mergeAuthorized: boolean; /** Nur von `admit`. */ previous?: LoopDarkPrevious }
  | { ok: false; reason: string; mergeAuthorized: boolean };

export type LoopDarkOutcome =
  | { result: "merged"; prUrl: string }
  /** T96.9: Shadow-Lauf endet terminal ohne Merge (AC-P96-9 / Q20). */
  | { result: "shadowed"; prUrl?: string; reason?: string }
  | { result: "blocked"; gate: LoopDarkGateName; reason: string; prUrl?: string };

/** ADR-0132: ob der Branch eines Dark-Laufs als Entire-Trail sichtbar ist. */
export interface LoopDarkTrail {
  linked: boolean;
  /** Kompakter Satz für den Verlauf, auch beim Überspringen. */
  detail: string;
}

/**
 * ADR-0129: Not-Aus, Tageslimit und Dedupe gehören dem Hub. Der Connector fragt
 * vor jedem Schritt mit Außenwirkung und meldet genau ein Ergebnis zurück.
 */
export interface LoopDarkGate {
  /**
   * Zulassung eines Laufs; für dieselbe offene Session wiederholbar (K7), zählt dann nicht neu.
   * ADR-0133: ein blockierter Lauf derselben Session wird damit neu zugelassen.
   */
  admit(run: { project: string; target: string }): Promise<LoopDarkVerdict>;
  check(): Promise<LoopDarkVerdict>;
  /**
   * Unmittelbar vor dem Merge-Befehl eines PR: schreibt die Freigabe dauerhaft.
   * EPIC-P105: ein Lauf merged mehrere PRs (je Aufgabe einen) — `pr` fehlt nur bei Aufrufern von vorher.
   * Je PR eine Freigabe; derselbe PR zählt nach Wiederanlauf nicht doppelt, jeder weitere ins Tageslimit.
   */
  authorizeMerge(pr?: { number: number; url: string }): Promise<LoopDarkVerdict>;
  settle(outcome: LoopDarkOutcome): void;
  /**
   * EPIC-P96 T96.14 (ADR-0129 Nachtrag 21.12.2026): der Startvertrag eines Fabric-Tasks als Epic-Text.
   * Nur der Hub kennt ihn (Auftrag per authentifiziertem POST angelegt, Task mit aktiver Lease); der Connector
   * nimmt nie einen Text aus Start-Optionen. `null`: das Ziel ist kein Fabric-Task — dann gilt die Epic-/Bug-Datei im Basis-Stand.
   */
  contract?(target: string): string | null;
  /** ADR-0133: Branch und eingefrorene Abnahmekriterien dieses Laufs festhalten. */
  record?(state: LoopDarkBranch): void;
  /**
   * ADR-0132: den veröffentlichten Branch dieses Laufs als Trail verknüpfen.
   * Wiederholbar; Sichtbarkeit, nie ein Gate. Ohne Entire `linked: false`.
   */
  linkTrail?(publication: { branch: string; prUrl: string }): Promise<LoopDarkTrail>;
}

/**
 * ADR-0113: eine weitere Loop-Session **dieses** Connectors anfordern (z. B.
 * Ralph-Agent-Review). Nur von der Hub-Seite implementiert — fehlt die
 * Funktion, fällt der Connector auf Inline-Verhalten zurück. Die Session ist
 * eine normale, in der PWA sichtbare Loop-Session.
 */
export type LoopSessionStarter = (spec: LoopStartSpec) => Promise<{ sessionId: string } | { error: string }>;

/**
 * Ein Connector verbindet den Hub mit EINEM Loop-System (ADR-0038). Er sieht nur den
 * AdapterContext, nie Hub-Interna. Alles Fremde ist Daten: nichts davon wird als Anweisung gelesen.
 */
export interface LoopConnector {
  readonly id: string;
  readonly version: string;
  capabilities(): LoopCapabilities;
  start(spec: LoopStartSpec, ctx: AdapterContext, io: LoopIo): Promise<SessionHandle>;
  /**
   * ADR-0133: Arbeitet dieser Lauf zwischen zwei Zügen selbst weiter bzw. wartet er
   * auf etwas? Dann nimmt der Hub ihn nach einem Neustart wieder auf (`start` mit
   * dem gespeicherten Cursor) und beendet ihn beim Herunterfahren nicht.
   */
  resumesAfterRestart?(spec: LoopStartSpec, cursor: unknown): boolean;
  control(handle: SessionHandle, input: LoopControlInput, ctx: AdapterContext): Promise<Ack>;
  status(handle: SessionHandle): Promise<HealthReport>;
  /** Richtet das Loop-System für ein Repo ein (nur mit `capabilities().onboarding`). Wirft nie; Fehler als `ok: false`. */
  onboard?(input: { options: Record<string, string>; secret?: string }, signal: AbortSignal): Promise<LoopOnboardResult>;
  /** Trennt den Hub vom Loop. Das Loop-System selbst läuft weiter (nur beobachtet/gesteuert, nie beendet). */
  stop(handle: SessionHandle, ctx: AdapterContext): Promise<void>;
  /**
   * ADR-0142: die Ziele eines Projekts, die dieser Loop nehmen kann. Wirft nie — ohne Projekt
   * oder ohne Dokumente kommt eine leere Liste. Absent = Ziele werden getippt.
   */
  listTargets?(project: string): Promise<LoopTarget[]>;
}

export type LoopConnectorFactory = (config?: Readonly<Record<string, unknown>>) => LoopConnector;

/** Formprüfung eines geladenen Moduls (Muster `isValidAdapterFactory`). */
export function isValidLoopFactory(mod: unknown): mod is { createLoopConnector: LoopConnectorFactory } {
  return typeof mod === "object" && mod !== null && typeof (mod as { createLoopConnector?: unknown }).createLoopConnector === "function";
}
