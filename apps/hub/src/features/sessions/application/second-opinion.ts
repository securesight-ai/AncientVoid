import {
  MAX_EVENT_PAYLOAD_BYTES,
  SecondOpinionRequest,
  type HarnessFeatures,
  type NormalizedEvent,
  type SecondOpinionKind,
  type SecondOpinionState,
  type SecondOpinionSubject,
  type SessionRecord,
} from "@ancientvoid/contracts";
import { buildSecondOpinionDraft, type SecondOpinionChosen, type SecondOpinionDraft } from "../domain/second-opinion-draft.ts";
import { bezugText, consentStaleReason, liesConsent, type ConsentStaleReason, type SecondOpinionAnfrage, type SecondOpinionClaims } from "../domain/second-opinion-consent.ts";
import { budgetErschoepft, gleicheAbsicht, offenerAuftrag } from "../domain/second-opinion-rules.ts";
import { SECOND_OPINION_FINAL } from "@ancientvoid/contracts";
import { technicalTarget } from "../domain/technical-target.ts";
import { createSecondOpinionState, foldSecondOpinions, type SecondOpinionLink, type SecondOpinionProjection } from "../domain/session-links.ts";
import type { Clock } from "../domain/clock.ts";
import type { GeheimnisGehalten } from "./ports.ts";
import type { SecondOpinionDiff, SecondOpinionPorts, SecondOpinionStarter } from "./second-opinion-ports.ts";

/**
 * EPIC-P117 T117.9 / ADR-0155 §3 „Freigabe" (AC-P117-5, PM117-4): Vorschau und Versand
 * einer Zweitmeinung, serverseitig gebunden. Beide prüfen dieselben Dinge an den
 * **aktuellen** Daten der Quelle; der Versand baut den Entwurf neu und vergleicht ihn mit
 * der Freigabe. Jede Abweichung lehnt ab, bevor etwas journalisiert oder ein Ziel
 * gestartet wird — null Aufrufe. Kein I/O, keine Uhr: Hashen, Signieren, Diff, Journal
 * und Zielstart sind Häfen (`second-opinion-ports.ts`).
 */

/** Ablauf der Freigabe (ADR-0155 §3: 10 Minuten). */
const SECOND_OPINION_CONSENT_MS = 10 * 60_000;

/** Was die Routen annehmen: der Wunsch, geprüft, aber noch an nichts gebunden. */
export interface SecondOpinionWunsch {
  requestId: string;
  kind: SecondOpinionKind;
  subject: SecondOpinionSubject;
  adapter: string;
  model: string | null;
  blind: boolean;
  chosen?: SecondOpinionChosen[] | undefined;
}

export interface SecondOpinionVorschau {
  prompt: string;
  bytes: number;
  parts: Array<{ name: string; bytes: number }>;
  missing: Array<{ what: string; ref: string }>;
  consent: string;
  expiresAt: string;
}

/** `request` ist null, wenn das Journal die Absicht unter dieser ID nicht trägt („unbekannt"). */
export interface SecondOpinionVersand {
  request: SecondOpinionRequest | null;
  state: SecondOpinionState;
  duplicate?: true;
  /** T117.11: das Ziel, sobald eines existiert. */
  targetSessionId?: string;
}

/** Eine Ablehnung mit Status und Antwort — nichts wurde journalisiert, nichts gestartet. */
export class SecondOpinionRefused extends Error {
  readonly status: number;
  readonly body: Record<string, unknown>;
  constructor(status: number, body: Record<string, unknown>) {
    super(String(body.error));
    this.name = "SecondOpinionRefused";
    this.status = status;
    this.body = body;
  }
}

const abgelehnt = (status: number, error: string, detail: string, extra: Record<string, unknown> = {}): SecondOpinionRefused =>
  new SecondOpinionRefused(status, { error, detail, ...extra });

