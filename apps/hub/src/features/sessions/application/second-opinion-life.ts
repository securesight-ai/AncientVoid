/**
 * EPIC-P117 T117.11 / ADR-0155 §3 „Lebenszyklus" und Zustandsübergänge: der Auftrag der Zweitmeinung nach
 * `vorbereitet` — das Ziel anlegen (T117.10), `gestartet` oder `fehlgeschlagen` an der Quelle tragen, das
 * Ziel begleiten (Bestätigung der Isolation, Zugende, Fehler) und das Ergebnis als Blob **an der Quelle**
 * ablegen. Gesteuert wird nur der Auftrag, nie die Quelle. Kein I/O, keine Uhr: Journal, Abo, Stopp, Blob
 * und Verzeichnis sind Häfen (gebunden in `second-opinion-life-binding.ts`).
 */
import { SECOND_OPINION_FINAL, type NormalizedEvent, type SecondOpinionRequest, type SecondOpinionResult, type SecondOpinionState, type SessionRecord } from "@ancientvoid/contracts";
import { createSecondOpinionState, foldSecondOpinions, type SecondOpinionLink } from "../domain/session-links.ts";
import { secondOpinionZielStand, type SecondOpinionZielStand } from "../domain/second-opinion-target.ts";
import type { Clock } from "../domain/clock.ts";
import type { IsolatedTargetStart } from "./isolated-target.ts";
import type { SecondOpinionOrder, SecondOpinionStarter } from "./second-opinion-ports.ts";

const ENDE: ReadonlySet<string> = new Set(SECOND_OPINION_FINAL);
const BYTE = new TextEncoder();

/** Zeitgeber (für die Frist des Auftrags): Tests stellen sie, sonst nimmt die Bindung die des Knotens. */
export interface SecondOpinionTimers {
  set(ms: number, fn: () => void): unknown;
  clear(handle: unknown): void;
}

export interface SecondOpinionLifeDeps {
  /** T117.10: das Ziel anlegen — nur, wenn der Auftrag an der Quelle noch offen ist. */
  startTarget(source: SessionRecord, request: SecondOpinionRequest, prompt: string, actor: string | undefined): Promise<IsolatedTargetStart>;
  get(sessionId: string): SessionRecord | undefined;
  replay(sessionId: string): Promise<NormalizedEvent[]>;
  readBlobText(sessionId: string, hash: string): Promise<string | null>;
  /** Eintrag an der Quelle — live über ihr Abo, kalt ohne laufenden Prozess. */
  journal(record: SessionRecord, payload: Record<string, unknown>): Promise<void>;
  /** Benachrichtigung über jedes neue Ereignis einer lebenden Session; zurück: das Ende des Abos. */
  subscribe(sessionId: string, cb: () => void): () => void;
  /** Stoppt genau diese Session (nur das Ziel, nie die Quelle). */
  stop(sessionId: string, actor?: string): Promise<unknown>;
  writeBlobRef(sourceId: string, data: string): Promise<string>;
  /** Gibt das leere Verzeichnis des Ziels frei; meldet einen Fehlschlag, wirft nie. */
  releaseDir(path: string): Promise<void>;
  timers: SecondOpinionTimers;
  clock: Clock;
  /** Frist eines Auftrags ab `gestartet` (ADR-0155 §3: 10 Minuten; Konfiguration `secondOpinionTimeoutMinutes`). */
  timeoutMs: number;
  warn(msg: string, fields: Record<string, unknown>): void;
}

/** Standereignis an der Quelle — die Form des Vertrags (`SecondOpinionEvent`), ohne `kind`. */
interface Stand {
  requestId: string;
  state: SecondOpinionState;
  targetSessionId?: string;
  result?: SecondOpinionResult;
  reason?: string;
}

/** Ein begleiteter Auftrag dieses Hub-Laufs. */
interface Lauf {
  sourceId: string;
  requestId: string;
  targetId: string;
  /** Prüfungen nacheinander — nie zwei Einträge für denselben Zug. */
  kette: Promise<void>;
  /** Das letzte Seq des Ziels, das dieser Lauf gesehen hat. */
  gesehen: number;
  /** Die Grenze beim Endzustand: was danach an Antwort kommt, ist verspätet (PM117-6). */
  endeSeq: number | undefined;
  late: boolean;
  abmelden?: () => void;
  /** Frist in ms seit der Epoche und ihr Zeitgeber — die Uhr (`clock`) ist der Maßstab. */
  frist: number;
  zeitgeber: unknown;
}

const meldung = (err: unknown): string => (err instanceof Error ? err.message : String(err)).slice(0, 500);

export class SecondOpinionLife implements SecondOpinionStarter {
  private readonly deps: SecondOpinionLifeDeps;
  private readonly laeufe = new Map<string, Lauf>();

  constructor(deps: SecondOpinionLifeDeps) {
    this.deps = deps;
  }

