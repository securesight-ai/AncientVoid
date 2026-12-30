/**
 * EPIC-P112 T112.52 — recoverOne aus SessionRecover (N11).
 */
import {
  createPlanState,
  foldPlan,
  type Adapter,
  type SessionRecord,
} from "@ancientvoid/contracts";
import { createLeadStand, foldLeadStand } from "../domain/session-links.ts";
import type { ResumableAdapter } from "./ports.ts";
import { foldActivityRegister } from "../domain/activity-register.ts";
import { skillNameFromEvents, type LiveSession } from "../domain/session-state.ts";
import type { SessionRecoverDeps } from "./session-recover-deps.ts";
import { onceSession } from "../domain/technical-target.ts";

export type RecoverOutcome = "recovered" | "failed" | "uncontrolled";

export async function recoverOneSession(
  deps: SessionRecoverDeps,
  record: SessionRecord,
  keepWorkers: string[],
): Promise<RecoverOutcome> {
  try {
    return await recoverLive(deps, record, keepWorkers);
  } finally {
    // BUG-0487: erst mit dem Ende der Wiederherstellung darf ein Prompt die Session wieder öffnen.
    const session = deps.live.get(record.id);
    if (session) session.recovering = false;
  }
}

/**
 * BUG-0499: Nur Veraltetes wird beendet. Lebt zu einer Session noch ein Worker, kehrt kein Zweig zurück,
 * ohne ihn zu übernehmen — sonst räumt ihn `recoverAll()` als Waise weg.
 */
async function workerAlive(deps: SessionRecoverDeps, sessionId: string): Promise<boolean> {
  return (await deps.runner.list()).some((w) => w.sessionId === sessionId);
}

/** ADR-0050 Regel 2 (BUG-0428, BUG-0499): einen noch lebenden persistenten Worker übernehmen und behalten. */
async function adoptSurvivor(
  deps: SessionRecoverDeps,
  session: LiveSession,
  adapter: Adapter | undefined,
  keepWorkers: string[],
): Promise<void> {
  const { id, persistentWorker, lastSeq } = session.record;
  if (!persistentWorker || session.technical || !adapter?.recover || !(await workerAlive(deps, id))) return;
  try {
    session.handle = await adapter.recover(id, lastSeq, deps.makeContext(session));
  } catch (err) {
    // Wie ohne Worker weiter: steuerbar, nativ beim nächsten Prompt — der Fehler steht im Journal.
    await deps.emitSystem(session, "session.recovery_failed", { reason: err instanceof Error ? err.message : String(err) });
  }
  if (session.handle) keepWorkers.push(id);
}

/** Der Zug ist abgeschnitten: unterbrechen — die automatische Wiederaufnahme setzt ihn fort. */
async function interruptCutTurn(deps: SessionRecoverDeps, session: LiveSession): Promise<void> {
  await deps.interruption.interrupt(session, "hub_restart");
  // BUG-0165: Provider-Aktivitäten starben mit dem Worker — niemand meldet ihr Ende mehr. Ehrlich schließen,
  // sonst blockiert der tote Eintrag nach jeder Wiederaufnahme das Laufende (closeIfLast sieht
  // activities.size > 0). Externe Arbeit läuft weiter und blockiert die Wiederaufnahme bewusst (ADR-0076).
  for (const entry of [...session.activities.values()]) {
    if (entry.source !== "external") await deps.endActivity(session.record.id, entry.id, 1);
  }
}