const zuGross = (): SecondOpinionRefused =>
  abgelehnt(422, "request_too_large", "Der Auftrag ist zu groß für das Journal (K5) — ein kürzeres Gerätetoken (Akteur) verwenden.");

/** Was eine Freigabe nicht mehr trägt — in Worten für die Oberfläche; `detail` trägt den Grund. */
const STALE_TEXT: Record<ConsentStaleReason, string> = {
  revision_changed: "Die Quelle steht nicht mehr auf dem Stand der Vorschau — neue Vorschau nötig.",
  target_changed: "Ziel oder Modell weichen von der Vorschau ab — neue Vorschau nötig.",
  content_changed: "Der Inhalt weicht von der Vorschau ab — neue Vorschau nötig.",
  secret_found: "Der Inhalt enthält jetzt ein Geheimnis — es wird nichts gesendet.",
  expired: "Die Freigabe ist abgelaufen (10 Minuten) — neue Vorschau nötig.",
  actor_mismatch: "Die Freigabe gilt für ein anderes Gerät — dort senden oder neu vorschauen.",
  request_mismatch: "Die Freigabe gehört zu einer anderen Anfrage — neue Vorschau nötig.",
  invalid: "Die Freigabe stammt nicht von diesem Hub-Lauf — neue Vorschau nötig.",
};

/** Warum die Vorschau keinen Entwurf baut — in Worten; `error` trägt den Grund. */
const ENTWURF_TEXT: Record<"too_large" | "revision_mismatch" | "no_selection", string> = {
  too_large: "Der Entwurf übersteigt 96 000 Bytes — weniger wählen, es wird nichts gekürzt.",
  revision_mismatch: "Der Diff steht nicht mehr auf dem bezogenen Stand — Diff neu laden und neu vorschauen.",
  no_selection: "Der Bezug nennt keine Antwort — eine Nachricht oder einen Diff-Stand wählen.",
};

/**
 * K5 am serialisierten Ereignis: würde der EventStore die Nutzlast ersetzen, träfe die Faltung
 * (K7) nur noch einen Anker statt der Absicht. Geprüft, bevor eine Freigabe entsteht — eine
 * gültige Freigabe trägt genau diese Ansprüche, der Versand braucht nicht erneut zu prüfen.
 * Mit den Feldgrenzen der Route ist das nur bei einem sehr langen Akteur erreichbar.
 */
function passtInsJournal(claims: SecondOpinionClaims): boolean {
  // Der Zeitstempel in voller Länge (24 Zeichen), den der Versand später einträgt.
  const request = { ...claims, createdAt: "1970-01-01T00:00:00.000Z" };
  return JSON.stringify({ kind: "session.second_opinion", requestId: claims.requestId, state: "vorbereitet", request }).length <= MAX_EVENT_PAYLOAD_BYTES;
}

const FINAL: ReadonlySet<string> = new Set(SECOND_OPINION_FINAL);

const konflikt = (requestId: string): SecondOpinionRefused =>
  abgelehnt(409, "request_conflict", `Die Anfrage ${requestId} ist bereits mit anderen Daten beauftragt — andere Daten brauchen eine neue Anfrage-ID.`);

export interface SecondOpinionDeps {
  get(sessionId: string): SessionRecord | undefined;
  /** Das Journal der Quelle — die einzige Wahrheit (K7). */
  replay(sessionId: string): Promise<NormalizedEvent[]>;
  /** Text eines Blobs; null = nicht lesbar. */
  readBlobText(sessionId: string, hash: string): Promise<string | null>;
  workdirOf(sessionId: string): string | undefined;
  /** Fähigkeiten eines registrierten Adapters; null = nicht registriert. */
  featuresOf(adapterId: string): HarnessFeatures | null;
  secretHold(input: unknown): GeheimnisGehalten | null;
  /** Eintrag an der Quelle — live über ihr Abo, kalt ohne laufenden Prozess. */
  journal(record: SessionRecord, payload: Record<string, unknown>): Promise<void>;
  clock: Clock;
  ports: SecondOpinionPorts;
  /** T117.11: der Starter des Ziels — der aus den Häfen (Tests) oder der des Hubs (`SecondOpinionLife`). */
  starter?: SecondOpinionStarter | undefined;
  /** T117.11: der Abbruch ist journalisiert — das Ziel stoppen (nur der Lebenszyklus des Hubs). */
  abgebrochen?(link: SecondOpinionLink, actor: string): Promise<void>;
  /** T117.11: Wiederanlauf (K7) — gleicht die Aufträge der Quelle aus ihrem Journal aus; true = neu lesen. */
  ausgleichen?(record: SessionRecord, events: readonly NormalizedEvent[]): Promise<boolean>;
}

