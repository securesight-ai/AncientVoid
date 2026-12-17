/**
 * EPIC-P117 T117.10 / ADR-0155 §3 „Ziel“ und „Isolation“: der Start des isolierten Ziels — hier nur
 * die Zielform, der Lebenszyklus ist T117.11. Ein leeres Verzeichnis als Projekt, kein Arbeitsbaum,
 * keine Anhänge, der Prompt wortgleich, `session.created` mit dem Merkmal der technischen Session.
 *
 * Der Erfolg wird gemeldet — die Ziel-Session oder ein benannter Fehler —, denn `create` löst auch
 * dann auf, wenn der Start scheiterte. Kein I/O, keine Uhr: Verzeichnis, Journal und Start sind Häfen.
 */
import type { HarnessFeatures, NormalizedEvent, SecondOpinionRequest, SecondOpinionSubject, SessionRecord } from "@ancientvoid/contracts";
import { createSecondOpinionState, foldSecondOpinions } from "../domain/session-links.ts";
import { technicalTarget } from "../domain/technical-target.ts";
import type { LiveSession, SessionCreateOptions } from "../domain/session-state.ts";
import type { SecondOpinionDirs } from "./second-opinion-ports.ts";

type IsolatedTargetFailure = "target_unavailable" | "target_not_isolated" | "source_is_target" | "content_mismatch" | "start_failed" | "request_closed";

/** Die Ziel-Session — oder ein gemeldeter Fehler; nie ein stilles Auflösen. */
export type IsolatedTargetStart =
  | { ok: true; session: SessionRecord }
  | { ok: false; reason: IsolatedTargetFailure; detail: string };

export interface IsolatedTargetDeps {
  dirs: SecondOpinionDirs;
  /** sha256 (Hex) über UTF-8 — der Prompt muss den Hash tragen, den die Freigabe deckt. */
  sha256(text: string): string;
  create(spec: unknown, actor?: string, options?: SessionCreateOptions): Promise<SessionRecord>;
  /** Fähigkeiten eines registrierten Adapters; null = nicht registriert. */
  featuresOf(adapterId: string): HarnessFeatures | null;
  replay(sessionId: string): Promise<NormalizedEvent[]>;
  get(sessionId: string): SessionRecord | undefined;
  live(sessionId: string): LiveSession | undefined;
  emitSystem(session: LiveSession, kind: string, payload: Record<string, unknown>): Promise<void>;
  appendCold(record: SessionRecord, kind: string, payload: Record<string, unknown>): Promise<void>;
}

/** Der Titel des Ziels nennt nur den Bezug — nie Inhalt der Auswahl. */
function titel(subject: SecondOpinionSubject): string {
  return "seq" in subject ? `Zweitmeinung · Nachricht #${subject.seq}` : `Zweitmeinung · Diff ${subject.baseRef} → ${subject.headSha.slice(0, 12)}`;
}

const meldung = (err: unknown): string => (err instanceof Error ? err.message : String(err)).slice(0, 500);

export class IsolatedTargetStarter {
  private readonly deps: IsolatedTargetDeps;
  constructor(deps: IsolatedTargetDeps) {
    this.deps = deps;
  }