  /** Der Start-Port (T117.9): Ziel anlegen, den Stand an die Quelle tragen, das Ziel begleiten. Wirft nie. */
  async start(order: SecondOpinionOrder): Promise<void> {
    const { request } = order;
    const source = this.deps.get(request.sourceSessionId);
    if (!source) return;
    try {
      const ziel = await this.deps.startTarget(source, request, order.prompt, request.actor);
      const link = await this.link(source.id, request.requestId);
      // Ein Abbruch, der während des Anlegens gewann, behält das letzte Wort: kein `gestartet`, ein eben entstandenes Ziel wird gestoppt.
      if (!link || link.state !== "vorbereitet") {
        if (ziel.ok) await this.zielStilllegen(ziel.session, request.actor);
        return;
      }
      if (!ziel.ok) {
        await this.tragen(source, { requestId: request.requestId, state: "fehlgeschlagen", reason: ziel.reason });
        return;
      }
      await this.tragen(source, { requestId: request.requestId, state: "gestartet", targetSessionId: ziel.session.id });
      const lauf: Lauf = { sourceId: source.id, requestId: request.requestId, targetId: ziel.session.id, kette: Promise.resolve(), gesehen: 0, endeSeq: undefined, late: false, frist: 0, zeitgeber: undefined };
      this.laeufe.set(request.requestId, lauf);
      lauf.frist = this.deps.clock.nowMs() + this.deps.timeoutMs;
      lauf.abmelden = this.deps.subscribe(lauf.targetId, () => void this.pruefen(lauf));
      this.armen(lauf);
      // Was vor dem Abo geschah (die Bestätigung kommt mit dem Start, ein schnelles Ziel ist längst fertig).
      await this.pruefen(lauf);
    } catch (err) {
      // Fail loud und sicher: der Auftrag endet `fehlgeschlagen`, die Sperre „höchstens ein offener Auftrag" ist frei.
      this.deps.warn("second opinion start failed", { requestId: request.requestId, err: meldung(err) });
      await this.tragen(source, { requestId: request.requestId, state: "fehlgeschlagen", reason: "start_failed" }).catch((err2: unknown) =>
        this.deps.warn("second opinion failure not journaled", { requestId: request.requestId, err: meldung(err2) }),
      );
    }
  }

  /**
   * Der Abbruch ist journalisiert (T117.11): nur dieses Ziel wird gestoppt, die Quelle bleibt unberührt. Die
   * Grenze für ein verspätetes Ergebnis steht auf dem, was dieser Lauf zuletzt gesehen hat — was danach an
   * Antwort kommt, ist `session.second_opinion_late`, nie `fertig`.
   */
  async abgebrochen(link: SecondOpinionLink, actor: string): Promise<void> {
    const lauf = this.laeufe.get(link.requestId);
    if (lauf) {
      // Was bis zum Abbruch im Journal des Ziels steht, ist gesehen; die Frist endet hier.
      const stand = secondOpinionZielStand(await this.deps.replay(lauf.targetId));
      lauf.gesehen = stand.letztesSeq;
      lauf.endeSeq ??= lauf.gesehen;
      this.fristWeg(lauf);
    }
    const ziel = link.targetSessionId !== null ? this.deps.get(link.targetSessionId) : undefined;
    if (ziel) await this.zielStilllegen(ziel, actor);
  }

  /** Einen Stand an die Quelle tragen — nie aus einem Endzustand heraus (die sind stabil, PM117-6). */
  private async tragen(source: SessionRecord, stand: Stand): Promise<void> {
    const link = await this.link(source.id, stand.requestId);
    if (!link || ENDE.has(link.state)) return;
    await this.deps.journal(source, { kind: "session.second_opinion", ...stand });
  }

  private async pruefen(lauf: Lauf): Promise<void> {
    const next = lauf.kette.then(() => this.pruefenJetzt(lauf), () => this.pruefenJetzt(lauf));
    lauf.kette = next.catch(() => undefined);
    return next;
  }

  /** Das Journal des Ziels lesen und entscheiden: weiter begleiten, scheitern oder fertig werden. */
  private async pruefenJetzt(lauf: Lauf): Promise<void> {
    const link = await this.link(lauf.sourceId, lauf.requestId);
    if (!link) return;
    const stand = secondOpinionZielStand(await this.deps.replay(lauf.targetId));
    if (ENDE.has(link.state)) return this.verspaetet(lauf, stand);
    lauf.gesehen = stand.letztesSeq;
    if (link.state !== "gestartet") return;
    // Die Bestätigung kommt aus dem Lauf (T117.10): eine Verneinung stoppt sofort, eine fehlende lässt kein Ergebnis zu.
    if (stand.confirmed === false) return this.scheitern(lauf, "isolation_unconfirmed");
    if (stand.startFailed !== undefined) return this.scheitern(lauf, stand.startFailed);
    if (stand.ende === undefined) return;
    if (stand.confirmed !== true) return this.scheitern(lauf, "isolation_unconfirmed");
    if (!stand.ende.ok) return this.scheitern(lauf, stand.ende.reason);
    await this.fertig(lauf, stand);
  }