interface Stand {
  record: SessionRecord;
  events: NormalizedEvent[];
  auftraege: SecondOpinionProjection;
  bekannt: SecondOpinionLink | null;
}

/** Was ohne Entwurf sichtbar ist: Art, Bezug, Ziel, Blindmodus, Akteur. */
function sichtbarGleich(bekannt: SecondOpinionRequest, wunsch: SecondOpinionWunsch, actor: string): boolean {
  return (
    bekannt.kind === wunsch.kind &&
    bezugText(bekannt.subject) === bezugText(wunsch.subject) &&
    bekannt.adapter === wunsch.adapter &&
    bekannt.model === wunsch.model &&
    bekannt.blind === wunsch.blind &&
    bekannt.actor === actor
  );
}

export class SessionSecondOpinion {
  private readonly deps: SecondOpinionDeps;
  /** Senden je Quelle nacheinander — zwei Geräte oder ein Doppelklick öffnen nie zwei Aufträge. */
  private readonly kette = new Map<string, Promise<void>>();

  constructor(deps: SecondOpinionDeps) {
    this.deps = deps;
  }

  /** Vorschau aus aktuellen Daten; die Freigabe deckt Akteur, Anfrage, Ziel, Bezug und den Hash des Entwurfs. */
  async preview(sessionId: string, wunsch: SecondOpinionWunsch, actor: string): Promise<SecondOpinionVorschau> {
    const stand = await this.stand(sessionId, wunsch, actor);
    this.offen(stand, wunsch.requestId);
    const draft = await this.entwurf(stand, wunsch);
    if (!draft.ok) throw abgelehnt(draft.reason === "revision_mismatch" ? 409 : 422, draft.reason, ENTWURF_TEXT[draft.reason], { bytes: draft.bytes, limit: draft.limit });
    // Ein Geheimnis im Entwurf hält die Vorschau an (428) — ohne Ausnahme, kein „trotzdem senden“.
    const gehalten = this.deps.secretHold(draft.prompt);
    if (gehalten) throw gehalten;
    // Dieselbe ID, aber der Inhalt ist jetzt ein anderer: Konflikt, bevor eine Freigabe entsteht.
    if (stand.bekannt?.request && stand.bekannt.request.contentHash !== draft.contentHash) throw konflikt(wunsch.requestId);
    const claims = this.ansprueche(stand, wunsch, actor, draft.contentHash);
    if (!passtInsJournal(claims)) throw zuGross();
    const expiresAtMs = this.deps.clock.nowMs() + SECOND_OPINION_CONSENT_MS;
    const consent = this.deps.ports.consent.sign(claims, expiresAtMs);
    return { prompt: draft.prompt, bytes: draft.bytes, parts: draft.parts, missing: draft.missing, consent, expiresAt: new Date(expiresAtMs).toISOString() };
  }

  /** Versand: alles erneut an aktuellen Daten — stimmt es, wird `vorbereitet` journalisiert, dann genau einmal gestartet. */
  send(sessionId: string, wunsch: SecondOpinionWunsch, actor: string, consent: string): Promise<SecondOpinionVersand> {
    const vorher = this.kette.get(sessionId) ?? Promise.resolve();
    const laufen = vorher.then(() => this.versenden(sessionId, wunsch, actor, consent), () => this.versenden(sessionId, wunsch, actor, consent));
    const settled = laufen.then(
      () => undefined,
      () => undefined,
    );
    this.kette.set(sessionId, settled);
    void settled.then(() => {
      if (this.kette.get(sessionId) === settled) this.kette.delete(sessionId);
    });
    return laufen;
  }

