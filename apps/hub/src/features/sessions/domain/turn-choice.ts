/**
 * EPIC-P117 T117.4 / ADR-0155 §2 — die Einmalwahl als reine Regel: was ein Prompt mit `model`
 * ist, mit welchen Sätzen der Hub ablehnt, woran man ein technisches Ziel erkennt, wie die
 * Auftrags-ID eine Anfrage wiedererkennt und wer sie wählen darf. Kein I/O, keine Uhr —
 * Prompt-Pfad und freigegebener Weg brauchen dieselben Sätze.
 */
import { actorKind, type Ack, type NormalizedEvent, type SteerInput } from "@ancientvoid/contracts";
import { createLeadState, foldLead } from "./session-links.ts";

/** Ein Prompt mit `model` — die Wahl gilt für genau diesen Zug. */
export type TurnChoiceInput = Extract<SteerInput, { kind: "prompt" }> & { model: string };

export function isTurnChoice(input: SteerInput): input is TurnChoiceInput {
  return input.kind === "prompt" && typeof input.model === "string";
}

/** Stand der Zeile `session_inputs` einer Einmalwahl. Alles andere — normaler Prompt, Alter Bestand — ist `accepted` ohne Hash. */
type InputState = "pending" | "accepted" | "failed";

/** Eine Zeile `session_inputs`, wie der Hub sie liest: ohne Hash (Alter Bestand) oder mit Hash und Stand einer Einmalwahl. */
export interface InputRow {
  content_hash: string | null;
  state: InputState;
}

export const TURN_CHOICE_DETAILS = {
  nurMensch: "Die Einmalwahl trifft nur ein Mensch — Agenten und Fremdhost-Ziele dürfen kein Modell für einen einzelnen Zug wählen.",
  technischesZiel: "Diese Session ist ein technisches Ziel (Zweitmeinung oder gesperrte Führung) — hier gibt es keine Einmalwahl.",
  zugLaueft: "Die Einmalwahl braucht eine ruhige Session — es läuft gerade ein Zug. Warte, bis er beendet ist.",
  wirdBeendet: "Die Einmalwahl braucht eine ruhige Session — sie wird gerade beendet. Kurz warten und erneut senden.",
  jetztSenden: "Die Einmalwahl lässt sich nicht „jetzt“ senden — der Prompt würde sonst sofort gedacht. Bitte ohne „Jetzt senden“ wiederholen.",
  endpunktBelegt: "Die Einmalwahl wird nicht vorgemerkt — der Modell-Endpunkt ist gerade belegt. Später erneut senden.",
  warteschlangeLeer: "Die Einmalwahl braucht eine leere Warteschlange — zuerst die vorgemerkten Prompts senden oder entfernen.",
  kompaktion: "Die Einmalwahl gilt für einen Prompt — /compact läuft ohne Modellwahl.",
  nichtAngeboten: (adapter: string, model: string) =>
    `Die Einmalwahl nimmt nur Modelle aus dem Katalog von „${adapter}“ — „${model}“ wird dort nicht angeboten.`,
  katalogUnlesbar: (adapter: string) =>
    `Der Modellkatalog von „${adapter}“ ist nicht abrufbar — die Einmalwahl bleibt gesperrt, bis er wieder lesbar ist.`,
  inputConflict: "input conflict — dieselbe Anfrage-ID mit anderem Inhalt",
  inputInFlight: "input in flight — outcome of the earlier attempt is unknown",
} as const;

/** ADR-0155 §3: diese Argumente setzt nur der Hub — auf dem Wieder-Öffnen-Weg der Einmalwahl. */
const INTERNAL_SESSION_ARGS: readonly string[] = ["turnModel", "oneTurn"];

/** Der Satz, mit dem ein Start oder ein steer abgelehnt wird, der interne `args` von außen trägt; null = nichts davon dabei. */
export function internalArgsRefusal(args: unknown): string | null {
  if (!args || typeof args !== "object") return null;
  const keys = INTERNAL_SESSION_ARGS.filter((key) => key in (args as Record<string, unknown>));
  return keys.length === 0 ? null : `„${keys.join("“, „")}“ unter args sind interner Aufruf — das setzt nur der Hub selbst (ADR-0155).`;
}

/**
 * Am Eingang von `steer()`, vor der Session-Kette und jedem `await`: was eine Eingabe von außen
 * schon am Aufrufer scheitert. Der freigegebene Agentenpfad läuft nicht durch `refuseSteer`,
 * deshalb steht die Prüfung der Einmalwahl hier und nicht an der Fähigkeit.
 */
export function steerEntryRefusal(input: SteerInput, actor: string | undefined): string | null {
  const internal = internalArgsRefusal((input as { args?: unknown }).args);
  if (internal) return internal;
  if (isTurnChoice(input) && actorKind(actor) !== "human") return TURN_CHOICE_DETAILS.nurMensch;
  return null;
}

/** ADR-0155 §3/§4: ein technisches Ziel nimmt keine Einmalwahl — erkannt am eigenen Journal (K7). */
export function technicalTarget(events: readonly NormalizedEvent[]): boolean {
  if (foldLead(createLeadState(), events).state === "locked") return true;
  return events.some((event) => event.type === "system" && event.payload.kind === "session.created" && event.payload.technical != null);
}

/** Schlüssel sortiert, damit dieselbe Anfrage immer denselben Hash ergibt — dieselbe Form wie das Freigabe-Journal (`approvals/application/operation-store.ts`). */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : 1));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/**
 * Die Anfrage in kanonischem JSON — Text, Anhänge (ihre IDs) und Modell. Was der Adapter
 * schließlich bekommt (Regeln-Block, Zugriffshinweis) gehört nicht dazu: Die ID bindet,
 * was der Mensch abgeschickt hat.
 */
export function turnChoiceFingerprint(input: TurnChoiceInput): string {
  return canonical({ text: input.text, attachments: input.attachments?.map((a) => a.id) ?? null, model: input.model });
}

/** Der bekannte Stand einer Auftrags-ID (ADR-0155 §2, „Auftrags-ID und Konflikt“); null = frei. Ohne Hash gilt sie wie bisher als angesehen. */
export function knownTurnChoice(row: InputRow | undefined, contentHash: string): Ack | null {
  if (!row) return null;
  if (row.content_hash !== null && row.content_hash !== contentHash) return { ok: false, detail: TURN_CHOICE_DETAILS.inputConflict };
  if (row.state === "pending") return { ok: false, detail: TURN_CHOICE_DETAILS.inputInFlight };
  if (row.state === "failed") return null;
  return { ok: true, detail: "duplicate input ignored" };
}
