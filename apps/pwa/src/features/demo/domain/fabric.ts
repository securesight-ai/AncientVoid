/**
 * EPIC-P109 T109.4: Demo-Fabric-Projekt für die Produktreise (Echoes M03 „Fractured Gate“).
 * Ein Projekt mit DAG, Budget und Evidence: ein Nachweis schlägt fehl, deshalb blockiert der Abschluss.
 * Ein Mensch hat pausiert. „Fortsetzen“ hebt die Pause auf — der Nachweis-Blocker bleibt, bis die Evidence
 * besteht. Genau das ist die Aussage des Gates: kein Abschluss ohne Nachweis. Es läuft nichts.
 */
import type { FabricProjectView } from "@ancientvoid/contracts";
import type { DemoEvent } from "./tour.ts";

interface Answer {
  status: number;
  body: unknown;
}

export interface DemoFabric {
  handle(method: string, path: string): Answer | undefined;
}

const PROJECT = "telemetry-repair";
const PAUSE_MESSAGE = "Paused by a human after the failed check.";

export function createDemoFabric(now: () => number, onEvent?: (e: DemoEvent) => void): DemoFabric {
  const iso = (ms: number) => new Date(ms).toISOString();
  const view: FabricProjectView = {
    schemaVersion: 1,
    projectId: PROJECT,
    rootIntent: "Repair the telemetry parser and prove it: old frames readable, values shown, tests green.",
    phase: "verifying",
    planRevision: 2,
    topology: "fabric",
    paused: true,
    pausedAt: iso(now() - 2 * 60_000),
    cancelledAt: null,
    updatedAt: iso(now() - 2 * 60_000),
    readyTaskIds: [],
    readyFactoryIds: [],
    dag: [
      { id: "logic", kind: "factory", status: "accepted", dependsOn: [], factoryId: null, requirements: ["REQ-PARSE"] },
      { id: "interface", kind: "factory", status: "delivered", dependsOn: ["logic"], factoryId: null, requirements: ["REQ-SHOW"] },
      { id: "verification", kind: "factory", status: "blocked", dependsOn: ["logic"], factoryId: null, requirements: ["REQ-OLD-FRAMES"] },
      { id: "integrate", kind: "task", status: "pending", dependsOn: ["interface", "verification"], factoryId: null, requirements: [] },
    ],
    budget: {
      root: { maxActiveAgents: 3, maxRepairAttempts: 2, maxReplans: 1, maxRuntimeMinutes: 120, completionReserveMinutes: 15 },
      remainingSpendable: { maxActiveAgents: 3, maxRepairAttempts: 1, maxReplans: 1, maxRuntimeMinutes: 64, completionReserveMinutes: 15 },
      remainingReserveMinutes: 15,
      activeReservations: 0,
    },
    evidence: {
      counts: { total: 6, pass: 5, fail: 1, stale: 0, unknown: 0 },
      entries: [
        { id: "ev-parse-v1", requirement: "REQ-PARSE", factoryId: "logic", taskId: null, result: "pass" },
        { id: "ev-parse-v2", requirement: "REQ-PARSE", factoryId: "logic", taskId: null, result: "pass" },
        { id: "ev-show-values", requirement: "REQ-SHOW", factoryId: "interface", taskId: null, result: "pass" },
        { id: "ev-show-units", requirement: "REQ-SHOW", factoryId: "interface", taskId: null, result: "pass" },
        { id: "ev-old-frames-a", requirement: "REQ-OLD-FRAMES", factoryId: "verification", taskId: null, result: "pass" },
        { id: "ev-old-frames-b", requirement: "REQ-OLD-FRAMES", factoryId: "verification", taskId: null, result: "fail" },
      ],
    },
    blockers: [
      { code: "evidence", message: "REQ-OLD-FRAMES: 1 of 2 checks fails — completion stays blocked until it passes.", ref: "ev-old-frames-b" },
      { code: "paused", message: PAUSE_MESSAGE, ref: null },
    ],
    captureSync: { captureStatus: "captured", syncStatus: "local", entireAdapter: "unavailable", note: "Demo — nothing is synced." },
    completion: { status: "blocked", reportId: null, humanInterventions: 1, estimatedCostMinutes: null },
    factoryStatuses: { logic: "accepted", interface: "delivered", verification: "blocked" },
    taskStatuses: { integrate: "pending" },
  };
  const summary = () => ({
    projectId: view.projectId,
    phase: view.phase,
    topology: view.topology,
    paused: view.paused,
    blockerCount: view.blockers.length,
    updatedAt: view.updatedAt,
    rootIntent: view.rootIntent,
  });

  return {
    handle(method, path) {
      if (method === "GET" && path === "/api/fabric/projects") return { status: 200, body: { projects: [summary()] } };
      const m = /^\/api\/fabric\/projects\/([^/]+)(?:\/(stop|resume|cancel))?$/.exec(path);
      if (!m) return undefined;
      if (decodeURIComponent(m[1]!) !== PROJECT) return { status: 404, body: { error: "not_found" } };
      const op = m[2];
      if (method === "GET" && !op) return { status: 200, body: view };
      if (method !== "POST" || !op) return undefined;
      if (view.cancelledAt) return { status: 409, body: { error: "cancelled" } };
      view.updatedAt = iso(now());
      if (op === "stop") {
        if (view.paused) return { status: 409, body: { error: "already_paused" } };
        view.paused = true;
        view.pausedAt = view.updatedAt;
        view.blockers.push({ code: "paused", message: PAUSE_MESSAGE, ref: null });
        view.completion.humanInterventions += 1;
        onEvent?.("fabric.stopped");
      } else if (op === "resume") {
        if (!view.paused) return { status: 409, body: { error: "not_paused" } };
        view.paused = false;
        view.pausedAt = null;
        view.blockers = view.blockers.filter((b) => b.code !== "paused");
        // Der Nachweis-Blocker bleibt: Fortsetzen ersetzt keine bestandene Evidence.
        onEvent?.("fabric.resumed");
      } else {
        view.cancelledAt = view.updatedAt;
        view.phase = "cancelled";
        view.completion.status = "cancelled";
      }
      return { status: 200, body: view };
    },
  };
}