async function recoverLive(
  deps: SessionRecoverDeps,
  record: SessionRecord,
  keepWorkers: string[],
): Promise<RecoverOutcome> {
      if (record.status === "stopped") {
        // Loaded when opened (openStopped), so recovery time does not grow
        // with the history of finished runs.
        return "recovered";
      }
      if (record.controlMode === "mirror") {
        // A mirror is a read-only view with no adapter of its own — nothing
        // to recover, it refreshes from opencode's store when opened.
        return "recovered";
      }
      const events = await deps.store.replay(record.id);
      const lastSeq = events.length > 0 ? events[events.length - 1]!.seq : 0;
      const registered = deps.registry.get(record.adapter);
      // T2.1: a session that had real worktree isolation before the crash
      // gets the same deterministic path back — the worktree itself is
      // still on disk (only the hub process died), so this is a real
      // re-attach, not a re-creation.
      const workdir =
        record.worktreeSha !== null && deps.worktrees
          ? deps.worktrees.pathFor(record.id)
          : record.project;
      const recoveredSkill = skillNameFromEvents(events);
      const session: LiveSession = {
        record: { ...record, lastSeq },
        adapter: registered?.adapter ?? (null as unknown as Adapter),
        handle: null,
        recovering: true,
        activities: new Map(),
        abort: new AbortController(),
        subscribers: new Set(),
        workdir,
        worktreeIsolated: workdir !== record.project,
        ...(recoveredSkill ? { skillName: recoveredSkill } : {}),
        // Not itself persisted (no JSONL/system-event replay here) — but
        // honestly recomputable from the record's own real numbers, so a
        // recovered session that was already past 80% before the crash
        // doesn't spuriously re-fire the warning on its first post-
        // recovery event.
        budgetWarned:
          record.budgetUsd !== null && record.costUsd >= record.budgetUsd * 0.8,
      };
      // ADR-0074 (BUG-0155, K7): offene Aktivitäten aus dem JSONL falten —
      // Recovery lügt nicht über Arbeit, die vor dem Crash angemeldet war;
      // ADR-0161: die beendeten Läufe seit dem letzten Begin kommen mit (dieselbe Regel wie im Lauf).
      const register = foldActivityRegister(events);
      session.activities = register.activities;
      session.endedActivities = register.endedActivities ?? [];
      // EPIC-P117 T117.10 (ADR-0155 §3): das Merkmal aus dem Journal (K7) — eine Einmal-Session wird nie adoptiert oder neu angestoßen.
      session.technical = onceSession(events);
      deps.live.set(record.id, session);
      session.plan = foldPlan(createPlanState(record.id), events); // ADR-0174: der Plan übersteht den Neustart (K7)
      deps.reviewTimer?.recover(session, events); // ADR-0194: ein laufender Review-Timer übersteht den Neustart (K7)
      session.lead = foldLeadStand(createLeadStand(), events); // EPIC-P117 T117.14: Führung aus dem Journal (K7) — das Journal ist hier schon gelesen
      for (const event of events) {
        const id = event.payload.queueId;
        if (typeof id !== "string") continue;
        if (event.payload.kind === "session.queue_submitting")
          deps.uncertainQueue.add(id);
        if (
          event.payload.kind === "session.queue_ack" ||
          event.payload.kind === "session.unqueued"
        )
          deps.uncertainQueue.delete(id);
      }
      for (const item of deps.queue.list(record.id)) {
        if (deps.hasSeenInput(record.id, item.id)) {
          deps.queue.remove(record.id, item.id);
          deps.uncertainQueue.delete(item.id);
        }
      }
      const lastMain = events.findLast(
        (e) =>
          e.payload.kind === "session.main_turn_end" ||
          e.payload.kind === "session.main_turn_start",
      );
      session.mainTurnIdle = lastMain?.payload.kind === "session.main_turn_end";
      // BUG-0209: nach dem Hauptzugende offene Werkzeugaufrufe sind verwaist; steht die
      // Session deshalb noch auf working, ist der Zug fertig — nicht ein Fall für Adoption.
      if (session.mainTurnIdle && session.activities.size > 0) {
        await deps.dropOrphanedTools(session);
        if (session.activities.size === 0 && record.status === "working") {
          await deps.setStatus(session, "idle");
          await deps.emitSystem(session, "session.turn_end", { code: 0 });
        }
      }
      // EPIC-P29 (K7, ADR-0051 §5): Workspace-Phase aus den Events falten
      // und hängengebliebene Operationen als unklar markieren — genau ein
      // needs_attention-Event je Operation, kein automatischer Re-Run.
      const foldedWorkspace =
        deps.collaborators.workspace.foldWorkspaceState(events);
      if (foldedWorkspace) {
        session.workspace = {
          phase: foldedWorkspace.phase,
          manifestHash: foldedWorkspace.manifestHash ?? "",
          baseSha: record.worktreeSha ?? "",
          pendingApprovalId: null,
        };
      }
      const unclear = await deps.workspaces.reconcileAfterCrash(
        record.id,
        (kind, payload) => deps.emitSystem(session, kind, payload),
      );
      if (unclear > 0 && session.workspace)
        session.workspace.phase = "needs_attention";
      // EPIC-P29 T29.4: Services als `probing` markieren und asynchron
      // adoptieren/prüfen — blockiert den Restore nicht (ADR-0051 §5, K7).
      if (deps.workspaceServices.list(record.id).length > 0) {
        deps.workspaceServices.reconcile(record.id, (kind, payload) =>
          deps.emitSystem(session, kind, payload),
        );
      }
      if (foldedWorkspace && record.status === "waiting_approval" && !record.persistentWorker && !(await workerAlive(deps, record.id))) {
        // EPIC-P29: eine auf Manifest-Freigabe wartende Session hat nichts
        // zu adoptieren — Journal/Phase wiederherstellen, dem Menschen
        // steuerbar lassen (kein "observed", kein Auto-Re-Run).
        await deps.emitSystem(session, "session.recovered", {
          events: events.length,
          lastSeq,
          controllable: true,
        });
        return "recovered";
      }
      if (record.status === "stopping") {
        // BUG-0418: der Hub ging weg, während der Stopp lief — niemand führt ihn mehr zu Ende. Der Wiederanlauf
        // beendet ihn (K7: Zustand aus Journal und Snapshot, nicht aus einem toten Prozess); danach greifen Prompt,
        // Stoppen und Löschen wie bei jeder gestoppten Session. Der Arbeitsbaum bleibt unangetastet.
        await deps.setStatus(session, "stopped");
        deps.collaborators.workspace.checkoutLeases.release(record.id);
        await deps.emitSystem(session, "session.stopped", { actor: null, recovered: true });
        return "recovered";
      }
      if (record.status === "interrupted") {
        await deps.interruption.repair(session);
        // ADR-0050 Regel 2 gilt auch hier (BUG-0428): Ein Zug kann enden, ohne dass der persistente Worker
        // endet (Limit-Fehler). Lebt er noch, nimmt ihn der Adapter an. Danach ist die Lage wie vor dem Neustart.
        await adoptSurvivor(deps, session, registered?.adapter, keepWorkers);
        // BUG-0408: die automatische Wiederaufnahme lässt Archivierte in Ruhe.
        if (!record.archived && (deps.autoResumeInterrupted || record.autoResumeOnLimit))
          deps.recovery.schedule(session);
        return "recovered";
      }
      if (record.status === "error" && registered) {
        await adoptSurvivor(deps, session, registered.adapter, keepWorkers);
        await deps.emitSystem(session, "session.recovered", {
          events: events.length,
          lastSeq,
          controllable: true,
        });
        return "recovered";
      }
      if (
        session.mainTurnIdle &&
        session.activities.size > 0 &&
        [...session.activities.values()].every(
          (work) => work.source === "external",
        ) &&
        !(await workerAlive(deps, record.id))
      ) {
        await deps.emitSystem(session, "session.recovered", {
          events: events.length,
          lastSeq,
          controllable: true,
          background: true,
        });
        return "recovered";
      }
      // ADR-0050/BUG-0092: Bei beendeten Zügen ohne persistenten Adapter-
      // Prozess (idle, geparkt) lief vor dem Crash nichts, das adoptiert
      // werden könnte — adapter.recover() hätte dem Adapter einen NEUEN
      // Lauf gestartet. Journal/Status wiederherstellen, steuerbar lassen;
      // ein neuer Prompt startet normal über steer. Ausnahme (ADR-0129): ein
      // Lauf, der zwischen zwei Zügen selbst weiterarbeitet, sagt das an.
      const between =
        !record.persistentWorker &&
        (record.status === "idle" || record.status === "parked");
      if (
        between &&
        !(await (
          registered?.adapter as ResumableAdapter | undefined
        )?.resumesWhileIdle?.(record.id))
      ) {
        await deps.emitSystem(session, "session.recovered", {
          events: events.length,
          lastSeq,
          controllable: true,
        });
        return "recovered";
      }

      // ADR-0074 (BUG-0155): Externe Aktivitäten laufen unabhängig vom Hub
      // weiter (registrierte Jobs mit eigenem Herzschlag) — Recovery unter-
      // bricht sie nicht, die Session bleibt ehrlich `working`. Das gilt
      // aber nur für Arbeit, die den Hub-Crash überleben kann: Provider-
      // Aktivitäten sterben mit dem Worker, und ein nachweisbar offener Zug
      // (main_turn_start ohne Ende) ist abgeschnitten, egal was außen
      // weiterläuft — beides davon gehört zur Adoption/Unterbrechung unten,
      // nicht dauerhaft `working` (BUG-0165).
      const externalOnly =
        session.activities.size > 0 &&
        [...session.activities.values()].every(
          (work) => work.source === "external",
        );
      if (externalOnly && session.mainTurnIdle !== false && !(await workerAlive(deps, record.id))) {
        await deps.emitSystem(session, "session.recovered", {
          events: events.length,
          lastSeq,
          controllable: false,
          openActivities: [...session.activities.values()].map((a) => a.label),
        });
        return "recovered";
      }

      if (!registered) {
        await deps.setStatus(session, "error");
        await deps.emitSystem(session, "session.recovery_failed", {
          reason: `adapter "${record.adapter}" not registered`,
        });
        return "failed";
      }
      try {
        // EPIC-P117 T117.10: adapter.recover stößt Arbeit neu an oder adoptiert sie — für eine Einmal-Session nie.
        if (!session.technical && registered.adapter.recover) {
          const handle = await registered.adapter.recover(
            record.id,
            lastSeq,
            deps.makeContext(session),
          );
          session.handle = handle;
        }
        const running = record.status === "working" || record.status === "starting";
        // BUG-0499: eine offene Freigabe, deren persistenter Agent weg ist (Rechner-Neustart), beantwortet niemand mehr.
        const orphanedApproval = record.status === "waiting_approval" && record.persistentWorker && !session.technical && (session.adopted === false || !session.handle);
        if ((running && (session.adopted === false || !session.handle)) || orphanedApproval) {
          await interruptCutTurn(deps, session);
        }
        if (session.handle) keepWorkers.push(record.id);
        if (!session.handle) {
          session.record.controlMode = "observed";
          deps.persist(session.record);
          await deps.emitSystem(session, "session.recovered", {
            events: events.length,
            lastSeq,
            controllable: false,
            // 2026-10-25: whether the session was mid-turn — only then is
            // "nur noch lesbar" a real loss worth a bell warning.
            wasWorking: session.record.status === "working",
          });
          return "uncontrolled";
        }
        await deps.emitSystem(session, "session.recovered", {
          events: events.length,
          lastSeq,
          controllable: true,
        });
        return "recovered";
      } catch (err) {
        // BUG-0499: ein laufender Zug bleibt nicht als Fehler liegen, sondern wird wiederaufgenommen.
        const cut = ["working", "starting", "waiting_approval"].includes(record.status);
        if (!cut) await deps.setStatus(session, "error");
        await deps.emitSystem(session, "session.recovery_failed", {
          reason: err instanceof Error ? err.message : String(err),
        });
        if (cut) await interruptCutTurn(deps, session);
        return "failed";
      }
    }