  private async versenden(sessionId: string, wunsch: SecondOpinionWunsch, actor: string, consent: string): Promise<SecondOpinionVersand> {
    const stand = await this.stand(sessionId, wunsch, actor);
    // Eine vergebene Anfrage-ID startet nie ein zweites Mal — auch mit abgelaufener oder fehlender Freigabe.
    if (stand.bekannt) return this.bekannt(stand.bekannt, consent);
    this.offen(stand, wunsch.requestId);
    const stale = (detail: ConsentStaleReason, extra: Record<string, unknown> = {}): SecondOpinionRefused =>
      abgelehnt(409, "consent_stale", detail, { message: STALE_TEXT[detail], ...extra });

    const geprueft = this.deps.ports.consent.verify(consent);
    if (!geprueft) throw stale("invalid");
    const anfrage: SecondOpinionAnfrage = {
      actor,
      requestId: wunsch.requestId,
      sourceSessionId: sessionId,
      kind: wunsch.kind,
      subject: wunsch.subject,
      adapter: wunsch.adapter,
      model: wunsch.model,
      blind: wunsch.blind,
    };
    const grund = consentStaleReason(geprueft.claims, geprueft.expiresAtMs, anfrage, this.deps.clock.nowMs());
    if (grund) throw stale(grund);

    const draft = await this.entwurf(stand, wunsch);
    if (!draft.ok) throw stale(draft.reason === "revision_mismatch" ? "revision_changed" : "content_changed");
    // Der Scan läuft vor dem Hash-Vergleich: ein neu lesbarer Blob mit Geheimnis heißt `secret_found`, nicht nur `content_changed`.
    const gehalten = this.deps.secretHold(draft.prompt);
    if (gehalten) throw stale("secret_found", { names: gehalten.names, path: gehalten.path });
    if (draft.contentHash !== geprueft.claims.contentHash) throw stale("content_changed");

    const request = SecondOpinionRequest.parse({ ...geprueft.claims, createdAt: this.deps.clock.nowIso() });
    const payload = { kind: "session.second_opinion", requestId: request.requestId, state: "vorbereitet", request };
    // Erst journalisieren, dann starten (ADR-0155 „Lebenszyklus").
    await this.deps.journal(stand.record, payload);
    try {
      await this.deps.starter?.start({ request, prompt: draft.prompt });
    } catch (err) {
      // Scheitert der Start, endet der Auftrag — die Sperre „höchstens ein offener Auftrag" ist frei; die Antwort bleibt die des Starters.
      await this.deps.journal(stand.record, { kind: "session.second_opinion", requestId: request.requestId, state: "fehlgeschlagen", reason: "start_failed" });
      throw err;
    }
    // Der Stand steht im Journal (K7): der Hub-Starter trägt `gestartet` oder `fehlgeschlagen`, ein Zähl-Fake nichts.
    const danach = foldSecondOpinions(createSecondOpinionState(), (await this.deps.replay(sessionId)).sort((a, b) => a.seq - b.seq)).requests.find((link) => link.requestId === request.requestId);
    return { request, state: danach?.state ?? "vorbereitet", ...(danach?.targetSessionId ? { targetSessionId: danach.targetSessionId } : {}) };
  }

  /** T117.11: die Aufträge der Quelle aus ihrem Journal (K7-Faltung, `secondOpinionLinks` aus T117.7) — „unbekannt" und „unlesbar" werden gezählt, nie verschwiegen. */
  async projection(sessionId: string): Promise<SecondOpinionProjection> {
    const record = this.deps.get(sessionId);
    if (!record) throw abgelehnt(404, "unknown session", `Session ${sessionId} ist nicht bekannt.`);
    return foldSecondOpinions(createSecondOpinionState(), await this.journalStand(record));
  }