  /**
   * Startet das Ziel eines journalisierten Auftrags: Quelle `source`, Absicht `request`, der Prompt wortgleich.
   * `nurOffen` (T117.11): unmittelbar vor dem Anlegen wird gelesen, ob der Auftrag an der Quelle noch `vorbereitet` ist —
   * ein Abbruch, der bis dahin gewann, startet nie (ADR-0155 §3 „Lebenszyklus").
   */
  async start(source: SessionRecord, request: SecondOpinionRequest, prompt: string, actor?: string, optionen?: { nurOffen?: boolean }): Promise<IsolatedTargetStart> {
    const refuse = (reason: IsolatedTargetFailure, detail: string): IsolatedTargetStart => ({ ok: false, reason, detail });
    if (request.sourceSessionId !== source.id) throw new Error("Der Auftrag gehört zu einer anderen Quelle.");
    // ADR-0155 §3 „Isolation“: nur Adapter mit `isolatedReview === true` — fehlt die Fähigkeit, bleibt das Ziel gesperrt, bevor etwas entsteht.
    const features = this.deps.featuresOf(request.adapter);
    if (!features) return refuse("target_unavailable", `Adapter „${request.adapter}“ ist an diesem Hub nicht registriert.`);
    if (features.isolatedReview !== true) {
      return refuse("target_not_isolated", `Adapter „${request.adapter}“ liest keine isolierte Zweitmeinung (es fehlt isolatedReview).`);
    }
    // Keine Rekursion: eine Zweitmeinung einer Zweitmeinung gibt es nicht — am letzten Ort vor dem Start.
    if (technicalTarget(await this.deps.replay(source.id))) {
      return refuse("source_is_target", "Eine Zweitmeinung einer Zweitmeinung gibt es nicht — diese Session ist selbst technisches Ziel.");
    }
    // Wortgleich: was gesendet wird, ist genau das, was die Freigabe deckt (ADR-0155 §3 „Wortgleich“).
    if (this.deps.sha256(prompt) !== request.contentHash) {
      return refuse("content_mismatch", "Der Prompt stimmt nicht mit dem Hash des Auftrags überein — es wird nichts gesendet.");
    }
    let dir: string;
    try {
      dir = await this.deps.dirs.make(request.requestId);
    } catch (err) {
      return refuse("start_failed", `Ziel-Verzeichnis nicht angelegt: ${meldung(err)}`);
    }
    if (optionen?.nurOffen && !(await this.auftragOffen(source.id, request.requestId))) {
      await this.deps.dirs.remove(dir);
      return refuse("request_closed", "Der Auftrag ist an der Quelle nicht mehr offen — das Ziel startet nicht.");
    }
    const record = await this.anlegen(source, request, prompt, dir, actor);
    if ("reason" in record) {
      await this.deps.dirs.remove(dir);
      return record;
    }
    const stand = this.deps.get(record.id) ?? record;
    if (stand.status === "error" || stand.status === "stopped") {
      // `create` löst auch nach gescheitertem Start auf — der Grund steht im Journal des Ziels.
      const failed = (await this.deps.replay(record.id)).findLast((event) => event.payload.kind === "session.start_failed");
      await this.deps.dirs.remove(dir);
      return refuse("start_failed", failed ? meldung(failed.payload.error) || "Start fehlgeschlagen." : `Das Ziel steht auf „${stand.status}“, ohne gestartet zu haben.`);
    }
    await this.ankunft(record, request, source.id);
    return { ok: true, session: stand };
  }

  /** Steht der Auftrag an der Quelle noch auf `vorbereitet`? Das Journal ist die einzige Wahrheit (K7). */
  private async auftragOffen(sourceId: string, requestId: string): Promise<boolean> {
    const events = (await this.deps.replay(sourceId)).sort((a, b) => a.seq - b.seq);
    return foldSecondOpinions(createSecondOpinionState(), events).requests.find((link) => link.requestId === requestId)?.state === "vorbereitet";
  }

  private async anlegen(source: SessionRecord, request: SecondOpinionRequest, prompt: string, dir: string, actor: string | undefined): Promise<SessionRecord | Extract<IsolatedTargetStart, { ok: false }>> {
    try {
      // `naming` verhindert auch die KI-Titel-Anfrage: der Prompt des Ziels reist nirgends hin.
      return await this.deps.create(
        {
          adapter: request.adapter,
          project: dir,
          prompt,
          ...(request.model !== null ? { model: request.model } : {}),
          args: { secondOpinion: { requestId: request.requestId, sourceSessionId: source.id } },
        },
        actor,
        {
          allowSecrets: true,
          workInProject: true,
          naming: { title: titel(request.subject), originIntent: null, focus: null, handoverFrom: source.id },
          technical: { kind: "second_opinion", requestId: request.requestId },
        },
      );
    } catch (err) {
      return { ok: false, reason: "start_failed", detail: `Ziel nicht gestartet: ${meldung(err)}` };
    }
  }

  /** Die Ankunft am Ziel (T117.7): verknüpft es mit seiner Quelle — live über sein Abo, kalt ohne laufenden Prozess. */
  private async ankunft(record: SessionRecord, request: SecondOpinionRequest, fromSessionId: string): Promise<void> {
    const payload = { requestId: request.requestId, fromSessionId };
    const live = this.deps.live(record.id);
    if (live) await this.deps.emitSystem(live, "session.second_opinion_in", payload);
    else await this.deps.appendCold(record, "session.second_opinion_in", payload);
  }
}
