import { BRIDGE_TOKEN_PREFIX } from "./tool-permission.ts";
import { FLEET_TOKEN_PREFIX } from "../fleet/fleet.ts";
import { COMPANION_TOKEN_PREFIX } from "../desktop/desktop.ts";
import { DISPLAY_TOKEN_PREFIX } from "./display.ts";
import { REPORTER_TOKEN_PREFIX } from "../sessions/activity.ts";

/**
 * T7.4: who acts, and what each actor may do — one table for every route,
 * the MCP gateway included. The server checks it; a hidden button protects
 * nothing (ADR-0018).
 *
 * Actors come from the token label:
 * - `agent:<name>` — an AI agent (e.g. the MCP gateway): may read, and
 *   request writes, but every write waits for a human; never decides.
 * - `bridge:<session>` — the permission bridge: asks and waits only
 *   (routes restricted in auth).
 * - `fleet:<home>` — a home hub forwarding a human's phone (ADR-0017).
 * - `companion:<pc>` — the desktop companion (ADR-0031): fetches what a
 *   person asked it to type and reports back; nothing else.
 * - `display:<name>` — a status display (ADR-0048): reads and decides `write`
 *   approvals by touch; never `destructive` (the route checks the class).
 * - `automation:<claim>` — the hub's own automation scheduler (ADR-0129): no
 *   HTTP rights at all; internally exactly one action, see `AUTOMATION_GRANT`.
 * - `reporter:<session>` — a session's worker (ADR-0164): reports its own
 *   background work, on that one route (restricted in auth); nothing else.
 * - anything else — a human's device.
 */
export const AGENT_TOKEN_PREFIX = "agent:";

/** ADR-0129: interner Akteur; über HTTP darf er nichts. */
export const AUTOMATION_ACTOR = "automation";

/** Akteure, die ein Token tragen kann — sie haben je eine Zeile in `POLICY`. */
export type TokenActorKind = "human" | "fleet" | "agent" | "bridge" | "companion" | "display" | "reporter";
export type ActorKind = TokenActorKind | "automation";

export function actorKind(label: string | null | undefined): ActorKind {
  if (!label) return "human";
  if (label.startsWith(AGENT_TOKEN_PREFIX)) return "agent";
  if (label.startsWith(BRIDGE_TOKEN_PREFIX)) return "bridge";
  if (label.startsWith(FLEET_TOKEN_PREFIX)) return "fleet";
  if (label.startsWith(COMPANION_TOKEN_PREFIX)) return "companion";
  if (label.startsWith(DISPLAY_TOKEN_PREFIX)) return "display";
  if (label.startsWith(REPORTER_TOKEN_PREFIX)) return "reporter";
  if (label === AUTOMATION_ACTOR || label.startsWith(`${AUTOMATION_ACTOR}:`)) return "automation";
  return "human";
}

/** allow: runs now · approve: waits for a human decision · deny: 403 */
export type PolicyDecision = "allow" | "approve" | "deny";

