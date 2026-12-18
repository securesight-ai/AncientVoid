/**
 * EPIC-P117 T117.14 — Ausgleich eines unterbrochenen Führungswechsels nach einem Hub-Absturz (K7,
 * ADR-0155, Crashfälle „Führung"). Die Entscheidung ist rein und über Ereignislisten prüfbar
 * (`planLeadRecovery`); `LeadRecover` liest nur die Journale, die der Fall braucht — kein Lauf über
 * alle Sessions: Kandidaten sind die in `recoverOne` gefalteten Stände und gestoppte Quellen mit Kindern.
 */
import type { NormalizedEvent, SessionRecord } from "@ancientvoid/contracts";
import { createLeadStand, foldLeadStand, isLeadTarget, type LeadStand } from "../domain/session-links.ts";
import type { LiveSession } from "../domain/session-state.ts";
import type { EventLog } from "./ports.ts";

/** Was das Journal des Ziels über seinen Start sagt — `null`: kein Start angemeldet. */
export type LaunchReport = "started" | "failed" | "unconfirmed" | "unreported";

export interface LeadTargetInspection {
  id: string | null;
  found: boolean;
  /** Als Ziel dieses Auftrags angelegt (`session.created.lead.requestId`) — ein nie gestartetes solches wird archiviert. */
  fresh: boolean;
  stand: LeadStand | null;
  /** Nach dem Neustart mit laufendem Prozess (adoptiert) — dann hat der Start stattgefunden. */
  running: boolean;
  launch: LaunchReport | null;
}

export type LeadRecoveryPlan =
  | { kind: "none" }
  | { kind: "failed"; requestId: string; reason: string; archive: boolean; to: string | null }
  | { kind: "arrive"; requestId: string; to: string }
  | { kind: "unclear"; requestId: string; detail: string };

/** Nur nach der Start-Anmeldung am Ziel (`session.lead_moving`) gezählt: ein Prompt belegt den Versuch, ein Start oder ein Fehler das Ergebnis. */
export function launchReport(events: readonly NormalizedEvent[]): LaunchReport | null {
  const marker = events.findLast((event) => event.payload.kind === "session.lead_moving");
  if (!marker) return null;
  let report: LaunchReport = "unreported";
  for (const event of events) {
    if (event.seq <= marker.seq) continue;
    const kind = event.payload.kind;
    if (kind === "session.started" || kind === "session.continued") return "started";
    if (kind === "session.start_failed") return "failed";
    if (kind === "session.steer" && event.payload.steerKind === "prompt") return event.payload.ok === true ? "started" : "failed";
    if (kind === "session.prompt") report = "unconfirmed";
  }
  return report;
}

/**
 * Die Crash-Tabelle (ADR-0155): was nach dem Neustart aus einem Wechsel in `moving` oder `moved` wird.
 * Sicher frei geben nur, wenn das Ziel nachweislich nie gestartet hat; sonst Ankunft nachtragen —
 * oder beide sperren („Status unklar"), wenn die Journale keine Ordnung zeigen.
 */
export function planLeadRecovery(
  source: LeadStand,
  request: { requestId: string; newTarget: boolean; to: string | null } | null,
  target: LeadTargetInspection,
): LeadRecoveryPlan {
  if (source.state !== "moving" && source.state !== "moved") return { kind: "none" };
  const requestId = request?.requestId ?? "";
  const booked = source.state === "moved";
  const torn = (what: string): LeadRecoveryPlan => ({ kind: "unclear", requestId, detail: `Status unklar: ${what}` });
  if (!request) return torn("kein angemeldeter Wechsel im Verlauf");
  if (!target.found) {
    if (booked) return torn(`die Führung wurde an Session ${source.movedTo ?? request.to ?? "unbekannt"} abgegeben, das Ziel ist aber nicht auffindbar`);
    return { kind: "failed", requestId, reason: request.newTarget ? "hub_restart_before_target" : "hub_restart_before_launch", archive: false, to: target.id };
  }
  if (!target.stand || target.stand.unreadable > 0) return torn("die Führung des Ziels ist unlesbar");
  if (target.stand.state === "leading") return booked ? { kind: "none" } : torn("das Ziel führt bereits, die Quelle hat aber nicht verbucht");
  if (target.stand.state !== "moving") return { kind: "failed", requestId, reason: "hub_restart_before_launch", archive: target.fresh, to: target.id };
  // Der Start ist angemeldet — jetzt zählt, was das Ziel darüber gemeldet hat.
  if (target.launch === "failed") {
    return booked ? { kind: "failed", requestId, reason: "target_start_failed", archive: target.fresh, to: target.id } : torn("das Ziel meldet einen gescheiterten Start, die Quelle hat aber nicht verbucht");
  }
  const launched = target.launch === "started" || target.launch === "unconfirmed" || target.running;
  if (launched) {
    return booked && target.id !== null ? { kind: "arrive", requestId, to: target.id } : torn("das Ziel hat gestartet, die Quelle hat aber nicht verbucht");
  }
  return { kind: "failed", requestId, reason: "hub_restart_during_launch", archive: target.fresh, to: target.id };
}

