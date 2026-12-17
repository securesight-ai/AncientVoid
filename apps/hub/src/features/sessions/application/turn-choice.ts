/**
 * EPIC-P117 T117.4 / ADR-0155 §2 — die Einmalwahl im Hub, soweit sie I/O braucht: die Prüfung vor
 * dem Queue-Zweig (Journal, Warteschlange, Endpunkt, Katalog), die Auftrags-ID mit Hash und Stand
 * in `session_inputs` und die Schritte 1, 2 und 4 des Ablaufs `restart` — Absicht dauerhaft,
 * Stopp über den normalen Weg, Abschluss. Schritt 3 (Wieder-Öffnen) bleibt beim Aufrufer in
 * `SessionSteer.steerNow`, damit es nur einen Wieder-Öffnen-Pfad gibt.
 */
import { isCompactionCommand, type Ack, type ModelOption } from "@ancientvoid/contracts";
import { TURN_CHOICE_DETAILS, knownTurnChoice, turnChoiceFingerprint, type TurnChoiceInput } from "../domain/turn-choice.ts";
import { technicalTarget } from "../domain/technical-target.ts";
import type { LiveSession } from "../domain/session-state.ts";
import type { SessionQueue } from "../domain/session-queue.ts";
import type { AdapterPort, EventLog, SessionInputs } from "./ports.ts";

export interface TurnChoiceDeps {
  inputs: SessionInputs;
  store: EventLog;
  registry: AdapterPort;
  queue: SessionQueue;
  /** Der Modell-Endpunkt der Session ist belegt (Inferenz-Pforte). */
  inferenzVoll: (session: LiveSession) => boolean;
  sha256Hex: (content: string) => string;
  emitSystem: (session: LiveSession, kind: string, payload: Record<string, unknown>) => Promise<void>;
  /** Der normale Stopp-Weg (Session-Halt) — nie ein Kill im Adapter (ADR-0155, „Verworfene Wege“). */
  stop: (sessionId: string, actor?: string) => Promise<Ack>;
}

/** Was der Abschluss einer Einmalwahl an Meta braucht: die Auftrags-ID (Zeile) und eine erteilte Freigabe (Echo). */
interface FinishMeta {
  inputId?: string | undefined;
  approvalId?: string | undefined;
}

/** ADR-0155 §2: laufender Zug — hier wird die Einmalwahl abgelehnt, nicht vorgemerkt. */
const LAUFENDER_ZUG: ReadonlySet<string> = new Set(["starting", "working", "waiting_approval"]);

export class TurnChoice {
  private readonly deps: TurnChoiceDeps;
  constructor(deps: TurnChoiceDeps) {
    this.deps = deps;
  }

  /** Der bekannte Stand einer Auftrags-ID — Konflikt, „in flight“ oder „duplicate“; null = frei. */
  known(sessionId: string, input: TurnChoiceInput, inputId: string): Ack | null {
    return knownTurnChoice(this.deps.inputs.row(sessionId, inputId), this.deps.sha256Hex(turnChoiceFingerprint(input)));
  }

  /** Alles, was die Einmalwahl an der Session ablehnt — in der Reihenfolge des Briefs; null = darf zustellen. */
  async refusal(session: LiveSession, input: TurnChoiceInput, wantsNow: boolean): Promise<string | null> {
    if (technicalTarget(await this.deps.store.replay(session.record.id))) return TURN_CHOICE_DETAILS.technischesZiel;
    const status = session.record.status;
    // `stopping`: ein Stop läuft — ein zweiter Prozess auf dieselbe native Session wäre ADR-0074.
    if (status === "stopping") return TURN_CHOICE_DETAILS.wirdBeendet;
    if (LAUFENDER_ZUG.has(status)) return TURN_CHOICE_DETAILS.zugLaueft;
    if (wantsNow) return TURN_CHOICE_DETAILS.jetztSenden;
    if (this.deps.inferenzVoll(session)) return TURN_CHOICE_DETAILS.endpunktBelegt;
    if (this.deps.queue.count(session.record.id) > 0) return TURN_CHOICE_DETAILS.warteschlangeLeer;
    if (isCompactionCommand(input.text)) return TURN_CHOICE_DETAILS.kompaktion;
    return this.notOffered(session.record.adapter, input.model);
  }