export const POLICY_OPERATIONS = [
  "read",
  "sessions.create",
  "loops.start",
  "loops.onboard",
  "factory.start",
  "factory.control",
  "sessions.prompt",
  /** Nutzerfund 23.11.2026: die Warteschlange einer Sitzung — Text ändern,
   * umhängen, streichen, sofort senden. Ohne diese Operation fielen alle
   * /queue-Routen unter den Fallback (nur token.verwalten-Dürfen) und waren
   * damit für die Flotte verboten: Vorgabenemerkt ließ sich auf einem anderen
   * Rechner weder ändern noch streichen. */
  "sessions.queue",
  "sessions.park",
  "sessions.stop",
  "sessions.resume",
  "sessions.activity",
  "sessions.budget",
  "sessions.apply",
  /** ADR-0162: „Erledigt“ setzt nur ein Mensch; ein Agent erreicht die Route und wird dort abgewiesen (Journal). */
  "sessions.done",
  "sessions.archive",
  /** EPIC-P29 T29.6: Setup-Retry führt genehmigte argv erneut aus — der Mensch entscheidet (ADR-0051 §3). */
  "workspace.retry",
  /** EPIC-P29 T29.6: Preview-Ticket für einen registrierten Service — das Handy des Menschen (auch via Fleet). */
  "workspace.preview",
  /** EPIC-P117 (ADR-0155 §3 „Rollen"): Zweitmeinung vorschauen — Mensch und Fleet; Agenten nie. */
  "sessions.second_opinion.preview",
  /** EPIC-P117 (ADR-0155 §3 „Rollen"): Zweitmeinung senden — nur der Mensch, kein Rückfall auf die Fallback-Regel. */
  "sessions.second_opinion.send",
  /** EPIC-P117 T117.11 (ADR-0155 §3 „Lebenszyklus"): einen Auftrag der Zweitmeinung abbrechen — nur der
   * Auftrag, nie die Quelle; Menschen und (ADR-0155 §4, T117.14) nichts sonst. */
  "sessions.second_opinion.abort",
  /** EPIC-P67 / ADR-0088: origin/Hauptbranch in eine Session einmischen —
   * Menschen (PWA-Knopf, Aktionsknopf der Benachrichtigung) und Agenten
   * (hubctl main-sync --apply, T67.9); History-Umschreibung gibt es nicht. */
  "main-sync.apply",
  "approvals.decide",
  "tokens.manage",
  "fleet.manage",
  "fleet.unpair",
  /** BUG-0311 (T-PJ1): Projektordner mit git init in den projectRoots dieses
   * Hosts anlegen — das Gerät des Menschen, auch über seinen Heim-Hub
   * (ADR-0017 führt „Projekte" in der Positivliste); Agenten nie. */
  "projects.create",
  "skills.write",
  "tools.ask",
  "attachments.upload",
  /** EPIC-P92 (ADR-0132): ein Ergebnis der eigenen Session dauerhaft sichern — Mensch/Flotte tun es,
   * ein Agent stellt den Antrag (die Benennung im Text ist sein wegloser Weg). */
  "artifacts.save",
  /** Nutzerfund 2026-11-23: Bilddatei von der Maschine *dieses* Hubs lesen
   * (Einfügen unter Linux/Wayland liefert nur einen Pfad). Nur ein Mensch an diesem
   * Hub — kein Agent, keine Flotte: ein fremder Hub darf keine Pfade hier wählen. */
  "files.readLocal",
  "files.writeWorkspace",
  "settings.manage",
  "actions.run",
  /** EPIC-P126 (ADR-0168): ein Befehl, den ein Mensch im Chat getippt hat — freie Shell, nur Mensch. */
  "shell.run",
  "drafts.write",
  "push.subscribe",
  "voice.transcribe",
  /** EPIC-P75 (ADR-0097): Sprachausgabe — der TTS-Dienst ist der Kanal eines
   * Menschen; Agenten, Flotte und Displays beschallen ihn nicht. */
  "voice.speak",
  /** EPIC-P10.5: the hub fetches and analyses a video — a person's request. */
  "media.analyze",
  /** BUG-0110 (T1.5/T3.9/T5.10): enhance/recommendation/feedback cost real
   * money (one-shot CLI runs) and write learning data — not a read. */
  "prompt.enhance",
  /** EPIC-P41 / ADR-0064: Definition, Aktivierung, Generation — ein Mensch entscheidet (K1). */
  "automations.manage",
  /** EPIC-P41 §3.3: Run jetzt ist seine eigene Operation und nutzt die vorhandene Approval-Pipeline. */
  "automations.runNow",
  "desktop.act",
  "desktop.companion",
  /** EPIC-P40 (ADR-0064 §4), EPIC-P60 (ADR-0077), EPIC-P83 (ADR-0123): Swarms starten/antworten/stopen darf nur der Mensch; Lesen dürfen Agenten. */
  "swarm.manage",
  /** EPIC-P60 (ADR-0077): Lese-Seite der Swarms — Allow-Set identisch zum bisherigen generischen `read` der Fläche (reine Benennung). */
  "swarm.read",
  /** EPIC-P83 (ADR-0119 §6): Team lesen — Agenten dürfen die Fläche der ihnen
   *  freigegebenen Aufgabe sehen (Server filtert), der Rest ist Menschen-Sache. */
  "team.read",
  /** EPIC-P83 (ADR-0119 §6): Team verwalten (anlegen, koppeln, Rollen, Widerruf) — nur der Mensch. */
  "team.manage",
  "knowledge.read",
  /** EPIC-P74: Notiz in eine Wissens-Quelle schreiben — schreibt in ein fremdes,
   * ggf. geteiltes Backend: IMMER Freigabe, auch für den Menschen am Panel
   * (EPIC-P74 §3.6 „Write-Pfad nie ohne Freigabe"). */
  "knowledge.add",
  /** EPIC-P80 (ADR-0118): Scan auslösen (Mensch/Fleet direkt, Agent erfragt) und lesen. */
  "scan.run",
  "scan.read",
  /**
   * EPIC-P96 T96.3 / ADR-0143: interne Child-Admission.
   * Über HTTP für niemanden (inkl. Mensch) — nur der Fabric-Broker intern.
   * Öffentliches `loops.start` bleibt unberührt; `agent:`/`bridge:` bleiben deny.
   */
  "fabric.childAdmit",
  /** EPIC-P96 T96.11: Fabric-Projekt lesen (DAG/Budget/Evidence/Blocker) — wie swarm.read. */
  "fabric.read",
  /** EPIC-P96 T96.11: Soft-Stop/Resume/Cancel — nur Mensch. */
  "fabric.control",
  /** EPIC-P96 T96.14: Fabric-Projekt anlegen (`POST /api/fabric/projects`) — nur Mensch; ADR-0143 Nachtrag 20.12.2026. */
  "fabric.create",
  /** EPIC-P125 (ADR-0167): die Einträge des Starters lesen — eine Menschenfläche, wie der Vault. */
  "apps.read",
  /** EPIC-P125 (ADR-0167): einen Eintrag am Rechner des Hubs starten — nur der Mensch. */
  "apps.start",
  /** ADR-0199: ein lokales Modell starten (`POST /api/chat/engines/<id>/start`) — nur der Mensch, es nimmt jeder anderen Session ihr Modell. */
  "engine.start",
] as const;
export type PolicyOperation = (typeof POLICY_OPERATIONS)[number];