  /**
   * T117.11: nur diesen Auftrag abbrechen — die Quelle bleibt in allem unberührt (ADR-0155 §3 „Lebenszyklus").
   * Bewusst nicht über die Senden-Kette: ein Abbruch gewinnt gegen einen Auftrag, dessen Start noch läuft
   * (der Start liest unmittelbar vor dem Anlegen, ob der Auftrag noch offen ist).
   */
  async abort(sessionId: string, requestId: string, actor: string): Promise<SecondOpinionVersand> {
    const record = this.deps.get(sessionId);
    if (!record) throw abgelehnt(404, "unknown session", `Session ${sessionId} ist nicht bekannt.`);
    const link = await this.linkOf(sessionId, requestId, record);
    if (!link) throw abgelehnt(404, "unknown_request", `Anfrage ${requestId} ist an dieser Quelle nicht bekannt.`);
    if (FINAL.has(link.state)) throw abgelehnt(409, "request_final", `Der Auftrag ist bereits ${link.state}.`);
    await this.deps.journal(record, { kind: "session.second_opinion", requestId, state: "abgebrochen", ...(link.targetSessionId !== null ? { targetSessionId: link.targetSessionId } : {}) });
    // Noch einmal lesen: ein Start, der eben noch `gestartet` trug, steht jetzt im Journal — sein Ziel wird mit gestoppt.
    const danach = (await this.linkOf(sessionId, requestId, record)) ?? link;
    await this.deps.abgebrochen?.({ ...danach, state: "abgebrochen" }, actor);
    return { request: danach.request, state: danach.state, ...(danach.targetSessionId !== null ? { targetSessionId: danach.targetSessionId } : {}) };
  }

  /** Das Journal der Quelle in Ordnung — nach dem Ausgleich (K7), der etwas getragen haben kann. */
  private async journalStand(record: SessionRecord, gelesen?: readonly NormalizedEvent[]): Promise<NormalizedEvent[]> {
    const events = gelesen ?? (await this.deps.replay(record.id));
    const geaendert = await this.deps.ausgleichen?.(record, events);
    return [...(geaendert ? await this.deps.replay(record.id) : events)].sort((a, b) => a.seq - b.seq);
  }

  private async linkOf(sessionId: string, requestId: string, record: SessionRecord): Promise<SecondOpinionLink | undefined> {
    return foldSecondOpinions(createSecondOpinionState(), await this.journalStand(record)).requests.find((link) => link.requestId === requestId);
  }

  /** Die Ansprüche der Freigabe: Akteur, Anfrage, Quelle, Bezug, Ziel, Blindmodus und den Hash des aktuellen Entwurfs. */
  private ansprueche(stand: Stand, wunsch: SecondOpinionWunsch, actor: string, contentHash: string): SecondOpinionClaims {
    return {
      actor,
      requestId: wunsch.requestId,
      sourceSessionId: stand.record.id,
      kind: wunsch.kind,
      subject: wunsch.subject,
      adapter: wunsch.adapter,
      model: wunsch.model,
      blind: wunsch.blind,
      contentHash,
    };
  }

  /** Bereits beauftragt: gleicher Inhalt heißt bekannter Stand, anderer Konflikt — beides ohne Aufruf. */
  private bekannt(link: SecondOpinionLink, consent: string): SecondOpinionVersand {
    if (link.request) {
      // Nur verglichen, nie vertraut: der MAC einer unveränderten Freigabe stimmt ohnehin.
      const token = liesConsent(consent);
      if (!token || !gleicheAbsicht(token.claims, link.request)) throw konflikt(link.requestId);
    }
    return { request: link.request, state: link.state, duplicate: true };
  }