  /**
   * Schritt 1 und 2: Absicht dauerhaft (Zeile `pending`, dann `session.turn_model`), danach der
   * normale Stopp. null = weiter mit dem Wieder-Öffnen; ein Ack = bekannter Stand, Konflikt oder
   * gescheiterter Stopp (Zeile `failed`, nichts wurde gesendet).
   */
  async begin(session: LiveSession, input: TurnChoiceInput, actor: string | undefined, inputId: string | undefined): Promise<Ack | null> {
    if (inputId !== undefined && !this.deps.inputs.claim(session.record.id, inputId, this.deps.sha256Hex(turnChoiceFingerprint(input)))) {
      return this.known(session.record.id, input, inputId) ?? { ok: false, detail: TURN_CHOICE_DETAILS.inputInFlight };
    }
    try {
      await this.deps.emitSystem(session, "session.turn_model", { inputId: inputId ?? null, model: input.model });
    } catch (err) {
      return this.fail(session, input, actor, inputId, `Die Absicht ließ sich nicht journalisieren — nichts wurde gesendet: ${errorText(err)}`);
    }
    if (session.handle) {
      const stopped = await this.deps.stop(session.record.id, actor).then(
        (ack) => (ack.ok ? null : (ack.detail ?? "Grund unbekannt")),
        (err: unknown) => errorText(err),
      );
      if (stopped !== null) return this.fail(session, input, actor, inputId, `Stopp fehlgeschlagen — nichts wurde gesendet: ${stopped}`);
    }
    return null;
  }

  /** Schritt 4: der Ack trägt die Zeile und das Echo `session.steer.model` — `pending` bleibt, solange der Ack offen ist. */
  async finish(session: LiveSession, input: TurnChoiceInput, actor: string | undefined, meta: FinishMeta, ack: Ack): Promise<void> {
    if (meta.inputId !== undefined) this.deps.inputs.settle(session.record.id, meta.inputId, ack.ok ? "accepted" : "failed");
    await this.deps.emitSystem(session, "session.steer", {
      steerKind: "prompt",
      ok: ack.ok,
      actor: actor ?? null,
      model: input.model,
      ...(meta.approvalId !== undefined ? { approvalId: meta.approvalId } : {}),
      ...(ack.ok ? {} : { detail: ack.detail ?? null }),
    });
  }

  /** null = der Adapter meldet keinen Katalog (keine Prüfung); sonst der Satz, wenn die ID nicht darin steht oder er nicht lesbar ist. */
  private async notOffered(adapterId: string, model: string): Promise<string | null> {
    const adapter = this.deps.registry.get(adapterId)?.adapter;
    const models = adapter?.models?.bind(adapter);
    if (!models) return null;
    let catalog: readonly ModelOption[] | null;
    try {
      catalog = await models();
    } catch {
      return TURN_CHOICE_DETAILS.katalogUnlesbar(adapterId);
    }
    return catalog && catalog.length > 0 && !catalog.some((option) => option.id === model)
      ? TURN_CHOICE_DETAILS.nichtAngeboten(adapterId, model)
      : null;
  }

  /** Aus Schritt 1 oder 2 gescheitert: Zeile `failed`, das Echo nennt den Grund. */
  private async fail(session: LiveSession, input: TurnChoiceInput, actor: string | undefined, inputId: string | undefined, detail: string): Promise<Ack> {
    const ack = { ok: false, detail };
    await this.finish(session, input, actor, { inputId }, ack);
    return ack;
  }
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