const HUMAN: PolicyDecision = "allow";

/**
 * The table. Humans (and a home hub acting for them) act directly — the
 * emergency stop above all. An agent requests; a human decides.
 */
export const POLICY: Readonly<Record<PolicyOperation, Readonly<Record<TokenActorKind, PolicyDecision>>>> = {
  read: { human: HUMAN, fleet: "allow", agent: "allow", bridge: "deny", companion: "deny", display: "allow", reporter: "deny" },
  "sessions.create": { human: HUMAN, fleet: "allow", agent: "approve", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  /** EPIC-P19 (AC-P19-8): ein Loop hat Außenwirkung (Merge in `dark`) — nur ein Mensch am eigenen Gerät. */
  "loops.start": { human: HUMAN, fleet: "deny", agent: "deny", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  /** Legt eine Linie mit Repo-Token an (Außenwirkung auf dem Host): nur ein Mensch. */
  "loops.onboard": { human: HUMAN, fleet: "deny", agent: "deny", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  /** ADR-0043 (T26.5): Factory-Lauf = Treiber-Session im Projekt + Beobachter — Außenwirkung, nur ein Mensch. */
  "factory.start": { human: HUMAN, fleet: "deny", agent: "deny", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  /** ADR-0043 (T26.6): Steuerung aus fester Allowlist (Modus, Fortsetzen, Lauf beenden) — nur ein Mensch, jeder Befehl auditiert. */
  "factory.control": { human: HUMAN, fleet: "deny", agent: "deny", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  "sessions.prompt": { human: HUMAN, fleet: "allow", agent: "approve", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  /** Die Vormerkung gehört dem Menschen, der sie gemacht hat — der Heim-Hub darf
   * sie auf dem Partner-Rechner bedienen (Flotte: allow). Ein Agent schreibt der
   * Eingabewarteschlange eines Menschen nicht um. */
  "sessions.queue": { human: HUMAN, fleet: "allow", agent: "deny", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  "sessions.park": { human: HUMAN, fleet: "allow", agent: "approve", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  "sessions.resume": { human: HUMAN, fleet: "allow", agent: "deny", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  /** ADR-0076: work reports contain no commands and cannot resume a session.
   *  ADR-0164: der Melder einer Session — der Zugang, den der Hub ihrem Worker reicht — darf genau das. */
  "sessions.activity": { human: HUMAN, fleet: "allow", agent: "deny", bridge: "deny", companion: "deny", display: "deny", reporter: "allow" },
  "sessions.stop": { human: HUMAN, fleet: "allow", agent: "approve", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  "sessions.budget": { human: HUMAN, fleet: "allow", agent: "approve", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  "sessions.apply": { human: HUMAN, fleet: "allow", agent: "deny", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  "sessions.done": { human: HUMAN, fleet: "allow", agent: "approve", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  "sessions.archive": { human: HUMAN, fleet: "allow", agent: "deny", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  /** T29.6/ADR-0051 §3: „Retry nur menschlich" — keine zweite Ausführung durch Agenten, Displays oder die Fleet. */
  "workspace.retry": { human: HUMAN, fleet: "deny", agent: "deny", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  /** EPIC-P67 / ADR-0088: origin/Hauptbranch in eine Session einmischen —
   * ein Mensch entscheidet (PWA-Knopf, Aktionsknopf, hubctl mit Menschen-
   * Token). Agenten fragen über den Verlauf/GOTO, schreiben nie direkt
   * (Policy-Invariante „an agent never writes directly"); GET bleibt read. */
  "main-sync.apply": { human: HUMAN, fleet: "deny", agent: "deny", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  /** T29.6/ADR-0051 §6: Preview eines registrierten Service — ein Mensch (ggf. über den Heim-Hub), sonst niemand. */
  "workspace.preview": { human: HUMAN, fleet: "allow", agent: "deny", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  /** EPIC-P117 (ADR-0155 §3): Vorschau sehen Mensch und Fleet — der Versand bleibt beim Menschen am eigenen Hub. */
  "sessions.second_opinion.preview": { human: HUMAN, fleet: "allow", agent: "deny", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  "sessions.second_opinion.send": { human: HUMAN, fleet: "deny", agent: "deny", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  "sessions.second_opinion.abort": { human: HUMAN, fleet: "deny", agent: "deny", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  "approvals.decide": { human: HUMAN, fleet: "allow", agent: "deny", bridge: "deny", companion: "deny", display: "allow", reporter: "deny" },
  "tokens.manage": { human: HUMAN, fleet: "deny", agent: "deny", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  "fleet.manage": { human: HUMAN, fleet: "deny", agent: "deny", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  /** A paired home hub removes its own pairing (ADR-0017). */
  "fleet.unpair": { human: HUMAN, fleet: "allow", agent: "deny", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  /** BUG-0311 (T-PJ1): git init in den projectRoots dieses Hosts — Mensch
   * oder Fleet-Handy (ADR-0017 Positivliste „Projekte"); Agenten nie. */
  "projects.create": { human: HUMAN, fleet: "allow", agent: "deny", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  "skills.write": { human: HUMAN, fleet: "allow", agent: "deny", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  /** T7.2: a provider asks before a tool runs — the bridge's only job. */
  "tools.ask": { human: "deny", fleet: "deny", agent: "deny", bridge: "allow", companion: "deny", display: "deny", reporter: "deny" },
  /** T7.10: files into sessions — from a person's device (or their home hub). */
  "attachments.upload": { human: HUMAN, fleet: "allow", agent: "deny", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  /** EPIC-P92: Snapshot eines Ergebnisses in den Anhang-Speicher — nur die eigene Session, nie ein fremder Upload. */
  "artifacts.save": { human: HUMAN, fleet: "allow", agent: "approve", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  /** Lokaler Dateileser: nur dieses Hub, nur von Hand. */
  "files.readLocal": { human: HUMAN, fleet: "deny", agent: "deny", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  "files.writeWorkspace": { human: HUMAN, fleet: "deny", agent: "deny", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  /** T7.10: hub settings incl. the Gemini key — this hub's own devices only. */
  "settings.manage": { human: HUMAN, fleet: "deny", agent: "deny", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  /** T7.6: registered test/git/tool actions — a person's button. An agent
   * runs its tools inside its own harness, gated there (T7.2). */
  "actions.run": { human: HUMAN, fleet: "allow", agent: "deny", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  /** EPIC-P126 (ADR-0168): freie Shell vom Gerät — genau ein Fall: von einem Menschen getippt
   * und gesendet. Keine Flotte, kein Agent, keine Brücke, kein Begleiter, kein Display, kein Reporter. */
  "shell.run": { human: HUMAN, fleet: "deny", agent: "deny", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  /** T8.4: a person's unsent reply — agents neither read nor write it. */
  // ADR-0069: Display may fill the shared composer draft (never auto-send).
  "drafts.write": { human: HUMAN, fleet: "allow", agent: "deny", bridge: "deny", companion: "deny", display: "allow", reporter: "deny" },
  /** T8.3: a device subscribes itself to Web Push. */
  "push.subscribe": { human: HUMAN, fleet: "deny", agent: "deny", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  /** T10.2: a person's own voice — not something an agent sends in. */
  "voice.transcribe": { human: HUMAN, fleet: "allow", agent: "deny", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  /** EPIC-P75 (ADR-0097): read-aloud goes to a person's ears — not an agent
   * output channel, not fleet/display speakers. */
  "voice.speak": { human: HUMAN, fleet: "deny", agent: "deny", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  /** EPIC-P10.5: the hub fetches and analyses a video — a person's request. */
  "media.analyze": { human: HUMAN, fleet: "allow", agent: "deny", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  /** BUG-0110: paid CLI runs and the learning log — not a read operation.
   * Agent and display are denied (ADR-0048 invariant); humans and their fleet
   * keep the buttons. */
  "prompt.enhance": { human: HUMAN, fleet: "allow", agent: "deny", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  /** ADR-0064: Aktivieren/definieren nur Mensch (auch via Fleet-Handy); Agenten nie. */
  "automations.manage": { human: HUMAN, fleet: "allow", agent: "deny", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  /** EPIC-P41 §3.3: Run jetzt — gleiche Actor-Regel wie die Aktivisierung. */
  "automations.runNow": { human: HUMAN, fleet: "allow", agent: "deny", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  /** EPIC-P11: a person's dictation typed on a PC — never an agent's. */
  "desktop.act": { human: HUMAN, fleet: "deny", agent: "deny", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  /** EPIC-P11: the companion fetches its work and reports — its only job. */
  "desktop.companion": { human: "deny", fleet: "deny", agent: "deny", bridge: "deny", companion: "allow", display: "deny", reporter: "deny" },
  /** EPIC-P125 (ADR-0167): Die Einträge des Starters sind die Apps des Menschen — kein Agent, keine Flotte, kein Display. */
  "apps.read": { human: HUMAN, fleet: "deny", agent: "deny", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  /** EPIC-P125 (ADR-0167): Ein Start öffnet ein Fenster am Rechner des Menschen — nur der Mensch selbst. */
  "apps.start": { human: HUMAN, fleet: "deny", agent: "deny", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  /** ADR-0199: Der Wechsel stoppt das laufende Modell für alle — nur der Mensch selbst. */
  "engine.start": { human: HUMAN, fleet: "deny", agent: "deny", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  /** EPIC-P40/EPIC-P60 (ADR-0064 §4, ADR-0077): Swarms verwalten — nur der Mensch. */
  "swarm.manage": { human: HUMAN, fleet: "deny", agent: "deny", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  /** EPIC-P60 (ADR-0077): Swarms lesen — wie das bisherige generische `read` der Fläche. */
  "swarm.read": { human: HUMAN, fleet: "allow", agent: "allow", bridge: "deny", companion: "deny", display: "allow", reporter: "deny" },
  /** EPIC-P83 (ADR-0119 §6): Team lesen — Agent gefiltert (nur Aufgabe der eigenen Session), Rest wie `read`. */
  "team.read": { human: HUMAN, fleet: "allow", agent: "allow", bridge: "deny", companion: "deny", display: "allow", reporter: "deny" },
  /** EPIC-P83 (ADR-0119 §6): Team verwalten — nur der Mensch; Einladung und Rechteausweitung brauchen Passkey/hubctl. */
  "team.manage": { human: HUMAN, fleet: "deny", agent: "deny", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  /** EPIC-P74 (ADR-0096 Nachtrag): Lesen/Befragen wie das generische `read`
   * der Fläche — Quellen-Verwaltung bleibt settings.manage (deny für Agenten). */
  "knowledge.read": { human: HUMAN, fleet: "allow", agent: "allow", bridge: "deny", companion: "deny", display: "allow", reporter: "deny" },
  /** EPIC-P74: Schreiben in den Brain — Agent fragt an (approve), Mensch/Fleet
   * legt an; die Route legt für jeden Akteur eine Freigabe an (ein Code-Pfad). */
  "knowledge.add": { human: HUMAN, fleet: "allow", agent: "approve", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  /** EPIC-P80 (ADR-0118): Scan auslösen — Mensch/Fleet dürfen (Standard-Profil),
   * Agenten erfragen es; riskante Tools gehen ohnehin über den Approval-Weg (D4). */
  "scan.run": { human: HUMAN, fleet: "allow", agent: "approve", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  /** EPIC-P80 (ADR-0118): Status, Targets und Jobs lesen — wie das generische `read`. */
  "scan.read": { human: HUMAN, fleet: "allow", agent: "allow", bridge: "deny", companion: "deny", display: "allow", reporter: "deny" },
  /** EPIC-P96 T96.3: Child-Admission nur intern — HTTP-Matrix durchgängig deny. */
  "fabric.childAdmit": { human: "deny", fleet: "deny", agent: "deny", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  "fabric.read": { human: HUMAN, fleet: "allow", agent: "allow", bridge: "deny", companion: "deny", display: "allow", reporter: "deny" },
  "fabric.control": { human: HUMAN, fleet: "deny", agent: "deny", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
  "fabric.create": { human: HUMAN, fleet: "deny", agent: "deny", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" },
};

export function policyFor(operation: PolicyOperation, label: string | null | undefined): PolicyDecision {
  const kind = actorKind(label);
  return kind === "automation" ? "deny" : POLICY[operation][kind];
}

/** ADR-0129 §5: die einzige Aktion des internen Akteurs `automation`. Jede Erweiterung braucht einen neuen ADR. */
export const AUTOMATION_GRANT = { operation: "loops.start", loop: "ralph-hub", mode: "dark" } as const;

/** Interne Prüfung vor dem Dispatch; `projectAllowed` heißt: in `darkFactory.projects`. */
export function automationPolicyFor(operation: PolicyOperation, scope: { loop?: string; mode?: string; projectAllowed?: boolean }): "allow" | "deny" {
  const granted = operation === AUTOMATION_GRANT.operation && scope.loop === AUTOMATION_GRANT.loop && scope.mode === AUTOMATION_GRANT.mode && scope.projectAllowed === true;
  return granted ? "allow" : "deny";
}

/**
 * ADR-0143 / T96.3: einzige interne Aktion für Child-Admission.
 * Keine HTTP-Akteure; `agent:`/`bridge:` bleiben über `policyFor` deny.
 * Jede Erweiterung der öffentlichen Matrix braucht einen neuen ADR.
 */
export const FABRIC_CHILD_GRANT = { operation: "fabric.childAdmit" as const };

/**
 * Interne Prüfung vor Child-Admission (Capability-Broker).
 * `fabricEnabled` = frischer Not-Aus (wie `darkFactory.enabled`); `parentActive` = Parent nicht revoked.
 */
export function fabricChildPolicyFor(
  operation: PolicyOperation,
  scope: { fabricEnabled?: boolean; parentActive?: boolean; projectAllowed?: boolean },
): "allow" | "deny" {
  const granted =
    operation === FABRIC_CHILD_GRANT.operation &&
    scope.fabricEnabled === true &&
    scope.parentActive === true &&
    scope.projectAllowed === true;
  return granted ? "allow" : "deny";
}