export interface LeadRecoverDeps {
  live: Map<string, LiveSession>;
  store: EventLog;
  list: () => SessionRecord[];
  get: (sessionId: string) => SessionRecord | undefined;
  journal: (sessionId: string, kind: string, payload: Record<string, unknown>) => Promise<void>;
  archive: (sessionId: string, archived: boolean, actor?: string) => Promise<SessionRecord>;
  /** An dieser Session (oder ihrem Ziel) läuft ein Wechsel dieses Hublaufs — dann ist ihr `moving` kein Rest. */
  inProgress: (sessionId: string) => boolean;
}

export class LeadRecover {
  private readonly deps: LeadRecoverDeps;
  constructor(deps: LeadRecoverDeps) {
    this.deps = deps;
  }

  /** Der Ausgleichsschritt im Wiederanlauf: nur Kandidaten lesen ein Journal — gefaltet schon in `recoverOne`, sonst gestoppte Quellen mit Kindern. */
  async reconcile(records: readonly SessionRecord[]): Promise<void> {
    const parents = new Set(records.map((record) => record.handoverFrom).filter((id): id is string => id !== null));
    for (const record of records) {
      const stand = this.deps.live.get(record.id)?.lead ?? (record.status === "stopped" && parents.has(record.id) ? await this.fold(record.id) : null);
      if (stand && (stand.state === "moving" || stand.state === "moved")) await this.settle(record.id);
    }
  }

  /** Eine Quelle ausgleichen: `moving`/`moved` ohne laufenden Wechsel. Ein Ziel des eigenen Auftrags entscheidet ihre Quelle. */
  async settle(sourceId: string): Promise<void> {
    if (!this.deps.get(sourceId) || this.deps.inProgress(sourceId)) return;
    const events = await this.deps.store.replay(sourceId);
    const stand = foldLeadStand(createLeadStand(), events);
    if ((stand.state !== "moving" && stand.state !== "moved") || isLeadTarget(stand, sourceId)) return;
    const moved = events.findLast((event) => event.payload.kind === "session.lead_moved");
    const request = stand.state === "moving" && stand.open
      ? { requestId: stand.open.requestId, newTarget: stand.open.target.kind === "new", to: stand.open.target.kind === "existing" ? stand.open.target.sessionId : null }
      : moved
        ? { requestId: String(moved.payload.requestId), newTarget: false, to: String(moved.payload.to) }
        : null;
    const plan = planLeadRecovery(stand, request, await this.inspect(sourceId, request));
    const at = (sessionId: string, kind: string, payload: Record<string, unknown>) => this.deps.journal(sessionId, kind, payload);
    switch (plan.kind) {
      case "failed":
        await at(sourceId, "session.lead_move_failed", { requestId: plan.requestId, reason: plan.reason });
        if (plan.archive && plan.to) await this.deps.archive(plan.to, true, "hub-restart");
        break;
      case "arrive": {
        // Erst die Sperre, dann die Ankunft: die automatische Wiederaufnahme sieht in jeder Reihenfolge einen Grund zu warten — der Mensch entscheidet (ADR-0155).
        if (this.deps.get(plan.to)?.status === "interrupted") {
          await at(plan.to, "session.recovery_blocked", { requestId: plan.requestId, detail: "Führungswechsel nach Hub-Neustart unvollständig angekommen — die Führung liegt jetzt hier, das Fortsetzen entscheidet der Mensch (Reparieren/Weiter)." });
        }
        await at(plan.to, "session.lead_arrived", { requestId: plan.requestId, from: sourceId });
        break;
      }
      case "unclear": {
        // Ein Hinweis je Stand, nicht je Neustart: steht schon einer nach dem letzten Führungs-Ereignis, bleibt es dabei.
        const last = events.findLastIndex((event) => typeof event.payload.kind === "string" && String(event.payload.kind).startsWith("session.lead_"));
        const noted = events.slice(last + 1).some((event) => event.payload.kind === "session.recovery_blocked" && event.payload.requestId === plan.requestId);
        if (!noted) await at(sourceId, "session.recovery_blocked", { requestId: plan.requestId, detail: plan.detail });
        break;
      }
      case "none":
        break;
    }
  }

  /** Das Ziel eines Auftrags finden — über `handoverFrom` (Record) und `session.created` (`lead.requestId`), ohne zweites Gedächtnis. */
  private async inspect(sourceId: string, request: { requestId: string; newTarget: boolean; to: string | null } | null): Promise<LeadTargetInspection> {
    if (!request) return { id: null, found: false, fresh: false, stand: null, running: false, launch: null };
    let record = request.to ? this.deps.get(request.to) : undefined;
    if (!record && request.newTarget) {
      for (const child of this.deps.list().filter((item) => item.handoverFrom === sourceId)) {
        if ((await this.fold(child.id)).createdFor === request.requestId) {
          record = child;
          break;
        }
      }
    }
    if (!record) return { id: request.to, found: false, fresh: false, stand: null, running: false, launch: null };
    const stand = await this.fold(record.id);
    return { id: record.id, found: true, fresh: stand.createdFor === request.requestId, stand, running: (this.deps.live.get(record.id)?.handle ?? null) !== null, launch: launchReport(await this.deps.store.replay(record.id)) };
  }

  private async fold(sessionId: string): Promise<LeadStand> {
    return this.deps.live.get(sessionId)?.lead ?? foldLeadStand(createLeadStand(), await this.deps.store.replay(sessionId));
  }
}