  /** Was Vorschau und Versand gemeinsam prüfen — an dem, was jetzt ist. */
  private async stand(sessionId: string, wunsch: SecondOpinionWunsch, actor: string): Promise<Stand> {
    const record = this.deps.get(sessionId);
    if (!record) throw abgelehnt(404, "unknown session", `Session ${sessionId} ist nicht bekannt.`);
    const fähigkeiten = this.deps.featuresOf(wunsch.adapter);
    if (!fähigkeiten) throw abgelehnt(422, "target_unavailable", `Adapter „${wunsch.adapter}“ ist an diesem Hub nicht registriert.`);
    if (fähigkeiten.isolatedReview !== true) {
      throw abgelehnt(422, "target_not_isolated", `Adapter „${wunsch.adapter}“ liest keine isolierte Zweitmeinung (es fehlt isolatedReview).`);
    }
    const events = await this.journalStand(record);
    if (technicalTarget(events)) {
      throw abgelehnt(422, "source_is_target", "Eine Zweitmeinung einer Zweitmeinung gibt es nicht — diese Session ist selbst technisches Ziel.");
    }
    if (budgetErschoepft(record)) {
      throw abgelehnt(422, "budget_exhausted", `Das Budget der Quelle ist erschöpft (${record.costUsd} von ${record.budgetUsd} USD).`);
    }
    const auftraege = foldSecondOpinions(createSecondOpinionState(), events);
    const bekannt = auftraege.requests.find((link) => link.requestId === wunsch.requestId) ?? null;
    if (bekannt?.request && !sichtbarGleich(bekannt.request, wunsch, actor)) throw konflikt(wunsch.requestId);
    return { record, events, auftraege, bekannt };
  }

  private offen(stand: Stand, requestId: string): void {
    const offen = offenerAuftrag(stand.auftraege);
    if (offen && offen.requestId !== requestId) {
      throw abgelehnt(409, "open_request", `An der Quelle läuft bereits eine Zweitmeinung (${offen.requestId}, ${offen.state}) — höchstens eine offene.`);
    }
  }

  /** Der Entwurf aus aktuellen Daten; Blobs liest er nur, wo er sie braucht — im Blindmodus nicht den der Antwort. */
  private async entwurf(stand: Stand, wunsch: SecondOpinionWunsch): Promise<SecondOpinionDraft> {
    const eingang = {
      request: { kind: wunsch.kind, subject: wunsch.subject, blind: wunsch.blind, adapter: wunsch.adapter, model: wunsch.model },
      events: stand.events,
      sha256: this.deps.ports.sha256,
      ...(wunsch.chosen && wunsch.chosen.length > 0 ? { chosen: wunsch.chosen } : {}),
    };
    let diff: SecondOpinionDiff | undefined;
    if (wunsch.kind === "diff") {
      const { record } = stand;
      const basis = record.worktreeSha ?? record.workspaceBaseline?.head ?? null;
      const standDiff = await this.deps.ports.diff({ workdir: this.deps.workdirOf(record.id) ?? record.project, base: basis });
      if ("error" in standDiff) throw abgelehnt(422, "diff_unavailable", standDiff.error);
      diff = standDiff;
    }
    // Erst fragen, dann lesen: der erste Wurf zeichnet nur auf, welche Blobs der Entwurf braucht.
    const gefragt = new Set<string>();
    buildSecondOpinionDraft({ ...eingang, ...(diff ? { diff } : {}), readBlob: (ref) => {
      gefragt.add(ref);
      return null;
    } });
    const texte = new Map<string, string>();
    await Promise.all(
      [...gefragt].map(async (ref) => {
        if (!ref.startsWith("sha256:")) return;
        const text = await this.deps.readBlobText(stand.record.id, ref.slice("sha256:".length));
        if (text !== null) texte.set(ref, text);
      }),
    );
    return buildSecondOpinionDraft({ ...eingang, ...(diff ? { diff } : {}), readBlob: (ref) => texte.get(ref) ?? null });
  }
}