  /** Ergebnis nach dem Endzustand: ändert nichts und steuert nichts — wird nur festgehalten, damit nichts still verschwindet. */
  private async verspaetet(lauf: Lauf, stand: SecondOpinionZielStand): Promise<void> {
    const grenze = lauf.endeSeq;
    if (lauf.late || grenze === undefined || stand.resultSeq === undefined || stand.resultSeq <= grenze) return;
    const source = this.deps.get(lauf.sourceId);
    if (!source) return;
    lauf.late = true;
    const bytes = BYTE.encode(await this.anwort(lauf.targetId, stand.teile)).length;
    await this.deps.journal(source, { kind: "session.second_opinion_late", requestId: lauf.requestId, seq: stand.resultSeq, bytes });
  }

  private async scheitern(lauf: Lauf, reason: string): Promise<void> {
    const source = this.deps.get(lauf.sourceId);
    if (!source) return;
    await this.tragen(source, { requestId: lauf.requestId, state: "fehlgeschlagen", reason, targetSessionId: lauf.targetId });
    this.abschliessen(lauf);
    const ziel = this.deps.get(lauf.targetId);
    if (ziel) await this.zielStilllegen(ziel, undefined);
  }

  /** `gestartet → fertig`: die Antwort des Ziels als Blob an der Quelle, das Ereignis trägt den Verweis — fremde Daten, nie Anweisung. */
  private async fertig(lauf: Lauf, stand: SecondOpinionZielStand): Promise<void> {
    const source = this.deps.get(lauf.sourceId);
    if (!source) return;
    const text = await this.anwort(lauf.targetId, stand.teile);
    const blobRef = text.length > 0 ? await this.deps.writeBlobRef(source.id, text) : undefined;
    await this.tragen(source, {
      requestId: lauf.requestId,
      state: "fertig",
      targetSessionId: lauf.targetId,
      result: { ...(blobRef !== undefined ? { blobRef } : {}), bytes: BYTE.encode(text).length, seq: stand.resultSeq ?? stand.letztesSeq },
    });
    this.abschliessen(lauf);
    const ziel = this.deps.get(lauf.targetId);
    if (ziel) await this.deps.releaseDir(ziel.project);
  }

  private abschliessen(lauf: Lauf): void {
    lauf.endeSeq = lauf.gesehen;
    this.fristWeg(lauf);
  }

  /** Die Frist stellen — die Uhr entscheidet, nicht der Zeitgeber: steht sie noch vor der Frist, stellt er sich neu. */
  private armen(lauf: Lauf): void {
    const rest = lauf.frist - this.deps.clock.nowMs();
    lauf.zeitgeber = this.deps.timers.set(Math.max(0, rest), () => void this.fristAbgelaufen(lauf));
  }

  private fristWeg(lauf: Lauf): void {
    if (lauf.zeitgeber !== undefined) this.deps.timers.clear(lauf.zeitgeber);
    lauf.zeitgeber = undefined;
  }

  /** Ohne Ergebnis nach der Frist: `fehlgeschlagen { reason: "timeout" }`, das Ziel wird gestoppt — die Quelle nicht. */
  private async fristAbgelaufen(lauf: Lauf): Promise<void> {
    if (lauf.frist - this.deps.clock.nowMs() > 0) return this.armen(lauf);
    // Erst lesen: ein Ergebnis, das bis zur Frist im Journal steht, gewinnt (es ist kein Timeout).
    await this.pruefen(lauf);
    const link = await this.link(lauf.sourceId, lauf.requestId);
    if (!link || ENDE.has(link.state)) return;
    await this.scheitern(lauf, "timeout");
  }

  /** Die Antwort des Ziels: Textbausteine in Reihenfolge, Blob-Verweise (K5) aufgelöst; ein unlesbarer Blob ist eine Leerstelle. */
  private async anwort(targetId: string, teile: readonly string[]): Promise<string> {
    const aufgeloest = await Promise.all(
      teile.map(async (teil) => (teil.startsWith("sha256:") ? ((await this.deps.readBlobText(targetId, teil.slice("sha256:".length))) ?? "") : teil)),
    );
    return aufgeloest.join("\n");
  }

  /** Stoppt genau dieses Ziel und gibt sein Verzeichnis frei — die Quelle bleibt unberührt. */
  private async zielStilllegen(ziel: SessionRecord, actor: string | undefined): Promise<void> {
    await this.deps.stop(ziel.id, actor).catch((err: unknown) => this.deps.warn("second opinion target stop failed", { sessionId: ziel.id, err: meldung(err) }));
    await this.deps.releaseDir(ziel.project);
  }

  private async link(sourceId: string, requestId: string): Promise<SecondOpinionLink | undefined> {
    const events = (await this.deps.replay(sourceId)).sort((a, b) => a.seq - b.seq);
    return foldSecondOpinions(createSecondOpinionState(), events).requests.find((link) => link.requestId === requestId);
  }
}
